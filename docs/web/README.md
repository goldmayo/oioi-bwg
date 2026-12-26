# 공개 Web 문서

팬이 곡을 찾고 응원에 참여하는 화면을 다룬다. 콘텐츠를 등록하거나 관리할 때는 [Console 안내](../console/README.md)에서 시작한다.

## 하려는 일에 따라 읽기

| 질문 | 먼저 볼 문서 |
| --- | --- |
| 어디에서 곡을 찾고, 어떤 응원법을 공유할 수 있나? | [제품 범위와 화면 흐름](PRODUCT.md) |
| 가사와 응원 구간, 빈 화면과 오류를 어떻게 구분하나? | [공통 디자인 절차](../DESIGN.md) → [Web 디자인 기준](DESIGN.md) |
| 팬에게 어떤 말투로 출처와 참여 방법을 안내하나? | [서비스 철학과 문구](../PHILOSOPHY.md) |
| 어떤 내용이 공개되는가? | [Domain §8.0 응원법](../domain/DOMAIN_SPECIFICATION.md#80-p07-데이터와-공개-조회) · [§36 홈 이미지](../domain/DOMAIN_SPECIFICATION.md#36-홈-이미지-캐러셀-2026-11-24) |
| 화면 구성과 검색 노출, 에셋은 어디서 결정하나? | [Frontend](../architecture/02-frontend-architecture.md) · [Content/i18n](../architecture/11-content-i18n-assets-runtime-architecture.md) |

## 과거 근거 찾기

[공개 조회·전환 이력](../archive/PRODUCT.md)에서 구현과 운영 이관 범위를 먼저 확인한다.

- **설계 당시의 제안**은 [초기 가사 뷰어 설계](../02-design/features/user-lyrics-viewer.design.md)에서 확인한다. 시안의 수치나 동작을 현행 기준으로 옮기기 전에 제품 코드와 채택 근거를 확인한다.
- **당시 관찰과 검증 범위**는 [M6 공개 데이터 감사](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M6-PUBLIC-DATA-RENDERING-AUDIT.md), [P07 공개 조회 결과](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P07-RESULT.md), [공개 Web SEO 결과](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/PUBLIC-SEO-RESULT.md)에서 확인한다.

새 작업은 [Web 이슈](https://github.com/goldmayo/oioi-bwg/issues?q=is%3Aissue%20label%3Aarea%3Aweb), 기존 미이관 항목과 공통 개발 절차는 [전체 문서 안내](../README.md)에서 찾는다.
