import { type ComponentProps, useState } from "react";
import type {
  OnChangeFn,
  PaginationState,
  RowSelectionState,
  SortingState,
} from "@tanstack/react-table";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { AdminCheerGuideSummary } from "@/entities/cheer-guide";

import { guideFacets, type GuideFilters, initialGuideFilters } from "../_lib/filter-guides";

import { GuideTable } from "./GuideTable";

afterEach(cleanup);

const guide: AdminCheerGuideSummary = {
  id: "019a0170-0000-7000-8000-000000000001",
  mode: "CONCERT",
  updatedAt: "2026-11-03",
  song: {
    id: "019a0170-0000-7000-8000-000000000002",
    title: "고민중독",
    slug: "tbh",
    albumName: "MANITO",
  },
  currentPublication: null,
  draftEditorAvailable: true,
  editorAvailable: true,
  deletable: false,
};

type TableOptions = Pick<
  ComponentProps<typeof GuideTable>,
  "sorting" | "pagination" | "onSortingChange" | "onPaginationChange" | "returnTo"
>;

function table(guides: AdminCheerGuideSummary[], canManage = true, options: TableOptions = {}) {
  return (
    <GuideTable
      guides={guides}
      filters={initialGuideFilters}
      selectedCount={0}
      canManage={canManage}
      hasFilter={false}
      selection={{}}
      onSelectionChange={() => {}}
      onDelete={() => {}}
      {...options}
    />
  );
}

function makeGuide(
  index: number,
  overrides: Partial<Omit<AdminCheerGuideSummary, "song">> & {
    song?: Partial<AdminCheerGuideSummary["song"]>;
  } = {},
): AdminCheerGuideSummary {
  return {
    ...guide,
    ...overrides,
    id: `019a0170-0000-7000-8000-${String(index).padStart(12, "0")}`,
    song: { ...guide.song, ...overrides.song },
  };
}

function InteractiveTable({ guides }: { guides: AdminCheerGuideSummary[] }) {
  const [filters, setFilters] = useState(initialGuideFilters);
  const [selection, setSelection] = useState<RowSelectionState>({});
  const changeFilter = (key: keyof GuideFilters, value: string) =>
    setFilters((previous) => ({ ...previous, [key]: value }));
  const choices = [
    ["mode", "공연 모드", ["all", "CONCERT", "FESTIVAL"]],
    ["source", "출처", ["all", "OFFICIAL", "FANDOM", "NONE"]],
    ["publication", "공개 조치", ["all", "PUBLISH", "UNPUBLISH", "NONE"]],
  ] as const;
  return (
    <>
      <input
        aria-label="응원법 검색"
        value={filters.search}
        onChange={(event) => changeFilter("search", event.target.value)}
      />
      {choices.map(([key, label, values]) => (
        <select
          key={key}
          aria-label={label}
          value={filters[key]}
          onChange={(event) => changeFilter(key, event.target.value)}
        >
          {values.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      ))}
      <p role="status">선택한 응원법 {Object.values(selection).filter(Boolean).length}개</p>
      <GuideTable
        guides={guides}
        filters={filters}
        selectedCount={guides.filter((item) => selection[item.id]).length}
        canManage
        hasFilter={Object.entries(filters).some(
          ([key, value]) => value !== initialGuideFilters[key as keyof GuideFilters],
        )}
        selection={selection}
        onSelectionChange={setSelection}
        onDelete={() => {}}
      />
    </>
  );
}

function visibleTitles() {
  return within(screen.getByRole("table", { name: "응원법 관리 목록" }))
    .queryAllByRole("link")
    .map((link) => link.textContent);
}

it("같은 곡도 모드별 응원법 ID로 진입하고 목록 복귀 경로를 보존한다", () => {
  const festivalId = "019a0170-0000-7000-8000-000000000003";
  render(table([guide, { ...guide, id: festivalId, mode: "FESTIVAL" }]));
  const links = screen.getAllByRole("link", { name: "고민중독" });
  expect(links.map((link) => link.getAttribute("href"))).toEqual(
    [guide.id, festivalId].map(
      (id) => `/admin/cheer-guides/${id}/edit?returnTo=%2Fadmin%2Fcheer-guides`,
    ),
  );
});

it("legacy 편집 경로에는 응원법 ID를 전달하고 편집 불가·권한 회수 시 제목 링크를 제거한다", () => {
  const legacy = { ...guide, draftEditorAvailable: false };
  const view = render(table([legacy]));
  expect(screen.getByRole("link", { name: "고민중독" }).getAttribute("href")).toBe(
    `/admin/edit/tbh?guideId=${guide.id}`,
  );
  view.rerender(table([{ ...legacy, editorAvailable: false }]));
  expect(screen.queryByRole("link", { name: "고민중독" })).toBeNull();
  view.rerender(table([{ ...legacy, song: { ...legacy.song, slug: null } }]));
  expect(screen.queryByRole("link", { name: "고민중독" })).toBeNull();
  view.rerender(table([guide], false));
  expect(screen.queryByRole("link", { name: "고민중독" })).toBeNull();
  expect(screen.getByText("고민중독")).toBeTruthy();
});

it("검색은 제목·앨범·nullable slug 각각을 대소문자와 앞뒤 공백 없이 OR로 찾는다", async () => {
  render(
    <InteractiveTable
      guides={[
        makeGuide(1, { song: { title: "Needle Melody", albumName: "첫 앨범", slug: "first" } }),
        makeGuide(2, {
          song: { title: "앨범으로 찾는 곡", albumName: "neEDLe Album", slug: "second" },
        }),
        makeGuide(3, {
          song: { title: "Slug로 찾는 곡", albumName: "셋째 앨범", slug: "nEedle-route" },
        }),
        makeGuide(4, { song: { title: "Slug 없는 곡", albumName: "다른 앨범", slug: null } }),
      ]}
    />,
  );
  fireEvent.change(screen.getByRole("textbox", { name: "응원법 검색" }), {
    target: { value: "  nEeDlE  " },
  });
  await waitFor(() =>
    expect(visibleTitles()).toEqual(["Needle Melody", "앨범으로 찾는 곡", "Slug로 찾는 곡"]),
  );
});

it("검색과 공연 모드·출처·공개 조치는 모두 만족한 응원법만 표시한다", async () => {
  const target = makeGuide(1, {
    mode: "FESTIVAL",
    song: { title: "Needle 대상" },
    currentPublication: { sourceType: "FANDOM", action: "UNPUBLISH" },
  });
  render(
    <InteractiveTable
      guides={[
        target,
        makeGuide(2, { ...target, mode: "CONCERT", song: { title: "Needle 다른 모드" } }),
        makeGuide(3, {
          ...target,
          song: { title: "Needle 다른 출처" },
          currentPublication: { sourceType: "OFFICIAL", action: "UNPUBLISH" },
        }),
        makeGuide(4, {
          ...target,
          song: { title: "Needle 다른 공개 조치" },
          currentPublication: { sourceType: "FANDOM", action: "PUBLISH" },
        }),
        makeGuide(5, { ...target, song: { title: "다른 검색어" } }),
        makeGuide(6, { ...target, song: { title: "Needle 이력 없음" }, currentPublication: null }),
      ]}
    />,
  );
  fireEvent.change(screen.getByRole("textbox", { name: "응원법 검색" }), {
    target: { value: "needle" },
  });
  fireEvent.change(screen.getByRole("combobox", { name: "공연 모드" }), {
    target: { value: "FESTIVAL" },
  });
  fireEvent.change(screen.getByRole("combobox", { name: "출처" }), { target: { value: "FANDOM" } });
  fireEvent.change(screen.getByRole("combobox", { name: "공개 조치" }), {
    target: { value: "UNPUBLISH" },
  });
  await waitFor(() => expect(visibleTitles()).toEqual(["Needle 대상"]));
});

it.each(["출처", "공개 조치"])("%s의 NONE은 공개 이력이 없는 행만 찾는다", async (label) => {
  render(
    <InteractiveTable
      guides={[
        makeGuide(1, { song: { title: "이력 없는 곡" } }),
        makeGuide(2, {
          song: { title: "공개한 곡" },
          currentPublication: { sourceType: "OFFICIAL", action: "PUBLISH" },
        }),
        makeGuide(3, {
          song: { title: "공개 중단한 곡" },
          currentPublication: { sourceType: "FANDOM", action: "UNPUBLISH" },
        }),
      ]}
    />,
  );
  fireEvent.change(screen.getByRole("combobox", { name: label }), { target: { value: "NONE" } });
  await waitFor(() => expect(visibleTitles()).toEqual(["이력 없는 곡"]));
});

it.each(["c m", "cman", "OFFICIAL"])(
  "검색어 %s는 필드 경계나 출처 값에 걸쳐 일치하지 않는다",
  async (search) => {
    render(
      <InteractiveTable
        guides={[
          makeGuide(1, {
            song: { title: "Magic", albumName: "Manito", slug: "plain-slug" },
            currentPublication: { sourceType: "OFFICIAL", action: "PUBLISH" },
          }),
        ]}
      />,
    );
    fireEvent.change(screen.getByRole("textbox", { name: "응원법 검색" }), {
      target: { value: search },
    });
    await waitFor(() => expect(screen.getByText("검색 결과가 없습니다.")).toBeTruthy());
    expect(visibleTitles()).toEqual([]);
  },
);

it("2페이지의 선택은 페이지를 유지하고, 필터 변경만 첫 페이지로 돌아가며 숨은 선택도 보존한다", async () => {
  const guides = Array.from({ length: 12 }, (_, index) =>
    makeGuide(index + 1, {
      mode: index < 10 ? "CONCERT" : "FESTIVAL",
      song: { title: `응원법 ${String(index + 1).padStart(2, "0")}` },
    }),
  );
  render(<InteractiveTable guides={guides} />);
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  fireEvent.click(await screen.findByRole("checkbox", { name: "응원법 11 페스티벌 응원법 선택" }));
  expect(screen.getByText("2 / 2")).toBeTruthy();
  expect(
    screen
      .getByRole("checkbox", { name: "응원법 11 페스티벌 응원법 선택" })
      .getAttribute("aria-checked"),
  ).toBe("true");

  // 결과가 여전히 12행이어도 검색 조건이 바뀌면 첫 페이지여야 한다.
  fireEvent.change(screen.getByRole("textbox", { name: "응원법 검색" }), {
    target: { value: "응원법" },
  });
  await waitFor(() => expect(screen.getByText("1 / 2")).toBeTruthy());
  expect(screen.getByRole("link", { name: "응원법 01" })).toBeTruthy();

  // 정규화한 검색어가 같아도 원래 입력이 바뀌면 페이지를 초기화한다.
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  await screen.findByRole("link", { name: "응원법 11" });
  expect(screen.getByText("2 / 2")).toBeTruthy();
  fireEvent.change(screen.getByRole("textbox", { name: "응원법 검색" }), {
    target: { value: " 응원법 " },
  });
  await waitFor(() => expect(screen.getByText("1 / 2")).toBeTruthy());
  expect(screen.getByRole("link", { name: "응원법 01" })).toBeTruthy();

  fireEvent.change(screen.getByRole("combobox", { name: "공연 모드" }), {
    target: { value: "CONCERT" },
  });
  await waitFor(() => expect(screen.getByText("1 / 1")).toBeTruthy());
  expect(screen.queryByRole("checkbox", { name: "응원법 11 페스티벌 응원법 선택" })).toBeNull();
  expect(screen.getByText("선택한 응원법 1개")).toBeTruthy();

  fireEvent.change(screen.getByRole("combobox", { name: "공연 모드" }), {
    target: { value: "all" },
  });
  await waitFor(() => expect(screen.getByText("1 / 2")).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  expect(
    (await screen.findByRole("checkbox", { name: "응원법 11 페스티벌 응원법 선택" })).getAttribute(
      "aria-checked",
    ),
  ).toBe("true");
});

const ignoreDelete = () => {};

function SelectableTable({ initialGuides }: { initialGuides: AdminCheerGuideSummary[] }) {
  const [items, setItems] = useState(initialGuides);
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [scope, setScope] = useState("all");
  const guides =
    scope === "all"
      ? items
      : scope === "first"
        ? items.filter((item) => item.id === initialGuides[0]?.id)
        : [];
  return (
    <>
      <select
        aria-label="현재 조건"
        value={scope}
        onChange={(event) => setScope(event.target.value)}
      >
        <option value="all">전체 응원법</option>
        <option value="first">첫 응원법만</option>
        <option value="none">일치 항목 없음</option>
      </select>
      <button
        type="button"
        onClick={() =>
          setItems(
            initialGuides.slice(1).map((item) => ({
              ...item,
              song: { ...item.song },
            })),
          )
        }
      >
        첫 항목 제외 후 재조회
      </button>
      <button
        type="button"
        onClick={() =>
          setItems((previous) =>
            previous
              .filter((item) => !selection[item.id])
              .map((item) => ({ ...item, song: { ...item.song } })),
          )
        }
      >
        선택 항목 제외 후 재조회
      </button>
      <span>선택 ID {Object.keys(selection).length}개</span>
      <GuideTable
        guides={guides}
        filters={initialGuideFilters}
        selectedCount={items.filter((item) => selection[item.id]).length}
        canManage
        hasFilter={scope !== "all"}
        selection={selection}
        onSelectionChange={setSelection}
        onDelete={ignoreDelete}
      />
    </>
  );
}

function sampleGuides(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    ...guide,
    id: `019a0170-0000-7000-8000-${String(index + 1).padStart(12, "0")}`,
    song: {
      ...guide.song,
      id: `019a0170-0000-7000-8000-${String(index + 101).padStart(12, "0")}`,
      title: `응원법 ${String(index + 1).padStart(2, "0")}`,
      slug: `guide-${index + 1}`,
    },
  }));
}

it("선택 범위는 페이지 전체를 기준으로 계산하고 조건 밖으로 숨은 선택도 복귀 시 유지한다", async () => {
  render(<SelectableTable initialGuides={sampleGuides(12)} />);
  expect(screen.queryByRole("status")).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: "응원법 01 콘서트 응원법 선택" }));
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  fireEvent.click(await screen.findByRole("checkbox", { name: "응원법 11 콘서트 응원법 선택" }));
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toContain(
      "2개 선택 · 현재 페이지 1개 · 다른 페이지 1개 · 필터 밖 0개",
    ),
  );

  fireEvent.change(screen.getByRole("combobox", { name: "현재 조건" }), {
    target: { value: "first" },
  });
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toContain(
      "2개 선택 · 현재 페이지 1개 · 다른 페이지 0개 · 필터 밖 1개",
    ),
  );
  expect(screen.getByText("선택 삭제에는 필터 밖 항목도 포함됩니다.")).toBeTruthy();
  expect(
    (await screen.findByRole("checkbox", { name: "응원법 01 콘서트 응원법 선택" })).getAttribute(
      "aria-checked",
    ),
  ).toBe("true");

  fireEvent.change(screen.getByRole("combobox", { name: "현재 조건" }), {
    target: { value: "none" },
  });
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toContain(
      "2개 선택 · 현재 페이지 0개 · 다른 페이지 0개 · 필터 밖 2개",
    ),
  );
  expect(screen.queryByRole("checkbox")).toBeNull();

  fireEvent.change(screen.getByRole("combobox", { name: "현재 조건" }), {
    target: { value: "all" },
  });
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toContain(
      "2개 선택 · 현재 페이지 1개 · 다른 페이지 1개 · 필터 밖 0개",
    ),
  );
  expect(screen.queryByText("선택 삭제에는 필터 밖 항목도 포함됩니다.")).toBeNull();
  expect(
    (await screen.findByRole("checkbox", { name: "응원법 01 콘서트 응원법 선택" })).getAttribute(
      "aria-checked",
    ),
  ).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  expect(
    (await screen.findByRole("checkbox", { name: "응원법 11 콘서트 응원법 선택" })).getAttribute(
      "aria-checked",
    ),
  ).toBe("true");
});

it("현재 페이지 전체 선택과 해제는 다른 페이지의 선택을 유지한다", async () => {
  render(<SelectableTable initialGuides={sampleGuides(13)} />);
  const selectPage = () => screen.getByRole("checkbox", { name: "현재 페이지 전체 선택" });
  fireEvent.click(screen.getByRole("checkbox", { name: "응원법 01 콘서트 응원법 선택" }));
  expect(selectPage().getAttribute("aria-checked")).toBe("mixed");
  fireEvent.click(selectPage());
  fireEvent.click(screen.getByRole("button", { name: "마지막 페이지" }));
  await screen.findByRole("link", { name: "응원법 11" });
  expect(selectPage().getAttribute("aria-checked")).toBe("false");
  fireEvent.click(selectPage());
  expect(screen.getByRole("status").textContent).toContain("13개 선택 · 현재 페이지 3개");
  fireEvent.click(screen.getByRole("button", { name: "첫 페이지" }));
  await screen.findByRole("link", { name: "응원법 01" });
  fireEvent.click(selectPage());
  expect(screen.getByRole("status").textContent).toContain(
    "3개 선택 · 현재 페이지 0개 · 다른 페이지 3개",
  );
});

it("각 필터의 건수는 검색과 나머지 조건을 반영한다", () => {
  const counts = guideFacets([guide, { ...guide, mode: "FESTIVAL" }, ...sampleGuides(3)], {
    ...initialGuideFilters,
    search: "고민",
    mode: "CONCERT",
    source: "NONE",
  });
  expect(counts.mode.get("all")).toBe(2);
  expect(counts.mode.get("FESTIVAL")).toBe(1);
  expect(counts.source.get("NONE")).toBe(1);
  expect(counts.publication.get("all")).toBe(1);
});

it("재조회로 없어진 선택 ID는 실제 선택 총계에서 제외하고 총계가 0이면 안내를 숨긴다", async () => {
  render(<SelectableTable initialGuides={sampleGuides(3)} />);
  fireEvent.click(screen.getByRole("checkbox", { name: "응원법 01 콘서트 응원법 선택" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "응원법 02 콘서트 응원법 선택" }));
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toContain(
      "2개 선택 · 현재 페이지 2개 · 다른 페이지 0개 · 필터 밖 0개",
    ),
  );

  fireEvent.click(screen.getByRole("button", { name: "첫 항목 제외 후 재조회" }));
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toContain(
      "1개 선택 · 현재 페이지 1개 · 다른 페이지 0개 · 필터 밖 0개",
    ),
  );
  expect(screen.getByText("선택 ID 2개")).toBeTruthy();
  expect(screen.queryByRole("checkbox", { name: "응원법 01 콘서트 응원법 선택" })).toBeNull();
  expect(
    screen
      .getByRole("checkbox", { name: "응원법 02 콘서트 응원법 선택" })
      .getAttribute("aria-checked"),
  ).toBe("true");

  fireEvent.click(screen.getByRole("button", { name: "선택 항목 제외 후 재조회" }));
  await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  expect(screen.getByText("선택 ID 2개")).toBeTruthy();
  expect(screen.getByRole("link", { name: "응원법 03" })).toBeTruthy();
});

it("URL에서 복원한 정렬·2페이지를 유지하고 페이지 이동·표시 개수 변경을 부모에 전달한다", async () => {
  const guides = Array.from({ length: 23 }, (_, index) => ({
    ...guide,
    id: `019a0170-0000-7000-8000-${String(index + 1).padStart(12, "0")}`,
    song: {
      ...guide.song,
      id: `019a0170-0000-7000-8000-${String(index + 101).padStart(12, "0")}`,
      title: `응원법 ${String(index + 1).padStart(2, "0")}`,
    },
  }));
  let pagination: PaginationState = { pageIndex: 1, pageSize: 10 };
  const sorting: SortingState = [{ id: "song", desc: true }];
  const onSortingChange = vi.fn<OnChangeFn<SortingState>>();
  const onPaginationChange = vi.fn<OnChangeFn<PaginationState>>((updater) => {
    pagination = typeof updater === "function" ? updater(pagination) : updater;
  });
  const options = () => ({ sorting, pagination, onSortingChange, onPaginationChange });
  const titles = () =>
    within(screen.getByRole("table", { name: "응원법 관리 목록" }))
      .queryAllByRole("link")
      .map((link) => link.textContent);
  const view = render(table(guides, true, options()));
  await waitFor(() => expect(screen.getByText("2 / 3")).toBeTruthy());
  expect(screen.getByRole("columnheader", { name: /^곡/ }).getAttribute("aria-sort")).toBe(
    "descending",
  );
  expect(titles()[0]).toBe("응원법 13");
  expect(titles().at(-1)).toBe("응원법 04");

  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  expect(onPaginationChange).toHaveBeenCalledTimes(1);
  expect(pagination).toEqual({ pageIndex: 2, pageSize: 10 });
  view.rerender(table(guides, true, options()));
  await waitFor(() => expect(titles()).toEqual(["응원법 03", "응원법 02", "응원법 01"]));
  // URL 뒤로·앞으로 이동으로 부모가 새 페이지 상태를 전달한다.
  for (const pageIndex of [1, 0, 1]) {
    pagination = { pageIndex, pageSize: 10 };
    view.rerender(table(guides, true, options()));
    await waitFor(() => expect(screen.getByText(`${pageIndex + 1} / 3`)).toBeTruthy());
    expect(titles()[0]).toBe(pageIndex === 0 ? "응원법 23" : "응원법 13");
  }
  fireEvent.change(screen.getByRole("combobox", { name: "표시 개수" }), {
    target: { value: "20" },
  });
  expect(pagination).toEqual({ pageIndex: 0, pageSize: 20 });
  view.rerender(table(guides, true, options()));
  await waitFor(() => expect(screen.getByText("1 / 2")).toBeTruthy());
  expect(titles()).toHaveLength(20);
  fireEvent.click(screen.getByRole("button", { name: "곡" }));
  expect(onSortingChange).toHaveBeenCalledTimes(1);
});

it.each([true, false])(
  "draftEditorAvailable=%s의 제목·팝오버 편집 링크에 목록 URL을 보존한다",
  async (draftEditorAvailable) => {
    const returnTo =
      "/admin/cheer-guides?search=%EA%B3%A0%EB%AF%BC&mode=FESTIVAL&source=FANDOM&publication=UNPUBLISH&sort=song.desc&page=2&pageSize=10";
    render(table([{ ...guide, draftEditorAvailable }], true, { returnTo }));
    const href = screen.getByRole("link", { name: "고민중독" }).getAttribute("href")!;
    const url = new URL(href, "http://console.local");
    expect(url.pathname).toBe(
      draftEditorAvailable ? `/admin/cheer-guides/${guide.id}/edit` : "/admin/edit/tbh",
    );
    expect(url.searchParams.get("returnTo")).toBe(`${returnTo}#guide-${guide.id}`);
    expect(href).toContain(`returnTo=${encodeURIComponent(returnTo)}`);
    if (!draftEditorAvailable) expect(url.searchParams.get("guideId")).toBe(guide.id);
    fireEvent.click(screen.getByRole("button", { name: "고민중독 콘서트 응원법 관리" }));
    expect((await screen.findByRole("link", { name: "편집" })).getAttribute("href")).toBe(href);
  },
);
