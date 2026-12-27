import "server-only";

import { sql } from "drizzle-orm";
import type { Transaction } from "../db";
import { notificationDelivery } from "../db/schema";
import { pushQueue } from "../jobs/console";

/** 이전 발송기를 정지한 뒤 실행한다. 잠금은 동시 기동 시 인계 절차만 직렬화한다. */
export async function preparePushHandoff(tx: Transaction) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${pushQueue}))`);
  // 구 버전의 임대와 NETWORK, AUTHENTICATION에는 이미 제출한 건이 섞일 수 있다.
  await tx.execute(sql`
    update ${notificationDelivery} set status = 'OUTCOME_UNKNOWN', stopped_at = now()
    where status = 'PENDING' and (
      lease_token is not null or last_error_code in ('NETWORK', 'AUTHENTICATION')
    )
  `);
  await tx.execute(sql`
    update ${notificationDelivery} set status = 'DISCARDED', stopped_at = now(), last_error_code = 'EXPIRED'
    where status = 'PENDING' and (expires_at <= now() or next_attempt_at >= expires_at)
  `);
}

/** 스키마 49의 비분할 큐만 조회한다. 작업 변경은 pg-boss API로만 한다. */
export function findPushHandoffGaps(tx: Transaction) {
  return tx.execute<{
    id: string;
    scheduled: string;
    job: string | null;
    copies: number;
    blocked: boolean | null;
  }>(sql`
    select d.id, d.next_attempt_at as scheduled, min(j.id::text) as job,
      count(j.id)::int as copies, bool_or(j.blocked) as blocked
    from ${notificationDelivery} d
    left join pgboss.job_common j on j.name = ${pushQueue}
      and j.state in ('created', 'retry', 'active')
      and j.data = jsonb_build_object('deliveryId', d.id)
    where d.status = 'PENDING'
    group by d.id
    having count(j.id) <> 1 or bool_or(
      j.blocked or j.state in ('created', 'retry') and (
        j.retry_limit = 0 or j.start_after < date_trunc('milliseconds', d.next_attempt_at)
      )
    )
  `);
}
