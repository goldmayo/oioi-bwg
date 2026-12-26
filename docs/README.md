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

- **업무 규칙**은 [Domain](migration/DOMAIN_SPECIFICATION.md), **구현 계약**은 [헌법과 active architecture](migration/oioi-bwg-architecture-clean-v1/00-document-index.md)에서 확인한다. 정책이 문서에 있어도 화면 구현이나 배포까지 끝났다는 뜻은 아니다.
- **상태와 다음 행동**은 [GitHub Issues](https://github.com/goldmayo/oioi-bwg/issues), **개발 흐름과 미이관 작업**은 [WORK](WORK.md#개발-흐름), **실행과 문서 수명**은 [AGENTS](../AGENTS.md#9-문서-및-변경-원칙)를 따른다.
- **개발·운영**은 [로컬 개발환경](migration/implementation/LOCAL-DEVELOPMENT-ENVIRONMENT.md), [Console 인증·복구](CONSOLE-AUTH.md), [OCI 운영](../ops/oci/README.md), [www 전환·인증서 관리](../ops/oci/web-cutover.md)에서 확인한다.

## 계획과 과거 근거

- [응원법 편집기 기능 설계안](migration/implementation/console-guide-editor/DESIGN.md)과 [로드맵](migration/implementation/console-guide-editor/ROADMAP.md)은 제안과 의존성을 담는다. 제품 UI 원칙은 위 표에서 찾는다.
- [홈 이미지 CMS 계획](migration/implementation/HOME-CAROUSEL-CMS-PLAN.md) · [공용 테이블 확장 계획](migration/implementation/COMPOSABLE-DATA-TABLE-EXPANSION-PLAN.md) · [P07 구현·로컬 검증](migration/implementation/console-guide-editor/P07-RESULT.md)
- [ADR](adr/README.md), [시간순 devlog](devlog/README.md), [완료 작업 근거 지도](migration/implementation/COMPLETED-DESIGN-INDEX.md)
- [과거 문서 감사](migration/implementation/DOCUMENTATION-GOVERNANCE-AUDIT.md) · [P07 전 정리 결과](migration/implementation/DOCUMENTATION-CLEANUP-RESULT.md) · [역공학 snapshot과 한계](reverse-engineering/README.md)

2026-12-26 [#518](https://github.com/goldmayo/oioi-bwg/issues/518)에서 두 제품의 진입점과 디자인 기준을 분리했다. 기존 계약·검증 자료는 원래 위치에서 참조한다. 전체 폴더 재편은 P10 이후 별도 범위다.
