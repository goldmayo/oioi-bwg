# oioi-bwg Agent Instructions

이 파일은 저장소에서 작업하는 Codex 및 자동화 에이전트의 실행 기준이다.
상세한 구조·계약·운영 규칙은 `docs/migration/oioi-bwg-architecture-clean-v1/`의 active 문서가
SSOT이며, 이 파일은 매 작업에서 반드시 지켜야 할 요약 규칙과 작업 절차를 정의한다.

매 작업 시작 시 [UI·UX 디자인 원칙](docs/DESIGN.md)을 읽어 프로젝트의 디자인 문맥을 불러온다.
새 대화·작업 인계·문맥 압축 후에도 이 링크에서 원문을 다시 확인하며, 대화 메모리나 요약으로 대체하지 않는다.
공통 절차와 검수표는 위 문서에서 관리한다. 대상 제품에 따라 [Web](docs/web/DESIGN.md) 또는
[Console](docs/console/DESIGN.md)의 원칙도 읽는다. 두 제품에 영향을 주면 양쪽을 확인한다.

## 1. 규칙 우선순위와 SSOT

규칙 충돌 시 다음 순서로 판단한다.

```text
사용자/시스템 지시
  ↓
01-architecture-constitution.md
  ↓
해당 영역의 active architecture 문서 및 DOMAIN_SPECIFICATION.md
  ↓
migration implementation plan/result
  ↓
현재 코드
```

헌법과 코드가 다르면 코드에 맞춰 임의로 결정하지 않는다. 영향받는 문서를 먼저 확인하고,
필요하면 헌법 및 관련 active 문서를 같은 변경 단위에서 개정한 뒤 구현한다.
도메인 용어, 권한, 상태 전이, 불변성, 데이터 생명주기는 구현 편의로 새로 만들지 않으며
`DOMAIN_SPECIFICATION.md`를 test oracle로 사용한다.

주요 문서:

- [문서 인덱스](docs/migration/oioi-bwg-architecture-clean-v1/00-document-index.md)
- [Architecture Constitution](docs/migration/oioi-bwg-architecture-clean-v1/01-architecture-constitution.md)
- [Frontend/FSD](docs/migration/oioi-bwg-architecture-clean-v1/02-frontend-architecture.md)
- [API/Error](docs/migration/oioi-bwg-architecture-clean-v1/03-api-error-architecture.md)
- [Auth/Authz](docs/migration/oioi-bwg-architecture-clean-v1/04-auth-authz-architecture.md)
- [Contract/Validation](docs/migration/oioi-bwg-architecture-clean-v1/05-contract-validation-architecture.md)
- [Server/Data Access](docs/migration/oioi-bwg-architecture-clean-v1/06-server-data-access-architecture.md)
- [Rendering/Query/Cache](docs/migration/oioi-bwg-architecture-clean-v1/07-rendering-query-cache-architecture.md)
- [Form/Client State](docs/migration/oioi-bwg-architecture-clean-v1/08-form-state-architecture.md)
- [Error UX/Observability](docs/migration/oioi-bwg-architecture-clean-v1/09-error-ux-observability.md)
- [Testing](docs/migration/oioi-bwg-architecture-clean-v1/10-testing-architecture.md)
- [Content/i18n/Assets/Runtime](docs/migration/oioi-bwg-architecture-clean-v1/11-content-i18n-assets-runtime-architecture.md)
- [Deployment/Migration Runbook](docs/migration/oioi-bwg-architecture-clean-v1/12-deployment-migration-runbook.md)
- [Domain Specification](docs/migration/DOMAIN_SPECIFICATION.md)

`docs/migration/oioi-bwg-architecture-clean-v1/`에는 구현 파일을 추가하지 않는다. 작업 기록과
계획은 `docs/migration/implementation/`에 둔다.

## 2. 브랜치와 변경 절차

### 2.1. GitHub 이슈로 시작하기

2026-12-14 [#495](https://github.com/goldmayo/oioi-bwg/issues/495)부터 새 작업의 상태와 완료 조건은
[GitHub Issues](https://github.com/goldmayo/oioi-bwg/issues)에서 관리한다.
새 세션은 [개발 흐름과 상황별 판단](docs/WORK.md#개발-흐름)을 확인한다.

1. 구현 전에 관련 이슈·PR, 기존 WORK 항목, 로컬 변경과 담당 worktree를 대조한다.
   진행 중이면 원래 이슈·브랜치·PR을 이어간다. 질문·조사나 기존 PR에 이슈를 소급해 만들지 않는다.
2. 새 개발은 승인된 범위에서 목표·제외 범위·완료 조건·검증 방법·선행 이슈를 기록한다.
   공개 저장소에는 실제 계정·비밀·내부 주소·민감한 장애 재현 자료를 올리지 않는다.
   발행할 수 없으면 차단 이유와 미발행 초안을 남긴다. 번호를 지어내지 않는다.
3. 여러 기능의 목표는 상위 이슈에 `epic` 라벨을 붙이고 GitHub 하위 이슈로 연결한다.
   단독 작업에는 상위 이슈가 필요 없다. 사용자 기능은 `Feature`, 결함은 `Bug`, 운영·문서·정비는 `Task`다.
   해당하는 `area:console`·`area:web`·`area:infra`와 `risk:auth`·`risk:db` 라벨을 고른다.
   위험 라벨이 검사 범위를 결정하지 않는다. 마일스톤은 합의한 배포 목표가 있을 때만 지정한다.
4. Epic 단위로 변경을 모아 `main`에 PR 하나를 연다. 하위 Feature·Task·Bug는 각각 같은 Epic에서
   분기해 그 Epic으로 합친다. 단독 이슈는 `main`에서 분기해 직접 `main` PR을 연다.
   같은 기능의 API·UI·테스트·리팩터링은 체크리스트로 관리한다. 기능별로 동작을 검증하고
   중복과 책임 경계를 정리한 뒤 다음 기능으로 넘어간다. 공용 파일을 동시에 수정하지 않는다.
5. Epic에 합친 하위 이슈에는 통합 커밋과 검증 결과를 남긴다. 최종 `main` PR 본문에 병합으로
   완료될 이슈마다 `Closes #번호`를 따로 적는다. 상위·관련 이슈와 운영 수용 대기는 `Refs #번호`로
   연결한다. 병합 후 닫힘을 확인하고 Epic은 하위 이슈와 통합 완료 조건을 모두 확인한 뒤 닫는다.
   배포와 운영 변경은 별도 승인 범위다.

### 2.2. 티켓 식별자와 분기

- 이 저장소의 발급된 GitHub 이슈 번호를 그대로 쓴다. 이슈 제목에는 번호를 덧붙이지 않는다.
  브랜치는 소문자 `bwg-번호`, 커밋과 PR은 대문자 `BWG-번호`를 쓴다. 별도 일련번호를 만들지 않는다.
- 커밋은 해당 실행 이슈 번호를 쓴다. Epic 통합 커밋과 Epic PR은 상위 번호를 쓰고,
  squash 이후에도 하위 작업을 찾을 수 있도록 최종 PR 본문에 하위별 `BWG-번호`와 GitHub 이슈 링크를 남긴다.
  단독 PR은 실행 이슈 번호를 쓴다. 기존 브랜치·커밋은 이름과 이력을 보존한다.

2026-11-04 브랜치명 전환: `migration_main` → `main`, `migration_develop` → `production`.
기존 레거시 main 브랜치는 정리하고 원격 develop은 없는 상태다. 과거 배포 증거 안의 옛 이름은 읽기 호환으로 보존한다.

- `git fetch origin` 후 로컬과 원격 기준 SHA를 대조한다. Epic은 최신 `origin/main`에서
  `epic/bwg-<상위번호>-<요약>`으로 시작한다. 기본적으로 담당자 한 명이 Epic 통합을 맡는다.
- Epic 하위 작업은 해당 Epic의 최신 통합 커밋에서 `feature/bwg-<상위번호>/bwg-<실행번호>-<요약>`으로 분기한다.
  같은 Feature 안의 작은 수정은 현재 브랜치를 쓴다. 담당자는 하위 변경·테스트를 검토한 뒤
  해당 Epic에 로컬 병합한다. 다른 세션의 미커밋 작업을 섞지 않는다. 로컬 전용 커밋은 인계 전에 원격에 보존한다.
- 하위 이슈마다 GitHub PR을 열지 않는다. 현재 CI는 Epic 대상 PR도 전체 검사한다.
  Epic 통합분을 모아 push하고 최종 검토 시점에 최신 main을 반영해 `epic/* → main` PR 하나를 준비한다.
  `main`의 필수 검증과 보호 규칙은 그대로 적용한다. 검증 실패와 기준 변경 시에는 재검증한다.
- Epic과 독립적인 Feature·Task·Bug는 최신 `origin/main`에서 `feature/bwg-<실행번호>-<요약>`으로
  분기한다. 운영 긴급 수정은 이 경로로 먼저 병합하고 변경된 main을 진행 중인 Epic에 반영한다.
  기존 열린 PR은 원래 브랜치와 병합 순서를 유지한다.
- 사용자가 누적 브랜치·단일 PR을 지정한 작업은 그 범위의 기능을 같은 브랜치의 의미 단위 커밋으로 쌓는다.
  기능마다 동일한 `main`에서 새 형제 브랜치·PR을 만드는 방식으로 바꾸지 않는다.
- 하나의 Epic은 함께 검토하고 수용할 목표로 한정한다. 무관한 목표를 하나의 PR에 섞지 않는다.
  생성 파일·lockfile 제외 20개 파일·400줄을 리뷰 단위의 목표로 삼는다. Epic이 기준을 넘으면
  하위 이슈별 커밋·검증·리뷰 순서와 함께 합쳐야 하는 이유를 PR 본문에 적는다.
- 무관한 리팩터링, 의존성 정리, 설정 변경을 기능 PR에 끼워 넣지 않는다. 리뷰 중 발견한 별도 관심사는
  후속 PR 후보로 기록한다.
- 각 PR에서 변경 범위를 확인해 의미 있는 커밋을 만들고 push hook의 로컬 검증을 통과한다.
  수동 검증 성공은 동일 입력이면 hook이 재사용하므로 commit 전후에 같은 검사를 별도 반복하지 않는다.
  리뷰 중 추가 작업도 의미 단위로
  커밋하며 기존 커밋을 임의로 합치지 않는다. 일반 feature PR의 최종 병합 시에만 GitHub가 squash한다.
- 신규 티켓의 커밋과 PR 제목은 `type(scope): 한글 요약 (BWG-번호)`로 쓴다.
  `type`·선택적 `scope`와 티켓 식별자를 제외한 요약과 본문은 한글로 작성한다.
  티켓 발급 전부터 열려 있던 PR에는 기존 한글 Conventional Commit 형식을 유지할 수 있다.
- 사용자가 보류를 요청하지 않은 Epic 또는 단독 이슈 완료 시 commit → push → PR 생성까지 진행한다.
  하위 이슈만 완료한 경우 통합 근거와 남은 이슈를 보고한다. 일반 PR은 `main`에서 squash로 병합한다.
  upstream은 같은 이름의 원격 작업 브랜치로만 설정한다.
- 2026-11-04 정책 전환의 `feature/promotion-without-history` PR 한 번만 기존 배포선 조상을 포함한
  merge commit으로 통합한다. 최종 head의 전체 CI·부모·tree를 대조하고 `main`의 허용
  merge 방식은 이 PR 직후 squash-only로 복원한다. 일반 feature PR의 예외로 반복 사용하지 않는다.
- squash 커밋 제목은 PR 제목, 본문은 PR 본문을 사용한다. 병합 전에 제목의 식별자와
  최종 변경 사항·검증 결과, 본문의 이슈별 종료 여부를 확인한다.
- PR 본문은 `.github/PULL_REQUEST_TEMPLATE.md` 형식을 따른다.
- PR 리뷰 중에는 같은 브랜치에 추가 커밋을 push해 기존 PR에 반영한다.
- 작업 중 PR은 Draft로 생성하고 의미 단위 커밋은 로컬에 쌓는다. 관련 검증·리뷰를 마친 변경을
  모아서 push하며 최종 커밋이 준비되면 Ready로 전환한다. Ready 뒤 기능 수정이 더 필요하면
  Draft로 되돌린 뒤 작업해 전체 CI가 수정마다 반복되지 않게 한다.
  PR 최초 생성 시 이미 최종 검증·리뷰를 마쳤다면 Ready로 한 번만 생성한다. 즉시 Ready로 전환할 Draft를 만들지 않는다.
- OCI Development 배포는 별도의 `main → production` Promotion PR로만 진행한다.
  Promotion은 merge commit으로 source 조상을 보존하고 source/merge tree가 같은 결과에 검증한 동일
  candidate digest를 배포한다. 정상 배포를 위한 별도 이력 연결 PR은 만들지 않는다. 통합 merge만으로 배포하지 않는다.
  세부 검증·보호 설정은 active 배포 runbook §21을 따른다.

현재 단계가 끝났다는 보고에는 변경 범위, 보류 항목, 검증 결과, 커밋을 포함한다.

## 3. FSD 및 의존성 방향

레이어 방향은 항상 아래쪽에서 위쪽으로만 향한다.

```text
app → pages/widgets/features/entities → shared
```

실제 프로젝트 규칙:

- `shared`: 도메인에 독립적인 UI primitive, 범용 hook, `cn`/date/helper, 범용 HTTP infrastructure만 둔다.
- `entities`: 안정된 도메인 계약과 여러 consumer가 실제 사용하는 도메인 UI만 둔다.
- `features`: 사용자 가치가 있는 use-case slice와 그 상태/동작을 둔다.
- `widgets`: 여러 route에서 재사용되는 완성 화면 단위가 확인된 경우에만 둔다.
- 단일 consumer UI는 먼저 route-private(`_ui`, `_model`, `_lib`, `_config`)로 둔다.
- slice에는 `ui`, `model`, `api`, `lib`, `config`만 필요한 만큼 사용한다. 임의의 `_components`,
  `_hooks`, `_utils`, `_helpers` segment를 만들지 않는다.
- 도메인 이름이 있다는 이유만으로 UI를 `shared`에 두지 않는다.
- 같은 레이어의 다른 slice를 직접 import하지 않는다.
- promoted slice는 public `index.ts`를 통해서만 외부에 공개한다.
- `src/server`와 `packages/server`는 FSD 계층 밖의 server boundary다. client feature/entity/shared가 직접 import하지 않는다.
- `shared/api`는 domain-independent HTTP transport만 둔다. domain browser API와
  `queryOptions`/`mutationOptions`는 `entities/*/api`가 소유한다.
- `packages/contracts`는 client/server 양쪽이 소비하는 serializable HTTP boundary contract의
  명시적 예외다. 도메인 UI·행동·persistence dependency를 두지 않으며 Zod schema와 DTO type만 둔다.

구현 순서는 bottom-up 공용 기반 구축 후 실제 consumer에서 top-down 승격을 검토한다. 중복이
확인되기 전에는 범용 wrapper나 추상화를 만들지 않는다.

## 4. Server/Data Access

서버 데이터 접근은 단계에 따라 두 흐름을 구분한다. M3의 현재 구조를 M4 이후의
클라이언트 API 흐름과 혼동하지 않는다.

### M3 현재 서버 내부 흐름

```text
RSC / route-local Server Action (제한적 전달 어댑터)
        ↓
server service
        ↓
domain repository
        ↓
DbExecutor (Database | Transaction)
        ↓
Drizzle → PostgreSQL
```

- `packages/server/src/db`: DB singleton과 persistence schema
- `packages/server/src/repositories`: executor를 첫 인자로 받는 plain persistence 함수
- `packages/server/src/services`: use case, application/domain rule, authorization, transaction boundary, DTO projection
- 앱의 `src/server`: 요청별 세션과 인가 컨텍스트 획득, HTTP/Next/Sentry adapter. 공통 core를 참조하며 역방향 의존은 금지한다.
- Repository는 DB connection을 직접 획득하지 않고 transaction을 시작하지 않는다.
- Service는 HTTP `Response`, status code, Next.js API vocabulary를 알지 않는다.
- 단일 SQL mutation에는 transaction을 억지로 추가하지 않는다.
- 여러 repository operation이 하나의 atomic use case를 이룰 때만 service가 transaction을 소유하고 `tx`를 명시적으로 전달한다.
- Generic Repository, Unit of Work, DI container, decorator framework를 도입하지 않는다.
- Drizzle row를 Client Component에 직접 전달하지 않는다. service mapper를 통해 application projection/DTO로 변환한다.
- `server-only` boundary는 client로 새지 않도록 유지한다.

### M4 이후 클라이언트 server-state 흐름

```text
Client Component
        ↓ TanStack Query
ky → /api/* Route Handler
        ↓
server service
        ↓
domain repository
        ↓
DbExecutor (Database | Transaction)
        ↓
Drizzle → PostgreSQL
```

- Client Component의 server-state는 TanStack Query가 소유한다.
- `ky`는 `/api/*` Route Handler를 호출하고, Route Handler는 동일한 server service를 재사용한다.
- 데이터별 기본 decision matrix는 다음과 같다.

  ```text
  RSC에서만 사용
  → RSC → Service 직접 호출, Query cache 사용 안 함

  RSC 초기 렌더 + Client에서 계속 사용
  → RSC → Service → DTO → setQueryData(queryKey, dto) → dehydrate/HydrationBoundary

  Client에서만 사용
  → RSC fetch 없음, Client Query가 HTTP boundary를 통해 조회

  Client mutation
  → Route Handler → Service, 성공 후 invalidateQueries
  ```

- `prefetchQuery()`는 위 기본 흐름의 대안이 아니다. server/client가 동일 acquisition path를 공유하고 내부 HTTP round-trip이 없다는 근거가 있는 경우에만 예외적으로 허용한다.
- HydrationBoundary는 hydrated data를 실제로 소비하는 subtree 가까이에 둔다. root layout 전체를 무조건 hydrate하지 않는다.
- 서버 QueryClient는 `React.cache()` 등을 이용해 request/render lifecycle별로 격리한다. process-global QueryClient에 사용자별 data를 넣지 않는다.
- Server Action을 TanStack Query의 기본 transport로 대체하지 않는다. 폼 제출 등 헌법상 적합한 제한적 use case에서만 유지한다.

## 5. API와 응답 계약

M4 이후 client server-state의 기본 경로는 다음이다.

```text
TanStack Query → ky → Route Handler → Service
```

RSC는 필요한 경우 service를 직접 호출한다. 사용자 URL/locale routing과 API URL을 혼동하지 않는다.

성공 응답에는 공통 envelope를 사용하지 않는다.

```json
{ "id": 104, "title": "고민중독" }
```

목록은 명시적 목록 DTO를 사용한다.

```json
{ "items": [], "nextCursor": null }
```

실패 응답만 다음 형태로 통일한다.

```json
{ "code": "SONG_NOT_FOUND", "message": "곡을 찾을 수 없습니다." }
```

- Request params/query/body는 Route Handler boundary에서 Zod로 한 번 검증한다.
- 중요한 response DTO도 Zod로 검증한다. output contract violation은 500/Sentry 대상이다.
- Service는 expected failure를 `AppError`로 throw하고 HTTP status를 넣지 않는다.
- Route Handler 한 곳에서만 `AppError`/`ZodError`/unknown error를 HTTP response로 변환한다.
- Client는 HTTP JSON을 `unknown`으로 받은 뒤 response parser를 통과시킨다.
- `ky`의 non-2xx는 `ApiError`로 정규화한다.
- Ky transport retry는 기본으로 두지 않는다. Query retry는 TanStack Query가 소유하며 queryFn의
  `signal`은 Ky request까지 전달한다.
- API-wide `Result<T, E>` 또는 `{ success, error }` envelope를 기본 convention으로 만들지 않는다.
- error `details`에 DB row, stack, SQL, secret, 내부 구현 정보를 노출하지 않는다.

## 6. UI 및 상태

스타일링 표준은 다음이다.

```text
Base UI → shadcn/ui → Tailwind CSS
```

현재 Radix 기반 primitive를 Base UI로 전환하는 작업은 API 작업과 섞지 않고 UI foundation 단계에서
수행한다. 기존 `src/shared/ui` public API를 가능한 한 유지하고, keyboard/focus/portal/overlay
동작을 Playwright로 검증한 뒤 Radix 의존성을 제거한다.

- 화면 문구·말투·출처 표시는 [서비스 철학과 문구·톤 기준](docs/PHILOSOPHY.md)을 따른다.
- 디자인 생성·수정·검수 전에는 [공통 디자인 원칙](docs/DESIGN.md)의 생성 절차·검수표와 대상 제품의 기준을 적용한다.
  브리프·기존 화면·토큰을 확인하고, 과제 적합성·시각적 완성도·사용성을 각각 판단한다.
  검수는 실제 화면·조작 근거에 연결하며, 확인하지 못한 항목은 미확인으로 남긴다.
  디자인과 무관한 작업에 화면 검수를 추가하거나 기존 UI 전체를 일괄 재설계하라는 뜻은 아니다.
- TanStack Query의 `useQuery`/`useMutation`/`queryOptions` vocabulary를 숨기는 범용 wrapper를 만들지 않는다.
- Server state는 Query가 소유하고 mutation 성공 후 명시적으로 query invalidation한다.
- server-seeded data와 client query는 동일 acquisition path가 아니라 동일 `queryKey`로 연결한다.
- Query cache에는 external DTO contract만 넣는다. Drizzle row나 server persistence type을 직접 넣지 않는다.
- Next Data Cache(`unstable_cache`, `use cache`, `cacheTag`, `revalidateTag`, `updateTag`, `revalidatePath`)는 application data consistency 용도로 사용하지 않는다.
- Form draft는 React Hook Form이 소유한다.
- 공유 가능하거나 navigation과 함께 보존되어야 하는 URL state는 `nuqs`를 우선한다.
- 순수 presentation state와 UI event는 UI에 남겨도 된다.

변경 이유에 따른 책임 분리와 Shell·기능의 조합은 [Frontend §19](docs/migration/oioi-bwg-architecture-clean-v1/02-frontend-architecture.md#19-변경-경계와-화면-조합-지침)를 따른다.
새 구현과 변경 리뷰에 적용하며, 기존 코드 전체의 일괄 리팩터링 지시로 해석하지 않는다.

## 7. 데이터베이스 및 운영 안전

- production DB에 연결하거나 변경하지 않는다. 명시적인 사용자 승인 없이는 production credential을 사용하지 않는다.
- 로컬 DB는 Docker Compose PostgreSQL만 사용한다.
- repository의 `supabase-postgres-best-practices` 스킬은 PostgreSQL 자체의 query, schema, index,
  transaction, lock, monitoring, performance 규칙에만 사용한다.
- 위 스킬의 Supabase 플랫폼 전용 지침과 가정은 적용하지 않는다. 여기에는 Supabase Auth/RLS helper,
  SDK/API, Dashboard, Supavisor/관리형 pooler, hosted database 설정이 포함된다.
- 스킬 내용이 이 저장소의 architecture SSOT, Docker Compose PostgreSQL, Drizzle 구성 또는 PostgreSQL
  공식 문서와 충돌하면 스킬이 아니라 저장소 규칙과 PostgreSQL 공식 문서를 따른다.
- `db:migrate`, `db:pull`, `db:studio`는 local database guard를 통과해야 한다.
- 로컬 데이터는 승인된 `.local` dump를 `pnpm db:restore-local`로 명시적으로 복원한다.
- 임의의 seed 데이터나 `docker compose up` 자동 데이터 주입을 만들지 않는다.
- 운영 schema와 repo schema가 다르면 차이를 분류하고 production migration은 별도 계획으로 남긴다.
- Drizzle schema를 production schema의 자동 canonical로 가정하지 않는다. 실제 production 관찰값과의
  차이는 accidental mismatch, intentional application constraint, legacy artifact, future migration 후보로 분류한다.
- DB schema 변경은 schema 수정 → migration 생성 → SQL 검토 → 명시적 migration 적용 → 검증 순서로 수행한다.

## 8. 검증과 도구

기본 로컬 검증은 변경 영향 범위만 실행한다.
2026-12-11 사용자 결정으로 pre-commit 검사는 제거했다. 커밋 시 lint-staged를 실행하지 않는다. 코드 검증은 push 시 기존 증분 verify가 수행하며 필수 CI는 유지한다.
현행 규칙을 native 또는 원본 JS plugin으로 모두 검사하며 기존 `tsc`는 유지한다.

```bash
pnpm verify
pnpm verify --dry-run
pnpm verify --force
```

`verify`는 merge-base 이후 변경·미커밋·신규 파일과 Turbo affected 프로젝트를 기준으로
증분 type-check·캐시 lint·Vitest 관련 테스트·해당 workspace 경계를 검사한다.
공용 설정·저장소 도구 변경은 실제 영향에 따라 repo 검사도 포함한다. 검사 범위를 먼저 출력하며,
기준 판정 실패 시 전체 검증으로 조용히 확대하지 않고 중단한다.
단순 운영 스크립트 수정 때문에 제품 전체·repo 전체·전체 harness를 실행하지 않는다.
문서 시안의 정적 자산은 로컬 코드 검증에서 제외한다. 상세 범위는 Testing Architecture §17을 따른다.

최종 로컬 검증은 pre-push의 `pnpm verify --reuse`가 담당한다. 개발 중에는 필요한 검사만 실행하고,
완료 시 수동 lint·type-check·format·test 묶음이나 `pnpm verify`를 hook 앞뒤에 관행적으로 반복하지 않는다.
`pnpm verify`의 동일 입력 성공 결과는 같은 worktree의 다른 세션과 push hook에서도 재사용한다.
소스·설정·미추적 파일·기준 ref·명령·환경·도구/의존성 상태가 바뀌거나 성공 근거가 없으면 다시 검사한다.
단순 커밋은 입력 변경으로 취급하지 않는다. 자동 검증은 push에서 실행한다.
`--force`는 같은 영향 범위를 의도적으로 재현할 때만 쓴다. 로컬 성공 기록은 CI에 적용하지 않는다.
앱 type-check/lint의 Turbo 입력에서 CSS·공개 정적 자산·Markdown을 제외하되 build/test/transit 입력은 유지한다.

Draft PR은 잠금 파일 설치·`pnpm verify --dry-run` 범위 판정·Turbo 경계만 확인한다.
`partial verify`는 테스트 통과 근거가 아니다. 푸시 훅이 실행한 검사와 CI 결과를 구분해 보고한다.
Ready 전환 이후 `main` 병합 전에는 최종 PR 커밋의 영향 범위에 맞는 필수 `verify`를 통과해야 한다.
확인된 UI 변경은 증분 검사와 앱 build/browser smoke를 요구하고, 인증·DB·네이티브·공용 설정·미분류
변경과 판정 실패는 전체 검증한다. 정기 전체 검증도 유지한다. 분류와 필수 job은 Runbook §21을 따른다.
2026-11-04부터 정상 Promotion은 별도 이력 연결 없이 진행하며, 기존 `history` 근거의 조회·검증
호환은 보존한다. 정책 전환 PR의 코드 변경은 `history` 예외로 통과시키지 않는다.
Promotion은 동일 source/tree의 main 병합 전 성공을 확인해 재사용하고 배포 이미지·설정 검증만 수행한다.
검증 근거가 없거나 불일치하면 중단하며 전체 검증을 암묵적으로 재실행하지 않는다.
로컬에서 CI 전체 검증을 반복하지 않는다. 명시적 전체 재현 명령은 `pnpm verify:full`이며,
CI의 개별 전체 검사 entry(type-check·harness·lint·unit·format·build)는 유지한다.
런타임 변경의 추가 로컬 build가 필요한 경우에도 영향 workspace만 선택한다.

```bash
TURBO_SCM_BASE=origin/main pnpm exec turbo run build --affected
```

- Vitest: 순수 함수, hook, 동기 component, service 단위 테스트
- Playwright: 브라우저, 핵심 사용자 흐름, async Server Component와 UI regression
- Oxlint/FSD harness: 코드 품질·import 방향과 파일 배치 검증
- 문서만 변경하는 작업은 요청된 경우 lint/typecheck/test/build를 실행하지 않는다.
- 일반 `main` PR의 전체 diff가 일반 파일 `.md` 변경뿐이면 CI는 scope 판정과 필수 `verify`만 실행한다.
  feature push hook은 문서 전용이면 생략하고 그 외에는 `pnpm verify`의 로컬 증분 검증을 사용한다. Ready PR은 확인된 UI 범위를 제외한 코드 혼합·판정 실패에서 전체 검증을 유지한다. Promotion은 source 검증 근거와 배포 후보를 검사한다.
- 문서 작업의 push에서 Git hook이 검증을 자동 실행했다면, 별도 검증으로 계획한 것처럼 기록하지 않고 hook이 실행한 명령과 결과를 그대로 보고한다.
- 테스트 도구나 번들러의 기본 동작을 추측하지 말고 현재 config와 공식 문서를 확인한다.

## 9. 문서 및 변경 원칙

이 절이 문서 생성·유지·통합·삭제 규칙의 정본이다. 문서 안내와 스킬은 이 절을 참조한다.
문서 진입점은 `docs/README.md`다. 작업 상태는 §2.1에 따라 GitHub Issues에서 관리한다.
`docs/WORK.md`는 전환 전 미이관 작업과 개발 절차의 진입점이다. 같은 상태를 양쪽에서 갱신하지 않는다.

### 9.1. 생성 기준

- 기본 동작은 기존 소유 문서 갱신과 링크 추가다. 같은 사실의 상세 내용은 한 곳에서만 유지한다.
- 단일 PR의 계획·변경·실패·검증은 PR 본문에 기록한다. PR·커밋·세션·checkpoint마다
  PLAN/RESULT/CHECKPOINT/HANDOFF를 만드는 것을 기본 절차로 삼지 않는다.
- 새 파일은 기존 소유 문서로 다룰 수 없고, PR 종료 후에도 반복 참조할 독립된 책임이 있거나
  여러 PR에 걸친 위험·의존성·완료 조건을 함께 관리할 필요가 있을 때만 만든다.
- 새 문서를 만드는 PR 본문에는 기존 문서를 갱신할 수 없는 이유, 문서가 답하는 질문,
  갱신 담당 역할·시점, 종료 후 유지·통합·삭제할 위치를 적는다. 이를 위한 별도 관리 문서는 만들지 않는다.

### 9.2. 기록별 소유 위치와 수명

| 기록                  | 소유 위치                            | 유지·종료 기준                                                                                                            |
| --------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| 구현 계약·도메인 규칙 | 해당 active architecture·Domain 문서 | 현재 계약을 유지하고 변경 이유·버전·이력을 남긴다. RESULT나 역공학으로 계약을 대체하지 않는다.                            |
| 현재·보류 작업        | GitHub Issues                        | 상태·다음 행동·완료 조건·근거는 이슈가 소유한다. 기존 WORK 항목은 재개 시 이슈로 이관한다.                                |
| 단일 PR의 실행 기록   | PR 본문                              | 실제 실행한 검증과 미해결 사항을 기록한다. 같은 내용을 저장소 RESULT로 복제하지 않는다.                                   |
| 여러 PR의 실행 계획   | 기존 단계·관심사의 PLAN/DESIGN       | 여러 PR이 공유해야 하는 범위·위험·의존성·완료 조건을 관리한다. 종료 후 아래 회수 기준을 적용한다.                         |
| 단계의 최종 결과      | 기존 단계·관심사의 RESULT            | 독립된 완료 기준을 가진 작업 단위의 최종 요약과 근거를 유지한다. PR 분할이나 단계 번호 추가만으로 RESULT를 늘리지 않는다. |
| 장기 의사결정         | ADR                                  | 대안·선택 이유·트레이드오프를 후속 작업에서도 알아야 하는 결정만 남긴다. 모든 수정에 ADR을 만들지 않는다.                 |
| 개발 과정과 학습      | 기존 관련 devlog                     | 공유할 시행착오·학습이 있을 때 선택적으로 기록한다. 작업 종료마다 작성하지 않는다.                                        |
| 반복 개발·운영 절차   | 해당 현행 안내·runbook               | 실제 사용하는 절차를 갱신한다. PLAN/RESULT에는 안내 링크와 당시 실행 결과만 남긴다.                                       |
| 과거 구현 관찰        | 해당 역공학 snapshot                 | 고정한 source의 관찰로 보존한다. PR마다 snapshot을 복제하거나 과거 관찰을 현재 구현처럼 갱신하지 않는다.                  |

새로 필요한 일반 migration 계획·결과는 `docs/migration/implementation/`에 둔다.
등록된 M7 DATA finding은 전용 스킬의 단일 ledger·검토 절차를 유지한다.
폴더 전체 재편은 P10 이후 별도 범위로 다룬다.

### 9.3. 작업 종료와 상태 판정

- 종료 시 PR 본문에 실제 변경·실패/복구·검증 결과와 커밋을 남기고 이슈에 PR을 연결한다.
  이관한 WORK 행에는 이슈 링크와 고유 근거만 남긴다. 기존 PR로 종료하는 미이관 작업은 최종 근거에 연결한다.
- 여러 PR로 진행한 단계는 기존 최종 RESULT에 범위·최종 판정·중요한 실패/제약·구현 커밋·검증 근거를
  요약한다. 개별 PR의 상세 기록은 링크한다. 관련 ADR·안내는 해당 내용이 바뀔 때만 갱신한다.
- 과거 RESULT의 미완료 표기만으로 종료 단계를 재개하거나 현재 작업을 만들지 않는다.
  후속 merge·최종 검증·폐기 결정을 대조해 승인된 후속만 이슈에 기록한다.
- 계획은 실행 결과에 맞춰 소급해 고치지 않는다. 변경된 판단은 날짜·이유·후속 근거를 구분해 남긴다.
  고정 snapshot의 source를 현재 HEAD로 바꾸지 않으며, 출처 미상은 미상으로 남긴다.

### 9.4. 통합·삭제 기준

- 완료 PLAN/DESIGN, 중간 RESULT·조사·CHECKPOINT·HANDOFF는 영구 보존을 기본값으로 삼지 않는다.
  문서 정리 범위 안에서 다음 내용의 소유 위치를 파일별로 확인한 뒤 통합·삭제한다.
  - 유효한 결정 → 기존 ADR·계약 문서. 장기 결정이 아닌 구현 선택은 최종 결과·PR에 남긴다.
  - 실제 변경·실패·승인·검증 → 최종 RESULT·PR의 요약과 원문 고정 Git 링크.
  - 반복 절차 → 현행 개발·운영 안내.
  - 미완료 요구·후속 → 해당 이슈와 필요한 미완료 계획. 미이관 항목은 WORK에 보존한다.
- 검증의 최종 판정·중요 실패·제약은 최종 소유 문서나 PR에서도 읽을 수 있어야 한다.
  과거 세부 내용은 전체 commit SHA·원래 경로를 포함한 링크로 보존하며, 만료되는 CI artifact만
  근거로 남기거나 단순히 “Git 이력에 있음”이라고 적고 삭제하지 않는다.
- 삭제 이유와 대체 위치는 기존 완료 지도/결과 또는 해당 정리 PR에 남긴다.
  유입 링크·anchor·인덱스를 같은 변경에서 이관하고 실제 대상과 고정 source를 확인한다.
- 파일명·나이·낡은 status·유입 링크 수만으로 삭제하지 않는다. 고유 근거와 미완료 요구의
  보존 위치가 확인되지 않으면 보존하고 미해결 이유를 남긴다.
- 문서 통합·삭제는 명시된 정리 범위에서 수행한다. 기능 PR에 무관한 정리를 끼워 넣거나
  archive 폴더로 옮기는 것만으로 정리 완료로 계산하지 않는다.

### 9.5. 공통 변경 원칙

- 변경 전 관련 constitution/architecture/implementation 문서를 읽는다.
- 기존 문서의 의미를 조용히 바꾸지 않는다. 개정·대체 이유와 원래 근거를 추적할 수 있게 남긴다.
- 자동 분석 도구의 “unused” 결과만으로 파일/패키지를 삭제하지 않는다. import, config, CLI, peer dependency, 향후 계획을 함께 확인한다.
- 기능 하나와 무관한 대규모 정리·이름 변경·추상화 도입을 끼워 넣지 않는다.
- 사용자에게 보고할 때 실제 실행한 명령과 결과만 적는다. 실행하지 않은 검증을 통과했다고 보고하지 않는다.

## 10. 설정 파일 배치

설정 파일을 미관만을 이유로 일괄적으로 `configs/`로 이동하지 않는다. Next.js, TypeScript,
Oxlint, Oxfmt, Vitest, Drizzle Kit, Steiger, Sentry, shadcn CLI처럼 프로젝트 루트에서
자동 탐색하는 도구의 진입점은 루트에 유지한다.

- `next.config.ts`, `tsconfig.json`, `oxlint.config.ts`, `.oxfmtrc.json`,
  `vitest.config.ts`, `drizzle.config.ts`,
  `steiger.config.ts`, `components.json`, `sentry*.config.ts`는 루트가 기본 위치다.
  Oxlint는 공식 nested config로 workspace별 설정을 선택하고 공통 preset을 공유한다.
- 애플리케이션의 런타임 설정·feature flag·환경변수 해석은 `src/shared/config`에 둔다. domain- 또는
  route 전용 설정은 해당 slice의 `config/` 또는 route-private `_config/`에 둔다.
- 별도 `configs/`가 필요하면 CI/스크립트 등 명시적인 `--config` 호출이 보장되는 설정만 둔다.
- 설정을 이동할 때는 package script, IDE 자동 탐색, CI, 경로 기준(`tsconfigRootDir` 등)을 함께 갱신하고 검증한다.
