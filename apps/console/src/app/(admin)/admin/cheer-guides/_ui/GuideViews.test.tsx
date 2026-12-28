import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { type GuideFilters, initialGuideFilters } from "../_lib/filter-guides";

import { GuideViews, SaveViewButton, useGuideViews } from "./GuideViews";

afterEach(cleanup);

function Header({
  filters,
  apply,
}: {
  filters: GuideFilters;
  apply: (filters: GuideFilters) => void;
}) {
  const views = useGuideViews(filters);
  return (
    <>
      <GuideViews filters={filters} views={views} onApply={apply} />
      <SaveViewButton views={views} />
    </>
  );
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

it.each([false, true])(
  "검색어 포함을 명시적으로 고른 경우에만 보기로 복원하고 화면 이탈 시 폐기한다 (%s)",
  async (include) => {
    const apply = vi.fn();
    const filters = { ...initialGuideFilters, mode: "CONCERT", search: "고민" };
    const view = render(<Header filters={filters} apply={apply} />);
    click("보기 저장");
    fireEvent.change(screen.getByLabelText("보기 이름"), { target: { value: "내 콘서트" } });
    const checkbox = screen.getByRole("checkbox");
    expect((checkbox as HTMLInputElement).checked).toBe(false);
    if (include) fireEvent.click(checkbox);
    click("저장");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(apply).not.toHaveBeenCalled();
    view.rerender(<Header filters={initialGuideFilters} apply={apply} />);
    click("내 보기");
    click(/^내 콘서트.*공연/);
    expect(apply).toHaveBeenCalledWith({ ...filters, search: include ? "고민" : "" });
    view.unmount();
    render(<Header filters={initialGuideFilters} apply={apply} />);
    click("내 보기");
    expect(screen.queryByText("내 콘서트")).toBeNull();
  },
);

it("검색어 단독 저장은 동의가 필요하며, 중복 이름을 거절하고 저장한 보기만 삭제한다", async () => {
  const apply = vi.fn();
  const header = (search: string) => (
    <Header filters={{ ...initialGuideFilters, search }} apply={apply} />
  );
  const view = render(header("고민"));
  click("보기 저장");
  const name = () =>
    fireEvent.change(screen.getByLabelText("보기 이름"), { target: { value: "검토" } });
  name();
  click("저장");
  expect(await screen.findByText("저장할 조건을 선택해 주세요.")).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox"));
  click("저장");
  await screen.findByRole("button", { name: "내 보기 · 검토" });
  view.rerender(header("다른 곡"));
  click("보기 저장");
  name();
  click("저장");
  expect(await screen.findByText("이미 사용 중인 이름입니다.")).toBeTruthy();
  click("취소");
  click("내 보기");
  click("검토 보기 삭제");
  click("보기 삭제");
  click("내 보기");
  expect(screen.queryByText("검토")).toBeNull();
  expect(apply).not.toHaveBeenCalled();
});
