import type { Row, TableFeatures } from "@tanstack/react-table";

import type { AdminCheerGuideSummary } from "@/entities/cheer-guide";

export const initialGuideFilters = { search: "", mode: "all", source: "all", publication: "all" };
export type GuideFilters = typeof initialGuideFilters;

export function guideSearchFilter<TFeatures extends TableFeatures>(
  { original: { song } }: Row<TFeatures, AdminCheerGuideSummary>,
  _columnId: string,
  search: string,
) {
  return [song.title, song.albumName, song.slug ?? ""].some((value) =>
    value.toLowerCase().includes(search),
  );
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
