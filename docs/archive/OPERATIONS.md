# OCI 배포·복구와 오류 관측 이력

M9의 초기 계획과 후속 운영 기록을 대조했다. 배포를 실행할 때는 [배포 런북 §21](../architecture/12-deployment-migration-runbook.md#21-cicd)과 [OCI 운영 안내](../../ops/oci/README.md)를 따른다. 과거 문서의 브랜치 이름과 병합 방식은 당시 이력이다.

## M9에서 무엇을 배포했고 무엇이 바뀌었나

**저장소 구현과 CI 검증 뒤 실제 배포·복구까지 진행했다.** 초기 계획의 OCI DevOps 방식은 중단됐다. 후속 실증으로도 [초기 완료 조건 전체](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/M9-CICD-OCI-OPERATIONS-PLAN.md#L1766-L1814)를 확인할 수는 없다.

| 시점 | 확인한 변경과 결과 |
| --- | --- |
| 2026-09-11 | [#73](https://github.com/goldmayo/oioi-bwg/pull/73)에서 OCI 기반을 통합했다. 첫 인프라 적용은 명령 인수 치환 설정과 레지스트리 불변 옵션 오류로 일부 생성 뒤 실패했다. [#75](https://github.com/goldmayo/oioi-bwg/pull/75)에서 호환성을 보정하고 이미 생성한 자원을 같은 상태에서 대조하도록 했다. 수정 병합만으로 전체 재적용 성공을 판정하지 않는다. |
| 09-16 | Managed Shell 보완 뒤 [#82](https://github.com/goldmayo/oioi-bwg/pull/82)에서 GitHub Actions가 기존 VM의 Run Command를 직접 호출하도록 전환했다. [#83](https://github.com/goldmayo/oioi-bwg/pull/83)과 [#85](https://github.com/goldmayo/oioi-bwg/pull/85)에서 실행 권한과 결과 조회를 보강했다. |
| 10-06 | [#107](https://github.com/goldmayo/oioi-bwg/pull/107)에서 통합과 배포 후보 검증을 분리했다. 병합 후 실행의 PR 연결 목록이 비어 후보 조회가 막히자 산출물의 PR·소스·트리·실행·이미지 식별자를 대조하도록 보완했다. |
| 10-18 | [첫 공동 배포 #158](https://github.com/goldmayo/oioi-bwg/pull/158)의 첫 시도는 의도적으로 실패시켜 기존 Web을 복구했고 재시도에서 두 앱을 정상 배포했다. [#159](https://github.com/goldmayo/oioi-bwg/pull/159)에서는 두 앱을 교체한 뒤 Console 점검을 실패시켜 두 앱을 직전 버전으로 함께 복구했다. [종료 코드 20](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-B2-3-RESULT.md#L417-L425)은 후보 실패와 복구 성공이다. 실패한 후보에는 성공 기록이 없다. |
| 10-25 이후 | [P06 종료 기록](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-RESULT.md#L17-L41)에서 운영 이미지 두 개와 실제 배포 기록을 대조했다. 11월 4일부터 일반 기능은 squash, 배포는 이력을 보존하는 merge commit을 사용한다. 12월 [#517](https://github.com/goldmayo/oioi-bwg/pull/517)도 검증한 이미지와 실제 배포 digest가 각각 일치했고 공개 Web과 로그인 진입점을 확인했다. |

## 복구와 인증의 검증 범위

- **앱과 데이터** — 두 앱의 복구와 호스트 재시작 후 컨테이너의 메타데이터 접근 차단 유지까지 확인했다. DB 복원은 별도 검증이다. [#460](https://github.com/goldmayo/oioi-bwg/pull/460)에서 캐러셀 변경 전 보호 백업을 임시 DB에 복원해 이력과 변경 SQL을 대조했다. 정기 백업 전체의 복원 훈련과 기존 백업 자원의 인프라 코드 편입 여부는 이 사례로 판단할 수 없다.
- **관리자 접근** — [#510](https://github.com/goldmayo/oioi-bwg/pull/510)에서 Better Auth 로그인·MFA와 외부 HTTPS 재개를 확인했다. 실제 초대 수신은 [#498](https://github.com/goldmayo/oioi-bwg/issues/498), 첫 위임 관리자에 대한 허용·거절과 회수는 [#502](https://github.com/goldmayo/oioi-bwg/issues/502)의 확인 범위다. 비로그인 요청 거절을 위임 권한 검증으로 세지 않는다.
- **남은 운영 근거** — 게시 권한 최소화와 DB 역할 보강은 [P06 종료 당시](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-RESULT.md#L55-L60) 보류했다. 재부팅 직후 유휴 측정으로 장기 부하·동시 쓰기 수용량을 정할 수 없다.

## 오류가 어디까지 전달됐나

- **수집과 분류** — 브라우저 초기화를 보완하고 [#96](https://github.com/goldmayo/oioi-bwg/pull/96)에서 원래 오류 위치와 서버 분류를 보존했다. [#99](https://github.com/goldmayo/oioi-bwg/pull/99)에서 로그와 오류 전송 책임을 분리했다. [#478](https://github.com/goldmayo/oioi-bwg/pull/478)의 Console 민감 필드 제거 검증은 OCI의 실제 수신 확인까지 포함하지 않았다.
- **소스맵** — 업로드가 성공했어도 대상 프로젝트가 달라 원본 연결을 입증하지 못했다. 설정 보정 뒤 [#103](https://github.com/goldmayo/oioi-bwg/pull/103)으로 임시 검증 화면을 추가했다. [#104](https://github.com/goldmayo/oioi-bwg/pull/104)에서 당시 스테이징 브라우저 이벤트의 릴리스 일치, 원본 TSX 위치 복원과 알림 수신을 확인하고 화면을 제거했다.
- **외부 수신** — [10월 22일 릴레이 검증](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/SENTRY-SLACK-RELAY-RESULT.md#L261-L307)에서 합성 이벤트 한 건이 Slack에 도착했다. 이후 운영 Web·Console의 각 이미지별 원본 복원, 운영 알림 규칙 전체와 인프라 경보 전달은 따로 대조해야 한다.
- **OCI 로그** — [#100](https://github.com/goldmayo/oioi-bwg/pull/100)에서 컨테이너 기록과 수집기의 파일 읽기를 확인했지만 원격 검색 결과는 없었다. [#102](https://github.com/goldmayo/oioi-bwg/pull/102)에서 설정 적용 오류를 보완했다. 해당 변경만으로 검색 성공을 판정하지 않는다.

[단계별 판정으로 돌아가기](README.md)

<details>
<summary>통합 전 근거 11건과 당시 판정</summary>

- [M9-CICD-OCI-OPERATIONS-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M9-CICD-OCI-OPERATIONS-RESULT.md#L24) · 저장소 구현과 로컬·CI 검증을 끝냈으나 당시 실제 배포·복귀·알림·복원 증거까지 모두 확보하지 못했다.
- [M9-ZERO-EXTRA-COST-CD](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M9-ZERO-EXTRA-COST-CD.md#L12) · 직접 배포 경로를 택한 배경과 옛 브랜치의 승격 PR 스쿼시 병합 및 최초 활성화 절차가 함께 있다.
- [M9-CICD-OCI-OPERATIONS-PLAN](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/M9-CICD-OCI-OPERATIONS-PLAN.md#L1766) · §44는 운영 복구·백업까지 요구한다. M9 결과는 당시 저장소 검증과 운영 증거 대기를 나눈다.
- [MIGRATION-PROMOTION-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/MIGRATION-PROMOTION-RESULT.md#L68) · 병합 후 실행의 PR 연결 목록이 비어 정상 후보를 놓치는 사례를 확인하고 산출물 대조 회귀를 추가했다.
- [OBSERVABILITY-AUDIT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/OBSERVABILITY-AUDIT.md#L16) · 고정 소스의 브라우저 초기화 누락과 서버 오류 위치 손실 관찰에 §4~6의 미승인 개선안이 함께 있다.
- [OBSERVABILITY-CLIENT-SENTRY-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/OBSERVABILITY-CLIENT-SENTRY-RESULT.md#L14) · 브라우저 오류 수집 초기화와 민감정보 처리를 시험했다. 당시 세 환경 구분은 이후 두 환경 정책으로 대체됐다.
- [OBSERVABILITY-ERROR-TRACKING-PLAN](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/OBSERVABILITY-ERROR-TRACKING-PLAN.md#L27) · 초기 오류 추적 계획과 알림·소스맵 보완안을 함께 담았다. 운영 수용 전체를 입증하는 최종 근거는 미확인이다.
- [OBSERVABILITY-ERROR-TRACKING-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/OBSERVABILITY-ERROR-TRACKING-RESULT.md#L430) · 코드·로컬 검증 1~6과 합성 이벤트 알림 수신을 확인했다. 7번 앱별 운영 수용 전체는 완료하지 않았다.
- [OBSERVABILITY-LOGGING-ERROR-TRACKING-SEPARATION-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/OBSERVABILITY-LOGGING-ERROR-TRACKING-SEPARATION-RESULT.md#L144) · 로그와 오류 전송 경로를 분리하고 한 조정 함수에서만 함께 호출하도록 검증했다. CLI는 변경하지 않았다.
- [OBSERVABILITY-SERVER-ERROR-DIAGNOSTICS-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/OBSERVABILITY-SERVER-ERROR-DIAGNOSTICS-RESULT.md#L118) · 서버 오류 위치와 업로드 오류 분류를 보완했다. [#96](https://github.com/goldmayo/oioi-bwg/pull/96) 배포 후 실제 오류의 원본 프레임·분류 동시 표시는 미확인이다.
- [SENTRY-SLACK-RELAY-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/SENTRY-SLACK-RELAY-RESULT.md#L22) · 알림 형식 변경과 실제 수신 기록, 소스 경로 이관, 태그 감사를 구분했다. 앱별 소스맵 복원은 별도다.

</details>
