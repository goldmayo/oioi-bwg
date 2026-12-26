# 박자에 맞춰 파형에서 노트 시각 고르기

**P10 검토안** · 전주의 드럼 소리처럼 짧은 타격을 파형에서 찾은 뒤 원하는 시각에 노트를 넣는 과제를 다룬다. [막대 선택 구상](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/ROADMAP.md#L408-L423)은 [#365](https://github.com/goldmayo/oioi-bwg/pull/365)에서 후속 검토로 남겼다. 기본값이나 구현 순서는 정해지지 않았다.

## 기존 편집기로 할 수 있는 일

- [노트 편집](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/apps/console/src/features/manage-lyrics/ui/LyricsEditorClient.tsx#L155-L199)에서 `N`으로 노트를 추가하고 선택한 노트를 좌우 방향키로 10ms, Shift와 함께 100ms씩 옮긴다. [보조 키를 누르고 클릭](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/apps/console/src/features/manage-lyrics/ui/LyricsEditorClient.tsx#L304-L310)하면 여러 노트를 선택할 수 있다.
- [파형의 시간 눈금 드래그](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/apps/console/src/features/manage-lyrics/ui/WaveformPanel.tsx#L266-L304)는 A–B 반복 **구간**을 정한다. 미세 이동과 구간 반복은 [P09로 앞당겨 적용](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/DESIGN.md#L779-L789)했다. 한 막대에서 **시각 하나**를 고르는 기능, 사각형을 그려 여러 노트를 선택하는 기능은 별도 검토 대상이다.

## 비교할 조작

[BPM과 첫 박 위치](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/DESIGN.md#L711-L730)를 기준으로 한 박을 `n`칸으로 나누면 한 칸은 `60 / BPM / n`초다. 예를 들어 120 BPM을 네 칸으로 나누면 한 칸은 125ms다. 각 칸의 파형에서 가장 큰 진폭을 막대 높이로 표시하는 안이다. 자동 박자 검출을 전제로 삼지 않는다.

1. **보고 고르기** · 막대 시작점, 중앙, 가장 큰 피크가 있는 구간을 기준으로 선택 시각을 비교한다. [저장된 파형](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/packages/contracts/src/waveform.ts#L21-L45)은 구간별 최솟값과 최댓값을 담고, [확대 표시](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/apps/console/src/features/manage-lyrics/lib/peaks-display-data.ts#L3-L23)는 그 값을 반복한다. 구간 안에서 타격이 일어난 정확한 순간은 복원할 수 없다. 피크를 쓸 경우 어느 구간을 대표 시각으로 삼을지와 허용 오차부터 정한다.
2. **듣고 입력하기** · 선택한 시각으로 영상을 이동해 먼저 듣고 노트를 추가하는 방식과 바로 추가하는 방식을 비교한다. 구간 반복을 바꾸거나 의도치 않게 노트가 추가되지 않는지 본다.
3. **미세 조정하기** · 실제 타격이 격자에서 벗어날 때를 포함한다. 첫 박을 지정한 후 Snap을 켜면 격자에 맞추고 미세 이동은 이를 우회하는 안을 비교한다. Snap 적용 대상, 분할 기본값과 확대별 표시 밀도는 미정이다.

## 채택 전에 확인할 것

- [실제 영상과 파형 대조](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/WORK.md#L137-L140)에서 같은 참고 영상의 초반·중간·후반을 듣고 반복 이동한다. 일정하게 어긋나는 시간과 재생 후반으로 갈수록 커지는 오차, 영상 이동 지연을 구분한다. JSON 등록 성공이나 모의 재생만으로 이 검사를 완료 처리하지 않는다.
- 같은 곡과 타격 지점으로 기존 수동 입력과 후보를 비교한다. 입력 소요 시간, 목표 시각과 저장한 시각의 차이, 수정 횟수를 확인한다. 사각 드래그 다중 선택은 별도 과제로 평가한다.
- 격자·분할·Snap 설정 변경만으로 기존 노트의 시각이나 선택이 바뀌지 않아야 한다. 막대 폭을 노트 종료 시각으로 저장하지 않는다. 드래그 한 번을 한 번에 되돌릴 수 있고 취소 시 원래 위치로 복귀하는지 확인한다. 파형이 없을 때도 기존 가사 표와 시간 입력을 유지한다.

[파형 등록과 편집기 이력](../../archive/PRODUCT.md) · [Console 디자인 기준](../../console/DESIGN.md)
