import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { adminPaths } from "@/shared/config/admin-routes";

import { DashboardContent, DashboardJobs } from "./dashboard-overview";

it.each([
  [0, "0"],
  [1234, "1,234"],
] as const)("현재 공개 수 %i와 알림 내역 경로를 유지한다", (count, value) => {
  render(
    <>
      <DashboardContent publishedGuideCount={count} />
      <DashboardJobs />
    </>,
  );
  expect(screen.getByText(value).textContent).toContain(value + "개");
  expect(screen.getByRole("link", { name: "알림 내역" }).getAttribute("href")).toBe(
    adminPaths.notificationList,
  );
});
