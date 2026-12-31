import Link from "next/link";

import { adminPaths } from "@/shared/config/admin-routes";
import { Button } from "@/shared/ui/button";

// 초대 입력과 식별자를 목록에 복사하지 않는다. 재조회로 행이 사라져도 결과는 남긴다.
export type InvitationResult = {
  action: "invite" | "resend";
  outcome: "submitted" | "unconfirmed" | "unknown";
};
export type CommandNotice = InvitationResult & { triggerId: string };

export function focusResultIfHidden(triggerId: string) {
  const result = document.getElementById(`${triggerId}-result`);
  if (!result) return false;
  const bounds = result.getBoundingClientRect();
  const trigger = document.getElementById(triggerId)?.getBoundingClientRect();
  if (
    trigger &&
    trigger.bottom <= window.innerHeight &&
    bounds.top >= 0 &&
    bounds.bottom <= window.innerHeight
  )
    return false;
  result.focus();
  return true;
}

function describe(notice: CommandNotice) {
  const action = notice.action === "invite" ? "발급" : "재발급";
  if (notice.outcome === "unknown")
    return `초대 결과를 확인하지 못했습니다. 이미 링크가 ${action}됐을 수 있습니다.`;
  const delivery =
    notice.outcome === "submitted"
      ? "메일 발송 요청이 접수됐습니다. 실제 수신 여부는 별도로 확인해 주세요."
      : "메일 전달 여부를 확인할 수 없습니다.";
  return `초대 링크를 ${action}했습니다. ${delivery}`;
}

export function AdminCommandNotice({
  notice,
  refresh,
  refreshing,
  dismiss,
}: {
  notice: CommandNotice;
  refresh?: () => void;
  refreshing: boolean;
  dismiss: () => void;
}) {
  const uncertain = notice.outcome !== "submitted";
  return (
    <div
      id={`${notice.triggerId}-result`}
      tabIndex={-1}
      className="bg-muted focus-visible:outline-ring space-y-2 rounded-md border p-3 text-sm leading-6 break-keep"
    >
      <p className="font-medium" role={uncertain ? "alert" : "status"}>
        {describe(notice)}
      </p>
      {uncertain && (
        <ol className="list-decimal pl-5">
          <li>
            계정과 초대 대기 목록을 다시 확인해 주세요. 이미 가입했다면 다시 초대하지 않습니다.
          </li>
          <li>
            {refresh ? (
              <Link
                className="underline underline-offset-4"
                href={adminPaths.audit}
                prefetch={false}
              >
                감사 이력
              </Link>
            ) : (
              "감사 이력"
            )}
            에서 메일 요청과 제출 결과를 대조해 주세요.
          </li>
          <li>
            기존 연락 수단으로 수신 여부를 확인해 주세요. 유효한 최신 링크를 받았다면 그대로
            사용합니다.
          </li>
        </ol>
      )}
      <div className="flex flex-wrap gap-2">
        {uncertain && refresh && (
          <Button variant="outline" className="max-md:h-11" onClick={refresh} disabled={refreshing}>
            {refreshing ? "목록 불러오는 중…" : "목록 다시 불러오기"}
          </Button>
        )}
        <Button
          variant="ghost"
          className="max-md:h-11"
          onClick={(event) => {
            const fallback = event.currentTarget.closest("section")?.querySelector("h1");
            (document.getElementById(notice.triggerId) ?? fallback)?.focus();
            dismiss();
          }}
        >
          안내 닫기
        </Button>
      </div>
    </div>
  );
}
