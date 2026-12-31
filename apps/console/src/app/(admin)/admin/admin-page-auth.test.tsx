import { buildAbility } from "@oioi-bwg/server/auth/ability";
import { AppError } from "@oioi-bwg/server/errors/app-error";
import { listAdminAlbums } from "@oioi-bwg/server/services/album-service";
import { getAdminCheerGuideEditor } from "@oioi-bwg/server/services/cheer-guide-draft-service";
import { listAdminCheerGuides } from "@oioi-bwg/server/services/cheer-guide-service";
import { getAdminHomeCarousel } from "@oioi-bwg/server/services/home-carousel-service";
import {
  getAdminSongEditorBySlug,
  getAdminSongInformation,
  listAdminSongs,
} from "@oioi-bwg/server/services/song-service";
import { forbidden, notFound, redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getAdminWorkspaceAuthorization } from "@/server/auth/admin-page-context";
import { getRequestContext } from "@/server/auth/request-context";

import { getConsoleSessionConfig } from "@/shared/config/console-runtime";

import AdminAccountsPage from "../admin-accounts/page";

import AdminAlbumsPage from "./albums/page";
import GuideEditPage from "./cheer-guides/[id]/edit/page";
import AdminCheerGuidesPage from "./cheer-guides/page";
import AdminLyricsEditPage from "./edit/[slug]/page";
import HomeCarouselPage from "./home-carousel/page";
import AdminPage from "./page";
import AdminSongsPage from "./songs/page";

vi.mock("next/server", () => ({ connection: vi.fn() }));
vi.mock("@/server/auth/admin-access", () => ({ adminAccessEnabled: () => true }));
vi.mock("../admin-accounts/_ui/AdminAccounts", () => ({ AdminAccounts: () => null }));
vi.mock("@/server/auth/request-context", () => {
  const getRequestContext = vi.fn();
  return {
    getRequestContext,
    getRequestAuthorization: async () => ({
      context: await getRequestContext(),
      decision: "unknown",
      rejectionLogged: false,
    }),
  };
});
vi.mock("@/shared/config/console-runtime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/config/console-runtime")>()),
  getConsoleSessionConfig: vi.fn(),
}));
vi.mock("@/features/auth", () => ({
  authAbilityQueryKeys: { ability: () => ["auth", "ability"] },
}));
vi.mock("@oioi-bwg/server/services/cheer-guide-draft-service", () => ({
  getAdminCheerGuideEditor: vi.fn(),
}));
vi.mock("./cheer-guides/[id]/edit/_ui/GuideDraftEditor", () => ({ GuideDraftEditor: () => null }));
vi.mock("@oioi-bwg/server/services/cheer-guide-service", () => ({ listAdminCheerGuides: vi.fn() }));
vi.mock("./cheer-guides/_ui/AdminGuideList", () => ({ AdminGuideList: () => null }));
vi.mock("@oioi-bwg/server/services/album-service", () => ({ listAdminAlbums: vi.fn() }));
vi.mock("@oioi-bwg/server/services/song-service", () => ({
  listAdminSongs: vi.fn(),
  getAdminSongEditorBySlug: vi.fn(),
  getAdminSongInformation: vi.fn(),
}));
vi.mock("./albums/_ui/AdminAlbumManager", () => ({ AdminAlbumManager: () => null }));
vi.mock("@oioi-bwg/server/services/home-carousel-service", () => ({
  getAdminHomeCarousel: vi.fn(),
}));
vi.mock("./home-carousel/_ui/home-carousel-editor", () => ({ HomeCarouselEditor: () => null }));
vi.mock("./songs/_ui/AdminSongManager", () => ({ AdminSongManager: () => null }));
vi.mock("./edit/[slug]/_ui/AdminLyricsEditor", () => ({ AdminLyricsEditor: () => null }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), forbidden: vi.fn(), notFound: vi.fn() }));

const login = new Error("login requested");
const denied = new Error("access denied");
const missing = new Error("not found");
const pages = [
  ["home carousel", () => HomeCarouselPage(), getAdminHomeCarousel],
  [
    "guide edit",
    () =>
      GuideEditPage({
        params: Promise.resolve({ id: "019a0170-0000-7000-8000-000000000001" }),
      }),
    getAdminCheerGuideEditor,
  ],
  ["dashboard", () => AdminPage(), listAdminCheerGuides],
  ["albums", () => AdminAlbumsPage(), listAdminAlbums],
  ["songs", () => AdminSongsPage(), listAdminSongs],
  ["cheer-guides", () => AdminCheerGuidesPage(), listAdminCheerGuides],
  [
    "edit",
    () => AdminLyricsEditPage({ params: Promise.resolve({ slug: "test-song" }) }),
    getAdminSongEditorBySlug,
  ],
] as const;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(redirect).mockImplementation(() => {
    throw login;
  });
  vi.mocked(forbidden).mockImplementation(() => {
    throw denied;
  });
  vi.mocked(notFound).mockImplementation(() => {
    throw missing;
  });
  vi.mocked(getRequestContext).mockResolvedValue({
    user: { id: "019a0170-0000-7000-8000-00000000002a" },
    ability: buildAbility({ accountId: "019a0170-0000-7000-8000-00000000002a", role: "ADMIN" }),
  });
  vi.mocked(listAdminAlbums).mockResolvedValue({ items: [], nextCursor: null });
  vi.mocked(listAdminSongs).mockResolvedValue({ items: [], nextCursor: null });
  vi.mocked(listAdminCheerGuides).mockResolvedValue({ items: [], nextCursor: null });
});

it("새 인증이 활성화된 요청의 세션 만료 시 관리자 로그인으로 보낸다", async () => {
  vi.mocked(getConsoleSessionConfig).mockReturnValueOnce({
    baseURL: "http://localhost",
    organizationId: "organization",
    secret: "fixture",
  });
  vi.mocked(getRequestContext).mockResolvedValue({
    user: null,
    ability: buildAbility({ accountId: null, role: null }),
  });
  await expect(HomeCarouselPage()).rejects.toBe(login);
  expect(redirect).toHaveBeenCalledWith("/admin-access");
});

it("Operator 전용 계정은 셸과 모든 관리 화면에서 서비스 호출 전에 차단한다", async () => {
  const user = { id: "019a0170-0000-7000-8000-00000000002a" };
  const ability = buildAbility({ accountId: user.id, role: null });
  ability.update([{ action: ["read", "register"], subject: "WaveformSource" }]);
  vi.mocked(getRequestContext).mockResolvedValue({ user, ability });
  await expect(getAdminWorkspaceAuthorization()).rejects.toBe(denied);
  await expect(AdminAccountsPage()).rejects.toBe(denied);
  for (const [, render, service] of pages) {
    await expect(render()).rejects.toBe(denied);
    expect(service).not.toHaveBeenCalled();
  }
});

it("홈 이미지 조회 권한으로 셸과 캐러셀을 열 수 있어도 다른 업무 URL은 차단한다", async () => {
  const user = { id: "019a0170-0000-7000-8000-00000000002a" };
  const ability = buildAbility({ accountId: user.id, role: null });
  ability.update([{ action: "read", subject: "HomeCarousel" }]);
  vi.mocked(getRequestContext).mockResolvedValue({ user, ability });
  const failure = new Error("service reached");
  vi.mocked(getAdminHomeCarousel).mockRejectedValueOnce(failure);
  await expect(getAdminWorkspaceAuthorization()).resolves.toMatchObject({ context: { user } });
  await expect(HomeCarouselPage()).rejects.toBe(failure);
  await expect(AdminAccountsPage()).rejects.toBe(denied);
  for (const [name, render, service] of pages) {
    if (name === "home carousel") continue;
    await expect(render()).rejects.toBe(denied);
    expect(service).not.toHaveBeenCalled();
  }
});

describe.each(pages)("%s RSC auth delivery", (_name, render, service) => {
  it("requests login without calling a protected service for a guest", async () => {
    vi.mocked(getRequestContext).mockResolvedValue({
      user: null,
      ability: buildAbility({ accountId: null, role: null }),
    });
    await expect(render()).rejects.toBe(login);
    expect(listAdminAlbums).not.toHaveBeenCalled();
    expect(listAdminSongs).not.toHaveBeenCalled();
    expect(listAdminCheerGuides).not.toHaveBeenCalled();
    expect(getAdminSongEditorBySlug).not.toHaveBeenCalled();
  });

  it("requests access denial before a service for an authenticated non-admin", async () => {
    vi.mocked(getRequestContext).mockResolvedValue({
      user: { id: "019a0170-0000-7000-8000-00000000002a" },
      ability: buildAbility({ accountId: "019a0170-0000-7000-8000-00000000002a", role: "USER" }),
    });
    await expect(render()).rejects.toBe(denied);
    expect(service).not.toHaveBeenCalled();
  });

  it.each([
    ["UNAUTHENTICATED", login],
    ["FORBIDDEN", denied],
  ] as const)("translates service %s", async (code, signal) => {
    vi.mocked(service).mockRejectedValue(new AppError(code));
    await expect(render()).rejects.toBe(signal);
  });

  it("leaves an unexpected service failure for Next error capture", async () => {
    const failure = new TypeError("unexpected service failure");
    vi.mocked(service).mockRejectedValue(failure);
    await expect(render()).rejects.toBe(failure);
    expect(redirect).not.toHaveBeenCalled();
    expect(forbidden).not.toHaveBeenCalled();
  });
});

it("keeps the editor not-found response after successful authentication", async () => {
  vi.mocked(getAdminSongEditorBySlug).mockResolvedValue(undefined);
  await expect(
    AdminLyricsEditPage({ params: Promise.resolve({ slug: "missing-song" }) }),
  ).rejects.toBe(missing);
  expect(redirect).not.toHaveBeenCalled();
  expect(forbidden).not.toHaveBeenCalled();
});

const songId = "019a0170-0000-7000-8000-000000000010";
const guideId = "019a0170-0000-7000-8000-000000000001";
const otherModeId = "019a0170-0000-7000-8000-000000000002";
function editorFixture() {
  vi.mocked(getAdminSongEditorBySlug).mockResolvedValue({
    id: songId,
    title: "곡",
    lyrics: [],
    youtubeId: "video",
    guideWrite: { guideId, lockVersion: 1 },
  } as never);
  vi.mocked(getAdminSongInformation).mockResolvedValue({
    cheerGuides: [
      { id: guideId, draftEditorAvailable: true },
      { id: otherModeId, draftEditorAvailable: true },
    ],
  } as never);
}
it("곡에 속하지 않거나 잘못된 Guide 요청은 새 편집기로 연결하지 않는다", async () => {
  editorFixture();
  for (const requested of ["bad", "019a0170-0000-7000-8000-000000000003", [guideId, guideId]]) {
    await expect(
      AdminLyricsEditPage({
        params: Promise.resolve({ slug: "song" }),
        searchParams: Promise.resolve({ guideId: requested }),
      }),
    ).rejects.toBe(missing);
  }
  expect(redirect).not.toHaveBeenCalled();
});
it("명시한 다른 공연 모드도 해당 곡의 Guide이면 작업본 편집기로 연결한다", async () => {
  editorFixture();
  await expect(
    AdminLyricsEditPage({
      params: Promise.resolve({ slug: "song" }),
      searchParams: Promise.resolve({ guideId: otherModeId, returnTo: "//evil.test" }),
    }),
  ).rejects.toBe(login);
  expect(redirect).toHaveBeenCalledWith(
    `/admin/cheer-guides/${otherModeId}/edit?returnTo=${encodeURIComponent(`/admin/songs/${songId}`)}`,
  );
});
it("공연 모드가 없는 곡 URL에서는 곡 정보에서 모드를 선택한다", async () => {
  editorFixture();
  await expect(AdminLyricsEditPage({ params: Promise.resolve({ slug: "song" }) })).rejects.toBe(
    login,
  );
  expect(redirect).toHaveBeenCalledWith(`/admin/songs/${songId}#song-guides`);
});
it("응원법이 없는 곡의 기존 가사 편집은 유지한다", async () => {
  editorFixture();
  vi.mocked(getAdminSongInformation).mockResolvedValue({ cheerGuides: [] } as never);
  expect(await AdminLyricsEditPage({ params: Promise.resolve({ slug: "song" }) })).toBeTruthy();
  expect(redirect).not.toHaveBeenCalled();
});
it("내용 이력이 없는 Guide는 편집 진입을 허용하지 않는다", async () => {
  editorFixture();
  vi.mocked(getAdminSongInformation).mockResolvedValue({
    cheerGuides: [{ id: guideId, draftEditorAvailable: false }],
  } as never);
  await expect(
    AdminLyricsEditPage({
      params: Promise.resolve({ slug: "song" }),
      searchParams: Promise.resolve({ guideId }),
    }),
  ).rejects.toBe(missing);
});
it.each([
  ["UNAUTHENTICATED", login],
  ["FORBIDDEN", denied],
] as const)("추가 조회의 %s도 RSC 인증 응답으로 처리한다", async (code, signal) => {
  editorFixture();
  vi.mocked(getAdminSongInformation).mockRejectedValue(new AppError(code));
  await expect(AdminLyricsEditPage({ params: Promise.resolve({ slug: "song" }) })).rejects.toBe(
    signal,
  );
});

it("Guide 편집은 전역 브레드크럼에 제목을 전달하고 별도 복귀 바를 주입하지 않는다", async () => {
  vi.mocked(getAdminCheerGuideEditor).mockResolvedValue({
    id: guideId,
    mode: "FESTIVAL",
    lockVersion: 1,
    song: { id: songId, title: "곡", albumName: "앨범", currentYoutubeId: "video" },
    referenceYoutubeId: "video",
    lyrics: [],
  });
  const page = await GuideEditPage({
    params: Promise.resolve({ id: guideId }),
    searchParams: Promise.resolve({ returnTo: "/admin/cheer-guides?mode=FESTIVAL&page=2" }),
  });
  expect(page.props.children[0].props.title).toBe("곡 · 페스티벌 편집");
  expect(page.props.children[1].props.id).toBe(guideId);
  expect(page.props.children[1].props.returnTo).toBeUndefined();
  expect(page.props.children[0].props.parentHref).toBe("/admin/cheer-guides?mode=FESTIVAL&page=2");
  expect(page.props.children[0].props.guideSongId).toBe(songId);
});
it("Guide 편집의 없는 대상은 404이고 잘못된 UUID는 조회 전에 차단한다", async () => {
  vi.mocked(getAdminCheerGuideEditor).mockRejectedValue(new AppError("CHEER_GUIDE_NOT_FOUND"));
  await expect(GuideEditPage({ params: Promise.resolve({ id: guideId }) })).rejects.toBe(missing);
  vi.mocked(getAdminCheerGuideEditor).mockClear();
  await expect(GuideEditPage({ params: Promise.resolve({ id: "bad" }) })).rejects.toBe(missing);
  expect(getAdminCheerGuideEditor).not.toHaveBeenCalled();
});
