import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, expect, it, vi } from "vitest";

import { adminInvitationDelivery } from "./admin-access";

const { deliver, factory } = vi.hoisted(() => {
  const deliver = vi.fn();
  return { deliver, factory: vi.fn(() => deliver) };
});
vi.mock("./authenticate-console", () => ({ getConsoleMfaKey: vi.fn() }));
vi.mock("@oioi-bwg/server/email/console-admin-invitation", () => ({
  createInvitationDelivery: factory,
}));

const origin = "https://console.example.com";
const email = "invitee@example.com";
const token = "one-time.token";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("운영에서 서버가 지정한 주소와 명시적으로 활성화된 전용 설정만 전달한다", async () => {
  vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
  vi.stubEnv("CONSOLE_ORIGIN", origin);
  vi.stubEnv("CONSOLE_INVITATION_EMAIL_JSON", "fixture");
  vi.stubEnv("CONSOLE_INVITATION_EMAIL_ENABLED", "true");
  await expect(
    adminInvitationDelivery("https://other.example.com").deliver(email, token),
  ).rejects.toMatchObject({ code: "FORBIDDEN" });
  const invitation = adminInvitationDelivery(origin);
  expect(invitation.channel).toBe("mail");
  await invitation.deliver(email, token);
  expect(factory).toHaveBeenCalledWith(origin, "fixture");
  expect(deliver).toHaveBeenCalledExactlyOnceWith(email, token);
});

it.each([undefined, "false", "TRUE"])("활성화 값 %s에서는 발송을 거절한다", async (value) => {
  vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
  vi.stubEnv("CONSOLE_ORIGIN", origin);
  vi.stubEnv("CONSOLE_INVITATION_EMAIL_ENABLED", value);
  await expect(adminInvitationDelivery(origin).deliver(email, token)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });
  expect(factory).not.toHaveBeenCalled();
});

it("이미 선택한 로컬 전달 경로를 메일 발송으로 바꾸지 않는다", async () => {
  vi.stubEnv("NEXT_PUBLIC_APP_ENV", "local");
  vi.stubEnv("CONSOLE_ORIGIN", origin);
  vi.stubEnv("CONSOLE_INVITATION_EMAIL_ENABLED", "true");
  const invitation = adminInvitationDelivery(origin);
  expect(invitation.channel).toBe("local");
  vi.stubEnv("NEXT_PUBLIC_APP_ENV", "production");
  await expect(invitation.deliver(email, token)).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(factory).not.toHaveBeenCalled();
});

it("로컬에서는 소유자 검증이 가능한 보호된 파일로만 등록 링크를 전달한다", async () => {
  const dir = await mkdtemp(join(tmpdir(), "console-invite-"));
  try {
    const local = "http://127.0.0.1:3001";
    vi.stubEnv("NEXT_PUBLIC_APP_ENV", "local");
    vi.stubEnv("CONSOLE_ORIGIN", local);
    vi.stubEnv("CONSOLE_INVITATION_EMAIL_ENABLED", "true");
    vi.stubEnv("CONSOLE_LOCAL_INVITATION_DIR", dir);
    const invitation = adminInvitationDelivery(local);
    expect(invitation.channel).toBe("local");
    if (!process.getuid) {
      await expect(invitation.deliver(email, token)).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(await readdir(dir)).toEqual([]);
      expect(factory).not.toHaveBeenCalled();
      return;
    }
    await invitation.deliver(email, token);
    const files = await readdir(dir);
    expect(files).toHaveLength(1);
    const path = join(dir, files[0]!);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    expect(await readFile(path, "utf8")).toBe(local + "/admin-invite#token=" + token + "\n");
    expect(factory).not.toHaveBeenCalled();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
