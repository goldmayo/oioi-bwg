import { useId, useState } from "react";
import type { AuditEntry } from "@oioi-bwg/contracts/console-audit";
import { ChevronDown } from "lucide-react";

import { cn } from "@/shared/lib/utils";

import {
  actionNames,
  actorNames,
  evidenceNote,
  failureNames,
  originNames,
  outcomeNames,
  reasonNames,
  scopeNames,
  sourceNames,
  targetNames,
} from "../_model/labels";

const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const timeFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function actorText({ actor }: AuditEntry, full = false) {
  const name = actorNames[actor.kind];
  if ("uid" in actor) return name + " #" + actor.uid;
  if ("accountId" in actor)
    return name + " · " + (full ? actor.accountId : actor.accountId.slice(-8));
  return name;
}

function targetText({ target }: AuditEntry, full = false) {
  const name = targetNames[target.kind];
  return target.id ? name + " · " + (full ? target.id : target.id.slice(-8)) : name;
}

function Detail({ entry }: { entry: AuditEntry }) {
  const { action, at, evidence: e } = entry;
  const occurred = new Date(at);
  const values = [
    ["발생 시각", dateFormat.format(occurred) + " " + timeFormat.format(occurred) + " KST"],
    ["기록 출처", originNames[entry.origin]],
    ["수행자", actorText(entry, true)],
    ["대상", targetText(entry, true)],
    ["기록 ID", entry.id],
    ["연결 ID", e.referenceId],
    ["인증 방식", e.method && (e.method === "betterAuth" ? "Better Auth" : "Auth.js")],
    ["조회 유형", e.source && sourceNames[e.source]],
    ["조회 범위", e.scope && scopeNames[e.scope]],
    ["감사 조회", e.includedReads === undefined ? undefined : e.includedReads ? "포함" : "제외"],
    ["버전", e.version],
    [
      action === "admins.response" ? "관리자 수" : action === "carousel.draft" ? "변경 수" : "건수",
      e.count,
    ],
    ["초대 수", e.invitationCount],
    ["처리 사유", e.reason && reasonNames[e.reason]],
    [
      "등록 방식",
      e.replaced === undefined ? undefined : e.replaced ? "기존 파형 교체" : "신규 등록",
    ],
    ["실패 원인", e.errorCode && failureNames[e.errorCode]],
  ] as const;
  return (
    <div className="bg-muted/40 space-y-4 border-t px-4 py-4 md:px-6">
      <dl className="grid gap-x-8 gap-y-3 text-sm lg:grid-cols-2">
        {values.map(
          ([label, value]) =>
            value !== undefined && (
              <div key={label} className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="[overflow-wrap:anywhere] tabular-nums">{value}</dd>
              </div>
            ),
        )}
      </dl>
      <p className="text-muted-foreground border-t pt-3 text-sm leading-6">{evidenceNote(entry)}</p>
    </div>
  );
}

const columns = "md:grid-cols-[8rem_1.3fr_1fr_1fr_4rem_1rem] md:items-center md:gap-x-4";
function Row({ entry, open, toggle }: { entry: AuditEntry; open: boolean; toggle: () => void }) {
  const id = useId();
  const occurred = new Date(entry.at);
  const name = actionNames[entry.action];
  const result = entry.outcome;
  return (
    <li>
      <button
        type="button"
        className={cn(
          "hover:bg-muted/50 active:bg-muted focus-visible:outline-ring grid w-full grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-2 gap-y-1 px-3 py-3 text-left text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 aria-expanded:bg-muted/50 md:px-4",
          columns,
        )}
        aria-label={name + " 상세"}
        aria-describedby={id + "-summary"}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={toggle}
        onKeyDown={(event) => {
          if (open && event.key === "Escape") toggle();
        }}
      >
        <time
          dateTime={entry.at}
          className="text-muted-foreground text-xs tabular-nums max-md:col-span-3 max-md:row-start-3 md:flex md:flex-col"
        >
          <span>{dateFormat.format(occurred)} </span>
          <span>{timeFormat.format(occurred)}</span>
        </time>
        <span className="font-semibold max-md:col-start-1 max-md:row-start-1">{name}</span>
        <span className="text-muted-foreground text-xs tabular-nums max-md:col-span-3 max-md:row-start-2 md:text-sm">
          {actorText(entry)}
          <span className="md:hidden"> → {targetText(entry)}</span>
        </span>
        <span className="hidden tabular-nums md:block">{targetText(entry)}</span>
        <span
          className={cn(
            "text-xs font-semibold max-md:col-start-2 max-md:row-start-1 md:text-sm",
            result === "success" && "text-success",
            ["failed", "denied", "limited"].includes(result) && "text-destructive",
          )}
        >
          {outcomeNames[result]}
        </span>
        <ChevronDown
          aria-hidden
          className={cn(
            "text-muted-foreground size-4 max-md:col-start-3 max-md:row-start-1",
            open && "rotate-180",
          )}
        />
      </button>
      <span className="sr-only" id={id + "-summary"}>
        {dateFormat.format(occurred)} {timeFormat.format(occurred)} 수행자 {actorText(entry)} 대상{" "}
        {targetText(entry)} 결과 {outcomeNames[result]}
      </span>
      {open && (
        <div id={id}>
          <Detail entry={entry} />
        </div>
      )}
    </li>
  );
}

export function AuditRows({ items }: { items: AuditEntry[] }) {
  const [expanded, setExpanded] = useState<string>();
  if (!items.length)
    return (
      <p className="text-muted-foreground border-y py-14 text-center text-sm" role="status">
        이 범위에 표시할 기록이 없습니다.
      </p>
    );
  return (
    <div className="bg-table-surface overflow-hidden rounded-lg border">
      <div
        aria-hidden
        className={cn(
          "text-muted-foreground bg-muted/40 hidden border-b px-4 py-3 text-xs font-medium md:grid",
          columns,
        )}
      >
        <span>발생 시각 (KST)</span>
        <span>업무</span>
        <span>수행자</span>
        <span>대상</span>
        <span>결과</span>
      </div>
      <ul className="divide-y" aria-label="감사 기록">
        {items.map((entry) => {
          const key = entry.origin + entry.id;
          const open = expanded === key;
          return (
            <Row
              key={key}
              entry={entry}
              open={open}
              toggle={() => setExpanded(open ? undefined : key)}
            />
          );
        })}
      </ul>
    </div>
  );
}
