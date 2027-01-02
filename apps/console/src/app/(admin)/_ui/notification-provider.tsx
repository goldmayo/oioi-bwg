"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { PushConfig } from "@oioi-bwg/contracts/notification";
import { useMutation } from "@tanstack/react-query";

import { useSessionReview } from "@/features/auth";

import { registerPushInstallation, unregisterPushInstallation } from "@/entities/notification";

import { connectPush, disconnectPush } from "../_lib/push-client";
import { usePushMessages } from "../_model/use-push-messages";

type PushState =
  | "unavailable"
  | "unsupported"
  | "denied"
  | "disabled"
  | "enabled"
  | "loading"
  | "registrationFailed"
  | "removalUnknown";
const context = createContext<{
  accountId: string;
  suspended: boolean;
  pushState: PushState;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
} | null>(null);
const preference = "oioi:push-disabled:v1";
const legacyInstallationKey = "oioi:push-installation:v1";
const registeredKey = "oioi:push-registered:v1";
function stored(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function save(key: string, value?: string) {
  try {
    if (value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
}
export function useNotificationContext() {
  const value = useContext(context);
  if (!value) throw new Error("NotificationProvider missing");
  return value;
}
export function NotificationProvider({
  accountId,
  config: settings,
  children,
}: {
  accountId: string;
  config: PushConfig | null;
  children: React.ReactNode;
}) {
  const { status } = useSessionReview();
  const suspended = status === "checking" || status === "failed";
  const config = suspended ? null : settings;
  const receive = usePushMessages(accountId, suspended);
  const { mutateAsync: bind, reset: forgetRegistration } = useMutation({
    mutationFn: registerPushInstallation,
    gcTime: 0,
    networkMode: "always",
    meta: { skipGlobalError: true },
  });
  const { mutateAsync: unbind } = useMutation({
    mutationFn: unregisterPushInstallation,
    networkMode: "always",
    meta: { skipGlobalError: true },
  });
  const [pushState, setPushState] = useState<PushState>(config ? "loading" : "unavailable");
  const controller = useRef<AbortController | null>(null);
  const registration = useRef<Promise<void> | null>(null);
  // 저장소 쓰기가 차단되어도 이 탭에서 등록한 기기는 권한 회수 시 해제한다.
  const registered = useRef(false);
  const busy = useRef(false);
  const removePending = useRef(false);

  const remove = useCallback(
    async (settings: PushConfig, signal: AbortSignal) => {
      removePending.current = true;
      await registration.current?.catch(() => {});
      if (signal.aborted) return;
      // 서버와 브라우저에서 모두 해제된 뒤에만 끄기로 표시한다.
      try {
        await unbind();
      } finally {
        if (!signal.aborted) await disconnectPush(settings, signal);
      }
      if (signal.aborted) return;
      removePending.current = false;
      registered.current = false;
      save(registeredKey);
    },
    [unbind],
  );

  const start = useCallback(
    async (settings: PushConfig, signal: AbortSignal) => {
      await connectPush(
        settings,
        {
          onMessage: (payload) => {
            if (!signal.aborted) void receive(payload);
          },
          onRegistered: async (fid) => {
            if (signal.aborted) return;
            registered.current = true;
            registration.current = bind(fid);
            try {
              await registration.current;
              if (!signal.aborted) {
                save(registeredKey, "true");
                setPushState("enabled");
              }
            } finally {
              registration.current = null;
              forgetRegistration();
            }
          },
          onError: () => {
            if (!signal.aborted) setPushState("registrationFailed");
          },
        },
        signal,
      );
    },
    [bind, forgetRegistration, receive],
  );

  const sync = useCallback(
    async (action: "enable" | "disable" | "refresh") => {
      if (!config || busy.current) return;
      busy.current = true;
      controller.current?.abort();
      const current = new AbortController();
      const { signal } = current;
      controller.current = current;
      setPushState("loading");
      try {
        if (
          !("Notification" in window) ||
          !("serviceWorker" in navigator) ||
          !("PushManager" in window)
        ) {
          setPushState("unsupported");
          return;
        }
        // 권한 창이 닫히며 발생한 focus가 설정 요청을 중복 실행하지 않게 한다.
        const permission =
          action === "enable" && Notification.permission === "default"
            ? await Notification.requestPermission()
            : Notification.permission;
        if (signal.aborted) return;
        if (action === "disable") save(preference, "true");
        if (action === "enable" && permission === "granted") save(preference);
        const denied = permission === "denied";
        const disabled =
          action === "disable" ||
          (action === "refresh" && (removePending.current || stored(preference) === "true"));
        if (permission !== "granted" || disabled) {
          if (
            action === "disable" ||
            removePending.current ||
            registered.current ||
            stored(registeredKey) === "true"
          ) {
            await remove(config, signal);
          }
          if (!signal.aborted) setPushState(denied ? "denied" : "disabled");
        } else {
          await start(config, signal);
        }
      } catch (error) {
        if (signal.aborted) return;
        if (removePending.current) setPushState("removalUnknown");
        else if (error instanceof Error && error.message === "PUSH_UNSUPPORTED")
          setPushState("unsupported");
        else setPushState("registrationFailed");
      } finally {
        if (!signal.aborted) busy.current = false;
      }
    },
    [config, remove, start],
  );

  useEffect(() => {
    if (stored(legacyInstallationKey) !== null) {
      save(registeredKey, "true");
      save(legacyInstallationKey);
    }
    if (!config) return;
    let active = true;
    const refresh = () => {
      if (active) void sync("refresh");
    };
    queueMicrotask(refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      active = false;
      controller.current?.abort();
      busy.current = false;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [config, sync]);
  return (
    <context.Provider
      value={{
        accountId,
        suspended,
        pushState: config ? pushState : "unavailable",
        enable: () => sync("enable"),
        disable: () => sync("disable"),
      }}
    >
      {children}
    </context.Provider>
  );
}
