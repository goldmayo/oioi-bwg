# 현재·보류 작업

상태 기준: 2026-11-04. 최초 인계 목록의 source는 `migration_main@e93ae610169e4ce0e9b7f1a75a9a02cbf179d46f`이며
당시 운영 재조회 결과는 아니었다. UUID 행은 2026-10-26 #264의 실제 운영 적용·재조회,
사용자 운영 등록 완료 보고와 로컬 개발 DB의 실제 전환 결과로 추가 갱신했다.
2026-10-28에는 로컬 관리자 재등록·FCM 수용 결과를 갱신했으며 새 운영 조회·변경은 수행하지 않았다.
**P06 A~F 종료 / P07 운영 적용·배포 완료**다. 공지·업데이트·안내/약관의 DB 조회와 확정 시안도
2026-10-27 [Promotion #285](https://github.com/goldmayo/oioi-bwg/pull/285)로 운영 반영했다.
[배포 결과](migration/implementation/console-guide-editor/P07-RESULT.md#2026-10-27-최신-앱-promotion과-운영-수용-확인)가 최종 근거다.
이 문서가 현재·보류 작업의 유일한 목록이다. 상세 설계·명령·검증은 링크한 소유 문서에서 관리한다.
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

공개 웹 Atlas 후속 중 검색 0건의 중앙 배치·전역 `/` 단축키 제거와 검색형 앨범 필터를
2026-12-09 구현·검수했다. [Draft PR #464](https://github.com/goldmayo/oioi-bwg/pull/464)가
커밋·검증·화면 근거의 소유 위치다. 모바일 초안·취소·적용, PC 인라인 선택, URL 복원과
320/390/1440px 화면을 확인했다. 실제 터치·가상키보드·Safari·스크린리더 및
공유 취소·복사 거부·영상 실패의 복구 검수는 남아 있다.
2026-12-08 사용자가 입체 앨범 갤러리와 최근 본 곡 이어보기의 방향을 채택했다.
2026-12-10 기준 `feature/public-ui-real-data@37ea4bc4cca6453955e0362517f52f03994c98cc`에는
갤러리·최근 본 곡·배속·구간 반복의 제품 구현이 포함되어 있다. 기능 구현, 최종 디자인 승인,
실제 YouTube 재생·실기기 검수는 별개이며 아래 목록에서 남은 작업을 관리한다.
이어보기의 저장 기간·삭제·기기 범위와 iframe 포스터 가림·최소 크기·광고 추정 로직의 검토도 남아 있다.

### 공개 웹 UI 요청 대조 · 2026-12-10

사용자가 반복해서 요청한 내용을 재개·문맥 압축 후에도 원문과 대조하기 위한 현재 작업 목록이다.
상세 실행·검증은 [Draft PR #464](https://github.com/goldmayo/oioi-bwg/pull/464)에 기록한다.
**시안에서 수정한 것을 제품 코드에서 완료한 것으로 표시하지 않는다.** 완료 처리는 제품 코드와
실제 화면·조작 근거를 연결한 뒤 수행하며, 완료 항목은 이 목록에서 제거하고 PR 근거를 남긴다.

#### 최신 사용자 결정 · 공개 구간 반복 폐기 · 2026-12-10

사용자가 세 영역의 동작 시안을 확인한 뒤 공개 응원법의 **구간 반복 기능 제거**를 지시했다.
구간 반복 UI·시작/끝 지정·시간 입력·반복 실행 로직을 제거하며, 재시안과 승인 대기도 종료한다.
배속은 유지한다. Console 가사 편집기의 반복 기능은 이번 제거 범위가 아니다.

같은 브랜치의 제품 코드에서 공개 반복 UI·시간 입력·시계 아이콘·범위 상태와 자동 seek/play 로직,
전용 범위 유틸을 제거했다. 주 에이전트가 증분 `pnpm verify`(관련 2파일 18테스트 포함)와 웹 영향
build 통과를 확인했다. 실제 CEREMONY 390/1440px에서 반복 UI·시간 입력 부재, 0.75배속 선택값과
가사 클릭의 `aria-current=true`를 확인했으며 제거 항목은 현재 목록에서 종료한다.
최종 변경·검증 근거는 [Draft PR #464](https://github.com/goldmayo/oioi-bwg/pull/464)에 연결한다.
실제 연속 재생·실기기 전체 검수 완료를 뜻하지 않는다.

아래 시간 입력·시계 제거·반복 재시안·실행 순서·외부 HTML 검수 기록은 당시 요구와 관찰을 보존한
과거 근거다. 그중 구간 반복에 관한 지시는 이 결정으로 폐기되었으며 현행 TODO나 구현 승인 대기로
다시 회수하지 않는다. 홈 앨범과 하단 내비의 미승인 시안 및 나머지 작업은 별도로 남아 있다.

#### 후속 사용자 결정과 현재 실행 경계 · 2026-12-10

아래 기존 요구·결함 기록과 실행 순서는 당시의 근거로 보존한다. 같은 날 뒤에 받은 다음 사용자 결정이
현재 시안과 후속 구현 범위에 우선하며, 이전 계획을 실제 실행에 맞춰 소급해 바꾸거나 완료 처리하지 않는다.

- **구간 반복의 시간 직접 입력은 제외한다.** 시계 아이콘 제거에 더해 직접 입력하는 방식 자체를
  사용하지 않는다는 후속 결정이다. 아래 값 덮어쓰기·초점·오류 재현은 기존 입력 UI의 결함 근거로 남기며,
  이를 고친 새 시간 입력 폼을 만들라는 현재 요구로 해석하지 않는다. 기존 입력 UI가 제품에서 제거되었거나
  새 시안이 제품에 반영되었다는 뜻도 아니다.
- **모바일과 PC의 사용 상황에 맞는 동작을 비교한다.** 동작 차이를 검토하라는 요구와 특정 방식을
  승인했다는 판단을 구분한다. 모바일 기본 접힘·PC 기본 펼침, 단계별 시작·끝 지정과 세부 조작은
  아직 에이전트 제안이며 사용자 선택 대기다.
- **최근 ImageGen 세 안은 모두 미채택이다.** 비교 이미지를 만든 사실을 디자인 승인이나 제품 적용으로
  기록하지 않는다. 현재는 실제로 눌러 볼 수 있는 HTML 동작 시안을 비교하는 단계다.
- **스킬은 설치하지 않는다.** Impeccable은 제거된 상태이며 다시 설치하지 않는다. 추가 스킬을 찾거나
  비교하라는 요청은 공식 원문을 읽는 조사 범위다. 이번 후속 조사에는 설치 시도가 없었으며,
  설치 실패나 자동 승인 거부가 있었던 것으로 기록하지 않는다.
- **현재 병렬 작업은 제품 밖 세 영역의 시안 제작이다.** 사용자 오케스트레이션 지시에 따라 독립 에이전트
  세 명이 연습 도구(`practice/`), 홈 앨범 영역(`albums/`), 하단 내비게이션(`navigation/`)을 각각 맡고,
  주 에이전트가 실제 화면·조작을 통합 검수한다. 같은 파일을 동시에 수정하지 않으며, 아래 첫 병렬 실행의
  제품 파일 담당 계획과 이번 외부 시안 담당을 혼동하지 않는다. 이 세 시안은 제품 코드에 반영하지 않았다.

현재 외부 시안의 로컬 보관 폴더는
`C:/Users/dudto/.codex/visualizations/2026/11/30/01a22cce-79e1-7cb0-a6e1-4951ee140c83/orchestrated-prototypes-20261210/`다.
로컬 폴더와 브라우저 미리보기는 원격 배포나 다른 기기에서 접근 가능한 서비스 링크가 아니다.
외부 HTML 제작·JavaScript 구문 검사·일부 브라우저 조작 확인은 각각 시안의 근거이며,
제품 구현 완료·실제 YouTube 연동 검증·전체 공개 페이지 검수 완료로 표시하지 않는다.

같은 날 세 영역의 첫 동작 시안을 제작하고 `OIOIBAWIGE-인터랙션-동작시안-20261210.html` 하나로
묶었다. 같은 폴더의 `checks.json`은 390/320/1440px의 부분 조작 근거와 미확인 항목,
`captures/final-*.jpg`는 최종 시안 캡처다. 주 에이전트는 모바일 구간 설정 높이 165px,
잘못된 끝 시각 차단·취소 후 확정 범위 보존, 화면 폭 변경 후 범위·배속 보존, 앨범 전체 보기와
뒤로가기, 상세 경로의 부모 내비 활성 상태를 확인했다. 시안 포장의 해시 경로 오류도 수정 후
단일 HTML에서 다시 확인했다. 실제 YouTube 반복 정확도·광고·실기기 터치·Safari·스크린리더와
전체 제품 검수는 남아 있으며, 세 영역의 디자인 승인을 기다린다.

#### 기존 요구와 결함 근거 · 후속 결정과 대조

- **폐기된 요구 · 구간 반복 시간 옆 시계 제거.** 당시 제품의 [PracticeControls](../apps/web/src/features/chant-sync/ui/PracticeControls.tsx)에
  `Clock3`와 시작·끝의 현재 시각 설정 버튼이 남아 있다. A/B 외부 시안에서만 제거한 상태다.
  실제 컴포넌트의 시계 아이콘·아이콘 버튼과 예약 공간을 제거하고 시간 입력·검증·배속·반복 동작을
  보존한다. 빈 버튼이나 다른 장식 아이콘으로 대체하지 않는다. 모바일·PC 실제 화면에서 부재 확인이 완료 조건이다.
- **폐기된 요구 · 시간 입력의 값 손실·초점·오류 수정.** 2026-12-10 CEREMONY(3:17)를 390×844·1440×900에서 실제 조작해
  재현했다. 최초 끝 값 3:17을 1:36으로 적용한 뒤 다시 3:17을 입력하면 1:36으로 덮어써진다.
  시작 1:2에서 끝을 눌러도 시작으로 초점이 돌아오며, 시작 4:00에서는 끝에 오류가 붙고 시작 수정까지 막힌다.
  입력 초안과 적용 범위를 분리하고 blur 전체 제출·강제 초점·필드별 범위 검증을 수정한다.
  숫자 단독 입력 124의 표시/해석, 모바일 입력 방식, 편집 중 반복 OFF와 적용 시점도 함께 정리한다.
  같은 재현에서 입력 손실 없이 수정·이동·적용되는 것이 완료 조건이며 검수는 제품 수정 완료가 아니다.
  캡처·기준별 판정의 현재 로컬 근거는
  `C:/Users/dudto/.codex/visualizations/2026/11/30/01a22cce-79e1-7cb0-a6e1-4951ee140c83/time-input-audit-20261210/`의
  `OIOIBAWIGE-시간입력-UX검사-20261210.html`과 `observations.json`이다.
- **폐기된 요구 · 배속·구간 반복 디자인 재시안.** 큰 시작·끝 상자 두 개를 드러내는 투박한 구성을 다시 다듬는다.
  시계 없는 A/B는 외부 시안이며 최종 승인이 아니다. 모바일 기본 접힘·PC 기본 펼침은 에이전트 제안으로
  구분하고, 기존 메타데이터 아래·iframe 밖 배치를 유지한다. 같은 곡과 화면 폭으로 비교한 뒤 선택된 안만 제품에 적용한다.
- [ ] **홈 앨범 영역 재시안.** 브레이크포인트별 1·2행 그리드 대신 모든 폭에서 가로 탐색한다.
  최근 N개 다음에 전체 보기 카드를 두는 방향이며 N=4는 제안 값이다. 헤더에 개수·이동 버튼·전체 보기 링크를
  늘어놓았던 구성으로 되돌리지 않는다. 생성 LP 더미는 사용자가 거부했으며, 이후의 2×2 커버 카드도 승인되지 않았다.
  2026-12-10 사용자가 지목한 OpenPencil **‘응원법 찾기’** 시안의 원본 그래픽을 사용해 다시 비교한다.
  원본 추출 완료와 새 카드 승인·제품 적용을 구분한다. 아래 자산 근거를 사용한다.
- [ ] **하단 내비게이션 시안.** 인스타그램처럼 떠 있는 바를 참고해 기존 둘러보기·응원법·더보기에
  앨범 또는 디스코그래피 메뉴를 더하는 안을 만든다. 메뉴명과 활성·누름·초점·전환 모션,
  가사와 안전 영역을 가리지 않는 배치를 함께 비교한다. 기존 시안은 제품 적용·최종 승인 상태가 아니다.
- [ ] **전체 상호작용 상태 대조.** 리스트뿐 아니라 버튼·텍스트 링크·앨범 카드·소개 점·검색·필터·메뉴·탭·토글의
  기본/hover/press/current/focus/disabled를 실제 consumer별로 대조한다. 리스트의 밝은 hover·press·선택 표면이
  과하지 않은지 확인하고 다른 요소와 반응 강도를 맞춘다. 전역 파란색 도배나 새 primary 적용으로 해결하지 않는다.
  마우스 외에 터치·키보드·모션 감소 상태까지 근거를 남긴다.
- [ ] **가사 동작·멤버색 재검수.** 현재 가사·필터 등 선택 박스의 왼쪽 강조선은 서비스 전반에서 금지한다.
  기존 코드 수정 근거와 별도로 실제 재생 중 가사 스크롤이 끊기는 원인·전환 효과·현재 줄 복귀를 확인한다.
  R 따라 부르기 밑줄이 비활성처럼 흐려지지 않는지, Q/W/E/R의 의미별 표시가 유지되는지 곡별로 대조한다.
  W는 사용자 확정값 `#EF87B5`를 유지하며 없는 응원 유형을 보여주려고 데이터를 임의로 만들거나 재분류하지 않는다.
  Q/W/E/R 가사 역할 배분은 아직 최종 합의가 아니며, 색상값 확정과 역할 배분 승인을 구분한다.
- [ ] **서비스 소개 전환·조작 재검수.** 자동 넘김은 기본 활성화하고 별도 자동 넘김 버튼은 제거한다.
  네 점과 CTA가 실제로 반응해야 하며 전환 효과는 다른 관련 전환과 일관되게 적용한다.
  제목 한 단계 축소·본문 14px 유지와 줄 배치 수정은 확정 문구 재작성의 승인이 아니다.
  네 점은 멤버색, 키보드 초점 링은 중립 역할로 유지한다. 이전 문구 후보가 최신 W/E/R 확정 문구를 덮어쓰지 않게 한다.
- [ ] **스크롤바 노출 재검수.** 앱이 소유한 페이지·가사·가로 목록·필터 시트의 스크롤 동작을 유지하면서
  스크롤바가 나타나지 않는지 확인한다. 기존 숨김 구현과 전 페이지 검수 완료를 구분하며,
  소유하지 않은 YouTube iframe의 UI를 덮거나 가려 해결하지 않는다.
- [ ] **타이포·간격·레이아웃 검수.** 사용자가 지정한 `crowdview.app`의 타이포를 참고하고,
  헤더 검색 폭·곡 상세의 영상/가사 비율·더보기의 PC 가용 폭과 모든 관련 컴포넌트의 패딩·마진을 대조한다.
  현재 배경 계층은 보존한다. Apple HIG·Ilbie/Toss-Design-Skill·ContraLabs·UI Pattern Atlas에서
  어떤 기준으로 무엇을 바꾸는지 근거를 남기고, 에이전트 제안 수치를 원칙의 의무값으로 주장하지 않는다.
- [ ] **필터·검색·디스코그래피 후속 검수.** 검색형 앨범 선택과 검색 0건 중앙 배치는 기존 구현을 기준으로 검수한다.
  앨범 증가 시 시트 높이를 늘리지 않고 검색·뒤로가기·초안 취소·적용·URL 복원 흐름을 유지한다.
  입체 갤러리의 전환·연도 변경·긴 제목·모션 감소·모바일 탐색과 불필요한 중복 썸네일 유무를 확인한다.
- [ ] **최근 본 곡·이어보기의 데이터 범위 확정.** 채택한 방향과 기존 구현을 기준으로 저장 기간·삭제·기기 범위를
  확정하고 복귀 흐름을 검수한다. 최근 목록·찜·이어보기를 같은 기능으로 합치지 않는다.
- [ ] **전체 공개 페이지 캡처·단일 HTML 보고서.** 적용한 최종 코드로 모바일·PC 화면을 빠짐없이 캡처한다.
  곡 상세는 사용자 지정대로 1개만 다룬다. 정적 캡처와 실제 조작·실기기 미확인을 구분한 다운로드용 HTML 하나로 제공한다.
- [ ] **보류 · 전역 primary 선정.** 사용자 결정 전 새 강조색을 적용하지 않는다. 멤버색·앨범색·초점·의미 상태색의
  역할을 임의로 전역 primary로 확대하지 않는다. 다크 전용·모바일 선형 로고·고정 서비스 문구 등 기존 합의도 유지한다.

#### 실행 순서와 완료 조건 · 2026-12-10

현재 배경 계층·확정 문구·멤버색 값·실제 커버·로고를 보존하며 기존 컴포넌트에서 발전시킨다.
공연 사진·커버·가사가 주 콘텐츠이며, 새 장식·일러스트·전역 강조색으로 빈틈을 채우지 않는다.
적용 기준의 정본은 [DESIGN](DESIGN.md)이다. 새 primary와 미합의 가사 역할은 실행의 선행 조건이 아니다.
이번 사용자 요청은 계획 수립이므로 이 기록 자체를 제품 수정 완료로 계산하지 않는다.

| 순서 | 실행 범위 | 이 묶음의 완료 조건 |
| --- | --- | --- |
| 1. 확정 수정부터 종료 | 실제 시계 아이콘·버튼·예약 공간 제거. 재현된 시간 입력 덮어쓰기·오류 초점·필드 검증 수정. 확인한 공용 누름 상태 충돌과 잔여 왼쪽 선·링 정리 | 모바일·PC에서 시계 부재와 입력 손실 없는 수정·초점 이동·범위 검증·배속·반복 보존 확인. 해당 TODO를 근거와 함께 종료하며 전체 재감사나 시안 승인을 기다리지 않음 |
| 2. 핵심 가사 화면 안정화 | 동일 곡으로 정상 모션의 끊김 재현·원인 분리·수정. R 판독성·현재 줄·수동 탐색/복귀·seek 확인. 소개의 확정 자동 넘김·전환·문구 보존도 대조 | 같은 영상의 초반·중간·후반 및 수동 탐색 후 복귀에서 수정 전후 확인. 정상 모션과 모션 감소를 따로 검수. W 색과 기존 데이터 의미 보존. 역할 변경이 필요한 제안은 승인 대기로 별도 분리 |
| 3. 미확정 세 영역의 시안 | 시계 없는 연습 도구, OpenPencil 원본을 쓰는 홈 전체 보기, 앨범 메뉴가 추가된 하단 내비를 하나의 보드에 제시 | 같은 실제 콘텐츠·토큰으로 390px/1440px 비교, 320px 잘림 확인. 기본·누름·선택·초점과 필요한 펼침 상태 제시. 최근 N개·접힘 기본값·메뉴명은 제안임을 표시. 영역별 선택을 따로 기록하며 제품에는 아직 적용하지 않음 |
| 4. 선택된 안을 제품에 반영 | 선택된 영역부터 같은 브랜치에서 기존 Base UI·shadcn/ui·Tailwind 체계로 구현. 실제 커버를 추상 그래픽으로 대체하지 않음 | 승인한 콘텐츠·폭·상태의 시안과 실제 화면 비교. 전체 보기의 /albums 이동·뒤로가기, 내비 상세 경로 활성/안전영역, 실제 YouTube 지원 배속·구간 검증·반복 동작 확인. 선택 대기인 다른 영역의 구현은 보류 |
| 5. 전 페이지 상태·간격 검수 | 현재 공개 경로와 실제 consumer 목록을 먼저 고정하고 버튼·링크·커버·검색·필터·내비·탭·토글·소개 점의 상태와 관련 전환을 순서대로 대조. Crowdview 참고 타이포·헤더·상세 비율·더보기 폭·패딩·마진·스크롤바 확인 | 목록의 각 요소를 기본/hover/press/current/focus/disabled 및 해당 복합 상태로 판정. 터치·키보드·모션 감소 구분. 기존 명도 계층과 중립 표면 유지, 새 색·수치 제안은 이유와 적용 범위를 표시. 문제별 실제 수정 후 다시 확인 |
| 6. 최종 코드로 보고 | 공개 페이지마다 모바일·PC 캡처. 곡 상세는 1곡. 변화와 조작 결과를 다운로드 가능한 HTML 하나로 제공 | 모든 캡처를 같은 최종 커밋과 연결. 코드 검사·정적 캡처·실제 조작·실기기 미확인을 분리. 사용자 선택 대기와 검수 실패를 완료에 포함하지 않음 |

**첫 병렬 실행의 담당 경계:** A는 `PracticeControls.tsx`와 관련 기능 검증, B는 가사 추적·강조 진단과
`LyricsViewerClient.tsx`/가사 CSS, C는 제품 밖 세 영역 시안을 맡는다. 주 에이전트가 공용 토큰·상태와
통합 검수를 맡으며 같은 파일을 동시에 수정하지 않는다. 시안의 선택을 기다리는 동안 확정 수정은 계속한다.

**범위별 판단 근거:** HIG는 조작 이름·초점·접힘 후 상태 보존·모션 감소, Toss 스킬은 정보 위계와
상태·문구·간격의 일관성, ContraLabs는 같은 콘텐츠·폭에서 실제 결과 비교, Atlas는 점진적 공개·가로 탐색·
검색/필터의 복귀 흐름에 적용한다. 원칙 이름을 나열한 것을 검수로 세지 않고 문제·변경·근거를 연결한다.
기존 구조로 해결할 수 없는 타이포·배치 변경은 적용 전에 비교하고, 확정 카피를 줄이거나 다시 쓰지 않는다.

**검증과 보고:** 문서·외부 시안만 바꾸는 단계에는 제품 test/build를 새로 실행하지 않는다.
제품 변경 묶음은 영향 범위의 증분 검증과 필요한 Web build/browser smoke를 마친다. 변경이나 실패가 없는
동일 검사를 임의로 반복하지 않으며 push hook이 실행한 검사는 실제 결과대로 구분해 보고한다.
매 묶음 종료 보고에는 구현 완료·사용자 선택 대기·미검수를 각각 적고, 완료한 작은 작업의 코드·화면 근거를
남긴다. 일부 코드 반영을 전체 완료로, 상위 묶음의 미완료를 모든 세부 작업의 미착수로 표현하지 않는다.

OpenPencil 자산 근거(제품 적용 아님): 원본 문서 `OiOiBawige-Standing-Dark`, 데스크톱 페이지
`1542309497:3376`, 보라·주황·하늘색 프레임 `1542309497:3395` / `1542309497:3410` / `1542309497:3425`.
사용자가 확인한 화면은 `source-preview.png`, 원본 그래픽은 `discography-purple.svg` /
`discography-orange.svg` / `discography-blue.svg`, 추출 출처는 `provenance.json`이다.
이 파일들의 현재 로컬 보관 폴더는
`C:/Users/dudto/.codex/visualizations/2026/11/30/01a22cce-79e1-7cb0-a6e1-4951ee140c83/openpencil-recovered-20261210/`다.
로컬 자산 경로는 저장소에 포함된 배포 자산이나 다른 기기에서 접근 가능한 링크를 뜻하지 않는다.

재개 시 [DESIGN](DESIGN.md)·본 절·[PHILOSOPHY](PHILOSOPHY.md)의 원문과 현재 코드·승인된 시안을
읽고 착수한다. 아이디어·역브리핑·시안 요청을 임의의 제품 코드 수정으로 확대하지 않으며,
서로 독립적인 조사·구현·검수는 파일 담당 범위를 나눠 병렬로 진행한다.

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
| P11 기존 관리자·사용자 화면 개선 | 공통 표·Shell·모드별 작업본·입력 페이지와 알림 내역 테이블·중첩 필터 구현, P11 후속 진행 | 곡 속성·중첩 필터·모두 선택 정책 및 공개 응원법 UX 범위 확정. 구현 대조는 P11 계획 §9 | 기존 동작 보존·채택한 UX 요구와 화면별 수용 검증 | [열 조절 #377](https://github.com/goldmayo/oioi-bwg/pull/377), [뱃지 #378](https://github.com/goldmayo/oioi-bwg/pull/378), [표시 개수 #379](https://github.com/goldmayo/oioi-bwg/pull/379), [곡 정보 조회 #380](https://github.com/goldmayo/oioi-bwg/pull/380), [폼 세션 #381](https://github.com/goldmayo/oioi-bwg/pull/381), [곡 정보 페이지 #382](https://github.com/goldmayo/oioi-bwg/pull/382), [응원법 목록 조회 #383](https://github.com/goldmayo/oioi-bwg/pull/383), [응원법 목록 #384](https://github.com/goldmayo/oioi-bwg/pull/384), [표 정렬·행 선택 #385](https://github.com/goldmayo/oioi-bwg/pull/385), [삭제 API #386](https://github.com/goldmayo/oioi-bwg/pull/386), [삭제 화면](https://github.com/goldmayo/oioi-bwg/commit/088c5b9a33ce3c709927f487242dde81012c2e70), [내용 편집 API #395](https://github.com/goldmayo/oioi-bwg/pull/395), [편집 복귀 #397](https://github.com/goldmayo/oioi-bwg/pull/397), [콘솔 공통 레이아웃 #396](https://github.com/goldmayo/oioi-bwg/pull/396), [Shell 책임 분리 #402](https://github.com/goldmayo/oioi-bwg/pull/402), [로그아웃 공용 확인·미저장 보호](https://github.com/goldmayo/oioi-bwg/commit/d16b092850e9f2b5b386de1d79381268910149cb), [목록 디자인](https://github.com/goldmayo/oioi-bwg/commit/07164681402f58353a3c8a36f4463d4ea8e2c9cd), [공용 표시 기반](https://github.com/goldmayo/oioi-bwg/commit/2e3eda948ffd2f022282e8be66977efdd657e64b), [대시보드 hydration 수정](https://github.com/goldmayo/oioi-bwg/commit/4379161b485889de75b36d381ce0dc2cacc54855), [P11 계획](migration/implementation/console-guide-editor/P11-PLAN.md). [비공개 생성 API #392](https://github.com/goldmayo/oioi-bwg/pull/392). 추가는 비공개이며 승인 실행은 P12, P11 전체 완료 아님. P09 추가 개선·P10·P12 제외 |
| Console GA4 이용 분석 | 구현·로컬 검증 완료, Draft PR 검토·운영 배포 보류 | 2026-11-08 배포 준비 시 OCI Vault와 Console GA4 입력 공급 검토 후 별도 Promotion | 최종 PR 검증·동일 후보 digest 배포·실제 운영 조회 확인 | [기능 PR #439](https://github.com/goldmayo/oioi-bwg/pull/439). 기간·개별 실패 복구·기기 및 브라우저 비율을 실제 GA4와 로컬 브라우저에서 검증. [로컬 설정](migration/implementation/LOCAL-DEVELOPMENT-ENVIRONMENT.md#console-ga4-이용-분석) |
| P12 관리자 계정·권한·보안 | 요구 문서화·구현 미착수 | 미정 정책 합의 후 Domain/Auth 계약 개정 | 초대→MFA 활성화·승인 후 공개·회수·슈퍼 보호·감사·마스킹 검증 | [P12 계획](migration/implementation/console-guide-editor/P12-PLAN.md), [기존 G 제안](migration/implementation/console-guide-editor/P06-G-PLAN.md). P11과 독립 |
| 관측 정책 공통화 FWA-04         | 설계 완료·구현 미착수                                     | 순수 leaf와 앱 adapter의 출력 동등성부터 구현 검토                                                                                                                    | 실제 두 consumer·경계·기존 정제 결과/소스맵 보존                 | [미완료 계획](migration/implementation/OBSERVABILITY-POLICY-SHARING-PLAN.md), [설계 완료 결과](migration/implementation/FRAMEWORK-IMPROVEMENT-RESULT.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 추가 부하·자원 관측             | 보류·미실시                                               | DB 불변 범위를 지키는 별도 관측 범위 합의                                                                                                                             | 동시 CRUD/장기 부하·pool/CPU/RSS/디스크 결과 기록                | [P06 결과](migration/implementation/console-guide-editor/P06-RESULT.md#별도-후속과-검증-한계)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| CI 게시 IAM 최소 권한           | 보류                                                      | repo-name/permission 조건 실패를 분리 조사                                                                                                                            | 기존 광역 게시 권한의 축소와 동일 주체 실증                      | [B0 최종 기록](migration/implementation/console-guide-editor/P06-B0-2-RESULT.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| DB role hardening               | 보류                                                      | app role 직접 SQL의 DELETE/version 감소 우회와 역할 분리 설계                                                                                                         | schema·권한 검토 후 별도 승인 범위의 실제 검증                   | [P05-A 결과](migration/implementation/console-guide-editor/P05-A-RESULT.md), [P06 결과](migration/implementation/console-guide-editor/P06-RESULT.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| www/apex Origin CA 수동 갱신    | 예정                                                      | 만료 2027-10-25 15:04 KST 전 운영 절차로 준비                                                                                                                         | 검토·적용·Full strict/TLS·복구 확인                              | [운영 안내](../ops/oci/web-cutover.md), [만료 관측](migration/implementation/console-guide-editor/P06-RESULT.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 안내·약관 본문 개정             | DB 초안 저장·운영 정보 확인 대기                          | 문의처·GA/Sentry/로그 보관·외부 연동과 제보 폼 설정을 확인하고 새 본문 검토                                                                                           | 확인한 사실에 맞는 본문·시행일·개정 공개 및 이전 버전 보존       | [Domain §35](migration/DOMAIN_SPECIFICATION.md#35-서비스-안내와-약관-2026-10-27). [DB 기반 #280](https://github.com/goldmayo/oioi-bwg/pull/280). 기존 공개본과 개정안 다섯 건의 비공개 초안을 분리하며 미확인 사실을 추정해 발행하지 않음                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 공지·업데이트 관리 UI/API       | 미커밋 초안 보존·범위 미정                                | 별도 관리 기능 채택 시 UUIDv7·현행 권한/충돌 계약에 맞춰 초안 재검토                                                                                                  | 채택한 관리 범위의 권한·저장/삭제 충돌·draft 보존 검증           | 공개 조회·기존 내용 DB 전환은 [#278](https://github.com/goldmayo/oioi-bwg/pull/278) 참조. `feature/service-publications`의 `.local/worktrees/recovery-f-cutover` 기존 초안은 수정·초기화하지 않음                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ENV-2 로컬 DB 입력 통합         | 미구현·비차단 보류                                        | 프로젝트 밖 credential·mount 경계·기존 볼륨 보존 검토                                                                                                                 | host/Compose/도구의 동일 입력과 특수문자·충돌·격리 검증          | [미완료 환경 계획](migration/implementation/ENVIRONMENT-CONFIGURATION-PLAN.md#env-2--로컬-db-입력과-시작-경로-통합), [회수 결과](migration/implementation/ENVIRONMENT-CONFIGURATION-RECOVERY-RESULT.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 휴면 메일 재활성화              | 보류                                                      | IMDS 차단을 유지하는 인증·권한·실패 계약 설계                                                                                                                         | 별도 승인된 실제 발송과 비밀 비노출 검증                         | [MAIL-02 결과](migration/implementation/MONOREPO-CONFIGURATION-RESULT.md). 현재 앱 consumer 없음                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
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

## 이전 TODO 대조

이 표는 오래된 지시의 처리 기록이다. 살아 있는 작업은 위 목록에만 유지한다.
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

[AGENTS §9](../AGENTS.md#9-문서-및-변경-원칙)의 종료 규칙을 따른다. 해당 행의 상태·다음 행동·완료
조건·근거를 갱신하고 완료 항목은 최종 근거에 연결한 뒤 목록에서 제거한다. 상세 규칙을 이곳에 복제하지 않는다.
