---
title: "Server / Data Access Architecture"
document_id: "06"
version: "1.14"
status: "active"
authority: "architecture"
updated_at: "2026-12-27"
depends_on:
  - "01"
  - "03"
  - "04"
  - "05"
supersedes:
  - "06-v0"
tags:
  - "server"
  - "repository"
  - "drizzle"
  - "postgresql"
  - "transaction"
---

# oioi-bwg Server / Data Access Architecture v1.14

## 1. 목적

이 문서는 oioi-bwg의 서버 애플리케이션에서 다음 책임의 경계를 정의한다.

- Route Handler
- RSC
- 제한적으로 사용하는 Server Action
- Service / Use Case
- Repository
- Drizzle
- PostgreSQL
- Transaction

현재 staging 코드에는 다음 구조가 존재한다.

```text
shared/api/db/drizzle/
├─ index.ts
├─ schema.ts
├─ queries.ts
└─ commands.ts
```

또한 `features/manage-content/actions.ts`에서 Server Action이 직접:

```text
Zod parse
DB 접근
domain/application validation
cache invalidation
error conversion
Result 반환
```

까지 담당하고 있다.

새 구조의 목적은 이 기능들을 모두 다시 만드는 것이 아니라,
현재 존재하는 persistence API의 책임을 명확히 재배치하는 것이다.

---

# 2. 최종 서버 구조

기본 흐름:

```text
Route Handler / RSC / 제한적 Server Action
                    ↓
               Service / Use Case
                    ↓
                Repository
                    ↓
                  Drizzle
                    ↓
               PostgreSQL
```

각 계층의 책임은 다음과 같다.

```text
Delivery
= 입력/출력 adapter

Service
= application workflow
= auth/authz
= business rule
= transaction boundary

Repository
= persistence query
= Drizzle expression
= persistence mapping

Drizzle
= SQL execution / transaction API

PostgreSQL
= data persistence
```

---

## 2.1. Monorepo의 공통 core와 앱 adapter

P03부터 `packages/server/src`가 DB singleton/schema, repository, service, CASL rule,
RequestContext type/requireUser, AppError, email/storage 구현을 소유한다. 각 앱은
`@oioi-bwg/server/*`의 명시적 export를 소비하며 공통 core는 앱·React·Next·UI·HTTP adapter를
import하지 않는다. 아래 `server/*` 예시는 이 공통 core의 논리 계층을 가리킨다.

앱별 `src/server/auth/request-context.ts`가 Auth.js 세션·활성 Account 조회와 `React.cache()`를
통한 요청별 획득을 소유한다. 결과는 공통 RequestContext이며 service의 인가를 대체하지 않는다.
HTTP 응답 변환과 Next/Sentry observability는 앱의 `src/server/http`, `src/server/observability`에
남는다. DB service/repository/외부 IO entry는 `server-only`를 유지하고 client/FSD 레이어의
package 참조는 lint에서 거부한다. schema는 Drizzle Kit의 Node 실행을 위해 framework guard를
import하지 않으며 client에 공개하는 계약이 아니다.

root `drizzle.config.ts`는 `packages/server/src/db/schema.ts`를 읽고 migration 출력과 이력은
root `drizzle/`을 유지한다. 추출은 SQL, constraint, pool 수치, transaction/authorization를
변경하지 않는다. source package는 공통 Node 설정의 lib/types를 상속하고 모듈 해석만 `ESNext`/`Bundler`로
설정한다. 별도 library build 없이 Next source transpilation으로 소비하므로 emitted Node ESM의
확장자 규칙을 강제하지 않는다. Node 운영 스크립트의 공통 `NodeNext` 기본값은 유지한다.

---

## 2.2. Console 인증 저장소 (v1.3, 2026-12-13)

P12 전환에서 기존 계정의 FK와 [AUTH-009](../domain/DOMAIN_SPECIFICATION.md#auth-009-console-mfa-등록과-회수)를 보존한다.
Better Auth의 [Drizzle 어댑터](https://better-auth.com/docs/adapters/drizzle)에는
`consoleAuthSchema`만 전달해 도메인 `account`와 로그인 수단 `account`를 구분한다.

- `console_auth_user.id`는 도메인 계정과 같은 UUIDv7 PK/FK다. 계정 생성 시 그 ID를 명시한다.
  `console_auth_account`의 credential은 같은 사용자 UUID를 가리키며 공급자와 외부 식별자 쌍은 유일하다.
- `session`의 MFA 버전이 비어 있으면 관리 권한을 부여하지 않는다. 전환 전에는 기존 `admin_mfa`가
  버전과 사용 step의 원본이다. `two_factor`의 암호문과 잠금 정보만으로 접근을 허용하지 않는다.
  `verification` 식별자는 챌린지 용도에 따라 달라지는 문자열이다.
- `organization`별로 `member`의 사용자와 `organization_role`의 역할명은 각각 유일하다.
  고정 역할도 있으므로 멤버와 `invitation`의 역할 유효성은 서비스에서 검증한다.
  초대 유효성은 상태와 만료 시각을 함께 보고 발급·수락 시 재검사한다.
- 기존 테이블 변경이나 계정 복제 없이 빈 테이블부터 추가한다. 실제 로그인·회수 전환과 데이터 이전은
  [P12 계획](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P12-PLAN.md)의 별도 단계다.

#### 로그인과 MFA의 커밋 경계 (2026-12-13)

초기 동적 역할 검증 이후 고정 역할도 지원한다. 공개 로그인은 [인증 모드](04-auth-authz-architecture.md#412-console-인증-전환-v116-2026-12-15-502)에 따른다.
두 요청 사이에 트랜잭션을 열어 두지 않는다. 각 요청에서 서비스가 만든 Drizzle 트랜잭션을
Better Auth 어댑터에 전달하고, 커밋이 끝난 뒤에만 해당 단계의 쿠키 한 개를 반환한다.

- 비밀번호 검증에서 임시 세션 생성·삭제, MFA 챌린지 및 서버 증명 저장을 함께 처리한다.
  증명은 10분간 유효하며 챌린지와 계정·자격 증명·조직 멤버십·역할·MFA 상태를 HMAC으로 결합한다.
- 인증 완료 시 이전·회수와 같은 순서로 잠그고 상태를 다시 대조한다. 챌린지 만료와 일회성을 확인하고
  실제 일치한 TOTP step 소모, 세션 생성, 조직 및 MFA 버전 기록을 모두 커밋하거나 모두 되돌린다.
  잘못된 코드에 대한 실패 횟수와 계정 잠금은 커밋한 뒤 인증 거절을 반환한다.
- 기존 세션과 신뢰 기기 쿠키는 인증 입력으로 받지 않는다. 요청별 세션 검증과 업무 인가는 별도다.

### 2.2.1. 계정별 이전·회수 (2026-12-13)

운영자가 승인한 배정표를 서버에서 한 계정씩 처리한다. 호출자가 운영자 인증·승인과 키 공급을 책임진다.
공개 요청에 이 서비스를 연결하지 않는다. 일반 이전은 계정 ID·MFA 버전과 기존 조직의 동적 역할 ID·이름을 명시한다.
고정 슈퍼관리자는 [최초 본인 지정](#solo-registration)에서만 허용한다.

- 암호 처리는 잠금 전에 끝내고 Account → credential → MFA를 잠가 원본 전체를 다시 대조한다.
  역할을 공유 잠금으로 확인하고 사용자·로그인 수단·TOTP·멤버십·이전 완료 기록을 한 트랜잭션에서 저장한다.
  같은 배정을 다시 요청하면 원본과 대상의 대응을 확인한다. 충돌·부분 이전은 덮어쓰지 않는다.
- `console_auth_transfer`는 계정당 한 건이다. 운영자·요청·조직·역할 식별자와 역할명, MFA 버전,
  이메일 확인·비밀번호 변경·이전 시각만 남긴다. 원본 삭제에 연동하지 않는다. 배포 전 0016·0017을
  적용하고 런타임 역할 설정에서 해당 기록에 대한 앱의 SELECT·INSERT만 허용되는지 확인한다.
- MFA 초기화와 계정 정지·복귀·역할 변경은 버전 증가와 함께 Better Auth 세션을 모두 삭제한다.
  초기화하면 복제한 TOTP와 credential도 삭제한다. 재등록 이후에는 새 인증 수단을 별도 대조해야 한다.
  세션 ID와 사용자 ID는 서버가 검증한 값만 받는다. MFA 증명 확인은 멤버십·업무 인가를 대신하지 않는다.

2026-12-13 사전 점검·실행 분리. 사전 점검은 대상별 읽기 전용 조회로 운영자와 대상의 활성 상태·MFA 버전,
역할과 이메일 충돌, 이미 저장된 TOTP의 복호화·일치를 확인한다. 점검 결과는 권한 증명이 아니다.
실행 직전 호출자가 운영자 본인을 인증하고 서비스는 계정별 트랜잭션에서 운영자와 대상 Account를
UUID 순으로 잠근 후 자격과 원본을 재대조한다. 한 계정의 실패로 앞서 커밋한 계정을 되돌리지 않는다.

v1.5 (2026-12-15, [#501](https://github.com/goldmayo/oioi-bwg/issues/501))에서 점검과 실행의 판정 기준을 맞췄다.
역할 ID·이름이 일치해도 [요청 인가](04-auth-authz-architecture.md#301-p12-console-역할-위임-v113-2026-12-13)에서
거절할 권한 묶음이면 이전을 중단한다. 이미 완료한 계정은 두 경로 모두 잠금을 해제한 후 조회한 스냅샷의
TOTP를 원본과 대조해야 건너뛸 수 있다. 원본이나 대상이 달라졌을 때 완료 기록을 갱신해 맞추지 않는다.
[중단·재시도·복구 절차](../guide/LOCAL-DEVELOPMENT.md#계정-이전-중단과-복구-리허설)를 따른다.

---

### 2.2.2. 최초 슈퍼관리자와 위임 관리 (2026-12-14)

P12 서버 검증 단계다. `0018_console_admin_access` 적용 후 런타임 권한 설정을 다시 실행한다.
앱은 `console_admin_registration`과 `console_admin_event`에 SELECT·INSERT만 가진다.
등록 경계는 감사 이력과 독립적으로 유지한다. 감사에는 주체·조직·대상 ID와 작업·역할·위임 행동만 기록한다.

- 서버가 조직을 지정한다. 링크로 최초 등록할 때는 기존 관리자 비밀번호·TOTP를 확인하고 신규 주소로만
  발급한다. 조직당 최초 등록은 한 번이다. 이메일·계정 이름이나 기본 owner로 승격하지 않는다.
  시스템 역할 `SUPER_ADMIN`의 저장값은 `super_admin`이다. 최초 등록의 초대 ID는 비어 있으며
  조직과 계정이 현재 멤버십에 일치해야 한다. 추가 슈퍼 지정·비상 복구가 준비되기 전에는
  이 계정의 회수·강등·정지·MFA 초기화를 막는다. 최초 등록·초대 수락 계정은 기존 Auth.js 로그인에서 제외한다.
- 최초 등록 링크는 24시간, 일반 초대는 Better Auth 초대 행의 만료 시각까지 유효하다.
  링크 열람은 소모하지 않는다. 신규 비밀번호와 TOTP를 확인하고 초대자 자격·MFA 버전·조직·역할·
  초대 상태와 유효 기간을 재검사한다. 증명 소모·계정·인증 수단·멤버십·이력을 함께 커밋한다.
- 일반 초대의 메일 경로는 초대·증명·`mail.requested`를 함께 커밋한 뒤 한 번 제출한다.
  접수 또는 거절로 판정한 경우만 `mail.submission`을 별도로 기록한다. API의 `delivery: failed`에는
  응답 유실도 포함된다. 결과 기록이 실패해도 이미 발급한 링크는 유효할 수 있다. 자동 재제출하지 않는다.
  [수동 재발급](../guide/CONSOLE-AUTH.md#새-동료)이 커밋되면 새 메일의 접수 여부와 관계없이 이전 링크는
  무효가 된다. 롤백되면 기존 증명을 유지한다. (2026-12-27 · v1.13 · [#547](https://github.com/goldmayo/oioi-bwg/issues/547))
- 조직 행을 먼저 잠그고 현재 슈퍼의 세션·MFA와 최초 등록을 재확인한다. 동적 역할·초대 변경은
  Better Auth에 같은 트랜잭션을 전달한다. 멤버나 유효 초대가 있는 역할은 삭제할 수 없다.
  멤버십 회수 시 세션도 삭제한다. 같은 조직에 등록·이전한 일반 계정만 다시 배정한다.
- 2026-12-14 로컬 검증 경로를 추가했다. 실메일 발송·복구와 기존 관리 경로의 운영 전환은 보류한다.
  [로컬 세션 설정](04-auth-authz-architecture.md#411-p12-캐러셀-api의-로컬-세션-검증-2026-12-13)을 먼저 적용한다.

**로컬 최초 등록 절차**

1. 운영자 소유의 일반 파일 3개를 권한 `0600`으로 준비한다. 설정 JSON은 `scope`가 `local-compose`,
   `operatorUid`가 실행자의 숫자 UID, `databaseUrl`이 로컬 Compose의 `oioi_app` 접속 URL,
   `serverStartedAt`이 해당 DB의 `select extract(epoch from pg_postmaster_start_time())::text` 결과인 객체다.
   사유 파일은 1~200자다. 키 JSON에는 Console과 동일한 `CONSOLE_ORIGIN`,
   `CONSOLE_LOCAL_BETTER_AUTH_ORGANIZATION_ID`, `CONSOLE_LOCAL_BETTER_AUTH_SECRET`,
   `CONSOLE_MFA_ENCRYPTION_KEY`만 둔다. 대상 조직은 서버에서 정한 UUID를 사용한다.
2. 저장소 루트에서 실행한다. 실제 터미널에 수신할 신규 주소를 두 번 입력하고 기존 관리자의 이메일·비밀번호·TOTP로 승인한다.

   ```bash
   mkdir -m 700 .local/first-super
   pnpm console:first-super --local-compose --apply --config .local/operator.json \
     --reason-file .local/reason.txt --keys .local/keys.json --link-file .local/first-super/link.txt
   ```

3. 새 파일에만 기록한 링크를 해당 로컬 브라우저에서 열고 등록한다. 재발급 시 다른 파일명을 사용한다.
   일반 초대·재발급은 Console 서버의 `CONSOLE_LOCAL_INVITATION_DIR`에 별도 파일로 기록한다.
   실행자 소유의 비공개 디렉터리 절대 경로(권한 `0700`)가 필요하다. 메일은 전송하지 않는다.
   링크 파일은 권한 `0600`으로 생성한다. 사용 후 폐기하고 로그·화면 캡처·공유 폴더에 남기지 않는다.

### 2.2.3. 인증기 분실 복구

2026-12-15 [#499](https://github.com/goldmayo/oioi-bwg/issues/499)에서 로컬 Compose 전용 절차를 추가했다.
`0019_console_admin_recovery`는 기존 감사 테이블에 운영자 UID와 복구 요청 ID를 추가한다.
발급에는 OS 실행자 UID, 완료에는 본인 계정 ID를 기록한다. 같은 요청 ID는 단계별 한 번만 허용한다.
기존 감사 행의 주체 제약과 읽기·추가 전용 권한은 유지한다.

1. 지정 운영자가 사전에 등록한 연락 경로로 요청자에게 직접 연락하고 별도 신원 자료와 대상 계정을
   대조한다. 확인한 운영자·시각·대상·확인 방법·사유를 접근이 제한된 기록에 남기고 그 기록의
   UUIDv7을 사용한다. 확인할 수 없으면 중단한다. CLI는 확인 선언을 요구하며 증빙의 진위를 자동 판정하지 않는다.
2. §2.2.2의 로컬 설정·키와 실행자 전용 사유 파일을 준비한다. 대상 계정 UUID와 현재 MFA 버전을
   대조한 뒤 터미널에서 동일한 계정 UUID를 다시 입력한다.

   ```bash
   mkdir -m 700 .local/recover
   pnpm console:recover --local-compose --apply --identity-verified \
     --config .local/operator.json --keys .local/keys.json --reason-file .local/reason.txt \
     --account-id "$ACCOUNT_ID" --expected-version "$MFA_VERSION" --request-id "$REQUEST_ID" \
     --link-file .local/recover/link.txt
   ```

3. 새 파일에만 기록한 링크를 확인한 본인에게 안전하게 전달하고 파일을 폐기한다. 공유 폴더·로그·이슈에
   넣지 않는다. 본인이 비밀번호를 입력하고 새 인증기를 등록한다. 운영자는 비밀번호·QR·OTP를 받지 않는다.
   재발급에는 새 증빙 ID와 새 파일명이 필요하다.
4. 운영 사용은 #502에서 별도 승인한다. 지정된 호스트의 개인별 실행 계정과 제한된 DB·비밀 접근,
   운영자 식별·감사 보존과 마지막 슈퍼 복구 리허설을 확인하기 전에는 로컬 제한을 풀지 않는다.

### 2.2.4. Console 전환과 중단

v1.6 (2026-12-15, #502)에서 계정별 이전과 별개로 Console 전체의 세션을 회수한다.
조직 ID는 최초 슈퍼관리자의 준비 상태를 확인하는 데 사용한다. 회수 대상은 모든 조직이다.
전환은 최초 등록·계정·로그인 수단·인증기·멤버십을 대조한다. 접근 상실 시에도 중단 회수는 허용한다.

1. [로컬 실행 도구](../guide/LOCAL-DEVELOPMENT.md#console-전체-세션-회수)는
   보호된 DB 대상과 모드, 조직, 대상 상태를 확인값에 묶는다. 실행 시 잠금을 즉시 얻지 못하거나
   점검 이후 상태가 달라지면 중단한다. 실행 전 유입 요청과 작업자를 멈춘다.
2. 서비스의 단일 트랜잭션에서 세션·로그인 증명·Operator 연결을 삭제하고 활성 푸시 연결을 해제한다.
   오류 시 전체를 롤백한다. 초대·복구 승인, 계정·인증기 및 사용한 OTP 이력은 보존한다.
3. DB 회수만으로 기존 Auth.js JWT는 폐기되지 않는다. 승인된 호스트에서 기존 서명 키를 교체한다.
   인증기 암호화에 쓰는 Better Auth 키는 이전 때 사용한 값을 유지한다.

### 2.2.5. 호스트 운영자 진입점

v1.7 (2026-12-16, #504)에서 §2.2.1~4의 로컬 전용 제한을 유지하면서 P06-D의
[개인 운영자 경로](../../ops/oci/README.md#101-p12-인증-관리-명령)를 추가한다.
개인 실행자·대상·승인 요청을 고정하고 인증 중단 상태에서만 허용한다. 최초 등록·복구·이전·회수는
각 서비스의 기존 트랜잭션과 검증을 사용한다. 이전의 점검·확인값 검증·계정별 처리는 두 CLI가 공유한다.
복구 승인의 UID는 호스트에서 검증한 실행자에게 귀속된다. 기밀 입력과 승인 링크를 요청 인자와
감사 기록에서 분리한다. 격리된 수락 화면과 호스트 설치·실계정 처리는 별도 검증·승인 대상이다.

v1.8 (#505)에서 일반 접근 차단 중 수락을 위해 개인 터미널을 사용한다. 최초 등록 상태는
조직·최초 등록 기록·멤버십을 한 쿼리에서 대조한다. 최초 등록과 슈퍼 멤버십이 한 건씩 같은 계정을
가리킬 때만 등록 완료로 본다. 발급과 수락은 조직 잠금 안에서 등록과 멤버가 모두 없는지 다시
검사한다. 인증기 분실이나 멤버십 불일치로 최초 등록을 다시 열지 않는다. 수락용 승인 ID와
개인 UID를 요청에 고정하고 본인 입력은 일회성 로컬 소켓으로만 전달한다. 운영 적용은 별도 승인한다.

<a name="solo-registration"></a>

### 2.2.6. 계정 이전과 최초 본인 지정 (v1.10, 2026-12-17, #505)

[인증 정책 §4.1.3](04-auth-authz-architecture.md#solo-bootstrap)에 따라 v1.9의 발급·수락 설계를 대체한다.
기존 `admin-transfer`의 점검·확인값·본인 인증을 사용한다. 배정표의 `assignments`는 한 행이며
`role: "super_admin"`, `roleId: null`을 함께 지정한다. `operatorId`와 `accountId`, `operatorVersion`과
`mfaVersion`은 각각 같아야 한다. 일반 위임 역할에는 §2.2.1을 적용한다.

- 사전 점검은 읽기 전용이다. 적용할 때는 조직을 생성하거나 잠그고 최초 등록·멤버십과 계정 충돌을
  다시 확인한다. 기존 계정과 비밀번호 해시를 유지하고 같은 TOTP 비밀값을 대상 키로 재암호화한다.
- `insertConsoleIdentity`로 인증 수단과 고정 멤버십을 저장한다. 같은 트랜잭션에 초대 ID가 없는
  `console_admin_registration`과 `bootstrap` 감사 이벤트를 기록한다. 이벤트는 `id = requestId`,
  `actorId = targetId = accountId`로 남긴다. 동적 역할용 `console_auth_transfer`에는 쓰지 않는다.
- 감사 기록을 포함한 쓰기 실패 시 트랜잭션 전체를 되돌린다. 이미 완료했다면 같은 요청의 조직·계정·
  최초 등록·멤버십·인증 수단을 대조한 뒤에만 `skipped`로 처리한다. 불일치는 덮어쓰지 않는다.
  커밋 이후 장애는 [전환 실패 복구](12-deployment-migration-runbook.md#solo-operations)를 따른다.

# 3. Repository는 둔다

oioi-bwg에서는 Repository 계층을 사용한다.

이유:

현재 `queries.ts / commands.ts`가 이미 사실상 persistence abstraction 역할을 하고 있다.

따라서 Repository를 새로 발명하는 것이 아니라:

```text
기존 queries / commands
        ↓
책임 재정의
        ↓
도메인 단위 Repository
```

로 정리하는 것이다.

---

# 4. Repository framework는 만들지 않는다

Repository 계층은 사용하지만 다음은 만들지 않는다.

```text
IRepository<T>
BaseRepository<T>
SongRepository interface
SongRepositoryImpl
RepositoryFactory
RepositoryContainer
UnitOfWork class
DI Token
Decorator
Metadata
```

Repository는 plain function module이면 충분하다.

예:

```ts
export async function findSongById(
  executor: DbExecutor,
  id: number,
) {
  // drizzle query
}

export async function updateSong(
  executor: DbExecutor,
  id: number,
  input: SongUpdateRow,
) {
  // drizzle query
}
```

---

# 5. Repository는 도메인 단위로 구성한다

현재 staging은:

```text
queries.ts
commands.ts
```

형태로 read/write를 기준으로 나눈다.

새 구조에서는 도메인 단위를 기본으로 한다.

```text
server/repositories/
├─ song.repository.ts
├─ album.repository.ts
├─ revision.repository.ts
└─ translation.repository.ts
```

이유:

```text
query / command
```

이라는 기술 분류보다:

```text
song
album
translation
```

이라는 도메인 경계가 더 오래 유지된다.

Repository 내부에서는 read/write를 같이 둘 수 있다.

---

# 6. Repository는 DB executor를 인자로 받는다

현재 staging에서는 query/command 함수 내부에서 `getDb()`를 직접 호출한다.

새 구조에서는 Repository 내부에서 DB connection을 획득하지 않는다.

사용:

```ts
await songRepository.findById(db, id);
```

Transaction:

```ts
await songRepository.update(tx, id, data);
```

기본 시그니처:

```ts
export async function updateSong(
  executor: DbExecutor,
  id: number,
  data: SongUpdateRow,
) {
  return executor
    .update(song)
    .set(data)
    .where(eq(song.id, id));
}
```

---

# 7. 왜 executor를 명시적으로 전달하는가

주된 이유는 Transaction propagation이다.

현재 방식:

```ts
export async function updateSong(...) {
  const db = getDb();
  ...
}
```

이 구조에서:

```ts
await db.transaction(async (tx) => {
  await updateSong(...);
});
```

라고 호출하더라도 `updateSong()` 내부에서 다시 `getDb()`를 사용하면
실제 transaction executor인 `tx`가 전달되지 않는다.

새 구조:

```ts
await db.transaction(async (tx) => {
  await songRepository.update(tx, id, data);
});
```

transaction 사용이 함수 signature와 call site에 명시적으로 드러난다.

---

# 8. DI container를 사용하지 않는다

executor를 함수 인자로 전달하는 것은 DI container 도입을 의미하지 않는다.

사용하지 않는다:

```text
Inversify
NestJS DI
Service Container
Repository Registry
Token Resolver
```

사용:

```text
plain function argument
```

```ts
repository.update(tx, ...)
```

의존성 흐름을 코드에 그대로 노출한다.

---

# 9. AsyncLocalStorage transaction context를 기본으로 사용하지 않는다

다음과 같은 ambient transaction context는 v1에서 사용하지 않는다.

```text
withTransaction(...)
    ↓
AsyncLocalStorage
    ↓
repository가 현재 tx 자동 획득
```

이 방식은 호출부에서 어떤 DB executor가 사용되는지 숨긴다.

기본 원칙:

> transaction context는 명시적으로 전달한다.

실제 규모가 커져 명시적 전달 비용이 충분히 문제가 될 때만 재검토한다.

---

# 10. Transaction owner는 Service / Use Case다

Repository는 transaction을 시작하지 않는다.

Transaction 범위를 결정하는 주체는 Service다.

이유:

Repository는 하나의 DB operation만 알지만,
Service는 application use case 전체를 알고 있다.

예:

```text
publish song
├─ song status 변경
├─ revision 생성
├─ translation 상태 변경
└─ audit event 생성
```

이 네 작업이 하나의 atomic operation이어야 하는지는
Repository가 아니라 `publishSong()` use case가 결정한다.

---

# 11. Transaction 기본 패턴

```ts
export async function publishSong(
  ctx: RequestContext,
  input: PublishSongInput,
) {
  const song = await songRepository.findById(
    db,
    input.id,
  );

  // auth/authz
  // domain/application validation

  return db.transaction(async (tx) => {
    const updated =
      await songRepository.publish(
        tx,
        input.id,
      );

    await revisionRepository.create(
      tx,
      makePublishRevision(updated),
    );

    return toSongDto(updated);
  });
}
```

---

# 12. Top-level write use case 하나가 transaction 하나를 소유한다

기본 규칙:

> 하나의 top-level write use case가 하나의 transaction boundary를 소유한다.

피한다:

```text
Service A transaction
    ↓
Service B transaction
    ↓
Service C transaction
```

이 구조는 transaction ownership을 불명확하게 만든다.

---

## 12.1. Console 푸시 작업과 발송 결과

2026-12-27 · v1.12 · [#546](https://github.com/goldmayo/oioi-bwg/issues/546).
Console Node 시작 훅이 활성 런타임에서만 [워커](../../packages/server/src/jobs/push.ts)를 등록한다.
pg-boss가 실행 시점·작업 획득·시간 초과 회수를 맡는다. API는 워커를 직접 호출하거나 깨우지 않는다.

1. 파형 서비스가 결과와 인앱 알림, 새 기기별 발송 대기를 저장한다. 활성 상태의 큐 등록은 같은
   Drizzle 트랜잭션을 `fromDrizzle(tx, sql)`로 전달한다. 큐 입력은 서버의 엄격한 스키마로 검사한다.
2. [발송 서비스](../../packages/server/src/services/notification-delivery-service.ts)가 발송 ID로 대기를 읽고,
   제출 직전 상태·시도 수·기기 연결·권한·만료를 조건으로 결과 불명을 기록한다. 갱신에 성공한 시도만
   트랜잭션 밖에서 FCM에 제출한다. 기존 임대 열을 새 실행 잠금으로 사용하지 않는다.
3. 명시적 재시도는 시도별 조건부 결과 저장과 이전 작업 완료, 다음 예약을 한 트랜잭션에서 처리한다.
   DB 장애 등 실행 실패 복구와 [발송 재시도 정책](../domain/DOMAIN_SPECIFICATION.md#기기별-발송과-복구)을 구분한다.
   재실행 시에도 발송 대기와 다음 제출 가능 시각을 확인한다. 오류 원문과 외부 응답을 작업에 저장하지 않는다.
4. [인계](12-deployment-migration-runbook.md#152-console-작업-큐-설치)는 기동 시 잠금 안에서 대기 건을 대조한다.
   제한된 앱 역할은 고정 스키마의 공용 작업 테이블을 조회하고 pg-boss API로만 작업을 변경한다.

### 다음 업무의 처리 방식 선택

2026-12-27 · v1.14 · [#548](https://github.com/goldmayo/oioi-bwg/issues/548).
응답에 결과가 필요한 변경과 일회 증명 발급은 동기 처리한다. 먼저 [초대·이미지 등의 복구 기준](https://github.com/goldmayo/oioi-bwg/issues/547)을 대조한다.
요청이 끝나도 처리할 업무가 남고 안전하게 재개할 근거가 있을 때만 다음 순서로 큐를 검토한다.

1. 서비스가 완료·거절·결과 불명의 근거와 중복 판정 단위를 정한다. 기존 업무 기록에서 확인할 수 있는 상태를 따로 복제하지 않는다.
2. 서비스 트랜잭션 안에서 업무와 작업을 함께 저장한다. [푸시 등록](../../packages/server/src/jobs/push.ts)처럼
   실제 등록 건수를 확인하고, 작업에는 다시 조회할 식별자만 넣는다. 작업 ID와 업무 ID가 항상 같다고 가정하지 않는다.
3. 워커는 입력을 검증하고 현재 권한·기한·취소·중복을 확인한다. 외부 제출의 결과를 모를 수 있다면
   제출 전 차단 근거를 먼저 커밋한다. 재실행은 그 근거부터 읽고, 결과 기록 실패를 외부 재제출 사유로 쓰지 않는다.
4. 앱이 반환하는 오류는 고정 코드만 허용한다. 중단·경합·재기동·기존 대기 인계와 복귀를 모의 검증하고
   운영자가 무엇을 대조해 멈추거나 재개할지 정한다. 큐별 권한·설치·기동 비용도 함께 검토한다.

# 13. Nested transaction은 기본 패턴이 아니다

Drizzle이 nested transaction/savepoint를 지원하더라도
일반 application flow에서 이를 기본으로 사용하지 않는다.

Nested transaction이 필요한 경우:

```text
부분 rollback 요구
savepoint가 명시적 business requirement
```

같은 실제 요구가 확인될 때만 사용한다.

---

# 14. 단순 write에는 transaction을 강제하지 않는다

모든 mutation을 transaction으로 감싸지 않는다.

예:

```ts
await songRepository.rename(
  db,
  id,
  title,
);
```

단일 SQL statement로 원자성이 충분하다면 별도 transaction이 필요 없다.

Transaction은 다음 경우에 사용한다.

```text
여러 DB operation이 하나의 atomic use case일 때
read + write consistency가 transaction isolation을 요구할 때
부분 실패를 허용할 수 없을 때
```

---

# 15. Service가 다른 Service를 호출하는 것을 기본 패턴으로 만들지 않는다

예:

```text
publishSong()
  → updateSong()
      → transaction
```

처럼 top-level use case끼리 중첩 호출하면
transaction ownership과 authorization 흐름이 불명확해질 수 있다.

기본 원칙:

```text
top-level use case
    ↓
Repository
shared pure function
domain helper
```

공통 로직이 필요하면 먼저 작은 pure function 또는 domain helper 추출을 검토한다.

---

# 16. Service의 책임

Service는 다음을 담당한다.

```text
authorization
business/application validation
resource loading orchestration
transaction boundary
multiple repository coordination
DTO mapping 호출
expected AppError 발생
```

예:

```ts
export async function updateSong(
  ctx: RequestContext,
  input: UpdateSongInput,
): Promise<SongDto> {
  const song = await songRepository.findById(
    db,
    input.id,
  );

  if (!song) {
    throw new AppError("SONG_NOT_FOUND");
  }

  if (
    ctx.ability.cannot(
      "update",
      subject("Song", toSongAuthSubject(song)),
    )
  ) {
    throw new AppError("FORBIDDEN");
  }

  const updated =
    await songRepository.update(
      db,
      input.id,
      toSongUpdateRow(input),
    );

  return toSongDto(updated);
}
```

---

# 17. Authorization은 Handler가 아니라 Service에서 수행한다

Route Handler에서만 권한을 검사하지 않는다.

이유:

동일 Service가 다음 경로에서 호출될 수 있다.

```text
Route Handler
RSC
Server Action
internal server flow
```

따라서 실제 security boundary는 Service여야 한다.

```text
Route Handler ─┐
RSC ───────────┼→ Service → authz → Repository
Server Action ─┘
```

Delivery layer의 auth check는 UX/coarse gating일 수는 있지만,
민감한 operation의 최종 authorization을 대체하지 않는다.

---

# 18. Repository의 책임

Repository는 다음만 담당한다.

```text
Drizzle query 구성
DB row 조회
insert/update/delete
join/relation 조회
persistence-specific filtering
DB representation 변환
```

Repository는 다음을 알지 않는다.

```text
Next.js cache
TanStack Query
HTTP status
ApiError
AppError
toast
UI message
RSC rendering
redirect
```

---

# 19. Repository는 Result를 반환하지 않는다

현재 staging의 일부 command는:

```ts
return {
  success: false,
  error: "..."
};
```

형태를 사용한다.

새 Repository에서는 사용하지 않는다.

성공:

```text
data 반환
```

Expected application failure:

```text
Service에서 AppError
```

Unexpected DB failure:

```text
알 수 없는 exception은 원래 identity로 전파
```

Repository가 에러를 UI 문구로 변환하지 않는다.

## 19.1. Persistence error translation boundary

Repository는 자신이 소유한 write에서 실제로 확인된 physical constraint와 DB error를
DB-neutral semantic persistence error로 번역할 수 있다.

```text
PostgreSQL/Drizzle error
  -> DB-specific adapter의 exact match
  -> Repository semantic error
  -> Service의 AppError
```

이 번역은 다음 조건을 모두 만족해야 한다.

- SQLSTATE, physical constraint name, ORM error shape 판별은 Repository/DB adapter 아래에만 둔다.
- Service는 DB vendor, ORM, SQLSTATE, physical constraint name을 import하거나 판별하지 않는다.
- Repository semantic error는 DB vendor, HTTP status, `AppError`, UI 문구를 노출하지 않는다.
- 명시적으로 허용한 known constraint만 번역하고, unknown constraint와 unrelated DB error는
  원래 error identity를 그대로 전파한다.
- Repository가 application error code를 결정하지 않고 Service가 semantic persistence error를
  `AppError`로 번역한다.

이 규칙은 Repository가 임의의 DB exception을 generic user message로 바꾸는 근거가 아니다.
known conflict 외의 실패는 기존 unexpected error 정책을 따른다.

---

# 20. Repository에서 Next cache invalidation을 제거한다

현재 staging의 command는:

```text
updateTag()
revalidatePath()
```

를 DB write와 함께 수행한다.

새 Repository는 Next.js cache를 모른다.

사용하지 않는다:

```ts
export async function updateSong(...) {
  await db.update(...);
  updateTag("songs");
}
```

Repository 책임은 DB write에서 끝난다.

---

# 21. Cache invalidation은 별도 concern이다

Client-side server state mutation의 기본 경로:

```text
TanStack Mutation
    ↓
ky
    ↓
Route Handler
    ↓
Service
```

Client cache consistency는 mutation 성공 후:

```ts
queryClient.invalidateQueries(...)
```

를 기본으로 한다.

Next Data Cache / RSC cache invalidation은
07 Rendering / Query / Cache Architecture에서 별도로 정의한다.

Repository가 두 캐시 시스템을 동시에 관리하지 않는다.

---

# 22. Server Action은 기본 mutation transport가 아니다

기본 client mutation 경로:

```text
Client
  ↓
TanStack Query
  ↓
ky
  ↓
Route Handler
  ↓
Service
```

Server Action을 일반 application mutation 경로로 병행하면:

```text
HTTP / ApiError / Query invalidation
```

과:

```text
Server Action result / revalidatePath
```

이라는 두 mutation vocabulary가 생긴다.

따라서 기본값으로 사용하지 않는다.

---

# 23. Server Action은 제한적으로 허용한다

다음 경우에 고려할 수 있다.

```text
단순 server form
framework integration
client cache lifecycle과 무관한 operation
HTTP API contract를 만드는 것이 오히려 과한 경우
```

Server Action을 사용하더라도 application logic을 직접 구현하지 않는다.

```ts
"use server";

export async function someAction(
  raw: unknown,
) {
  const input = someSchema.parse(raw);
  const ctx = await getRequestContext();

  return someService(ctx, input);
}
```

즉 Server Action도 delivery adapter다.

---

# 24. 현재 manage-content Server Action은 해체 대상이다

현재 staging의 Server Action은 한 함수 안에서:

```text
input validation
LRC parsing
DB access
persistence mapping
cache invalidation
error conversion
Result creation
```

을 수행한다.

Migration 시 다음 책임으로 분리한다.

```text
Route Handler
= Zod input validation / HTTP

Service
= LRC/domain orchestration
= auth/authz
= transaction

Repository
= Drizzle write

Client mutation
= invalidateQueries
```

---

# 25. RSC는 Service를 직접 호출할 수 있다

RSC가 데이터를 읽기 위해 자기 애플리케이션의 HTTP API를 다시 호출할 필요는 없다.

기본:

```text
RSC
 ↓
Service
 ↓
Repository
```

사용하지 않는 기본 패턴:

```text
RSC
 ↓
localhost HTTP
 ↓
Route Handler
 ↓
Service
```

서버 내부에서 자기 HTTP boundary를 우회 호출하지 않는다.

---

# 26. TanStack queryOptions를 서버 내부 application abstraction으로 사용하지 않는다

`queryOptions()`는 TanStack Query cache/orchestration vocabulary다.

Server 내부 Service 호출을 위해:

```text
RSC
→ queryOptions
→ queryFn
→ API
```

형태로 강제하지 않는다.

단, RSC에서 실제 TanStack Query hydration/prefetch가 필요한 경우:

```ts
queryClient.prefetchQuery(
  songQueries.detail(id),
);
```

처럼 Query cache 자체가 목적일 때는 사용할 수 있다.

이 규칙의 상세는 07번 문서에서 정의한다.

---

# 27. Drizzle schema type은 persistence 내부에서 사용 가능하다

현재 schema에서:

```ts
type Song = typeof song.$inferSelect;
type InsertSong = typeof song.$inferInsert;
```

형태의 타입 추론을 사용하고 있다.

이 방식은 persistence 내부에서는 유지할 수 있다.

예:

```text
Repository input/output helper
DB mapper
migration code
```

---

# 28. Drizzle type을 API DTO로 사용하지 않는다

다음은 구분한다.

```text
Drizzle Row
≠ Service DTO
≠ API DTO
≠ Form Model
```

외부 계약은 05 Contract / Validation Architecture를 따른다.

```text
DB Row
  ↓
Mapper
  ↓
Zod DTO
```

Drizzle inferred type을 Client까지 직접 전달하지 않는다.

---

# 29. Mapper는 plain function으로 둔다

예:

```ts
export function toSongDto(
  row: SongRow,
): SongDto {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
  };
}
```

만들지 않는다:

```text
Mapper interface
BaseMapper
Mapper class hierarchy
AutoMapper
```

---

# 30. Persistence input은 API input과 분리할 수 있다

예:

```ts
type UpdateSongInput =
  z.infer<typeof updateSongInputSchema>;

type SongUpdateRow =
  Partial<typeof song.$inferInsert>;
```

하지만 Service에서 무작정:

```ts
repository.update(db, id, input);
```

하지 않는다.

필요하면 명시적 mapping:

```ts
const row = toSongUpdateRow(input);

await songRepository.update(
  db,
  id,
  row,
);
```

API contract가 DB column 구조에 종속되지 않게 한다.

---

# 31. `updatedAt` 정책

현재 staging의 command는 `updatedAt`을 직접 갱신한다.

새 구조에서는 이 값의 책임을 명확히 한다.

우선순위:

```text
DB default / DB-level convention
    ↓
Persistence helper
    ↓
Service
```

모든 Service에서 제각각:

```ts
updatedAt: new Date().toISOString()
```

를 반복하는 구조는 피한다.

정확한 구현은 기존 schema와 migration 전략에 맞춰 결정한다.

---

# 32. DB client 초기화

현재 staging의 `getDb()`는 Vinext / Cloudflare Hyperdrive 전제를 가진다.

Migration 후 OCI standalone에서는 이 전제를 제거한다.

목표:

```text
DATABASE_URL
    ↓
postgres.js client
    ↓
Drizzle
```

DB connection lifecycle은 process-level singleton을 기본으로 검토한다.

React `cache()`를 DB client singleton 용도로 사용하지 않는다.

---

# 33. Connection pool

OCI single-server 환경에서는 Cloudflare Hyperdrive/PgBouncer용 설정을 그대로 유지하지 않는다.

기존:

```text
prepare: false
max: 5
Hyperdrive connectionString
```

새 환경에서는:

```text
Next standalone process
→ postgres.js
→ PostgreSQL 17 container
```

구조에 맞게 pool size와 prepare 사용 여부를 별도 조정한다.

구체 수치는 deployment 단계에서 실제 concurrency와 서버 자원을 기준으로 설정한다.

---

# 34. Repository naming

권장:

```text
findById
findBySlug
findAllVisible
findWithAlbum
create
update
remove
```

피한다:

```text
executeSongQuery
processSongCommand
fetchSongData
doUpdateSong
```

Repository 함수 이름은 persistence operation의 의미를 드러낸다.

---

# 35. Repository return shape

Repository는 use case에 필요한 최소 persistence shape를 반환한다.

항상 전체 row를 반환할 필요는 없다.

예:

```ts
return db.query.song.findMany({
  columns: {
    id: true,
    title: true,
    slug: true,
  },
});
```

현재 staging의 selective column query 방식은 유지할 수 있다.

단 외부 DTO 계약과 동일하다고 가정하지 않는다.

---

# 36. Query-specific Repository function은 허용한다

Repository가 무조건 CRUD API일 필요는 없다.

좋은 예:

```text
findVisibleSongs
findAlbumWithVisibleSongs
findSongsWithAlbumName
```

현재 staging의 `getAllAlbumsWithSongs()` 같은 query는
실제 product read model을 반영하는 유효한 persistence function일 수 있다.

억지로:

```text
findAll()
+ service에서 관계 조립
```

으로 단순화하지 않는다.

---

# 37. Generic CRUD Repository를 만들지 않는다

피한다:

```ts
createRepository(table)
```

```ts
BaseRepository<T>
```

도메인별 query requirement가 다른데
CRUD abstraction으로 통일하면 실제 query 의미가 사라진다.

Repository는 필요한 query를 명시적으로 표현한다.

---

# 38. Read Service도 필요할 수 있다

단순 조회라도 다음이 필요하면 Service를 둔다.

```text
authorization
business visibility rule
DTO mapping
multiple repository orchestration
```

예:

```text
getAdminSong
getEditableSong
getTranslationWorkspace
```

하지만 단순 public read에서 Service가 아무 의미 없는 passthrough가 된다면
실제 사용 패턴을 보고 최소화할 수 있다.

Service layer를 형식적으로 채우기 위해
모든 query에 1:1 wrapper를 강제하지 않는다.

---

# 39. Service passthrough 남발 금지

좋지 않은 형태:

```ts
export async function getSong(id: number) {
  return songRepository.findById(db, id);
}
```

이 함수가 앞으로도:

```text
authorization 없음
mapping 없음
business logic 없음
orchestration 없음
```

이라면 의미 없는 layer일 수 있다.

하지만 RSC/Route Handler의 공통 application entry point,
authorization 또는 DTO mapping이 실제로 필요하다면 유지한다.

판단 기준은 역할이다.

---

# 40. Error propagation

Repository:

```text
DB exception
→ 그대로 throw
```

Service:

```text
expected application error
→ AppError
```

HTTP boundary:

```text
AppError
→ ApiErrorResponse

unexpected error
→ Sentry
→ 500
```

Repository가 DB exception을 generic user message로 바꾸지 않는다.

---

# 41. Logging

Repository에서:

```ts
console.error(...)
```

후 `{ success: false }`를 반환하는 패턴을 사용하지 않는다.

Unexpected error logging/capture는 상위 boundary의 observability 정책에서 처리한다.

상세 logging 정책은 09번 문서에서 정의한다.

---

# 42. 테스트

Repository:

```text
실제 PostgreSQL/통합 테스트 중심
query 결과
constraint
transaction behavior
```

Service:

```text
authorization
business rule
transaction orchestration
expected AppError
```

Route Handler:

```text
input validation
HTTP mapping
```

Repository implementation detail을 mock하기 위한
대규모 interface 계층을 만들지는 않는다.

---

# 43. Transaction 테스트

최소 대표 case:

```text
operation A 성공
operation B 실패
→ A rollback
```

을 실제 PostgreSQL에서 검증한다.

Transaction propagation의 핵심은:

```text
db
tx
```

가 동일 Repository API를 사용할 수 있는지 확인하는 것이다.

---

# 44. 서버 경계와 초기 배치

앱별 요청·HTTP 어댑터는 각 앱의 `src/server`에 둔다. 두 앱의 공통 서비스·저장소와 DB 스키마는
`packages/server/src`에서 관리한다. 세부 구현은 01의 의존 방향을 따른다.

# 45. 이전 경로와 근거

초기 단일 앱의 `src/shared/api/db` 이동 목록은 [M3 이력](../archive/FOUNDATIONS.md)과
[이전 문서 §§44~47](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/oioi-bwg-architecture-clean-v1/06-server-data-access-architecture.md#L1503)로 추적한다. 이후의 모노레포 분리는 [플랫폼 이력](../archive/PLATFORM.md)에서 확인한다.

# 46. 현재 코드에서 유지할 것

유지:

```text
Drizzle schema
Drizzle inferred persistence type
selective columns
relation query
명시적인 domain-specific query
PostgreSQL relation/constraint 활용
```

---

# 47. 저장소와 전송 계층의 경계

다음 항목을 저장소나 전송 계층에 다시 도입하지 않는다.

```text
Repository 내부 getDb()
Repository 내부 updateTag()
Repository 내부 revalidatePath()
Repository 내부 console.error()
Repository 내부 { success, error }

Server Action 내부 DB query
Server Action 내부 transaction ownership 없는 write orchestration
Server Action을 일반 mutation API처럼 사용하는 패턴

Cloudflare workers env
Hyperdrive-specific DB initialization
```

---

# 48. Architecture boundary

허용 dependency:

```text
Delivery
→ Service
→ Repository
→ DB
```

필요 시:

```text
Service
→ shared contract
Service
→ auth/authz
Service
→ pure lib
```

금지:

```text
Repository → Service
Repository → Next cache
Repository → UI
Repository → TanStack Query

Service → PostgreSQL/Drizzle package
Service → DB vendor-specific error adapter
Service → SQLSTATE/physical constraint name

shared → server
client → server/db
client → repository
```

---

# 49. 최종 헌법

1. Repository 계층을 사용한다.
2. Repository는 plain function module로 구현한다.
3. Repository interface/class/DI framework는 만들지 않는다.
4. Repository는 도메인 단위로 구성한다.
5. read/write를 `queries.ts / commands.ts` 전역 파일로 계속 키우지 않는다.
6. Repository는 `getDb()`를 내부에서 호출하지 않는다.
7. Repository는 DB executor를 첫 번째 인자로 받는다.
8. 일반 호출은 `db`, transaction 호출은 `tx`를 전달한다.
9. Transaction boundary는 Service / Use Case가 소유한다.
10. Repository는 transaction을 시작하지 않는다.
11. 하나의 top-level write use case가 하나의 transaction을 소유하는 것을 기본으로 한다.
12. Nested transaction은 특별한 요구가 없으면 사용하지 않는다.
13. 모든 write를 무조건 transaction으로 감싸지 않는다.
14. AsyncLocalStorage 기반 transaction magic은 v1에서 사용하지 않는다.
15. UnitOfWork abstraction을 만들지 않는다.
16. Authorization의 실제 security boundary는 Service다.
17. Handler/RSC/Server Action은 Service를 통해 동일한 application rule을 사용한다.
18. Repository는 Drizzle/persistence concern만 담당한다.
19. Repository는 AppError/ApiError/HTTP/UI message를 모른다.
20. Repository는 Result `{ success, error }`를 반환하지 않는다.
21. Repository는 Next cache를 모른다.
22. Client server-state mutation의 기본 transport는 `TanStack Query → ky → Route Handler → Service`다.
23. Server Action은 기본 mutation transport가 아니다.
24. Server Action은 제한적 경우에만 delivery adapter로 사용한다.
25. RSC는 필요할 경우 Service를 직접 호출한다.
26. 서버 내부 application 호출을 위해 자기 HTTP API를 다시 호출하지 않는다.
27. `queryOptions()`를 서버 application abstraction으로 강제하지 않는다.
28. TanStack hydration/prefetch가 목적일 때만 RSC에서 Query API를 사용한다.
29. Drizzle inferred type은 persistence 내부에서 사용할 수 있다.
30. Drizzle row type을 API DTO로 직접 노출하지 않는다.
31. External DTO는 05 Contract / Validation Architecture를 따른다.
32. Mapper는 plain function으로 구현한다.
33. Generic CRUD Repository를 만들지 않는다.
34. 필요한 domain-specific query를 명시적으로 만든다.
35. Service passthrough를 architecture ceremony로 강제하지 않는다.
36. Repository는 exact known DB constraint를 DB-neutral semantic persistence error로 번역할 수 있다.
37. Unknown constraint와 unrelated DB error는 원래 exception identity를 유지한다.
38. Service는 DB vendor, ORM, SQLSTATE, physical constraint name을 모른다.
39. Expected application failure는 Service에서 AppError로 표현한다.
40. DB client는 OCI standalone runtime에 맞게 재구성한다.
41. Cloudflare/Hyperdrive 전제는 migration 시 제거한다.
42. 단단함은 abstraction 수가 아니라 transaction ownership과 dependency direction의 명확성에서 얻는다.
