---
title: "Deployment / Migration Runbook"
document_id: "12"
version: "1.44"
status: "active"
authority: "runbook"
updated_at: "2026-12-27"
depends_on:
  - "01"
  - "02"
  - "03"
  - "04"
  - "05"
  - "06"
  - "07"
  - "08"
  - "09"
  - "10"
  - "11"
related: []
tags:
  - "migration"
  - "deployment"
  - "docker"
  - "oci"
  - "nextjs"
---

# oioi-bwg Deployment / Migration Runbook v1.44

## 1. 목적

현재 배포는 [§21](#21-cicd), 백업과 복귀는 §18~19, 호스트 작업은 [OCI 안내](../../ops/oci/README.md)를 따른다.
새 DB 변경은 §15.1에 따라 별도로 판정한다. 과거 단계가 종료돼도 새 운영 변경을 허용하지 않는다.

## 2. 목표 Runtime

```text
Next.js 16 App Router
Node.js standalone
Docker
Caddy
OCI Compute Instance
PostgreSQL 17
```

---

## 3. Migration 기본 원칙

```text
runtime 먼저 정상화
architecture boundary 정리
server/data/auth 연결
observability/test
deployment
```

한 번에 전면 rewrite하지 않는다.

---

## 4~12. 이전 단계의 적용 범위

M0~M8은 최초 전환 순서를 기록한 단계 번호다. 새 구현의 선행 체크리스트로 사용하지 않는다.
[초기 계획 원문](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/oioi-bwg-architecture-clean-v1/12-deployment-migration-runbook.md#L66)과 [단계별 실제 판정](../archive/README.md)을 구분한다.
M7 데이터 계층 검증은 [9건의 범위](../archive/m7/RESULT.md)에 한정한다. M8의 런타임·에셋 계약은 11을 따른다.

## 13. Phase M9 — Deployment

현재 배포 경계는 아래를 유지한다. [초기 활성화와 실패·복구 이력](../archive/OPERATIONS.md)은 당시 범위에서만 읽는다.

```text
GitHub quality gate
→ private OCIR의 manifest digest release identity
→ 검증한 Promotion candidate의 동일 digest
→ GitHub Actions / Compute Run Command
→ Docker Compose
→ health / readiness / smoke
→ release state update
```

OCI Resource Manager는 새 OCI infrastructure의 Terraform plan/apply/state를 소유한다. 기존
Compute, VCN, subnet, boot volume, PostgreSQL data는 data source/input으로 참조하고 별도 import
결정 없이 ownership을 가져오지 않는다.

서비스 리전은 `ap-osaka-1`, OCIR endpoint는 region에서 유도한 `ap-osaka-1.ocir.io`로 고정한다.
OCIR의 source SHA를 포함한 candidate tag(§21)는 traceability 용도이며 repository나 tag 자체의 OCI-level immutability를
가정하지 않는다. 배포와 rollback의 immutable identity는 `<repository>@sha256:<digest>`다.

### 13.1. Initial Resource Manager reconciliation

2026-09-11 operator가 실행한 `oioi-bwg-m9` Stack의 첫 Plan은 `20 add / 0 change / 0 destroy`였고 기존
Compute/Subnet/`oioibawige-db-backup` data lookup이 성공했다. 첫 Apply는 일부 resource를 생성한 뒤
COMMAND_SPEC의 잘못된 argument substitution mode와 지원되지 않는 OCIR `isImmutable` 때문에 실패했다.

동일 Stack/state를 유지한 채 호환성 수정이 반영된 source로 다시 Plan한다. 성공 생성된 resource를
수동 삭제하거나 clean-slate Apply를 유도하지 않는다. 다음 Plan은 다음 기준을 모두 만족해야 한다.

```text
이미 state에 생성된 resource -> destroy 없음, 예상하지 않은 replace 없음
실패했거나 아직 생성되지 않은 resource -> create
기존 production Compute/Subnet/backup bucket -> data/read-only 유지
```

남은 create 수는 이전 로그에서 추정하지 않고 새 Resource Manager Plan을 source of truth로 삼는다.

---

## 14. Docker

Docker/OCIR image portability는 11 §12.1의 `NEXT_PUBLIC_*` 원칙을 따른다.

Next standalone output을 기준으로 최소 runtime image를 구성한다.

현재 앱의 tracing root는 저장소 루트이며, `apps/web/.next/standalone` 전체를 runtime image로 복사한다.
진입점은 `apps/web/server.js`이고, `public`과 `.next/static`도 runtime의 `apps/web` 아래에 배치한다.
단일 web container의 port, health/readiness, 환경변수 주입과 배포 topology는 유지한다.

container 안에 development toolchain 전체를 넣지 않는다.

Docker build는 Root와 같은 exact Turbo CLI로 대상 workspace를 prune한다. pruned JSON/partial lock을
먼저 복사해 frozen install한 뒤 pruned full source를 복사한다. Web/Console 단독 target에는 상대 앱·
Relay·repository-tools를 포함하지 않는다. 공통 source package·env/secret·standalone 계약은 유지한다.
일반 CI와 Promotion 모두 각 Dockerfile의 BUILD_APP=web/console만 사용한다. all과 상대 앱 값은
설치 전에 거절한다. 각 verification-cache target도 해당 앱 산출물만 검사한다.

Image는 §21의 source SHA를 포함한 candidate tag로 traceability를 남기되 release identity는 OCIR
manifest digest로 고정한다. `latest`, `development` 같은 mutable tag를 deployment input으로
사용하지 않는다.

Application container의 Docker `json-file` log는 `max-size: 10m`, `max-file: 5`로 회전한다. 기존
PostgreSQL container는 repository ownership 밖이므로 activation checklist에서 log rotation을 확인한다.
자동 `docker system prune -a`는 두지 않는다.

---

## 15. PostgreSQL

PostgreSQL은 이미 OCI Docker 환경에 존재한다.

migration runbook에서는 다음만 확인한다.

```text
connection
schema compatibility
migration execution
backup
restore
health
```

data copy를 다시 수행하지 않는다.

Production PostgreSQL identity는 bootstrap/admin, migrator/owner, application runtime으로
분리한다. Next.js `DATABASE_URL`은 DDL/role management 권한이 없는 application user만
사용하고, production migration은 migrator를 사용하는 명시적 privileged operation으로
유지한다.

초기 ownership bootstrap은 tracked application table/sequence와 Drizzle migration metadata만
이관한다. `public`/`drizzle` 전체 relation, extension-owned object, host-owned object, schema
ownership, database 전체 `PUBLIC CONNECT`는 변경하지 않는다. Migrator에는 필요한 schema
`USAGE`/`CREATE`와 database `CONNECT`만 부여하고 database `CREATE`는 명시적으로 회수한다. App에는
application DML과 required sequence usage만 부여한다.

---


## 15.1. Drizzle Migration Execution

DB schema migration 실행 시점은 12가 소유한다.

```text
DB backup
→ migration compatibility check
→ Drizzle migration 실행
→ application deploy
→ health verification
```

가능하면 expand / migrate / contract 순서를 따른다.

destructive migration과 application deploy를 하나의 irreversible step으로 묶지 않는다.

migration 실패 시 application deploy를 진행하지 않는다.

Migration 실행 주체는 CI 자동 단계 또는 수동 승인 단계 중 하나로 구현할 수 있다. 초기 운영에서는 production schema 변경에 수동 승인 gate를 두는 방식을 우선 고려한다.

Drizzle PostgreSQL 기본 migrator의 무조건적인 `CREATE SCHEMA IF NOT EXISTS drizzle`은 기존 schema에도
database `CREATE`를 요구한다. Repository migration entrypoint는 schema 존재를 먼저 확인하고 최초
bootstrap에서만 schema를 생성한다. Drizzle migrator는 기존 `public`/`drizzle` 내부 DDL을 수행하며 임의
schema를 생성할 수 없어야 한다. Console 작업 큐는 아래 별도 절차를 따른다.

## 15.2. Console 작업 큐 설치

2026-12-27 · v1.41 · [#543](https://github.com/goldmayo/oioi-bwg/issues/543).
pg-boss 12.43.0의 스키마 49를 전용 `pgboss`에 설치한다. 실행 주체는 Console Node 프로세스의 푸시 워커다.
설치와 큐 준비만으로 워커를 시작하지 않는다.

2026-12-27 · v1.42 · [#545](https://github.com/goldmayo/oioi-bwg/issues/545).
`CONSOLE_PUSH_ENABLED=true`인 환경에서는 이 버전의 앱을 시작하기 전에 아래 설치와 권한 검증을 끝낸다.
기기별 발송 대기가 새로 생길 때 큐에 등록하지 못하면 파형 결과 저장도 실패한다.
[발송 대기와 등록 조건](../domain/DOMAIN_SPECIFICATION.md#기기별-발송과-복구)에 따라 비활성 기간의 대기 건은
큐에 없을 수 있고, 기존 Dispatcher가 이미 발송한 건도 큐에 남을 수 있다. 워커 전환 전 발송 ID와 상태를 대조한다.

1. **Bootstrap** · 처음 구성하는 DB는 Drizzle 적용 후 [역할 설정](../../scripts/configure-postgres-runtime-roles.ts)에서
   관리자만 `pgboss`를 생성하고 제한된 migrator를 소유자로 지정한다. 다른 소유자의 스키마는 인수하지 않는다.
   이미 역할이 있는 환경은 별도 승인 후 관리자가 이 스키마 준비 부분만 수행한다. 전체 역할 설정을 다시 실행하면
   비밀번호와 기존 권한도 바뀐다. 앱에 스키마 생성 권한을 주지 않는다.
2. **검토와 설치** · [설치기](../../tools/repository/src/operators/install-pg-boss.ts)는 제한된 migrator로 실행한다.
   로컬 Compose에서 migrator 전용 `DATABASE_URL`을 지정해 `pnpm db:install-jobs`를 실행한다.
   앱 역할은 기본 `oioi_app`이며 별도 이름은 `CONSOLE_JOB_APP_ROLE`로 지정한다.
   설치 SQL은 아래 명령으로 DB 접속 없이 검토한다. 공식 계획의 자체 트랜잭션과 잠금, 확장·스키마 생성 여부,
   함수·테이블·파티션과 권한 변경을 확인한다. 검토한 원문과 해시가 다르면 실행을 중단한다.
3. **권한과 큐 확인** · 설치기는 공용 작업 테이블을 쓰는 `console-push`를 준비한다. 기본 자동 재시도는 0회다.
   앱은 마지막 권한 트랜잭션 후에만 새 스키마를 사용할 수 있다. 작업 처리와 감독에 필요한 테이블·열 및
   `job_now()`만 허용한다. 큐 생성·삭제, 발송 정책 변경, 버전 변경과 `bam` 쓰기를 허용하지 않는다.
   [실행 설정](../../packages/server/src/jobs/console.ts)에서 자동 설치·재색인·예약·통계 이력 생성을 끈다.
   워커 등록 전 버전과 큐 정책을 검사하고 실패하면 연결을 닫는다.
4. **검증과 배포** · 로컬과 CI의 PostgreSQL 통합 검사는 임시 DB에서 제한 계정으로 두 번 설치한 뒤
   [앱 계정 회귀](../../packages/server/tests/integration/pg-boss-transaction.postgres.test.ts)를 실행한다.
   일반 빌드·개발 서버·이미지 smoke·Next 시작 훅에는 설치나 migrator 비밀을 넣지 않는다.
   운영은 백업과 호환성 확인 후 승인된 관리 환경에서 같은 릴리스의 설치기와 권한 SQL을 검토해 적용한다.
   로컬 명령의 가드를 운영용으로 해제하지 않는다. 실제 워커 전환은 기존 발송기 정지와 대기 건 대조 후 별도 승인한다.

```sh
pnpm --filter @oioi-bwg/server exec node --input-type=module -e 'import {getConstructionPlans} from "pg-boss"; process.stdout.write(getConstructionPlans("pgboss", {createSchema:false}))'
```

**실패와 복귀** · 생성 SQL과 큐 준비, 권한 부여는 서로 다른 커밋이다. 실패 시 소유자·버전·큐 정책을 확인하고
같은 버전의 설치기를 재실행한다. 버전 테이블이 없는 비어 있지 않은 스키마, 다른 버전, 기존 큐 정책 충돌은
자동 수정하지 않는다. [공식 버전 호환 규칙](https://github.com/timgit/pg-boss/blob/12.43.0/docs/install.md#upgrades)상
새 스키마에서 경고만 하는 조합도 있으므로 이 프로젝트는 일치하는 버전만 워커에 사용한다.
업그레이드는 변경 SQL·권한·구버전 복귀를 격리 DB에서 다시 검증한다. 이전 앱으로 복귀할 때도
미처리 작업을 보존하고 발송 주체가 중복되지 않게 한다. 스키마 삭제나 버전 숫자 수정을 복구 절차로 쓰지 않는다.

### 푸시 워커 전환과 기존 작업 인계

2026-12-27 · v1.43 · [#546](https://github.com/goldmayo/oioi-bwg/issues/546). v1.44 · [#548](https://github.com/goldmayo/oioi-bwg/issues/548)에서 복귀 기준과 인계 중단 조건을 보강했다.
아래는 별도 승인 후 수행할 절차다. 외부 발송이 시작될 수 있으므로 운영에서 시험 기동하지 않는다.

1. **복귀 기준 확보** · 백업과 호환성을 확인하고 새 앱 첫 배포 전에 [0026](../../drizzle/0026_console_push_outcome.sql)을 적용한다.
   푸시를 꺼도 기기별 발송 대기는 저장한다. 먼저 `CONSOLE_PUSH_ENABLED=false`인 호환 릴리스로
   [정상 배포를 확정](#19-rollback)해 `current-pair`의 이미지와 환경이 함께 복귀 기준이 되게 한다.
   구 Dispatcher의 모든 프로세스가 종료됐는지 확인한다. 인증 중단이나 인계 잠금은 기존 발송기를 멈추지 않는다.
2. **대조** · 큐 설치와 권한을 검증한다. 현행 호스트의 Web과 Console이 DB 앱 역할을 공유하므로 두 앱에 미치는 권한을 확인한다.
   앱별 DB 풀(프로세스당 최대 10개)과 큐 클라이언트당 최대 2개, 관리·감시용 연결 여유를 점검한다.
   워커가 기동한 뒤에는 등록에도 같은 클라이언트를 쓰지만 먼저 시작한 등록용 풀이 따로 남을 수 있다.
   아래 집계와 [인계 조회](../../packages/server/src/repositories/push-handoff-repository.ts)로 대조하고 이상이 있으면 활성화를 보류한다.
3. **활성화** · 승인한 전환에서만 [FCM 설정](../../ops/oci/README.md#922-console-fcm-알림-활성화)과
   `CONSOLE_PUSH_ENABLED=true`로 시작한다. [Node 시작 훅](../../apps/console/src/instrumentation.ts)이 배포 검사 완료 전에 발송할 수 있다.
   `/readyz`만으로 0026·큐 권한·FCM 접수 가능 여부를 확인할 수 없다. 기동 시 일시정지된 큐를 거절하고,
   트랜잭션 잠금 아래 결과 불명·만료 건을 분리한 뒤
   유효 대기마다 `created`·`retry`·`active`가 합쳐서 한 건인지 확인한다. 없는 건만 예약하고 이미 실행 중인
   건은 회수하지 않는다. 구 대기 작업의 복구 설정과 너무 이른 시각은 ID를 유지해 갱신한다.
   중복·차단 또는 등록 누락이 남으면 인계 변경을 롤백하고 구독을 시작하지 않는다. 활성화 뒤에도 아래 집계를 다시 대조한다.
4. **중단 복구** · 작업별 시간 제한은 60초, 실행 오류 재시도는 30초 간격으로 최대 3회다.
   처리 도중 종료된 작업은 pg-boss의 감시 주기에 따라 회수된다. 이미 제출했을 수 있는 건은 다시 보내지 않는다.
   발송 가능 시각이 지난 유효 대기에 실행 가능한 작업이 없다면 큐·DB 오류와 재시도 소진을 확인한다.
   원인 해소 후 승인된 재기동으로 누락을 대조한다. 정상 종료는 최대 25초의 워커 정리를 요청하지만
   Next 또는 컨테이너의 강제 종료가 먼저 일어날 수 있다.
5. **복귀** · 워커 프로세스가 정지했는지 확인하고 푸시를 끈 호환 릴리스로 복귀한다.
   [자동 복귀](../../ops/oci/paired-release.py)는 직전 환경을 복원하므로 매 배포 전 그 환경의 푸시 설정을 다시 확인한다.
   이미 제출한 요청은 취소되지 않는다. 큐와 확장된 스키마,
   인앱 이력과 기기별 결과를 유지한다. 구 발송기를 켜거나 결과 불명을 대기로 바꾸지 않는다.
   재개 시 2단계부터 다시 대조한다. [합성 자료 회귀](../../packages/server/tests/integration/notification-delivery.postgres.test.ts)를 참조한다.

#### 인계 전후 읽기 전용 점검

승인된 조회 환경에서 같은 시점의 집계를 비교한다. 아래 조건은 겹칠 수 있다. 큐의 입력·출력 JSON, 오류 원문,
스택, 접속 정보와 기기 식별자를 출력하거나 이슈에 복사하지 않는다. 앱이 반환하는 고정 코드와 큐 자체의 오류를 구분한다.

```sql
with pending as (
  select d.id, d.next_attempt_at, d.expires_at, d.lease_token is not null as leased,
         d.last_error_code, count(j.id) as jobs, bool_or(j.blocked) as blocked,
         bool_or(j.state = 'active' and d.next_attempt_at > now()) as premature,
         bool_or(j.state in ('created', 'retry') and j.start_after >= d.expires_at) as late
  from notification_delivery d
  left join pgboss.job_common j on j.name = 'console-push'
    and j.state in ('created', 'retry', 'active')
    and j.data = jsonb_build_object('deliveryId', d.id)
  where d.status = 'PENDING'
  group by d.id, d.next_attempt_at, d.expires_at, d.lease_token, d.last_error_code
)
select count(*) as pending_total,
       count(*) filter (where leased or last_error_code in ('NETWORK', 'AUTHENTICATION')) as uncertain,
       count(*) filter (where expires_at <= now() or next_attempt_at >= expires_at) as expired,
       count(*) filter (where jobs = 0) as missing,
       count(*) filter (where jobs > 1) as multiple,
       count(*) filter (where blocked) as blocked,
       count(*) filter (where premature or late) as timing_conflict
from pending;
```

- 전환 전 `uncertain`·`expired`·`missing`은 기존 임대와 오류, 기한, 비활성 기간의 미등록으로 설명되는지 확인한다.
  인계 직후에는 결과 불명·기한 초과 분리와 유효 대기 등록을 확인한다. 실행 중 값은 바뀔 수 있으므로 단일 집계로 재발송하지 않는다.
- `multiple`·`blocked` 또는 시각 충돌이 있으면 원인을 대조한다. 미래 제출 건이 이미 실행 중이거나 기한 이후로
  예약됐다면 재시도 시각과 만료를 확인한다. 직접 작업을 복제하거나 예약을 앞당기지 않는다.
- 별도로 큐 일시정지 여부, `notification.queue_error`·`notification.dispatch_failed`, 발송 상태별 건수와
  [파형·알림·감사 이력](../../packages/server/tests/integration/waveform-notifications.postgres.test.ts)을 확인한다.
  제출 중인 결과 불명도 포함되므로 접수 수와 인앱 알림 수가 같아야 하는 것은 아니다.

---

## 16. Caddy

Caddy는 reverse proxy / TLS termination 역할을 맡는다.

application business logic을 proxy config에 넣지 않는다.

---

## 17. Health Check

최소 health endpoint과 container health mechanism을 둔다.

검증 후보:

```text
/healthz = process/application liveness
/readyz = PostgreSQL basic availability를 포함한 request readiness
```

모든 external dependency를 deep-check해서 health endpoint 자체를 불안정하게 만들지 않는다.
Response에 secret, connection string, raw DB error를 노출하지 않는다.

Console `/readyz`는 인증·MFA 키에 더해 업로드의 R2 필수 입력 다섯 개를 DB 접근 전에 검사한다.
`R2_ENDPOINT`·`ASSETS_PUBLIC_BASE_URL`은 credential·query·fragment 없는 HTTPS URL이어야 하며,
값이 비어 있는 `?`·`#` 구분자도 거절한다. 두 URL은 파싱한 `URL.href`를 사용해 앞뒤 공백·호스트·
기본 포트·경로를 정규화한다. public base URL의 끝 `/`는 제거한 뒤 object key를 연결하며,
경로에 인코딩된 `%3F`·`%23`은 보존한다.
`R2_BUCKET`·`R2_ACCESS_KEY_ID`·`R2_SECRET_ACCESS_KEY`는 공백뿐인 값을 허용하지 않는다.
업로드도 같은 검사를 쓰며 설정이 잘못되면 외부 쓰기 전에 실패한다. readiness는 R2 client를 만들거나
R2/asset 요청을 보내지 않는다. 권한·버킷 존재·실제 업로드 성공은 별도 운영 검증이다.
실패는 원인이나 입력 값 없이 기존 503/no-store 응답을 유지한다. Web readiness는 R2 입력을 요구하지 않는다.
CI·Promotion smoke에는 실제 credential 대신 `.test` HTTPS URL과 임시 문자열을 전달한다.

`restart: unless-stopped`는 process/container 종료 후 재시작 정책이다. Docker healthcheck가
`unhealthy` 상태만으로 container를 자동 restart한다고 가정하지 않는다. Runtime health failure는
external health monitoring -> alert -> operator investigation으로 처리하고 자동 restart loop를
추가하지 않는다. 외부 HTTPS health monitoring은 Caddy/production endpoint activation 후 별도 검증한다.

---

## 18. Backup / Restore

현재 production Ubuntu VM의 host-managed PostgreSQL backup은 매일 03:00 systemd timer로 Docker
Compose PostgreSQL의 `pg_dump -Fc --no-owner --no-privileges` archive를 만들고 `pg_restore -l` 검증 후
Instance Principal로 `oioibawige-db-backup`에 업로드한다. Bucket은 NoPublicAccess, Standard tier,
versioning disabled, custom KMS key 없음이며 prefix `oioibawige_` object를 30일 후 삭제한다. M9 activation
전까지 이 경로를 유지하며 신규 bucket, schedule, script 또는 parallel alarm을 만들지 않는다.

Terraform은 기존 bucket을 data source/input으로만 조회한다. 실제 설정과 declaration의 config parity를
검토한 후 bucket, backup dynamic group, backup IAM policy, 필요 시 lifecycle policy를 별도 import하고,
Resource Manager Plan에서 destroy/replace가 없고 ideally No changes임을 확인한 뒤에만 ownership을
전환한다. Host script/service/timer는 Terraform resource로 관리하지 않는다.

현재 증거는 archive validation과 Object Storage upload까지며 restore proof는 없다. Backup이 사용하는
bootstrap/admin role의 최소권한 전환과 별도 empty PostgreSQL 17 database restore는 독립 migration
concern으로 남긴다.

---

## 19. Rollback

Application rollback 단위는 Web·Console의 immutable digest pair와 보호된 env/config snapshot이다.
P06-B2 host는 lock 안에서 `current-pair` symlink 하나를 원자적으로 확정한다. 각 snapshot에는
candidate·앱별 env·Compose·유효 설정·실행 image/config hash를 저장한다. `previous-pair`는 직전 정상
snapshot을 가리킨다. 두 앱 health/readiness/smoke 전에는 current를 전진시키지 않는다.
일반 apply/rollback은 안정된 앱별 env 경로에서 `docker compose up -d --wait web console`을 실행한다.
Compose가 변경된 digest/유효 설정만 교체한다. 공통 release ID나 임시 env 경로를 service 설정에 넣지 않는다.
한 앱 실패도 직전 pair의 env/Compose/유효 설정을 함께 복구하고 양쪽을 확인한다. exit 0/20/21을 유지한다.
`pending-pair`가 남으면 중단/복구 실패 상태이므로 이후 배포를 거절하고, 보호 snapshot으로 명시적으로 복구한다.
Compose는 원자적 transaction이 아니며 `down/up`·`--force-recreate`를 기본값으로 쓰지 않는다.

기존 단일 `current` digest는 최초 전환 증거로 보존한다. 명시적 `--upgrade-paired` 설치가 기존
Compose/script/deploy.conf를 `legacy-host`에 보존하며 기존 보호 설정·app.env·DB는 덮어쓰지 않는다.
최초 apply 전 두 이미지/env/config를 검증하고 기존 app을 정지한다. pair 성공 후에만 app을 제거한다.
실패하면 web/console을 중지하고 기존 digest/app.env/Compose/config의 app을 복구한다.
설치·로컬 mock 성공은 실제 host upgrade/배포 또는 metadata 차단 실증을 뜻하지 않는다.

후보:

```text
previous Docker image
previous env/config
DB migration compatibility
```

DB를 application rollback과 함께 자동 rollback하지 않는다. destructive DB migration은
compatibility/restore 전략 없이 배포하지 않는다.

---


## 19.1. Deployment Downtime Policy

v1 single-instance deployment에서는 **짧은 maintenance downtime을 허용한다**.

목표는 무중단 deploy framework를 먼저 만드는 것이 아니라
rollback 가능한 단순 배포를 유지하는 것이다.

트래픽이 커져 downtime이 제품 요구를 침해할 때
blue/green, rolling, multi-instance를 별도 결정으로 검토한다.

---

## 20. Migration Compatibility Layer

일시적 adapter는 허용할 수 있다.

단 다음 조건을 가진다.

```text
삭제 시점 명확
소유 위치 명확
새 architecture에 침투하지 않음
```

temporary code를 영구 abstraction으로 승격시키지 않는다.

---


## 20.1. Test Infrastructure

10의 test architecture를 CI에 착지시킨다.

```text
CI
├─ PostgreSQL 17 test service/container
├─ migration/schema apply
├─ deterministic seed
├─ Vitest integration
├─ Next standalone test server
└─ Playwright
```

Production DB를 test target으로 사용하지 않는다.

---

## 21. CI/CD

2026-11-04 이름 전환은 `migration_main` → `main`, `migration_develop` → `production`이다.
기존 레거시 main은 삭제 전 마지막 SHA를 보존하고 원격 develop은 없음을 확인한다. 기본 브랜치·보호 규칙·Environment의
배포 branch policy와 local upstream을 함께 전환한다. 아래 이름은 새 역할을 가리키며, 과거의
실제 PR/receipt/run에 기록된 옛 이름은 읽기 검증에서만 허용한다. 현재 발행·배포 입력에는 새 이름을 요구한다.

현재 migration 브랜치와 CI/CD 계약:

```text
feature/* (독립 이슈) → PR → main (통합, 배포 없음)
feature/* (하위 이슈) → 같은 epic/*에 로컬 통합 → Epic PR → main (통합, 배포 없음)
main → Promotion PR → production (OCI Development 배포 대상)
```

2026-12-14 [#495](https://github.com/goldmayo/oioi-bwg/issues/495)에서 일반 기능 PR에 Epic 통합 경로를 추가했다.
하위 작업은 [AGENTS §2](../../AGENTS.md#2-브랜치와-변경-절차)에 따라 검토하고 같은 Epic에 합친다.
현재 `epic/*`를 대상으로 PR을 열면 전체 검증으로 분류된다. 기본값은 하위 PR 없이 Epic에서
`main`으로 한 번에 PR을 올리는 것이다. 최종 PR에는 기존 strict·squash·필수 verify와 배포 분리를 적용한다.
2026-11-03 사용자 결정으로 작업 중 Draft PR과 병합 전 Ready PR을 분리한다.
2026-12-12부터 Draft는 push와 같은 검사를 두 번 실행하지 않도록 잠금 파일 고정 설치 후
`pnpm verify --dry-run`으로 변경 범위와 명령을 산출하고 `pnpm exec turbo boundaries`를 실행한다.
결과는 `partial verify`로 보고한다. 로컬 성공 기록을 신뢰하지 않으며 코드·테스트 통과를 보증하지 않는다.
2026-11-04 Ready 영향 검증 결정은 위의 Ready 전체 검증 정책을 대체한다. Ready의 `impact`는
앱별 `_ui`·`shared/ui`의 TSX/연관 테스트, 앱 CSS, public bitmap/font 변경으로 한정한다.
인증/login/MFA/security/api/server 경로, 공용 package·설정·lockfile·DB·native·미분류 파일,
실행 mode·symlink·불완전한 raw diff는 전체 검증으로 보낸다. Git rename은 삭제/추가 양쪽을 본다.
`impact`는 기존 증분 검사와 app_build/build의 같은 run 이미지·브라우저 smoke를 모두 요구한다.
현재 build consumer는 두 앱의 paired 검증이므로 이 단계는 유지하고 전용 PG integration·native·infra·
전체 quality/unit job을 생략한다. 그 밖의 Ready는 기존 전체 job을 모두 통과해야 한다.
매일 UTC 21:00(한국시간 06:00)의 기본 main 예약 실행과 workflow_dispatch는 전체 검증한다.
main/production merge push에서는 전체 검증을 반복하지 않는다. 정기 실행의 기본 브랜치 연결을 확인한 뒤 Draft 성공을 필수 verify로 게시하지 않는다. `converted_to_draft`는 진행 중 전체 실행을 취소하고
부분 검증으로 돌아간다. 필수 `verify`에는 Draft 성공을 게시하지 않는다.
관리자 전체 Playwright E2E(`Admin migration integration`)는 자동 workflow job과 required verify에서 제외한다.
관리자 E2E 수동 실행 원칙은 일반 PR·기존 push·Promotion에 동일하며 `pnpm test:integration:admin` 계열 명령으로 필요 시 직접 실행한다.
관리자 E2E 제외는 container native/readiness·간단한 화면 smoke나 아래 Promotion exact digest 검증을 생략하는 조건이 아니다.
단, `main` 대상 전체 PR diff가 일반 파일 `.md` 변경뿐이면 scope 판정과 필수 `verify`만 실행한다.
이력 누락·일반 빈 diff·symlink/실행 mode·MDX·코드 혼합은 전체 검증이다. Git raw diff의 삭제/추가 양쪽을
검사해 code→md rename과 API 파일 수 제한에 의한 누락을 방지한다. workflow 자체를 path filter로 생략하지 않는다.
Promotion은 main의 코드 검증 근거를 확인하며, 문서 예외를 포함해 현재 source/tree가 검증된 main 병합 결과여야 한다.
배포 후보는 기존 계약에 따라 현재 run에서 검증한다. 문서 예외가 과거 candidate 재사용 권한을 주지 않는다.
`main` merge push와 `production` push에서는 무거운 검증·image build를 반복하지 않는다.
두 push에서는 성공한 동일 저장소 PR의 head/tree·검증 job·입력 key·미만료 artifact를 확인한 뒤
검증용 BuildKit 캐시만 base branch에 발행할 수 있다. 캐시 누락은 직접 빌드로 복구하며
다른 run의 cache를 verify 통과·검증 image·배포 candidate 증거로 사용하지 않는다.
일반 CI는 같은 run의 앱별 pruned builder에서 만든 두 runtime image만 후속 smoke에 전달한다. 사용하지 않는 standalone tar는 별도로 생성·전송하지 않는다.
Docker builder는 다음 변경 build에 복원하지 않는 Next 파일시스템 cache와 Turbo output archive를 쓰지 않으며,
의존성·빌드 레이어의 BuildKit cache와 로컬 개발 cache는 유지한다.
기존 `main`/`production` push 정책은 유지한다. 일반 feature PR을 `production`으로 직접 보내면
`promotion` check가 실패한다.

2026-11-04 배포선 단순화: 일반 feature는 main strict·squash를 유지하고, 검증 범위는 위 Ready 영향 판정 정책을 따른다. Promotion은
production의 필수 `verify`·`promotion`을 유지한 loose 정책과 merge commit을 사용한다. source 조상을
배포 이력에 보존하며 정상 배포에서 별도 이력 연결 PR이나 merge 방식의 반복 변경을 요구하지 않는다.
두 브랜치의 PR 필수·direct/force push 금지·bypass 부재는 유지한다.

전환은 `feature/promotion-without-history` PR 한 번에 한정한다. 기존 main
`4192c8d4aae7af30b7cb0f6dcea0310886e4b9db`의 파일 tree를 보존하며 배포선
`1241b66d2daab0df715e8dd86de4416e4dbb8ac3`를 포함한 merge
`c42cd125087e82f7bf529e3a2476fe468007e73b` 위에 정책 코드·문서를 검증한다.
이 PR은 코드 변경을 포함하므로 최종 head의 전체 CI를 통과한 뒤 검토한 부모·tree를 보존하는
merge commit으로 main에 통합한다. 이 한 번의 전환에서만 main의 merge 방식을 허용하고 즉시
squash-only로 복원한다. 이후 feature는 squash, Promotion은 merge commit이며 별도 bootstrap을 반복하지 않는다.
보호 설정의 실제 적용·복원은 해당 PR의 원격 조회 근거로 확인한다.

2026-11-03 이력 연결 검증은 과거 근거와의 호환으로 보존한다. 아래 절차를 신규 배포의 준비 단계로
사용하지 않는다. 당시 파일 변경 없는 배포선 이력 연결에 한정해 `history` 검증을 허용했다.
scope는 현재 main SHA가 첫 부모인 두 부모 merge이고 head/base tree가 같을 때만 이 모드를 선택한다.
검증 job은 같은 저장소의 열린 Ready PR·현재 main/production 부모·검증용 merge tree를 다시 대조한다.
production 부모는 정상 `main → production` Promotion의 source tree와 같아야 하고,
그 source가 첫 부모의 조상이어야 한다. 배포선의 고유 변경을 버리는 연결은 거절한다.
첫 부모의 main 병합 당시 source/tree·최종 head·전체 job·필수 verify 성공 근거를 확인하며
부모·코드·시각·저장소 불일치나 근거 누락은 실패한다. 무거운 검사를 조용히 재실행하지 않는다.
일반 Ready 코드 PR의 범위는 위 영향 판정 정책을 따른다. history 검증에서도 필수 `verify`와 생략 job을 대조한다.
과거 history 근거를 조회할 때는 성공한 검증과 실제 병합 부모를 확인하고 최대 4단계까지 같은 tree의
원래 main 전체 검증을 따라간다. 검증 결과 재사용은 새 배포 이미지나 candidate의 재사용 허가가 아니다.

Promotion PR의 `reuse main verification`은 현재 main head의 병합 PR과 검증 run을 대조한다.
동일 저장소·main 대상 병합 결과 SHA·PR 최종 head·source/tree·Verify workflow·병합 이전 성공 시각과
전체 또는 재판정한 UI 영향 job 및 필수 verify 성공을 확인한다. main의 일반 Markdown-only 예외는 Git raw diff로 재판정하고,
과거 history 예외는 위의 부모·Promotion source·같은 tree의 원래 검증까지 대조한다.
Ready UI 검증은 원래 PR raw diff를 재판정하고 증분 job 및 app build/browser 성공과 나머지 생략을
정확히 대조한다. 누락·불일치·실패·Draft 부분 검증은 거절하고 전체 검사를 몰래 시작하지 않는다. source 검증 성공 뒤
현재 `main` head에서 하나의 paired release를 검증하며 타입/lint/unit/PG/ARM64 검사를 반복하지 않는다.
Draft Promotion에서는 후보 빌드·게시를 실행하지 않는다.
P06 선택적 재사용 계약은 마지막 **실제 배포 exit 0**의 immutable Actions receipt/candidate artifact만 기준으로 삼는다.
최신 정상 배포의 PR/source/tree/run/attempt·artifact 미만료·성공 check·registry를 검증하고,
그 기준 source부터 현재 source까지 앱 경로와 Turbo affected 결과를 함께 확인한다. 공통/알 수 없는 경로,
lockfile·앱 Dockerfile·공통 build 설정·build-time 공개 설정 변경, 이력/분석 오류는 두 이미지를 빌드한다.
2026-11-03 보완: 현재 source의 `.dockerignore`가 `docs`를 제외하고 negation 규칙이 없으면
일반 파일인 `docs/` 문서·시안 변경은 이미지 입력에서 제외한다. Git raw diff를 rename 탐지 없이
읽어 삭제·추가 양쪽을 판정하며 symlink·실행 mode·불완전한 diff는 예외로 통과시키지 않는다.
앱 변경은 Turbo의 실제 affected 결과와 함께 확인한다. 변경되지 않은 공용 UI 패키지의 transit
노드가 결과에 있다는 이유만으로 두 앱을 재빌드하지 않으며 공용 UI source 변경은 계속 두 앱을 빌드한다.
2026-11-04 CI 입력 보완: `.dockerignore`가 `.github`를 제외하고 negation이 없을 때,
일반 파일인 `verify.yml`·`publish-build-cache.yml`·`deploy-promotion.yml`만 제외 후보로 삼는다.
기준/현재 `verify.yml`을 YAML 파서로 읽어 anchor를 해석한 `promotion_images` 전체 job과
workflow 전역 `env`·`defaults`가 같아야 한다. 빌드 인자·플랫폼·Dockerfile 경로·action·공유 env 변경,
미분류 workflow/local action·실행 mode·symlink·YAML 오류/경고는 두 이미지를 빌드한다.
제외 후 앱 입력이 없으면 Turbo 실행 없이 두 digest를 재사용한다. 앱 입력이 남으면 기존 affected
판정을 유지한다. 이 판정은 이미지 재사용에만 적용하며 Ready 검증 범위를 줄이지 않는다.
증거 누락/만료/불일치는 재사용을 금지한다. 첫 paired deployment는 두 이미지를 빌드한다.
기존 source/run은 현재 조합 검증의 출처다. 각 image의 `buildSourceSha`와 `origin`(built/reused)을
별도로 기록하고 Sentry release·OCI revision은 실제 build source를 유지한다. 재사용한 digest도 현재
run에서 pull/smoke한다. B2는 후보의 baseline release ID와 lock 안의 VM current pair를 대조하고,
불일치하면 서비스 변경 전에 거절한다. 기준이 null이면 기존 paired state가 없어야 한다.
아래 후보 검증과 실제 배포 게이트는 그대로 적용한다. workflow는 검증된 기준에 따라 앱별 build를 선택하며
운영 Dockerfile은 apps/web·apps/console이 각각 소유하고 기본 BUILD_APP도 해당 앱이다. build context는
저장소 root다. 일반 CI는 Web·Console의 pruned builder와 cache manifest를 앱별로 분리하고,
각 builder의 verification-cache 검증 뒤 같은 입력으로 runner image를 만든다. v4 local cache는
OCI 저장소 하나의 `web`·`console` tag로 각각 lookup/export하며 digest가 같은 blob만 공유한다.
두 export는 직렬로 실행하고 새 출력 디렉터리에 누적해 다른 앱 tag를 보존한다. export 중 reset이나
같은 tag 덮어쓰기를 사용하지 않는다. 이전 v1/v2/v3 layout은 복원하지 않는다.
사용할 Buildx/BuildKit은 tag 지원을 검증한 버전으로 고정한다. 앱별 manifest와 참조 blob의 digest/size,
공통/전체 blob bytes를 기록하며, 동일 조건의 비교가 없으면 전체 CI 시간 개선으로 일반화하지 않는다.
단일 cache artifact의 source/tree·verify 확인 후 발행 계약은 유지한다. cache 저장소를 image·후보
검증 증거로 사용하지 않으며 Promotion의 별도 cache와 immutable digest 계약은 유지한다.
같은 run의 두 image artifact만 기존 native/readiness/browser·paired Compose smoke로 전달한다.
이미지 크기·local image ID·build digest·checkout/source/tree는 해당 run의 metadata로 추적하며
이를 OCIR release candidate나 다른 run의 성공 증거로 취급하지 않는다.
Promotion은 BUILD_APP=web/console로 필요한 앱만 빌드한다.
2026-11-03 Promotion 캐시 개선: 앱별 기존 private OCIR repository의 별도 `buildcache-arm64-v1`
tag에 Docker 공식 registry cache(`mode=max`, OCI image manifest)를 읽고 쓴다. PR merge ref에
격리되는 `gha` 캐시를 대체하며 cache tag는 배포 입력이나 성공 증거로 사용하지 않는다.
캐시가 없으면 직접 빌드하고 선택적 cache export 실패는 허용하되 이미지 게시·현재 pair smoke·
candidate 기록 실패는 계속 배포를 차단한다. secret job은 기존 동일 저장소 Ready Promotion 조건을 유지한다.
Promotion job은 lockfile 설치를 유지하면서 PR별 pnpm store 저장을 생략한다. 브라우저 검증은 기존과
같은 Chromium headless shell로 수행하고 사용하지 않는 full Chromium 다운로드만 생략한다.
2026-11-04 계획 단계 설치 보완: `promotion_plan`은 위 전체 workspace 설치를 생략하고 임시
디렉터리에 YAML·Turbo만 준비한다. 버전은 root manifest의 고정 버전을 읽으며 범위 버전은 거절한다.
공식 npm의 prefix 설치에서 lifecycle script를 끄고 제품 manifest·lockfile·node_modules를 수정하지 않는다.
계획 모듈은 명시한 도구 manifest 기준으로 YAML을 로드하고 Turbo CLI로 동일한 affected dry-run을 계산한다.
도구 준비 실패는 계획 단계를 실패시키며, 기존 배포 증거·이미지 판정·후보 공동 검증은 유지한다.
2026-11-03 병렬 후보: `promotion plan`이 검증된 baseline과 앱별 선택을 한 번 고정하고,
필요한 앱만 독립 ARM64 matrix runner에서 최대 두 개까지 동시에 빌드한다. 공개 build 설정은
같은 env 정의를 소비한다. 같은 run/attempt의 앱별 artifact에 source SHA/tree·공개 설정 hash·
repository·digest를 기록하고 collector가 현재 source와 대조한다. 누락·중복·다른 source/config/run/
attempt·repository는 paired smoke 전에 거절한다. 빌드가 하나도 없을 때만 빈 matrix를 생략하고
검증된 두 digest를 재사용한다. plan/build 실패는 candidate 생성을 차단하고 기존 실패 알림을 유지한다.
필수 `promotion candidate`는 이 결과를 모아 두 exact digest의 공동 smoke와 candidate 기록을
수행한다. 병렬 job 성공만으로 후보/배포 검증을 대체하지 않는다.
어느 앱의 Dockerfile 변경이든 기존 보수적 재사용 조건에 따라 두 이미지를 다시 빌드한다.
두 exact digest를 같은 격리 DB에서 **동시에 실행**해 native/readiness/browser smoke를 통과해야 한다.
현재 run/attempt·각 digest/buildSourceSha를 묶은 smoke proof가 없거나 다르면 candidate.json을 쓰지 않는다.
실제 배포 exit 0 뒤에만 candidate와 command/merge/배포 run/attempt의 receipt를 하나의 immutable
`paired-deployment-<run>-<attempt>` artifact로 90일 저장한다. rollback 20/21에서는 만들지 않는다.
정상 배포 증거가 없어 baseline=null인 후보는 새 paired state가 없는 VM에만 적용할 수 있다.
`candidate-<source SHA>-<run id>-<attempt>` tag는 추적용이며 release identity는 immutable manifest digest다.
OCI 배포 없이 두 게시 digest를 각각 pull하여 architecture·source revision·native module·readiness·browser smoke를 수행한다.
둘 다 성공한 뒤 하나의 `candidate.json`에 공통 PR/source SHA/tree/run/attempt와 정확히
`images.web`·`images.console`의 repository/digest/buildSourceSha/origin과 baseline proof·공개 build 설정 hash를 기록한다. 두 repository는 서로 달라야 하며
배포 환경의 고정 repository와 각각 대조한다. 단일 이미지의 이전 형식·한쪽 누락·추가 앱은 거절한다. PR head 변경 시 verify와 candidate 검증을 다시 수행한다.

일반 feature는 squash, 2026-11-04 이후 새 Promotion은 merge commit을 사용한다. PR의 검증용
merge tree가 source tree와 같아야 candidate를 만들고 실제 merge 결과 tree도 같아야 배포한다.
후보 준비·앱별 결과 기록·최종 candidate 기록에서 현재 main과 검증한 production base를 다시 대조한다.
검증용 merge의 부모는 해당 event의 base와 source여야 한다. 발행 체크포인트까지 base가 바뀌면
새 PR event로 검증을 다시 시작한다. 실제 Promotion merge의 부모는 closed event의 base와 source를
같은 순서로 가져야 한다. 발행 후 base가 바뀌어도 실제 merge tree가 검증한 source tree와 같고
기존 host baseline이 일치하는 경우에는 동일한 검증 content로 수용한다. 미검증 파일이 합쳐지면 차단한다.
이 전제가 깨지면 새 image를 우회 build하지 않고 실패한다. 과거 squash Promotion의 정상
candidate/receipt는 기존 출처·tree 검증을 유지하며 baseline 조회 호환으로만 수용한다.
Promotion PR의 merged/closed event만 배포를 시작한다. 현재 head의 최신 검증 run과 그 artifact를 대조하며,
merge 전에 성공하지 않은 run, 다른 PR/head/tree/registry, 만료·누락된 artifact는 배포하지 않는다.
병합 커밋/tree·source SHA·candidate run·digest는 Actions summary로 추적한다.

P06-B1의 후보 전용 단계에서는 OCI 인증/Run Command 전 임시 차단을 유지했다.
B2의 paired 구현·CI 실제 Compose 복구 검증과 승인된 host upgrade·Console 설정·DB 준비가
완료되면 별도 코드 리뷰로 임시 차단을 제거한다. repository 설정 flag로 우회하지 않는다.
이 변경의 integration merge는 배포하지 않는다. 첫 실제 실행은 별도 승인된 정상 Promotion으로만
시작하며 두 앱을 새로 빌드한다. 기존 Web 복구·공동 rollback·IMDS/재시작 지속성의 실제 검증과
공개 gate는 별개이며, 실제 증거가 갖춰질 때까지 B 완료나 공개 전환을 선언하지 않는다.
B2의 CI Run Command adapter는 Web·Console 순서의 immutable digest 두 개와 제한된 base64url candidate 하나를 받고,
누락·추가 인자·가변 tag는 OCI 호출 전에 거절한다. 원격 message/text와 OCI 오류 원문은
CI 로그로 전달하지 않는다. lifecycle·정수 exit code·고정 진단과 아래의 제한된 시간 측정값만 기록하며 0/20/21을 유지한다.
전달 전에 candidate schema와 두 digest를 대조하고 원격에서도 strict하게 검증한다.
B2-2 materializer를 사용한 B2-3 host의 pair state/apply/rollback·최초 전환 구현은 §19를 따른다.
로컬/mock 검증을 실제 host upgrade로 간주하지 않는다. 임시 차단 제거 전 승인된 upgrade의 실제 결과를 확인한다.

v1.37 (#506)에서 [Console 인증 전환](../../ops/oci/README.md#924-console-인증-전환과-전용-키)은
첫 중단 배포에서 기존 JWT 키를 교체해 실패 복귀 시 옛 키가 재주입되지 않도록 한다. 중단 성공 후
모드 생략과 전환 중 서명·MFA 키 변경을 거부한다. Better Auth 유지 중에는 조직과 전용 키도 고정한다.
모드 변경마다 새 Promotion을 사용하고 적용과 복귀 시 인증 경로를 확인한다. 전환 성공 후 수동 중단은
새 중단 배포와 전체 세션 회수로 처리한다. 배포 실패 시 직전 pair 복원과 종료 코드 계약은 유지한다.

2026-11-03 배포 시간 계측: host는 materialize·pull을 앱별로, activate·smoke·rollback·total을
monotonic 밀리초로 기록한다. adapter는 고정 단계 allowlist와 정수 범위·중복을 검사하고 원격 원문을
노출하지 않는다. 명령 생성 시간과 agent 대기/실행/RPC를 합친 시간도 분리해 Actions summary와
별도 `deployment-timing-<run>-<attempt>` artifact에 90일 보관한다. 대기/실행 합계를 순수 VM
실행 시간으로 해석하지 않는다. 계측·업로드 실패는 배포/복구 exit와 성공 receipt를 바꾸지 않으며,
이 artifact는 candidate/receipt·health 증거를 대체하지 않는다. 기존 host helper의 측정값이 없어도
배포는 호환되며 보호된 helper의 실제 갱신은 §19의 별도 승인·lock·백업·권한 검증을 유지한다.

2026-11-04 계측 보완: CI adapter의 경과 시간과 전체 제한도 monotonic 시계를 사용한다.
고정 숫자인 조회/NotFound 횟수·요청 시간·첫 실행/진행 관측과 유효한 서비스 경과 시간만 추가한다.
기존 217초 차이 중 약 199.6초는 서비스 생성→agent ACK 구간으로 확인됐다. 현재 VM의 poll 주기
`4m` 변경·agent 재시작과 수용 절차는 [운영 안내](../../ops/oci/README.md#p06-b2-paired-host-준비-계약)를 따른다.
repo 계측 병합과 운영 agent 설정 적용·실제 단축 실측을 구분한다.

배포 workflow는 image를 다시 build/publish하지 않고 검증된 digest를 기존 OCI Run Command와
`deploy-release.sh`에 전달한다. health/readiness/smoke 및 직전 정상 digest/env rollback, exit 0/20/21은 유지한다.
Slack은 candidate 게시·검증 결과와 실제 배포/rollback 결과를 구별한다.
GitHub에는 Run Command credential만 주고 SSH/runtime Vault/DB 권한은 주지 않는다.

2026-10-29 P08 socket 예외의 적용 관문: 기본 비활성 생성 API 병합만으로 Compose mount나 flag를 켜지 않는다.
검증한 Runner binary/worker digest·전용 socket 그룹·root 소유 설치 산출물을 먼저 준비하고,
구체적인 VM 변경 범위의 별도 승인 후 기존 Run Command/Promotion 경로에 연결한다.
실제 VM에서 Console만 socket에 연결하고 Web/worker는 연결할 수 없는지, 다른 host 경로와 Docker socket이
노출되지 않는지, 기존 Web/Console IMDS 차단과 host 양성 대조가 재시작/복구 후에도 유지되는지 확인한다.
Queue 실제 권한·소비/복구와 Domain §20.2의 허용 입력 수용 전에는 생성 flag와 목록을 공급하지 않는다.

Branch protection/ruleset은 수동 설정이며 코드로 완료 처리하지 않는다.

- `main`: PR 필수, required `verify`, 최신 base 포함 검증(strict), direct/force push 금지, stale approval 재검토.
- `main`의 일반 PR 허용 merge 방식은 squash-only다. 위의 한 번의 정책 전환만 별도 예외다.
- `production`: PR 필수, required `verify`와 `promotion`, direct/force push 금지,
  loose status checks와 stale approval 재검토, merge commit만 허용한다. 정상 source는 동일 저장소
  `main`뿐이다. repository는 merge commit과 squash를 허용하고 각 branch ruleset이 방식을 제한한다.
- 기존 `oci-development-image` Environment는 `production` 및 `refs/pull/*/merge` 실행을 허용해야 한다.
  PR secret job은 동일 저장소의 `main → production` 조건으로만 실행한다.
- artifact 보관은 90일이다. 만료 전에 검증·merge하며 만료/삭제 시 digest 추측이나 merge 후 재build를 하지 않는다.

main은 GitHub의 `Require branches to be up to date before merging`을 활성화하고 develop만 비활성화한다.
production loose는 검사를 생략하는 설정이 아니다. 필수 verify/promotion과 위의 현재 source·고정 base·
부모·tree·동일 digest 검증을 모두 통과해야 한다. 발행 중 base 변경은 새 event 검증이 필요하고,
발행 후의 변경은 실제 merge tree와 검증한 source tree의 일치로 다시 확인한다.
설정 의미는 [GitHub의 strict/loose required status checks](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches#require-status-checks-before-merging)를 따른다.
`allow_update_branch=false`인 현재 저장소에서는 Update branch 버튼에 의존하지 않는다.
일반 feature는 필요하면 최신 main을 merge/rebase하고 검증한다. 배포를 위해 develop을 main으로
반복 병합하지 않는다. 이 정책은 2026-10-06의 양쪽 strict·squash 배포와 2026-11-03 이력 연결 절차를 대체한다.

상세 운영 명령과 현재 수동 설정 확인은 `ops/oci/README.md` 및 구현 결과를 따른다.

### Quality gate ordering

일반 `verify` 게이트는 결정적이고 외부 서비스에 의존하지 않으며 로컬에서 같은 명령으로 재현
가능해야 한다. 기본 순서는 install → typecheck → lint/structure → unit/integration test →
format check → build로 고정하고, 한 단계가 실패하면 이후 단계를 성공으로 간주하지 않는다.
라이브 API drift, staging smoke test, 성능 측정처럼 네트워크나 환경 상태에 의존하는 검사는
일반 verify와 분리해 별도 job 또는 일정 실행으로 둔다. Promotion candidate 게시·pull·smoke는
OCIR에 의존하는 별도 필수 release gate(`promotion`)이며 일반 feature PR에는 적용하지 않는다.

---

<a name="solo-operations"></a>

### 21.1. 기존 관리자 최초 지정과 전환 실패 복구 (v1.39, 2026-12-17, #505)

[본인 지정 정책](04-auth-authz-architecture.md#solo-bootstrap)에 따라 v1.38의 전용 배포 명령과 키 전달
설계를 [기존 계정 이전 절차](../../ops/oci/README.md#101-p12-인증-관리-명령)로 대체한다.
배포는 §21의 Promotion을 유지한다. 별도의 등록 명령을 배포 도구에 추가하지 않는다.

1. 외부 접근과 작업자를 차단한 후 첫 `disabled` 배포와 JWT 키 교체를 확인한다. MFA 키는 보존하고
   이전 대상 키와 Better Auth 배포 키가 일치해야 한다. 다른 배포나 계정 변경과 동시에 실행하지 않는다.
2. [본인 한 명의 배정표](06-server-data-access-architecture.md#solo-registration)로 `admin-transfer`를
   점검하고 같은 계획과 확인값으로 적용한다. 다른 관리자는 별도의 위임 역할과 이전 계획을 사용한다.
3. **이전 실패 또는 응답 유실** 시 같은 요청 ID와 계획으로 다시 점검한다. DB 오류는 이전 트랜잭션을
   롤백한다. 이미 완료된 건은 `skipped`를 확인하고 재생성하지 않는다. 불일치하면 전환을 중단한다.
4. **커밋 후 전환 실패** 시 외부 차단을 유지한다. 자동 복귀한 배포가 `disabled`인지 확인한다.
   전환 배포 성공 후 이상이 발견됐다면 새 중단 배포를 한다. 중단 확인 후 `auth-cutover`의 `abort`를
   점검·적용해 [전체 세션과 연결](06-server-data-access-architecture.md#224-console-전환과-중단)을 회수한다.
   등록·감사 기록은 삭제하지 않는다. Auth.js를 다시 열거나 폐기한 키와 세션을 복원하지 않는다.
5. 원인을 해결하고 같은 계획으로 이전 완료를 재확인한다. 전환 점검·회수와 Better Auth 배포를 다시
   거친 뒤 기존 계정의 비밀번호와 새 OTP로 로그인한다. 슈퍼 권한과 구 세션 거절을 확인하고 접근을 재개한다.

## 22. Observability

production deploy 전에 최소:

```text
structured logs
Sentry
health check
startup failure visibility
```

를 확보한다.

Application exception은 Sentry, structured stdout은 OCI Logging, infrastructure metric/alarm은 OCI
Monitoring이 infrastructure metric/alarm을 소유하며 deployment history/status와 Slack 배포 알림은 GitHub Actions가 소유한다.
Host deploy script는 Slack webhook을 직접 호출하지 않는다. 기존 OCI Notifications infrastructure 알림은 유지한다.

Application Docker log rotation과 filesystem 80% WARNING/90% CRITICAL metric/alarm을 함께 유지한다.
Terraform Logging configuration만으로 수집 완료를 판정하지 않고 application test log를 OCI Logging
Search에서 실제 확인한다.

12 GB VM의 PostgreSQL/application baseline을 activation 후 측정하기 전에는 application container의
memory limit을 임의로 고정하지 않는다.

---

## 23. Security

production checklist 후보:

```text
HTTPS
secure env
secret exposure check
DB external exposure check
auth cookie
container user
dependency audit
Instance Principal least privilege
Terraform state secret absence
```

Runtime secret은 11을 따라 OCI Secret Management에서 protected env file로 materialize한다.
Terraform은 Vault/key infrastructure만 관리하고 actual secret value나 Slack webhook endpoint를
configuration/state에 넣지 않는다.

P06-B0의 Metadata 차단은 별도 승인된 host 작업이다. 전용 nftables forward table을 원자적으로
적용하고 Docker unit의 필수 의존·시작 전 검사를 둔다. 일반 host installer/배포로 암묵 적용하지
않고, Docker 소유 규칙·전체 ruleset·backend는 변경하지 않는다. guard 중지는 deny를 지우지 않는다.
host firewall reload/flow offload/자동 시작/live-restore 경로와 SSH 복구 방법을 먼저 검토한다.
guard의 성공 출력만으로 실제 VM 검증을 대체하지 않는다. 운영 적용과 재시작은 별도 승인이 필요하며
새 Console Secret grant 이후에는 차단을 제거하는 복구를 하지 않는다.
[Metadata 운영 절차](../../ops/oci/README.md#7-p06-metadata-차단)를 따른다.

---

## 24. DoD

migration 완료 기준 후보:

```text
zero Vinext
zero Vite runtime dependency
zero Cloudflare runtime dependency

Next.js 16 standalone production boot
PostgreSQL 정상 연결
Auth 정상 동작
critical pages 정상 동작
critical mutations 정상 동작
Sentry/logging 정상
Docker restart 정책과 application log rotation 정상
Caddy HTTPS 정상
existing PostgreSQL backup archive/upload 증거와 별도 restore proof
rollback 방법 존재
OCIR digest release
GitHub Actions Promotion / Run Command deployment
DB application user least privilege
Instance Principal secret/image access
OCI Monitoring/Logging/Notifications
기존 Object Storage backup resource 비재생성과 추후 safe import 가능성
`main` / `production` branch protection과 verify/promotion required checks

배포 DoD에는 애플리케이션 health 확인, 핵심 익명·인증 사용자 smoke test, 이전 이미지로의
rollback 절차 확인을 포함한다. DB 변경이 있는 경우 backup 존재만 확인하지 않고 restore 또는
호환성 검증을 수행한다. 배포 후 stale asset/chunk가 발생했을 때 사용자를 무한 새로고침으로
몰아넣지 않도록 cache 정책과 복구 경로를 함께 점검한다.
```

---

## 25. 금지 패턴

```text
big-bang rewrite
DB data migration 재수행
temporary compatibility layer 영구화
deploy 전에 restore 미검증
Cloudflare runtime 잔재 방치
Next dev server를 production으로 사용
architecture docs와 다른 임시 shortcut을 설명 없이 영구화
GitHub Actions의 Compute SSH 또는 검증한 candidate digest를 거치지 않은 배포
mutable image tag를 release identity로 사용
runtime secret/Slack webhook을 Terraform state에 저장
Next.js에 DB admin/migrator credential 주입
rollback 검증 없이 production cutover
```

---

## 26. 최종 원칙

1. Runtime normalization을 먼저 한다.
2. Architecture migration은 단계적으로 진행한다.
3. DB data migration은 이미 완료된 것으로 본다.
4. Vinext/Vite/Cloudflare runtime dependency를 제거한다.
5. Next standalone production runtime을 기준으로 한다.
6. Service/Repository/API/Auth boundary를 순서대로 연결한다.
7. Test/observability 없이 production migration을 완료로 보지 않는다.
8. GitHub CI + OCIR + OCI Run Command + Docker/Caddy/OCI Compute를 deployment baseline으로 한다.
9. Backup뿐 아니라 restore를 검증한다.
10. Rollback 가능한 deployment를 만든다.
11. Temporary adapter는 삭제 계획을 가진다.
12. Runbook을 architecture를 우회하는 excuse로 사용하지 않는다.
13. Resource Manager가 새 OCI resource의 Terraform plan/apply/state를 소유한다.
14. Runtime secret과 OCI access는 static credential 대신 Secret Management와 Instance Principal을
    기본으로 한다.
15. 기존 host-managed PostgreSQL backup은 declaration parity와 별도 승인 전까지 재구축하거나
    Terraform ownership으로 가져오지 않는다.
16. Migrator는 database `CONNECT`와 승인된 schema 내부 DDL만 사용하고 database `CREATE`를 갖지 않는다.
