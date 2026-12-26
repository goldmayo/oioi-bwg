# 응원법과 제품 화면의 변경 이력

2026년 10~12월 공개 Web과 Console의 주요 변경을 기록한다. 화면의 현재 동작은 [Web](../web/README.md)과 [Console](../console/README.md), 인증 전환은 [Console 분리 이력](CONSOLE.md)을 참고한다. 아래의 수량과 검증 결과는 각 배포 당시의 관측이다.

## 설계 당시의 근거

초기 구조 분석은 2026-10-05 [코드와 설정](https://github.com/goldmayo/oioi-bwg/tree/a8d157960adea83c26d692709a0ad45b71884c88)을 읽은 기록이다. 당시 운영 DB 조회나 실행 측정은 없었다. 파형 기술 검토의 다운로드·분석 경로는 제안이었고, 이후 ARM64 분석기로 확인한 합성 음원의 시간 일치만으로는 실제 영상과 맞는지 판단할 수 없었다.

## P07 · 여러 응원법과 공개 화면

2026-10-27에 기존 26곡을 모두 콘서트 응원법으로 이관했다. 응원법·스냅샷·공개 이력은 각각 26건이었다. 공식 5곡, 팬덤 21곡으로 분류했고 부모 앨범이 비공개인 한 곡은 계속 숨겼다. 페스티벌 응원법은 이관하지 않았다. 기존 공개 약관 5건과 비공개 개정안 5건을 분리해 초안은 발행하지 않았다.

- **복구 검증** · 백업을 별도 DB에 복원하고 이관 마지막에 오류를 내 전체 취소를 확인했다. 복원본의 사후 검사에서 역할 전환이 거절되자 권한을 늘리거나 이관을 반복하지 않고 앱 역할로 별도 연결해 검증했다. 운영에서는 한 번 적용했다.
- **서비스 검증** · [#285](https://github.com/goldmayo/oioi-bwg/pull/285) 배포 후 공개 API 35건의 응답과 가시성이 유지됐고 1440px와 390px에서 화면 검사 14건이 통과했다. 모드 변경 시 재생 위치 보존과 링크 공유의 로컬 검증에는 영상·클립보드 대역을 썼다.

## P08 · 서버 분석 중지와 로컬 등록 전환

1. **알림 선행** · [#307](https://github.com/goldmayo/oioi-bwg/pull/307)에서 공통 알림과 작업 결과 연결을 배포했다. 시험용 실패 알림을 운영 Chrome에서 수신했다. 닫힌 탭에서의 동작, 알림을 눌렀을 때의 이동, iOS와 기기 연결 회수는 별도 확인 대상이었다.
2. **서버 분석 중지** · [#355](https://github.com/goldmayo/oioi-bwg/pull/355)에서 실제 요청이 대기열을 거쳐 실행 단계까지 갔지만 지정 영상의 재생 허용 지역에 서버 소재지가 포함되지 않아 추출에 실패했다. 반복 재시도를 막기 위해 실행기를 중지했다. 합성 입력 시험의 성공과 실제 영상 실패를 구분한다.
3. **로컬 등록 성공** · [#360](https://github.com/goldmayo/oioi-bwg/pull/360)에서 관리자 PC로 분석을 옮기고 Console에서 JSON을 등록했다. 실제 저장 결과가 로컬 출력과 일치했고 진행 중인 작업은 성공으로 바뀌었다. 가사와 공개 시각 정보는 보존됐다. 성공 알림 한 건은 저장됐지만 기기 발송 대기는 없었다.
4. **중단 범위** · 실행기 연결은 해제했고 VM 전용 구성 회수는 사용자 결정으로 보류했다. 공통 알림과 대기열·실행기 소스는 보존했다. 당시 중단 결정은 자원 삭제나 서버 분석 재개를 승인하지 않는다.

## P09 · 편집기와 작업 도구

| 구분 | 어디까지 확인했나 |
| --- | --- |
| 첫 편집기 | [#335](https://github.com/goldmayo/oioi-bwg/pull/335)에서 노트 편집기와 JSON 등록을 연결하고 [#362](https://github.com/goldmayo/oioi-bwg/pull/362)에서 배포했다. 영상 시각 미세 조정과 A–B 반복은 P10에서 이 단계로 앞당겼다. |
| 후속 화면 검수 | [#372](https://github.com/goldmayo/oioi-bwg/pull/372)에서 파형·가사·추임새를 공통 시간축과 재생 커서 하나로 맞췄다. 타이밍·가사 탭은 같은 초안과 실행 취소 이력을 사용한다. 저장 전 미리보기를 포함해 [#375](https://github.com/goldmayo/oioi-bwg/pull/375)로 배포했다. |
| Operator | [#373](https://github.com/goldmayo/oioi-bwg/pull/373)에서 브라우저 MFA부터 음원 생성·등록·재개를 로컬로 검증했다. [#375](https://github.com/goldmayo/oioi-bwg/pull/375)에서 백업 복원 확인 후 DB 변경을 적용하고 도구 연결 활성화와 두 앱의 상태를 확인했다. 당시 운영 계정의 전체 등록 흐름은 별도였다. |

**남은 확인** · 실제 참고 영상과 등록 JSON을 놓고 초반·중간·후반 세 지점 이상에서 직접 들어야 일정한 시간차와 누적 오차를 구분할 수 있다. 편집기 배포나 시험용 재생기로 이 검증을 대신하지 않았다.

## P10 · 선택 기능 검토

[#365](https://github.com/goldmayo/oioi-bwg/pull/365)는 BPM과 첫 박을 기준으로 파형 막대를 골라 시각을 지정하는 구상을 남겼다. 박자 격자·자동 맞춤·사각 영역 다중 선택은 검토 단계다. [파형 선택 설계 후보](../blueprints/console/WAVEFORM-SELECTION.md)에서 검토 범위를 확인한다. P09에 들어간 미세 조정·구간 반복을 다시 미구현으로 세지 않는다.

## P11 · 목록과 작업 화면

- **관리 흐름** · 곡과 앨범의 정보·수정 화면, 응원법 목록과 모드별 작업본, 비공개 추가와 편집 후 복귀를 연결했다. 알림 내역에는 중첩 필터와 읽음 처리를 적용하고 행 선택은 제외했다. 11월 3일의 비교표는 그 시점의 관찰이다. 공개 Web 시안과 공동 편집·승인 제안은 구현 범위로 집계하지 않는다.
- **셸과 대시보드** · [#448](https://github.com/goldmayo/oioi-bwg/pull/448)은 테마와 모바일 탐색, 필터 시트, 열 조절, 대시보드 위젯을 통합했다. 이 커밋은 [#465](https://github.com/goldmayo/oioi-bwg/pull/465) 배포에 포함됐다. [#439](https://github.com/goldmayo/oioi-bwg/pull/439)에서 실제 GA4를 연결한 로컬 화면을 검증했고 [#441](https://github.com/goldmayo/oioi-bwg/pull/441)의 [배포 실행](https://github.com/goldmayo/oioi-bwg/actions/runs/42390520867)은 성공했다. 운영자가 실제 보고서 값을 대조했는지는 해당 PR에서 확인되지 않는다.

### 공용 테이블의 세 차례 변경

1. **부분 구현** · [#251](https://github.com/goldmayo/oioi-bwg/pull/251)의 정렬·페이지 이동은 [#253](https://github.com/goldmayo/oioi-bwg/pull/253)에서 배포했지만 공용 기능 15개와 소비 화면의 조합 요구를 충족하지 못했다.
2. **공용 기능 복원** · [후속 커밋](https://github.com/goldmayo/oioi-bwg/commit/4a517def6da34ea3c9ad883f8e9146112a032e37)에서 15개 기능과 두 목록의 조합 방식을 복원했다. 실제 CSS와 컴포넌트를 사용한 격리 화면 40개 조건에서 브라우저 예외는 없었다. 해당 변경은 [#285](https://github.com/goldmayo/oioi-bwg/pull/285)의 검증 소스에 포함됐다. 모든 목록이 15개 기능을 노출하거나 서버 페이징을 지원한다는 뜻은 아니다.
3. **제품 적용** · [#477](https://github.com/goldmayo/oioi-bwg/pull/477)에서 응원법·곡·앨범의 필터와 선택, URL 복귀를 통합했다. 서식 오류와 검증 도구 경로를 바로잡고 최종 CI를 통과했다. 통합 커밋은 [#508](https://github.com/goldmayo/oioi-bwg/pull/508) 배포에 포함됐다. [#477](https://github.com/goldmayo/oioi-bwg/pull/477)의 1440px·390px 화면 검사는 시험 데이터로 진행했다. 당시 실제 로그인 후 DB 목록과 저장은 미확인이었다. 필터 밖 선택의 보존과 전체 선택·일괄 처리 정책은 구분한다. 모바일 필터 시트의 모션 감소 설정에도 진입 동작이 남는 문제는 당시 수정 범위 밖이었다.

## 공개 검색 노출과 홈 이미지

**검색 노출** · [#249](https://github.com/goldmayo/oioi-bwg/pull/249)에서 숨김 앨범의 곡이 사이트맵에 남는 문제와 존재하지 않는 약관의 응답을 고쳤다. 배포 준비 중 임시 디렉터리 정리 검사가 실패해 같은 커밋으로 재실행한 뒤 [#253](https://github.com/goldmayo/oioi-bwg/pull/253)을 배포했다. 사이트맵은 27개에서 37개 주소로 바뀌었고 숨김 곡 제외와 없는 약관의 404를 확인했다. 검색엔진 색인·순위와 로그인 후 목록 조작은 이 공개 HTTP 확인에 포함되지 않았다.

**홈 이미지** · 여덟 단계의 계획을 [#460](https://github.com/goldmayo/oioi-bwg/pull/460)에 통합했다. 승인된 백업과 복원 검증 뒤 DB 변경을 적용하고 [#465](https://github.com/goldmayo/oioi-bwg/pull/465)에서 두 앱의 이미지와 상태를 대조했다. 비로그인 관리 화면의 로그인 이동과 관리 API의 401을 확인했다. 운영 저장소에 실제 이미지를 올리고 저장·공개해 사용자 홈에서 확인하는 절차는 이때 실행하지 않았다. [#516](https://github.com/goldmayo/oioi-bwg/pull/516)의 후속 권한 회귀도 저장소와 CDN에 모의 응답을 썼다.

[단계별 판정으로 돌아가기](README.md)

<details>
<summary>통합 전 근거 11건과 당시 판정</summary>

- [AUDIO-FEASIBILITY](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/AUDIO-FEASIBILITY.md#L13) · 초기 파형 생성 기술 검토와 합성 음원 실험의 범위를 구별했으며 실제 영상 시간축은 미검증이다.
- [CURRENT-STATE](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/CURRENT-STATE.md#L15) · 2026-10-05의 a8d15796 코드와 설정을 읽은 시점 고정 조사로 운영 DB 확인은 없었다.
- [DESIGN](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/DESIGN.md#L21) · 다중 응원법 배포, 파형 작업 대기열 설계, 로컬 JSON 전환과 편집기 후속 제안이 섞여 있다.
- [P07-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P07-RESULT.md#L151) · 26곡 이관과 [#285](https://github.com/goldmayo/oioi-bwg/pull/285) 배포 후 공개 API 35개의 응답과 숨김 상태를 대조했고 화면 검사도 통과했다.
- [P11-PLAN](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P11-PLAN.md#L282) · 11월 3일 당시 목록과 작업본 구현을 대조한 표에 선택 범위와 화면 개선 후보가 함께 남아 있다.
- [COMPOSABLE-DATA-TABLE-EXPANSION-PLAN](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/COMPOSABLE-DATA-TABLE-EXPANSION-PLAN.md#L153) · 응원법·곡·앨범의 필터와 복귀 작업은 [#477](https://github.com/goldmayo/oioi-bwg/pull/477)로 병합됐고 모두 선택의 범위 등은 미정이다.
- [COMPOSABLE-DATA-TABLE-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/COMPOSABLE-DATA-TABLE-RESULT.md#L95) · 공용 테이블 15개 기능과 두 소비처 전환을 검증했다. 서버 페이징과 운영 배포는 범위 밖이었다.
- [CONSOLE-DATA-TABLE-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/CONSOLE-DATA-TABLE-RESULT.md#L102) · 정렬·페이지 이동에 한정한 초기 구현은 전체 요구를 충족하지 못했다. 당시 운영 반영은 별도 결과가 소유한다.
- [HOME-CAROUSEL-CMS-PLAN](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/HOME-CAROUSEL-CMS-PLAN.md#L4) · 최초의 여덟 단계 계획은 [#460](https://github.com/goldmayo/oioi-bwg/pull/460)으로 통합됐고 배포 PR [#465](https://github.com/goldmayo/oioi-bwg/pull/465)도 병합됐다. 실제 운영 수용은 별도다.
- [PUBLIC-SEO-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/PUBLIC-SEO-RESULT.md#L27) · 사이트맵에 숨긴 앨범이 노출되는 문제와 잘못된 약관 경로를 고쳤다. 검색 색인·순위는 확인하지 않았다.
- [SERVICE-POLISH-RELEASE-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/SERVICE-POLISH-RELEASE-RESULT.md#L87) · 공동 배포 후 공개 HTTP를 점검하고 실패한 검사와 재실행 결과를 구분했다. 로그인 후 조작과 색인은 제외했다.

</details>
