"use client";

import { Fragment, type ReactNode } from "react";

import { useSessionReview } from "@/features/auth";

import { Button } from "@/shared/ui/button";

/** 세션 교체를 확인하는 동안 이전 계정의 선택, 개인 보기와 포털을 함께 폐기한다. */
export function AdminListSession({ children }: { children: ReactNode }) {
  const { status, revision } = useSessionReview();
  if (status === "checking")
    return (
      <p className="p-4" role="status">
        로그인 상태를 확인하고 있습니다.
      </p>
    );
  if (status === "failed")
    return (
      <div role="alert" className="space-y-3 p-4 text-sm">
        <p>로그인 상태를 확인하지 못해 목록을 닫았습니다.</p>
        <Button variant="outline" type="button" onClick={() => window.location.reload()}>
          다시 시도
        </Button>
      </div>
    );
  return <Fragment key={revision}>{children}</Fragment>;
}
