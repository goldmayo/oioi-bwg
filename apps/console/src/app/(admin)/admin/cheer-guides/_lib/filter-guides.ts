import type { Row, TableFeatures } from "@tanstack/react-table";

import type { AdminCheerGuideSummary } from "@/entities/cheer-guide";

export const initialGuideFilters = { search: "", mode: "all", source: "all", publication: "all" };
export type GuideFilters = typeof initialGuideFilters;

export const guideChoices = [
  {
    key: "mode",
    label: "공연 모드",
    options: [
      ["all", "전체"],
      ["CONCERT", "콘서트"],
      ["FESTIVAL", "페스티벌"],
    ],
  },
  {
    key: "source",
    label: "출처",
    options: [
      ["all", "전체"],
      ["OFFICIAL", "공식"],
      ["FANDOM", "팬덤"],
      ["NONE", "이력 없음"],
    ],
  },
  {
    key: "publication",
    label: "공개 상태",
    options: [
      ["all", "전체"],
      ["PUBLISH", "공개 중"],
      ["UNPUBLISH", "공개 중단"],
      ["NONE", "이력 없음"],
    ],
  },
] as const;

export function guideConditions(filters: GuideFilters) {
  return guideChoices.flatMap(({ key, label, options }) => {
    if (filters[key] === "all") return [];
    const text = options.find(([value]) => value === filters[key])?.[1];
    return [{ key, label: label + " · " + text }];
  });
}

function matchesSong(song: AdminCheerGuideSummary["song"], query: string) {
  return [song.title, song.albumName, song.slug ?? ""].some((value) =>
    value.toLowerCase().includes(query),
  );
}

export function guideSearchFilter<TFeatures extends TableFeatures>(
  { original: { song } }: Row<TFeatures, AdminCheerGuideSummary>,
  _columnId: string,
  search: string,
) {
  return matchesSong(song, search);
}

guideSearchFilter.resolveFilterValue = (search: string) => search.trim().toLowerCase();

// 빈 accessor 값은 기존 정렬에 사용하고, 필터에서만 공개 이력 없음으로 해석한다.
export function guideHistoryFilter<TFeatures extends TableFeatures>(
  row: Row<TFeatures, AdminCheerGuideSummary>,
  columnId: string,
  value: string,
) {
  return (row.getValue(columnId) || "NONE") === value;
}

// 다른 조건은 유지하고, 해당 조건만 바꿨을 때의 건수를 집계한다.
export function guideFacets(guides: AdminCheerGuideSummary[], filters: GuideFilters) {
  const query = guideSearchFilter.resolveFilterValue(filters.search);
  const counts = {
    mode: new Map<string, number>(),
    source: new Map<string, number>(),
    publication: new Map<string, number>(),
  };
  for (const guide of guides) {
    if (query && !matchesSong(guide.song, query)) continue;
    const values = {
      mode: guide.mode,
      source: guide.currentPublication?.sourceType ?? "NONE",
      publication: guide.currentPublication?.action ?? "NONE",
    };
    const mismatch = guideChoices.filter(
      ({ key }) => filters[key] !== "all" && filters[key] !== values[key],
    );
    for (const { key } of guideChoices) {
      if (mismatch.length > 1 || (mismatch.length === 1 && mismatch[0].key !== key)) continue;
      const map = counts[key];
      for (const value of ["all", values[key]]) map.set(value, (map.get(value) ?? 0) + 1);
    }
  }
  return counts;
}
