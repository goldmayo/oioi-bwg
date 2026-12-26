import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, afterEach, beforeEach, expect, test, vi } from "vitest";

import { auditAction } from "../../src/audit/console-actions";
import { buildAbility } from "../../src/auth/ability";
import { createEntityId } from "../../src/db/entity-id";
import * as schema from "../../src/db/schema";
import * as audit from "../../src/repositories/console-audit-repository";
import {
  getAdminHomeCarousel,
  getPublicHomeCarousel,
  saveAdminHomeCarouselDraft,
  publishAdminHomeCarousel,
  unpublishAdminHomeCarousel,
} from "../../src/services/home-carousel-service";

vi.mock("../../src/db", () => ({ getDatabase: () => db }));

const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (
  !["127.0.0.1", "localhost"].includes(url.hostname) ||
  !/^\/oioi_m7_test_[a-z0-9_]+$/.test(url.pathname)
)
  throw new Error("Refusing non-isolated home carousel database");
const sql = postgres(url.toString(), { max: 4 });
const db = drizzle(sql, { schema });
const carousel = schema.homeCarousel;
let organizationId: string;
const admin = (id = createEntityId()) => ({
  organizationId,
  user: { id },
  ability: buildAbility({ accountId: id, role: "ADMIN" }),
});
const assetBase = "https://assets.example.test";
const originalAssetId = createEntityId();
const item = {
  name: "홈 안내",
  alt: "응원법 안내",
  href: null,
  isEnabled: false,
  image: {
    url: `${assetBase}/images/home-carousel/${originalAssetId}.webp`,
    width: 1600,
    height: 600,
  },
};
function events() {
  const e = schema.consoleAuditEvent;
  return db
    .select({ action: e.action, actorId: e.actorId, details: e.details })
    .from(e)
    .where(eq(e.organizationId, organizationId))
    .orderBy(e.createdAt, e.id);
}

beforeEach(() => {
  organizationId = createEntityId();
  vi.stubEnv("ASSETS_PUBLIC_BASE_URL", assetBase);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete(carousel);
  vi.unstubAllEnvs();
});
test("저장한 포함 항목만 순서대로 공개하고 초안 수정·제거는 재공개 전까지 공개본을 유지한다", async () => {
  const saved = await saveAdminHomeCarouselDraft(admin(), {
    expectedLockVersion: 0,
    items: [
      { ...item, name: "관리자 전용 이름", isEnabled: true },
      { ...item, name: "제외한 항목", isEnabled: false },
      {
        ...item,
        name: "마지막 이미지",
        alt: "둘째 공개 이미지",
        isEnabled: true,
        href: "/albums/example",
      },
    ],
  });
  const published = await publishAdminHomeCarousel(admin(), {
    expectedLockVersion: saved.lockVersion,
  });
  expect(published.publishedSlides.map(({ alt }) => alt)).toEqual([item.alt, "둘째 공개 이미지"]);
  expect(published.draftSlides).toEqual(saved.draftSlides);
  const snapshot = await getPublicHomeCarousel();
  expect(JSON.stringify(snapshot)).not.toContain("관리자 전용 이름");
  expect(JSON.stringify(snapshot)).not.toContain("isEnabled");
  const edited = await saveAdminHomeCarouselDraft(admin(), {
    expectedLockVersion: published.lockVersion,
    items: [],
  });
  expect(await getPublicHomeCarousel()).toEqual(snapshot);
  const empty = await publishAdminHomeCarousel(admin(), {
    expectedLockVersion: edited.lockVersion,
  });
  expect(empty.publishedSlides).toEqual([]);
  expect(await getPublicHomeCarousel()).toEqual({ items: [] });
  const publications = (await events()).filter((event) => event.action !== auditAction.draftSaved);
  expect(publications).toMatchObject([
    {
      action: auditAction.carouselPublished,
      details: { carouselId: saved.id, version: 2, publishedCount: 2 },
    },
    {
      action: auditAction.carouselPublished,
      details: { carouselId: saved.id, version: 4, publishedCount: 0 },
    },
  ]);
});

test("한 저장의 순서·이미지·문구 변경을 묶고 동일 입력과 반복 공개·숨김은 이력을 늘리지 않는다", async () => {
  const ctx = admin();
  const saved = await saveAdminHomeCarouselDraft(ctx, {
    expectedLockVersion: 0,
    items: [item, item],
  });
  const first = saved.draftSlides[0]!;
  const second = saved.draftSlides[1]!;
  const replacement = createEntityId();
  const edited = await saveAdminHomeCarouselDraft(ctx, {
    expectedLockVersion: 1,
    items: [
      {
        ...second,
        alt: "교체",
        isEnabled: true,
        href: "/private",
        image: { ...item.image, url: item.image.url.replace(originalAssetId, replacement) },
      },
      first,
    ],
  });
  await saveAdminHomeCarouselDraft(ctx, { expectedLockVersion: 2, items: edited.draftSlides });
  await publishAdminHomeCarousel(ctx, { expectedLockVersion: 3 });
  await publishAdminHomeCarousel(ctx, { expectedLockVersion: 4 });
  await unpublishAdminHomeCarousel(ctx, { expectedLockVersion: 5 });
  await unpublishAdminHomeCarousel(ctx, { expectedLockVersion: 6 });
  const base = { actorId: ctx.user.id, action: auditAction.draftSaved };
  const carouselId = saved.id;
  expect(await events()).toEqual([
    {
      ...base,
      details: {
        carouselId,
        version: 1,
        changes: saved.draftSlides.map(({ id }) => ({ slideId: id, kind: "added" })),
      },
    },
    {
      ...base,
      details: {
        carouselId,
        version: 2,
        changes: [
          { slideId: second.id, kind: "moved" },
          { slideId: second.id, kind: "image", before: originalAssetId, after: replacement },
          { slideId: second.id, kind: "edited" },
          { slideId: first.id, kind: "moved" },
        ],
      },
    },
    {
      actorId: ctx.user.id,
      action: auditAction.carouselPublished,
      details: { carouselId, version: 4, publishedCount: 1 },
    },
    {
      actorId: ctx.user.id,
      action: auditAction.carouselHidden,
      details: { carouselId, version: 6, publishedCount: 0 },
    },
  ]);
});

test("감사 저장 장애가 발생하면 초안과 공개본의 변경 및 버전 증가를 함께 취소한다", async () => {
  const ctx = admin();
  const insert = vi.spyOn(audit, "insertConsoleAudit");
  const input = { expectedLockVersion: 0, items: [{ ...item, isEnabled: true }] };
  const failure = new Error("audit unavailable");
  insert.mockRejectedValueOnce(failure);
  await expect(saveAdminHomeCarouselDraft(ctx, input)).rejects.toBe(failure);
  expect(await db.select().from(carousel)).toEqual([]);
  const saved = await saveAdminHomeCarouselDraft(ctx, input);
  insert.mockRejectedValueOnce(failure);
  await expect(publishAdminHomeCarousel(ctx, { expectedLockVersion: 1 })).rejects.toBe(failure);
  expect(await getAdminHomeCarousel(ctx)).toEqual(saved);
  expect(await events()).toHaveLength(1);
});

test("공개·초안 저장·전체 숨김이 같은 버전을 경쟁하면 한 요청만 반영하고 숨김은 초안을 보존한다", async () => {
  const saved = await saveAdminHomeCarouselDraft(admin(), {
    expectedLockVersion: 0,
    items: [{ ...item, isEnabled: true }],
  });
  const published = await publishAdminHomeCarousel(admin(), {
    expectedLockVersion: saved.lockVersion,
  });
  const results = await Promise.allSettled([
    publishAdminHomeCarousel(admin(), { expectedLockVersion: published.lockVersion }),
    unpublishAdminHomeCarousel(admin(), { expectedLockVersion: published.lockVersion }),
    saveAdminHomeCarouselDraft(admin(), {
      expectedLockVersion: published.lockVersion,
      items: published.draftSlides,
    }),
  ]);
  expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  expect(results.filter(({ status }) => status === "rejected")).toEqual([
    expect.objectContaining({
      reason: expect.objectContaining({ code: "HOME_CAROUSEL_CONFLICT" }),
    }),
    expect.objectContaining({
      reason: expect.objectContaining({ code: "HOME_CAROUSEL_CONFLICT" }),
    }),
  ]);
  const current = await getAdminHomeCarousel(admin());
  const hidden = await unpublishAdminHomeCarousel(admin(), {
    expectedLockVersion: current.lockVersion,
  });
  expect(hidden.draftSlides).toEqual(saved.draftSlides);
  expect(hidden.publishedSlides).toEqual([]);
  expect(hidden.publishedAt).not.toBeNull();
  await expect(
    publishAdminHomeCarousel(admin(), { expectedLockVersion: current.lockVersion }),
  ).rejects.toMatchObject({ code: "HOME_CAROUSEL_CONFLICT" });
});

afterAll(async () => {
  await sql.end();
});

test("CAROUSEL-002 migration은 운영 콘텐츠를 주입하지 않고 최초 구성의 기본값을 보존한다", async () => {
  expect(await db.select().from(carousel)).toEqual([]);
  await expect(getAdminHomeCarousel(admin())).resolves.toMatchObject({
    id: null,
    lockVersion: 0,
    draftSlides: [],
    publishedSlides: [],
  });
  await expect(getPublicHomeCarousel()).resolves.toEqual({ items: [] });
  const [row] = await db.insert(carousel).values({ placement: "home" }).returning();
  expect(row).toMatchObject({
    placement: "home",
    draftSlides: [],
    publishedSlides: [],
    lockVersion: 1,
    publishedAt: null,
  });
  expect(row!.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
});

test("CAROUSEL-002 두 관리자의 동시 최초 저장은 하나만 성공하고 서버 ID를 발급한다", async () => {
  const results = await Promise.allSettled(
    [admin(), admin()].map((ctx) =>
      saveAdminHomeCarouselDraft(ctx, { expectedLockVersion: 0, items: [item] }),
    ),
  );
  expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  expect(results.find(({ status }) => status === "rejected")).toMatchObject({
    reason: { code: "HOME_CAROUSEL_CONFLICT" },
  });
  expect(await db.select().from(carousel)).toHaveLength(1);
  expect(await events()).toHaveLength(1);
  const saved = await getAdminHomeCarousel(admin());
  expect(saved.lockVersion).toBe(1);
  expect(saved.draftSlides[0]!.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
  await expect(getPublicHomeCarousel()).resolves.toEqual({ items: [] });
});

test("CAROUSEL-002 같은 버전의 동시 수정은 승자만 남기고 ID·순서를 보존한다", async () => {
  const saved = await saveAdminHomeCarouselDraft(admin(), {
    expectedLockVersion: 0,
    items: [item, { ...item, name: "둘째" }],
  });
  const reversed = [...saved.draftSlides].reverse();
  const { writes } = await sql.begin(async (lock) => {
    await lock.unsafe("select id from home_carousel where placement = $1 for update", ["home"]);
    const writes = Promise.allSettled(
      ["수정 A", "수정 B"].map((name) =>
        saveAdminHomeCarouselDraft(admin(), {
          expectedLockVersion: 1,
          items: [{ ...reversed[0]!, name }, reversed[1]!],
        }),
      ),
    );
    // 두 요청 모두 이전 버전을 읽고 UPDATE에서 대기한 뒤 잠금을 푼다.
    await vi.waitFor(
      async () => {
        const [waiting] = await sql`
        select count(*)::int as count from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'
          and query like 'update "home_carousel"%'
      `;
        expect(waiting!.count).toBe(2);
      },
      { timeout: 3000 },
    );
    return { writes };
  });
  const results = await writes;
  expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
  expect(results.find(({ status }) => status === "rejected")).toMatchObject({
    reason: { code: "HOME_CAROUSEL_CONFLICT" },
  });
  const current = await getAdminHomeCarousel(admin());
  expect(current.lockVersion).toBe(2);
  expect(current.draftSlides.map(({ id }) => id)).toEqual(reversed.map(({ id }) => id));
  await expect(
    saveAdminHomeCarouselDraft(admin(), { expectedLockVersion: 1, items: [] }),
  ).rejects.toMatchObject({ code: "HOME_CAROUSEL_CONFLICT" });
  await expect(getAdminHomeCarousel(admin())).resolves.toEqual(current);
  expect(await events()).toHaveLength(2);
});

test("CAROUSEL-001 임의 ID·다른 host·앨범 경로·비정상 object 이름은 저장을 바꾸지 않는다", async () => {
  const saved = await saveAdminHomeCarouselDraft(admin(), {
    expectedLockVersion: 0,
    items: [item],
  });
  await expect(
    saveAdminHomeCarouselDraft(admin(), {
      expectedLockVersion: 1,
      items: [{ ...item, id: createEntityId() }],
    }),
  ).rejects.toMatchObject({ code: "HOME_CAROUSEL_ITEM_INVALID" });
  for (const url of [
    item.image.url.replace(assetBase, `${assetBase}.evil.test`),
    item.image.url.replace("home-carousel", "albums"),
    `${assetBase}/images/home-carousel/arbitrary.webp`,
  ]) {
    await expect(
      saveAdminHomeCarouselDraft(admin(), {
        expectedLockVersion: 1,
        items: [{ ...item, image: { ...item.image, url } }],
      }),
    ).rejects.toMatchObject({ code: "HOME_CAROUSEL_IMAGE_INVALID" });
  }
  await expect(getAdminHomeCarousel(admin())).resolves.toEqual(saved);
  expect(await events()).toHaveLength(1);
});

test("CAROUSEL-002 초안 편집은 공개본을 보존하고 잘못된 저장 내용을 빈 목록으로 숨기지 않는다", async () => {
  const saved = await saveAdminHomeCarouselDraft(admin(), {
    expectedLockVersion: 0,
    items: [item],
  });
  const published = [
    { id: saved.draftSlides[0]!.id, image: item.image, alt: item.alt, href: null },
  ];
  // 공개 service 이전의 공개본 fixture이며 초안 저장이 이를 바꾸지 않아야 한다.
  await db
    .update(carousel)
    .set({ publishedSlides: published, publishedAt: "2026-11-25T00:00:00Z" });
  await saveAdminHomeCarouselDraft(admin(), {
    expectedLockVersion: 1,
    items: [
      {
        ...saved.draftSlides[0]!,
        name: "교체 준비",
        image: { ...item.image, url: item.image.url.replace("webp", "png") },
      },
    ],
  });
  await expect(getPublicHomeCarousel()).resolves.toEqual({ items: published });
  await sql`update home_carousel set draft_slides = '[{}]'::jsonb`;
  await expect(getAdminHomeCarousel(admin())).rejects.toThrow(
    "Stored home carousel contract violation",
  );
  await expect(getPublicHomeCarousel()).resolves.toEqual({ items: published });
  await sql`update home_carousel set published_slides = '[{}]'::jsonb`;
  await expect(getPublicHomeCarousel()).rejects.toThrow(
    "Stored public home carousel contract violation",
  );
});

test("CAROUSEL-001 DB가 초안·공개본의 배열 타입·개수·객체 항목을 보호한다", async () => {
  for (const invalid of [null, {}, [1], [null], [[]], Array(11).fill({})]) {
    for (const field of ["draft_slides", "published_slides"] as const) {
      await expect(sql`
        insert into home_carousel (id, placement, ${sql(field)})
        values (${createEntityId()}, 'home', ${JSON.stringify(invalid)}::jsonb)
      `).rejects.toMatchObject({ code: "23514" });
    }
  }
});

test("CAROUSEL-001 DB가 다른 배치·0 이하 버전과 중복 배치를 거절한다", async () => {
  for (const [placement, version] of [
    ["other", 1],
    ["home", 0],
    ["home", -1],
  ] as const) {
    await expect(sql`
      insert into home_carousel (id, placement, lock_version)
      values (${createEntityId()}, ${placement}, ${version})
    `).rejects.toMatchObject({ code: "23514" });
  }
  await db.insert(carousel).values({ placement: "home" });
  await expect(db.insert(carousel).values({ placement: "home" })).rejects.toMatchObject({
    cause: { code: "23505", constraint_name: "home_carousel_placement_key" },
  });
});
