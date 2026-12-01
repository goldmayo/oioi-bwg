---
name: 어이어이바위게 HIG 공개 웹 프리뷰
description: 곡을 빠르게 찾고 함께 외칠 부분을 읽는다.
colors:
  accent: "#28647e"
  on-accent: "#fff"
  tint: "#e6f0f4"
  bg: "#f5f7f8"
  surface: "#fff"
  soft: "#eef2f4"
  ink: "#17252d"
  muted: "#52636d"
  line: "#dce3e7"
  control: "#728995"
  error: "#ad303a"
  dark-accent: "#8ec5dd"
  dark-on-accent: "#10212b"
  dark-tint: "#213f4d"
  dark-bg: "#111315"
  dark-surface: "#1b1e21"
  dark-soft: "#272c30"
  dark-ink: "#f2f6f8"
  dark-muted: "#b4c3cb"
  dark-line: "#363f45"
  dark-control: "#6f8997"
  dark-error: "#ff9aa3"
  pink-accent: "#9b365f"
  pink-tint: "#f9e6ee"
  dark-pink-accent: "#f2a1c2"
  dark-pink-on-accent: "#321323"
  dark-pink-tint: "#492838"
  lime-accent: "#4a621a"
  lime-tint: "#e9f0d6"
  dark-lime-accent: "#c3d773"
  dark-lime-on-accent: "#202a15"
  dark-lime-tint: "#384426"
typography:
  display:
    fontFamily: "Pretendard, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "clamp(36px,3.5vw,52px)"
    fontWeight: 720
    lineHeight: 1.33
    letterSpacing: "-.035em"
  headline:
    fontSize: "32px"
    fontWeight: 720
    lineHeight: 1.25
    letterSpacing: "-.035em"
  title:
    fontSize: "23px"
    fontWeight: 680
    lineHeight: 1.35
    letterSpacing: "-.025em"
  body:
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.55
  cue:
    fontSize: "clamp(21px,2vw,27px)"
    fontWeight: 650
    lineHeight: 1.55
    letterSpacing: "-.025em"
rounded:
  tag: "6px"
  row: "8px"
  field: "12px"
  panel: "16px"
  sheet: "24px"
  pill: "999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  panel: "28px"
  section: "32px"
  page: "48px"
  wide-gap: "56px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "12px 22px"
  button-secondary:
    backgroundColor: "{colors.soft}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "12px 22px"
  search-field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    padding: "12px 48px"
  source-tag:
    backgroundColor: "{colors.soft}"
    textColor: "{colors.muted}"
    rounded: "{rounded.tag}"
    padding: "3px 8px"
  segmented-control:
    backgroundColor: "{colors.soft}"
    rounded: "{rounded.field}"
    padding: "4px"
  guide-panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.panel}"
    padding: "28px"
---

# Design System: 어이어이바위게 공개 웹 프리뷰

## Overview

**Creative North Star: "곡을 빠르게 찾고 함께 외칠 부분을 읽는다."**

앨범 아트와 응원 구절을 앞세우고 탐색·표면은 차분하게 둔다. 멤버 컬러는 브랜드 흔적에, 강조색은 행동과 현재 읽을 구간에 쓴다.

이 파일은 운영 채택 전 독립 제안의 반복 편집 문맥이다. 값은 [실제 스타일시트](dist/styles.css)에서 추출했으며, 프리뷰 밖의 [전역 디자인 원칙](../../../docs/DESIGN.md)을 대체하지 않는다. 제품 범위·유지 책임은 [PRODUCT.md](PRODUCT.md)가 소유한다.

**Key Characteristics:**

- 실제 앨범 아트가 중심인 중립 표면
- 행동·선택·현재 구간을 연결하는 semantic color
- 한글 중심의 단일 가변 서체와 평면적 정보 위계

## Colors

### Primary

바위게 블루를 기본으로 두고 팬덤 핑크·공연장 라임을 같은 역할의 비교 대안으로 제공한다. frontmatter의 접두어 없는 값은 기본 라이트, `dark-`는 다크, `pink-`·`lime-`는 팔레트 override다. 기본 CTA의 글자색은 `on-accent`, 다크 대안은 각 팔레트의 `on-accent`를 짝으로 쓴다.

### Neutral

`bg`는 화면, `surface`는 내용·시트, `soft`는 보조 컨트롤, `ink`·`muted`는 정보 위계, `line`·`control`은 경계, `error`는 오류 역할이다. 다크 배경·표면은 무채색에 가깝게 유지한다. 대안별 보조색 override의 전체 목록은 스타일시트가 소유한다. JSON의 합성 색 띠는 패널 표시용 명도 탐색이며 적용 토큰이 아니다.

**The Semantic Pair Rule.** 강조색과 그 위의 글자색을 테마별 한 쌍으로 전환하고, 선택·출처는 문구와 아이콘으로도 구분한다.

## Typography

Display와 본문 모두 자체 호스팅 Pretendard를 사용한다. 위 타입은 기본 데스크톱 값이며 제목은 한글 단어를 유지한다. 보조 정보는 작은 글자와 `muted`로 분리한다. 모바일에서는 hero가 `clamp(27px,5.5vw,39px)`·행간 1.4, 섹션 제목은 21px, 응원 구절은 24px로 바뀐다.

## Layout

기본 컨테이너는 1328px, 좌우 여백은 48px다. 1100px 이하에서는 32px, 760px 이하에서는 20px로 줄인다. 1700px 이상에서는 컨테이너를 1440px로 넓힌다. 앨범 선반은 6→3→2열로 바뀌며, 곡의 영상·응원 안내는 모바일에서 한 열로 이어진다. 모바일 상위 탐색은 safe area를 포함한 하단 고정 영역에 둔다.

## Elevation & Depth

기본 화면·곡 목록·앨범은 평면으로 두고 표면색과 얇은 구분선으로 관계를 보여준다. 시트와 toast만 그림자를 쓴다. 정확한 그림자·overlay·모션 값은 [.impeccable/design.json](.impeccable/design.json)의 확장 항목이 소유한다.

## Shapes

앨범과 패널은 완만한 모서리, 입력창은 그보다 작은 모서리, 주 CTA는 캡슐을 쓴다. 원형 아이콘 버튼은 44px이며 모바일 앨범 진입 CTA의 42px 높이를 전체 조작 표준으로 승격하지 않는다. 시트는 데스크톱 중앙, 모바일 하단에서 같은 시각 언어로 열린다.

## Components

- **Buttons:** primary는 강조색, secondary는 보조 표면이다. 기본 높이는 최소 48px이며 hover는 2px 상승, 누름은 0.96배다. 비활성은 보조색과 문구로 구분한다. `focus-visible`은 강조색 3px 외곽선·4px offset이다.
- **Chips:** 공식·팬덤은 배지의 텍스트와 서로 다른 아이콘으로 표시한다. 출처는 동작 종류와 구분한다.
- **Cards / Containers:** 앨범은 아트·제목·연도에 집중하고, 응원 안내는 surface 패널로 묶는다. 카드별 그림자를 추가하지 않는다.
- **Inputs / Fields:** 검색은 surface 위 control 경계와 52px 최소 높이, 선택 상태는 segmented control의 surface와 `aria-pressed`로 드러낸다.
- **Navigation:** 데스크톱은 헤더의 세 텍스트 목적지, 모바일은 같은 목적지의 아이콘·문구다. 현재 목적지는 `aria-current`와 색·굵기로 구분한다.
- **Cue preview:** 현재 구절은 강조색과 6px 가로 이동으로 보인다. OS 또는 화면 설정의 모션 감소가 켜지면 구절 이동·hover 이동·전환을 없애고 색과 상태 표시를 유지한다. 모션 비교는 [별도 화면](dist/motion.html)에서 다룬다.

## Do's and Don'ts

### Do:

- **Do** 실제 아트워크와 곡명을 먼저 읽히게 한다.
- **Do** 상태의 색과 문구·아이콘을 함께 유지한다.

### Don't:

- **Don't** 동작 예시를 실제 응원법·타이밍으로 제시한다.
- **Don't** 이 제안의 토큰을 운영 앱의 확정 계약으로 취급한다.

