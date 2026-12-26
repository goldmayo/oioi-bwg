# Console 문서 안내

운영자가 콘텐츠를 관리하고 계정과 작업 결과를 확인하는 앱이다. 처음에는 [누가 어떤 일을 하는지](PRODUCT.md)부터 읽는다.

## 지금 할 일에 맞춰 찾기

| 할 일 | 먼저 볼 자료 |
| --- | --- |
| 로그인·초대·인증기 복구 | [운영자용 인증 안내](../guide/CONSOLE-AUTH.md) |
| 목록·편집 화면 설계와 검수 | [공통 디자인 절차](../DESIGN.md) → [Console 기준](DESIGN.md) · [문구와 출처](../PHILOSOPHY.md) |
| 업무 권한의 범위와 집행 확인 | [Domain §4.5](../domain/DOMAIN_SPECIFICATION.md#45-p12-console-역할과-권한-2026-12-13) → [Auth §30.1](../architecture/04-auth-authz-architecture.md#301-p12-console-역할-위임-v113-2026-12-13) |
| 구현 경계와 배포·복구 확인 | [헌법과 구현 계약](../architecture/00-document-index.md) · [OCI 운영 절차](../../ops/oci/README.md) |
| 진행 상황과 다음 행동 확인 | [Console 이슈](https://github.com/goldmayo/oioi-bwg/issues?q=is%3Aissue%20is%3Aopen%20label%3Aarea%3Aconsole) · [이관 전 항목](../WORK.md#진행할-작업과-보류) |

## 검토안과 구현 근거

- [감사 기준](../domain/DOMAIN_SPECIFICATION.md#183-console-감사-매트릭스)과 [남은 결정](../blueprints/console/AUDIT-PRIVACY.md)을 구분한다. [파형 선택](../blueprints/console/WAVEFORM-SELECTION.md)은 검토안이다. 공동 편집과 승인 절차는 기획 초기다.
- [관리자·인증 전환](../archive/CONSOLE.md)과 [편집기·표·공개 조회](../archive/PRODUCT.md)에서 구현 범위와 보류 사유를 확인한다.
- [인가 구현 #516](https://github.com/goldmayo/oioi-bwg/pull/516)과 [배포 #517](https://github.com/goldmayo/oioi-bwg/pull/517)의 근거는 [초대 실수신 #498](https://github.com/goldmayo/oioi-bwg/issues/498)과 [전환 수용 #502](https://github.com/goldmayo/oioi-bwg/issues/502)에서 확인할 사항과 구분한다.

2026-12-26 · Console 문서 담당자가 안내 대상이나 경로가 바뀔 때 갱신한다. [전체 문서](../README.md) · [공개 Web](../web/README.md)
