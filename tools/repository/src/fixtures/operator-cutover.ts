// operator-integration-smoke 전용 자식 프로세스. 임시 인증 자료는 부모의 비공개 파이프로만 전달한다.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { generateSync } from "otplib";
import { generateAdminMfaSecret } from "@oioi-bwg/server/auth/admin-mfa-totp";
import { encryptAdminMfaSecret } from "@oioi-bwg/server/auth/admin-mfa-crypto";
import { bootstrapConsoleAdminCredential } from "@oioi-bwg/server/services/console-admin-bootstrap-service";
import { buildAbility } from "@oioi-bwg/server/auth/ability";
import { getDatabase } from "@oioi-bwg/server/db";
import { account, adminMfa } from "@oioi-bwg/server/db/schema";
import { createEntityId } from "@oioi-bwg/server/db/entity-id";
import {
  issueFirstSuper,
  beginAdminEnrollment,
  completeAdminEnrollment,
} from "@oioi-bwg/server/services/console-admin-enrollment";
import {
  createOperatorGrant,
  approveOperatorGrant,
  exchangeOperatorGrant,
  authorizeOperatorToken,
} from "@oioi-bwg/server/services/operator-auth-service";

const url = new URL(process.env.DATABASE_URL ?? "");
assert.ok(url.protocol === "postgresql:" || url.protocol === "postgres:");
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.search, "");
assert.match(url.pathname, /^\/oioi_m7_test_[a-z0-9_]+$/);
assert.ok(process.send && process.env.OIOI_OPERATOR_CUTOVER === "1");
const db = getDatabase();
try {
  const id = createEntityId();
  const email = id + "@example.invalid";
  const seed = generateAdminMfaSecret();
  const password = randomBytes(12).toString("hex") + "Aa1!";
  const secret = randomBytes(32).toString("base64");
  const organizationId = createEntityId();
  const mfaKey = randomBytes(32);
  const options = { baseURL: "http://127.0.0.1:3317", organizationId, secret, mfaKey };
  const now = new Date().toISOString();
  await db.insert(account).values({ id, role: "ADMIN", status: "ACTIVE" });
  await bootstrapConsoleAdminCredential(id, null, email, password);
  await db.insert(adminMfa).values({
    accountId: id,
    version: 1,
    lastUsedStep: 1,
    enabledAt: now,
    encryptedSecret: encryptAdminMfaSecret(id, seed, mfaKey),
  });
  let grant = "";
  const recipient = createEntityId() + "@example.invalid";
  await issueFirstSuper(
    options,
    { email, password, otp: generateSync({ secret: seed }) },
    recipient,
    async (_, value) => {
      grant = value;
    },
  );
  const enrollment = await beginAdminEnrollment(options, grant);
  const { accountId } = await completeAdminEnrollment(options, grant, {
    ...enrollment,
    password,
    otp: generateSync({ secret: enrollment.secret }),
  });
  async function approveLegacy() {
    const device = await createOperatorGrant();
    const ability = buildAbility({ accountId: id, role: "ADMIN" });
    await approveOperatorGrant({ user: { id }, ability, organizationId: null }, 1, device.userCode);
    return device.deviceCode;
  }
  const legacy = await exchangeOperatorGrant(await approveLegacy());
  assert.equal(legacy.status, "authorized");
  await authorizeOperatorToken(legacy.accessToken);
  process.send({
    accountId,
    email: recipient,
    password,
    seed: enrollment.secret,
    organizationId,
    secret,
    mfaKey: mfaKey.toString("base64"),
    legacyId: id,
    legacyToken: legacy.accessToken,
    pending: await approveLegacy(),
  });
} finally {
  await db.$client.end();
}
