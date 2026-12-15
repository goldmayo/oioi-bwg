# 현재·보류 작업

## 개발 흐름

[새 작업 목록](https://github.com/goldmayo/oioi-bwg/issues) · [새 이슈](https://github.com/goldmayo/oioi-bwg/issues/new/choose) · [브랜치 규칙](../AGENTS.md#2-브랜치와-변경-절차) · [검증 규칙](../AGENTS.md#8-검증과-도구) · [배포 런북 §21](migration/oioi-bwg-architecture-clean-v1/12-deployment-migration-runbook.md#21-cicd)

2026-12-14부터 새 작업은 GitHub 이슈에서 추적한다. 기존 작업을 재개할 때는 아래 표와 열린 PR을 먼저 대조한다.
이미 진행 중인 작업과 담당자가 있으면 이어서 작업한다. 새로 이관한 행은 링크와 고유 근거만 남긴다.

```mermaid
flowchart TD
  A["요청과 기존 이슈 확인"] --> B{"Epic 소속인가?"}
  B -->|예| E["최신 main → epic/bwg-500-admin-access"]
  E --> T["Epic → feature/bwg-500/bwg-512-invite"]
  T --> C["구현 → 관련 검증 → 리팩터링 → 커밋"]
  C --> I["검토 후 같은 Epic에 로컬 병합"]
  I -->|다음 하위 이슈| T
  I -->|통합 완료| P["최신 main 반영 · 묶어서 push"]
  B -->|단독 또는 운영 긴급 수정| U["최신 main → feature/bwg-495-ticket-workflow"]
  U --> W["구현 · 검증 · 리팩터링 · 커밋"]
  W --> P
  P -->|보완 필요| D["같은 브랜치에서 보완 · 열린 PR은 Draft"]
  D --> P
  P -->|검토 완료| R["main 대상 PR 하나 · Ready"]
  R --> V{"최종 커밋 verify 성공?"}
  V -->|코드 수정 필요| D
  V -->|승인과 보호 조건 충족| M["Squash → main · 이슈 종료 확인"]
  M --> H{"배포 승인?"}
  H -->|대기| S["통합 완료 · 배포 보류"]
  H -->|승인| Q["main → production · Promotion PR"]
  Q --> G{"verify · promotion · 동일 후보 확인?"}
  G -->|실패| X["중단 · 원인 해소 후 재검증"]
  G -->|성공| L["Merge commit → OCI 배포"]
  L --> Y{"상태와 핵심 흐름 정상?"}
  Y -->|예| Z["배포 근거 기록 · 운영 수용 확인"]
  Y -->|아니요| K["복구 상태 판정 · DB 별도 확인"]
```

### 티켓 하나를 끝까지 추적하기

이슈 제목은 업무 내용만 쓴다. GitHub가 부여한 번호 앞에 프로젝트 식별자를 붙인다.
아래 500과 512는 예시다. 이슈 종료는 GitHub 번호로 제어하고 `BWG-번호`는 검색에 쓴다.

| 위치 | 예시 |
| --- | --- |
| 상위 이슈와 하위 이슈 | 관리자 계정 전환 #500 → 초대 수락 #512 |
| 하위 커밋 | `feat(console): 초대 수락 구현 (BWG-512)` |
| Epic PR 제목 | `feat(console): 관리자 계정 전환 (BWG-500)` |
| Epic PR 본문 | `Refs #500` 아래에 `BWG-512`와 `Closes #512` 및 검증 근거를 함께 기록 |
| 병합 후 검색 | GitHub에서 `is:pr in:title,body "BWG-512"`, 로컬에서 `git log --grep=BWG-512` |

### 상황별로 결정하기

| 상황 | 브랜치와 PR | 확인할 사항 |
| --- | --- | --- |
| Epic 시작 | 최신 main → `epic/bwg-500-admin-access` | 하위 이슈와 통합 완료 조건을 먼저 정한다. |
| Epic 소속 Feature·Task·Bug | `epic/bwg-500-admin-access` → `feature/bwg-500/bwg-512-invite` → 같은 Epic | 담당자가 검토·로컬 병합한다. 하위 PR을 열지 않고 하위 이슈에 커밋과 검증 결과를 연결한다. |
| 진행 중인 기능의 작은 수정 | 해당 작업 브랜치에서 계속한다. | 별도 수용 조건이 없다면 체크리스트에 포함한다. |
| 독립 Feature·Task·Bug | 최신 main → `feature/bwg-495-ticket-workflow` 같은 브랜치 → main PR | 독립 작업에는 별도 Epic을 만들지 않는다. |
| 병렬 작업 | 같은 Epic의 최신 통합 커밋에서 각각 분기한다. | 담당 파일·계약을 공유하고 통합 담당자는 순차 병합한다. 선행 작업이 필요하면 Epic에 반영된 뒤 분기한다. |
| Epic 완료 | 최신 main을 반영한 `epic/* → main` PR 하나 | 이슈별 검증·리뷰 순서를 남긴다. 이미 쌓인 기존 PR은 선행 squash 후 중복분을 대조하고 순서대로 병합한다. |
| 리뷰 수정·CI 실패 | 같은 PR과 브랜치를 유지한다. 코드 수정 전 Draft로 되돌린다. | 실패한 작업의 로그를 먼저 확인한다. 환경 문제는 원인 해소 후 실패한 작업부터 다시 실행한다. 커밋이 바뀌면 최종 SHA의 검증을 확인한다. |
| main 선행 변경 | 담당 브랜치에 최신 main을 반영한다. | 공용 계약·등록 목록·문서의 양쪽 변경을 확인한다. 기존 필수 검증을 우회하지 않는다. |
| 운영 긴급 수정 | 최신 main → Bug 브랜치 → main → 승인된 Promotion | 기존 Epic을 기다리지 않는다. 미출시 변경이 함께 배포될 범위를 먼저 검토하고 수정된 main을 관련 Epic에도 반영한다. production 직접 수정은 금지한다. |
| 배포 | 승인된 `main → production` Promotion만 merge commit으로 병합 | 같은 소스·트리의 검증 근거와 후보 digest, 필요한 마이그레이션·권한·복구 준비를 대조한다. |
| 장애·롤백 | 배포 런북에 따라 직전 정상 조합을 복구한다. 소스 수정·revert는 별도 PR | Web·Console 이미지와 환경·설정 조합을 확인한다. 종료 코드 20은 후보 실패 후 복구 성공, 21·중단·남은 pending-pair는 재시도 중단 후 복구 확인이 필요하다. DB 복구는 별도 판단한다. |

### 한 기능을 따라가기

예를 들어 ‘관리자 온보딩’ Epic 아래 ‘초대 링크를 받아 관리자 등록을 완료한다’ Feature를 둔다.
발급 API, 수락 화면, MFA, 만료·재사용 거절 테스트와 리팩터링은 그 이슈의 체크리스트다.
역할 편집도 같은 Epic의 별도 Feature로 둔다. 두 기능 모두 Epic에 통합한 뒤 한 번에 main 검증을 받는다.
현재 CI에서 Epic 대상 PR은 전체 검증 경로다. 하위 PR을 만들면 그만큼 CI가 늘어난다.
push 훅은 유지하며, 로컬 문서 생략은 `feature/*`에서만 적용된다. 실패·추가 수정·기준 변경은 재검증한다.

- 커밋에는 단계별 의도를 남긴다. push 직전 같은 검사 묶음을 수동으로 반복하지 않는다.
- Draft의 `partial verify`는 검사 범위를 확인한다. Ready는 변경에 따라 문서·UI·전체 검증을 거친다.
  인증·DB 변경은 전체 검증 대상이다. 필수 `verify` 성공과 병합 승인을 각각 확인한다.
- 실례로 [Task #495](https://github.com/goldmayo/oioi-bwg/issues/495)는 단독 문서 작업이다.
  전환 전 분기한 `feature/495-ticket-workflow`를 보존하고 [PR #496](https://github.com/goldmayo/oioi-bwg/pull/496) 제목 끝에
  `(BWG-495)`, 본문에 `Closes #495`를 적는다.
- 세션 인계 시 이슈에 현재 PR·브랜치, 마지막 검증 SHA, 미해결 사항과 다음 행동을 연결한다.
  운영 수용이 남았다면 해당 이슈를 열어 둔다. Git 태그는 배포 확정 시 기존 `vX.Y.Z` 형식을 따른다.
  마일스톤·태그를 만들거나 main에 병합하는 동작만으로 배포가 시작되지는 않는다.

## 전환 전 기록

상태 기준: 2026-11-04. 최초 인계 목록의 source는 `migration_main@e93ae610169e4ce0e9b7f1a75a9a02cbf179d46f`이며
당시 운영 재조회 결과는 아니었다. UUID 행은 2026-10-26 #264의 실제 운영 적용·재조회,
사용자 운영 등록 완료 보고와 로컬 개발 DB의 실제 전환 결과로 추가 갱신했다.
2026-10-28에는 로컬 관리자 재등록·FCM 수용 결과를 갱신했으며 새 운영 조회·변경은 수행하지 않았다.
**P06 A~F 종료 / P07 운영 적용·배포 완료**다. 공지·업데이트·안내/약관의 DB 조회와 확정 시안도
2026-10-27 [Promotion #285](https://github.com/goldmayo/oioi-bwg/pull/285)로 운영 반영했다.
[배포 결과](migration/implementation/console-guide-editor/P07-RESULT.md#2026-10-27-최신-앱-promotion과-운영-수용-확인)가 최종 근거다.
아래는 전환 이전에 관리하던 목록이다. 상세 설계·명령·검증은 링크한 소유 문서에서 관리한다.
상태·우선순위 결정은 사용자, 실행·근거 갱신은 해당 작업 담당자가 맡는다.

문서 부채 정리의 최종 근거는 [정리 결과](migration/implementation/DOCUMENTATION-CLEANUP-RESULT.md)에 남겼다.

2026-10-31 동결 P09 노트 편집기와 로컬 JSON 등록 연결의 구현·병합·배포를 마쳤다.
[구현·회귀 #335](https://github.com/goldmayo/oioi-bwg/pull/335)와
[배포·receipt #362](https://github.com/goldmayo/oioi-bwg/pull/362)가 최종 근거다.
완료한 편집기 작업은 아래 목록에서 제거하고 실제 영상 청취 수용은 독립 후속으로 유지한다.

2026-10-31 oioi-operator v1의 구현·로컬 통합 검증을 마쳤다.
[CLI 안내·일괄 실행](https://github.com/goldmayo/oioi-operator/pull/5)과
[실제 브라우저/MFA·음원 생성·API 등록·재개 검증 #373](https://github.com/goldmayo/oioi-bwg/pull/373)이
최종 근거다. 이후 사용자 요청과 DB 적용 승인으로 Console 측 #364~#373을 병합하고
[Promotion·운영 검증 #375](https://github.com/goldmayo/oioi-bwg/pull/375)를 완료했다.
보호 백업·별도 복원 검증 후 0013을 적용했으며 동일 digest·receipt exit 0·두 앱
health/readiness와 operator 활성화를 확인했다. 운영 계정의 실제 로그인·등록 수용은 별도다.

P09 QA 확정안도 [구현 #372](https://github.com/goldmayo/oioi-bwg/pull/372)와
[배포 #375](https://github.com/goldmayo/oioi-bwg/pull/375)로 완료했다. 실제 영상 청취 수용은
아래 독립 후속으로 유지한다.

2026-11-04 CI/CD 이미지 재사용 판정·Promotion 계획 경량화·Run Command 계측 개선을 통합하고,
사용자 승인으로 운영 agent poll을 4분→10초로 변경했다. 정상 배포·실측·수용을 완료한
[Promotion #431](https://github.com/goldmayo/oioi-bwg/pull/431)이 최종 근거이며 해당 대기 항목은 제거했다.

## 진행할 작업과 보류

| 작업 | 상태 | 다음 행동 | 완료 조건 | 근거 |
| --- | --- | --- | --- | --- |
| P12 기존 Console 계정 이전 | 합성 계정으로 UUIDv7·Argon2id·TOTP 호환성 검증, 운영 전환 전 | 영속 인증 스키마·계정별 이전 명세와 실패 잠금·동시성 검증 | 승인 대상 전체 대조·권한 회수·복구 훈련 후 전환 판정 | [이전 및 복구 설계](migration/implementation/console-guide-editor/P12-PLAN.md#41-기존-console-계정-이전-설계-2026-12-13) |
| 사용자 웹 홈 이미지 캐러셀 CMS | 2026-11-29 8단계 구현·로컬 통합 검증 완료, 단일 PR 검토 대기 | [통합 PR #460](https://github.com/goldmayo/oioi-bwg/pull/460) 검토·병합. 운영 반영은 별도 Promotion 범위 | PR 검토·CI 통과 후 최종 근거에 연결하고 현재 목록에서 제거 | [최초 계획·단일 PR 변경 요청](migration/implementation/HOME-CAROUSEL-CMS-PLAN.md), [Domain §36](migration/DOMAIN_SPECIFICATION.md#36-홈-이미지-캐러셀-2026-11-24). 타입·증분 검증·두 앱 build·격리 PostgreSQL·CMS 브라우저 흐름은 #460 본문 참조. 운영 DB·실제 R2 쓰기·배포 미수행 |

UUIDv7 전환은 2026-10-26 사용자 요청으로 착수했다. 아래 항목은 운영 READ ONLY 재실측과
`migration_main@e447c87b12008f3c94df63b70d30ef969df6a6fb`를 기준으로 하며 위의 과거 기준을 대체하지 않는다.

| 작업                            | 상태                                                      | 다음 행동                                                                                                                                                             | 완료 조건                                                        | 근거                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UUIDv7 PK·DB 네이밍 전환        | 운영·로컬 전환 및 로컬 로그인 완료·운영 수용 확인 대기    | 운영 로그인·관리 CRUD 수용 확인                                                                                                                                       | 전체 payload/FK 보존·복원·관리자 재등록·검증된 운영 적용         | [운영 #264](https://github.com/goldmayo/oioi-bwg/pull/264), [실측·등록 명령](https://app.notion.com/p/404395eb18c28034b39debf1bd080612), [ADR 0009](adr/0009-uuid-domain-identity.md). 운영 등록 완료는 사용자 보고와 비밀 없는 등록 결과로 확인했으며 실제 로그인·CRUD 확인은 별도다. 로컬 8앨범·26곡·계정/Profile은 전체 백업·별도 복원 리허설 후 UUID로 전환하고 공개 API 34개·두 앱 health/readiness를 확인했다. 지정 로컬 ADMIN credential 재등록·인증기 등록·로그인 완료(version 2)는 2026-10-28 사용자 보고와 로컬 상태로 확인했다([수용 근거 #303](https://github.com/goldmayo/oioi-bwg/pull/303)). 재등록은 [현행 안내](migration/implementation/LOCAL-DEVELOPMENT-ENVIRONMENT.md#지정-console-관리자-credential-재등록)를 따르며 공지 초안은 보존했다 |
| Discord 팬덤 응원법 정비        | 후속 보류                                                 | 공연 영상을 확인해 실제로 이어지는 응원을 정리                                                                                                                        | 영상 근거와 문구·타이밍 검수 후 별도 개정 공개                   | 2026-10-27 사용자 설명: 공식 응원법을 간소화한 팬덤판이며 현재 false 유지                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 공통 Console 알림 | 운영 배포·Chrome 수신 확인, 추가 실기기 수용 대기 | 닫힌 탭·OS 클릭·iOS/회수 수용 검증; 파비콘 디자인 완료 후 알림 badge 연결 | 운영 내역·읽음·foreground/background·복구·회수 수용 근거 | [설계 §6.1](migration/implementation/console-guide-editor/DESIGN.md#61-공통-알림과-fcm), [병합·배포 #307](https://github.com/goldmayo/oioi-bwg/pull/307). #294~#306 순차 통합과 정상 Promotion·동일 digest/receipt 검증 완료. Vault·VM 설정·백업/복원 검증·0011/0012 적용 완료. 로컬 실제 FCM 수용은 [#303](https://github.com/goldmayo/oioi-bwg/pull/303), 차콜·브랜드·반응형 UI는 #304~#306. 운영 Chrome OS 알림 수신은 사용자 확인. 닫힌 탭·OS 클릭·iOS/회수 실수용은 미확인 |
| P08 파형 작업 | 운영 JSON 등록·Job 성공·알림 저장 확인. VM 회수는 사용자 요청으로 보류 | P09→P10 통합 시 JSON 등록 보존·실제 영상 anchor 수용; VM 회수는 재개 요청 시 수행 | 동일 source/동시 등록·원자적 Job/알림·Cue 보존·실제 영상 anchor 수용 | [구현 #357~#359](https://github.com/goldmayo/oioi-bwg/pull/359), [배포·운영 수용 #360](https://github.com/goldmayo/oioi-bwg/pull/360), [현재 경로·보존 범위](migration/implementation/console-guide-editor/DESIGN.md#65-로컬-분석json-등록-2026-10-31-개정). 실제 로컬 JSON 전체 일치·기존 가사/Cue 보존 확인. Runner/생성 false·Console socket/GID 없음. 공통 알림 및 Queue/Runner 소스·OCI 리소스 보존 |
| 공개 응원 애니메이션 성능 | 사용자 지시로 대기. 버벅임 원인 미확정 | 실기기 프로파일로 재생 시각 갱신·청크 강조·자동 스크롤의 비용/중첩 확인 후 개선 | 청크별 활성 시각과 강조 유지, 실제 재생 중 프레임 지연 비교 | 2026-10-30 사용자 요청: 편집기 최종 시안 우선, 나머지 대기 |
| P09 실제 영상·파형 통합 수용 | 동결 P09 구현·배포 완료. 실제 청취 anchor·offset/drift 수용 미완료 | 승인된 같은 참고 영상의 초반·중간·후반 3개 이상 청취 anchor와 seek 반복 확인 | 실제 YouTube와 등록 JSON으로 수용. IFrame 대역 브라우저 검증과 구분 | [구현·회귀 #335](https://github.com/goldmayo/oioi-bwg/pull/335), [배포·receipt #362](https://github.com/goldmayo/oioi-bwg/pull/362). P10·공연 버전·공개 애니메이션 성능 후속은 별도 |
| P10 Grid/Snap·선택 확장 | 사용자 지시로 대기. Nudge/A–B 반복은 최종 편집기에 포함. QA 3-2는 P10 이관·기록만 수행 | BPM·첫 박·grid/Snap, BPM 기반 waveform 막대 시각 선택과 사각 드래그 다중 선택의 별도 범위 확정 | 선택·노트 입력의 시간 오차 확인, Snap/분할 변경 시 기존 Cue 불변·선택/Undo 보존 | [설계 §7](migration/implementation/console-guide-editor/DESIGN.md#7-audio-editor), [QA 3-2 이관 구상](migration/implementation/console-guide-editor/ROADMAP.md#23-p10-bpm-기반-waveform-막대-선택-검토-2026-10-31) |
| 정비 현황·팬 숙지/참여          | 보류                                                      | 기본 조회/편집의 실제 사용 후 필요성과 표본·질문·권한 범위부터 재평가                                                                                                 | 채택한 기능의 이용 가치·분모·중복·개정 귀속 검증                 | 2026-10-26 사용자 범위 축소. P07에 포함하지 않음                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| i18n UI·곡별 설명               | P10 이후 보류                                             | 영어·일본어·대만/홍콩 표기·fallback 리서치 후 UI/콘텐츠 번역 계약 확정                                                                                                | UI/설명 번역 검증. 가사 번역·독음 제외                           | [설계 §5.6](migration/implementation/console-guide-editor/DESIGN.md#56-구현-pr-순서와-완료-조건)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| P11 기존 관리자·사용자 화면 개선 | 공통 표·Shell·모드별 작업본·입력 페이지와 알림 내역 테이블·중첩 필터 구현, P11 후속 진행 | 테이블 후속은 기능별 구현·검증·리팩터링 순환. 곡 속성·중첩 필터·모두 선택 정책 및 공개 응원법 UX 범위 확정. 구현 대조는 P11 계획 §9 | 기존 동작 보존·채택한 UX 요구와 화면별 수용 검증 | [열 조절 #377](https://github.com/goldmayo/oioi-bwg/pull/377), [뱃지 #378](https://github.com/goldmayo/oioi-bwg/pull/378), [표시 개수 #379](https://github.com/goldmayo/oioi-bwg/pull/379), [곡 정보 조회 #380](https://github.com/goldmayo/oioi-bwg/pull/380), [폼 세션 #381](https://github.com/goldmayo/oioi-bwg/pull/381), [곡 정보 페이지 #382](https://github.com/goldmayo/oioi-bwg/pull/382), [응원법 목록 조회 #383](https://github.com/goldmayo/oioi-bwg/pull/383), [응원법 목록 #384](https://github.com/goldmayo/oioi-bwg/pull/384), [표 정렬·행 선택 #385](https://github.com/goldmayo/oioi-bwg/pull/385), [삭제 API #386](https://github.com/goldmayo/oioi-bwg/pull/386), [삭제 화면](https://github.com/goldmayo/oioi-bwg/commit/088c5b9a33ce3c709927f487242dde81012c2e70), [내용 편집 API #395](https://github.com/goldmayo/oioi-bwg/pull/395), [편집 복귀 #397](https://github.com/goldmayo/oioi-bwg/pull/397), [콘솔 공통 레이아웃 #396](https://github.com/goldmayo/oioi-bwg/pull/396), [Shell 책임 분리 #402](https://github.com/goldmayo/oioi-bwg/pull/402), [로그아웃 공용 확인·미저장 보호](https://github.com/goldmayo/oioi-bwg/commit/d16b092850e9f2b5b386de1d79381268910149cb), [목록 디자인](https://github.com/goldmayo/oioi-bwg/commit/07164681402f58353a3c8a36f4463d4ea8e2c9cd), [공용 표시 기반](https://github.com/goldmayo/oioi-bwg/commit/2e3eda948ffd2f022282e8be66977efdd657e64b), [대시보드 hydration 수정](https://github.com/goldmayo/oioi-bwg/commit/4379161b485889de75b36d381ce0dc2cacc54855), [P11 계획](migration/implementation/console-guide-editor/P11-PLAN.md), [공용 테이블 확장 계획](migration/implementation/COMPOSABLE-DATA-TABLE-EXPANSION-PLAN.md). [비공개 생성 API #392](https://github.com/goldmayo/oioi-bwg/pull/392). 추가는 비공개이며 승인 실행은 P12, P11 전체 완료 아님. P09 추가 개선·P10·P12 제외 |
| Console GA4 이용 분석 | 구현·로컬 검증 완료, Draft PR 검토·운영 배포 보류 | 2026-11-08 배포 준비 시 OCI Vault와 Console GA4 입력 공급 검토 후 별도 Promotion | 최종 PR 검증·동일 후보 digest 배포·실제 운영 조회 확인 | [기능 PR #439](https://github.com/goldmayo/oioi-bwg/pull/439). 기간·개별 실패 복구·기기 및 브라우저 비율을 실제 GA4와 로컬 브라우저에서 검증. [로컬 설정](migration/implementation/LOCAL-DEVELOPMENT-ENVIRONMENT.md#console-ga4-이용-분석) |
| P12 관리자 계정·권한·보안 | [계정·권한 전환 #497](https://github.com/goldmayo/oioi-bwg/issues/497) | 콘텐츠 승인·감사·마스킹 후속은 별도 범위 | 승인 전 공개 차단·감사 비밀 비노출 | [로그 보호 #478](https://github.com/goldmayo/oioi-bwg/pull/478)·[역할 위임 #480](https://github.com/goldmayo/oioi-bwg/pull/480)·[로컬 관리자 #494](https://github.com/goldmayo/oioi-bwg/pull/494)·[P12 계획 §8](migration/implementation/console-guide-editor/P12-PLAN.md)·[기존 G 제안](migration/implementation/console-guide-editor/P06-G-PLAN.md). P11과 독립 |
| 관측 정책 공통화 FWA-04         | 설계 완료·구현 미착수                                     | 순수 leaf와 앱 adapter의 출력 동등성부터 구현 검토                                                                                                                    | 실제 두 consumer·경계·기존 정제 결과/소스맵 보존                 | [미완료 계획](migration/implementation/OBSERVABILITY-POLICY-SHARING-PLAN.md), [설계 완료 결과](migration/implementation/FRAMEWORK-IMPROVEMENT-RESULT.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| P12 Console 요청 인가 | [#500](https://github.com/goldmayo/oioi-bwg/issues/500) 로컬 메뉴·페이지·API와 Operator 승인에 업무별 CASL 연결 | #501 이전 리허설 후 #502 전환 환경에서 기존 Rust CLI 재확인 | 기존 인증과 혼용 차단, 역할별 접근·회수 검증 | [위임 범위](migration/oioi-bwg-architecture-clean-v1/04-auth-authz-architecture.md#301-p12-console-역할-위임-v113-2026-12-13) |
| 추가 부하·자원 관측             | 보류·미실시                                               | DB 불변 범위를 지키는 별도 관측 범위 합의                                                                                                                             | 동시 CRUD/장기 부하·pool/CPU/RSS/디스크 결과 기록                | [P06 결과](migration/implementation/console-guide-editor/P06-RESULT.md#별도-후속과-검증-한계)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| P12 Console 로그인 | 로컬 비밀번호·MFA와 요청별 멤버십 검증 연결, 운영 Auth.js 유지 | 이전 계정 로그인과 복구 리허설 | 세션 회수·재사용 거절 및 전환 전후 접근 검증 | [커밋 경계](migration/oioi-bwg-architecture-clean-v1/06-server-data-access-architecture.md#로그인과-mfa의-커밋-경계-2026-12-13) · [격리 DB 검증](../packages/server/tests/integration/console-login.postgres.test.ts) |
| CI 게시 IAM 최소 권한           | 보류                                                      | repo-name/permission 조건 실패를 분리 조사                                                                                                                            | 기존 광역 게시 권한의 축소와 동일 주체 실증                      | [B0 최종 기록](migration/implementation/console-guide-editor/P06-B0-2-RESULT.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| P12 Console 인증 저장소 | 로컬 운영자 이전 CLI와 사전 점검·회수 검증, 기존 로그인 유지 | 로그인 시 TOTP step 소모·세션 버전 기록을 연결하고 운영 호스트의 승인·키 공급 경로 검토 | 실계정 대조·복구 훈련, 챌린지 재사용과 회수 후 접근 차단 | [이전·회수 계약](migration/oioi-bwg-architecture-clean-v1/06-server-data-access-architecture.md#221-계정별-이전회수-2026-12-13) · [로컬 이전 절차](migration/implementation/LOCAL-DEVELOPMENT-ENVIRONMENT.md#console-관리자-계정-이전-점검과-실행) |
| DB role hardening               | 보류                                                      | app role 직접 SQL의 DELETE/version 감소 우회와 역할 분리 설계                                                                                                         | schema·권한 검토 후 별도 승인 범위의 실제 검증                   | [P05-A 결과](migration/implementation/console-guide-editor/P05-A-RESULT.md), [P06 결과](migration/implementation/console-guide-editor/P06-RESULT.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| P12 관리자 등록·역할 관리 | 로컬 전용 최초 등록 CLI, 초대 수락·MFA 로그인, 계정·역할 API와 화면 연결 | 배포 전 실제 메일 전달과 복구 절차 및 재인증 기한 확정 | 실제 메일·역할별 접근·비상 복구 검증 | [등록과 위임 관리](migration/oioi-bwg-architecture-clean-v1/06-server-data-access-architecture.md#222-최초-슈퍼관리자와-위임-관리-2026-12-14) |
| www/apex Origin CA 수동 갱신    | 예정                                                      | 만료 2027-10-25 15:04 KST 전 운영 절차로 준비                                                                                                                         | 검토·적용·Full strict/TLS·복구 확인                              | [운영 안내](../ops/oci/web-cutover.md), [만료 관측](migration/implementation/console-guide-editor/P06-RESULT.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 안내·약관 본문 개정             | DB 초안 저장·운영 정보 확인 대기                          | 문의처·GA/Sentry/로그 보관·외부 연동과 제보 폼 설정을 확인하고 새 본문 검토                                                                                           | 확인한 사실에 맞는 본문·시행일·개정 공개 및 이전 버전 보존       | [Domain §35](migration/DOMAIN_SPECIFICATION.md#35-서비스-안내와-약관-2026-10-27). [DB 기반 #280](https://github.com/goldmayo/oioi-bwg/pull/280). 기존 공개본과 개정안 다섯 건의 비공개 초안을 분리하며 미확인 사실을 추정해 발행하지 않음                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 공지·업데이트 관리 UI/API       | 미커밋 초안 보존·범위 미정                                | 별도 관리 기능 채택 시 UUIDv7·현행 권한/충돌 계약에 맞춰 초안 재검토                                                                                                  | 채택한 관리 범위의 권한·저장/삭제 충돌·draft 보존 검증           | 공개 조회·기존 내용 DB 전환은 [#278](https://github.com/goldmayo/oioi-bwg/pull/278) 참조. `feature/service-publications`의 `.local/worktrees/recovery-f-cutover` 기존 초안은 수정·초기화하지 않음                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ENV-2 로컬 DB 입력 통합         | 미구현·비차단 보류                                        | 프로젝트 밖 credential·mount 경계·기존 볼륨 보존 검토                                                                                                                 | host/Compose/도구의 동일 입력과 특수문자·충돌·격리 검증          | [미완료 환경 계획](migration/implementation/ENVIRONMENT-CONFIGURATION-PLAN.md#env-2--로컬-db-입력과-시작-경로-통합), [회수 결과](migration/implementation/ENVIRONMENT-CONFIGURATION-RECOVERY-RESULT.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 휴면 메일 재활성화 | [Console 초대 #498](https://github.com/goldmayo/oioi-bwg/issues/498) | Web 가입 메일은 보류 | — | [MAIL-02 결과](migration/implementation/MONOREPO-CONFIGURATION-RESULT.md) |
| 공용 UI/Base UI 추가 전환       | 일부 완료·나머지 보류                                     | 테이블 이후 실제 재사용과 primitive 전환 범위 재확인                                                                                                                  | 승인된 consumer·keyboard/focus/portal 회귀                       | [테이블 결과](migration/implementation/COMPOSABLE-DATA-TABLE-RESULT.md), [UI-03 당시 보류](migration/implementation/MONOREPO-CONFIGURATION-RESULT.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 모노레포 추가 최적화            | 조건부 보류                                               | 독립 Node 소비자·설치량 근거가 생기면 config 분할 재판정                                                                                                              | 동일 조건의 비용 측정과 별도 승인                                | [의존성 결과](migration/implementation/MONOREPO-AUDIT-ROOT-DEPENDENCIES-RESULT.md), [캐시 결과](migration/implementation/MONOREPO-AUDIT-BUILDKIT-CACHE-RESULT.md). warm 복원·전체 CI 비용 개선은 미확인                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Console auth 타입 순환          | 보류                                                      | 별도 auth 리팩터링 필요성 판단                                                                                                                                        | runtime 경계 보존과 순환 경고 해소                               | [경계 결과의 한계](migration/implementation/MONOREPO-BOUNDARIES-AND-EXECUTION-RESULT.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 나머지 의존성 보안 검토         | 미확인                                                    | 패치 결과의 잔여 audit 항목·실제 도달 가능성 재평가                                                                                                                   | 별도 검토 결과와 처리/보류 근거                                  | [보안 패치 결과](migration/implementation/console-guide-editor/P06-NEXT-SECURITY-RESULT.md). Next 패치 배포와 전체 보안 감사 완료는 별개                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 공용 테이블 운영 반영           | 미확인                                                    | 실제 배포 요청 시 source/digest와 통합 결과 대조                                                                                                                      | 정상 Promotion·receipt로 반영 여부 확인                          | [통합 결과](migration/implementation/COMPOSABLE-DATA-TABLE-RESULT.md). 이번에는 운영 조회·배포하지 않음                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 관측 운영 수용 검증             | 미확인                                                    | 배포 이미지별 Debug ID/소스맵·실제 수신·규칙·JSON 연결 근거 대조                                                                                                      | 앱별 수신/복원 증거와 정상 거부 제외·비밀 비노출 확인            | [미완료 관측 계획](migration/implementation/OBSERVABILITY-ERROR-TRACKING-PLAN.md), [기존 결과](migration/implementation/OBSERVABILITY-ERROR-TRACKING-RESULT.md). 이후 공동 배포 성공만으로 원래 수용 항목 전체 완료를 추정하지 않음                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 장기 도메인·CMS·asset lifecycle | 미착수 제안/요구 미정                                     | revision/discussion/moderation·password/OAuth·관리 template·orphan object 정리의 요구/우선순위 재확인                                                                 | 명시적 채택/폐기 결정과 별도 계약·검증                           | [Domain](migration/DOMAIN_SPECIFICATION.md), [R2 결과](migration/implementation/M5-R2-ADMIN-IMAGE-UPLOAD-RESULT.md), [이전 concern 대응](migration/implementation/COMPLETED-DESIGN-INDEX.md). P07 범위로 자동 편입하지 않음                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| blueprint의 Recap·공식 출처     | 미구현/미확인 제안                                        | Recap 공유 카드와 공식 출처 링크의 채택 여부·현행 consumer 검토                                                                                                       | 채택/폐기 결정 및 채택한 흐름 검증                               | [원문 고정본](https://github.com/goldmayo/oioi-bwg/blob/e93ae610169e4ce0e9b7f1a75a9a02cbf179d46f/docs/blueprint.md), [미래 공식 링크 필드](../apps/web/src/entities/album/model/album.ts). Cloudflare KV cache 지시는 폐기                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 이전 TODO의 UX 요구             | 미확인·보류                                               | View Transition·공유/URL 필터·실기기 가드·loading 품질의 채택 여부와 구현 대조                                                                                        | 채택/폐기 결정 및 필요한 사용자 흐름 검증 근거                   | [아래 원문 대조](#이전-todo-대조)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 최종 문서 폴더 재편             | P10 이후 보류                                             | product/design/engineering/audits/devlog 소유권 설계                                                                                                                  | 링크·이력·상세 소유권 보존 후 별도 PR                            | [문서 안내의 합의](README.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

P07과 P08은 독립이다. 2026-10-29 사용자 지시로 P09의 UI·저장 JSON 연결은 P08과 병행하며,
실제 영상·분석 결과의 통합 수용은 P08 이후에 확인한다. P10은 P09 후속이다. 번호는 기존 추적 ID다.
과거 M 단계 결과의 미완료 표기는 후속 통합·최종 검증과 대조한다. 현재 목록에는 위의 독립된 후속만
유지하며, 과거 표기만으로 M 단계 전체를 재착수 대상으로 만들지 않는다. 모든 과거 검증을 소급해
통과로 바꾸거나 개별 후속의 완료를 주장하는 의미는 아니다.

### 고밀도 관리자 UI/UX 후속 · 2026-12-11

2026-12-10 대화의 고밀도 관리자 UI/UX 리서치와 2026-12-11 사용자 확인을 다음 작업으로 회수했다.
별도 리포트 파일이 저장된 상태는 아니다. 아래는 P11 중 Console의 후속 범위이며, 공개 웹 개선과는 구분한다.

| 작업 | 상태·다음 행동 | 완료 조건 |
| --- | --- | --- |
| 목록 패턴 정비 | **계획 1~5 누적 통합·1440/390 화면 검수 완료, 단일 Draft 검토 대기:** `feature/console-table-integration` 한 브랜치·한 Draft PR로 정리한다. 기존 #472~#476 커밋과 최신 모바일 표현·Pretendard를 보존했다. [확장 계획](migration/implementation/COMPOSABLE-DATA-TABLE-EXPANSION-PLAN.md), [통합 브랜치](https://github.com/goldmayo/oioi-bwg/tree/feature/console-table-integration) 참조 | 통합 화면 수용·단일 PR 검토·Ready 필수 CI 완료. 기존 선택·권한·업무 대상 보존 |
| 탐색 맥락 보존 | **일부 구현·후속:** 검색·필터·정렬·페이지 URL 복귀는 #474/#476에 구현. 선택·스크롤을 포함한 전체 탐색 맥락의 보존 범위는 별도 대조 | 같은 조건과 대상에서 작업을 이어갈 수 있고 숨겨진 선택 범위를 이해할 수 있음 |
| 과업별 작업 화면 구성 | **후속:** 짧은 속성 수정, 긴 응원법 편집, 이미지 편집·미리보기의 배치와 이동 흐름을 각각 판단 | 과업별 입력·비교·저장·복귀 흐름 검증. 승인되지 않은 전역 재설계로 확대하지 않음 |
| 상태·오류·복구 표현 | **후속:** 작업본·초안·공개와 저장 실패·충돌·권한 제한의 표시 및 다음 행동 대조 | 기존 도메인 계약과 일치하며 실패 후 입력 보존·수정·재시도가 명확함 |
| 밀도·조작성 검수 | **각 기능에 적용:** 기존 모바일 필터 시트의 모션 감소 우선순위 결함은 별도 수정 후속(#472 본문 근거). 동일 콘텐츠로 모바일·데스크톱에서 긴 제목, 정보 비교, 키보드·터치·초점·모션 감소 상태 확인 | 실제 화면과 조작 근거로 판정하고 미확인 항목을 남김 |

테이블 확장은 이 정비의 선행 기반이다. 매 기능 전에 TanStack Table 공식 Guide → API → Example을 확인하고,
기능 하나의 구현 → 관련 검증 → 필요한 리팩터링을 마친 뒤 다음 기능으로 진행한다.
기존 디자인·도메인 계약이 우선이며, 세부 책임과 검수는 [DESIGN](DESIGN.md), [P11 계획](migration/implementation/console-guide-editor/P11-PLAN.md)을 따른다.

## 이전 TODO 대조

이 표는 오래된 지시의 처리 기록이다. 재개 여부는 이슈와 기존 미이관 항목을 대조한다.
원문은 [TODO 고정본](https://github.com/goldmayo/oioi-bwg/blob/e93ae610169e4ce0e9b7f1a75a9a02cbf179d46f/docs/TODO_TICKETS.md)이다.

| 이전 항목                                       | 판정                            | 근거와 처리                                                                                                                                                                                                                                   |
| ----------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| View Transition 앨범 모프                       | 미확인·보류                     | 코드에서 ViewTransition 구현을 확인하지 못함. 별도 UX 요구가 있을 때 범위 확정·검증 후 완료; 자동 착수하지 않음                                                                                                                               |
| Admin albumId 연결                              | 완료                            | [현재 Song 폼](../apps/console/src/features/manage-song/ui/SongFormDialog.tsx), [M6 곡 transport 결과](migration/implementation/M6-ADMIN-SONG-CLIENT-TRANSPORT-RESULT.md)                                                                     |
| skeleton·앨범 modal                             | 일부 완료·추가 개선 미확인      | [Dialog 결과](migration/implementation/FRAMEWORK-IMPROVEMENT-RESULT.md), [앨범 loading](<../apps/web/src/app/(user)/albums/[slug]/loading.tsx>). 미검증 기기 품질은 완료로 주장하지 않음                                                      |
| Workers/cache 호환 테스트                       | 폐기                            | [현행 Runtime](migration/oioi-bwg-architecture-clean-v1/11-content-i18n-assets-runtime-architecture.md), [P06 전환 결과](migration/implementation/console-guide-editor/P06-RESULT.md)                                                         |
| 인앱 가드·네비게이션·반응형 여백                | 구현 확인·실기기 검증 미확인    | [가드](../apps/web/src/app/_ui/in-app-browser-guard.tsx), [사용자 layout](<../apps/web/src/app/(user)/layout.tsx>). 실제 모바일 탈출 검증은 근거 재확인 후 판정                                                                               |
| revalidate·SSG·ISR·use cache pipeline           | 폐기                            | [현재 Query/cache 계약](migration/oioi-bwg-architecture-clean-v1/07-rendering-query-cache-architecture.md). 기존 명령을 재적용하지 않음                                                                                                       |
| 홈 리스트·공유·URL 필터·응원법 목록/검색·더보기 | 구현 일부 확인·요구 충족 미확인 | [홈](<../apps/web/src/app/(user)/page.tsx>), [응원법](<../apps/web/src/app/(user)/chants/page.tsx>), [더보기](<../apps/web/src/app/(user)/more/page.tsx>). Web Share/URL 토글 등 원문 전체의 완료 근거는 부족; 요구 채택·완료 조건부터 재확인 |

미확인 UX 항목의 다음 행동은 현재 구현과 원래 요구의 대조, 완료 조건은 채택/폐기 결정과 필요한 검증 근거다.
단순 파일 존재를 사용자 흐름 검증 성공으로 계산하지 않는다.

## 종료할 때

[AGENTS §9](../AGENTS.md#9-문서-및-변경-원칙)에 따라 이슈에 최종 PR과 남은 수용 조건을 연결한다.
