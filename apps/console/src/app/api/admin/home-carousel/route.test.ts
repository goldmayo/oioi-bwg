// @vitest-environment node
import { buildAbility, createEmptyAbility } from "@oioi-bwg/server/auth/ability";
import { AppError } from "@oioi-bwg/server/errors/app-error";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  auth: vi.fn(),
  authorizeSession: vi.fn(),
  get: vi.fn(),
  save: vi.fn(),
  publish: vi.fn(),
  hide: vi.fn(),
  upload: vi.fn(),
}));
vi.mock("@/server/auth/request-context", () => ({ getRequestAuthorization: state.auth }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ cookie: "test=session" }) }));
vi.mock("@oioi-bwg/server/services/console-request-authorization", () => ({
  createConsoleRequestAuthorization: () => state.authorizeSession,
}));
vi.mock("@oioi-bwg/server/services/home-carousel-service", () => ({
  getAdminHomeCarousel: state.get,
  saveAdminHomeCarouselDraft: state.save,
  publishAdminHomeCarousel: state.publish,
  unpublishAdminHomeCarousel: state.hide,
}));
vi.mock("@oioi-bwg/server/services/home-carousel-image-service", () => ({
  uploadHomeCarouselImage: state.upload,
}));
import { PUT } from "./draft/route";
import { POST as upload } from "./images/route";
import { POST as publish } from "./publish/route";
import { GET } from "./route";
import { POST as hide } from "./unpublish/route";

const id = "019a0170-0000-7000-8000-000000000001";
const dto = {
  id,
  lockVersion: 1,
  draftSlides: [],
  publishedSlides: [],
  updatedAt: "2026-11-24T00:00:00.000Z",
  publishedAt: null,
};
const context = { user: { id }, ability: buildAbility({ accountId: id, role: "ADMIN" }) };
const request = (body: unknown, method = "POST", origin = "http://127.0.0.1:3001") =>
  new Request("http://127.0.0.1:3001/api/admin/home-carousel", {
    method,
    headers: { Origin: origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
beforeEach(() => {
  vi.clearAllMocks();
  state.auth.mockResolvedValue({ context, decision: "allowed", rejectionLogged: false });
  for (const service of [state.get, state.save, state.publish, state.hide])
    service.mockResolvedValue(dto);
});
it("조회와 초안·공개·숨김은 검증한 DTO를 반환하고 공개 요청은 본문 콘텐츠를 받지 않는다", async () => {
  expect((await GET()).status).toBe(200);
  expect((await PUT(request({ expectedLockVersion: 0, items: [] }, "PUT"))).status).toBe(200);
  expect((await publish(request({ expectedLockVersion: 1 }))).status).toBe(200);
  expect((await hide(request({ expectedLockVersion: 1 }))).status).toBe(200);
  expect(state.publish).toHaveBeenCalledWith(context, { expectedLockVersion: 1 });
  state.publish.mockClear();
  expect((await publish(request({ expectedLockVersion: 1, items: [] }))).status).toBe(400);
  expect(state.publish).not.toHaveBeenCalled();
});
it.each([
  ["USER", 403],
  ["REVIEWER", 403],
  [null, 401],
] as const)("관리 권한 %s는 body를 읽기 전에 모든 mutation을 거절한다", async (role, status) => {
  const user = role ? { id } : null;
  state.auth.mockResolvedValue({
    context: { user, ability: buildAbility({ accountId: user?.id ?? null, role }) },
  });
  for (const handler of [PUT, publish, hide, upload]) {
    const input = request({ expectedLockVersion: 1 });
    const read = vi.spyOn(input, "json");
    expect((await handler(input)).status).toBe(status);
    expect(input.bodyUsed).toBe(false);
    expect(read).not.toHaveBeenCalled();
  }
  expect(state.save).not.toHaveBeenCalled();
  expect(state.upload).not.toHaveBeenCalled();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

function useLocalSession() {
  vi.stubEnv("NEXT_PUBLIC_APP_ENV", "local");
  vi.stubEnv("CONSOLE_ORIGIN", "http://127.0.0.1:3001");
  vi.stubEnv("CONSOLE_LOCAL_BETTER_AUTH_ORGANIZATION_ID", id);
  vi.stubEnv("CONSOLE_LOCAL_BETTER_AUTH_SECRET", "x".repeat(32));
}

it("로컬 세션 거절 후 Auth.js 관리자로 대체하지 않는다", async () => {
  useLocalSession();
  state.authorizeSession.mockRejectedValueOnce(new AppError("UNAUTHENTICATED"));
  expect((await GET()).status).toBe(401);
  expect(state.authorizeSession).toHaveBeenCalledWith("test=session");
  expect(state.auth).not.toHaveBeenCalled();
  expect(state.get).not.toHaveBeenCalled();
});

it("초안 편집자는 저장만 가능하며 업로드와 공개 변경은 본문을 읽기 전에 거절한다", async () => {
  useLocalSession();
  const ability = createEmptyAbility();
  ability.update([{ action: ["read", "update"], subject: "HomeCarousel" }]);
  state.authorizeSession.mockResolvedValue({ context: { user: { id }, ability }, mfaVersion: 3 });
  expect((await PUT(request({ expectedLockVersion: 0, items: [] }, "PUT"))).status).toBe(200);
  for (const handler of [upload, publish, hide]) {
    const input = request({ expectedLockVersion: 1 });
    expect((await handler(input)).status).toBe(403);
    expect(input.bodyUsed).toBe(false);
  }
});

it("다른 origin, 큰 JSON과 저장 경합을 명시적인 실패로 반환한다", async () => {
  expect(
    (await publish(request({ expectedLockVersion: 1 }, "POST", "https://evil.example"))).status,
  ).toBe(403);
  expect((await PUT(request({ items: "x".repeat(256 * 1024) }, "PUT"))).status).toBe(413);
  state.publish.mockRejectedValue(new AppError("HOME_CAROUSEL_CONFLICT"));
  const response = await publish(request({ expectedLockVersion: 1 }));
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ code: "HOME_CAROUSEL_CONFLICT" });
});
it("multipart 파일 한 개만 허용하고 파일·본문 제한을 적용한다", async () => {
  const image = {
    url: "https://assets.example.test/images/home-carousel/" + id + ".webp",
    width: 80,
    height: 30,
  };
  state.upload.mockResolvedValue(image);
  const form = new FormData();
  form.set("file", new File(["fixture"], "test.png", { type: "image/png" }));
  const make = (body: FormData) =>
    new Request("http://127.0.0.1:3001/api/admin/home-carousel/images", {
      method: "POST",
      headers: { Origin: "http://127.0.0.1:3001" },
      body,
    });
  expect((await upload(make(form))).status).toBe(201);
  expect(state.upload).toHaveBeenCalledOnce();
  form.set("extra", "x");
  expect((await upload(make(form))).status).toBe(400);
  form.delete("extra");
  form.set("file", new File([new Uint8Array(5 * 1024 * 1024 + 1)], "x.png", { type: "image/png" }));
  expect((await upload(make(form))).status).toBe(413);
  const oversized = make(form);
  oversized.headers.set("content-length", String(7 * 1024 * 1024));
  expect((await upload(oversized)).status).toBe(413);
  expect(oversized.bodyUsed).toBe(false);
});
