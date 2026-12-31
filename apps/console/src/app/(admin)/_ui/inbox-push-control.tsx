"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { CircleAlert } from "lucide-react";

import { Button } from "@/shared/ui/button";

import { useNotificationContext } from "./notification-provider";

const messages = {
  unavailable: "브라우저 알림을 사용할 수 없습니다. 결과는 알림함에서 확인할 수 있습니다.",
  unsupported: "이 브라우저는 알림을 지원하지 않습니다. 결과는 알림함에서 확인할 수 있습니다.",
  denied:
    "브라우저에서 알림을 차단했습니다. 사이트 설정에서 알림을 허용해 주세요. 결과는 알림함에서 확인할 수 있습니다.",
  registrationFailed:
    "브라우저 알림 등록을 확인하지 못했습니다. 결과는 알림함에서 확인할 수 있습니다.",
  removalUnknown: "브라우저 알림 해제를 확인하지 못했습니다. 연결을 확인한 뒤 다시 해제해 주세요.",
};

export function InboxPushControl({
  children,
  className,
}: {
  children?: ReactNode;
  className?: string;
}) {
  const { pushState } = useNotificationContext();
  const panel = useRef<HTMLDivElement>(null);
  const restore = useRef(false);
  useEffect(() => {
    if (!restore.current || pushState === "loading") return;
    restore.current = false;
    if (document.activeElement === document.body)
      panel.current
        ?.querySelector<HTMLElement>("button:not(:disabled), [role=status]")
        ?.focus({ preventScroll: true });
  }, [pushState]);
  const ready = pushState === "enabled" || pushState === "disabled" || pushState === "loading";
  return (
    <div
      className={className}
      ref={panel}
      onClickCapture={(event) => {
        if (event.target instanceof Element && event.target.closest("button"))
          restore.current = true;
      }}
    >
      {ready ? (children ?? <PushButton />) : <PushProblem state={pushState} />}
    </div>
  );
}

function PushButton() {
  const { pushState, enable, disable } = useNotificationContext();
  const enabled = pushState === "enabled";
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="max-md:min-h-11"
      disabled={pushState === "loading"}
      onClick={() => void (enabled ? disable() : enable())}
    >
      {pushState === "loading"
        ? "알림 설정 중…"
        : enabled
          ? "브라우저 알림 끄기"
          : "브라우저 알림 켜기"}
    </Button>
  );
}
function PushProblem({ state: pushState }: { state: keyof typeof messages }) {
  const { enable, disable } = useNotificationContext();
  const register = pushState === "registrationFailed";
  const remove = pushState === "removalUnknown";
  return (
    <div className="space-y-2 text-sm leading-5 break-keep">
      <p
        role={register || remove ? "alert" : "status"}
        tabIndex={-1}
        className="text-foreground flex items-start gap-2"
      >
        {(register || remove) && (
          <CircleAlert aria-hidden className="text-destructive mt-0.5 size-4 shrink-0" />
        )}
        {messages[pushState]}
      </p>
      {(register || remove) && (
        <div className="flex flex-wrap gap-2 pl-6">
          {register && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="max-md:min-h-11"
              onClick={() => void enable()}
            >
              다시 등록
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="max-md:min-h-11"
            onClick={() => void disable()}
          >
            {register ? "브라우저 알림 끄기" : "다시 해제"}
          </Button>
        </div>
      )}
    </div>
  );
}
