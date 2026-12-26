# M7 데이터 계층 기반 검증

**2026-09-07 02:27 KST에 통과했다.** 검증 대상은 [당시 통합 커밋](https://github.com/goldmayo/oioi-bwg/commit/c0f7754956a4b10a0be35c756baa4e0f140e2741)과 아래 아홉 건이다. 각 원장의 최종 상태는 모두 `CLOSED`다. [당시 배포 런북 §11](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/oioi-bwg-architecture-clean-v1/12-deployment-migration-runbook.md#11-phase-m7--state--error--test)은 폼·URL 상태·오류 처리·관측·브라우저 시험까지 포괄한다. 이번 판정은 그중 데이터 정합성과 보안, 실제 DB 회귀 검증에 한정된다.

개별 원장은 당시 파일명과 인용 경로를 그대로 보존한다. 현재 검토할 때는 아래 표의 원장을 사용한다. 당시 로컬 전용 증거가 없으면 재검증으로 대체했다고 기록하지 않는다.

## 분석

2026-09-05 [분석 기준](https://github.com/goldmayo/oioi-bwg/commit/e5f908b762c5b8b1e6fe22f09cb367989b1b89ee)의 소스·마이그레이션·패키지 명세는 [#51 병합본](https://github.com/goldmayo/oioi-bwg/commit/e31f7295d3d9575e37a954986b89a701fd39547d)과 같았다. [#52](https://github.com/goldmayo/oioi-bwg/pull/52) 당시 Docker를 사용할 수 없어 코드와 SQL을 대조했다. 아래 표에서 원인은 이때의 관찰이고, 판정은 수정 후의 검증 결과다. 각 번호는 승인된 계획·구현·검증·재검토를 보존한 개별 원장으로 연결된다.

| 원장 | 당시 문제와 검토 대상 | 수정 후 확인한 결과 |
| --- | --- | --- |
| [DATA-001](DATA-001.md) | 가입 인증을 소비할 때 검증 시각이 남아 상태 제약을 위반했다. | 소비와 시각 변경을 한 번에 처리했다. 재사용은 거절됐고 닉네임·이메일 충돌 시 검증 상태와 계정 생성이 함께 롤백됐다. |
| [DATA-002](DATA-002.md) | 앨범 이미지 저장 전에 서비스 권한 검사가 없었다. | 비로그인·일반 사용자·검토자는 저장소 호출이 없었다. 관리자는 형식·크기 검사를 거쳤다. 실제 R2 쓰기는 제외했다. |
| [DATA-003](DATA-003.md) | Drizzle이 감싼 오류의 바깥 메시지에서만 제약명을 찾아 중복을 놓쳤다. | 알려진 고유 제약 위반은 409, 격리 DB에만 추가한 미등록 제약은 내부 정보 없는 500으로 처리했다. |
| [DATA-004](DATA-004.md) | DB 오류의 쿼리와 인자가 로그·오류 수집기로 전달될 수 있었다. | 실제 DB 오류와 모의 표식으로 민감값 제거를 확인했다. 안전한 발생 위치와 한 줄 JSON은 유지했다. |
| [DATA-005](DATA-005.md) | 곡 주소의 고유성·변경 허용 범위가 미결이었다. | 승인된 정책에 따라 빈 값은 여러 건, 지정한 값은 전체에서 하나만 허용했다. 최초 지정 경쟁, 지정 후 변경 거절, 곡과 앨범 공개 조건을 검증했다. |
| [DATA-006](DATA-006.md) | 가사 저장과 앨범 변경 뒤 관련 목록이 최신 상태를 반영하지 못했다. | 가사 저장은 곡 목록만, 앨범 이름 변경·삭제는 앨범과 곡 목록을 갱신했다. 실패 시 불필요한 갱신을 막고 편집 중인 입력을 보존했다. |
| [DATA-007](DATA-007.md) | 관리자 목록이 배열 형태로 전달돼 명시적 목록 계약과 달랐다. | 앨범·곡의 서비스, HTTP, 브라우저 파서와 초기·재조회 캐시가 `{ items, nextCursor: null }`로 일치했다. 서버 페이지 분할은 도입하지 않았다. |
| [DATA-008](DATA-008.md) | 모의 시험만으로 실제 DB 제약과 롤백을 검증하기 어려웠고 개인 환경의 시험은 CI에서 재현할 수 없었다. | 격리 DB 생성부터 마이그레이션·시험·정리까지 저장소에 포함하고 CI에서 아홉 건을 통과했다. |
| [DATA-009](DATA-009.md) | 첫 인증번호 요청이 동시에 오면 잠글 이전 행이 없어 둘 다 재발급 제한을 통과할 수 있었다. | 같은 이메일의 요청을 조회 전에 직렬화했다. 최초·재발급 경쟁마다 발송 한 건, 실패 시 발송 없음과 횟수·잠금 복구를 확인했다. |

### 설계 가이드와 구현의 차이

당시 가이드의 Next 데이터 캐시 예시는 채택하지 않았다. 공개 화면은 서버에서 서비스로 읽고, 브라우저에서 계속 소비하는 목록만 같은 쿼리 키로 초기 데이터와 재조회를 연결했다. 키는 각 도메인 API가 관리했다. 폼의 입력 오류는 해당 필드에서, 나머지 변경 실패는 공통 처리기에서 안내해 중복 표시를 피했다. 현재 규칙은 [렌더링·쿼리·캐시](../../architecture/07-rendering-query-cache-architecture.md)와 [오류 처리·관측](../../architecture/09-error-ux-observability.md)을 따른다.

## 검증 순서

기록 시각은 모두 2026년 한국 시간이다. 원문에 최신 결과가 먼저 나오는 P0 검사와 이후 아홉 건의 최종 검증을 구분한다.

| 시각 | 대상과 판정 | 근거 |
| --- | --- | --- |
| 9월 6일 05:56 | P0 최초 검사 실패 · `050b4159` | DATA-003은 재검토 전, DATA-004는 재작업 상태였다. 민감값은 제거했지만 안전한 스택 위치까지 지웠고 로그가 한 줄 JSON 문자열로 출력되지 않았다. |
| 9월 6일 06:43 | P0 재검사 실패 · `939aee85` | DATA-003은 종료됐다. DATA-004가 열려 있어 선행 조건에서 멈췄다. 이 회차에는 통합 시험과 DB 검사를 실행하지 않았다. |
| 9월 6일 14:28 | [P0 재검사 통과](https://github.com/goldmayo/oioi-bwg/pull/65) · `c371ce9a` | [#63](https://github.com/goldmayo/oioi-bwg/pull/63) 보완 후 DATA-001·002·003·004·009 다섯 건을 확인했다. 임시 DB 네 개에서 12건, 관련 회귀 53건, 전체 단위 154건을 통과했다. |
| 9월 7일 01:25 | [최초 최종 검증 실패](https://github.com/goldmayo/oioi-bwg/blob/49f33c403c894c1562de1453cdabd0472933df3b/docs/migration/m7-foundation-fixes/M7-FINAL-VERIFICATION.md) · `2e20edc1` | [#69](https://github.com/goldmayo/oioi-bwg/pull/69) 기준으로 개인 환경의 DB 시험 23건은 성공했다. 새 체크아웃이나 CI에서 이를 반복할 수 없어 DATA-008이 남았다. |
| 9월 7일 02:27 | [최종 검증 통과](https://github.com/goldmayo/oioi-bwg/blob/8625ef6400e57a222c9fcf3c6fb04583e6568aa7/docs/migration/m7-foundation-fixes/M7-FINAL-VERIFICATION.md) · `c0f77549` | [#70](https://github.com/goldmayo/oioi-bwg/pull/70)에서 저장소와 CI에 PostgreSQL 회귀 검사를 추가했다. [#71](https://github.com/goldmayo/oioi-bwg/pull/71)에서 아홉 건의 종료와 재검증을 기록했다. |

9월 9일에 병합된 #69의 제목에는 최초 실패가 남아 있다. 병합 커밋 `12526a8a`은 #71의 통과 보고서를 바꾸지 않았다. [#257 정정](https://github.com/goldmayo/oioi-bwg/pull/257)은 보고서 작성 시각과 병합 순서를 대조한 결과다.

## 최종 검증 범위와 한계

- **PostgreSQL 17.11** · 빈 DB에 마이그레이션 0000~0004를 적용했다. 저장소에 포함한 아홉 건은 [CI 실행](https://github.com/goldmayo/oioi-bwg/actions/runs/34048259905)에서도 통과했다. 보조 시험 19건을 더해 여섯 DB에서 총 28건을 실행했다. 보조 시험은 상시 CI 범위에서 제외한다. 종료 후 임시 DB와 연결·잠금이 남지 않았다.
- **저장소 검사** · 단위 시험 182건과 구조 검사 일곱 건, 타입·린트·FSD·포맷·로컬 빌드·공백 검사가 통과했다. 브라우저 종단 시험, 커버리지 재설계, 외부 부하 시험과 운영 배포는 수행하지 않았다.
- **기존 환경** · 로컬 앱 DB는 읽기만 했다. 이력 두 건과 저장소 이력 다섯 건의 차이, 출처 미상의 프로필 열, 곡 주소 제약 부재를 관찰했다. 당시 중복은 없었다. 운영 DB 상태·잠금 여건·실제 저장소 권한, Sentry 수집 이후 처리와 외부 비공개 API 사용처는 확인하지 않았다.
- **후속 범위** · 삭제한 곡 주소 재사용, 업로드 파일 내용 검사와 고아 파일 정리, 신규 응원법 도메인은 별도 판단으로 남겼다. 가입과 기존 역할에 관한 검증은 [당시 M5 구조](../FOUNDATIONS.md)에 한정된다.

[단계별 판정으로 돌아가기](../README.md)

<details>
<summary>통합 전 근거 4건과 당시 판정</summary>

- [M7-FINAL-VERIFICATION](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/m7-foundation-fixes/M7-FINAL-VERIFICATION.md#L337) · 등록된 9건이 모두 종료됐고 당시 통합 기준에서 실제 DB 검사와 저장소 검증이 통과했다.
- [P0-FOUNDATION-CHECKPOINT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/m7-foundation-fixes/P0-FOUNDATION-CHECKPOINT.md#L7) · 앞부분의 최종 재검증은 통과했다. 말미의 실패는 같은 날 이른 시각 DATA-004 재작업 전 기록이다.
- [M7-DATA-LAYER-ANALYSIS](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M7-DATA-LAYER-ANALYSIS.md#L337) · 코드 수정 전 분석에서 DB 연결 환경 문제로 실측을 생략했고 당시 발견 사항의 완료 판정도 유보했다.
- [M7-DATA-LAYER-GUIDE-COMPARISON](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M7-DATA-LAYER-GUIDE-COMPARISON.md#L130) · 당시 구현 대조와 쿼리 키 소유권 정정, 전역 변경 오류 처리의 설계·적용 근거가 한 문서에 있다.

</details>
