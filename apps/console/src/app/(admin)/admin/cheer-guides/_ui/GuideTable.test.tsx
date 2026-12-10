import { useState } from "react";
import type { RowSelectionState } from "@tanstack/react-table";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import type { AdminCheerGuideSummary } from "@/entities/cheer-guide";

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

function table(guides: AdminCheerGuideSummary[], canManage = true) {
  return (
    <GuideTable
      guides={guides}
      selectedCount={0}
      canManage={canManage}
      hasFilter={false}
      selection={{}}
      onSelectionChange={() => {}}
      onDelete={() => {}}
    />
  );
}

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

it("선택 범위는 페이지 전체를 기준으로 계산하고 조건 밖으로 숨은 선택도 복귀 시 유지한다", async () => {
  render(<SelectableTable initialGuides={sampleGuides(12)} />);
  expect(screen.queryByRole("status")).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: "응원법 01 콘서트 응원법 선택" }));
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  fireEvent.click(await screen.findByRole("checkbox", { name: "응원법 11 콘서트 응원법 선택" }));
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toContain("현재 조건 안 2개 · 조건 밖 0개"),
  );

  fireEvent.change(screen.getByRole("combobox", { name: "현재 조건" }), {
    target: { value: "first" },
  });
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toContain("현재 조건 안 1개 · 조건 밖 1개"),
  );
  expect(screen.getByText("선택 삭제에는 조건 밖 항목도 포함됩니다.")).toBeTruthy();
  expect(
    (await screen.findByRole("checkbox", { name: "응원법 01 콘서트 응원법 선택" })).getAttribute(
      "aria-checked",
    ),
  ).toBe("true");

  fireEvent.change(screen.getByRole("combobox", { name: "현재 조건" }), {
    target: { value: "none" },
  });
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toContain("현재 조건 안 0개 · 조건 밖 2개"),
  );
  expect(screen.queryByRole("checkbox")).toBeNull();

  fireEvent.change(screen.getByRole("combobox", { name: "현재 조건" }), {
    target: { value: "all" },
  });
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toContain("현재 조건 안 2개 · 조건 밖 0개"),
  );
  expect(screen.queryByText("선택 삭제에는 조건 밖 항목도 포함됩니다.")).toBeNull();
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

it("재조회로 없어진 선택 ID는 실제 선택 총계에서 제외하고 총계가 0이면 안내를 숨긴다", async () => {
  render(<SelectableTable initialGuides={sampleGuides(3)} />);
  fireEvent.click(screen.getByRole("checkbox", { name: "응원법 01 콘서트 응원법 선택" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "응원법 02 콘서트 응원법 선택" }));
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toContain("현재 조건 안 2개 · 조건 밖 0개"),
  );

  fireEvent.click(screen.getByRole("button", { name: "첫 항목 제외 후 재조회" }));
  await waitFor(() =>
    expect(screen.getByRole("status").textContent).toContain("현재 조건 안 1개 · 조건 밖 0개"),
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
