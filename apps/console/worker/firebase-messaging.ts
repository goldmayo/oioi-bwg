import { initializeApp } from "firebase/app";
import { getMessaging } from "firebase/messaging/sw";
import type { PushConfig } from "@oioi-bwg/contracts/notification";
import { openNotification } from "../src/app/(admin)/_lib/notification-click";
declare const self: ServiceWorkerGlobalScope & { __OIOI_PUSH_CONFIG__: PushConfig };
// Firebase가 기본 클릭 처리기를 등록하기 전에 Console이 클릭을 단독 처리한다.
self.addEventListener("notificationclick", (event) => {
  event.stopImmediatePropagation();
  event.notification.close();
  event.waitUntil(openNotification(event.notification.tag, self.location.origin, self.clients));
});
getMessaging(initializeApp(self.__OIOI_PUSH_CONFIG__));
self.addEventListener("install", () => {
  void self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
