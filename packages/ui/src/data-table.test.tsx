import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import {
  createPaginatedRowModel,
  createSortedRowModel,
  createTableHook,
  rowPaginationFeature,
  rowSortingFeature,
  sortFn_basic,
  tableFeatures,
} from "@tanstack/react-table";

import { DataTable } from "./data-table";

const { createAppColumnHelper, useAppTable } = createTableHook({
  defaultColumn: { sortDescFirst: false },
  features: tableFeatures({
    rowPaginationFeature,
    rowSortingFeature,
    paginatedRowModel: createPaginatedRowModel(),
    sortedRowModel: createSortedRowModel(),
    sortFns: { basic: sortFn_basic },
  }),
});

type Item = { id: number; name: string };
const helper = createAppColumnHelper<Item>();
const columns = helper.columns([
  helper.accessor("id", { header: "번호", sortFn: "basic" }),
  helper.accessor("name", { header: "이름" }),
]);
const items = [
  { id: 3, name: "다" },
  { id: 1, name: "가" },
  { id: 2, name: "나" },
];
function Fixture({ data }: { data: Item[] }) {
  const table = useAppTable({
    data,
    columns,
    getRowId: (row) => String(row.id),
    initialState: { pagination: { pageIndex: 0, pageSize: 2 } },
  });
  return (
    <DataTable.Root table={table}>
      <DataTable.Table caption="예제 목록">
        <DataTable.Header />
        <DataTable.Body padToPageSize emptyState="일치하는 항목이 없습니다." />
      </DataTable.Table>
      <DataTable.Pagination />
    </DataTable.Root>
  );
}
afterEach(cleanup);

it("마지막·빈 페이지도 높이를 예약하고 현재 항목 범위를 표시한다", async () => {
  const user = userEvent.setup();
  const view = render(<Fixture data={items} />);
  expect(screen.getByText("1–2 / 3개")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "다음" }));
  expect(screen.getByText("3–3 / 3개")).toBeInTheDocument();
  expect(screen.getByRole("table").querySelector("[data-table-padding]")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  view.rerender(<Fixture data={[]} />);
  await waitFor(() => expect(screen.getByText("0–0 / 0개")).toBeInTheDocument());
  expect(screen.getByText("일치하는 항목이 없습니다.")).toBeInTheDocument();
});

describe("Data Table 사용자 동작", () => {
  it("페이지 번호를 축약하고 키보드로 처음·끝·중간 페이지로 이동한다", async () => {
    const user = userEvent.setup();
    render(<Fixture data={Array.from({ length: 39 }, (_, id) => ({ id, name: `행 ${id}` }))} />);
    const nav = within(screen.getByRole("navigation", { name: "목록 페이지" }));
    const first = nav.getByRole("button", { name: "첫 페이지" });
    const last = nav.getByRole("button", { name: "마지막 페이지" });
    expect(first).toBeDisabled();
    expect(nav.getAllByRole("button", { name: /^\d+페이지$/ })).toHaveLength(6);
    await user.click(nav.getByRole("button", { name: "5페이지" }));
    expect(nav.getByRole("button", { name: "5페이지" })).toHaveAttribute("aria-current", "page");
    expect(nav.getAllByText("…")).toHaveLength(2);
    expect(nav.getByText("9–10 / 39개")).toBeInTheDocument();
    last.focus();
    await user.keyboard("{Enter}");
    expect(last).toBeDisabled();
    expect(nav.getByText("39–39 / 39개")).toBeInTheDocument();
    first.focus();
    await user.keyboard("{Enter}");
    expect(nav.getByText("1–2 / 39개")).toBeInTheDocument();
    expect(first).toBeDisabled();
  });

  it("키보드 정렬이 전체 목록에 적용된 뒤 페이지를 이동한다", async () => {
    const user = userEvent.setup();
    render(<Fixture data={items} />);
    expect(screen.getByRole("button", { name: "이전" })).toBeDisabled();
    screen.getByRole("button", { name: "번호" }).focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("columnheader", { name: /번호/ })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    expect(
      screen
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell")[0].textContent),
    ).toEqual(["1", "2"]);
    await user.click(screen.getByRole("button", { name: "다음" }));
    expect(screen.getByText("다")).toBeInTheDocument();
    expect(screen.queryByText("가")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "다음" })).toBeDisabled();
  });

  it("마지막 페이지에서 검색·삭제로 데이터가 줄면 유효한 페이지로 돌아온다", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Fixture data={items} />);
    await user.click(screen.getByRole("button", { name: "다음" }));
    expect(screen.getByText("2 / 2")).toBeInTheDocument();
    rerender(<Fixture data={[items[0]]} />);
    await waitFor(() => expect(screen.getByText("1 / 1")).toBeInTheDocument());
    expect(screen.getByText("다")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "다음" })).toBeDisabled();
  });

  it("빈 결과에서 표 이름과 안내를 유지하고 페이지 이동을 차단한다", () => {
    render(<Fixture data={[]} />);
    expect(screen.getByRole("table", { name: "예제 목록" })).toBeInTheDocument();
    expect(screen.getByText("일치하는 항목이 없습니다.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "이전" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "다음" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "첫 페이지" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "마지막 페이지" })).toBeDisabled();
  });
});

function ServerPages({ pageCount }: { pageCount: number }) {
  const table = useAppTable({
    data: items,
    columns,
    manualPagination: true,
    pageCount,
    initialState: { pagination: { pageIndex: 2, pageSize: 3 } },
  });
  return (
    <DataTable.Root table={table}>
      <DataTable.Pagination />
    </DataTable.Root>
  );
}

it("서버가 전체 건수를 주지 않으면 현재 범위만 표시하고 마지막을 모르면 끝 이동을 막는다", () => {
  const view = render(<ServerPages pageCount={-1} />);
  expect(screen.getByText("7–9개")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "마지막 페이지" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "다음" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: /^\d+페이지$/ })).toBeNull();
  view.rerender(<ServerPages pageCount={50} />);
  expect(screen.getByText("7–9개")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "마지막 페이지" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "50페이지" })).toBeInTheDocument();
});

function AlignedFixture({ align }: { align: "start" | "center" | "end" }) {
  const table = useAppTable({
    data: items.slice(0, 1),
    columns: helper.columns([helper.accessor("name", { header: "이름", meta: { align } })]),
  });
  return (
    <DataTable.Root table={table}>
      <DataTable.Table caption="정렬 확인">
        <DataTable.Header />
        <DataTable.Body />
      </DataTable.Table>
    </DataTable.Root>
  );
}
it.each(["start", "center", "end"] as const)(
  "열 정렬 %s를 헤더와 본문에 함께 적용하고 정렬 조작을 유지한다",
  async (align) => {
    const user = userEvent.setup();
    render(<AlignedFixture align={align} />);
    const header = screen.getByRole("columnheader");
    expect(header.style.textAlign).toBe(align);
    expect(screen.getByRole("cell").style.textAlign).toBe(align);
    await user.click(screen.getByRole("button", { name: "이름" }));
    expect(header).toHaveAttribute("aria-sort", "ascending");
  },
);
