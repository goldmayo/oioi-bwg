# 두 앱의 실행 환경과 빌드 검증 이력

공개 Web과 Console이 각각 빌드되고 함께 배포되기까지의 기록이다. 새 환경을 구성할 때는 [로컬 개발 안내](../guide/LOCAL-DEVELOPMENT.md)와 [실행 환경 계약](../architecture/11-content-i18n-assets-runtime-architecture.md)을 따른다.

## M8에서 계획한 작업은 어디까지 진행됐나

[배포 계획 §12](../architecture/12-deployment-migration-runbook.md)의 M8에는 독립된 최종 결과 문서가 없다. 환경 검증·자산 경로·저장소 전환·기존 인프라 정리·독립 실행을 각각 대조했다. **P06에서 두 앱의 운영 전환을 마쳤다. M8 전체를 별도로 승인한 근거는 확인하지 못했다.**

| 범위 | 확인한 결과와 한계 |
| --- | --- |
| 환경 입력 | ENV-1에서 앱별 예제와 필수값 검사를 정리했고 ENV-3의 운영 입력은 P06에서 검증했다. Web·Console 개인 설정은 앱마다 `.env.local` 하나로 정리했다. [로컬 DB 입력 통합안](../blueprints/platform/LOCAL-DB.md)은 별도 보류다. |
| 저장소와 접근 권한 | [#37](https://github.com/goldmayo/oioi-bwg/pull/37)에서 Supabase 인증을 제거하고 저장소 경계를 분리했다. [#38](https://github.com/goldmayo/oioi-bwg/pull/38)에서 관리자 이미지 업로드를 R2로 옮겼고 [#61](https://github.com/goldmayo/oioi-bwg/pull/61)에서 앨범 업로드 권한을 보강했다. [당시 업로드·삭제 시험](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/M5-R2-ADMIN-IMAGE-UPLOAD-RESULT.md#L28-L38)은 스테이징에 한정된다. |
| 운영 자산 | [P06-F의 실물 확인](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-F1-RESULT.md#L209-L218)에서 운영자가 로그인과 업로드에 성공했고 신규 WebP의 공개 응답을 확인했다. 앨범에서 참조하는 파일이라 삭제를 중단했다. 이 결과로 이후 홈 캐러셀의 업로드·공개 수용까지 판정할 수 없다. |
| 실행 환경과 종료 경로 | [두 앱의 standalone 진입점](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-F1-RESULT.md#L110-L114) 확인 뒤 [#246](https://github.com/goldmayo/oioi-bwg/pull/246)으로 운영에 반영했다. [#247](https://github.com/goldmayo/oioi-bwg/pull/247)은 후속 기록이다. [종료 당시](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-F1-RESULT.md#L219-L239) 옛 Web Worker 두 개와 스테이징·미리보기 진입점은 정리했고 R2, 독립 알림 릴레이와 기존 연결 자원 일부는 남겼다. |

## 앱과 모노레포의 변경 경계

- **설정 정상화** — 2026-10-23에 원래 38개 항목의 구현·보존·제외를 판정하고 추가 8개 중 7개를 처리했다. UI-03은 당시 보류했다. 환경 파일 회수 중 첫 커밋의 훅이 실행되지 않았고 사후 커밋 형식 검사도 실패했다. 이후 소스 검사 통과와 구분한다.
- **화면 오류 복구** — Next.js와 Query의 재시도를 연결하고 Web 앨범 대화상자가 서버 렌더링에서 누락되는 문제를 보완했다. FWA-01~03은 구현과 검증까지 진행했다. FWA-04는 [관측 정책 공통화 설계](../blueprints/platform/OBSERVABILITY.md)까지 진행했다.
- **실행 책임** — 앱별 설정·검사와 Docker 빌드 입력을 분리하고 공통 도구의 의존성을 실제 소비처로 옮겼다. 처음에는 설치량 변화가 작고 앱별 캐시 저장량이 늘었다. [#242](https://github.com/goldmayo/oioi-bwg/pull/242)에서 루트 의존성을 정리하고 [#243](https://github.com/goldmayo/oioi-bwg/pull/243)에서 앱별 태그를 유지한 채 같은 내용의 캐시를 한 번만 저장했다.

## CI에서 측정한 효과

2026-10-10 측정에서는 첫 캐시 내보내기로 전체 검사 시간이 294초에서 513초로 늘어 이 방식을 기각했다. 전송 방식을 바꾼 뒤 첫 실행은 342초, 재사용 시 202초였다. 10월 21일에는 재사용하지 않던 빌드 캐시를 제거하고 재실행과 통합 브랜치의 공유 캐시 생성을 확인했다.

10월 25일 #243에서 같은 입력의 저장량을 비교해 약 13.1% 절감을 확인했다. 전체 CI 시간이나 비용의 절감률로 환산할 수 없다. 이후 검증 범위와 재사용 조건은 [Testing §17](../architecture/10-testing-architecture.md), 실제 배포·복구 판정은 [운영 이력](OPERATIONS.md)에서 확인한다.

[단계별 판정으로 돌아가기](README.md)

<details>
<summary>통합 전 근거 15건과 당시 판정</summary>

- [CI/LATENCY-AUDIT-2026-10-21](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/ci-build-optimization/LATENCY-AUDIT-2026-10-21.md#L345) · 빌드 재실행의 캐시 복원과 병합 후 공유 캐시 생성을 실측했다. 일부 검사만 다시 실행한 사실을 기록했다.
- [CI/RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/ci-build-optimization/RESULT.md#L40) · 첫 캐시 내보내기의 지연으로 해당 안을 기각했다. 이후 캐시 없는 실행과 재사용 실행 시간을 비교했다.
- [ENVIRONMENT-CONFIGURATION-EVIDENCE](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/ENVIRONMENT-CONFIGURATION-EVIDENCE.md#L147) · 과거 명령 실행과 코드 입력을 대조했지만 새 Console 권한과 컨테이너 메타데이터 차단까지 입증하지 않았다.
- [ENVIRONMENT-CONFIGURATION-RECOVERY-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/ENVIRONMENT-CONFIGURATION-RECOVERY-RESULT.md#L68) · 미커밋 환경 설정을 회수했다. 첫 커밋에서 훅이 실행되지 않았고 사후 커밋 형식 검사도 실패했다.
- [ENVIRONMENT-VARIABLE-INVENTORY](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/ENVIRONMENT-VARIABLE-INVENTORY.md#L15) · 추적 파일 982개에서 환경변수 사용처를 대조했다. 개인 파일과 실제 운영 설정은 조회하지 않았다.
- [ENVIRONMENT-VARIABLE-OPERATIONS-INVENTORY](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/ENVIRONMENT-VARIABLE-OPERATIONS-INVENTORY.md#L13) · 같은 기준 커밋에서 앱 외부의 CI·호스트·테스트 입력과 일시적으로 생성되는 변수를 구분했다.
- [FRAMEWORK-IMPROVEMENT-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/FRAMEWORK-IMPROVEMENT-RESULT.md#L84) · 앨범 오버레이의 서버 렌더링 누락을 보완했다. A·B는 구현했고 C는 관측 정책 공통화 설계까지만 마쳤다.
- [FRAMEWORK-STRUCTURE-AUDIT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/FRAMEWORK-STRUCTURE-AUDIT.md#L152) · 오류 복구와 앨범 오버레이를 조사하고 재현 설정 오류를 제품 결함에서 제외했다. Console Proxy 유지를 검토했다.
- [LOCAL-ENV-FILE-CONVENTION-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/LOCAL-ENV-FILE-CONVENTION-RESULT.md#L58) · [#222](https://github.com/goldmayo/oioi-bwg/pull/222) 이후 환경 파일을 하나로 모으고 실행 모드별 로드 순서와 테스트에서의 개인 파일 제외를 검증했다.
- [MONOREPO-AUDIT-BUILDKIT-CACHE-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/MONOREPO-AUDIT-BUILDKIT-CACHE-RESULT.md#L73) · 동일 참조 기준 저장량 약 13.1% 절감과 서로 다른 CI 실행의 크기 차이를 구분했다. CI에서 실제 내보내기를 검증했다.
- [MONOREPO-AUDIT-ROOT-DEPENDENCIES-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/MONOREPO-AUDIT-ROOT-DEPENDENCIES-RESULT.md#L55) · 이름 없는 테스트 프로젝트 선택에 실패해 전체 설정으로 재실행했다. [#242](https://github.com/goldmayo/oioi-bwg/pull/242)의 필수 검사에 통과했다.
- [MONOREPO-BEFORE-AFTER](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/MONOREPO-BEFORE-AFTER.md#L28) · 정상화 전후와 [#242](https://github.com/goldmayo/oioi-bwg/pull/242)·[#243](https://github.com/goldmayo/oioi-bwg/pull/243) 통합 후 커밋을 구분해 의존성·검사·캐시 변화와 남은 한계를 비교했다.
- [MONOREPO-BOUNDARIES-AND-EXECUTION-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/MONOREPO-BOUNDARIES-AND-EXECUTION-RESULT.md#L353) · 저장소 도구와 앱별 빌드 경계를 검증했다. 설치량 감소가 작았고 앱별 캐시 보관량은 늘었다.
- [MONOREPO-CONFIGURATION-RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/MONOREPO-CONFIGURATION-RESULT.md#L14) · 원래 38개 항목의 구현·보존·제외 판단과 추가 정상화 7개를 마쳤다. UI-03과 실제 배포는 제외했다.
- [ROOT-FILE-INVENTORY](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/ROOT-FILE-INVENTORY.md#L92) · 최초 루트 파일별 사용처 조사와 승인 후 설정·운영 자산·앱 이미지 경로 변경을 함께 기록했다.

</details>
