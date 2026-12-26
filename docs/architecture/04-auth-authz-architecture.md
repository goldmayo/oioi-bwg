---
title: "Authentication / Authorization Architecture"
document_id: "04"
version: "1.21"
status: "active"
authority: "architecture"
updated_at: "2026-12-26"
depends_on:
  - "01"
  - "03"
  - "05"
related:
  - "06"
supersedes:
  - "04-v1"
tags:
  - "auth"
  - "authz"
  - "authjs"
  - "casl"
  - "security"
---

# oioi-bwg Authentication / Authorization Architecture v1.21

## 1. 목적

[초기 가입·인증 설계](../archive/FOUNDATIONS.md)와 [Console 전환 기록](../archive/CONSOLE.md)을 분리했다. 현재 관리자 로그인은 [운영 안내](../guide/CONSOLE-AUTH.md)에서 확인한다. §§26~29의 Auth.js·JWT 설명으로 전환 후 세션과 Operator 연결 회수 요건을 완화하지 않는다.

> Console은 [전환 #510](https://github.com/goldmayo/oioi-bwg/pull/510) 이후 §4.1.2~§4.1.3의 Better Auth와 [§30.1의 업무별 판정](#권한-정의와-집행-2026-12-20-515)을 우선한다. 아래 Auth.js 설명은 전환 전 경로와 구 인증 호환 범위에서 읽는다.

oioi-bwg는 Next.js 16 Web과 Console 앱이 공통 서버 코드를 소비하는 구조로 구성한다.

인증과 인가는 API/Error Architecture와 밀접하게 연결되지만 책임은 분리한다.

이 문서의 목표는 다음과 같다.

- 인증(Authentication)과 인가(Authorization)를 분리한다.
- Auth.js는 identity/session 처리에 집중한다.
- CASL을 서버와 클라이언트가 공유하는 인가 어휘로 사용한다.
- DB에는 사용자 role 같은 사실 데이터만 저장한다.
- 인가 정책 자체는 TypeScript 코드에서 정의한다.
- 서버가 항상 보안의 SSOT가 된다.
- FE는 서버와 동일한 CASL rules를 사용해 UX 권한을 계산한다.
- NestJS Guard/Decorator/Metadata 시스템을 Next.js 위에 재구현하지 않는다.
- DB policy engine, policy release/version, 자체 permission DSL은 v1에서 만들지 않는다.
- 실제 복잡도 증가가 확인될 때만 동적 정책 시스템을 재검토한다.

---

# 2. 전체 구조

```text
Auth.js
  │
  └─ identity / session
       │
       ▼
getRequestContext()
       │
       ├─ user
       └─ role
       │
       ▼
buildAbilityRules(ctx)
       │
       ▼
CASL Ability
       │
       ├───────────────┐
       │               │
       ▼               ▼
Server Service      Client FE
security boundary   UX permission
       │               │
       ▼               ▼
ability.can()       ability.can()
ability.cannot()    <Can> / useAbility()
       │
       ▼
AppError
       │
       ├─ Route Handler → HTTP 401 / 403
       └─ RSC → redirect / forbidden / error boundary
```

핵심 책임은 다음과 같다.

```text
Auth.js
= 누구인가

DB
= 현재 사용자의 role 사실 데이터

buildAbilityRules()
= 정책 정의

CASL
= 정책 평가

service
= 실제 보안 경계

FE
= 동일 rule 기반 UX 제어

AppError
= 실패 표현

HTTP / RSC
= delivery mechanism별 번역
```

---

# 3. 인증과 인가를 분리한다

Authentication은 다음 질문에 답한다.

> 이 요청의 사용자는 누구인가?

브라우저 인증은 Auth.js가 담당한다. 로컬 operator는 §4.3의 브라우저 승인으로 발급한 제한된 연결을 사용한다.

Authorization은 다음 질문에 답한다.

> 이 사용자가 이 리소스에 이 작업을 수행할 수 있는가?

CASL Ability가 담당한다.

둘을 섞지 않는다.

```text
session
= identity

DB
= mutable authorization facts

TypeScript rules
= authorization policy

CASL
= authorization decision
```

---

# 4. Auth.js 역할

Auth.js는 다음 책임만 가진다.

```text
로그인
세션 발급
세션 검증
로그아웃
현재 사용자 identity 제공
```

초기 계획:

```text
Provider
= Credentials

Password hashing
= argon2id

Session
= Auth.js JWT session
```

JWT에는 최소한의 identity만 둔다.

```ts
type SessionIdentity = {
  userId: string;
};
```

다음 정보는 기본적으로 JWT에 넣지 않는다.

```text
role
permissions
CASL rules
```

이 값들은 변경 가능하며 세션 lifetime과 authorization lifetime을 결합시키기 때문이다.

---

## 4.0. 공개 Web의 인증 범위

P06-E부터 Web은 비로그인 공개 조회만 제공한다. 로그인·가입 화면, Auth.js handler,
세션/권한 API와 Web 요청의 계정 조회를 제거한다. 기존 Web 쿠키가 있어도 identity로 해석하지 않는다.
인증이 필요한 관리 기능은 Console의 독립 세션과 MFA로만 제공한다. Account·credential·MFA 데이터와
공통 domain service는 보존하며 일반 회원 기능은 별도 요구가 생길 때 다시 설계·추가한다.
아래 인증/인가 계약은 Console 및 향후 승인된 인증 consumer에 적용하며 Web 인증 구현을 요구하지 않는다.
이전 이미지 rollback에서도 Web 로그인·인증 경로를 host에서 차단한다. 운영 절차는 P06 계획을 따른다.

## 4.1. Console의 단계적 전환

P04는 접근이 제한된 loopback 실행 환경에서 기존 관리 흐름을 이관하는 단계다.
이 단계에서만 기존 password Credentials를 사용하며, ACTIVE ADMIN만 Console identity로
반환한다. 다음 요청마다 DB status/role을 다시 검사하고 기존 CASL/service 인가를 유지한다.
Console에는 별도 `CONSOLE_AUTH_SECRET`과 전용 host-only cookie 이름을 사용한다.
Web 세션을 Console 세션으로 받아들이거나 같은 secret을 기본값으로 대체하지 않는다.
HTTP loopback의 로컬 개발·비공개 등록은 유지한다. 세션·CSRF·callback cookie는 모두
HttpOnly·SameSite=Lax·host-only(`Domain` 미설정)이며, 명시적 HTTPS `CONSOLE_ORIGIN`에서는 Secure를 적용한다.
Auth.js callback/redirect의 기준 URL은 설정한 Console Origin으로 고정하고 요청 헤더로 결정하지 않는다.
HTTPS 인증 요청은 Host·X-Forwarded-Host·X-Forwarded-Proto를 필수로 전달받아 설정 authority/protocol과
정확히 일치하는지 검사한다. HTTP loopback에서는 해당 헤더의 누락을 허용하되 존재하는 값은 일치해야 한다.
Auth.js 상태 변경·Console Server Action·MFA 및 관리 변경 요청은 Origin도 설정값과 정확히 일치해야 한다.
이 검사는 기존 Auth.js/Next.js CSRF와 service 인증·인가를 함께 유지하며 별도 CSRF framework로 대체하지 않는다.

공개 Console 인증은 P05의 TOTP 완료를 전제로 한다. 비밀번호·ACTIVE·ADMIN·TOTP를
모두 확인한 뒤에만 identity를 발급하며, MFA 증명/version과 DB의 현재 상태를 공통 Console
guard에서 검사한다. 등록·회수 규칙은 아래와 Domain AUTH-009를 따른다. 공개 hostname·Secure cookie와
배포 전환은 P06에서 검증한다. P04에서 공개 배포하거나 Web 관리 경로를 제거하지 않는다.

Console JWT는 최소 identity의 명시적 예외로 `mfaVerified: true`와 `mfaVersion`을 보존한다.
role/CASL rules는 넣지 않으며 client session.update로 MFA 증명을 승격하지 않는다.
공통 Console guard는 매 요청 JWT 증명과 DB MFA 활성/version·ACTIVE ADMIN을 함께 확인한다.
증명 누락/version 불일치는 UNAUTHENTICATED다. 요청별 조회 이후 이미 인가된 작업의 중단은 보장하지 않는다.

`admin_mfa`는 Account당 최대 한 행이며 accountId PK/FK로 tombstone을 참조한다.
reset은 행을 보존하고 version을 증가시킨 뒤 secret/enabledAt/lastUsedStep을 비운다.
등록은 password와 ACTIVE ADMIN을 매번 재확인하고 관리 세션을 발급하지 않는다.
동시 setup은 저장된 pending secret/version의 동일 snapshot으로 응답하고 활성 secret을 교체하지 않는다.
reset/활성화 경합으로 pending을 얻지 못하면 QR을 반환하지 않는다. confirm은 version을 비교한다.
회수만 필요한 변경은 활성 secret/lastUsedStep을 보존하고 version을 증가시킨다.
Account/credential 변경과 version 증가는 service의 동일 transaction에 속한다.
lock 순서는 Account → credential → MFA이며 비싼 password/crypto/QR 처리는 lock 밖에서 수행한다.
운영 role/status 변경은 공통 변경·회수 service와 CLI를 사용하며 재승격/복귀도 version을 증가시킨다.
탈퇴는 secret을 제거하고 증가한 version 행과 Account tombstone을 보존한다.
전체 Session 회수의 도메인 요구는 유지한다. Console version만으로 Web 회수 완료를 주장하지 않는다.
P05-A는 persistence 기반만 제공하며 위 service/guard/CLI 연결과 인증 runtime 검증은 P05-B~D에 속한다.

P06-E의 공개 가입 접수 중단은 Domain AUTH-001을 따른다. Web의 가입 OTP 발송·검증·완료 POST는
본문 처리와 service 호출 전에 403 FORBIDDEN/no-store로 거부한다. 기존 검증 증명의 재전송에도
메일·OTP·Account 부작용이 없어야 한다. 초기 P06-E의 일반 Credentials 로그인 보존 전제는
사용자 범위 정정에 따라 폐기한다. 현재 Web은 §4.0처럼 로그인·Auth.js callback·세션 발급을 제공하지
않는다. 기존 Account·credential 데이터와 공통 service는 보존하며 회원 기능은 별도 요구로 다시 설계한다.
적용은 Console 운영 검증 이후의 별도 Promotion이며, 과거 이미지 복구 시에도 가입 차단을 유지한다.

---

### 4.1.1. P12 캐러셀 API의 로컬 세션 검증 (2026-12-13)

운영 로그인 전환 전에 요청별 권한 회수를 검증하기 위한 경로다. 기본 인증은 Auth.js로 유지한다.
로컬 환경(`NEXT_PUBLIC_APP_ENV=local`)과 loopback Console origin에서만 서버에
`CONSOLE_LOCAL_BETTER_AUTH_ORGANIZATION_ID`와 `CONSOLE_LOCAL_BETTER_AUTH_SECRET`을 함께 설정한다.
이전·로그인에 사용한 전용 키를 주입하고 기존 Web·Console 인증 키나 MFA 암호화 키와 공유하지 않는다.
두 값 중 하나만 있거나 환경이 잘못되면 거절한다. 검증을 끝내면 두 설정을 함께 제거한다.

- v1.15에서 캐러셀 API의 로컬 검증을 Console 전체로 확대했다. Better Auth 세션 서명 검증 후 세션·사용자·토큰·만료와
  현재 계정·MFA 버전·활성 조직·멤버십·동적 역할을 같은 DB 조회에서 다시 대조한다.
- 인증 실패는 401, 조직·멤버십·위임 권한 부족은 403이다. 기존 관리자 권한으로 대체하지 않는다.
  권한을 요청마다 CASL로 구성한다. 캐러셀은 조회가 필수이며 초안 저장과 업로드는 각각 위임한다.
  공개·비공개 전환은 위임할 수 없다.

2026-12-14 변경으로 같은 로컬 설정에서 최초 등록부터 위임까지 확인할 수 있다.
`/admin-invite`에서 링크의 fragment를 읽고 주소에서 제거한다. 비밀번호와 인증기 등록 후
`/admin-access`에서 다음 TOTP로 로그인한다. 당시 유지한 기존 로그인은 v1.16부터 아래 모드로 분리한다.
`/api/admin/access`는 등록·로그인·로그아웃을 담당하며 로그인 도전과 세션 쿠키를 분리한다.
`/admin-accounts`의 목록과 변경은 `/api/admin/accounts`에서 매번 현재 슈퍼 권한을 확인한다.
로컬 검증에서는 마지막 MFA 로그인 후 15분을 넘기면 변경 전에 다시 로그인한다. 운영 기한은 미확정이다.
두 API는 응답을 캐시하지 않는다. 변경 요청은 Origin과 JSON 본문 4 KiB 제한을 검사한다.
설정과 실행 방법은 [등록과 위임 관리](06-server-data-access-architecture.md#222-최초-슈퍼관리자와-위임-관리-2026-12-14)에 둔다.

### 4.1.2. Console 인증 전환 (v1.16, 2026-12-15, #502)

전환 중 이전 인증으로 권한 검사를 우회하지 않도록 요청마다 한 경로만 선택한다.
Web 인증에는 적용하지 않는다. [배포 설정과 순서](../../ops/oci/README.md#924-console-인증-전환과-전용-키)를 따른다.

- 전환 관련 설정을 전혀 주지 않은 기존 배포만 Auth.js를 사용한다. §4.1.1의 로컬 설정도
  Better Auth만 허용한다. 신규 설정과 혼용하거나 일부만 설정하면 인증과 readiness를 거부한다.
- `CONSOLE_AUTH_MODE=disabled`는 관리 화면과 API에 503을 반환한다. 로그인 안내 조회와
  정상 설정·DB 연결을 확인하는 readiness는 유지한다. 외부 접근과 작업자 중단은 별도로 확인한다.
- `better-auth`에서는 기존 로그인 진입 시 `/admin-access`로 보낸다. Operator 연결 목적만 유지한다.
  Auth.js 처리기와 이전 MFA 등록 API는 404를 반환하고 서버 액션에서도 기존 인증을 차단한다.
  §4.1.1과 §30.1의 요청별 권한 판정을 적용한다. 로그인 세션은 갱신 없이 최대 8시간 유지한다.
  재로그인·로그아웃 시 현재 세션과 연결된 푸시 수신을 해제하고 로그아웃 시 진행 중인 로그인 증명도 폐기한다.
- [일괄 회수](06-server-data-access-architecture.md#224-console-전환과-중단)와 기존 JWT 서명 키 교체를
  모두 확인한다. 복구 시에도 폐기한 세션과 키를 되살리지 않는다. 운영 전환과 기존 자료 파기는 별도 승인한다.

### 관리자 인증기 복구 (2026-12-15, #499)

로컬에서는 [보호된 CLI](06-server-data-access-architecture.md#223-인증기-분실-복구)로
승인을 발급한다. 공개 발급 API는 없다. `/admin-recover`는 링크 fragment를 읽은 즉시 주소에서 지우고
`/api/admin/access`에서 기존 Origin·시도 제한·캐시 금지를 적용한다.

1. 승인은 발급부터 10분 동안 유효하다. 새 승인으로 이전 링크와 진행 중인 등록을 폐기한다.
2. `recover`는 일회용 링크와 현재 비밀번호를 확인하고 증명을 새 등록 키·서명에 묶는다.
   이때부터 같은 링크로 등록 키를 다시 볼 수 없다. 화면은 응답의 만료 시각에 QR과 수동 등록 키를
   지운다. 최종 만료 판정은 DB 시각을 따른다. 창을 닫거나 기한이 지나면 새 승인이 필요하다.
3. `replaceMfa`는 동일 증명과 새 인증기 코드를 확인한다. 계정·조직·멤버십·비밀번호·인증기 상태가
   달라지면 거부한다. 일회성 증명 소모, 두 인증 저장소의 키 교체와 첫 코드 소모, 버전 증가,
   Better Auth 세션 삭제와 완료 감사를 함께 커밋한다. 실패하면 모두 되돌린다.
   응답은 세션 쿠키 없이 204이며 다음 코드로 로그인한다.

v1.17 (#504·#505)부터 호스트의 `disabled` 상태에서도 최초 등록과 비상 복구를 마칠 수 있도록
[개인 터미널 절차](../../ops/oci/README.md#101-p12-인증-관리-명령)를 추가한다. HTTP 경로는 계속 차단한다.
승인한 별도 UID와 일회용 승인 ID를 대조하고 같은 서비스에서 등록·복구 증명과 MFA를 검증한다.
위임 역할 생성은 슈퍼관리자 본인의 Better Auth 로그인과 새 TOTP가 필요하다. 해당 명령에서만
세션을 사용하고 종료 시 회수한다. 호스트 실행자에게 관리자 권한이나 세션을 반환하지 않는다.

<a name="solo-bootstrap"></a>

### 4.1.3. 기존 관리자 본인을 최초 슈퍼관리자로 지정 (v1.19, 2026-12-17, #505)

최초 한 번의 본인 지정을 위해 새 계정과 인증기를 만들 필요가 없어 v1.18의 별도 SSH 등록 설계를
[기존 계정 이전](06-server-data-access-architecture.md#solo-registration)으로 대체한다.

- 승인한 조직에 최초 등록과 멤버십이 없을 때만 기존 관리자 본인 한 명을 명시적으로 지정한다.
  계정 수, `ADMIN` 역할, 이메일만으로 승격하지 않는다. 일반 배정표에 섞거나 타인을 지정할 수 없다.
- 기존 활성 관리자의 비밀번호와 새 TOTP로 본인을 확인한다. 인증된 계정의 UUID와 MFA 버전이
  운영자 및 대상과 모두 일치해야 한다. 인증기가 없으면 중단한다.
- 기존 계정 ID·이메일·비밀번호와 인증기를 유지한다. 권한은 §30.1의 최초 등록 기록과 현재 멤버십을
  대조해 부여한다. 이전 과정에서 세션을 발급하지 않는다. [전환과 복구](12-deployment-migration-runbook.md#solo-operations)는 별도다.

신규 주소로 최초 등록하거나 인증기를 분실해 복구할 때는 기존 격리 절차와 별도 UID 검사를 유지한다.

## 4.2. P08 Runner의 내부 상태 조회·결과 반영

2026-10-28 P08 실행 연결의 첫 단위로 Console의 `GET /api/internal/waveform-jobs/{id}`와
`POST /api/internal/waveform-jobs/{id}/terminal`에 별도 service bearer 인증을 사용한다.
2026-10-28 후속 개정은 같은 Job의 `/enqueued`·`/start` POST 두 개만 추가하며 아래 경계를 그대로 적용한다.
사용자 생성/조회·알림 요청의 ADMIN/MFA와 분리하며 세션 cookie로 이 내부 권한을 얻지 않는다.
`CONSOLE_WAVEFORM_RUNNER_ENABLED=true`일 때만 접근을 평가하고 기본은 403 비활성이다.
비활성을 삭제된 Job의 `404/WAVEFORM_JOB_NOT_FOUND`와 구분하며 일반 404만으로 Queue message를 삭제하지 않는다.
`CONSOLE_WAVEFORM_RUNNER_TOKEN`은 독립적인 32-byte random 값의 64자리 소문자 hex 표현이며,
설정 누락·형식 오류·Console Auth secret 재사용은 fail closed한다. 비교는 고정 길이 constant-time이며 Origin 요청은 거절한다.
인증 전에 본문을 읽거나 DB를 호출하지 않고, 인증 후에도 JSON body는 결과 4MiB·전달 확인/시작 1KiB, 읽기 10초로 제한한다.
상태/실패 응답은 no-store이며 토큰·원문 본문을 관측 context에 전달하지 않는다.
결과 반영은 기존 attempt/source 검사와 결과·terminal·알림 transaction을 재사용한다.
전달 확인은 세 식별자를 대조하고 최초 enqueuedAt만 보존하며 상태·attempt를 바꾸지 않는다.
시작은 세 식별자·현재 Song source와 expectedAttemptId를 잠금 안에서 검사하고 일치할 때만 새 attempt를 발급한다.
started=false는 실행 허가나 Queue 삭제 근거가 아니다. receipt 소유권·이전 컨테이너 정리는 Runner 책임이며 이 API가 증명하지 않는다.

토큰은 Runner/Console만 보유하고 분석기·Web·client·Queue에 전달하지 않는다. runtime secret 공급은 11 §14를 따른다.
이번 단위는 기본 비활성 코드만 추가한다. 운영 토큰 주입·Caddy `/api/internal/*` 공개 차단·loopback 전용 호출과
인가/격리 실증을 준비한 별도 승인·배포 전에는 활성화하지 않는다. 공개 생성·socket enqueue·OCI 권한을 이 인증에 암묵적으로 추가하지 않는다.

2026-10-29 생성 경로 개정: `POST /api/admin/waveform-jobs`는 별도
`CONSOLE_WAVEFORM_GENERATION_ENABLED=true`와 위 Runner flag가 모두 있어야 평가한다.
기존 ADMIN/MFA·Origin과 strict `{songId}`를 검사하고, 보호된
`CONSOLE_WAVEFORM_ALLOWED_VIDEO_IDS`의 쉼표 구분 videoId 목록을 Song 잠금 안에서 대조한다.
목록 누락·형식 오류는 빈 목록으로 거절한다. 목록 등록은 Domain §20.2의 실제 이용 범위 확인을 전제로 하며
HTTP 입력으로 승인 목록을 받지 않는다. 활성 Job은 요청자만 추가하고 새 Job만 고정 socket에 전달한다.
기본 비활성 구현은 운영 활성화 승인이 아니다. [runtime §14](11-content-i18n-assets-runtime-architecture.md#14-secret)의
socket 예외와 [배포 §21](12-deployment-migration-runbook.md#21-cicd)의 관문을 함께 따른다.

---

## 4.3. 로컬 operator의 브라우저 연결 (2026-10-31)

사용자가 별도 Rust 운영 CLI와 기존 ADMIN/MFA의 연결을 승인했다. Console의 기존
브라우저 로그인·Origin/CSRF는 유지하고, 브라우저에서 연결 코드를 확인·승인한 뒤에만
CLI에 제한된 opaque bearer를 발급한다. Auth.js cookie나 비밀번호·TOTP를 CLI에 복사하지 않는다.
WSL에서 브라우저의 localhost callback 연결을 전제하지 않는 device-code 방식으로 연결한다.
범용 OAuth provider나 무인 Runner 인증을 추가하는 계약이 아니다.

- v1 권한은 기존 곡의 조회와 파형 조회·등록, 현재 연결의 회수뿐이다. 신규 곡/앨범 생성,
  가사/Cue·공개 변경, 내부 Runner·Queue·임의 command 권한은 부여하지 않는다.
- 연결은 10분, bearer는 교환 후 8시간 유효하며 refresh하지 않는다. 발급·polling·승인에는
  별도 빈도 제한을 적용하고 poll 간격은 최소 5초다. 서버 재시작은 승인/교환 소유권을 초기화하지 않는다.
- `operator_session`에는 device code·user code·bearer의 SHA256 해시만 저장한다.
  승인 account와 당시 MFA version을 고정하고 승인자 교체 및 두 번째 token 교환을 거절한다.
  승인 시 서버 guard의 기대 MFA version을 현재 DB와 다시 대조하며 client 값으로 대체하지 않는다.
- 모든 bearer 요청은 만료·회수와 현재 ACTIVE ADMIN·MFA 활성/version을 재검사한다.
  변경은 다음 요청부터 반영하며 이미 인가한 작업의 중단은 보장하지 않는다. 로그아웃은 해당 연결을 회수한다.
- 브라우저 승인에는 기존 세션·동일 Origin, CLI bearer 경계에는 cookie에 의한 대체 인증 금지와
  Origin 요청 거절을 적용한다. token·device code·원문 본문은 URL/로그/Sentry에 넣지 않는다.
- 연결과 token이 모두 만료된 뒤 24시간을 지난 행만 새 연결 접수 때 정리한다.
  생성한 JSON·실행 이력은 CLI 호스트가 관리하고 인증 정보를 분석기에 전달하지 않는다.
- 외부 진입점은 `CONSOLE_OPERATOR_ENABLED=true`에서만 평가하고 기본은 비활성이다.
  이 계약과 migration 추가는 운영 적용·배포 승인이 아니다. API·브라우저 UI는 후속 구현에서 연결한다.

---

# 5. Authorization facts의 SSOT는 DB다



v1에서 mutable authorization fact는 Account의 단일 role이다.

```text
USER / REVIEWER / ADMIN role 변경
Account 활성 상태 변경
```

이런 변경은 다음 요청부터 인가 판단에 반영되어야 한다.

따라서:

```text
JWT
= stable identity

DB
= mutable authorization facts
```

를 기본 원칙으로 한다.

---

# 6. Request Context

서버에서는 현재 요청의 identity와 최종 CASL Ability를 하나의 context로 구성한다.

Authorization facts는 Ability를 만들기 위한 내부 입력이며 Service에 기본 노출하지 않는다.

```ts
type AuthorizationFacts = {
  accountId: string | null;
  role: Role | null;
};

type RequestContext =
  | {
      user: null;
      ability: AppAbility;
    }
  | {
      user: {
        id: string;
      };
      ability: AppAbility;
    };
```

최종 `RequestContext` shape는 위 형태 하나로 고정한다.

```text
DB authorization facts
        ↓
AuthorizationFacts
        ↓
buildAbilityRules()
        ↓
AppAbility
        ↓
RequestContext
```

`getRequestContext()`는 다음을 수행한다.

```text
Auth.js session 확인
현재 user 존재/활성 상태 확인
role 조회
AuthorizationFacts 구성
CASL rules / Ability 생성
RequestContext 반환
```

다음은 담당하지 않는다.

```text
도메인 mutation
HTTP response 생성
API DTO 변환
business workflow 실행
```

Service는 일반적으로 `ctx.user`와 `ctx.ability`만 소비한다.

Role raw fact가 별도 business requirement로 실제 필요해질 때만 명시적으로 추가한다.

---

# 7. 요청 단위 memoization

RSC에서 동일 요청 안에 여러 컴포넌트가 context를 사용할 수 있다.

이 경우 React `cache()`를 사용해 동일 요청 내 중복 조회를 줄일 수 있다.

```ts
export const getRequestContext = cache(async () => {
  const session = await auth();

  if (!session?.user?.id) {
    return guestContext;
  }

  return buildUserContext(session.user.id);
});
```

이 cache는 global authorization cache가 아니다.

목적은 동일 요청의 중복 계산 제거다.

구현 시 현재 사용자 활성 상태와 role을 필요한 최소 projection과 적은 round-trip으로 읽는다.

```text
React cache()
= 동일 요청 내 중복 제거

DB query shape 최적화
= request 최초 context 구성 비용 절감
```

둘은 다른 문제다.

---

# 8. CASL을 인가의 공통 어휘로 사용한다

우리 프로젝트가 직접 다음과 같은 permission helper 집합을 확장해 가지 않는다.

```text
canUpdateSong()
canPublishSong()
canDeleteSong()
canEditTranslation()
assertCanUpdateSong()
assertCanPublishSong()
...
```

대신 CASL의 기본 어휘를 사용한다.

```text
ability
can
cannot
action
subject
```

예:

```ts
ability.can('update', song);
ability.cannot('publish', song);
```

이는 프로젝트 전용 permission framework를 만드는 것보다 어휘 비용이 낮다.

---

# 9. 정책 정의는 TypeScript 코드에 둔다

v1에서는 정책을 DB JSON으로 저장하지 않는다.

정책은 `buildAbilityRules()`에서 정의한다.

개념 예:

```ts
export function buildAbilityRules(
  ctx: AuthorizationFacts,
) {
  const { can, cannot, rules } =
    new AbilityBuilder(createMongoAbility);

  can('read', 'Song', {
    status: 'published',
  });

  if (ctx.role) {
    can('create', 'Contribution');
    can('create', 'DiscussionThread');
    can('create', 'DiscussionComment');
    can('create', 'Report');
  }

  if (ctx.role === 'REVIEWER') {
    can(['resolve', 'reject'], 'DiscussionThread');
  }

  if (ctx.role === 'ADMIN') {
    can('manage', 'all');
  }

  return rules;
}
```

이 함수는 기존 계정 정책을 정의한다. P12의 사용자 정의 역할에 위 예시의 `manage all`을 상속하지 않는다.

---

# 10. CASL Ability 생성

서버에서는 request context를 기반으로 ability를 생성한다.

```ts
export function buildAbility(
  ctx: AuthorizationFacts,
) {
  return createMongoAbility(
    buildAbilityRules(ctx),
  );
}
```

`getRequestContext()`는 최종적으로 `user + ability` shape를 반환한다. Service는 role 저장 구조를
직접 알 필요가 없다.

---

# 11. Service가 실제 security boundary다

Route Handler나 Proxy만 검사하고 끝내지 않는다.

실제 use case 내부에서 resource를 조회한 후 CASL로 권한을 검사한다.

```ts
export async function updateSong(
  ctx: RequestContext,
  input: UpdateSongInput,
) {
  requireUser(ctx);

  const song = await findSongForUpdate(input.id);

  if (!song) {
    throw new AppError('SONG_NOT_FOUND');
  }

  if (
    ctx.ability.cannot(
      'update',
      subject('Song', toSongAuthSubject(song)),
    )
  ) {
    throw new AppError('FORBIDDEN');
  }

  // update
}
```

인가 판단은 use case의 일부다.

---

# 12. requireUser()는 유지한다

CASL은 authorization을 담당하지만 authentication 부재 자체를 표현하는 작은 helper는 여전히 유용하다.

```ts
export function requireUser(
  ctx: RequestContext,
): asserts ctx is AuthenticatedRequestContext {
  if (!ctx.user) {
    throw new AppError('UNAUTHENTICATED');
  }
}
```

이것은 NestJS Guard framework가 아니다.

단순한 assertion helper다.

---

# 13. requireRole()은 기본 패턴으로 두지 않는다

CASL을 사용한다면 role별 helper를 다시 늘리지 않는다.

기본적으로:

```ts
ctx.ability.can('manage', 'User')
```

또는 실제 subject/action 조합을 사용한다.

Role은 정책을 만드는 입력 데이터일 뿐, service가 직접 알아야 하는 application vocabulary가 되지 않도록 한다.

예외적으로 아주 단순한 bootstrap/운영 코드에서 role 자체를 확인해야 할 필요가 실제 생기면 사용할 수 있지만 기본 패턴은 아니다.

---

# 14. Resource-level authorization

실제 resource 상태가 필요한 권한은 resource를 조회한 뒤 검사한다.

예를 들어 Comment 작성자 본인인가, Revision이 freeze됐는가 같은 실제 resource 상태는 resource를
조회한 뒤 정책용 subject로 변환해 판단한다. 수정 허용 시간 같은 business rule은 Service가 별도로
검증한다.

```ts
if (
  ctx.ability.cannot(
    'update',
    subject('Song', songAuthView),
  )
) {
  throw new AppError('FORBIDDEN');
}
```

---

# 15. Authorization subject는 외부/정책용 shape를 사용한다

CASL 조건이 평가하는 subject shape를 명확히 한다.

DB row 전체를 그대로 CASL에 넘기는 것을 기본값으로 하지 않는다.

예:

```ts
type SongAuthSubject = {
  id: string;
  albumId: string;
  status: SongStatus;
};
```

```ts
function toSongAuthSubject(
  song: SongRow,
): SongAuthSubject {
  return {
    id: song.publicId,
    albumId: song.album.publicId,
    status: song.status,
  };
}
```

정책이 persistence 내부 id에 종속되지 않게 한다.

---

# 16. FE에서도 동일한 CASL rules를 사용한다

FE가 다음처럼 서버 정책을 직접 복제하지 않는다.

```ts
role === 'REVIEWER' &&
thread.status === 'OPEN'
```

대신 현재 사용자의 CASL rules를 서버에서 전달받아 Ability를 만든다.

v1 schema는 DOMAIN_SPECIFICATION의 단일 `USER/REVIEWER/ADMIN` role을 사용한다.

개념적으로:

```text
GET /api/me/permissions
        ↓
CASL rules
        ↓
createMongoAbility(rules)
        ↓
AbilityProvider
```

---

# 17. FE Permission Contract

예:

```json
{
  "rules": [
    {
      "action": "read",
      "subject": "Song",
      "conditions": {
        "status": "published"
      }
    },
    {
      "action": "update",
      "subject": "Song",
      "conditions": {
        "albumId": {
          "$in": ["album-a", "album-b"]
        },
        "status": {
          "$in": ["draft", "in_review"]
        }
      }
    }
  ]
}
```

클라이언트:

```ts
const ability = createMongoAbility(rules);
```

CASL rules를 client에 전달하면 조건에 포함된 Account id나 resource 식별자 같은 일부
authorization facts도 client에서 관찰 가능하다.

이는 v1에서 의도적으로 수용하는 trade-off다.

```text
rules에 포함해도 되는 것
= UI 권한 계산에 필요한 non-secret authorization facts

포함하면 안 되는 것
= secret
= credential
= 내부 보안 판단에만 필요한 민감 정보
```

Client rules는 UX를 위한 것이며 숨겨야만 안전한 정보를 policy condition에 넣지 않는다.

이후:

```ts
ability.can(
  'update',
  subject('Song', song),
);
```

으로 UI 권한을 계산한다.

---

# 18. Capability DTO는 기본적으로 사용하지 않는다

CASL을 사용하므로 각 DTO마다 다음 값을 서버에서 계산해 붙이는 방식을 기본값으로 하지 않는다.

```json
{
  "capabilities": {
    "update": true,
    "publish": false
  }
}
```

대신:

```text
resource DTO
+
current user's CASL rules
```

를 FE가 조합하여 capability를 계산한다.

장점:

```text
resource 목록마다 capability 필드 생성 불필요
permission N+1 계산 불필요
서버/FE가 같은 CASL vocabulary 사용
```

특정 API에서 명시적 capability snapshot이 더 적합한 요구가 생기면 예외적으로 사용할 수 있다.

---

# 19. FE authorization은 UX일 뿐이다

FE의 `ability.can()` 결과는 보안 경계가 아니다.

예:

```tsx
<Button
  disabled={
    ability.cannot(
      'publish',
      subject('Song', song),
    )
  }
>
  Publish
</Button>
```

실제 mutation 요청이 들어오면 서버 service는 다시 동일 권한을 평가한다.

```text
FE CASL
= UX

Server CASL
= security boundary
```

서버가 항상 이긴다.

---

# 20. Rule 전달과 사용자별 캐시

CASL rules는 사용자마다 다를 수 있다.

따라서:

```text
/api/me/permissions
```

응답은 사용자 context에 종속된다.

public/shared cache 대상으로 취급하지 않는다.

TanStack Query에서는 현재 로그인 사용자 권한 상태로 관리한다.

로그인/로그아웃/권한 변경 시 invalidate되어야 한다.

---

# 21. 권한 변경 반영

v1에서는 DB의 role이나 Account 활성 상태가 변경되면 서버 다음 요청부터 새 ability가 만들어진다.

FE는 즉시 최신 상태가 아닐 수 있다.

초기 전략:

```text
permissions query
staleTime 설정
window focus refetch
로그인/로그아웃 시 invalidate
403 수신 시 permissions invalidate
```

이 정도로 충분히 시작한다.

정책 version header나 release version 시스템은 v1에서 만들지 않는다.

---

# 22. 403 self-healing

FE가 오래된 rules를 가지고 있어 UI에서 허용했다고 해도 서버가 최종 판단한다.

흐름:

```text
FE ability.can() → true
        ↓
mutation
        ↓
Server ability.cannot() → true
        ↓
403 FORBIDDEN
        ↓
permissions query invalidate
        ↓
최신 rules refetch
        ↓
UI 수렴
```

이것이 FE/BE authorization mismatch의 기본 복구 방식이다.

---

# 23. 인증/인가 실패와 AppError

Authentication failure:

```ts
throw new AppError('UNAUTHENTICATED');
```

Authorization failure:

```ts
throw new AppError('FORBIDDEN');
```

API/Error Architecture에서:

```text
UNAUTHENTICATED → HTTP 401
FORBIDDEN       → HTTP 403
```

로 번역한다.

CASL이 HTTP status를 알 필요는 없다.

---

# 24. RSC에서 동일한 ability를 사용한다

Route Handler와 RSC는 같은 `getRequestContext()`와 Ability 생성 경로를 사용한다.

```text
Client
→ Route Handler
→ getRequestContext()
→ Service

RSC
→ getRequestContext()
→ Service
```

RSC에서도 필요하면:

```ts
ctx.ability.can(...)
```

으로 UI entry gating을 할 수 있다.

하지만 실제 mutation/read protection은 service에서 다시 수행한다.

---

# 25. Proxy는 보안 경계가 아니다

`proxy.ts`는 UX용 optimistic routing check 정도만 담당한다.

예:

```text
/admin/*
→ session이 없으면 login redirect
```

Proxy를 통과했다는 이유로 service의 인증/인가 확인을 생략하지 않는다.

---

# 26. 로그인 실패는 Auth.js contract에 맡긴다

> 구 인증 호환 경로에 한정한다. 전환 후의 로그인과 권한 재검사는 §4.1 및 §30.1을 따른다.

Credentials 로그인 실패는 일반 application API error protocol에 억지로 통합하지 않는다.

```text
Auth.js sign-in protocol
≠
application API error protocol
```

UI에서는 필요한 사용자 의미로 번역한다.

---

# 27. CSRF

초기에는 별도 커스텀 CSRF framework를 만들지 않는다.

기본 전제:

```text
Auth.js session cookie
same-origin Next.js Route Handler
```

실제 구현 단계에서 다음을 검증한다.

```text
Auth.js cookie 설정
SameSite
Secure
HttpOnly
mutation request Origin 검증 필요성
```

필요하면 작은 Origin validation helper를 추가한다.

---

# 28. JWT session과 권한 회수

JWT에 authorization state를 넣지 않으므로 role 변경은 다음 요청부터 반영 가능하다.

사용자가 disabled/deleted 상태라면 `getRequestContext()`가 정상 authenticated context를 만들지 않도록 한다.

---

# 29. Session revocation은 YAGNI

v1에서는 아래 세션 관리 기능을 기본 구현하지 않는다. §4.3의 제한된 operator 연결 회수는
사용자 승인에 따른 명시적 예외다. Console 전체 회수용 MFA version은
§4.1의 확정된 예외이며, Domain AUTH-004~006의 전체 Session 회수 요구를 없애지 않는다.

```text
device별 session 관리
session 목록
특정 session revoke
session family
refresh rotation
sessionVersion
```

실제 요구가 생기면 재검토한다.

---

# 30. Authorization storage

DB에는 정책 자체가 아니라 authorization facts만 저장한다.

M5 v1의 저장 구조는 다음 사실만 포함한다.

```text
account.role = USER | REVIEWER | ADMIN
account.status
```

Guest는 Account role이 아니라 인증되지 않은 RequestContext다. album/locale assignment와 복수 role은
현재 DOMAIN_SPECIFICATION의 권한 모델이 아니므로 만들지 않는다. 이 문서의 조건부 CASL 예시는
CASL 표현력을 설명할 뿐 제품 role/permission을 추가하는 근거가 아니다. scoped permission이 실제
요구가 되면 DOMAIN_SPECIFICATION을 먼저 개정하고 schema/rules/test를 함께 변경한다. 구체 identity
schema의 이전 경위는 [M5 기록](../archive/FOUNDATIONS.md), 전환 후 저장과 검증은 §4.1과 §30.1을 참조한다.

---

## 30.1 P12 Console 역할 위임 (v1.13, 2026-12-13)

[Domain §4.5](../domain/DOMAIN_SPECIFICATION.md#45-p12-console-역할과-권한-2026-12-13)에 따라
운영자가 기존 권한 조합을 바꿀 수 있게 한다. §5와 §30의 단일 Account 역할은 전환 전 기준이다.

- Better Auth Organization의 멤버십과 Dynamic Access Control이 사용자 정의 역할의 배정과
  리소스별 행동 목록을 소유한다. 시스템 역할은 서버에서 검증한 멤버십으로만 구분한다.
  클라이언트의 역할 문자열이나 플러그인의 기본 관리자 권한으로 승격할 수 없다.
- 서버가 매 요청 지정 조직의 활성 멤버십·MFA와 최신 권한을 확인한다. 업무 서비스는 기존
  RequestContext의 CASL Ability를 사용한다. JWT나 클라이언트의 정적 역할 검사를 권한 원본으로 쓰지 않는다.
- 사용자 정의 역할에는 코드에 등록된 위임 가능 쌍만 허용한다. 누락되거나 잘못된 권한 묶음은
  전체 거부한다. 조건과 필드 제한은 서버가 부여한다. DB에 CASL 규칙이나 조건식을 저장하지 않는다.
- 캐러셀의 `HomeCarousel`에 `read`, `update`, `upload`를 위임한다. `update`는 초안 저장에
  한정하며 `upload`와 함께 각각 `read`를 전제로 한다. `publish`, `unpublish`는 위임하지 않는다.
- v1.15 (2026-12-15, #500)에서 §4.1.1 설정이 있는 로컬 Console의 메뉴·페이지·API가 같은 권한을 쓴다.
  조직의 최초 등록 증명과 `super_admin` 멤버십을 함께 확인해야 `manage:all`을 부여한다.
  기본 Auth.js 경로와 P12 규칙은 합치지 않는다. 운영 전환은 #502에서 별도 승인한다.
- `WaveformSource`의 `read`와 `register`는 함께 위임한다. §4.3의 CLI 승인과 토큰 사용에만
  적용한다. 슈퍼관리자가 승인해도 bearer에는 이 두 권한만 부여한다. 기존 곡 식별은 Operator 전용 API로 제한한다.
- `0020_operator_console_session`에서 기기 코드 발급 시 조직을 기록하고 승인 시 Console 세션에 연결한다.
  기존 Auth.js 연결은 두 값이 모두 비어 있다. 모드가 다르면 교환과 사용을 거부한다.
  승인과 역할 변경은 같은 조직 행을 잠근다. 토큰 교환과 사용 시 승인 세션 만료·계정·조직·MFA·최신 역할을 다시 확인한다.
  세션 삭제는 연결도 삭제한다. 역할 교체·회수와 파형 권한 제거는 교환 전 승인까지 감사 기록과 같은 트랜잭션에서 삭제한다.

#### 권한 정의와 집행 (2026-12-20, #515)

- `contracts/authorization`의 `PERMISSION_MATRIX`가 위임 가능한 행동과 필수 조합을 정의한다.
  역할 입력·조회와 저장된 JSON은 같은 Zod 계약을 쓴다. 관리 감사의 신규 행동은
  `리소스:행동`으로 기록하고 과거 캐러셀 행동과 파형 표시는 당시 의미로 읽는다.
- 인증을 마친 서버가 요청마다 구성한 Ability를 `@oioi-bwg/authorization`의 도메인별 순수
  함수에 전달한다. 화면은 같은 함수 또는 서버가 계산한 표시값을 쓴다. 서비스는 대상과
  변경 필드를 대조한 뒤에만 부작용을 실행한다. CLI 발급 범위는 별도로 고정한다.
- Console의 `/api/auth/ability`는 현재 계정 ID(비로그인 시 null)와 규칙만 반환한다.
  로그인 전환, 탭 복귀와 401·403에 권한을 다시 확인한다. 계정 또는 규칙 변경, P12 세션 종료 시
  화면과 계정별 Query 캐시를 폐기한다. 기존 Auth.js 편집 화면의 동일 계정 재인증은 초안을 유지한다.

---

# 31. v1에서 만들지 않는 Policy System

다음은 도입하지 않는다.

```text
policies table
policy_releases table
policy version
DB rule JSON editor
condition placeholder substitution
동적 rule release
위임 허용 범위·조건식의 무배포 변경
자체 query-filter compiler
자체 permission DSL
```

CASL 채택과 DB policy engine 채택은 별개의 결정이다.

---

# 32. CASL의 역할 범위

채택:

```text
@casl/ability
@casl/react

AbilityBuilder
createMongoAbility
ability.can()
ability.cannot()
subject()
React AbilityProvider / useAbility / Can
```

미채택:

```text
DB-driven policy engine
custom policy lifecycle
policy release/version framework
프로젝트 전용 authorization DSL
```

---

# 33. DB query filtering은 별도 문제로 본다

CASL을 도입했다고 해서 목록 조회 SQL filtering까지 처음부터 자동화하지 않는다.

초기에는 각 query/use case에서 명시적으로 필요한 조건을 적용한다.

예를 들어 공개 목록은 공개 상태를, 관리자 목록은 DOMAIN_SPECIFICATION의 role과 resource 상태를
명시적인 repository/service 조건으로 적용한다.

CASL rules → Drizzle SQL 자동 변환기를 직접 만들지 않는다.

실제 반복과 복잡도가 충분히 커질 때 검증된 접근을 다시 검토한다.

---

# 34. 서버 폴더 구조

초기 기준:

```text
src/server/
├─ db/
│
├─ auth/
│  ├─ get-request-context.ts
│  └─ require-user.ts
│
├─ authz/
│  ├─ ability.ts
│  ├─ rules.ts
│  ├─ subjects/
│  │  ├─ song.ts
│  │  ├─ album.ts
│  │  └─ translation.ts
│  └─ types.ts
│
├─ services/
│
├─ errors/
│
└─ http/
```

폴더는 실제 파일 수에 따라 더 평평하게 시작해도 된다.

빈 디렉터리를 미리 만들지 않는다.

---

# 35. Shared authorization code

서버와 FE가 모두 알아야 하는 것은 CASL rule/subject의 공용 계약이다.

필요하면 다음을 `shared`에 둔다.

```text
src/shared/authz/
├─ ability.ts
├─ types.ts
└─ subjects.ts
```

단 DB 조회나 사용자 context 생성 코드는 절대 `shared`로 보내지 않는다.

```text
shared/authz
= serializable rule / ability vocabulary

server/authz
= 현재 사용자 facts → rules 생성
```

구조는 실제 구현 시 circular dependency와 client bundle 유입을 확인하며 조정한다.

---

# 36. 테스트 전략

## Rule generation

```text
guest
user
reviewer
admin
```

각 context에서 예상 CASL rule이 생성되는지 테스트한다.

## Ability decision

대표 resource fixture를 사용한다.

```text
user + contribution create → true
user + thread resolve → false
reviewer + thread resolve → true
admin + any song → manage true
```

## Service

```text
unauthenticated → UNAUTHENTICATED
ability denied → FORBIDDEN
ability allowed → success
```

## HTTP contract

```text
UNAUTHENTICATED → 401
FORBIDDEN → 403
```

## FE

CASL 자체를 다시 테스트하지 않는다.

우리 rule hydration과 대표 UI gating만 테스트한다.

---

# 37. CASL / Dynamic Policy 재검토 신호

현재 TypeScript rule 정의로 감당하기 어려운 상황이 실제로 생기면 재검토한다.

```text
운영자가 코드 배포 없이 정책을 바꿔야 한다
고객/조직별 커스텀 정책이 생긴다
정책 rule 수와 조합이 급격히 증가한다
정책 변경 이력/승인/rollback이 제품 요구가 된다
```

그 시점에 DB policy storage와 release/version을 다시 설계한다.

현재는 만들지 않는다.

---

# 38. 최종 헌법

1. 인증과 인가는 분리한다.
2. Auth.js는 identity/session만 담당한다.
3. JWT에는 최소 identity만 저장한다.
4. role 같은 mutable authorization facts는 DB가 SSOT다.
5. authorization policy는 TypeScript 코드에서 정의한다.
6. CASL을 서버와 FE의 공통 authorization vocabulary로 사용한다.
7. `buildAbilityRules()`가 v1 정책 정의의 SSOT다.
8. 서버는 request마다 현재 DB facts를 기반으로 Ability를 구성한다.
9. Service가 실제 security boundary다.
10. resource-level authorization은 resource 조회 후 `ability.can/cannot`으로 검사한다.
11. authentication 부재는 `requireUser()`로 표현한다.
12. role-specific helper를 프로젝트 전용 permission API로 확장하지 않는다.
13. 자체 `canX/assertCanX` permission framework를 기본 패턴으로 만들지 않는다.
14. FE는 서버 authorization rule을 별도로 재구현하지 않는다.
15. FE는 서버가 제공한 CASL rules로 Ability를 생성한다.
16. FE의 Ability는 UX용이며 보안 경계가 아니다.
17. 서버는 모든 민감 작업에서 authorization을 다시 검사한다.
18. capability DTO는 기본 패턴으로 사용하지 않는다.
19. permissions/rules 응답은 사용자별 데이터로 취급한다.
20. 403 수신 시 FE permissions query를 invalidate해 self-healing 한다.
21. 인증 실패는 `UNAUTHENTICATED`, 인가 실패는 `FORBIDDEN` AppError로 표현한다.
22. Route Handler는 이를 401/403으로 번역한다.
23. RSC는 동일한 identity/ability 구조를 사용한다.
24. Proxy는 보안 경계가 아니다.
25. Auth.js 로그인 protocol과 일반 API error protocol을 억지로 합치지 않는다.
26. 자체 CSRF framework를 먼저 만들지 않는다.
27. CASL 채택과 DB policy engine 채택을 동일시하지 않는다.
28. v1에서는 DB policy table/release/version을 만들지 않는다.
29. CASL rules → Drizzle SQL compiler를 직접 만들지 않는다.
30. 실제 복잡도가 증가하면 검증된 확장 방식을 재검토한다.
31. Guard/Decorator/Metadata framework를 만들지 않는다.
32. 단단함은 framework 수가 아니라 정책 정의와 보안 경계의 일관성에서 얻는다.

---

# 39. 최종 흐름

```text
Auth.js
   ↓
user identity
   ↓
DB role
   ↓
getRequestContext()
   ↓
buildAbilityRules()
   ↓
CASL Ability
   ↓
Service
   ↓
ability.cannot(action, subject)?
   ├─ YES → AppError('FORBIDDEN')
   └─ NO  → use case 실행
```

FE:

```text
/api/me/permissions
   ↓
CASL rules
   ↓
AbilityProvider
   ↓
ability.can(action, subject)
   ↓
hide / disable / route UX
```

서버와 클라이언트는 동일한 CASL 어휘를 사용하지만, 보안 판단의 최종 권한은 항상 서버에 있다.
