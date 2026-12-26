# Console 감사 이력과 개인정보 보호 검토안

관리자가 변경한 내용과 개인정보에 접근한 경위를 어디까지 확인할 수 있어야 하는지 검토한다. [P12 §5의 수집 후보](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P12-PLAN.md#L140-L159) 중 기존 기록으로 답할 수 없는 질문만 후속 설계 대상으로 삼는다.

## 이미 남기는 기록

- [관리자 이벤트](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/packages/server/src/db/schema.ts#L328-L355)는 최초 등록, 초대·취소·수락, 역할 생성·수정·삭제와 배정·회수, 복구 발급·완료를 구분한다. 조직·행동·대상·시각과 이벤트에 따른 수행자, 역할, 권한, 복구 요청 식별자를 저장한다.
- [관리 서비스](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/packages/server/src/services/console-admin-management.ts#L85-L106)는 변경과 기록을 같은 트랜잭션에서 처리한다. 재발송도 `invite`로 남으므로 행동 이름만으로 최초 발송과 재발송을 구별하거나 실제 수신을 증명할 수 없다.
- [관리자·초대 대기 목록](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/packages/server/src/repositories/console-role-repository.ts#L108-L159)은 서버 조회 단계에서 이메일을 가린다. [도메인 §4.5](../../domain/DOMAIN_SPECIFICATION.md#45-p12-console-역할과-권한-2026-12-13)는 감사 이력 조회를 슈퍼관리자에게만 허용하고 기록 변조를 금지한다. 이 규칙만으로 개인정보 원문 열람이나 내보내기를 허용하지 않는다.

## 추가로 결정할 질문

| 목적 | 검토할 내용 |
| --- | --- |
| 콘텐츠 변경 추적 | 수정·공개·숨김·삭제·복원 중 어떤 행동에 수행자와 대상, 시각, 변경 버전이 필요한가? 성공한 변경과 이력을 함께 저장할 범위는 어디까지인가? |
| 인증과 권한 확인 | 실패·거절·회수를 어떻게 구분할까? 업무가 롤백돼도 필요한 거절 기록을 남기면서 오류 로그와 중복되지 않게 할 수 있는가? |
| 개인정보 접근 점검 | 목록 조회·원문 열람·다운로드를 구분해야 하는가? 업무 목적과 접근 사유, 결과, 요청 식별자 중 무엇이 필요한가? |
| 조회와 보존 | 조사에 필요한 검색·상세 항목은 무엇인가? 기록 종류별로 누가 점검하고 보관·파기 결과를 어떻게 검증할 것인가? |

[설계 당시의 검증 제안](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P12-PLAN.md#L182-L186)은 허용한 필드만 서버에서 가공하고 응답을 검증하는 방식이다. 목록·본인 정보·업무상 원문 열람의 필요성을 각각 판단한다. 새 권한, 공동 편집과 승인 절차는 미정이다.

- 같은 작업을 정상 처리·거절·저장 실패로 나눠 실제 변경 여부와 남은 기록이 일치하는지 확인한다. 변경 전후의 전체 응답이나 비밀번호·OTP·토큰·개인정보 원문을 감사 기록에 복제하지 않는다.
- 짧거나 잘못된 이메일도 포함해 응답·브라우저 캐시·파일·로그·Sentry에 불필요한 원문이 남는지 확인한다. 감사 목적으로 가입 입력을 늘리지 않는다.
- 수집 목적과 처리 항목을 정한 뒤 적용 근거와 시행일을 다시 확인한다. 과거 검토 자료의 기간이나 IP 보관 가정을 일괄 적용하지 않는다. 법적 적용 여부와 보존 기간은 미정이다.

## 별도 운영 조건 · 구 인증 자료

[전환 계획 §4.2 원문](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P12-PLAN.md#L117-L138)은 **복구 훈련·보관 기간·파기 승인이 끝난 뒤에만** 구 인증 자료와 키를 정리하도록 한다. 격리 DB의 합성 계정 검증으로 운영 복구 훈련을 대신할 수 없다. 이는 구 인증 전환의 안전 조건이며 새 감사 기록의 보존 기간과는 별개다.

실제 판단은 [운영자 인증 안내](../../guide/CONSOLE-AUTH.md)와 [OCI 전환·복귀 절차](../../../ops/oci/README.md#924-console-인증-전환과-전용-키)를 따른다. [초대 실수신 #498](https://github.com/goldmayo/oioi-bwg/issues/498)과 [전환 수용 #502](https://github.com/goldmayo/oioi-bwg/issues/502)은 각 이슈에서 확인한다.
