import { it, expect } from "vitest";
import { consolePolicy, homeCarouselPolicy, waveformPolicy } from "./index";

function grants(...permissions: string[]) {
  return { can: (action: string, subject: string) => permissions.includes(subject + "." + action) };
}

it("캐러셀 공개·숨김은 전체 관리와 해당 행동을 모두 확인한다", () => {
  const denied = grants("HomeCarousel.publish", "HomeCarousel.unpublish");
  expect(homeCarouselPolicy.canPublish(denied)).toBe(false);
  expect(homeCarouselPolicy.canUnpublish(denied)).toBe(false);
  const publish = grants("all.manage", "HomeCarousel.publish");
  expect(homeCarouselPolicy.canPublish(publish)).toBe(true);
  expect(homeCarouselPolicy.canUnpublish(publish)).toBe(false);
  const unpublish = grants("all.manage", "HomeCarousel.unpublish");
  expect(homeCarouselPolicy.canPublish(unpublish)).toBe(false);
  expect(homeCarouselPolicy.canUnpublish(unpublish)).toBe(true);
});

it("공개 조회와 파형 연결은 관리 화면에 대한 접근 근거가 아니다", () => {
  const guest = grants("Song.read");
  const operator = grants("WaveformSource.read", "WaveformSource.register");
  expect(consolePolicy.canEnterWorkspace(guest)).toBe(false);
  expect(consolePolicy.canEnterWorkspace(operator)).toBe(false);
  expect(waveformPolicy.canApproveOperator(operator)).toBe(true);
  expect(waveformPolicy.canApproveOperator(grants("WaveformSource.register"))).toBe(false);
});

it.each([
  [[], false, false, false],
  [["update", "upload"], false, false, false],
  [["read"], false, false, false],
  [["read", "update"], true, false, false],
  [["read", "upload"], false, true, false],
  [["read", "update", "upload"], true, true, true],
] as const)("캐러셀 %j 저장·업로드·교체 조건을 구분한다", (actions, save, upload, replace) => {
  const actor = grants(...actions.map((action) => "HomeCarousel." + action));
  expect(homeCarouselPolicy.canSaveDraft(actor)).toBe(save);
  expect(homeCarouselPolicy.canUploadImage(actor)).toBe(upload);
  expect(homeCarouselPolicy.canReplaceDraftImage(actor)).toBe(replace);
  expect(homeCarouselPolicy.canPublish(actor)).toBe(false);
  expect(homeCarouselPolicy.canUnpublish(actor)).toBe(false);
});
