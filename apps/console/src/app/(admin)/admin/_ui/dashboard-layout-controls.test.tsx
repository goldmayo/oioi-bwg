import type { Layout } from "react-grid-layout/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useMediaQuery } from "@/shared/model/useMediaQuery";

import {
  type DashboardLayout,
  defaultDashboardLayout,
  visibleDesktopLayout,
} from "../_model/dashboard-layout";

import { DashboardLayoutControls } from "./dashboard-layout-controls";

vi.mock("@/shared/model/useMediaQuery", () => ({ useMediaQuery: vi.fn() }));
afterEach(() => vi.clearAllMocks());

function setup(desktop: boolean, layout: DashboardLayout) {
  vi.mocked(useMediaQuery).mockReturnValue(desktop);
  const actions = {
    onSave: vi.fn(),
    onToggle: vi.fn(),
    onMove: vi.fn(),
    onDesktopChange: vi.fn<(next: Layout) => void>(),
    onReset: vi.fn(),
  };
  render(
    <DashboardLayoutControls layout={layout} dirty={false} returnHref="/admin" {...actions} />,
  );
  return actions;
}

it("숨긴 위젯을 건너뛰어 모바일 순서를 바꾸고 양 끝은 넘지 않는다", () => {
  const { onMove } = setup(false, { ...defaultDashboardLayout, hidden: ["content"] });
  fireEvent.click(screen.getByRole("button", { name: "방문 요약 위로 이동" }));
  fireEvent.click(screen.getByRole("button", { name: "브라우저별 활성 사용자 아래로 이동" }));
  expect(onMove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "작업 알림 위로 이동" }));
  expect(onMove).toHaveBeenCalledWith(1, 0);
});

it("마지막 표시 위젯은 숨길 수 없으며 기본 배치 취소 후 변경하지 않는다", async () => {
  const { onReset } = setup(false, {
    ...defaultDashboardLayout,
    hidden: defaultDashboardLayout.mobile.slice(1),
  });
  expect(screen.getByRole("checkbox", { name: "방문 요약" })).toHaveProperty("disabled", true);
  fireEvent.click(screen.getByRole("button", { name: "기본 배치" }));
  const dialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "취소" }));
  expect(onReset).not.toHaveBeenCalled();
});

it("데스크톱 입력에서는 12열 초과를 막고 보이는 위젯만 이동·조절한다", async () => {
  const layout: DashboardLayout = { ...defaultDashboardLayout, hidden: ["content"] };
  const before = visibleDesktopLayout(layout);
  const { onDesktopChange, onSave } = setup(true, layout);
  fireEvent.click(screen.getByRole("button", { name: "방문 요약 위치와 크기 조절" }));
  const dialog = within(await screen.findByRole("dialog"));
  const apply = dialog.getByRole("button", { name: "미리보기에 적용" });
  const column = dialog.getByRole("spinbutton", { name: "시작 열" });
  const height = dialog.getByRole("spinbutton", { name: "높이" });
  fireEvent.change(column, { target: { value: "8" } });
  fireEvent.click(apply);
  await dialog.findByRole("alert");
  expect(onDesktopChange).not.toHaveBeenCalled();
  fireEvent.change(column, { target: { value: "3" } });
  fireEvent.change(height, { target: { value: "6" } });
  fireEvent.click(apply);
  await waitFor(() => expect(onDesktopChange).toHaveBeenCalledTimes(1));
  const [next] = onDesktopChange.mock.calls[0];
  expect(next.find((item) => item.i === "summary")).toMatchObject({ x: 2, h: 6 });
  expect(next.find((item) => item.i === "trend")?.y).toBeGreaterThanOrEqual(6);
  expect(next.some((item) => item.i === "content")).toBe(false);
  expect(visibleDesktopLayout(layout)).toEqual(before);
  expect(onSave).not.toHaveBeenCalled();
});
