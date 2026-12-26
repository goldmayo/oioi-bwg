# Console 문서 안내

운영자가 콘텐츠를 관리하고 계정과 작업 결과를 확인하는 앱이다. 처음에는 [누가 어떤 일을 하는지](PRODUCT.md)부터 읽는다.

## 지금 할 일에 맞춰 찾기

| 할 일 | 먼저 볼 자료 |
| --- | --- |
| 로그인·초대·인증기 복구 | [운영자용 인증 안내](../CONSOLE-AUTH.md) |
| 목록·편집 화면 설계와 검수 | [공통 디자인 절차](../DESIGN.md) → [Console 기준](DESIGN.md) · [문구와 출처](../PHILOSOPHY.md) |
| 업무 권한의 범위와 집행 확인 | [Domain §4.5](../migration/DOMAIN_SPECIFICATION.md#45-p12-console-역할과-권한-2026-12-13) → [Auth §30.1](../migration/oioi-bwg-architecture-clean-v1/04-auth-authz-architecture.md#301-p12-console-역할-위임-v113-2026-12-13) |
| 구현 경계와 배포·복구 확인 | [헌법과 구현 계약](../migration/oioi-bwg-architecture-clean-v1/00-document-index.md) · [OCI 운영 절차](../../ops/oci/README.md) |
| 진행 상황과 다음 행동 확인 | [Console 이슈](https://github.com/goldmayo/oioi-bwg/issues?q=is%3Aissue%20is%3Aopen%20label%3Aarea%3Aconsole) · [이관 전 항목](../WORK.md#진행할-작업과-보류) |

## 계획과 근거를 구분해 읽기

- **기획 배경** · [편집기 기능 설계](../migration/implementation/console-guide-editor/DESIGN.md)와 [로드맵](../migration/implementation/console-guide-editor/ROADMAP.md)에서 단계별 의도를 찾는다. [P11 화면 개선](../migration/implementation/console-guide-editor/P11-PLAN.md)과 [P12 계정·보안](../migration/implementation/console-guide-editor/P12-PLAN.md)에는 미확정 제안이 섞여 있다.
- **과거 관찰** · [당시 구조 분석](../migration/implementation/console-guide-editor/CURRENT-STATE.md)은 문서에 명시한 소스 시점의 기록이다.
- **검증 근거** · [완료 작업 지도](../migration/implementation/COMPLETED-DESIGN-INDEX.md)에서 과거 결과를 찾는다. 개별 변경은 [인가 구현·검증 #516](https://github.com/goldmayo/oioi-bwg/pull/516)과 [배포 #517](https://github.com/goldmayo/oioi-bwg/pull/517)처럼 구현 PR과 배포 PR을 나누어 확인한다.

2026-12-26 · Console 문서 담당자가 안내 대상이나 경로가 바뀔 때 갱신한다. [전체 문서](../README.md) · [공개 Web](../web/README.md)
