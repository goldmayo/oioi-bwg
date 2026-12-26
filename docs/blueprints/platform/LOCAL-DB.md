# 로컬 PostgreSQL 연결 설정 통합안 (ENV-2)

**미구현·보류.** Web·Console을 실행하고 마이그레이션·통합 검사·덤프 복원을 할 때 같은 로컬 DB를 선택하면서도, 앱이 관리용 인증 정보를 읽지 못하도록 하는 제안이다. 지금 실행할 때는 [로컬 개발 안내](../../guide/LOCAL-DEVELOPMENT.md)를 따른다.

## 남아 있는 문제

[DB 도구의 입력 검사](../../../scripts/local-database-environment.ts)는 환경변수와 선택한 파일의 충돌, 허용하지 않은 프로토콜·호스트, 쿼리와 프래그먼트를 거절한다. 그러나 [개발용 Compose](../../../compose.dev.yml), [Console 시작 스크립트](../../../scripts/dev-console-local.mts), [통합 검사](../../../scripts/run-postgres-integration-tests.ts)는 여전히 일부 연결값을 각자 정한다. 한 곳의 설정만 바꾸면 실행 대상이 달라질 수 있다.

## 재개 시 검토할 선택

- **기존 입력 유지** — 현재 실행 경로를 유지하면 기존 볼륨과 개인 설정을 이관할 필요가 없다. 다만 각 도구에서 같은 연결값을 따로 관리해야 한다.
- **프로젝트 밖에서 연결 요소를 한 번만 관리** — 원안은 로컬 전용 파일을 프로젝트 밖에 두고 저장소에는 값 없는 예제만 남긴다. 실행 목적별로 필요한 URL을 조립한다. 호스트와 Compose 내부에서 서로 다른 호스트명을 쓰고 특수문자를 올바르게 인코딩한다. 앱에는 앱용 URL만 전달하고 관리자·마이그레이션용 입력은 해당 도구에서만 읽는다.
- **시작 경로** — 통합안을 채택하면 설정 검사 → PostgreSQL 준비 확인 → 필요한 마이그레이션 → 앱 실행 순서를 맞춘다. 직접 실행과 [덤프 복원](../../../scripts/restore-local-dump.sh)의 입력도 명시한다. 셸·앱 파일·Compose 보간과 컨테이너 주입이 충돌하면 값은 숨기고 변수명만 알려 중단한다.

## 채택 전에 확인할 것

1. 기존 개인 파일·DB 볼륨·역할·MFA 정보를 유지하고 호스트의 두 앱과 Compose의 Web이 같은 로컬 DB를 조회하는지 확인한다. 초기화 설정 변경으로 기존 역할의 비밀번호까지 바뀐다고 가정하지 않는다. 자동 재설정·볼륨 삭제와 역할 권한 변경은 이 안에서 제외한다.
2. 잘못된 포트·DB명과 비로컬 URL을 거절하고 특수문자·중복 입력을 시험한다. 호스트명 검사만으로 터널 연결까지 판별할 수는 없다. CI는 개인 파일 없이 격리 DB를 만들고 검사 뒤 정리할 수 있어야 한다.
3. 프로젝트 전체를 연결한 앱 컨테이너에서도 관리용 파일이 보이지 않는지 직접 확인한다. 원안의 디렉터리·파일 권한은 각각 `0700`·`0600`이다. 빌드 제외 설정과 실행 중 마운트를 구별하고 성공·실패 출력, 생성 파일, Git 변경분에 비밀 값이 없는지 확인한다.

[원안의 입력 경계](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/ENVIRONMENT-CONFIGURATION-PLAN.md#L63-L94)와 [ENV-2 검증 조건](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/ENVIRONMENT-CONFIGURATION-PLAN.md#L147-L164)을 보존했다. ENV-1·3의 후속 결과는 [플랫폼 이력](../../archive/PLATFORM.md)에 있다. 채택 시 개발환경 담당자가 [실행 환경 계약](../../architecture/11-content-i18n-assets-runtime-architecture.md)과 개발 안내에 확정한 방식만 반영한다.
