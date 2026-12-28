"use client";

import { FilterSelect, ListFilterSheet } from "@/shared/ui/list-filter-sheet";
import { ListFilters } from "@/shared/ui/list-filters";
import { FilterChips } from "@/shared/ui/list-layout";

interface Props {
  search: string;
  albumFilter: string;
  albums: { id: string; name: string }[];
  onClear: () => void;
  onSearchChange: (value: string) => void;
  onAlbumChange: (value: string) => void | Promise<unknown>;
}

export function SongManagerToolbar({
  search,
  albumFilter,
  albums,
  onClear,
  onSearchChange,
  onAlbumChange,
}: Props) {
  const options = [
    { value: "all", label: "전체 앨범" },
    ...albums.map(({ id, name }) => ({ value: id, label: name })),
  ];
  if (!options.some(({ value }) => value === albumFilter))
    options.push({ value: albumFilter, label: "찾을 수 없는 앨범" });
  const chips = [];
  if (search) chips.push({ label: `검색 · ${search}`, onRemove: () => onSearchChange("") });
  if (albumFilter !== "all")
    chips.push({
      label: `앨범 · ${options.find(({ value }) => value === albumFilter)?.label}`,
      onRemove: () => void onAlbumChange("all"),
    });
  return (
    <>
      <ListFilters
        search={search}
        onSearch={onSearchChange}
        label="곡 검색"
        placeholder="곡·앨범·slug 검색"
        filters={[
          {
            label: "앨범",
            value: albumFilter,
            onChange: (value) => void onAlbumChange(value),
            options,
          },
        ]}
        mobile={
          <ListFilterSheet
            id="song-filters"
            title="곡 필터"
            activeCount={albumFilter === "all" ? 0 : 1}
            values={{ album: albumFilter }}
            defaults={{ album: "all" }}
            onApply={({ album }) => onAlbumChange(album)}
            urlBacked
          >
            {({ control }) => (
              <FilterSelect label="앨범" control={control} name="album">
                {options.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </FilterSelect>
            )}
          </ListFilterSheet>
        }
      />
      <FilterChips items={chips} onClear={chips.length > 1 ? onClear : undefined} />
    </>
  );
}
