# M0~M6 실행 환경과 애플리케이션 구조 전환

2026년 8월부터 9월까지 공개 화면과 관리자 화면이 한 앱에 있던 시기에 무엇을 옮겼고 어디까지 확인했는지 기록한다. 당시 문서의 ‘현재’, ‘다음 PR’과 미완료 표시는 각 검사 시점의 기록이다. 지금 구현할 때는 [아키텍처 인덱스](../architecture/00-document-index.md)와 [도메인 명세](../domain/DOMAIN_SPECIFICATION.md)를 따른다.

## M0~M1 · 실행 환경 전환

**M0**는 8월 29일 [기준 소스](https://github.com/goldmayo/oioi-bwg/commit/70d393d7031bef6aa785f88f068be507765e2bf0)의 경로, 데이터 접근, 인증, 자산, 환경 설정, 시험과 배포 파일을 정적으로 조사했다. 화면은 Next.js App Router를 사용했지만 실행과 배포는 Vinext·Vite·Cloudflare Workers에 의존했다. M0에서 실제 서버를 기동하거나 운영 상태를 검증하지 않았다.

**M1**은 [#15](https://github.com/goldmayo/oioi-bwg/pull/15)에서 Next.js 16의 Node 독립 실행 방식으로 옮겼다. Worker와 Hyperdrive 바인딩을 제거하고 PostgreSQL 연결을 프로세스 단위로 초기화했다. 변경 후 데이터 갱신에 쓰던 Next 캐시 호출과 기존 Cloudflare 배포 경로도 제거했다.

- 타입 검사·린트·단위 시험 21건·빌드가 통과했다. 처음에는 정적 CSS와 JS가 404를 반환했다. 공개 파일과 정적 빌드 산출물을 실행 디렉터리에 함께 배치하고 서버를 다시 시작해 복구했다.
- 홈·더보기·검색 로봇 안내·사이트맵·관리자 진입점의 HTTP 200을 확인했다. 전체 14개 경로의 브라우저 조작, 관리자 로그인과 편집·업로드, 운영 배포는 이때 검증하지 않았다.

## M2 · 화면과 기능의 책임 분리

[#16](https://github.com/goldmayo/oioi-bwg/pull/16)에서 기존 URL과 언어 경로를 유지했다. 페이지 14개와 렌더링 경계를 조사한 뒤 한 화면에서만 쓰는 UI는 해당 경로로, 루트 전용 처리는 앱으로 옮겼다. 앨범·곡·응원법의 공용 모델과 UI를 분리하고 가사 편집 동작은 기능에 두었다. 당시 미사용 후보와 재사용 훅은 별도 검토 대상으로 남겼다.

| 검사 시점 | 관찰과 처리 |
| --- | --- |
| 구조 검사 도입 | 규칙 시험 일곱 건은 통과했지만 기존 슬라이스 구조 위반 다섯 건으로 종합 검사가 막혔다. |
| 기능별 파일 이동 | 구조 검사와 빌드가 통과했다. 공용 폴더와 기존 컨테이너에 린트 오류 38건, 경고 네 건이 남았다. |
| 공용 영역 재분류 | 린트 오류는 0건으로 줄었고 함수 길이 경고 네 건은 유지했다. 인계 시 독립 서버의 12개 경로에서 HTTP 200을 확인했다. |

[후속 문서 감사](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/DOCUMENTATION-CLEANUP-RESULT.md#L85-L90)는 M1 `1e285317`과 M2 `bad88499`의 통합을 확인했다. 초기 결과에 남은 미병합 표시로 단계를 재개하지 않는다. 병합 사실은 당시 미실시한 사용자 검증의 통과를 뜻하지 않는다.

## M3~M4 · 서버 접근과 공개 API

[전환 전 서버 설계 §§45~47](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/oioi-bwg-architecture-clean-v1/06-server-data-access-architecture.md#L1542-L1617)은 `shared/api/db/drizzle` 아래의 초기화·스키마·조회·변경 코드와 기능별 Server Action에 섞인 책임을 분리할 대상으로 지목했다. Drizzle 스키마와 타입, 필요한 열만 선택하는 관계 조회, PostgreSQL 제약은 유지했다.

- **M3 [#18](https://github.com/goldmayo/oioi-bwg/pull/18)** · DB 연결과 스키마는 서버 DB 모듈로, SQL은 실행기를 전달받는 저장소로 옮겼다. 서비스가 업무 규칙·트랜잭션·응답 필드를 맡았다. 저장소 안에서 연결을 얻거나 캐시 갱신·로깅·화면용 성공 응답을 만드는 방식을 배제했다. 화면과 액션의 직접 DB 접근을 제거하고 일부 액션은 서비스 호출을 전달하는 용도로 남겼다. 임의의 초기 데이터 주입도 제거했다.
- **검증** · 화면의 저장소·DB 직접 참조가 없고 스키마 생성 결과에 차이가 없음을 확인했다. 단위 시험 21건과 주요 경로 다섯 곳의 응답을 확인했다. 운영 DB를 변경하지 않았다. 당시 곡 주소의 고유성은 [M7 DATA-005](m7/DATA-005.md)로 이어졌다.
- **M4 [#20](https://github.com/goldmayo/oioi-bwg/pull/20)** · 공개 앨범·곡 API의 입력과 응답을 Zod로 검사하고, 공개 대상만 읽도록 했다. 브라우저는 Ky를 통해 호출하고 TanStack Query가 재시도를 담당했다. 서버에서만 필요한 화면은 서비스를 직접 호출했다. 단위 시험 33건, 빌드, 로컬 DB의 앨범·곡 성공 응답과 누락 곡 404를 확인했다. 관리자 변경 API는 M6에 이어졌다.

## M5 · 인증·가입과 이미지 저장소

### 계정과 권한

[#23](https://github.com/goldmayo/oioi-bwg/pull/23)부터 [#28](https://github.com/goldmayo/oioi-bwg/pull/28)까지 계정·프로필·비밀번호 자격 증명 테이블을 추가하고 로컬 PostgreSQL 17에서 제약과 롤백을 확인했다. 당시 정수 계정 ID, Auth.js 세션 식별자, 요청마다 읽은 DB 권한, CASL의 역할별 규칙을 연결했다. 관리자 앨범·곡 서비스에서 인증과 전체 관리 권한을 확인했다. [#36](https://github.com/goldmayo/oioi-bwg/pull/36)의 직렬화된 규칙 전달은 이후 M6 화면에서 사용했다.

[#37](https://github.com/goldmayo/oioi-bwg/pull/37)은 Supabase 세션 처리를 제거하고 저장소만 임시로 분리했다. 이후 Console은 [#510](https://github.com/goldmayo/oioi-bwg/pull/510)에서 Better Auth로 전환했고 [#516](https://github.com/goldmayo/oioi-bwg/pull/516)에서 업무별 인가 판정을 통합했다. 옛 관리자 역할을 현재 위임 범위로 해석하지 않는다.

### 공개 가입과 메일

[#29](https://github.com/goldmayo/oioi-bwg/pull/29)~[#35](https://github.com/goldmayo/oioi-bwg/pull/35)에서 인증번호 발급·검증·소모, 재발급 제한, 계정 생성 트랜잭션을 구현했다. 인증번호는 해시만 저장했다. DB 작업을 마친 뒤 발송하고 제출 거절과 전송 결과 불명을 구분했다. 결과가 불명확할 때는 자동 재발송하지 않았다.

- [#39](https://github.com/goldmayo/oioi-bwg/pull/39)와 [#40](https://github.com/goldmayo/oioi-bwg/pull/40)에서 메일의 텍스트 대체본·HTML 처리와 가입 API 계약 아홉 건을 검사했다. 서비스 모의 시험 뒤에 남은 DB 제약·동시성·실제 롤백 문제는 [M7 검증](m7/RESULT.md)에서 다뤘다.
- 당시 OCI 설정에서 발송·외부 수신은 확인했지만 배포된 앱의 전송부터 수신까지와 여러 메일 앱의 화면 검증은 인계 시 미완료였다. 이후 [P06](CONSOLE.md)에서 공개 Web 가입과 일반 인증을 종료했다. Console 초대 메일의 전송 방식과 실제 수신 판정은 [런타임 계약](../architecture/11-content-i18n-assets-runtime-architecture.md)과 [#498](https://github.com/goldmayo/oioi-bwg/issues/498)에서 확인한다.

### 앨범 이미지

[#38](https://github.com/goldmayo/oioi-bwg/pull/38)에서 서버의 R2 업로드로 전환하고 남은 Supabase 저장소 의존성을 제거했다. 관리 화면에서 시험용 버킷에 올린 이미지 주소의 반영을 확인했고 임시 객체 생성·조회·삭제도 검증했다. 이때 운영 버킷에는 쓰지 않았다. 권한 검사 보완은 [DATA-002](m7/DATA-002.md), 운영 확인은 P06-F1에 기록됐다. 설정은 [로컬 개발 안내](../guide/LOCAL-DEVELOPMENT.md)와 [런타임 계약](../architecture/11-content-i18n-assets-runtime-architecture.md)을 따른다.

## M6 · 관리자 작업과 공개 데이터

- **앨범 [#42](https://github.com/goldmayo/oioi-bwg/pull/42)~[#44](https://github.com/goldmayo/oioi-bwg/pull/44)** · 목록과 변경 API를 도입하고 기존 CRUD 액션과 전체 새로고침을 제거했다. 삭제 성공 시 빈 응답 처리를 바로잡았다. 공용 진입점을 통해 브라우저 전용 Ky 코드가 서버 빌드에 섞여 서버용 쿼리 키와 브라우저 API의 진입점을 분리했다.
- **곡·가사 [#45](https://github.com/goldmayo/oioi-bwg/pull/45)~[#47](https://github.com/goldmayo/oioi-bwg/pull/47)** · 곡 속성과 LRC 원문은 곡 서비스에서 처리했다. 구조화 가사·영상 저장은 별도 API로 분리했다. 권한 거절 후 표시용 권한을 다시 확인하고 편집 중인 입력은 별도 조회 없이 유지했다. 가사 전환 시 단위 시험 95건과 빌드가 통과했다.
- **공개 조회 [#50](https://github.com/goldmayo/oioi-bwg/pull/50)** · 저장 행이 응답에 섞이고 가사 형식 검사를 우회하던 문제와 비공개 곡 노출 경로를 점검했다. 허용 필드로 응답을 구성하고 가사·공개 상태 검사를 보강했다. 단위 시험 99건과 빌드를 확인했다. OCI 운영 확인은 보류했다.
- **폐기된 범위** · [#48](https://github.com/goldmayo/oioi-bwg/pull/48)에서 검토한 Base UI 전환은 M6에서 폐기했다. 당시 공용 요소 교체·Playwright 회귀 검사·Radix 제거를 완료한 것으로 계산하지 않는다.

## M7 이후 · 저장소 오류 처리 정리

[구현 커밋](https://github.com/goldmayo/oioi-bwg/commit/2867d13db6f68452434c09d536f91e63fdd73971)과 [#74](https://github.com/goldmayo/oioi-bwg/pull/74)에서 제약 이름 판별을 DB와 저장소로 옮겼다. 서비스는 알려진 충돌만 업무 오류로 바꾸고 나머지는 기존 오류를 유지했다. 스키마와 외부 응답은 바꾸지 않았다. 관련 시험 39건, 전체 단위 시험 195건, PostgreSQL 17 통합 시험 아홉 건이 통과했고 임시 DB 정리까지 확인했다. 운영 DB에는 접속하지 않았다.

[단계별 판정으로 돌아가기](README.md)

<details>
<summary>통합 전 근거 42건과 당시 판정</summary>

- [M0-INVENTORY](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M0-INVENTORY.md#L381) · 경로·배포·DB·인증 등 이전 대상을 식별한 정적 기준선이며 실행 검증은 포함하지 않았다.
- [M1-RUNTIME-NORMALIZATION-PLAN](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M1-RUNTIME-NORMALIZATION-PLAN.md#L928) · 독립 실행·실제 사용자 흐름을 포함한 완료 조건과 실패 시 진행을 중단하는 기준을 정했다.
- [M1-RUNTIME-NORMALIZATION-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M1-RUNTIME-NORMALIZATION-RESULT.md#L49) · 정적 파일 누락으로 발생한 404를 복구해 다섯 경로가 200을 반환했으나 전체 브라우저 검증은 하지 않았다.
- [M2-ENTITY-BOUNDARY-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M2-ENTITY-BOUNDARY-RESULT.md#L41) · 앨범·곡·응원법 경계를 정리해 구조 검사를 통과했고 미사용 후보와 공용 훅 재평가가 남았다.
- [M2-FSD-FULL-AUDIT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M2-FSD-FULL-AUDIT.md#L78) · 도메인별 슬라이스와 편집 훅 이동을 제안했고 서버 직접 접근을 M3 인계 사항으로 분류했다.
- [M2-HANDOFF](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M2-HANDOFF.md#L58) · 주요 경로 열두 곳의 응답을 확인했지만 사용자 확인을 거친 브랜치 발행과 PR 항목은 열려 있었다.
- [M2-ROUTE-INVENTORY](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M2-ROUTE-INVENTORY.md#L46) · 당시 페이지 14개와 렌더링·오류 경계를 고정하고 DB 직접 접근은 M3에서 다루도록 넘겼다.
- [M2-STRUCTURE-CHECKPOINT-FEATURE-SLICES](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M2-STRUCTURE-CHECKPOINT-FEATURE-SLICES.md#L34) · 기능별 구조 검사와 빌드는 성공했지만 공용 영역 재분류 전 린트 오류 38건과 경고 4건이 남았다.
- [M2-STRUCTURE-CHECKPOINT-SHARED-BOUNDARIES](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M2-STRUCTURE-CHECKPOINT-SHARED-BOUNDARIES.md#L38) · 공용 영역 정리 후 린트 오류가 사라지고 경고 네 건만 남았으며 구조·빌드 검증을 통과했다.
- [M2-STRUCTURE-PLAN](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M2-STRUCTURE-PLAN.md#L86) · 경로와 데이터 계약을 유지하며 구조를 정리하고 DB·캐시·인증 경계를 후속 단계로 넘기는 계획이다.
- [M2-STRUCTURE-REFACTOR-INVENTORY](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M2-STRUCTURE-REFACTOR-INVENTORY.md#L52) · 단일 사용처 UI와 루트 전용 가드 이동을 완료했으나 경로 목록과 인계 정리는 당시 미완료였다.
- [M2-VALIDATION-HARNESS-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M2-VALIDATION-HARNESS-RESULT.md#L89) · 구조 규칙 테스트 일곱 건은 통과했지만 기존 구조 위반 다섯 건으로 종합 검증이 차단됐다.
- [M3-PREFLIGHT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M3-PREFLIGHT.md#L24) · 직접 DB 접근과 행 노출을 서비스·저장소로 옮길 계획이며 인증과 클라이언트 전송은 제외했다.
- [M3-SERVER-FOUNDATION-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M3-SERVER-FOUNDATION-RESULT.md#L91) · 빌드와 주요 경로 응답을 검증하고 화면의 직접 DB 참조가 없음을 확인했다.
- [M4-API-CONTRACT-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M4-API-CONTRACT-RESULT.md#L49) · 공개 앨범·곡 응답과 누락 곡 오류를 로컬 DB에서 확인했다. 관리자 변경과 인증은 제외했다.
- [M5-AUTH-PREFLIGHT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-AUTH-PREFLIGHT.md#L232) · 인증과 저장소 의존성을 분리하고 세션 식별자와 DB 권한의 수명 및 점진적 전환 순서를 정했다.
- [M5-AUTH-SCHEMA-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-AUTH-SCHEMA-RESULT.md#L58) · 로컬 DB에서 계정·프로필·자격 증명 제약과 거부 사례를 검증하고 롤백했으며 운영 적용은 제외했다.
- [M5-AUTHJS-FOUNDATION-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-AUTHJS-FOUNDATION-RESULT.md#L16) · Auth.js 로그인과 최소 세션을 도입했고 요청별 인가와 기존 인증 제거는 후속 단계로 남겼다.
- [M5-CASL-POLICY-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-CASL-POLICY-RESULT.md#L16) · 기존 네 역할의 CASL 규칙과 소유자 조건을 정의했다. 실제 서비스 보안 경계 적용은 후속이었다.
- [M5-COMPLETE-SIGNUP-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-COMPLETE-SIGNUP-RESULT.md#L5) · 검증된 인증 요청을 소모하면서 계정·프로필·자격 증명을 함께 생성했고 화면과 자동 로그인은 제외했다.
- [M5-EMAIL-DELIVERY-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-EMAIL-DELIVERY-RESULT.md#L5) · 회원가입 메일 전송기를 분리해 로컬 실발송을 막았고 이 단계에서는 실제 OCI 호출을 하지 않았다.
- [M5-EMAIL-TEMPLATE-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-EMAIL-TEMPLATE-RESULT.md#L12) · 가입 메일의 텍스트·표 구조와 동적 값 처리를 단위 검증했다. 실제 수신 앱별 화면 검증은 남겼다.
- [M5-EMAIL-TEST-HANDOFF](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-EMAIL-TEST-HANDOFF.md#L8) · 외부 수신은 인프라 설정 차원에서 확인했으나 배포된 앱을 통한 실제 제출·수신은 확인하지 못했다.
- [M5-FE-ABILITY-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-FE-ABILITY-RESULT.md#L5) · 서버의 직렬화 규칙을 받아 화면에서 권한을 구성했다. 실제 관리자 화면 적용과 거절 후 복구는 남겼다.
- [M5-OTP-CHALLENGE-SCHEMA-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-OTP-CHALLENGE-SCHEMA-RESULT.md#L5) · 인증 요청의 상태·만료·시도 횟수와 원문 없는 저장 구조를 정의하고 요청 제한용 테이블을 추가했다.
- [M5-OTP-DELIVERY-INTEGRATION-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-OTP-DELIVERY-INTEGRATION-RESULT.md#L5) · 발송 거절과 제출 결과 불명을 구분해 인증 요청을 처리했다. 외부 전송기는 모의 객체로 검증했다.
- [M5-OTP-USE-CASES-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-OTP-USE-CASES-RESULT.md#L5) · 가입 인증번호의 발급·검증과 재요청 경쟁 방지를 구현했다. 외부 발송과 계정 생성은 포함하지 않았다.
- [M5-R2-ADMIN-IMAGE-UPLOAD-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-R2-ADMIN-IMAGE-UPLOAD-RESULT.md#L30) · 모의 전송과 실제 시험용 저장소 업로드·조회·삭제를 검증했으며 당시 운영 저장소는 사용하지 않았다.
- [M5-REQUEST-CONTEXT-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-REQUEST-CONTEXT-RESULT.md#L16) · 세션 식별자로 DB 권한을 읽어 사용자와 권한만 반환했다. 서비스와 화면의 강제 검사는 뒤로 미뤘다.
- [M5-SECURITY-BOUNDARIES-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-SECURITY-BOUNDARIES-RESULT.md#L5) · 관리자 레이아웃과 앨범·곡 서비스에 인증 및 전체 관리 권한을 검사하는 경계를 적용했다.
- [M5-SIGNUP-API-CONTRACT-TEST-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-SIGNUP-API-CONTRACT-TEST-RESULT.md#L17) · 가입 처리기 시험 아홉 건과 모의 서비스 검증을 기록하고 실제 DB 통합 및 운영 수신 확인을 남겼다.
- [M5-SIGNUP-OTP-API-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-SIGNUP-OTP-API-RESULT.md#L5) · 가입 인증번호 발급·검증 API와 오류 변환을 구현했다. 가입 완료와 OCI 실호출은 단계에서 제외했다.
- [M5-SUPABASE-AUTH-CUTOVER-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-SUPABASE-AUTH-CUTOVER-RESULT.md#L8) · 기존 인증 세션 갱신을 제거하고 저장소만 임시로 분리했다. 운영 환경과 DB는 변경하지 않았다.
- [M6-ADMIN-ALBUM-CLIENT-TRANSPORT-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M6-ADMIN-ALBUM-CLIENT-TRANSPORT-RESULT.md#L36) · 앨범 API를 엔티티로 옮기고 빌드 중 클라이언트 코드가 서버 그래프에 섞인 문제를 진입점 분리로 해소했다.
- [M6-ADMIN-ALBUM-HTTP-CONTRACT-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M6-ADMIN-ALBUM-HTTP-CONTRACT-RESULT.md#L5) · 앨범 관리 API와 중복 오류를 정의했다. 기존 화면과 서버 액션을 유지하고 운영 검증을 보류했다.
- [M6-ADMIN-LYRICS-CLIENT-TRANSPORT-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M6-ADMIN-LYRICS-CLIENT-TRANSPORT-RESULT.md#L5) · 구조화 가사와 영상 식별자 전용 저장 API를 추가하고 권한 거절 후 재조회와 서버 액션 제거를 기록했다.
- [M6-ADMIN-SONG-CLIENT-TRANSPORT-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M6-ADMIN-SONG-CLIENT-TRANSPORT-RESULT.md#L5) · 곡 목록과 변경을 쿼리로 전환하고 서버 액션을 제거했다. 구조화 가사 저장은 분리했다.
- [M6-ADMIN-SONG-HTTP-CONTRACT-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M6-ADMIN-SONG-HTTP-CONTRACT-RESULT.md#L5) · 곡 관리 API를 도입하고 LRC 원문 처리를 서비스로 옮겼다. 대상 행이 없을 때의 오류도 명시했다.
- [M6-BASE-UI-PREFLIGHT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M6-BASE-UI-PREFLIGHT.md#L3) · M6의 Base UI 전환을 명시적으로 폐기했고 실제 컴포넌트 교체와 Radix 제거를 완료 범위에서 제외했다.
- [M6-PUBLIC-DATA-RENDERING-AUDIT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M6-PUBLIC-DATA-RENDERING-AUDIT.md#L64) · 공개 곡 응답의 저장 필드 노출과 가사 검증 우회를 찾아 허용 목록·가사 검증을 적용하고 비공개 곡 문제를 기록했다.
- [OCI-EMAIL-DELIVERY-RUNBOOK](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/OCI-EMAIL-DELIVERY-RUNBOOK.md#L3) · 구 메일 발송 경로의 인증 방식과 외부 수신 성공을 현재 운영 상태로 안내한다. Console 초대와 적용 범위가 다르다.
- [PERSISTENCE-ERROR-BOUNDARY-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/PERSISTENCE-ERROR-BOUNDARY-RESULT.md#L50) · 격리 PostgreSQL에서 가입 충돌 롤백과 앨범·곡의 409 응답을 확인했다. 서비스의 DB 오류 의존성도 검사했다.

</details>
