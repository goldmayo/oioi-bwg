import { entityIdSchema } from "@oioi-bwg/contracts/entity-id";

export const notificationClick = "oioi:notification-click:v1";

type Tab = {
  url: string;
  focus: () => Promise<unknown>;
  postMessage: (message: string, transfer: MessagePort[]) => void;
};

// 이전 버전이나 로딩 중인 탭에는 수신자가 없을 수 있다. 응답 전에는 ID를 전달하지
// 않아 늦은 응답과 새 창 진입이 같은 읽음 처리를 중복 실행하지 않는다.
function requestTab(tab: Tab) {
  const { port1, port2 } = new MessageChannel();
  return new Promise<MessagePort | null>((resolve) => {
    const timeout = setTimeout(() => {
      port1.close();
      resolve(null);
    }, 500);
    port1.onmessage = () => {
      clearTimeout(timeout);
      resolve(port1);
    };
    tab.postMessage(notificationClick, [port2]);
  });
}

export async function openNotification(
  tag: string,
  origin: string,
  clients: {
    matchAll: (options: { type: "window" }) => Promise<readonly Tab[]>;
    openWindow: (href: string) => Promise<unknown>;
  },
) {
  const parsed = entityIdSchema.safeParse(tag);
  if (!parsed.success) return;
  const windows = await clients.matchAll({ type: "window" });
  const tab = windows.find(({ url }) => {
    const page = new URL(url);
    return (
      page.origin === origin && (page.pathname === "/admin" || page.pathname.startsWith("/admin/"))
    );
  });
  if (tab) {
    const port = await requestTab(tab).catch(() => null);
    if (port) {
      try {
        await tab.focus();
        port.postMessage({ notificationId: parsed.data });
        return;
      } catch {
        // 응답 뒤 닫힌 탭은 새 창에서 처리한다.
      } finally {
        port.close();
      }
    }
  }
  await clients.openWindow(`/admin/notifications?notificationId=${parsed.data}`);
}
