---
title: "Architecture Constitution"
document_id: "01"
version: "2.24"
status: "active"
authority: "constitution"
updated_at: "2026-11-04"
depends_on:
  - "00"
supersedes:
  - "01-v1"
tags:
  - "architecture"
  - "principles"
  - "nextjs"
  - "fsd"
  - "server"

---

# oioi-bwg Architecture Constitution v2.24

## 1. 목적

이 문서는 oioi-bwg 마이그레이션과 이후 개발에서 가장 높은 우선순위를 갖는 아키텍처 기준이다.

현재 Vinext 기반 애플리케이션을 Next.js 16 단일 스택으로 전환한다. 별도의 NestJS 서버를 두지 않으며, OCI Compute Instance 한 대에서 Next.js standalone 애플리케이션과 PostgreSQL을 운영한다.

이 문서의 목적은 세 가지다.

1. 마이그레이션 중 기술 선택이 흔들리지 않게 한다.
2. Next.js 위에 불필요한 자체 프레임워크를 만들지 않게 한다.
3. 코드가 커져도 FSD, 서버 경계, API 경계가 자연스럽게 확장되게 한다.

하위 architecture 문서가 이 문서와 충돌하면 하위 문서를 우선하지 않는다. 먼저 이 Constitution을 개정한 뒤 관련 문서를 함께 갱신한다.

---

## 2. 확정 스택

### Application

- Next.js 16 App Router
- React 19
- TypeScript
- Turbopack
- pnpm

### Frontend

- TanStack Query
- ky
- React Hook Form
- Zod
- nuqs
- shadcn/ui (Base UI 기반)
- Base UI
- Tailwind CSS

### Persistence

- PostgreSQL 17
- Drizzle ORM

### Quality / Observability

- Vitest
- React Testing Library
- Playwright: 핵심 사용자 플로우만
- Sentry
- GA4
- Oxlint
- Oxfmt
- Steiger

### Deployment

- GitHub Actions CI
- private OCI Container Registry(OCIR)와 manifest digest release identity
- GitHub Actions Promotion PR candidate와 OCI Compute Run Command 배포
- OCI Resource Manager 기반 Terraform state/plan/apply
- OCI Secret Management runtime secret SSOT
- OCI Monitoring / Logging / Notifications
- OCI Compute Instance
- 2 OCPU / 12 GB RAM / 100 GB disk
- Next.js `output: 'standalone'`
- Docker Compose
- Caddy
- PostgreSQL

### Runtime compatibility contract

지원 브라우저와 Node.js 범위는 구현 전에 프로젝트 runtime 문서에 명시한다.
지원 하한에서 파싱되지 않거나 동작이 달라지는 CSS/JS API를 무심코 도입하지 않는다.
새 플랫폼 기능은 최신 데스크톱에서 동작하는지만 보지 않고, 지원 하한 엔진의 실제 build/render
검증을 통과해야 한다. 특정 브라우저 버전이나 CSS 프레임워크 문법은 제품의 표출 기기와
배포 환경이 정해질 때 별도로 확정한다.

---

## 3. 이번 마이그레이션에서 하지 않는 것

다음은 이번 마이그레이션 범위에서 제외한다.

- NestJS 도입
- 별도 API 서버 도입
- Vinext 유지
- Vite 런타임 유지
- shadcn/ui 제거 또는 별도 UI 시스템으로의 전환
- Repository framework / interface hierarchy 도입
- DI container 도입
- Decorator 기반 서버 프레임워크 도입
- Result 패턴을 전체 API 표준으로 도입
- 라이브러리 API를 감싸는 범용 wrapper 양산

스타일링 시스템은 Base UI 기반 shadcn/ui + Tailwind CSS를 프로젝트 표준으로 사용한다.

---

## 4. 시스템 구조

```text
Browser
  |
  |-- RSC ----------------------> server service
  |
  `-- Client Component
        |
        `-- ky -> /api/* Route Handler -> server service
                                           |
                                           `-> Drizzle -> PostgreSQL

Infrastructure
feature PR -> main -> Promotion PR -> OCIR candidate -> production -> OCI Run Command -> OCI Compute
Internet -> Caddy -> Next standalone -> PostgreSQL
```

`main`은 migration 통합선이고 `production`은 OCI Development promotion/deployment 선이다.
일반 feature PR은 `main`에서 검증하며 배포하지 않는다. Promotion PR은 현재 source head의
ARM64 candidate를 게시·검증하고, merge 후 같은 immutable digest만 OCI Run Command로 배포한다.
GitHub는 최소 Run Command credential만 사용하며 runtime Vault secret/DB/SSH에는 접근하지 않는다.
OCIR tag immutability를 가정하지 않는다. source/merge tree 일치, 기록·권한·rollback은 12를 따른다.

Next.js는 화면 렌더링과 HTTP delivery를 담당한다.

서버 application logic은 Next.js Route Handler 자체에 작성하지 않고 공통 `packages/server/src` core에 격리한다.

RSC는 같은 프로세스 안의 service를 직접 호출한다. 서버 내부에서 자신의 `/api/*` endpoint를 HTTP로 다시 호출하지 않는다.

---

## 5. 최상위 디렉터리

P04부터 `apps/console`은 별도의 Next 프로세스인 관리자 앱이다. Web과 Console은
동일한 contracts/server 소스를 소비하지만 다른 앱의 파일을 직접 import하지 않는다.
각 앱의 FSD root와 request/session/HTTP adapter, 자동 탐색 설정은 해당 앱이 소유한다.
P06-E부터 관리 화면·API·upload Action은 Console만 제공한다. Web의 기존 관리 진입점은 제거하며,
Web은 회원가입·로그인 없는 공개 조회 전용이다. `/login`·Auth.js handler·세션/권한 API와
Web 인증 adapter를 두지 않는다. 인증·관리는 Console만 제공하며 04 §4.1을 따른다.
이전 일반 로그인 유지 전제는 사용자 범위 정정으로 폐기한다. 향후 회원 기능은 별도 요구로 추가한다.
E 코드의 운영 적용은 Console 운영 검증 완료 후 별도 Promotion으로 수행한다.
공용 domain/api-client package를 선생성하지 않는다. UI는 먼저 앱 내부에 두며, 실제 여러 consumer의
중복이 확인된 도메인 독립 UI만 private `packages/ui`의 명시적 export로 승격한다. 첫 승격은 Console
앨범·곡 관리 테이블이다. Data Table은 원본의 공식 15개 기능을 소비처가 compound UI로 조합할 수 있게
제공한다. 소비처는 정적 feature 집합·행 모델·표시 부품을 선택하며, 공용 UI 지원 범위를 첫 소비처의
정렬·페이지 이동으로 제한하지 않는다. 도메인 열·행동·권한·Query·폼·URL/영속화 정책은 앱이 소유한다.
UI package는 앱·server·contracts·Next runtime에 의존하지 않으며 빈 기반 package를 미리 만들지 않는다.

현재 Next 앱의 루트는 `apps/web`이다. 아래 구조와 active 문서의 `src/...` 경로는
별도 명시가 없으면 이 앱 루트를 기준으로 한다. 일반 사용자 route와 서버 boundary는 유지하고,
`/admin`·`/admin-login`·`/api/admin/*` 및 관리 upload Action은 Web에 두지 않는다.
저장소 루트에는 workspace 진입점, 기존 검증 도구, 운영 스크립트와 migration 이력을 유지한다.

공통 tooling preset과 factory·검사 구현은 private `packages/config`가 소유한다.
consumer는 명시적 package export와 workspace 개발 의존성을 사용한다. 자동 탐색 설정 entry는
각 root/app에 유지하며 env 해석·request/instrumentation adapter는 앱에 둔다. 앱과 공용 서버·계약의
runtime에서 tooling package를 import하지 않는다. package는 root harness/test 구현을 역으로
참조하지 않으며 harness가 package의 공개 경계를 검증한다.

저장소에서 내부 package를 소비하는 검증·설정 조합·operator 구현은 private
`tools/repository` workspace가 소유한다. 자체 package 의존성과 검사 명령을 가지며 config의
preset/factory와 server/contracts의 공개 export를 사용한다. 제품 runtime은 이 workspace를
소비하지 않는다. 저장소 통합 테스트의 앱 참조는 10의 명시적 HTTP adapter 예외만 허용한다.
root는 내부 workspace 의존성을 갖지 않는 orchestration 경계로 전환한다. 자동 탐색 설정과
기존 CLI 호환 entry만 tooling의 등록된 공개 파일을 명시적 상대 경로로 연결할 수 있다.
이는 root integration adapter의 제한적 예외이며 제품의 workspace 상대 경로 우회·사설 export
접근을 허용하지 않는다. 전환 중에는 실제 consumer와 검사 수집을 이관한 뒤 root 의존성을 제거한다.

기존 Sentry → Slack relay는 private `apps/sentry-slack-relay` workspace가 소유하는 독립 Cloudflare
Worker다. Web/Console·공통 서버·tooling runtime을 import하지 않으며 FSD나 Next build·OCI Promotion에
합치지 않는다. 자체 Node 타입/lint/unit 검사는 root 검증과 연결하고 수동 Wrangler 배포·secret은 별도로
유지한다. workspace 경로 이관은 실제 Worker 배포나 외부 전송을 뜻하지 않는다. Cloudflare 앱 runtime
제거 규칙은 Next 제품 앱의 이전 Vinext/Worker 의존성에 적용하며 이 독립 relay를 삭제하는 근거가 아니다.

클라이언트와 서버가 함께 소비하는 serializable HTTP contract는 `packages/contracts`가 소유한다.
`@oioi-bwg/contracts/<domain>`의 명시적 export로 소비하며 Zod schema/DTO/enum만 둔다.
기존 `shared/contracts`와 같은 경계 예외이며 FSD UI, persistence, Node/Next/React dependency를
포함하지 않는다. 각 workspace의 검사 정책과 source package dependency는 해당 workspace가 소유한다.

2026-12-20 (#515)부터 Console과 서버가 함께 사용하는 업무별 인가 판정은
`packages/authorization`에 둔다. 계약의 상수와 전달받은 Ability의 `can`만 사용하는 순수 함수로
한정한다. 세션·DB 접근, 권한 부여, 대상 조회와 최종 집행은 서버가 소유한다.

```text
src/
├─ app/
├─ widgets/
├─ features/
├─ entities/
├─ shared/
└─ server/
```

### `app`

Next App Router이자 FSD의 App + Pages 역할을 맡는다.

별도의 `src/pages` FSD 레이어를 만들지 않는다.

### `widgets / features / entities / shared`

표준 FSD 계층으로 사용한다.

### `server`

FSD 레이어가 아니다.

서버 application/persistence boundary를 표현하는 별도의 축이다.

`server`를 FSD slice 내부로 분산시키지 않는다.

공통 서버 core는 `packages/server/src`가 소유한다. DB/schema·repository·service·CASL rule·
context type/guard·application error·email/storage를 명시적인 package export로 제공한다.
`React.cache`/Auth.js 요청 세션 획득과 HTTP/Next/Sentry adapter는 각 앱의 `src/server`에 둔다.
공통 서버는 앱·React·Next·UI를 참조하지 않으며 client/FSD 레이어는 server package를 참조하지 않는다.
DB 및 migration 의미는 유지하며 root Drizzle 진입점이 공통 schema를 읽는다.

---

## 6. App Router를 FSD Pages로 사용한다

Next.js의 파일 기반 라우팅을 FSD Pages 레이어의 물리적 구현으로 간주한다.

하지 않는다.

```text
app/songs/[slug]/page.tsx
  -> pages/song/ui/page.tsx
```

이런 proxy layer는 Next와 FSD의 동일한 개념을 중복 표현한다.

대신 페이지 전용 코드는 route 아래 private folder에 코로케이션한다.

```text
app/(public)/songs/[slug]/
├─ page.tsx
├─ loading.tsx
├─ error.tsx
├─ _ui/
├─ _model/
└─ _lib/
```

---

## 7. Route-local first, promotion by reuse

기본 전략은 먼저 페이지 가까이에 둔 뒤 실제 재사용이나 독립된 책임이 확인되면 하위 FSD 레이어로 승격하는 것이다.

```text
route-local
   |
   | reuse / independent responsibility appears
   v
meaning-based promotion
```

승격 기준:

- 완성된 큰 UI block -> `widgets`
- 사용자 use-case / interaction -> `features`
- 도메인 개념 -> `entities`
- 도메인 독립 기반 코드 -> `shared`

두 군데에서 쓴다는 이유만으로 무조건 `shared`로 이동하지 않는다.

예:

- `AlbumCover` -> `entities/album/ui`
- `EditSongForm` -> `features/edit-song/ui`
- `Button` -> `shared/ui`

---

## 7.1. Bottom-up foundation, top-down extraction

FSD 구조는 빈 `widgets`, `features`, `entities` 디렉터리를 먼저 설계한 뒤 기존 코드를 끼워
맞추는 방식으로 만들지 않는다.

기본 구축 순서는 다음과 같다.

```text
1. shared에 도메인 독립 기반을 bottom-up으로 구축
2. app route와 route-local private segment에서 실제 화면과 흐름 구현
3. 중복, 독립 책임, 안정된 도메인 계약을 실제 코드에서 식별
4. widgets / features / entities로 top-down 추출
5. consumer와 책임이 사라지면 다시 route-local로 내리거나 제거
```

`shared`의 bottom-up 대상은 다음으로 제한한다.

- shadcn/ui 기반 primitive UI
- `cn`, date formatting 같은 도메인 독립 순수 helper
- media query 같은 범용 hook
- runtime/configuration primitive
- `ky` client와 transport-level error parsing 같은 범용 HTTP infrastructure

다음은 `shared`에 두지 않는다.

- Album, Song, CheerGuide 같은 도메인 모델과 도메인 UI
- 특정 page의 layout/composition
- 특정 사용자 행동을 구현하는 hook이나 mutation
- Drizzle schema/query/command, database client, server auth client

도메인 이름이 등장한다는 이유만으로 즉시 `entities`로 승격하지 않는다. 먼저 route-local에서
구현하고, 다음 중 하나 이상이 확인될 때 승격한다.

- 여러 상위 consumer가 같은 도메인 계약이나 UI를 실제 사용한다.
- consumer 수와 무관하게 독립된 도메인 identity와 안정된 public contract가 형성됐다.
- 해당 책임을 route에 남기면 같은 도메인 규칙이 여러 곳에 중복된다.
- 별도 slice로 분리했을 때 dependency direction과 응집도가 명확해진다.

예:

```text
홈 route 한 곳에서만 쓰는 AlbumCard
-> app/(public)/_ui/album-card.tsx

여러 route/feature가 공유하는 안정된 Album projection
-> entities/album/model

여러 화면이 공유하는 AlbumCover
-> entities/album/ui

범용 ky instance
-> shared/api

Drizzle client와 persistence query
-> server/db, server/repositories
```

즉, FSD의 기본 방향은 다음과 같다.

```text
shared foundation은 bottom-up
product implementation은 app에서 시작
의미 있는 slice는 상위 사용처에서 top-down으로 추출
```

---

## 7.2. FSD 배치 판단 순서

파일을 이동하거나 새 slice를 만들기 전에 다음 순서로 판정한다.

1. 서버 전용 persistence/application 책임인가? -> `server`
2. 도메인과 무관한 기반 primitive인가? -> `shared`
3. 한 route의 화면 조합 또는 구현 세부사항인가? -> route-local private segment
4. 사용자가 수행하는 독립된 행동/use-case인가? -> `features`
5. 안정된 도메인 identity/model/UI인가? -> `entities`
6. 여러 route에서 재사용되는 완성된 화면 block인가? -> `widgets`

consumer 수만으로 레이어를 결정하지 않는다.

- 한 곳에서 사용한다는 이유만으로 도메인 책임을 `shared`에 두지 않는다.
- 두 곳에서 사용한다는 이유만으로 presentation을 `shared`나 `widgets`로 올리지 않는다.
- 도메인 이름이 있다는 이유만으로 route 전용 UI를 곧바로 `entities`로 올리지 않는다.
- 이미 승격한 코드라도 근거가 약하면 route-local로 되돌린다.

`shared/api`, Entity API, `server`는 다음처럼 구분한다.

```text
shared/api
= domain-independent HTTP client / transport primitive

entities/*/api
= domain-specific browser API adapter / queryOptions / mutationOptions

server
= DB / Repository / Service / Auth / Authz / HTTP boundary
```

`shared/api`를 서버 persistence 코드를 임시로 모아두는 폴더로 사용하지 않는다.

---

## 8. 표준 FSD segment vocabulary

slice 내부에서는 가능한 한 표준 segment 이름만 사용한다.

```text
ui/
model/
api/
lib/
config/
```

route private folder에서는 동일한 의미를 `_` prefix로 표현한다.

```text
_ui/
_model/
_lib/
_config/
```

임의의 동의어를 만들지 않는다.

예:

```text
_components/
_hooks/
_utils/
_helpers/
_shared/
```

이런 이름을 습관적으로 추가하지 않는다.

실제 필요한 segment만 만든다. 빈 디렉터리를 아키텍처 의식처럼 미리 생성하지 않는다.

---

## 9. Public API 규칙

승격된 FSD slice는 `index.ts`를 public API로 사용한다.

```ts
import { SongCard } from '@/entities/song';
```

slice 외부에서 내부 segment를 우회해서 import하지 않는다.

단, Next.js의 server-safe root public API와 `client-only` browser API를 같은 barrel에서 재-export하면
RSC module graph에 browser transport가 유입된다. 이 경우에만 `api/index.ts`를 두 번째 public entry로
사용한다.

```ts
import { AlbumCover, albumQueryKeys } from '@/entities/album';
import { albumQueries } from '@/entities/album/api';
```

root `index.ts`에는 model/UI와 server-safe query key를 노출하고, `client-only` HTTP adapter를 참조하는
query/mutation options는 `api/index.ts`로 노출한다. `api/queries` 같은 segment 내부 파일 직접 import는
여전히 금지한다.

반면 route-local private folder에는 public API를 강제하지 않는다.

```ts
import { LyricsViewer } from './_ui/lyrics-viewer';
```

route-local 코드는 해당 route의 implementation detail이다.

---

## 10. Server boundary

초기 서버 구조는 작게 유지한다.

```text
src/server/
├─ db/
├─ repositories/
├─ services/
├─ auth/
├─ authz/
├─ errors/
└─ http/
```

기본 책임:

- `db`: Drizzle client와 schema
- `repositories`: 도메인 단위 plain-function persistence API
- `services`: application/domain use-case 함수와 transaction ownership
- `auth`: identity/request context
- `authz`: CASL ability/rule 구성
- `errors`: application error vocabulary
- `http`: HTTP boundary에서 필요한 작은 변환/helper

Repository는 허용하지만 Repository framework는 만들지 않는다. 구체 규칙은 `06-server-data-access-architecture.md`를 따른다.

`services`는 다음을 import하지 않는다.

- `src/app`
- Next.js `Request`, `Response`
- cookies/headers
- client component
- `server/http`

서비스 함수는 plain TypeScript 함수로 작성한다.

클래스, DI, Repository interface/base class/generic CRUD framework를 기본 구조로 만들지 않는다. Repository는 plain function module로 둔다.

---

## 11. 추상화 원칙

### 라이브러리 어휘를 유지한다

좋은 추상화는 도메인 어휘를 추가한다.

```text
songQueries.detail()
songMutations.update()
useLyricsSync()
SongEditor
```

나쁜 추상화는 라이브러리를 다시 감싼다.

```text
useApiQuery()
useSafeMutation()
useRequest()
ApiResponseMapper
AsyncHandler
```

TanStack Query, React Hook Form, Zod, ky 등의 공식 API와 어휘를 숨기지 않는다.

### 반복이 생기기 전에 framework를 만들지 않는다

평범한 helper는 허용한다.

```text
toErrorResponse()
withApiHandler()
requireUser()
```

하지만 metadata, decorator, lifecycle, configuration DSL이 필요한 순간 과도한 추상화인지 재검토한다.

---

## 12. 설계 원칙

### SRP

분리 기준은 줄 수가 아니라 책임이다.

### KISS

동일한 결과를 평범한 함수로 표현할 수 있다면 framework abstraction을 만들지 않는다.

### YAGNI

미래의 모바일 앱, 다중 프로세스, 대규모 조직을 가정해 현재 구조를 복잡하게 만들지 않는다.

### Explicit over magical

실행 흐름이 코드에서 보이는 구조를 우선한다.

### Colocation first

사용처와 책임이 가까운 코드를 먼저 가까이 둔다.

### Promotion by evidence

재사용과 독립성이 실제로 나타난 후 적절한 레이어로 승격한다.

---

## 13. 재분리 기준

현재는 Next 단일 서버가 기본이다.

다음과 같은 실재 요구가 생기면 별도 서버 분리를 재검토한다.

- 모바일 등 두 번째 독립 API 소비자 등장
- 독립적인 scale-out 필요
- background workload가 web process와 명확히 분리되어야 함
- 서버 배포 수명주기가 web과 달라짐

그때 `src/server/services`를 분리 후보로 삼는다.

현재부터 NestJS 형태를 흉내 내며 준비하지 않는다.

---

## 14. 도구의 책임

### Steiger

FSD 구조와 계층 위반 검사.

### Oxlint

2026-11-03 사용자 재확정으로 기존 규칙의 전수 대조를 완료한 뒤 lint 실행기를 Oxlint 하나로
전환한다. 속도 개선만으로 부분 이관을 완료 처리하지 않는다. 네이티브 구현과 실제 동작이 다른
규칙·커스텀 경계는 원본 JS rule을 Oxlint 플러그인에서 재사용하며 같은 규칙을 중복 실행하지 않는다.
기존 파일 범위·severity·옵션·예외와 개별 규칙 자동 수정의 의미를 유지한다. 원본 JS rule의 라이브러리/peer
의존성은 실행 엔진과 구분하며 ESLint CLI·설정은 유지하지 않는다.
Steiger와 lint 엔진에 동일한 FSD 규칙을 중복 구현하지 않는다.

### Oxfmt

포맷의 단일 소유자다. 기존 포맷 대상·제외 범위와 Tailwind 클래스 정렬 책임을 유지한다.
import/export 정렬은 Oxlint의 기존 JS rule이 유지하며 Oxfmt의 import·package.json 정렬은 켜지 않는다.
Prettier와의 완전한 출력 일치를 계약하지 않으며 전환 시 차이를 확인해 반영한다.

---

## 15. 최종 판단 질문

새 구조나 추상화를 만들기 전에 다음 순서로 묻는다.

```text
실제 문제가 있는가?
  -> 실제 반복이 있는가?
    -> 책임이 같은가?
      -> 평범한 함수/코로케이션으로 해결 가능한가?
        -> 호출부와 구조가 더 읽기 좋아지는가?
```

답이 불명확하면 현재 구조를 유지한다.
