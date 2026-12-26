# 이전 작업의 판정과 근거

[현재 문서](../README.md)로 돌아가기 · [전수조사 #521](https://github.com/goldmayo/oioi-bwg/issues/521) · [조사 기준 원문](https://github.com/goldmayo/oioi-bwg/tree/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration)

2026-12-26에 당시 기록과 후속 PR을 대조했다. M은 기술 이전 단계, P는 제품 작업의 추적 번호다.
번호 순서는 완료 순서와 다르다. 병합은 코드 통합, 배포는 대상 환경 반영, 수용은 실제 사용자·운영 조건 확인을 말한다.
과거 검증은 그때의 소스와 환경에 한정한다. 새 운영 검증은 하지 않았다.

## 어디까지 진행했나

| 범위 | 확인한 결과와 한계 | 상세 근거 |
| --- | --- | --- |
| M0~M4 | 현황 조사부터 런타임·구조·서버·HTTP 경계까지 통합했다. M1 당시 수동 사용 검사는 미실시다. | [초기 기반](FOUNDATIONS.md) |
| M5~M6 | 당시 가입·인증과 관리자 API 전환을 구현했다. 공개 가입은 후속 단계에서 종료했고 M6의 Base UI 전환안은 폐기했다. | [인증과 제품 이전](FOUNDATIONS.md) |
| M7 | 데이터 정비 9건은 모두 종료했다. 초기 DATA-008 누락을 보완한 뒤 통합 검증이 통과했다. 이 판정의 범위는 9건이다. | [분석·실패·재검증과 개별 원장](m7/RESULT.md) |
| M8~M9 | 런타임·저장소·OCI 배포는 항목별 증거를 확인했다. 초기 계획의 모든 정리·복구 조건을 일괄 완료로 판정할 근거는 부족하다. | [개발환경과 빌드](PLATFORM.md) · [배포와 관측](OPERATIONS.md) |
| P01~P05 | Web과 Console 분리 및 MFA 도입을 완료했다. 최초 인증 방식은 P12에서 전환했다. | [Console 이력](CONSOLE.md) |
| P06 | A~F 운영 전환을 종료했다. E2의 최초 판정은 철회됐고 E3가 후속 근거다. G의 계정 운영안은 P12에서 대체했다. | [운영 전환](CONSOLE.md) · [당시 G 원문](P06-G-PLAN.md) |
| P07 | 구현과 로컬 검증 이후 [배포 #285](https://github.com/goldmayo/oioi-bwg/pull/285)와 공개 조회 대조까지 진행했다. | [응원법 데이터](PRODUCT.md) |
| P08 | 서버 생성 경로를 중지하고 로컬 생성·JSON 등록을 운영에 반영했다. VM 구성 회수는 보류했다. | [파형과 작업 도구](PRODUCT.md) |
| P09~P10 | 노트 편집기와 확정 QA 변경을 배포했다. 영상 청취 수용과 박자 기반 선택은 별도다. | [편집기와 선택 범위](PRODUCT.md) |
| P11 | 공통 셸과 화면 개선을 진행했다. 테이블 누적 변경도 [#477](https://github.com/goldmayo/oioi-bwg/pull/477)에서 병합했다. 후속 UX 범위는 남아 있다. | [목록·화면 작업](PRODUCT.md) |
| P12 | 계정·초대·인가 구현과 배포를 확인했다. 실수신 [#498](https://github.com/goldmayo/oioi-bwg/issues/498)과 위임 관리자 수용 [#502](https://github.com/goldmayo/oioi-bwg/issues/502)은 따로 추적한다. | [인증 전환과 권한](CONSOLE.md) |

## 기존 정리 이력

- 2026-10-26 정리에서 완료 계획·설계 29개, 인계 1개와 폐기 안내 5개를 회수하고, 역공학 중복 사본 8개를 정리했다. [당시 파일별 대응 지도](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/COMPLETED-DESIGN-INDEX.md#L35)는 더 이른 원문과 당시 결정을 추적하는 근거다.
- 같은 시기 초안에 남은 M1·M2 미확인 표시는 [통합 이력 재검토](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/DOCUMENTATION-CLEANUP-RESULT.md#L85)로 정정됐다. 초기 제품 시안·분석의 승인 여부까지 보충하지 않는다.
- 2026-12-14부터 새 작업 상태는 [Issues](https://github.com/goldmayo/oioi-bwg/issues)가 소유한다. [WORK](../WORK.md)는 개발 절차와 미이관 항목을 찾는 곳이다.
- [#519](https://github.com/goldmayo/oioi-bwg/pull/519)에서 제품별 안내와 디자인 기준을 분리했다. [#520](https://github.com/goldmayo/oioi-bwg/issues/520)에서는 완료·중단 근거를 주제별로 통합하고, 검토안과 현재 기준이 같은 위치에서 관리되던 문제를 정리한다.

## 추적 방법

각 이력의 원문 링크는 조사 시점의 파일과 근거 행을 고정한다. 원문 안에 별도 소스 커밋이 있으면 그 시점이 해당 실험의 기준이다.
당시 판단을 수정할 때는 정정 사유와 후속 근거를 붙인다. 이 목록에 새 PR마다 실행 기록을 쌓지 않는다.
운영 수용을 기다리는 [소스맵 기록](../migration/implementation/OBSERVABILITY-SENTRY-SOURCEMAPS-RESULT.md)은 [관측 이력](OPERATIONS.md)에서 후속 실험과 함께 읽는다.

## 기존 검증 자료

문서 밖 PR과 증거 링크를 보존하기 위해 아래 자료는 원래 위치를 유지한다. 디렉터리에 남아 있다는 사실은 해당 계획이 진행 중이라는 뜻이 아니다.

- [공용 테이블·홈 이미지·글꼴](../migration/implementation/assets/) · [Console 화면·파형·편집기 측정](../migration/implementation/console-guide-editor/evidence/)
- [Console 화면과 알림 자료](../migration/implementation/console-guide-editor/) · [역공학 자료의 기준과 한계](../reverse-engineering/README.md)

<details>
<summary>통합 전 근거 5건과 당시 판정</summary>

- [README-IMPLEMENTATION-START](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/oioi-bwg-architecture-clean-v1/README-IMPLEMENTATION-START.md#L11) · P07~P10을 미착수로 안내하나 P07 결과와 P08 배포 [#360](https://github.com/goldmayo/oioi-bwg/pull/360)이 이미 있다.
- [COMPLETED-DESIGN-INDEX](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/COMPLETED-DESIGN-INDEX.md#L46) · 삭제한 설계별로 원문 고정 링크와 삭제 이유, 실제 결정 및 검증 근거를 연결했다.
- [DOCUMENTATION-CLEANUP-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/DOCUMENTATION-CLEANUP-RESULT.md#L85) · P07 전 정리에서 M1·M2의 후속 통합을 확인하고 미확인 판정을 정정했다. 전체 검증을 뜻하지 않는다.
- [DOCUMENTATION-GOVERNANCE-AUDIT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/DOCUMENTATION-GOVERNANCE-AUDIT.md#L15) · 특정 커밋 기준으로 문서 수와 중복·보류 누락을 조사했다. 이후 정리와 원래 감사 수치를 구분했다.
- [DOCUMENTATION-VERIFICATION-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/DOCUMENTATION-VERIFICATION-RESULT.md#L14) · 일반 Markdown 변경만 분리하고 혼합 변경과 파일 모드 예외를 검증했다. 당시 Git 훅 시험 근거가 있다.

</details>
