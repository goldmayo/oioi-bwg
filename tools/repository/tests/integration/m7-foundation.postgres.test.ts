import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import type { RequestContext } from "@oioi-bwg/server/auth/request-context";
import { buildAbility } from "@oioi-bwg/server/auth/ability";
import { getDatabase } from "@oioi-bwg/server/db";
import { createEntityId } from "@oioi-bwg/server/db/entity-id";
import { emailVerificationChallenge, song } from "@oioi-bwg/server/db/schema";
import { toErrorResponse } from "@/server/http/api-response";
import * as identity from "@oioi-bwg/server/repositories/auth-repository";
import { findChallengeById } from "@oioi-bwg/server/repositories/email-verification-repository";
import * as albums from "@oioi-bwg/server/services/album-service";
import { requestOtp, verifyOtp } from "@oioi-bwg/server/services/email-verification-service";
import { completeSignup } from "@oioi-bwg/server/services/signup-service";
import * as songs from "@oioi-bwg/server/services/song-service";
import type { SaveAdminAlbum } from "@oioi-bwg/contracts/album";
import type { CreateAdminSong } from "@oioi-bwg/contracts/song";

const external = vi.hoisted(() => ({ mail: vi.fn() }));

vi.mock("@oioi-bwg/server/email/signup-verification-email", () => ({
  sendSignupVerificationEmail: external.mail,
  SignupEmailSuppressedError: class extends Error {},
}));

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required");
const verificationUrl = process.env.M7_TEST_POSTGRES_VERIFICATION_URL;
if (!verificationUrl) throw new Error("M7_TEST_POSTGRES_VERIFICATION_URL is required");
const adminRole = process.env.M9_TEST_ADMIN_ROLE;
const drizzleSchemaOwner = process.env.M9_TEST_DRIZZLE_SCHEMA_OWNER;
const migratorUrl = process.env.M9_TEST_POSTGRES_MIGRATOR_URL;
const publicSchemaOwner = process.env.M9_TEST_PUBLIC_SCHEMA_OWNER;
const runtimeAppRole = process.env.M9_TEST_RUNTIME_APP_ROLE;
const runtimeMigratorRole = process.env.M9_TEST_RUNTIME_MIGRATOR_ROLE;
if (
  !adminRole ||
  !drizzleSchemaOwner ||
  !migratorUrl ||
  !publicSchemaOwner ||
  !runtimeAppRole ||
  !runtimeMigratorRole
) {
  throw new Error("M9 PostgreSQL role verification environment is required");
}

const parsedDatabaseUrl = new URL(databaseUrl);
if (
  !new Set(["localhost", "127.0.0.1"]).has(parsedDatabaseUrl.hostname) ||
  !parsedDatabaseUrl.pathname.startsWith("/oioi_m7_test_")
) {
  throw new Error("Refusing a non-isolated PostgreSQL integration database");
}

const database = getDatabase();
const sql = postgres(databaseUrl, {
  max: 6,
  connection: { statement_timeout: 10_000 },
});
const verificationSql = postgres(verificationUrl, {
  max: 1,
  connection: { statement_timeout: 10_000 },
});
const migratorSql = postgres(migratorUrl, {
  max: 1,
  connection: { statement_timeout: 10_000 },
});
const accountId = createEntityId();
const admin: RequestContext = {
  user: { id: accountId },
  organizationId: createEntityId(),
  ability: buildAbility({ accountId, role: "ADMIN" }),
};

function albumInput(slug: string): SaveAdminAlbum {
  return {
    color: "#000000",
    imgUrl: `https://example.invalid/${slug}.webp`,
    isVisible: true,
    name: slug,
    releaseDate: null,
    slug,
  };
}

function songInput(albumId: string, slug: string, order = 1): CreateAdminSong {
  return {
    albumId,
    hasOfficialCheer: false,
    isTitle: false,
    isVisible: true,
    lrcText: "[00:01.00]가사",
    order,
    slug,
    title: slug,
    youtubeId: "abcdefghijk",
  };
}

function requestContext(role: "USER" | "REVIEWER" | null): RequestContext {
  if (role === null) {
    return { user: null, ability: buildAbility({ accountId: null, role: null }) };
  }

  return {
    user: { id: "2" },
    ability: buildAbility({ accountId: "2", role }),
  };
}

async function issueVerifiedChallenge(email: string, ipAddress: string) {
  external.mail.mockReset();
  external.mail.mockResolvedValue({ mode: "dev" });

  const { challengeId } = await requestOtp(email, ipAddress);
  await expect(findChallengeById(database, challengeId)).resolves.toMatchObject({
    status: "PENDING",
    verifiedAt: null,
  });

  const otp = external.mail.mock.calls.at(-1)?.[1];
  expect(otp).toEqual(expect.stringMatching(/^\d{6}$/));
  await verifyOtp(challengeId, otp as string);
  await expect(findChallengeById(database, challengeId)).resolves.toMatchObject({
    status: "VERIFIED",
    consumedAt: null,
  });
  return challengeId;
}

async function expectPublicConflict(error: unknown, code: string) {
  expect(error).toMatchObject({ code });
  const response = toErrorResponse(error);
  expect(response.status).toBe(409);
  await expect(response.json()).resolves.toMatchObject({ code });
}

function createDeferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

async function waitForBlockedAdvisoryLocks(expected: number) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const [row] = await sql<{ count: number }[]>`
      select count(*)::int as count
      from pg_locks
      where locktype = 'advisory'
        and not granted
        and database = (select oid from pg_database where datname = current_database())
    `;
    if ((row?.count ?? 0) >= expected) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Expected ${expected} blocked advisory locks`);
}

async function requestConcurrentPair(email: string, ipAddress: string) {
  const holderReady = createDeferred();
  const releaseHolder = createDeferred();
  const lockKey = `oioi-bwg:signup-otp:${email.trim().toLowerCase()}`;

  const holder = sql.begin(async (transaction) => {
    await transaction`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
    holderReady.resolve();
    await releaseHolder.promise;
  });

  await holderReady.promise;
  const results = Promise.allSettled([requestOtp(email, ipAddress), requestOtp(email, ipAddress)]);

  try {
    await waitForBlockedAdvisoryLocks(2);
  } finally {
    releaseHolder.resolve();
    await holder;
  }

  return results;
}

function expectOneSuccessAndOneCooldown(results: PromiseSettledResult<unknown>[]) {
  expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  expect(results.filter(({ status }) => status === "rejected")).toHaveLength(1);
  expect(results.find(({ status }) => status === "rejected")).toMatchObject({
    reason: { code: "OTP_COOLDOWN" },
  });
}

async function expectWinnerRateCounts(email: string, ipAddress: string) {
  expect(
    await sql`
      select scope, key, request_count
      from email_verification_rate_limit
      where (scope = 'EMAIL' and key = ${email})
         or (scope = 'IP' and key = ${ipAddress})
      order by scope
    `,
  ).toEqual([
    { scope: "EMAIL", key: email, request_count: 1 },
    { scope: "IP", key: ipAddress, request_count: 1 },
  ]);
}

beforeAll(async () => {
  const [version] = await sql<{ server_version_num: string }[]>`show server_version_num`;
  expect(Math.floor(Number(version?.server_version_num) / 10_000)).toBe(17);
});

afterAll(async () => {
  await sql.end();
  await migratorSql.end();
  await verificationSql.end();
  await database.$client.end();
});

describe.sequential("M7 auth, signup, and OTP PostgreSQL regressions", () => {
  test("AUTH-T001 completes signup, consumes the challenge, and rejects replay", async () => {
    const email = "m7-signup-success@example.invalid";
    const nickname = "m7-signup-success";
    const challengeId = await issueVerifiedChallenge(email, "127.10.0.1");

    const result = await completeSignup(challengeId, "LocalTest!12345", nickname);
    await expect(findChallengeById(database, challengeId)).resolves.toMatchObject({
      status: "CONSUMED",
      verifiedAt: null,
      consumedAt: expect.any(String),
    });
    expect(
      await sql`
        select account.status, profile.nickname, credential.email, credential.email_verified_at
        from account
        join profile on profile.account_id = account.id
        join password_credential credential on credential.account_id = account.id
        where account.id = ${result.accountId}
      `,
    ).toEqual([
      {
        status: "ACTIVE",
        nickname,
        email,
        email_verified_at: expect.any(Date),
      },
    ]);

    const accountCount = await sql`select count(*)::int as count from account`;
    await expect(
      completeSignup(challengeId, "LocalTest!12345", "m7-signup-replay"),
    ).rejects.toMatchObject({ code: "OTP_NOT_VERIFIED" });
    expect(await sql`select count(*)::int as count from account`).toEqual(accountCount);
  });

  test("rolls back a nickname conflict and maps the real constraint to 409", async () => {
    const [existing] = await identity.insertAccount(database);
    expect(existing).toBeDefined();
    await identity.insertProfile(database, existing!.id, "m7-existing-nickname");

    const challengeId = await issueVerifiedChallenge(
      "m7-nickname-conflict@example.invalid",
      "127.10.0.2",
    );
    const accountCount = await sql`select count(*)::int as count from account`;
    const error = await completeSignup(
      challengeId,
      "LocalTest!12345",
      "m7-existing-nickname",
    ).catch((cause: unknown) => cause);

    await expectPublicConflict(error, "NICKNAME_ALREADY_REGISTERED");
    await expect(findChallengeById(database, challengeId)).resolves.toMatchObject({
      status: "VERIFIED",
      consumedAt: null,
    });
    expect(await sql`select count(*)::int as count from account`).toEqual(accountCount);
  });

  test("rolls back a credential conflict and maps the real constraint to 409", async () => {
    const email = "m7-existing-email@example.invalid";
    const [existing] = await identity.insertAccount(database);
    expect(existing).toBeDefined();
    await identity.insertProfile(database, existing!.id, "m7-email-owner");
    await identity.insertPasswordCredential(database, {
      accountId: existing!.id,
      email,
      emailVerifiedAt: new Date().toISOString(),
      passwordChangedAt: new Date().toISOString(),
      passwordHash: "integration-test-hash",
    });

    const challengeId = await issueVerifiedChallenge(email, "127.10.0.3");
    const accountCount = await sql`select count(*)::int as count from account`;
    const error = await completeSignup(
      challengeId,
      "LocalTest!12345",
      "m7-rolled-back-profile",
    ).catch((cause: unknown) => cause);

    await expectPublicConflict(error, "EMAIL_ALREADY_REGISTERED");
    await expect(findChallengeById(database, challengeId)).resolves.toMatchObject({
      status: "VERIFIED",
      consumedAt: null,
    });
    expect(await sql`select count(*)::int as count from account`).toEqual(accountCount);
    expect(
      await sql`select count(*)::int as count from profile where nickname = 'm7-rolled-back-profile'`,
    ).toEqual([{ count: 0 }]);
  });

  test("serializes concurrent first OTP requests", async () => {
    const email = "m7-otp-first@example.invalid";
    const ipAddress = "127.10.1.1";
    external.mail.mockReset();
    external.mail.mockResolvedValue({ mode: "dev" });

    const results = await requestConcurrentPair(email, ipAddress);

    expectOneSuccessAndOneCooldown(results);
    expect(external.mail).toHaveBeenCalledTimes(1);
    expect(
      await sql`
        select status, count(*)::int as count
        from email_verification_challenge
        where email = ${email}
        group by status
      `,
    ).toEqual([{ status: "PENDING", count: 1 }]);
    await expectWinnerRateCounts(email, ipAddress);
  });

  test("serializes concurrent OTP reissues", async () => {
    const email = "m7-otp-reissue@example.invalid";
    const ipAddress = "127.10.1.2";
    const oldTime = new Date(Date.now() - 61_000).toISOString();
    external.mail.mockReset();
    external.mail.mockResolvedValue({ mode: "dev" });
    await database.insert(emailVerificationChallenge).values({
      createdAt: oldTime,
      email,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      ipAddress,
      lastSentAt: oldTime,
      otpHash: "integration-test-hash",
      status: "PENDING",
    });

    const results = await requestConcurrentPair(email, ipAddress);

    expectOneSuccessAndOneCooldown(results);
    expect(external.mail).toHaveBeenCalledTimes(1);
    expect(
      await sql`
        select status, count(*)::int as count
        from email_verification_challenge
        where email = ${email}
        group by status
        order by status
      `,
    ).toEqual([
      { status: "INVALIDATED", count: 1 },
      { status: "PENDING", count: 1 },
    ]);
    await expectWinnerRateCounts(email, ipAddress);
  });
});

describe.sequential("M7 content, authorization, and persistence PostgreSQL regressions", () => {
  test("limits migrator DDL to the approved application schemas", async () => {
    const [privileges] = await migratorSql<
      {
        can_connect: boolean;
        can_create_database_objects: boolean;
        can_create_drizzle_objects: boolean;
        can_create_public_objects: boolean;
      }[]
    >`
      select
        has_database_privilege(current_user, current_database(), 'connect') as can_connect,
        has_database_privilege(current_user, current_database(), 'create') as can_create_database_objects,
        has_schema_privilege(current_user, 'public', 'create') as can_create_public_objects,
        has_schema_privilege(current_user, 'drizzle', 'create') as can_create_drizzle_objects
    `;
    expect(privileges).toEqual({
      can_connect: true,
      can_create_database_objects: false,
      can_create_drizzle_objects: true,
      can_create_public_objects: true,
    });

    await expect(migratorSql`create schema __m9_migrator_must_not_create`).rejects.toMatchObject({
      code: "42501",
    });
    await expect(sql`create schema __m9_app_must_not_create`).rejects.toMatchObject({
      code: "42501",
    });

    await migratorSql`create table public.__m9_migrator_ddl_fixture (id bigint)`;
    await migratorSql`alter table public.__m9_migrator_ddl_fixture add column note text`;
    await migratorSql`create table drizzle.__m9_migrator_metadata_fixture (id bigint)`;
    expect(
      await verificationSql`
        select table_schema, table_name
        from information_schema.tables
        where table_name in ('__m9_migrator_ddl_fixture', '__m9_migrator_metadata_fixture')
        order by table_schema
      `,
    ).toEqual([
      { table_name: "__m9_migrator_metadata_fixture", table_schema: "drizzle" },
      { table_name: "__m9_migrator_ddl_fixture", table_schema: "public" },
    ]);
  });

  test("limits ownership transfer to tracked application and Drizzle objects", async () => {
    const applicationObjects = [
      "album",
      "song",
      "service_publication",
      "service_policy",
      "home_carousel",
      "cheer_guide",
      "cheer_guide_snapshot",
      "cheer_guide_publication",
      "account",
      "admin_mfa",
      "console_auth_user",
      "console_auth_account",
      "console_auth_session",
      "console_auth_verification",
      "console_auth_two_factor",
      "console_auth_organization",
      "console_auth_member",
      "console_auth_invitation",
      "console_auth_organization_role",
      "console_auth_transfer",
      "console_admin_registration",
      "console_admin_event",
      "console_audit_event",
      "profile",
      "password_credential",
      "email_verification_challenge",
      "email_verification_rate_limit",
    ];
    const owners = await verificationSql<{ name: string; owner: string }[]>`
      select relation.relname as name, pg_get_userbyid(relation.relowner) as owner
      from pg_class relation
      join pg_namespace namespace on namespace.oid = relation.relnamespace
      where namespace.nspname = 'public'
        and relation.relname = any(${applicationObjects})
      order by relation.relname
    `;
    expect(owners).toHaveLength(applicationObjects.length);
    expect(new Set(owners.map(({ owner }) => owner))).toEqual(new Set([runtimeMigratorRole]));
    for (const table of [
      "console_auth_transfer",
      "console_admin_registration",
      "console_admin_event",
      "console_audit_event",
    ]) {
      const name = "public." + table;
      const [access] = await verificationSql`
        select has_table_privilege(${runtimeAppRole}, ${name}, 'SELECT') as readable,
               has_table_privilege(${runtimeAppRole}, ${name}, 'INSERT') as writable,
               has_table_privilege(${runtimeAppRole}, ${name}, 'DELETE, TRUNCATE, TRIGGER')
                 or has_any_column_privilege(${runtimeAppRole}, ${name}, 'UPDATE') as mutable
      `;
      expect(access).toEqual({ readable: true, writable: true, mutable: false });
    }

    const [drizzleOwnership] = await verificationSql<
      { schema_owner: string; sequence_owner: string; table_owner: string }[]
    >`
      select
        pg_get_userbyid(namespace.nspowner) as schema_owner,
        pg_get_userbyid(sequence.relowner) as sequence_owner,
        pg_get_userbyid(metadata.relowner) as table_owner
      from pg_namespace namespace
      join pg_class metadata
        on metadata.relnamespace = namespace.oid and metadata.relname = '__drizzle_migrations'
      join pg_class sequence
        on sequence.relnamespace = namespace.oid and sequence.relname = '__drizzle_migrations_id_seq'
      where namespace.nspname = 'drizzle'
    `;
    expect(drizzleOwnership).toEqual({
      schema_owner: drizzleSchemaOwner,
      sequence_owner: runtimeMigratorRole,
      table_owner: runtimeMigratorRole,
    });

    const unrelatedOwners = await verificationSql<{ name: string; owner: string }[]>`
      select relation.relname as name, pg_get_userbyid(relation.relowner) as owner
      from pg_class relation
      join pg_namespace namespace on namespace.oid = relation.relnamespace
      where namespace.nspname = 'public'
        and relation.relname in (
          'm9_host_owned_fixture',
          'm9_host_owned_fixture_id_seq',
          'pg_stat_statements',
          'pg_stat_statements_info'
        )
      order by relation.relname
    `;
    expect(unrelatedOwners.map(({ name }) => name)).toEqual(
      expect.arrayContaining([
        "m9_host_owned_fixture",
        "m9_host_owned_fixture_id_seq",
        "pg_stat_statements",
        "pg_stat_statements_info",
      ]),
    );
    expect(new Set(unrelatedOwners.map(({ owner }) => owner))).toEqual(new Set([adminRole]));

    const [unrelatedPrivileges] = await verificationSql<
      { app_can_write: boolean; public_schema_owner: string }[]
    >`
      select
        has_table_privilege(${runtimeAppRole}, 'public.m9_host_owned_fixture', 'insert') as app_can_write,
        pg_get_userbyid(namespace.nspowner) as public_schema_owner
      from pg_namespace namespace
      where namespace.nspname = 'public'
    `;
    expect(unrelatedPrivileges).toEqual({
      app_can_write: false,
      public_schema_owner: publicSchemaOwner,
    });
  });

  test("applies tracked migrations 0000 through 0026 with exact hashes", async () => {
    const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as {
      entries: { tag: string }[];
    };
    const rows = await verificationSql<{ hash: string }[]>`
      select hash from drizzle.__drizzle_migrations order by id
    `;

    expect(journal.entries.map(({ tag }) => tag)).toEqual([
      "0000_long_matthew_murdock",
      "0001_concerned_vapor",
      "0002_email_verification_challenge",
      "0003_email_verification_rate_limit",
      "0004_violet_deadpool",
      "0005_p05a_admin_mfa",
      "0006_uuid_pk_cutover",
      "0007_p07_cheer_guide_foundation",
      "0008_service_publications",
      "0009_service_policies",
      "0010_policy_content_drafts",
      "0011_notification_foundation",
      "0012_waveform_notification_producer",
      "0013_operator_sessions",
      "0014_cheer_guide_working_snapshot",
      "0015_home_carousel",
      "0016_console_auth",
      "0017_console_auth_transfer",
      "0018_console_admin_access",
      "0019_console_admin_recovery",
      "0020_operator_console_session",
      "0021_console_audit_event",
      "0022_console_host_audit",
      "0023_console_content_scope",
      "0024_console_operator_scope",
      "0025_console_access_scope",
      "0026_console_push_outcome",
    ]);
    expect(rows.map(({ hash }) => hash)).toEqual(
      journal.entries.map(({ tag }) =>
        createHash("sha256")
          .update(readFileSync(`drizzle/${tag}.sql`))
          .digest("hex"),
      ),
    );
  });

  test("maps real Album and Song slug constraints to public 409 conflicts", async () => {
    const existingAlbum = await albums.createAlbum(admin, albumInput("m7-conflict-album"));
    const createAlbumError = await albums
      .createAlbum(admin, albumInput("m7-conflict-album"))
      .catch((cause: unknown) => cause);
    await expectPublicConflict(createAlbumError, "ALBUM_SLUG_ALREADY_EXISTS");

    const otherAlbum = await albums.createAlbum(admin, albumInput("m7-other-album"));
    const editAlbumError = await albums
      .editAlbum(admin, otherAlbum.id, albumInput(existingAlbum.slug))
      .catch((cause: unknown) => cause);
    await expectPublicConflict(editAlbumError, "ALBUM_SLUG_ALREADY_EXISTS");

    await songs.createSong(admin, songInput(existingAlbum.id, "m7-conflict-song"));
    const createSongError = await songs
      .createSong(admin, songInput(otherAlbum.id, "m7-conflict-song"))
      .catch((cause: unknown) => cause);
    await expectPublicConflict(createSongError, "SONG_SLUG_ALREADY_EXISTS");

    await database.insert(song).values([
      { albumId: existingAlbum.id, slug: null },
      { albumId: otherAlbum.id, slug: null },
    ]);
    expect(await sql`select id from "song" where slug is null`).toHaveLength(2);
  });

  test("denies guest, USER, and REVIEWER at every privileged Album/Song Service", async () => {
    const before = await sql`
      select
        (select count(*)::int from "album") as albums,
        (select count(*)::int from "song") as songs
    `;

    for (const role of [null, "USER", "REVIEWER"] as const) {
      const context = requestContext(role);
      const code = role === null ? "UNAUTHENTICATED" : "FORBIDDEN";
      const operations: (() => Promise<unknown>)[] = [
        () => albums.listAdminAlbums(context),
        () => albums.createAlbum(context, albumInput("m7-denied-album")),
        () =>
          albums.editAlbum(
            context,
            "019a0170-0000-7000-8000-000000000001",
            albumInput("m7-denied-album"),
          ),
        () => albums.deleteAlbum(context, "019a0170-0000-7000-8000-000000000001"),
        () => songs.listAdminSongs(context),
        () => songs.getAdminSongEditorBySlug(context, "m7-denied-song"),
        () =>
          songs.createSong(
            context,
            songInput("019a0170-0000-7000-8000-000000000001", "m7-denied-song"),
          ),
        () =>
          songs.editSong(context, "019a0170-0000-7000-8000-000000000001", {
            ...songInput("019a0170-0000-7000-8000-000000000001", "m7-denied-song"),
            lrcText: "",
          }),
        () => songs.deleteSong(context, "019a0170-0000-7000-8000-000000000001"),
        () =>
          songs.saveSongLyrics(context, "019a0170-0000-7000-8000-000000000001", {
            lyrics: [],
            youtubeId: "abcdefghijk",
          }),
      ];

      for (const operation of operations) {
        await expect(Promise.resolve().then(operation)).rejects.toMatchObject({ code });
      }
    }

    expect(
      await sql`
        select
          (select count(*)::int from "album") as albums,
          (select count(*)::int from "song") as songs
      `,
    ).toEqual(before);
  });

  test("preserves FK rollback, public visibility/order/lyrics, and Album cascade", async () => {
    const visibleAlbum = await albums.createAlbum(admin, albumInput("m7-public-album"));
    const hiddenAlbum = await albums.createAlbum(admin, {
      ...albumInput("m7-hidden-album"),
      isVisible: false,
    });
    const lyrics = [
      {
        isExtra: false,
        segments: [{ isCheer: false, isEcho: false, text: "검증" }],
        startTime: 1,
      },
    ];

    await database.insert(song).values([
      {
        albumId: visibleAlbum.id,
        isVisible: true,
        lyrics,
        order: 2,
        slug: "m7-public-second",
        title: "Second",
        youtubeId: "abcdefghijk",
      },
      {
        albumId: visibleAlbum.id,
        isVisible: true,
        lyrics,
        order: 1,
        slug: "m7-public-first",
        title: "First",
        youtubeId: "abcdefghijk",
      },
      {
        albumId: visibleAlbum.id,
        isVisible: false,
        order: 0,
        slug: "m7-hidden-song",
        title: "Hidden",
        youtubeId: "abcdefghijk",
      },
      {
        albumId: hiddenAlbum.id,
        isVisible: true,
        order: 1,
        slug: "m7-hidden-parent-song",
        title: "Hidden parent",
        youtubeId: "abcdefghijk",
      },
    ]);

    await expect(albums.getAlbumDetailBySlug("m7-public-album")).resolves.toMatchObject({
      songs: [{ slug: "m7-public-first" }, { slug: "m7-public-second" }],
    });
    await expect(songs.getSongDetailBySlug("m7-public-first")).resolves.toMatchObject({
      lyrics,
    });
    await expect(songs.getSongDetailBySlug("m7-hidden-song")).resolves.toBeUndefined();
    await expect(songs.getSongDetailBySlug("m7-hidden-parent-song")).resolves.toBeUndefined();
    const sitemapSlugs = (await songs.listVisibleSongsForSitemap()).map((entry) => entry.slug);
    expect(sitemapSlugs).toEqual(expect.arrayContaining(["m7-public-first", "m7-public-second"]));
    expect(sitemapSlugs).not.toContain("m7-hidden-song");
    expect(sitemapSlugs).not.toContain("m7-hidden-parent-song");

    await expect(
      database.transaction(async (transaction) => {
        await transaction.insert(song).values({
          albumId: visibleAlbum.id,
          slug: "m7-fk-rollback-first",
        });
        await transaction.insert(song).values({ albumId: "019a0170-0000-7000-8000-ffffffffffff" });
      }),
    ).rejects.toMatchObject({ cause: { code: "23503" } });
    expect(await sql`select id from "song" where slug = 'm7-fk-rollback-first'`).toHaveLength(0);

    await albums.deleteAlbum(admin, visibleAlbum.id);
    expect(await sql`select id from "song" where "album_id" = ${visibleAlbum.id}`).toHaveLength(0);
  });
});
