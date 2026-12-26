# Web·Console 오류 정보 정제 규칙 공통화안 (FWA-04)

**설계 완료·구현 미착수.** 두 앱이 같은 입력을 다르게 정제할 위험을 줄이되, 오류 분류와 전송 대상은 각 앱이 관리하는 제안이다. 현행 기준은 [헌법](../../architecture/01-architecture-constitution.md)과 [오류 처리·관측 계약](../../architecture/09-error-ux-observability.md)을 따른다.

## 무엇을 공유할 수 있나

[당시 감사](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/FRAMEWORK-STRUCTURE-AUDIT.md#L108-L124)에서는 앱 태그와 참조 경로를 제외하면 서버 이벤트와 브라우저 정책의 본문 751줄이 같았다. 이는 당시 측정값이다. [후속 결과](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/FRAMEWORK-IMPROVEMENT-RESULT.md#L93-L105)는 오류 복구와 앨범 화면 개선을 구현하고 이 작업은 설계까지 마쳤다고 기록한다.

| 선택 | 적용 범위와 판단 조건 |
| --- | --- |
| 앱별 구현 유지 | 최신 코드에서 규칙이나 입력 계약이 다르면 각각 유지한다. 수정 시 두 앱의 결과를 함께 대조해야 한다. |
| 빌드 정보부터 공유 | [Web](../../../apps/web/src/shared/lib/sentry-build-metadata.ts)과 [Console](../../../apps/console/src/shared/lib/sentry-build-metadata.ts)의 경로·릴리스·Debug ID 정제 함수부터 비교한다. 같은 입력에서 같은 결과를 만들면 공통 모듈로 옮길 후보가 된다. |
| 추가 정제 규칙 검토 | 요청·이벤트 ID 형식, 브라우저 예외와 프레임 비식별화, 서버 이벤트의 허용 필드 추출을 각각 검토한다. 앱별 입력과 결과를 대조하기 전에는 전체 변환기를 옮기지 않는다. |

환경변수에서 릴리스를 읽는 함수, 경로·작업 허용 목록, 요청 헤더, 오류 분류, 앱 태그, 중복 억제 상태와 Sentry 초기화·전송은 앱에 둔다. 공통 후보는 입력을 바꾸지 않고 허용한 값만 반환한다. SDK 기본 개인정보 설정만으로 앱의 정제 규칙을 대신할 수 없다.

## 채택 전에 확인할 것

1. [원안](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/OBSERVABILITY-POLICY-SHARING-PLAN.md#L43-L82)의 비공개 패키지 `packages/observability`는 제안 단계다. 채택 시 헌법의 패키지 경계와 검사 규칙부터 함께 개정한다. 첫 공개 경로는 `build-metadata`로 한정하고 두 앱의 실제 호출부와 기존 경로를 함께 연결한다. React·Next·Node·DB·SDK 실행 코드, 환경 조회와 전역 상태를 공통 모듈에 들이지 않는다.
2. 양쪽 앱에서 이관 전후의 릴리스·경로·`debug_meta` 출력과 유효한 소스맵 연결 정보를 대조한다. 쿼리·프래그먼트와 허용되지 않은 값 제거, 이미지 128개 상한, 예외를 던지는 속성 접근과 입력 불변성을 확인한다. 추가 이관 시 최초 관측·중복 처리와 SDK 처리 후 `beforeSend` 결과까지 비교한다.
3. 앱 의존성·잠금 파일, [Next 설정](../../../packages/config/next.ts), [Web](../../../apps/web/Dockerfile)·[Console](../../../apps/console/Dockerfile)의 Docker 빌드 입력과 Turbo 영향 판정을 대조한다. 개발 이미지는 명시적으로 복사하는 패키지 목록을, 운영 이미지는 앱별 의존성 추출 결과를 확인한다. 공통 변경이 양쪽 이미지에 전파되고 독립 릴레이에는 불필요하게 전파되지 않는지 확인한다. 브라우저·서버 번들과 두 앱의 standalone 빌드까지 검증한다.

실제 외부 전송과 운영 수용은 [관측 이력](../../archive/OPERATIONS.md)에서 별도로 확인한다. 관측 담당자는 채택한 규칙을 관측 계약에 반영하고, 장기간 참고할 선택 이유가 있으면 ADR에 남긴다.
