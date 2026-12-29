import { type ReactNode, useMemo } from "react";
import type { Control } from "react-hook-form";
import { useWatch } from "react-hook-form";

import type { AdminCheerGuideSummary } from "@/entities/cheer-guide";

import { FilterSelect, ListFilterSheet } from "@/shared/ui/list-filter-sheet";
import { ListFilters } from "@/shared/ui/list-filters";
import { FilterChips } from "@/shared/ui/list-layout";

import {
  guideChoices,
  guideConditions,
  guideFacets,
  type GuideFilters as Filters,
  initialGuideFilters,
} from "../_lib/filter-guides";

type Draft = Omit<Filters, "search">;
function fields(guides: AdminCheerGuideSummary[], filters: Filters) {
  const counts = guideFacets(guides, filters);
  return guideChoices.map(({ key, label, options }) => ({
    key,
    label,
    value: filters[key],
    options: options.map(([value, text]) => ({
      value,
      label: text + " (" + (counts[key].get(value) ?? 0) + ")",
    })),
  }));
}

function DraftFields({
  guides,
  control,
  search,
}: {
  guides: AdminCheerGuideSummary[];
  control: Control<Draft>;
  search: string;
}) {
  const values = useWatch({ control });
  return fields(guides, { ...initialGuideFilters, ...values, search }).map(
    ({ key, label, options }) => (
      <FilterSelect key={key} label={label} control={control} name={key}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </FilterSelect>
    ),
  );
}

export function GuideFilters({
  filters,
  guides,
  onChange,
  onApply,
  actions,
}: {
  filters: Filters;
  guides: AdminCheerGuideSummary[];
  onChange: (key: keyof Filters, value: string) => void;
  onApply: (values: Draft & { search?: string }) => void | Promise<unknown>;
  actions: ReactNode;
}) {
  const { search, ...values } = filters;
  const choices = useMemo(() => fields(guides, filters), [guides, filters]);
  const conditions = guideConditions(filters);
  const chips = conditions.map(({ key, label }) => ({
    label,
    onRemove: () => onChange(key, "all"),
  }));
  if (search) chips.unshift({ label: "검색 · " + search, onRemove: () => onChange("search", "") });
  return (
    <div className="space-y-2.5">
      <ListFilters
        label="응원법 검색"
        search={search}
        onSearch={(s) => onChange("search", s)}
        placeholder="곡명, 앨범명, 슬러그 검색"
        filters={choices.map((choice) => ({ ...choice, onChange: (v) => onChange(choice.key, v) }))}
        mobile={
          <ListFilterSheet
            id="guide-filters"
            urlBacked
            title="응원법 필터"
            activeCount={conditions.length}
            values={values}
            defaults={{ mode: "all", publication: "all", source: "all" }}
            onApply={onApply}
          >
            {({ control }) => <DraftFields guides={guides} search={search} control={control} />}
          </ListFilterSheet>
        }
      />
      <FilterChips
        items={chips}
        onClear={() => void onApply(initialGuideFilters)}
        actions={actions}
      />
    </div>
  );
}
