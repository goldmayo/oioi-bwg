import { createHttpTestServer } from "@oioi-bwg/config/vitest/http";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http as handlers, HttpResponse } from "msw";
import { beforeEach as beforeHttp } from "vitest";
import { afterEach, expect, it, vi } from "vitest";

import { songQueryKeys } from "@/entities/song";
import { waveformQueryKeys } from "@/entities/waveform";

import { http } from "@/shared/api/http-client";
import { ApiError } from "@/shared/api/http-errors";

import { createQueryClientFixture } from "../../../../tests/query-client";

import { WaveformImportButton } from "./WaveformImportButton";

const server = createHttpTestServer(window.location.href);
const createClient = createQueryClientFixture();
beforeHttp(() => {
  vi.spyOn(http, "put");
  vi.spyOn(http, "get");
});

const id = "019a0170-0000-7000-8000-000000000001";
const song = {
  id,
  albumId: id,
  title: "검증곡",
  slug: "test",
  album: { name: "검증 앨범" },
  youtubeId: "abcdefghijk",
  hasOfficialCheer: false,
  isTitle: false,
  isVisible: true,
  order: 1,
  updatedAt: "",
  hasLyrics: true,
  cheerGuides: [],
};
const waveform = {
  durationMs: 20,
  bucketSizeMs: 20,
  generationVersion: 1,
  source: { type: "youtube", id: "abcdefghijk" },
  peaks: {
    version: 1,
    sample_rate: 24000,
    samples_per_pixel: 480,
    bits: 8,
    length: 1,
    data: [-2, 2],
  },
};
const job = {
  id,
  songId: id,
  videoId: "abcdefghijk",
  status: "SUCCEEDED",
  errorCode: null,
  createdAt: "2026-10-31T00:00:00Z",
  finishedAt: "2026-10-31T00:00:00Z",
  editorHref: "/admin/edit/test",
};
afterEach(() => vi.resetAllMocks());
function setup(props: Partial<Parameters<typeof WaveformImportButton>[0]> = {}) {
  const onError = vi.fn();
  const { client, wrapper: Wrapper } = createClient();
  client.setQueryData(waveformQueryKeys.song("admin", id), null);
  client.setQueryData(waveformQueryKeys.song("other", id), null);
  const { unmount } = render(
    <Wrapper>
      <WaveformImportButton
        accountId="admin"
        songId={id}
        videoId="abcdefghijk"
        disabled={false}
        videoChanged={false}
        onError={onError}
        {...props}
      />
    </Wrapper>,
  );
  return { client, onError, unmount };
}
function choose(value = JSON.stringify(waveform)) {
  const file = new File([value], "waveform.json", { type: "application/json" });
  Object.defineProperty(file, "text", { value: () => Promise.resolve(value) });
  fireEvent.change(screen.getByLabelText("waveform JSON 파일"), { target: { files: [file] } });
}
it("파일 등록 후 계정의 waveform을 다시 조회하며 다른 계정 cache는 보존한다", async () => {
  const response = Promise.withResolvers<Response>();
  server.use(handlers.put("*/api/admin/songs/:id/waveform", () => response.promise));
  const { client } = setup();
  choose();
  await waitFor(() => expect(vi.mocked(http.put)).toHaveBeenCalledOnce());
  expect(vi.mocked(http.put)).toHaveBeenCalledWith(`/api/admin/songs/${id}/waveform`, {
    json: waveform,
  });
  expect(
    (screen.getByRole("button", { name: "waveform JSON 등록 중…" }) as HTMLButtonElement).disabled,
  ).toBe(true);
  await act(async () => {
    response.resolve(HttpResponse.json(job));
  });
  expect((await screen.findByRole("link", { name: "등록 결과 확인" })).getAttribute("href")).toBe(
    `/admin/waveform-jobs/${id}`,
  );
  expect(client.getQueryState(waveformQueryKeys.song("admin", id))?.isInvalidated).toBe(true);
  expect(client.getQueryState(waveformQueryKeys.song("other", id))?.isInvalidated).toBe(false);
});
it.each([{ videoChanged: true }, { disabled: true }])(
  "미저장 영상·저장/인가 차단 중에는 등록하지 않는다: %j",
  (props) => {
    setup(props);
    choose();
    expect(
      (screen.getByRole("button", { name: "waveform JSON 등록" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(vi.mocked(http.put)).not.toHaveBeenCalled();
  },
);
it.each([
  "broken",
  "{}",
  JSON.stringify({ ...waveform, source: { type: "youtube", id: "lmnopqrstuv" } }),
  " ".repeat(4 * 1024 * 1024 + 1),
])("잘못된 파일은 HTTP 전송 전에 거절한다 #%#", async (raw) => {
  setup();
  choose(raw);
  expect((await screen.findByRole("alert")).textContent).toBeTruthy();
  expect(vi.mocked(http.put)).not.toHaveBeenCalled();
});
it("인증 오류는 기존 복구로 전달하며 같은 파일을 다시 선택할 수 있다", async () => {
  const error = new ApiError(401, { code: "UNAUTHENTICATED", message: "다시 로그인해 주세요." });
  server.use(
    handlers.put(
      "*/api/admin/songs/:id/waveform",
      () => HttpResponse.json({ code: error.code, message: error.message }, { status: 401 }),
      { once: true },
    ),
    handlers.put("*/api/admin/songs/:id/waveform", () => HttpResponse.json(job)),
  );
  const { onError } = setup();
  choose();
  expect((await screen.findByRole("alert")).textContent).toBe(error.message);
  expect(onError).toHaveBeenCalled();
  expect(vi.mocked(http.put)).toHaveBeenCalledOnce();
  choose();
  expect(await screen.findByRole("link", { name: "등록 결과 확인" })).toBeTruthy();
  expect(vi.mocked(http.put)).toHaveBeenCalledTimes(2);
});

it("등록이 명시적으로 거절되면 응답을 알리고 결과 불명 안내는 생략한다", async () => {
  server.use(
    handlers.put("*/api/admin/songs/:id/waveform", () =>
      HttpResponse.json(
        { code: "WAVEFORM_SOURCE_INVALID", message: "참고 영상을 확인하세요." },
        { status: 409 },
      ),
    ),
  );
  setup();
  choose();
  expect((await screen.findByRole("alert")).textContent).toBe("참고 영상을 확인하세요.");
  expect(screen.queryByRole("button", { name: "현재 파형 확인" })).toBeNull();
  expect(http.get).not.toHaveBeenCalled();
});

it.each([
  { name: "같은 파일", stored: waveform, notice: /현재 파형이 선택한 파일과 일치합니다/ },
  {
    name: "다른 운영자가 교체한 표본",
    stored: { ...waveform, peaks: { ...waveform.peaks, data: [-2, 3] } },
    notice: /다른 담당자의 변경을 덮어쓸 수 있습니다/,
  },
  {
    name: "다른 분석 길이",
    stored: { ...waveform, durationMs: 19 },
    notice: /선택한 파일과 다릅니다/,
  },
  { name: "파형 없음", stored: null, notice: /저장된 파형이 없습니다/ },
])(
  "등록 응답이 유실되면 이전 캐시를 사용하지 않고 최신 곡과 파형만 조회한다 · $name",
  async ({ stored, notice }) => {
    server.use(
      handlers.put("*/api/admin/songs/:id/waveform", () => HttpResponse.error()),
      handlers.get("*/api/admin/songs/:id", () => HttpResponse.json(song)),
      handlers.get("*/api/admin/songs/:id/waveform", () => HttpResponse.json(stored)),
    );
    const { client } = setup();
    client.setQueryData(songQueryKeys.adminInformation(id), { ...song, youtubeId: "lmnopqrstuv" });
    choose();
    const check = await screen.findByRole("button", { name: "현재 파형 확인" });
    expect(http.get).not.toHaveBeenCalled();
    expect(screen.getByLabelText("waveform JSON 파일")).toHaveProperty("disabled", true);
    choose();
    fireEvent.click(check);
    expect(await screen.findByText(notice)).toBeTruthy();
    expect(http.get).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("link", { name: "등록 결과 확인" })).toBeNull();
    expect(client.getQueryData(waveformQueryKeys.song("admin", id))).toEqual(stored);
    expect(client.getQueryData(waveformQueryKeys.song("other", id))).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "확인 마침" }));
    expect(screen.getByRole("button", { name: "waveform JSON 등록" })).toBeTruthy();
    expect(http.put).toHaveBeenCalledOnce();
  },
);

it.each([
  { name: "영상 변경", current: { ...song, youtubeId: "lmnopqrstuv" } },
  { name: "다른 곡", current: { ...song, id: "019a0170-0000-7000-8000-000000000002" } },
])("파형이 같아도 대상을 확인할 수 없으면 등록을 막는다 · $name", async ({ current }) => {
  server.use(
    handlers.put("*/api/admin/songs/:id/waveform", () =>
      HttpResponse.json({ ...job, videoId: "lmnopqrstuv" }),
    ),
    handlers.get("*/api/admin/songs/:id", () => HttpResponse.json(current)),
    handlers.get("*/api/admin/songs/:id/waveform", () => HttpResponse.json(waveform)),
  );
  setup();
  choose();
  fireEvent.click(await screen.findByRole("button", { name: "현재 파형 확인" }));
  await screen.findByText(/곡 또는 참고 영상이 달라졌습니다/);
  expect(screen.queryByRole("button", { name: "확인 마침" })).toBeNull();
  expect(screen.getByLabelText("waveform JSON 파일")).toHaveProperty("disabled", true);
  expect(http.put).toHaveBeenCalledOnce();
});

it("확인 조회가 실패하면 이전 캐시를 일치로 간주하지 않고 재인증 후 다시 조회한다", async () => {
  const denied = Promise.withResolvers<Response>();
  server.use(
    handlers.put("*/api/admin/songs/:id/waveform", () =>
      HttpResponse.json({ code: "INTERNAL_SERVER_ERROR", message: "내부 오류" }, { status: 500 }),
    ),
    handlers.get("*/api/admin/songs/:id", () => HttpResponse.json(song)),
    handlers.get("*/api/admin/songs/:id/waveform", () => denied.promise, { once: true }),
    handlers.get("*/api/admin/songs/:id/waveform", () => HttpResponse.json(waveform)),
  );
  const { client, onError } = setup();
  client.setQueryData(waveformQueryKeys.song("admin", id), waveform);
  choose();
  fireEvent.click(await screen.findByRole("button", { name: "현재 파형 확인" }));
  expect(screen.getByRole("button", { name: "확인 중…" })).toHaveProperty("disabled", true);
  await act(async () => {
    denied.resolve(
      HttpResponse.json({ code: "UNAUTHENTICATED", message: "재인증 필요" }, { status: 401 }),
    );
  });
  await screen.findByText(/현재 파형을 확인하지 못했습니다/);
  expect(onError).toHaveBeenLastCalledWith(expect.objectContaining({ status: 401 }));
  expect(screen.queryByRole("button", { name: "확인 마침" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "파형 다시 확인" }));
  await screen.findByText(/현재 파형이 선택한 파일과 일치합니다/);
  expect(http.get).toHaveBeenCalledTimes(4);
  expect(http.put).toHaveBeenCalledOnce();
});

it("첫 확인 뒤 다른 담당자가 파형을 교체하면 다음 확인에서 차이를 알리고 기존 파일을 재전송하지 않는다", async () => {
  let stored = waveform;
  server.use(
    handlers.put("*/api/admin/songs/:id/waveform", () => HttpResponse.error()),
    handlers.get("*/api/admin/songs/:id", () => HttpResponse.json(song)),
    handlers.get("*/api/admin/songs/:id/waveform", () => HttpResponse.json(stored)),
  );
  const { client } = setup();
  choose();
  fireEvent.click(await screen.findByRole("button", { name: "현재 파형 확인" }));
  await screen.findByText(/현재 파형이 선택한 파일과 일치합니다/);
  stored = { ...waveform, peaks: { ...waveform.peaks, data: [-7, 7] } };
  fireEvent.click(screen.getByRole("button", { name: "파형 다시 확인" }));
  await screen.findByText(/다른 담당자의 변경을 덮어쓸 수 있습니다/);
  expect(client.getQueryData(waveformQueryKeys.song("admin", id))).toEqual(stored);
  expect(http.put).toHaveBeenCalledOnce();
});

it("파일을 읽는 사이 편집기가 닫히면 등록하지 않는다", async () => {
  const { unmount } = setup();
  const read = Promise.withResolvers<string>();
  const file = new File([], "waveform.json");
  Object.defineProperty(file, "text", { value: () => read.promise });
  fireEvent.change(screen.getByLabelText("waveform JSON 파일"), { target: { files: [file] } });
  unmount();
  await act(async () => {
    read.resolve(JSON.stringify(waveform));
  });
  expect(http.put).not.toHaveBeenCalled();
});
