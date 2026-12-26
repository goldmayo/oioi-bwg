---
title: "Testing Architecture"
document_id: "10"
version: "1.32"
status: "active"
authority: "architecture"
updated_at: "2026-12-12"
depends_on:
  - "01"
  - "02"
  - "03"
  - "04"
  - "05"
  - "06"
  - "07"
related:
  - "08"
  - "09"
  - "12"
tags:
  - "vitest"
  - "rtl"
  - "playwright"
  - "testing"
---

# oioi-bwg Testing Architecture v1.32

## 1. 목적

테스트의 목적은 구현 세부사항을 고정하는 것이 아니라
architecture boundary와 중요한 user behavior를 보호하는 것이다.

---

## 2. 기본 도구

기본 stack:

```text
Vitest
React Testing Library
Playwright
```

MSW는 client API contract normalization 테스트의 확정된 use case다. 05 §27의 정상 payload / 깨진 payload / error payload normalization을 MSW fixture로 검증한다. 그 외 HTTP mocking은 가치가 명확할 때만 사용한다.

2026-10-28 Domain §20.3의 Rust worker 선택에 따라 독립 waveform CLI는 Cargo fmt/test/Clippy와
release build로 검증한다. root pnpm 제품 task가 검사하지 않는 Rust source는 필수 `waveform ARM64`
CI job이 소유한다. 최종 실행 이미지로 합성 입력·실제 timeout·SIGTERM/SIGKILL·음원/프로세스 정리를
검증하고 기존 verify gate에 포함한다. 로컬 합성 검증을 실제 OCI/source 수용으로 대신하지 않는다.

---

## 3. Test Pyramid를 절대 규칙으로 삼지 않는다

테스트 종류는 코드의 성질에 맞춘다.

```text
pure lib
→ unit

service/business rule
→ unit or integration

repository
→ DB integration

component behavior
→ RTL

critical user flow
→ Playwright
```

---

## 3.1. 개별 테스트의 추가·생략 기준

2026-11-23 v1.30: AI가 구현을 그대로 재현하는 테스트를 늘리지 않도록, 기존 boundary·behavior
우선 원칙을 구체화한다. 참고: [Testing AI-Generated Code](https://www.robinwieruch.de/testing-ai-generated-code/).

- 구조·import 방향처럼 정적으로 판정할 수 있는 규칙은 기존 Oxlint·Steiger·architecture harness가
  소유한다. 새 규칙은 실제 코드의 위반·예외와 기존 타입/lint 보장을 먼저 조사한 뒤 추가한다.
- 개별 테스트는 코드가 소유하는 판단과 관찰 가능한 결과를 검증한다. 권한·상태별 분기, 부분 수정의
  필드 선택, DTO 변환·내부 필드 제외, 오류 재분류, 읽기 실패 후 쓰기 금지, 여러 쓰기의 순서·부분
  실패·원자성, mutation invalidation 대상이 우선 후보다. 도메인 기대값은 Domain 명세를 따른다.
- 단순 전달 코드의 개별 테스트는 같은 보장을 실제 적용되는 정적 검사와 공통 helper의 동작 테스트가
  이미 보호하고, 별도 판단이나 미검증 boundary 연결이 없을 때만 생략할 수 있다. 파일 수·코드 길이나
  공통 패턴과 닮았다는 이유만으로 생략하지 않는다.
- 인증 함수의 호출 여부와 실제 권한 거부는 다른 보장이다. 정적 검사만으로 인증·인가·Origin 거부,
  실패 후 부작용 차단, HTTP/serialization 계약, PostgreSQL 동작 테스트를 대체하지 않는다.
  대표 Route contract 검증(05 §27)과 Auth/Authz matrix(04 §36)는 유지한다.
- 기존 테스트를 축소·대체할 때는 각 assertion의 보장과 대체 검사 위치를 PR 본문에 대응시킨다.
  동등 이상의 보장이 확인되지 않은 assertion은 유지한다. 테스트 수나 coverage 감소 자체를 목표로
  삼지 않으며 library behavior·private implementation detail 재검증은 피한다.

---

## 4. Pure Logic

`lib`의 pure function은 가장 싸고 빠르게 unit test한다.

후보:

```text
parser
mapper
calculation
decision function
lyrics timing
progress calculation
```

---

## 5. Service Test

Service에서 보호할 것:

```text
business rule
authz decision
transaction scope
repository orchestration
expected AppError
```

Repository 구현 세부사항을 과도하게 mock하지 않는다.

---

## 6. Repository Test

Repository는 실제 PostgreSQL behavior와 SQL mapping을 검증하는 integration test가 가치가 높다. 구체 repository/transaction 검증 범위는 06 §42~43을 참조한다.

후보:

```text
constraint
join
ordering
transaction
unique conflict
mapping
```

---

## 7. Contract Test

05 §27의 contract test 원칙을 따른다.

특히:

```text
request schema
response schema
error response schema
pagination schema
```

DB row shape를 contract test로 착각하지 않는다.

---

## 8. Auth/Authz Test

04 §36의 Auth/Authz test matrix를 따른다.

후보:

```text
anonymous
authenticated
role
assignment
album access
locale access
disabled user
stale permission
```

CASL rule builder는 table-driven test 후보가 된다.

---

## 9. Component Test

RTL에서는 사용자 관점 behavior를 검증한다.

```text
보인다
입력한다
클릭한다
에러가 보인다
disabled 된다
submit 된다
```

implementation detail state를 직접 assert하지 않는다.

---

## 10. Form Test

08과 연결한다.

검증 후보:

```text
default value
validation
field error
dirty state
submit mapping
server field error mapping
```

RHF 자체를 다시 테스트하지 않는다.

---

## 11. Query Test

TanStack Query library 자체를 테스트하지 않는다.

우리 코드가 소유하는 것만 검증한다.

```text
query key
query fn contract
mutation invalidation target
error mapping
```

---

## 12. E2E

Playwright는 critical flow에 집중한다.

후보:

```text
로그인
공개 곡 조회
관리 곡 편집
publish
권한 거부
critical navigation
```

모든 화면 조합을 E2E로 덮지 않는다.

---


## 12.1. Playwright 실행 전제

E2E는 deterministic test identity와 seed data를 전제로 한다.

최소 fixture:

```text
anonymous
normal authenticated user
authorized editor/admin
forbidden user
published resource
editable draft resource
```

login flow 자체를 검증하는 test를 제외하면
각 test가 UI login을 prerequisite로 반복하지 않는다.

Target은 production-like Next standalone + PostgreSQL 조합을 우선한다.

관리자 전체 사용자 흐름(`pnpm test:integration:admin`, 로컬은
`pnpm test:integration:admin:local`)은 필요 시 명시적으로 실행하는 E2E다.
일반 PR·push·Promotion의 자동 CI 및 required `verify`에는 포함하지 않는다.
실행하지 않은 관리자 E2E를 자동 검증 통과로 기록하지 않는다.

구체 CI orchestration은 12가 소유한다.

---

## 13. Snapshot Test

기본적으로 지양한다.

큰 JSX snapshot은 변경 노이즈가 크고 의미가 약하다.

작고 안정적인 serialization output에만 제한적으로 고려한다.

---

## 14. Mock 원칙

Mock은 boundary를 격리하기 위한 도구다.

모든 dependency를 mock해서 실제 integration risk를 숨기지 않는다.

특히 DB behavior와 authz는 실제 integration test의 가치가 높다.

Client API contract 테스트는 실제 HTTP client와 response parser를 유지하고 MSW로 네트워크
응답만 대체한다. 정상·깨진 성공 payload와 오류 응답의 normalization을 확인하며, 해당 adapter가
소유하는 URL 인코딩·요청 취소 등은 실제 요청에서 검증한다. 이는 Route Handler·DB 통합 검증을
대체하지 않는다.

MSW의 미등록 요청은 오류로 처리해 실제 네트워크로 빠져나가지 않게 하고, 테스트 사이 handler를
초기화하며 종료 시 interceptor를 해제한다. mock resolver의 예기치 않은 실패를 의도한 API 오류
시나리오로 취급하지 않는다. 반복 setup은 실제 중복이 확인된 범위에서 작은 fixture/helper로
추출하며, 모든 파일을 위한 범용 harness나 파일명 기반의 숨은 전역 mock을 기본으로 만들지 않는다.

---


## 15. Test DB

Repository/integration test는 실제 PostgreSQL 17 기반 test database를 사용한다.

```text
CI / local test
→ isolated PostgreSQL test database
→ migration/schema 적용
→ deterministic fixture seed
→ test 실행
→ cleanup
```

SQLite/in-memory fake로 PostgreSQL behavior를 대체하지 않는다.

구체 CI lifecycle은 12가 소유한다.

---


## 16. Fixtures / Builders

fixture가 반복될 때 작은 builder를 사용할 수 있다.

하지만 자체 testing framework를 만들지 않는다.

---

## 17. CI Gate

2026-12-07 사용자 결정으로 최종 로컬 검증의 소유자는 pre-push의 `pnpm verify --reuse`다.
개발 중 필요한 검사 외에 수동 검증 묶음 → commit → push마다 동일한 전체 로컬 명령을 반복하지 않는다.
`pnpm verify`는 worktree Git 디렉터리에 입력 digest와 성공 여부만 저장하고 같은 worktree의 세션과 hook이 공유한다.
기준 merge-base/ref, 검사 명령, 전체 tracked/미추적 비무시 파일과 로컬 환경 파일, 환경·Node/pnpm·설치 메타데이터가
같을 때만 성공을 재사용한다. 커밋 ID 자체는 키가 아니며 파일 내용이 바뀌면 재검사한다.
실패·손상·입력 확인 불가에는 재사용하지 않고, 검사 중 입력이 바뀌면 성공 기록을 남기지 않고 중단한다.
동시 로컬 실행은 worktree 잠금으로 직렬화한다. `--force`는 영향 범위를 유지한 강제 재현이며 `--dry-run`은 기록을 바꾸지 않는다.
CI는 로컬 성공 기록을 읽거나 쓰지 않고 기존 필수 검증을 실행한다.
앱 type-check/lint의 Turbo 입력에서 CSS·public 정적 자산·Markdown만 제외한다. 소스·설정·의존성 입력과
build/test/transit의 정적 자산 입력은 유지한다. 최종 작업은 최초부터 Ready PR로 생성해 불필요한 Draft→Ready CI를 피한다.

2026-11-02 사용자 결정으로 로컬 반복 검증과 통합 CI를 분리한다.

- 로컬 `pnpm verify`와 feature push hook은 merge-base 이후의 변경·미커밋·신규 파일을 기준으로
  Turbo affected 프로젝트의 type-check/lint와 Vitest `--changed` 관련 테스트를 실행한다.
  삭제 파일도 영향 판정에 포함하며 포맷 검사만 실제 존재하는 변경 파일에 한정한다.
- TypeScript는 영향받는 프로젝트의 전체 타입 관계를 증분 캐시로 검사한다. 개별 변경 파일만
  `tsc`에 전달하지 않는다. Oxlint를 포함한 Turbo의 입력별 task cache를 사용한다.
- 공용 설정·manifest·저장소 도구 변경이면 repo 검사도 포함한다. 앱 소스 변경의 의존성 검사는
  선택된 workspace의 source/config graph를 대상으로 하고, 공용 입력 변경은 전체 graph를 검사한다.
- 2026-11-03 보완: 단순 Root 운영 스크립트 수정은 변경 파일 lint·관련 ops 테스트와 필요한 Root 타입
  프로그램만 검사한다. Turbo가 Root 변경을 전체 workspace로 반환해도 제품 검사로 확대하지 않는다.
  제품 변경은 해당 workspace와 Turbo dependents selector를 `--affected`와 교차해 선택한다.
  Root 문서·운영 스크립트가 함께 바뀌어도 무관한 앱을 선택하지 않으며 자체 의존 그래프를 만들지 않는다.
  전체 repo 검사는 Root 공용 task/의존성/타입·lint 설정 및 저장소 도구 변경에 한정한다.
  로컬 harness는 직접 수정한 테스트 파일만 실행하고 전체 architecture harness는 CI·명시적 검증이 소유한다.
  문서 시안의 이미지·HTML·폰트·JSON·텍스트 파일은 로컬 코드 검증 대상에서 제외한다.
- 로컬 기본 경로에서 build·DB 통합·ARM64·인프라 검사를 반복하지 않는다. 변경 위험 때문에
  추가 검증이 필요하면 해당 workspace·흐름을 명시해 실행하고 결과를 PR에 기록한다.
- 2026-12-12 검증 시간 최적화로 11월 3일의 Draft 중복 실행을 종료한다. Draft에서는 설치·검증 계획·
  Turbo 경계만 확인한다. 필수 `verify`는 Runbook §21의 Ready 범위로 별도 실행한다.
- 숨김 디렉터리 경로에 따라 Vitest의 파일 매칭이 달라지지 않도록 package.json과 Vite·Vitest 설정 변경 시
  대상 프로젝트 테스트에서 `--changed`를 제외한다. 일반 소스 변경은 관련 테스트만 실행한다.
- 단일 Web/Console 앱에 실행 의존성만 추가되고 Turbo 영향도 해당 앱뿐일 때 기존 잠금 항목과 다른
  workspace·루트·설정이 유지되면 앱 타입·린트·전체 테스트를 Turbo가 함께 실행하고 해당 경계와 포맷을
  확인한다. 기존 패키지의 폐기 안내 문구 변경은 허용한다. 판정 불가·공용 변경은 저장소 검사도 유지한다.
- `pnpm verify:full`은 로컬 전체 코드 검사와 빌드다. 별도 DB·브라우저·인프라 검증까지 대체하지 않는다.
  CI의 전체 검사 entry에는 `--changed`를 넣지 않는다.
- 로컬 범위 판정 실패는 오류로 중단한다. 전체 검증을 암묵적으로 시작하지 않는다.

CI cache는 검증 범위를 줄이는 권한이 아니다. TypeScript·Oxlint의 입력 검증과 Turbo task hash가
일치하는 결과만 재사용한다. 관련 테스트 옵션도 task hash에 포함되므로 로컬 부분 실행을 CI 전체
테스트 성공으로 재사용하지 않는다. 변경 프로젝트·명령은 `pnpm verify --dry-run`으로 확인한다.

2026-11-03 품질 도구 전환: 현행 규칙을 전수 대조하고 실행기·파일 범위·severity·옵션을 명시해
Oxlint 하나로 검사한다. 차이가 있는 규칙과 커스텀 정책은 원본 JS rule을 같은 실행기에서 재사용한다.
ESLint 엔진을 별도 호출하거나 기존 설정을 병행하지 않는다. 원본 rule을 위한 라이브러리/peer는
실행기와 구분한다. TypeScript의 기존 `tsc` 프로그램은 native typed lint로 대체하지 않는다.

2026-12-11 사용자 결정: pre-commit 검사를 제거하고 push 시 기존 증분 `verify`로 검증한다.
이 결정은 2026-11-03의 staged 자동 fix/format 및 commit 검사 정책을 대체한다.
커밋 훅은 파일을 자동 수정하거나 lint-staged를 실행하지 않는다. 필요한 safe fix·포맷은 변경 범위에만 명시적으로 수행한다. suggestion/dangerous fix는 일괄 활성화하지 않으며 필수 CI는 유지한다.

공식 nearest nested config를 사용하고 공통 rules/preset만 공유한다. workspace별 최상위
settings로 앱의 Next·React·alias 경계를 정한다. npm JS plugin은 공식 `jsPlugins` alias로 직접
등록하고 로컬 project·Worker 및 core 원본 연결만 작은 plugin으로 유지한다. 설정을 가로채거나
전체 rule ID를 번역하는 자체 registry는 만들지 않는다. 예외는 `oxlint-disable*`로 통일하고
미사용 예외는 기존 `warn`으로 보고한다.

Oxfmt는 기존 Prettier 대상과 ignore를 유지하고 TOML을 추가하지 않는다. import/export 정렬과
package.json 재정렬은 맡기지 않는다. 로컬 변경 포맷과 전체 CI 포맷은 동일 설정을 사용한다.
공용 native preset·workspace 설정은 실제 lint task와 로컬 영향 판정의 입력에 포함하고,
포맷 설정 변경만으로 제품 build·DB·브라우저 검사를 로컬에서 확대하지 않는다.

일반 `main` PR의 전체 merge-base diff가 일반 파일 `.md` 변경뿐이면 기존처럼 무거운 검사를 생략한다.
scope와 필수 `verify`는 실행하고 모든 생략 job의 상태를 대조한다. 코드 혼합·일반 빈 diff·CI 판정 실패는 전체 검증이다.
2026-11-04 배포선 정책은 2026-11-03의 별도 이력 연결 절차를 정상 배포에서 대체한다.
일반 feature PR은 main strict·squash를 유지하고 Ready UI 영향 검증 또는 전체 CI를 요구하며, Promotion은 production loose·merge commit으로
진행한다. 발행 중 base가 바뀌면 중단하고, source/검증용 merge/실제 merge의 tree와 각 event의
base·source 부모를 대조한다.
한 번의 정책 전환 PR도 코드 변경을 포함하므로 전체 CI를 통과해야 한다. 과거 `history` 검증 근거의
조회·검증 호환은 보존하며 새 코드나 build cache를 검증 성공으로 간주하지 않는다.
자세한 전환·수용·거절 조건은 Runbook §21을 따른다.
Promotion은 main 병합 당시의 동일 source/tree와 재판정한 범위의 job·verify를 확인해 코드 검증을 재사용한다.
Ready UI 범위는 Runbook §21을 따르며 증분 검사와 앱 build/browser smoke 성공을 모두 요구한다.
인증·DB·공용 설정·미분류 변경은 전체 검증하고 정기 전체 검증을 연결한 뒤 전환한다.
main의 일반 Markdown-only 예외는 실제 Git diff를 다시 판정해야 한다. 근거 누락·불일치·실패·부분 검증은
재사용하지 않고 중단한다. Promotion에서는 코드 검사를 반복하지 않으며 배포 설정·최종 이미지 조합·digest·
기동 검증을 수행한다. [Runbook §21](12-deployment-migration-runbook.md#21-cicd)이 구체 조건을 소유한다.

`pnpm lint:deps`는 workspace별 TS alias·package exports를 해석한 source/config/test graph와
Turbo boundaries를 검사한다. CI·전체 lint는 같은 entry를 실행하며 로컬 verify·push hook은 해당 entry의 workspace 범위를 선택한다.
packages의 앱 역참조·앱 간 참조·workspace 상대 경로 우회·미선언 내부 의존성·runtime의 tooling 참조와
실제 runtime 순환을 거절한다. type import로 끊기는 순환은 별도 경고로 드러낸다.
저장소 도구의 앱 source 참조는 tools/repository의 foundation HTTP 통합 테스트가 사용하는
Web response adapter 한 곳으로 제한한다. 이전 Root 테스트 경로나 인접 Tool 테스트에는 예외를 허용하지 않는다.
FSD/계층 규칙은 Oxlint의 프로젝트 규칙·Steiger가 계속 소유한다. 정적 해석 불가능한 계산형 dynamic import는
별도 runtime/build 검증 대상이며 Turbo boundaries의 실험적 검사만으로 경계 보장을 대체하지 않는다.

root의 내부 package 소비 검증은 tools/repository로 단계적으로 이관한다. workspace는
직접 사용하는 package·도구·타입 프로그램을 소유하며 root 명령은 같은 검증을 orchestrate한다.
기존 경로를 위한 root adapter는 tooling의 등록된 공개 entry만 참조한다. 이관 전후
harness/unit/ops/PG 수집 합집합·주 타입 소속·cwd 해석을 대조하고, 검사 entry를 먼저 제거하지 않는다.
Root는 내부 workspace 의존성을 선언하거나 제품 package를 직접 import하지 않는다. 등록된 Tool
공개 파일 adapter만 허용하며 manifest와 해석 graph 양쪽에서 회귀를 거절한다.
전체 Root orchestration은 제품 Turbo 검사에서 Tool을 제외하고 type-check:repo·lint:repo에서 Tool의
자체 검사를 항상 위임한다. 로컬은 위 영향 판정으로 필요한 repo 검사를 선택한다. --affected가 Root 파일 변경에서 Tool을 선택하지 않아도 같은 검사를
수행하며, 전체 검사에서 Tool을 중복 실행하지 않는다. Tool의 저장소 통합 검사는 cache하지 않는다.
제품 task의 cache는 root 내부 package source의 전역 결합을 제거한 뒤 소비 입력으로 검증한다.
affected 선택·hash 변화·실제 실행을 구분하고 필요한 무효화와 무관한 cache 보존을 함께 증명한다.

Web과 Console은 독립 FSD root에서 lint/type-check/unit/build를 실행한다.
양 앱의 `src/server`·`src/app/api` 단위 테스트는 파일별 `@vitest-environment node`로 Node 환경을
명시하며 DOM 초기화를 생략한다. UI·브라우저 hook 테스트는 기존 jsdom과 DOM setup을 유지한다.
환경 분리 때문에 테스트 수집·assertion·파일 격리를 제거하지 않는다.
각 앱의 alias와 테스트 include는 다른 앱의 소스·테스트를 읽지 않도록 해당 workspace가 소유한다.
Web·Console·server·contracts의 type-check는 소스와 자체 Node 설정 프로그램을 함께 실행한다.
Next·Oxlint·Vitest·Steiger 진입점은 해당 workspace의 tsconfig.config.json이 소유하며 앱 alias를
Node 프로그램에 주입하지 않는다. 앱 Sentry runtime 진입점은 앱 소스 프로그램에서 검사한다.
Relay·config는 기존 자체 프로그램을 유지한다. root는 root 설정·scripts·독립 ops 검사를 소유하고
내부 package를 직접 소비하는 통합 검사는 Tool이 소유한다.
root lint orchestration은 workspace lint와 repo lint를 나눠 실행하며 repo lint는 apps/packages/tools를
재검사하지 않는다. root와 workspace의 Oxlint 설정은 공통 preset을 사용하고 각 파일의 owner 설정을 자동 선택한다.
양 앱의 FSD 정책·해석 graph·검사 소속 회귀는 repository-tools의 architecture harness가 소유한다.
Root test:harness와 lint:deps는 Tool의 자체 명령을 통해 같은 검증을 실행한다.
기존 dependency CLI 파일도 등록된 Tool 공개 entry를 import하는 호환 진입점으로 유지한다.
운영 CLI의 package 소비 구현·정책은 Tool의 공개 operator entry가 소유한다. 기존 scripts 경로는
해당 entry를 재수출하며 local DB·파일 권한·OCI worker 검증 계약을 유지한다.
package를 소비하는 ops 테스트·MFA fixture는 Tool이 직접 의존성과 Node 테스트 타입 프로그램을
소유한다. Root ops entry는 양 위치의 기존 테스트 합집합을 수집하며 fixture의 기존 CLI 경로·격리 DB guard는 유지한다.
Tool 자체 type-check는 소스·설정과 테스트 프로그램을 함께 검사한다. Root 전체 type-check는 각 owner를
한 번 실행하고, type-check:tests는 Root와 Tool의 테스트 타입 검사를 함께 실행한다.
repo harness는 직접 앱 import와 source package·공통 설정의 필수 task 선택/hash 변화 및 무관 hash 보존을
함께 검사한다. TypeScript 프로그램이 실제로 읽는 공통 설정·preset도 type-check 입력에 포함돼야 한다.
제품 cache는 자체 workspace 기본 입력과 JIT source 전파를 유지하고 공통 config 입력을 build·타입·lint·unit
소비에 따라 분리한다. config의 전파 노드(transit 및 script 없는 build)는 manifest만 입력으로 사용한다.
CI·명시적 전체 검증의 Root 정책·통합 검사는 항상 실행하며 제품 hash에 전역 입력으로 섞지 않는다. Task 추가·설정 import 변경 시
입력 소속과 필수/무관 cache 회귀를 함께 갱신한다.
루트 설정과 운영·통합 테스트도 repo 진입점의 strict 타입 검사에 포함한다. 테스트 수집·실행 성공을
타입 검사 성공으로 취급하지 않는다. Node 테스트에는 앱 alias를 전역 적용하지 않으며 Web HTTP
adapter를 소비하는 테스트만 해당 앱의 타입 해석을 사용한다. harness는 추적 테스트의 검사 소속과
alias 격리를 확인한다. 추적된 모든 TS 테스트는 include로 결정한 주 타입 검사 소속을 정확히 하나
가지며, import에 따른 transitive 방문은 별도로 구분한다. Contracts 테스트도 package의 strict
프로그램에 포함하고 실제 테스트 안의 타입 오류 검출을 harness로 보호한다. CI·push hook은 동일한 repo 검사 진입점을 사용한다.
P04의 두 앱 로그인 회귀는 P06-E에서 Console 인증/관리와 Web 비로그인 조회/인증 거절로 전환한다.
Web은 로그인 화면·세션/권한 API·Credentials callback 부재와 기존 쿠키의 비사용을 검증한다.
Console의 MFA·인가 계약은 유지한다. 전체 관리자 E2E의 수동 실행 원칙은 §12.1을 따른다.
CI의 PostgreSQL fixture는 격리된 test DB에만 만들고 정리한다.
서버 repository/service 전용 DB 테스트는 packages/server/tests/integration과 서버 strict 타입
프로그램이 소유한다. 실제 실행은 root guarded runner와 직렬 Node project를 사용하며 일반 package
unit에는 수집하지 않는다. Web HTTP adapter를 검증하는 foundation과 operator CLI 통합은
Tool의 tests/integration이 소유하며 기존 Root guarded runner가 같은 직렬 PG project 합집합을 실행한다.
Tool은 Node 테스트와 Web HTTP 테스트의 타입 프로그램을 분리하고, 후자만 Web 소유 TS alias를 사용한다.
Root PG 자동 탐색 설정은 Tool 공개 project entry를 재수출한다.
수동 k6는 앱 import/테스트 환경 없는 외부 Web 검증 도구로 root에 유지하고 unit/일반 verify와 분리한다.
기존 target 식별자를 APP_ENV로 해석하거나 승인 없이 변경·호출하지 않는다.

독립 relay Worker는 자체 Node unit/type/lint workspace다. root unit·coverage와 Turbo가 동일한
테스트를 한 번씩 수집하며 browser/Web alias를 적용하지 않는다. 해당 unit을 root ops에서 중복 실행하지
않는다. `.mts` runtime도 coverage 대상에 포함한다. Wrangler dry-run 번들과 실제 배포·Slack 수신은
별도 증거이며 일반 검증은 외부 secret·전송을 요구하지 않는다.

최소 후보:

```text
typecheck
lint
unit/integration
critical Playwright
build
```

실행 시간과 신뢰도를 보고 단계별로 조정한다.

---

## 18. Coverage

coverage percentage를 품질의 SSOT로 삼지 않는다.

중요한 architecture boundary와 business rule coverage를 우선한다.

P12 변경은 다음 위험별로 검증한다. 권한이나 인증 경계가 바뀔 때 허용·거절·회수와 MFA 우회 방지,
개인정보 응답·로그가 바뀔 때 원문 미노출을 관련 Vitest 회귀 사례로 남긴다. 실제 관리자 로그인과
세션 전환을 바꾸면 격리된 로컬 DB에서 `pnpm test:integration:admin:local`로 확인한다.
승인·감사 변경은 PostgreSQL 통합 테스트로 동시 승인, 버전 충돌, 감사 기록 실패 시 롤백을 다룬다.
일반 push에 관리자 E2E·커버리지·부하 테스트를 일괄 추가하지 않는다. 성능 변경은 같은 입력·환경의
수행 시간과 검사 대상을 함께 비교한다. 운영 또는 스테이징을 자동 부하 테스트 대상으로 사용하지 않는다.

### Regression traceability

도메인 invariant와 critical workflow에는 `DOMAIN_SPECIFICATION.md`의 식별자(예: `INV-004`,
`AUTH-T001`)를 테스트 설명이나 별도 매핑에 남긴다. UI mockup 전용 id 체계를 새로 만들지는
않으며, 추적성은 테스트가 보호하는 규칙과 직접 연결될 때만 추가한다.

---

## 19. 금지 패턴

```text
line coverage 목표만 맞추기
library behavior 재테스트
거대한 snapshot
모든 dependency mock
E2E로 모든 조합 검증
private implementation detail assert
test-only architecture framework
```

---

## 20. 최종 원칙

1. Pure logic은 unit test한다.
2. Business rule은 Service에서 보호한다.
3. Persistence risk는 DB integration test로 보호한다.
4. Contract는 Zod boundary를 기준으로 테스트한다.
5. Authz rule은 명시적으로 테스트한다.
6. Component test는 사용자 behavior를 본다.
7. Critical journey만 E2E로 보호한다.
8. Library 자체를 다시 테스트하지 않는다.
9. Snapshot은 제한적으로 사용한다.
10. Mock은 integration risk를 숨기지 않게 사용한다.
11. Coverage 숫자보다 중요한 경계를 우선한다.
12. Testing framework를 새로 만들지 않는다.
