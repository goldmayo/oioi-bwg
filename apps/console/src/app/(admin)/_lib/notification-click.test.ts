import { expect, test, vi } from "vitest";

import { openNotification } from "./notification-click";

const id = "019a0170-0000-7000-8000-000000000001";
const origin = "https://console.example.test";

test("닫힌 탭이나 Console 외부 창만 있으면 고정된 알림 URL로 연다", async () => {
  const openWindow = vi.fn();
  const tab = { focus: vi.fn(), postMessage: vi.fn() };
  for (const windows of [
    [],
    [
      { ...tab, url: "https://other.invalid/admin" },
      { ...tab, url: origin + "/login" },
    ],
  ]) {
    await openNotification(id, origin, { matchAll: async () => windows, openWindow });
  }
  expect(openWindow).toHaveBeenCalledTimes(2);
  expect(openWindow).toHaveBeenCalledWith(`/admin/notifications?notificationId=${id}`);
  expect(tab.postMessage).not.toHaveBeenCalled();
});

test("잘못된 알림 태그와 임의 URL은 열지 않는다", async () => {
  const clients = { matchAll: vi.fn(), openWindow: vi.fn() };
  for (const tag of ["", "https://other.invalid", id + "&next=/admin"]) {
    await openNotification(tag, origin, clients);
  }
  expect(clients.matchAll).not.toHaveBeenCalled();
  expect(clients.openWindow).not.toHaveBeenCalled();
});
