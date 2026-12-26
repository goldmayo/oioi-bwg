# 문서 안내

## 어떤 화면을 바꾸나요?

| 제품 | 기능과 사용자 흐름 | 화면을 설계할 때 |
| --- | --- | --- |
| [공개 Web](web/README.md) | [곡 탐색과 응원 참여](web/PRODUCT.md) | [읽기·재생·상태 표현](web/DESIGN.md) |
| [Console](console/README.md) | [관리 업무와 접근 범위](console/PRODUCT.md) | [탐색·편집·결과 확인](console/DESIGN.md) |

두 제품 모두 [서비스 철학과 문구](PHILOSOPHY.md)와 [공통 디자인 절차·검수표](DESIGN.md)를 따른다.
제품 범위가 바뀌면 해당 제품의 PRODUCT를, 반복 적용할 화면 기준이 바뀌면 그 제품의 DESIGN을 갱신한다.
문서의 위치나 읽는 순서가 달라지면 해당 제품의 README와 이 안내를 함께 확인한다.

## 어디에서 결정하고 기록하나요?

- **업무 규칙**은 [Domain](domain/DOMAIN_SPECIFICATION.md), **구현 계약**은 [헌법과 active architecture](architecture/00-document-index.md)에서 확인한다. 정책이 문서에 있어도 화면 구현이나 배포까지 끝났다는 뜻은 아니다.
- **상태와 다음 행동**은 [GitHub Issues](https://github.com/goldmayo/oioi-bwg/issues), **개발 흐름과 미이관 작업**은 [WORK](WORK.md#개발-흐름), **실행과 문서 수명**은 [AGENTS](../AGENTS.md#9-문서-및-변경-원칙)를 따른다.
- **개발·운영**은 [로컬 개발환경](guide/LOCAL-DEVELOPMENT.md), [Console 인증·복구](guide/CONSOLE-AUTH.md), [OCI 운영](../ops/oci/README.md), [www 전환·인증서 관리](../ops/oci/web-cutover.md)에서 확인한다.

## 아직 결정되지 않은 설계

- Console 담당자는 [파형에서 시각 고르기](blueprints/console/WAVEFORM-SELECTION.md)와 [감사 기록 실패·보존 조건](blueprints/console/AUDIT-PRIVACY.md)를 검토할 때 기존 동작과 제안을 구분한다.
- 플랫폼 담당자는 [로컬 DB 설정](blueprints/platform/LOCAL-DB.md)과 [오류 정보 정제](blueprints/platform/OBSERVABILITY.md)의 적용 조건을 확인한다.
- 채택 시 담당자가 해당 계약과 반복 안내에 반영한다. 기각·대체 시 결정 근거를 남기고 검토안을 회수한다. 구현 여부와 우선순위는 이슈에서 결정한다.

## 과거 작업은 어디까지 진행됐나요?

[단계별 판정](archive/README.md)에서 M0~M9와 P01~P12의 병합·배포·수용 범위를 확인한다.
[M7 개별 검토](archive/m7/RESULT.md)와 [소스맵 수용 근거](migration/implementation/OBSERVABILITY-SENTRY-SOURCEMAPS-RESULT.md)는 별도 증거를 유지한다.
과거의 선택은 [ADR](adr/README.md), 시행착오는 [devlog](devlog/README.md), 특정 시점의 관찰은 [역공학 기록](reverse-engineering/README.md)을 따른다.

2026-12-26 [#518](https://github.com/goldmayo/oioi-bwg/issues/518)에서 제품별 진입점을 나누고 [#520](https://github.com/goldmayo/oioi-bwg/issues/520)에서 현행 계약과 전환 이력을 분리했다.
문서 담당자는 경로나 책임이 바뀌면 이 안내를 갱신한다. [개정 근거](adr/0008-documentation-lifecycle.md)
