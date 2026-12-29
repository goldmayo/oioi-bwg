import type { AdminSongInformation, AdminSongSummary } from "@/entities/song";

export type SongEditSource = AdminSongSummary & Partial<Pick<AdminSongInformation, "cheerGuides">>;

/** 편집 시작 시점의 연결과 공개 조치만 안내한다. 작업본·영상·버전 검사는 서버가 담당한다. */
export function songLyricsImpact(song: SongEditSource) {
  const target = song.guideWrite;
  if (!target) {
    return {
      title: "곡 가사를 교체합니다",
      description:
        "응원법 공개본은 바뀌지 않습니다. 공개 이력이 없는 곡은 웹에 표시되는 가사가 바뀔 수 있습니다.",
      scope: "곡 정보와 곡 가사",
      blocked: false,
    };
  }
  const guide = song.cheerGuides?.find(({ id }) => id === target.guideId);
  const mode = guide ? (guide.mode === "CONCERT" ? "콘서트" : "페스티벌") : "연결된 응원법";
  if (guide && guide.currentPublication?.action !== "PUBLISH") {
    return {
      title: `${mode} 응원법이 공개 중이 아닙니다`,
      description:
        "선택한 파일을 제거하면 곡 정보만 저장할 수 있습니다. 가사는 응원법 편집기에서 작업본으로 저장하세요.",
      scope: "가사 교체 불가",
      blocked: true,
    };
  }
  return {
    title: `저장하면 ${mode} 공개 가사도 변경됩니다`,
    description:
      "작업본 저장과 달리 저장 즉시 공개본에 반영됩니다. 작업본이 있거나 버전·영상이 다르면 저장되지 않습니다.",
    scope: `곡 정보와 ${mode} 공개 가사`,
    blocked: false,
  };
}

export function savedLyricsMessage(song: SongEditSource, written?: AdminSongSummary["guideWrite"]) {
  const expected = song.guideWrite;
  if (!expected && !written) return "곡 가사를 교체했습니다. 응원법 공개본은 변경하지 않았습니다.";
  if (
    expected &&
    written &&
    written.guideId === expected.guideId &&
    written.lockVersion > expected.lockVersion
  ) {
    const guide = song.cheerGuides?.find(({ id }) => id === written.guideId);
    const name = guide ? (guide.mode === "CONCERT" ? "콘서트" : "페스티벌") : "연결된";
    return `${name} 응원법 공개본에 새 가사를 반영했습니다.`;
  }
  return "응원법에서 공개 가사 반영 여부를 확인하세요.";
}
