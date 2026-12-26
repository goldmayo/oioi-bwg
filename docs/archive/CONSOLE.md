# Console 분리와 관리자 인증 전환 이력

2026년 10월에는 Web에서 관리 기능을 분리해 두 앱을 함께 배포했고, 12월에는 Console의 계정 체계와 인가 방식을 교체했다. 이 문서는 각 전환의 최종 판정과 한계를 기록한다. 현재 업무는 [Console 안내](../console/README.md), 권한은 [Domain §4.5](../domain/DOMAIN_SPECIFICATION.md#45-p12-console-역할과-권한-2026-12-13), 배포는 [운영 안내](../../ops/oci/README.md)를 따른다.

## P01~P04 · 한 앱에서 두 앱으로

| 단계 | 결과와 근거 | 당시 검증의 한계와 후속 |
| --- | --- | --- |
| P01 Web 이동 | [#106](https://github.com/goldmayo/oioi-bwg/pull/106)에서 원본 268개를 `apps/web`으로 옮겼다. [#107](https://github.com/goldmayo/oioi-bwg/pull/107) 통합 후 재검증했고 [#108](https://github.com/goldmayo/oioi-bwg/pull/108)에서 검증한 이미지와 같은 이미지로 첫 개발 환경 배포를 마쳤다. | 로컬 Docker 접근이 없어 컨테이너와 PostgreSQL 검증을 CI로 넘겼다. 이때 Console은 아직 없었다. |
| P02 공용 설정 | [#110](https://github.com/goldmayo/oioi-bwg/pull/110)에서 공용 설정과 앱별 검사를 나눴다. 폰트 연결 실패 후 전체 검증을 다시 통과했다. 공용 모의 모듈만 바뀔 때의 검사 누락과 Git 환경 상속을 보완했다. | 빌드·캐시 재검사와 실제 오류 추적 서비스 업로드는 별개였다. |
| P03 계약과 서버 | [#111](https://github.com/goldmayo/oioi-bwg/pull/111)에서 스키마·DTO를 분리하고 [#112](https://github.com/goldmayo/oioi-bwg/pull/112)에서 서버 코어를 옮겼다. PostgreSQL 테스트가 패키지를 찾지 못한 문제는 루트 의존성 선언과 실제 내보내기 경로 검사로 보완했다. | 요청·HTTP 처리는 앱에 남겼다. 로컬 검증에는 외부 DB를 거절한 결과가 포함된다. |
| P04 관리 앱 | [#113](https://github.com/goldmayo/oioi-bwg/pull/113)의 독립 세션과 셸에 [#114](https://github.com/goldmayo/oioi-bwg/pull/114)의 앨범·곡 관리, [#115](https://github.com/goldmayo/oioi-bwg/pull/115)의 가사 편집기를 연결했다. 테스트 응답 처리 오류를 고친 뒤 두 앱의 실제 PostgreSQL·브라우저 흐름과 격리 DB 정리를 확인했다. | 재편집 시 낡은 값, 영상 교체 후 오판, 401 뒤 권한 캐시를 리뷰에서 보완했다. 영상은 대역을 썼다. 초안 보존은 기존 탭의 메모리까지였다. |

## P05 · 공개 전 로컬 인증 검증

- **저장과 회수** · [#121](https://github.com/goldmayo/oioi-bwg/pull/121)의 MFA 테이블 위에 인증기 비밀 보호, 일회용 코드 검증과 단일 소모를 구현했다. 두 요청의 경합과 변경 실패 시 전체 복구를 PostgreSQL로 검사했다. [#124](https://github.com/goldmayo/oioi-bwg/pull/124)에서는 CLI 두 개가 동시에 회수할 때 한 요청만 성공하는지 확인했다. 잠금 대기 집계 누락을 보완했다. 서비스 밖에서 DB에 직접 쓰는 경우의 버전 보호는 별도 과제였다.
- **로그인** · [#125](https://github.com/goldmayo/oioi-bwg/pull/125)에서 구 Auth.js 세션으로 권한 회수 전 200, 회수 뒤 401을 확인했다. [#126](https://github.com/goldmayo/oioi-bwg/pull/126)에서 로그인 시도 제한과 요청 출처 검사를 추가하고 CI의 빌드 산출물 경로를 고쳤다. 등록과 로그인을 두 단계로 바꾸면서 옛 버튼을 기다리던 검사도 수정했다. 이때의 단일 프로세스 제한과 구 세션 형식은 전환 전 기준이다.
- **개발 환경** · 로컬 실행 명령은 기존 계정을 보존하며 미적용 이관 네 건을 처리했다. 로그인 폼은 입력·인증 정보 폐기를 분리한 뒤 타입 오류를 수정했다. 현재 실행 방법은 [로컬 개발환경](../guide/LOCAL-DEVELOPMENT.md)을 따른다. 실물 인증기와 외부 접속은 P06에서 확인했다.

## P06 · 두 앱 배포와 Web 인증 종료

**2026-10-25에 A~F를 종료했다.** [#246](https://github.com/goldmayo/oioi-bwg/pull/246)에서 실제 서비스를 전환했고 [#247](https://github.com/goldmayo/oioi-bwg/pull/247)과 [#248](https://github.com/goldmayo/oioi-bwg/pull/248)에서 결과를 정리했다. 준비표의 빈 항목이나 중간 기록의 대기 표시는 그때의 상태다.

| 단계 | 운영 결과와 중요한 실패·복구 |
| --- | --- |
| A · 실행 이미지 | [#134](https://github.com/goldmayo/oioi-bwg/pull/134)에서 두 앱의 이미지와 시작·준비 상태를 검사했다. 로컬 의존성 경로와 포트 충돌을 해소했다. 외부 도구 다운로드 오류는 실패한 CI 작업을 재실행해 통과했다. |
| B0 · 접근 경계 | 재부팅 후에도 호스트에서 정상 접근할 수 있는 메타데이터를 앱에서는 차단함을 확인했다. 이미지 게시가 거절돼 승인된 기존 정책으로 복원한 뒤 두 저장소 게시·조회와 신규 원격 명령 실행을 확인했다. 권한 축소안의 어떤 조건이 원인이었는지는 확정하지 못했다. |
| B1~B2 · 배포와 복구 | 두 ARM64 후보를 같은 소스에서 검증하고 앱별 설정과 두 이미지 식별자를 함께 전달했다. 첫 배포 실패 뒤 이전 상태로 복귀했고 정상 공동 배포를 마쳤다. [#159](https://github.com/goldmayo/oioi-bwg/pull/159)의 의도한 실패에서는 종료 코드 20과 두 앱 복구를 확인했다. 재부팅 뒤 상태와 차단도 재검증했다. 실패한 배포에 성공 기록을 발급하지 않았다. |
| B · 이미지 재사용 | 변경 조합 네 가지는 CI에서 검증했다. Git 시험 환경이 실제 작업 참조를 변경한 사고는 전송 전에 중단하고 복구한 뒤 환경 격리 검사를 추가했다. 위 VM 복구 시험은 새 이미지 두 개를 썼으므로 재사용 실증에 포함하지 않았다. |
| C · HTTPS 공개 | 첫 인증서 발급에 실패해 외부 차단 상태로 복구했다. 인증 요청 예외 적용 후 재발급에 성공했다. [#171](https://github.com/goldmayo/oioi-bwg/pull/171) 보안 패치를 거쳐 [#175](https://github.com/goldmayo/oioi-bwg/pull/175)에서 공개를 유지하고 [#182](https://github.com/goldmayo/oioi-bwg/pull/182)에서 로그인 화면을 갱신했다. 그때 미확인이던 실물 로그인과 쿠키 격리는 D와 F에서 보완했다. |
| D · 인증기 복구 | 설정 후보의 읽기 권한 오류를 적용 전에 바로잡았다. 인증기 회수·재등록, 옛 세션 거절, 같은 키와 HTTPS 설정 복구를 확인했다. 사용자가 로그인·목록 조회·로그아웃과 재접근 시 로그인 요구를 확인했다. |
| E · 공개 Web | [#189](https://github.com/goldmayo/oioi-bwg/pull/189)에서 관리와 가입을 닫았지만 일반 로그인은 남아 있어 완료 판정을 철회했다. [#193](https://github.com/goldmayo/oioi-bwg/pull/193)에서 Web 인증을 제거했다. 앱 직접 요청은 404, 앞단 차단은 403이었다. 쿠키 조건을 달리한 88건에서 인증 쿠키가 발급되지 않았다. |
| F · 주소 전환 | [#246](https://github.com/goldmayo/oioi-bwg/pull/246)에서 두 이미지와 배포 기록을 대조했다. www와 기본 도메인 리디렉션, Console 업로드와 쿠키 격리를 확인했다. 이전 Web Worker 두 개와 임시 공개 경로를 종료하고 기존 데이터와 이미지 자산은 보존했다. |

당시 별도 범위로 남긴 항목은 게시·DB 권한 세분화, 장시간 부하와 두 회선의 제한 소진 실험이다. 이전 [#193](https://github.com/goldmayo/oioi-bwg/pull/193)의 설정만으로는 이미지 저장소까지 온전히 복구됨을 보장할 수 없었다. 인증서 갱신은 [현행 운영 절차](../../ops/oci/web-cutover.md)를 확인한다.

## P06-G에서 P12로 · 계정과 인가

[계정 관리 원안](P06-G-PLAN.md)은 당시의 근거로 남겼다. Domain §4.4와 §5의 기존 `ADMIN` 표기는 전환 전 계정 역할이었다. 모든 관리자에게 계정 관리를 허용한다는 초기 제안은 역할 위임 계약으로 대체됐다.

1. **인증 전환** · [#503](https://github.com/goldmayo/oioi-bwg/pull/503)에서 초대·복구와 역할 위임을 통합했다. [#508](https://github.com/goldmayo/oioi-bwg/pull/508)에서 인증을 중단하고 [#509](https://github.com/goldmayo/oioi-bwg/pull/509)에서 기존 관리자 본인의 최초 슈퍼관리자 지정을 기록했다. [#510](https://github.com/goldmayo/oioi-bwg/pull/510)에서 Better Auth로 전환해 로그인·MFA와 관리자 목록을 확인한 뒤 외부 HTTPS를 다시 열었다. 구 세션 경로는 404, 인증 없는 관리자 목록은 401이었다. 파형 작업자는 중지 상태를 유지했다.
2. **초대와 화면** · [#512](https://github.com/goldmayo/oioi-bwg/pull/512)에서 초대 메일 설정을 활성화했다. [#514](https://github.com/goldmayo/oioi-bwg/pull/514) 배포 뒤 운영 브라우저에서 관리자 계정 메뉴와 세 탭, 초대 창을 닫을 때의 초점 복귀를 확인했다. 계정 변경과 실제 메일 발송은 하지 않았다.
3. **인가 통합** · [#516](https://github.com/goldmayo/oioi-bwg/pull/516)에서 기존 위임 조합 9개를 유지하며 화면과 서버가 업무별 판정 함수를 공유하도록 했다. 권한 변경·회수, 동일 계정 재인증과 초안 복구를 검증했다. 이미지 저장소와 CDN은 모의 응답으로 확인했다. [#517](https://github.com/goldmayo/oioi-bwg/pull/517)에서 검증한 두 이미지와 배포 기록이 일치했다. 배포 후 확인은 공개 홈·로그인 화면과 비로그인 이동까지였다.

실제 초대 수신과 등록은 [#498](https://github.com/goldmayo/oioi-bwg/issues/498), 첫 위임 관리자의 업무별 허용·거절과 회수는 [#502](https://github.com/goldmayo/oioi-bwg/issues/502)에서 추적한다. [감사와 개인정보 보호 검토안](../blueprints/console/AUDIT-PRIVACY.md)은 기존 계정 이벤트 기록에서 확장할 후보를 다룬다. 공동 응원법 편집과 승인 절차는 기획 초기이며 담당자·소유권·승인 조건·추가 위임은 정하지 않았다.

[단계별 판정으로 돌아가기](README.md)

<details>
<summary>통합 전 근거 34건과 당시 판정</summary>

- [CONSOLE-LOCAL-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/CONSOLE-LOCAL-RESULT.md#L15) · 로컬 실행 명령이 기존 계정을 보존한 채 미적용 이관 네 건을 처리하고 로그인 화면을 열었다.
- [LOGIN-FORM-REFACTOR-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/LOGIN-FORM-REFACTOR-RESULT.md#L15) · 구 로그인 폼의 요청과 상태 처리를 모델로 옮겼고 초기 타입 오류를 보완해 검증을 마쳤다.
- [P01-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P01-RESULT.md#L18) · Web 원본 268개를 옮겼고 통합 후 재검사했으나 로컬 Docker와 PostgreSQL 검사는 실행하지 못했다.
- [P02-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P02-RESULT.md#L121) · 공용 설정 분리 뒤 모의 모듈만 바뀔 때 검사가 빠지는 결함을 보완하고 검증을 다시 통과했다.
- [P03-CONTRACTS-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P03-CONTRACTS-RESULT.md#L19) · 스키마와 DTO 다섯 파일을 공용 계약으로 옮겼다. 외부 DB 차단과 로컬 Docker 미실행을 기록했다.
- [P03-SERVER-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P03-SERVER-RESULT.md#L70) · 공통 서버 분리 후 통합 테스트에서 패키지를 찾지 못해 의존성을 보완하고 로컬 검증을 통과했다.
- [P04-A-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P04-A-RESULT.md#L14) · Console 셸과 독립 세션을 구성했지만 로컬 DB 검증과 공개 배포는 다음 단계에 남겼다.
- [P04-B-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P04-B-RESULT.md#L15) · 앨범·곡 관리와 업로드를 Console로 이관하고 비로그인 거절을 확인했다. 실제 파일 전송은 제외됐다.
- [P04-C-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P04-C-RESULT.md#L43) · 두 앱 편집 흐름과 세션을 실제 PostgreSQL 및 브라우저로 검증했다. 외부 영상에는 대역을 썼다.
- [P04-REVIEW-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P04-REVIEW-RESULT.md#L21) · 폼 재편집, 영상 교체, 인증 만료의 재현 실패를 보완했다. 초안 보존은 기존 탭 메모리에 한정했다.
- [P05-A-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P05-A-RESULT.md#L13) · MFA 테이블과 버전 검사를 추가했고 직접 SQL까지 버전 증가를 보장하지 못하는 한계를 기록했다.
- [P05-B1-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P05-B1-RESULT.md#L15) · MFA 암호화와 일회용 코드 검증을 분리해 시험했다. 잠금 파일 오류를 수정했고 DB 소모는 B2로 넘겼다.
- [P05-B2-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P05-B2-RESULT.md#L23) · 실제 PostgreSQL에서 동일 코드의 단일 소모와 회수 경합, 변경 실패 시 원상 복구를 검증했다.
- [P05-B3-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P05-B3-RESULT.md#L21) · 관리 CLI의 동시 회수와 오래된 요청 거절을 확인했다. 잠금 대기 집계 오류를 고쳐 재검증했다.
- [P05-C1-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P05-C1-RESULT.md#L33) · 구 Auth.js 경로에서 일회용 코드 재사용과 권한 회수 후 기존 세션의 재접근 거절을 확인했다.
- [P05-C2-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P05-C2-RESULT.md#L51) · 로그인 요청과 직접 호출이 제한을 공유하는지 확인했다. CI 산출물 복원 경로의 오류도 보완했다.
- [P05-D-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P05-D-RESULT.md#L70) · 구 등록·로그인 화면의 첫 버튼 변경으로 CI가 실패해 검사 경로를 고쳤고 로컬에서 재확인했다.
- [P06-A-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-A-RESULT.md#L38) · 두 앱 실행 이미지 검증에서 외부 도구 다운로드 실패가 발생했고 같은 검사를 재실행해 통과했다.
- [P06-B0-1-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-B0-1-RESULT.md#L175) · 실제 재부팅 후에도 메타데이터 차단과 Web 정상 동작을 확인했다. Console 검증은 뒤이어 진행했다.
- [P06-B0-2-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-B0-2-RESULT.md#L224) · 이미지 게시 권한 거절 뒤 정책을 복원하고 재시도해 통과했다. 최소 권한 조정은 별도 보류했다.
- [P06-B1-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-B1-RESULT.md#L55) · 두 ARM64 이미지 후보가 같은 소스와 실행에서 나온 사실을 검증했다. 당시 VM 적용은 제외됐다.
- [P06-B2-1-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-B2-1-RESULT.md#L16) · 두 앱 이미지 식별자를 함께 전달하고 실패·취소·시간 초과를 성공으로 처리하지 않도록 검사했다.
- [P06-B2-2-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-B2-2-RESULT.md#L13) · 앱별 환경 설정 생성과 잘못된 입력 거절을 검증했다. 실제 설치와 두 앱의 동시 복구는 제외됐다.
- [P06-B2-3-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-B2-3-RESULT.md#L379) · [#159](https://github.com/goldmayo/oioi-bwg/pull/159)에서 의도한 점검 실패로 배포가 실패했고 두 앱이 함께 복구됐다. 재부팅 뒤에도 정상 동작했다.
- [P06-C-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-C-RESULT.md#L13) · 본문 말미의 미완료 판단은 이후 D와 F의 실물 로그인·쿠키 격리 확인으로 해소돼 C가 종료됐다.
- [P06-D1-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-D1-RESULT.md#L122) · 실물 인증기 회수와 재등록 뒤 사용자 로그인·조회·로그아웃을 확인했고 HTTPS 설정을 복구했다.
- [P06-E1-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-E1-RESULT.md#L12) · [#189](https://github.com/goldmayo/oioi-bwg/pull/189)에서 공개 가입은 막았지만 일반 로그인은 유지했다. 이후 사용자 정정으로 종료 범위가 확대됐다.
- [P06-E2-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-E2-RESULT.md#L202) · 일반 로그인을 남긴 초기 종료 보고를 철회했다. Web 인증 전체를 닫는 작업은 E3로 이어졌다.
- [P06-E3-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-E3-RESULT.md#L140) · Web 로그인·인증·관리 요청이 거절되고 88건에서 인증 쿠키가 발급되지 않음을 운영에서 확인했다.
- [P06-F1-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-F1-RESULT.md#L14) · 사용자 웹 주소를 전환하고 기존 두 Worker와 임시 공개 경로를 종료했다. 복구 이미지의 한계도 기록했다.
- [P06-NEXT-SECURITY-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-NEXT-SECURITY-RESULT.md#L87) · [#170](https://github.com/goldmayo/oioi-bwg/pull/170) 보안 패치와 [#171](https://github.com/goldmayo/oioi-bwg/pull/171) 배포에서 두 앱의 실제 버전과 상태를 확인했다. 후속 전환은 제외됐다.
- [P06-PREPARATION](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-PREPARATION.md#L14) · 초기 준비표와 당시 승인별 실행 순서, 이후 완료한 HTTPS 검증 준비가 함께 남아 있다.
- [P06-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-RESULT.md#L13) · P06 A~F의 운영 전환을 종료하고 계정 관리, 권한 강화와 부하 실험 등 별도 후속을 구분했다.
- [P06-REUSE-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-REUSE-RESULT.md#L57) · 배포 후보 재사용 검사 중 Git 환경 상속으로 실제 작업 참조가 바뀌어 복구하고 회귀 시험을 추가했다.

</details>
