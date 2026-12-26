# Console 감사 이력과 개인정보 보호의 남은 결정

[업무별 매트릭스](../../domain/DOMAIN_SPECIFICATION.md#183-console-감사-매트릭스)는 2026-12-26에 채택했다.
[기존 구현 조사 #528](https://github.com/goldmayo/oioi-bwg/issues/528)에서 당시 저장 필드와 검증 근거를 확인한다.
[초기 검토안](https://github.com/goldmayo/oioi-bwg/blob/76b659ace0f9d67483cae4509c6523fe357a899a/docs/blueprints/console/AUDIT-PRIVACY.md)은 당시 선택지를 추적하는 자료다.

## 운영 전에 결정할 사항

- **마스킹된 목록** · 기록 실패 시 응답을 차단할지, 정제된 경고를 남기고 조회를 허용할지 결정한다.
  권한 확인·복구에 필요한 접근과 추적 공백을 비교하고, 자동 재조회가 기록에 미치는 영향을 확인한다.
- **증거의 수명** · 관리자 이벤트, 콘텐츠 버전, 작업 기록, 로그와 백업별로 목적·접근자·적용 근거·기산점과 종료 조건을 확인한다.
  최초 슈퍼 지정 재시도의 기존 이벤트 대조, 곡 삭제로 사라지는 Job, 백업 복원 뒤의 재처리를 검증한다.
  법령 적용 여부와 기간, 실제 파기 절차는 미정이다. 기간을 확정하기 전에는 과거 가정으로 수집·파기를 시작하지 않는다.

Console 담당자는 결정 시 근거와 시행 범위를 해당 계약·운영 안내에 반영하고 이곳의 해결된 질문을 회수한다.

## 별도 운영 조건 · 구 인증 자료

[전환 계획 §4.2 원문](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P12-PLAN.md#L117-L138)은 **복구 훈련·보관 기간·파기 승인이 끝난 뒤에만** 구 인증 자료와 키를 정리하도록 한다. 격리 DB의 합성 계정 검증으로 운영 복구 훈련을 대신할 수 없다. 이는 구 인증 전환의 안전 조건이며 새 감사 기록의 보존 기간과는 별개다.

실제 판단은 [운영자 인증 안내](../../guide/CONSOLE-AUTH.md)와 [OCI 전환·복귀 절차](../../../ops/oci/README.md#924-console-인증-전환과-전용-키)를 따른다. [초대 실수신 #498](https://github.com/goldmayo/oioi-bwg/issues/498)과 [전환 수용 #502](https://github.com/goldmayo/oioi-bwg/issues/502)은 각 이슈에서 확인한다.
