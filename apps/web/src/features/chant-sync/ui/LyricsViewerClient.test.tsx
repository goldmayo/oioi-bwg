import { useEffect } from "react";
import type { LyricLine, PublishedCheerGuide } from "@oioi-bwg/contracts/song";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import gsap from "gsap";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { LyricsViewerClient } from "./LyricsViewerClient";

const life = vi.hoisted(() => ({
  created: vi.fn(),
  destroyed: vi.fn(),
  seek: vi.fn(),
  toast: vi.fn(),
  error: vi.fn(),
  timeUpdate: undefined as ((time: number) => void) | undefined,
}));
vi.mock("@/shared/model/useAdWatcher", () => ({ useAdWatcher: () => false }));
vi.mock("sonner", () => ({ toast: Object.assign(life.toast, { error: life.error }) }));
vi.mock("@/shared/ui/YouTubePlayer", () => ({
  YouTubePlayer: ({
    onPlayerReady,
    onTimeUpdate,
  }: {
    onPlayerReady: (player: unknown) => void;
    onTimeUpdate: (time: number) => void;
  }) => {
    useEffect(() => {
      life.timeUpdate = onTimeUpdate;
    }, [onTimeUpdate]);
    useEffect(() => {
      life.created();
      onPlayerReady({ getCurrentTime: () => 3.2, seekTo: life.seek });
      return () => {
        life.destroyed();
      };
    }, [onPlayerReady]);
    return <div data-testid="player" />;
  },
}));
const lyrics = (text: string) => [
  { startTime: 1, isExtra: false, segments: [{ text, isCheer: true, isEcho: false }] },
];
const guides: PublishedCheerGuide[] = [
  {
    id: "019a0170-0000-7000-8000-000000000001",
    mode: "CONCERT",
    sourceType: "FANDOM",
    sourceUrl: null,
    guideVideoUrl: null,
    description: null,
    lyrics: lyrics("콘서트 응원"),
  },
  {
    id: "019a0170-0000-7000-8000-000000000002",
    mode: "FESTIVAL",
    sourceType: "OFFICIAL",
    sourceUrl: "https://example.invalid/official",
    guideVideoUrl: "https://youtu.be/guide",
    description: null,
    lyrics: lyrics("페스티벌 응원"),
  },
];
const writeText = vi.fn();
const album = { name: "앨범", imageSlug: "album", imgUrl: "", color: "#000000", songs: [] };
function view(cheerGuides: PublishedCheerGuide[] | undefined = guides, searchParams = "") {
  const onUrlUpdate = vi.fn();
  render(
    <NuqsTestingAdapter
      hasMemory
      resetUrlUpdateQueueOnMount={false}
      searchParams={searchParams}
      onUrlUpdate={onUrlUpdate}
    >
      <LyricsViewerClient
        album={album}
        song={{
          id: guides[0].id,
          title: "곡",
          youtubeId: "video",
          lyrics: lyrics("과거 응원"),
          cheerGuides,
        }}
      />
    </NuqsTestingAdapter>,
  );
  return onUrlUpdate;
}
beforeEach(() => {
  vi.clearAllMocks();
  life.timeUpdate = undefined;
  writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
  window.history.replaceState({}, "", "/songs/preview?keep=1");
});
afterEach(() => cleanup());

function scrollView() {
  view([
    {
      ...guides[0],
      lyrics: [
        {
          startTime: 1,
          isExtra: false,
          segments: [{ text: "첫 가사", isCheer: false, isEcho: false }],
        },
        {
          startTime: 4,
          isExtra: true,
          segments: [
            { text: "첫 구호", isCheer: true, isEcho: false },
            { text: "다음 구호", isCheer: true, isEcho: false, startTimeOffset: 0.5 },
          ],
        },
        {
          startTime: 8,
          isExtra: false,
          segments: [{ text: "다음 가사", isCheer: false, isEcho: false }],
        },
      ],
    },
  ]);
  const region = screen.getByRole("region", { name: "응원법 가사" });
  const box = { x: 0, y: 100, top: 100, bottom: 700, left: 0, right: 600, width: 600, height: 600 };
  vi.spyOn(region, "getBoundingClientRect").mockReturnValue({ ...box, toJSON: () => box });
  Object.defineProperties(region, {
    clientHeight: { configurable: true, value: 600 },
    scrollHeight: { configurable: true, value: 2400 },
  });
  region.scrollTop = 100;
  [...region.querySelectorAll("button")].forEach((line, index) => {
    Object.defineProperty(line, "offsetHeight", { configurable: true, value: 40 });
    vi.spyOn(line, "getBoundingClientRect").mockImplementation(() => {
      const top = box.top + 600 + index * 120 - region.scrollTop;
      return { ...box, y: top, top, bottom: top + 40, height: 40, toJSON: () => box };
    });
  });
  return region;
}

it("정상 모션은 중간 프레임을 거치며 브라우저의 위치 보정으로 추적을 중단하지 않는다", () => {
  const region = scrollView();
  act(() => life.timeUpdate?.(1.2));
  const tween = gsap.getTweensOf(region)[0];
  expect(tween.duration()).toBe(0.45);
  act(() => {
    tween.progress(0.25);
  });
  expect(region.scrollTop).toBeGreaterThan(100);
  expect(region.scrollTop).toBeLessThan(320);

  // 줄바꿈·초점·모바일 뷰포트 보정은 사용자 입력 없이도 scrollTop을 바꿀 수 있다.
  region.scrollTop += 20;
  act(() => {
    tween.progress(0.5);
  });
  expect(region).toHaveAttribute("data-following", "true");
  expect(screen.queryByRole("button", { name: "현재 가사로" })).not.toBeInTheDocument();
  expect(region.scrollTop).toBeGreaterThan(250);
  expect(region.scrollTop).toBeLessThan(320);
  act(() => {
    tween.progress(1);
  });
  expect(region.scrollTop).toBeCloseTo(320);
});

it("다음 줄로 재타깃해도 되돌리지 않고 같은 줄의 조각·시각 갱신은 모션을 재시작하지 않는다", () => {
  const region = scrollView();
  act(() => life.timeUpdate?.(1.2));
  const first = gsap.getTweensOf(region)[0];
  act(() => {
    first.progress(0.25);
  });
  const previousTop = region.scrollTop;
  act(() => life.timeUpdate?.(4.1));
  const next = gsap.getTweensOf(region).find((tween) => tween !== first)!;
  act(() => {
    next.progress(0.001);
  });
  expect(region.scrollTop).toBeGreaterThanOrEqual(previousTop);
  expect(region.scrollTop - previousTop).toBeLessThan(1);
  expect(gsap.getTweensOf(region)).not.toContain(first);

  act(() => life.timeUpdate?.(4.6));
  expect(gsap.getTweensOf(region)).toEqual([next]);
  act(() => life.timeUpdate?.(4.9));
  expect(gsap.getTweensOf(region)).toEqual([next]);
  fireEvent.wheel(region, { deltaY: 80 });
  expect(gsap.getTweensOf(region)).toHaveLength(0);
  expect(region).toHaveAttribute("data-following", "false");
  act(() => life.timeUpdate?.(8.1));
  expect(gsap.getTweensOf(region)).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "현재 가사로" }));
  expect(region).toHaveAttribute("data-following", "true");
  expect(gsap.getTweensOf(region)).toHaveLength(1);
  expect(life.seek).not.toHaveBeenCalled();
});

it("모션 감소에서는 중간 이동 없이 현재 줄 위치와 추적 상태를 맞춘다", () => {
  const media = window.matchMedia;
  window.matchMedia = (query) => ({ ...media(query), matches: true });
  try {
    const region = scrollView();
    act(() => life.timeUpdate?.(1.2));
    expect(region.scrollTop).toBeCloseTo(320);
    expect(gsap.getTweensOf(region)).toHaveLength(0);
    expect(screen.getByRole("button", { name: "첫 가사" })).toHaveAttribute("aria-current", "true");
    expect(region).toHaveAttribute("data-following", "true");
  } finally {
    window.matchMedia = media;
  }
});

it("수동 스크롤 뒤에는 현재 줄이 바뀌어도 탐색 모드를 유지하고 명시한 복귀만 추적을 재개한다", () => {
  view();
  const region = screen.getByRole("region", { name: "응원법 가사" });
  fireEvent.wheel(region, { deltaY: 200 });
  expect(screen.getByRole("button", { name: "현재 가사로" })).toBeInTheDocument();
  act(() => life.timeUpdate?.(1.2));
  expect(screen.getByRole("button", { name: "콘서트 응원" })).toHaveAttribute(
    "aria-current",
    "true",
  );
  act(() => life.timeUpdate?.(0));
  expect(screen.getByRole("button", { name: "현재 가사로" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "현재 가사로" }));
  expect(screen.queryByRole("button", { name: "현재 가사로" })).not.toBeInTheDocument();
  expect(life.seek).not.toHaveBeenCalled();
});

it("터치 이동과 키보드 탐색도 추적을 멈추고 가사 선택으로 재개할 수 있다", () => {
  view();
  const region = screen.getByRole("region", { name: "응원법 가사" });
  fireEvent.touchStart(region, { touches: [{ clientY: 100 }] });
  fireEvent.touchMove(region, { touches: [{ clientY: 140 }] });
  expect(screen.getByRole("button", { name: "현재 가사로" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "콘서트 응원" }));
  expect(screen.queryByRole("button", { name: "현재 가사로" })).not.toBeInTheDocument();
  expect(life.seek).toHaveBeenCalledWith(1, true);
  fireEvent.keyDown(region, { key: "PageDown" });
  expect(screen.getByRole("button", { name: "현재 가사로" })).toBeInTheDocument();
});

it("모드·출처·URL을 바꾸면서 재생기와 현재 시각을 유지하고 선택한 링크를 복사한다", async () => {
  const onUrlUpdate = view();
  const player = screen.getByTestId("player");
  expect(screen.getByText("콘서트 응원")).toBeInTheDocument();
  expect(screen.getByText("팬덤", { exact: true })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("radio", { name: "페스티벌" }));
  await screen.findByText("페스티벌 응원");
  expect(screen.getByText("공식", { exact: true })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "곡과 응원법 정보" }));
  expect(screen.getByRole("link", { name: "원본 보기" })).toHaveAttribute(
    "href",
    guides[1].sourceUrl,
  );
  expect(screen.getByRole("link", { name: "응원법 영상 보기" })).toBeInTheDocument();
  await waitFor(() => expect(onUrlUpdate).toHaveBeenCalled());
  expect(onUrlUpdate.mock.calls.at(-1)![0].searchParams.get("guide")).toBe(guides[1].id);
  expect(screen.getByTestId("player")).toBe(player);
  expect(life.created).toHaveBeenCalledOnce();
  expect(life.destroyed).not.toHaveBeenCalled();
  expect(life.seek).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "페스티벌 응원" }));
  expect(life.seek).toHaveBeenCalledWith(1, true);
  expect(screen.getByRole("button", { name: "페스티벌 응원" })).toHaveAttribute(
    "aria-current",
    "true",
  );
  fireEvent.click(screen.getByRole("button", { name: "공유하기" }));
  await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
  const copied = new URL(writeText.mock.calls[0][0]);
  expect(copied.searchParams.get("guide")).toBe(guides[1].id);
  expect(copied.searchParams.get("keep")).toBe("1");
  expect(life.toast).toHaveBeenCalledWith("응원법 링크를 복사했어요.");
});
it.each(["invalid", "019a0170-0000-7000-8000-000000000099"])(
  "잘못된·다른 곡·미공개 ID %s는 기본 응원법으로 정규화한다",
  async (id) => {
    const update = view(guides, `?guide=${id}&keep=1`);
    expect(screen.getByText("콘서트 응원")).toBeInTheDocument();
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(update.mock.calls.at(-1)![0].searchParams.get("guide")).toBeNull();
    expect(update.mock.calls.at(-1)![0].searchParams.get("keep")).toBe("1");
  },
);
it("공개 항목이 하나면 선택기를 숨기고 공유 URL의 선택을 읽는다", () => {
  view([guides[1]], `?guide=${guides[1].id}`);
  expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  expect(screen.getByText("페스티벌 응원")).toBeInTheDocument();
});
it("공개 항목이 0개면 예전 본문을 다시 표시하지 않는다", () => {
  view([]);
  expect(screen.queryByText("과거 응원")).not.toBeInTheDocument();
  expect(screen.getByText("아직 공개된 응원법이 없어요.")).toBeInTheDocument();
});
it("복사가 실패하면 선택을 보존하고 재시도 안내를 표시한다", async () => {
  writeText.mockRejectedValueOnce(new Error("denied"));
  view(guides, `?guide=${guides[1].id}`);
  fireEvent.click(screen.getByRole("button", { name: "공유하기" }));
  await waitFor(() =>
    expect(life.error).toHaveBeenCalledWith("링크를 복사하지 못했어요. 다시 시도해 주세요."),
  );
  expect(screen.getByRole("radio", { name: "페스티벌" })).toBeChecked();
});

it("이관 전 곡은 기존 가사를 유지하고 출처를 임의 표시하지 않는다", () => {
  render(
    <NuqsTestingAdapter resetUrlUpdateQueueOnMount={false}>
      <LyricsViewerClient
        song={{ id: guides[0].id, title: "곡", youtubeId: "video", lyrics: lyrics("기존 가사") }}
      />
    </NuqsTestingAdapter>,
  );
  expect(screen.getByText("기존 가사")).toBeInTheDocument();
  expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  expect(screen.queryByText("팬덤", { exact: true })).not.toBeInTheDocument();
});

it("기기 기본 공유에 현재 응원법 URL을 전달하고 링크를 자동 복사하지 않는다", async () => {
  const share = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "share", { configurable: true, value: share });
  view();
  fireEvent.click(screen.getByRole("button", { name: "공유하기" }));
  await waitFor(() => expect(share).toHaveBeenCalledOnce());
  expect(new URL(share.mock.calls[0][0].url).searchParams.get("guide")).toBe(guides[0].id);
  expect(writeText).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "곡과 응원법 정보" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
});
it.each(["AbortError", "NotAllowedError"])("기본 공유 %s 후 자동 복사하지 않는다", async (name) => {
  Object.defineProperty(navigator, "share", {
    configurable: true,
    value: vi.fn().mockRejectedValue(new DOMException("실패", name)),
  });
  view();
  fireEvent.click(screen.getByRole("button", { name: "공유하기" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "공유하기" })).not.toBeDisabled());
  expect(writeText).not.toHaveBeenCalled();
  if (name === "AbortError") expect(life.error).not.toHaveBeenCalled();
  else expect(life.error).toHaveBeenCalledWith("공유하지 못했어요. 다시 시도해 주세요.");
});
it("출처는 링크가 아니며 동일한 영상·원본 URL은 펼친 정보에서 한 번만 제공한다", () => {
  view([{ ...guides[1], sourceUrl: guides[1].guideVideoUrl }]);
  expect(screen.queryByRole("link", { name: "응원법 영상 보기" })).not.toBeInTheDocument();
  expect(screen.getByText("공식", { exact: true }).closest("a")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "곡과 응원법 정보" }));
  expect(screen.getAllByRole("link", { name: "응원법 영상 보기" })).toHaveLength(1);
  expect(screen.queryByRole("link", { name: "원본 보기" })).not.toBeInTheDocument();
});

it("강조 편집으로 나뉜 동일 시각 추임새 조각을 함께 표시한다", () => {
  render(
    <NuqsTestingAdapter>
      <LyricsViewerClient
        song={{
          id: guides[0].id,
          title: "곡",
          youtubeId: "video",
          lyrics: [
            {
              startTime: 4,
              isExtra: true,
              segments: [
                { text: "같은", isCheer: true, isEcho: false },
                { text: "호출", isCheer: false, isEcho: true, startTimeOffset: 0 },
              ],
            },
          ],
        }}
      />
    </NuqsTestingAdapter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "같은호출" }));
  expect(screen.getByText("같은")).toHaveClass("underline");
  expect(screen.getByText("호출")).toHaveClass("underline");
});

it("재생 구간이 바뀌어도 가사 역할을 보존하고 현재 응원만 선명하게 강조한다", () => {
  const cues: LyricLine[] = [
    {
      startTime: 1,
      isExtra: false,
      segments: [
        { text: "노래", isCheer: false, isEcho: false },
        { text: "응원", isCheer: true, isEcho: false },
        { text: "따라부르기", isCheer: true, isEcho: true },
      ],
    },
    {
      startTime: 3,
      isExtra: true,
      segments: [{ text: "독립구호", isCheer: true, isEcho: true }],
    },
  ];
  view([{ ...guides[0], lyrics: cues }]);
  const cheer = screen.getByText("응원", { exact: true });
  const echo = screen.getByText("따라부르기", { exact: true });
  act(() => life.timeUpdate?.(1.2));
  expect(cheer).toHaveClass("text-qwer-w", "decoration-current", "decoration-2");
  expect(echo).toHaveClass("text-qwer-r", "decoration-current", "decoration-2");
  expect(echo).not.toHaveClass("text-qwer-w");
  expect(cheer.closest("button")).toHaveAttribute("aria-current", "true");
  act(() => life.timeUpdate?.(3.2));
  expect(cheer).toHaveClass("text-qwer-w", "decoration-1");
  expect(echo).toHaveClass("text-qwer-r", "decoration-1");
  expect(cheer.closest("button")).not.toHaveAttribute("aria-current");
  const extra = screen.getByText("독립구호", { exact: true });
  expect(extra.parentElement?.parentElement).toHaveClass("text-qwer-e");
  expect(extra).not.toHaveClass("text-qwer-w", "text-qwer-r");
  expect(extra.closest("button")).toHaveAttribute("aria-current", "true");
  fireEvent.click(echo.closest("button")!);
  expect(life.seek).toHaveBeenLastCalledWith(1, true);
});
