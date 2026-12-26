# 문서 안내

P06 운영 전환과 [P07 구현·로컬 검증](migration/implementation/console-guide-editor/P07-RESULT.md)을 종료했다.
새 작업의 상태와 다음 행동은 [GitHub Issues](https://github.com/goldmayo/oioi-bwg/issues)에서 확인한다.
[개발 흐름과 상황별 브랜치 전략](WORK.md#개발-흐름)과 [에이전트 실행 기준](../AGENTS.md#2-브랜치와-변경-절차)을 함께 읽는다.
기존 미이관 항목은 [WORK](WORK.md#진행할-작업과-보류)에 남아 있다. 설계의 제안과 실제 구현·배포 결과를 구분해 읽는다.

- 서비스 표현: [서비스 철학과 문구·톤 기준](PHILOSOPHY.md), [UI·UX 디자인 원칙](DESIGN.md)
- 디자인 프리뷰 제안: [HIG 공개 웹 재설계](../.impeccable/prototypes/hig-public-redesign/PRODUCT.md). 운영 앱 적용 전의 독립 시안이며 현행 계약을 대체하지 않는다.
- 문서 생성·유지·통합·삭제: [AGENTS §9](../AGENTS.md#9-문서-및-변경-원칙)
- 구현 기준: [헌법과 active architecture](migration/oioi-bwg-architecture-clean-v1/00-document-index.md), [Domain](migration/DOMAIN_SPECIFICATION.md)
- 개발·운영: [로컬 개발환경](migration/implementation/LOCAL-DEVELOPMENT-ENVIRONMENT.md), [OCI 운영](../ops/oci/README.md), [www 전환·인증서 관리](../ops/oci/web-cutover.md)
- [Console 인증 그림 안내](CONSOLE-AUTH.md) · [운영자 준비 체크리스트](CONSOLE-AUTH.md#home) · [복귀 판단](CONSOLE-AUTH.md#stop)
- 정리 근거: [P07 전 문서 부채 정리 결과](migration/implementation/DOCUMENTATION-CLEANUP-RESULT.md)
- 결정·과정: [ADR](adr/README.md), [시간순 devlog](devlog/README.md), [완료 작업 근거 지도](migration/implementation/COMPLETED-DESIGN-INDEX.md)
- 다음 기능의 제안: [Console 이후 설계](migration/implementation/console-guide-editor/DESIGN.md), [기능별 범위와 의존성](migration/implementation/console-guide-editor/ROADMAP.md)
- 홈 이미지 CMS: [최초 계획과 단일 PR 통합 요청](migration/implementation/HOME-CAROUSEL-CMS-PLAN.md), [구현·검증 #460](https://github.com/goldmayo/oioi-bwg/pull/460)
- 공용 테이블 후속: [확장 범위·책임·기능별 검증과 리팩터링 계획](migration/implementation/COMPOSABLE-DATA-TABLE-EXPANSION-PLAN.md)
- 과거 관찰: [문서 감사](migration/implementation/DOCUMENTATION-GOVERNANCE-AUDIT.md), [역공학 대표 snapshot과 source 한계](reverse-engineering/README.md). 역사적 snapshot은 현재 구현 기준이 아니다.

Domain은 도메인 정책의 기준이며 전체 기능의 구현 완료를 뜻하지 않는다. 미착수 기능과 현행 계약의
적용 범위는 이슈·기존 미이관 항목·각 기능 제안에서 확인하고, 충돌을 구현 편의로 약화하지 않는다.

현재 경로를 유지한다. product/design/engineering/audits/devlog 구조와 루트 PRODUCT.md·DESIGN.md의
재편은 P10 이후 별도 작업이다. 향후 요약 문서는 상세 요구사항·화면 명세·기술 계약을 복제하지 않고
각 소유 문서에 연결하며, audits/to-be의 개선 제안은 승인된 구현 기준과 구분한다.
