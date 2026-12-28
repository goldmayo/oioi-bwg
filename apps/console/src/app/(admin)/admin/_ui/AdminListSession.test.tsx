import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { useSessionReview } from "@/features/auth";

import { AdminListSession } from "./AdminListSession";

vi.mock("@/features/auth", () => ({ useSessionReview: vi.fn() }));
afterEach(cleanup);

it("계정 교체 확인 중에는 기존 작업을 폐기하며 실패해도 다시 노출하지 않는다", () => {
  function list(status: ReturnType<typeof useSessionReview>["status"], revision = 0) {
    vi.mocked(useSessionReview).mockReturnValue({ status, revision });
    return (
      <AdminListSession>
        <input type="checkbox" aria-label="선택" />
      </AdminListSession>
    );
  }
  const view = render(list("ready"));
  const selected = () => (screen.getByRole("checkbox") as HTMLInputElement).checked;
  fireEvent.click(screen.getByRole("checkbox"));
  view.rerender(list("background"));
  expect(selected()).toBe(true);
  view.rerender(list("checking"));
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.getByRole("status")).toBeTruthy();
  view.rerender(list("failed", 1));
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.getByRole("button", { name: "다시 시도" })).toBeTruthy();
  view.rerender(list("ready", 1));
  expect(selected()).toBe(false);
  fireEvent.click(screen.getByRole("checkbox"));
  view.rerender(list("ready", 2));
  expect(selected()).toBe(false);
});
