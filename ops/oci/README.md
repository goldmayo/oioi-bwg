# M9 OCI host operations

이 디렉터리는 기존 Ubuntu Compute에 설치하는 host asset과 direct Run Command CD 경계를 관리한다.
최초 bootstrap과 긴급 복구는 operator SSH가 가능하지만 정상 release 경로는 SSH를 사용하지 않는다.

```text
feature/* 또는 epic/* → PR → main (verify, 배포 없음)
main → Promotion PR → production
  → main source/tree 검증 근거 재사용 → ARM64 candidate publish → 동일 digest pull/container smoke → 검증 artifact
Promotion merge commit
  → source SHA/tree·merged tree·성공한 run/artifact 대조
  → 새 build/publish 없이 검증한 동일 digest 선택
  → OCI Run Command API → Oracle Cloud Agent / ocarun
  → deploy-release.sh <Web digest> <Console digest> <base64url candidate> → health/readiness/smoke → rollback 또는 release 상태 갱신
```

OCI DevOps Managed Build, Managed Shell, Events, Functions는 active CD 경로에 두지 않는다. 배포 때마다 별도
Container Instance나 build runtime을 만들지 않고 기존 Compute와 GitHub-hosted runner만 사용한다.

## 1. Install and configure

현재 source Compose는 `ops/oci/compose.yml`, 초기 공개/secret 예제는
`ops/oci/env/runtime-{public,secrets}.env.example`이다. installer는 이를 기존 호스트의
`/srv/oioibawige/compose.oci-development.yml`과 `/etc/oioibawige/runtime-{public,secrets}.env`로
설치한다. legacy release.env 예제는 `ops/oci/env/legacy/release.env.example`에 보존한다.
경로 이관 근거는 [루트 배치 결과](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/ROOT-FILE-INVENTORY.md)를 따른다.
아래 §9의 고정 commit·archive 명령은 당시 증거이며 현재 checkout의 source 경로와 구분한다.

설치 전 root 실행 경로의 전체 상위 경로를 확인한다. installer는 runtime·scripts·deploy·config와
각 ancestor가 root 소유·group/other 쓰기 금지인 일반 디렉터리인지 **첫 mkdir/lock 전에** 검사한다.
기존 설치 대상과 lock의 symlink/hardlink·비보호 파일도 거절한다. preflight도 같은 디렉터리 조건을
Docker/OCI 호출 전에 확인하며 필요한 경로가 없으면 실패한다.

```bash
sudo namei -l /srv/oioibawige/scripts/deploy-release.sh
sudo stat -c '%U:%G %a %n' /srv/oioibawige /srv/oioibawige/scripts /srv/oioibawige/deploy /etc/oioibawige
```

B0 기록의 사용자 소유 경로가 남아 있으면 설치를 중단한다. 운영자는 실행 중인 작업·보호 파일·기존
backup과 경로의 용도를 검토한 후 필요한 디렉터리만 별도 승인으로 보호해야 한다. installer는 기존
비보호 경로를 자동 chown/chmod하지 않으며 recursive 소유권 변경·symlink 경유 설치도 하지 않는다.
검토가 끝난 보호 경로에서만 다음 설치를 실행한다.

```bash
sudo ./ops/oci/install-host-assets.sh
sudoedit /etc/oioibawige/deploy.conf
sudoedit /etc/oioibawige/runtime-public.env
sudoedit /etc/oioibawige/runtime-secrets.env
sudo chmod 0600 /etc/oioibawige/{deploy.conf,runtime-public.env,runtime-secrets.env}
```

installer는 기존 protected config를 덮어쓰지 않는다. secret map에는 secret 값이 아니라 Vault secret
OCID만 기록한다. `DB_APP_PASSWORD`는 `oioi_app` credential이어야 하며 admin/migrator credential을 넣지
않는다.

`runtime-public.env`에는 server runtime 값을 기록한다. `NEXT_PUBLIC_*` 값은 GitHub environment에서 image
build input으로 주입되고 client와 server bundle에 포함되므로 host runtime 파일에 중복하지 않는다.

Docker credential은 `docker-credential-ocir` Instance Principal 방식으로 구성한다. static OCIR password나
Docker login token을 host에 저장하지 않는다.

## 2. Ubuntu Run Command gate

Oracle Cloud Agent 1.61.0부터 Ubuntu snap package에 Compute Run Command 지원이 추가됐다. M9는 Ubuntu
24.04에서 snap 기반 Oracle Cloud Agent 1.61.0 이상과 실제 secret-free probe 성공을 둘 다 activation gate로
사용한다.

```bash
sudo /srv/oioibawige/scripts/run-command-probe.sh
sudo /srv/oioibawige/scripts/preflight-host.sh
```

`preflight-host.sh`는 agent service, snap version, Docker/Compose, Instance Principal, protected file ownership,
실제 probe marker를 검사한다. probe가 실패하면 자동 CD를 활성화하지 않는다.

## 3. Release and rollback

GitHub Actions는 Promotion PR의 `candidate-<source SHA>-<run id>-<attempt>` tag로 이미지를 추적한다.
검증한 run artifact의 digest만 Run Command에 전달하며 tag를 다시 resolve하거나 merge 후 재build하지 않는다.
실제 release identity는 tag가 아니라 `<repository>@sha256:<digest>`다.

host의 `deploy-release.sh`는 다음을 수행한다.

```text
lock → Vault fetch → complete env validation → exact digest pull → Compose apply
→ paired health/readiness/smoke → atomic current-pair update
```

후보 실패 시 `current-pair` snapshot의 두 env/config/digest를 복구한다. exit `20`은 candidate failure + rollback success,
exit `21`은 candidate failure + rollback failure다. DB migration/rollback은 이 script가 실행하지 않는다.

Run Command는 `ocarun`으로 실행되며 sudo 권한은 다음 두 명령에만 제한한다.

```text
/srv/oioibawige/scripts/deploy-release.sh *
/srv/oioibawige/scripts/run-command-probe.sh
```

GitHub deployment principal은 Run Command 발행/조회 권한만 가지며 Vault, DB, runtime secret을 읽지 않는다.
실제 Vault read와 OCIR pull은 기존 Compute Instance Principal이 수행한다.

## 4. PostgreSQL role cutover

먼저 local PostgreSQL 17 integration 검증을 통과시킨다. production 실행은 별도 승인된 privileged operation이며
admin URL과 두 password를 shell history에 쓰지 않는다.

```bash
M9_POSTGRES_ADMIN_URL='postgresql://...' \
M9_DB_MIGRATOR_PASSWORD='...' \
M9_DB_APP_PASSWORD='...' \
M9_PRODUCTION_CHANGE_ACK=I_UNDERSTAND_THIS_CHANGES_DATABASE_ROLES \
pnpm db:configure-runtime-roles -- --allow-production
```

완료 후 application Vault secret을 `DB_APP_PASSWORD`의 새 version으로 교체하고 deployment를 별도로 실행한다.
`DATABASE_URL`에는 `oioi_app`만 사용한다.

### Console MFA reset 및 운영 role/status 변경 (P05-B3)

운영 role/status 변경은 `pnpm console:mfa account-access`를 유일한 승인 절차로 사용한다.
Account 변경과 Console version 회수는 하나의 transaction이며 재승격/복귀에도 증가한다.
수동 UPDATE나 회수 후 별도 role/status 변경 절차를 사용하지 않는다. 현재 CLI는 **local Compose 검증 전용**이다.
production host/Vault 실행은 별도 승인과 P06 host guard 검증 전까지 열지 않는다. `ocarun`/HTTP에 권한을 추가하지 않는다.
loopback URL/DB identity 검사는 오접속을 줄이는 guard이며 SSH 포트 포워딩을 통한 production 접근 차단을 보장하지 않는다.
P06에서 local/production credential 분리와 실제 네트워크·호스트 접근 통제를 별도로 검증한다.

승인된 POSIX operator에게만 app credential과 설정 파일 읽기 권한을 준다. OS 계정 공유를 피하고,
`umask 077`로 `.local/console-mfa-operator.json`을 생성하여 operator 소유·0600·단일 일반 파일로 관리한다.
CLI는 UID/소유권/permission을 검사하며 symlink/hardlink, ambient DATABASE_URL/Web dotenv를 허용하지 않는다.
설정은 `{ "scope": "local-compose", "operatorUid": <id -u>, "databaseUrl": "<local app URL>",
"serverStartedAt": "<검증한 DB 시작 epoch>" }`다. 실제 credential을 argv/history/리뷰에 적지 않는다.
대상 URL은 `127.0.0.1:5432/oioibawige`의 `oioi_app`만 허용한다(격리 runner의 test DB/role은 별도 허용).
DB 시작 epoch는 다음 secret-free 조회 결과를 기록한다. 재시작 후에는 대상을 다시 확인하고 설정을 갱신한다.

```bash
docker compose -f compose.dev.yml exec -T postgres psql -U oioibawige -d postgres -Atc 'select extract(epoch from pg_postmaster_start_time())::text'
pnpm console:mfa mfa-reset --config .local/console-mfa-operator.json --account-id 019a0170-0000-7000-8000-000000000001 --expected-version 3 --reason-file .local/operator-reason.txt --apply
pnpm console:mfa account-access --config .local/console-mfa-operator.json --account-id 019a0170-0000-7000-8000-000000000001 --expected-version 4 --expected-role ADMIN --expected-status ACTIVE --role USER --status ACTIVE --reason-file .local/operator-reason.txt --apply
```

사유는 operator 소유·0600의 `.local/operator-reason.txt`에 비어 있지 않은 200자 이하로 작성한다.
argv에는 파일 경로만 전달하여 pnpm의 명령 echo에도 사유 원문이 나오지 않게 한다.
실행 전 접근 통제된 변경 승인 티켓에 사유와 승인자를 보존하고, 실행 후 같은 티켓에 operator UID·UTC 실행 시각·
대상 Account·CLI 결과(전후 role/status/version·성공 여부)를 첨부해 해당 실행과 사유를 연결한다. 실패도 같은 티켓에 기록한다.
`--reason-file` 검사는 입력 확인이며 영속 감사 저장이 아니다. 티켓에 사유/결과를 보존하지 않은 실행은 승인 절차를 충족하지 않는다.
실행 전 대상 id/role/status/version만 조회·검토한다. MFA 행 없음은 `--expected-version none`이며 기대값이 다르면 중단한다.
ACTIVE/SUSPENDED만 변경하며 가입 활성화·탈퇴/복구의 개인정보 정책을 우회하지 않는다.
출력은 대상·전후 role/status/version·성공 여부 또는 고정 실패 코드뿐이다. secret/OTP/비밀번호/사유 원문을 기록하지 않는다.
실패 시 최신 상태를 재조회하며 자동 재시도하지 않는다. SQL 오류·connection URL·stack을 evidence에 남기지 않는다.
reset 순서는 **Console 접근 제한 → CLI reset → 기존 세션 거절 확인 → 제한된 재등록 → 재공개**다.
실제 JWT 거절/QR 전용 secret 취급은 P05-C/D, 공개 HTTPS 운영 smoke는 P06에서 검증한다.
Web 전체 Session 회수와 runtime app role/owner/migrator의 직접 SQL 우회 차단은 이 절차로 완료되지 않는다.

## 5. Filesystem metric and existing backup boundary

`oioi-bwg-alerts` Topic의 Slack subscription은 token이 Terraform state에 들어가지 않도록 Console에서 관리한다.
filesystem metric timer만 명시적으로 활성화한다.

```bash
sudo systemctl enable --now oioi-filesystem-metric.timer
sudo systemctl status oioi-filesystem-metric.timer
```

80% WARNING/90% CRITICAL alarm과 application Docker log rotation을 사용하며 자동 prune은 하지 않는다.
기존 PostgreSQL → OCI Object Storage backup은 repository 밖의 운영 자산이며 이 installer가 덮어쓰지 않는다.

## Evidence checklist

- Resource Manager plan/apply OCID와 reviewed change summary
- Oracle Cloud Agent snap version과 Ubuntu Run Command probe evidence
- OCIR image repository, Git SHA tag, manifest digest
- GitHub Actions deploy run과 Run Command OCID/result
- candidate failure와 rollback recovery evidence
- app role runtime smoke 및 admin credential 부재 확인
- filesystem alarm test와 Slack delivery timestamp
- application test log의 OCI Logging Search 결과

secret value, auth token, API signing private key, webhook URL, full `DATABASE_URL`은 evidence에 기록하지 않는다.

<a name="6-migration-branch-및-github-수동-설정"></a>

## 6. main/production 및 GitHub 설정

2026-11-04부터 활성 브랜치는 main/production이다. 이전 migration_main/migration_develop의
실제 관측·배포 기록은 원래 이름으로 보존하며 읽기 검증에서 호환한다. 기존 레거시 브랜치와 혼동하지 않는다.

정책 SSOT는 [active 배포 runbook §21](../../docs/architecture/12-deployment-migration-runbook.md#21-cicd)이다.
일반 작업은 최신 `main`에서 분기하여 PR/squash로 통합한다. 배포는 별도 `main → production`
Promotion PR만 사용한다. main/production 정책과 host의 Vault/DB/rollback 경계는 변경하지 않는다.

- `main`: PR required, required `verify`, 최신 base 포함 검증(strict), direct/force push 금지, stale approval 재검토.
- `production`: PR required, required `verify`·`promotion`, loose status checks·merge commit only,
  direct/force push 금지·stale approval 재검토다. repository는 merge와 squash를 허용하고 main은 squash-only로 제한한다.
- `oci-development-image` Environment: 기존 `production`에 더해 branch pattern `refs/pull/*/merge`를 허용한다.
  credential을 사용하는 PR job은 동일 저장소 `main → production`에서만 실행된다.
- 후보 기록은 GitHub Actions artifact `promotion-<source SHA>-<attempt>`의 `candidate.json`이다.
  공통 PR/source SHA/tree/run/attempt는 조합 검증 출처이며 `images.web`·`images.console`에 repository/digest/buildSourceSha/origin을 기록한다.
  보관 90일 안에 merge하며, 단일 이미지 이전 형식·한쪽 누락·다른 registry·삭제/만료/미완료 run/다른 tree는 거절한다.
  `oci-development-image`의 추가 variable `OCIR_CONSOLE_REPOSITORY`는 B0에서 검증한
  Console repository 이름 `oioi-bwg-console`로 설정한다. 2026-10-15 최초 조회에서는 미등록이었으며,
  사용자 #147 병합·다음 작업 지시 후 등록하고 저장 값을 대조했다.
  B1은 두 게시 digest smoke 후에만 artifact를 생성한다. B1 당시 B2와 승인된 host upgrade 전 배포 workflow는
  후보 summary 이후 OCI 인증/Run Command 전에 실패하므로 Promotion을 병합하지 않는다.
- B2-1의 CI adapter 호출은 `bash ops/oci/deploy-via-run-command.sh <Web digest> <Console digest> <base64url candidate>`다.
  두 digest와 candidate schema를 OCI 전 대조하고 host에서도 검증한다. B2 host upgrade·설정·DB 준비의
  실제 결과를 확인한 뒤 임시 차단을 코드 리뷰로 제거한다. 실제 배포는 별도 승인된 Promotion으로 실행한다.
  Actions 로그에는 원격 body/agent message/OCI 오류 원문을 출력하지 않으며 host 로그는 보호된 경로에서 조사한다.
- B2-2의 `materialize-runtime-env.py <web|console> <public env> <secret map> <temporary output>`은
  앱별 Vault CURRENT 값을 검증해 0600 raw env를 만든다. DB 좌표는 기존 `deploy.conf` 값을 전달한다.
  paired deploy가 이 helper로 두 env를 만들고 installer/preflight도 helper 파일을 포함한다.
  Console 입력 예시는 `console-runtime-{public,secrets}.env.example`이다. installer는 Console 설정을 생성/덮어쓰지 않는다.
  두 env의 서비스 적용·pair state·복구·최초 전환은 아래 B2 paired host 계약을 따른다. 실제 host 설치는 별도 승인이다.
- 일반 feature는 squash, 새 Promotion은 merge commit이다. 검증용 merge와 실제 merge의 두 부모는
  각 event의 production base·main source이며 순서와 tree를 대조한다. 두 tree 모두 source tree와 같아야 한다.
  발행 중 source/base가 바뀌면 새 PR event에서 검증한다. 발행 뒤 base 변경도 실제 merge tree와
  검증한 source tree가 같아야 수용한다. 제목·본문 수정만으로 candidate를 다시 build하지 않는다.
- `Deploy promotion` run summary에 source/tree·merge SHA·candidate run/attempt·exact digest가 남는다.
  실제 배포 상태는 host current-pair와 성공한 health/readiness/smoke가 기준이다. merge만으로 성공을 간주하지 않는다.

2026-10-05 관찰: `migration_develop`에는 활성 ruleset의 PR required/verify/force-push 금지가 있다.
기존 strict 검사는 꺼져 있고 `allow_update_branch=false`다. 신규 `migration_main` protection,
두 브랜치의 strict 검사, `promotion` required check와 Environment의 PR ref 허용은 수동 설정 항목이다.
#106은 배포 head `10ebc91`에서 생성한 `migration_main`으로 재지정했다. 이 전환은 P01을 merge하거나 OCI 배포하지 않는다.
#107 병합과 보호 설정 적용 후 #106 작업 브랜치에 최신 `migration_main`을 merge/rebase하여 push한다.
충돌을 해결하고 새 CI가 모두 성공한 뒤 #106을 병합한다. #107을 포함하지 않은 기존 성공 CI로 바로 병합하지 않는다.

2026-10-06 적용: #107을 `440d9ed`로 병합하고 `migration_main` ruleset `24512028`을 생성했다.
기존 `migration_develop` ruleset `22798840`에도 strict 검사와 required `promotion`을 적용했다.
두 ruleset은 PR/필수 검사/force-push 금지와 stale approval 재검토를 적용하며 bypass actor가 없다.
Environment에는 기존 development branch를 유지하면서 `refs/pull/*/merge` 정책 `62037752`를 추가했다.

2026-11-04 정책 개정은 위의 양쪽 strict·squash-only 배포를 대체한다. 정상 배포에서 별도 이력 연결
PR을 만들지 않는다. `feature/promotion-without-history` 전환 PR 한 번만 기존 배포 조상을 포함해
전체 CI 후 main에 merge commit으로 통합하고 main의 squash-only를 복원한다. 이후 develop은
merge-only·loose, main은 squash-only·strict다. 기존 squash receipt/history 근거의 조회 호환은 유지한다.
위 값은 목표 설정이며 실제 적용·복원과 필수 check/bypass 보존은 전환 PR의 원격 조회 근거로 확인한다.

## 7. P06 Metadata 차단

실제 VM 적용은 [B0 계획](https://github.com/goldmayo/oioi-bwg/blob/e93ae610169e4ce0e9b7f1a75a9a02cbf179d46f/docs/migration/implementation/console-guide-editor/P06-B0-PLAN.md)의
B0-1 승인 작업이다. 기존 SSH에서 nft/iptables backend·forward/flowtable·firewall reload 규칙,
Docker unit/drop-in·live-restore와 Web container를 선택 조회한다. env/inspect 전체는 출력하지 않는다.
기존 `probe`는 mount·추가 capability·privileged가 없는 bridge container만 허용한다.
P08의 별도 `probe-console`은 Compose project=`oioi-bwg-development`, service=`console`인
container의 `/run/oioi-waveform` → 같은 경로 bind 한 개만 허용한다. RW=false·rprivate를
확인하며 `Mode`는 `ro` 또는 빈 문자열만 허용한다. Docker의 구조화된 bind mount는 실제 읽기 전용이어도
`Mode`가 빈 문자열로 보고된다(2026-10-30 VM 관찰 및 로컬 실제 쓰기 거절 확인). 다른 mount·Web label·다른 project는 거절한다. 양성 대조·차단 counter 기준은 동일하다.
이 경로는 socket 설치 후의 수용 점검용이며 mount나 서비스 설정을 생성하지 않는다. 호스트에서
실행할 명령은 `sudo python3 -I /usr/local/lib/oioi-metadata-guard/metadata-guard.py probe-console <console-container>`다.
실제 설치 파일 교체와 점검은 P08 VM 작업 범위를 승인받은 뒤 수행한다.
이 조건과 맞지 않거나 forwarded IMDS가 필요한 다른 workload가 있으면 적용 전에 변경안을 재검토한다.

승인할 변경은 `/usr/local/lib/oioi-metadata-guard/`의 `metadata-guard.py`·`metadata-probe.mjs`,
`/etc/systemd/system/oioi-metadata-guard.service`, Docker의 `50-oioi-metadata-guard.conf` drop-in,
`inet oioi_metadata_guard` table뿐이다. 기존 파일·전용 table·unit의 root 소유 복구 사본을 보존하고
SSH 복구 경로와 maintenance 범위를 확인한다.
root 실행 파일은 root 소유·group/other 쓰기 금지인 상위 경로에만 설치한다. installer는 symlink,
사용자 소유/쓰기 가능 디렉터리와 기존 비보호 파일을 변경 전에 거절한다. 기존 `/srv/oioibawige`
디렉터리의 소유권·권한은 이 installer가 변경하지 않는다. 표준 `docker.service`와 nft/Node 지원이 필요하다.
다음 명령은 **적용 승인 후** 같은 VM에서 실행한다.

```bash
sudo bash ops/oci/install-metadata-guard.sh --apply
sudo python3 -I /usr/local/lib/oioi-metadata-guard/metadata-guard.py check
sudo python3 -I /usr/local/lib/oioi-metadata-guard/metadata-guard.py probe <existing-web-container>
```

일반 installer·deploy에는 연결하지 않았다. 이 installer는 Docker를 재시작하거나 앱을 재배포하지 않는다.
guard는 전용 table만 한 nft transaction으로 갱신하고 host OUTPUT을 건드리지 않는다.
Docker 시작은 guard에 의존하며 table drift가 있으면 시작 전 검사에서 실패한다. guard stop은 deny를 남긴다.
규칙이 없으면 operator가 원인을 해결해 `apply`한 뒤 Docker 시작을 재시도한다. backend 변경·전체 flush는 하지 않는다.
기본 `nftables.service`의 global flush 설정을 유지한 채 이를 활성화·재시작·reload/stop하지 않는다.
해당 관리 서비스의 lifecycle 변경은 guard 영향을 따로 검토하며 전용 guard service만 사용한다.
[nft 원자적 갱신](https://wiki.nftables.org/wiki-nftables/index.php/Atomic_rule_replacement),
[systemd 의존성](https://github.com/systemd/systemd/blob/main/man/systemd.unit.xml).

probe는 host의 v2 metadata/cert/key HTTP 200, container의 v1/v2 여섯 경로 차단, counter 증가,
동일 시점 host 성공을 확인한다. body·원문 오류를 버리고 고정 event만 출력한다.
401/404/5xx·counter 증가 없는 timeout은 실패다. 실제 Instance Principal pull/Secret 성공,
Web readiness·DNS/일반 outbound, container 재생성·Docker/VM 재시작·이전 Web 복구 후 재검증은
별도로 기록한다. probe event만으로 B0 완료 판정하지 않는다.

새 Console grant 전 장애는 새 IAM 작업을 중단하고 이전 guard 파일/전용 table을 복구해 다시 검사한다.
새 Secret grant 이후에는 deny를 제거하지 않는다. 차단을 유지할 수 없으면 앱 접근을 제한·중지하고
승인된 Console Secret grant 회수·검증부터 진행한다. 기존 Web 권한과 다른 firewall 규칙은 보존한다.
운영 실행·비공개 증적은 B0 RESULT/기존 Notion에 기록한다. 실제 두 앱의 최종 검증은 B2에 남긴다.

## 8. P06-B0 권한 probe

> **완료된 과거 절차 — 2026-10-21 자동 실행 경로 폐기.** 아래는 B0 당시의 실행 이력 설명이다.
> 실제 통과 증거는 [B0 결과](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-B0-2-RESULT.md)가 소유한다.
> `B0 publish probe` job과 `p06-b0-command` workflow는 제거했으므로 label을 추가해 재실행하지 않는다.
> 현재 release는 이 문서 §3·§6의 정상 Promotion을 따른다. helper와 기존 증거는 보존한다.

[B0 계획](https://github.com/goldmayo/oioi-bwg/blob/e93ae610169e4ce0e9b7f1a75a9a02cbf179d46f/docs/migration/implementation/console-guide-editor/P06-B0-PLAN.md)의 실제 Web 차단·
재시작 증거와 검토한 Stack Plan/Apply·게시 정책 교체를 완료한 뒤, 별도 승인된 probe만 실행한다.
일반 feature PR은 OCI credential을 사용하지 않는다. B0 동안 전체 ARM64 candidate는 비활성이고
required `promotion`은 실패하므로 probe용 Promotion PR을 병합하지 않는다.

1. 같은 저장소 `migration_main → migration_develop` PR의 Verify가 성공하면 `B0 publish probe`가
   기존 게시 credential로 약 2KB의 scratch marker 이미지를 두 repo에 게시한다. 앱 Dockerfile은
   빌드하지 않는다. `b0-publish-<source SHA>-<attempt>` artifact의 `b0-proof.json`만 전달한다.
2. 검토한 소스의 `b0-host-probe.py`와 입력을 보호된 root 경로에 전달한다. 두 JSON 입력은
   root 소유·0600 일반 파일이어야 한다. 두 번째 JSON은 `{"auth":"<기존 Auth Secret OCID>",
   "mfa":"<기존 MFA Secret OCID>"}`이며 실제 ID는 비공개 기록에서 가져온다. Secret 값이 아니다.

   ```bash
   sudo python3 -I /protected/path/b0-host-probe.py /protected/path/b0-proof.json /protected/path/console-secret-ids.json
   ```

   이 도구는 guard check/현재 Web probe 후 기존 host credential helper로 두 digest를 pull하고,
   시작하지 않은 임시 container에서 marker를 대조한다. container는 성공·실패 모두 삭제한다.
   Instance Principal로 두 CURRENT bundle을 읽고 메모리에서 형식만 검사한다. Secret 원문/변환 값/
   hash/CLI 오류 원문을 출력·파일 저장하지 않는다. 성공 출력의 두 version만 비공개 증거에 남긴다.

3. host 성공을 확인한 maintainer가 해당 PR에 `b0-host-<전체 source SHA>` label을 붙이고,
   `p06-b0-command` label을 추가한다. 전용 labeled workflow는 최신 SHA/tree, 같은 PR의 최신
   Verify와 게시 job 성공, source에 결합한 host 확인을 요구한다. 이 label은 실제 host 실행 증거를
   대체하지 않는다. 재실행은 원인 확인 후 실행 label을 제거·추가하며 전체 Verify는 다시 돌리지 않는다.
4. GitHub `oci-development-image`에 기존 VM·compartment ID를 각각
   `OCI_COMPUTE_INSTANCE_OCID`, `OCI_COMPUTE_COMPARTMENT_OCID` variable로 승인 후 등록한다.
   API credential은 기존 `OCI_CLI_*`를 command step에만 주입한다. 임시 0600 signing key는
   종료 시 삭제하며 신규 command는 기존 `run-command-probe.sh`만 호출한다. 새 execution의
   대상·command 대응·최근 UTC·SUCCEEDED·정수 exit 0을 대조한다. 안전한 결과 artifact만 남기고
   정확한 command OCID는 OCI 콘솔에서 display name으로 찾아 비공개 기록에 보관한다.

오류는 고정 event만 출력한다. 각 단계 실패 시 다음 단계로 진행하지 않는다. probe image는 배포
후보가 아니며 `candidate.json`을 만들지 않는다. B0 실제 권한 실증 완료 후 B1에서 전체 candidate를
복구하고, B1+B2와 host upgrade 완료 후 실제 Promotion을 진행한다. CI에 image 삭제 권한을 추가하거나
다른 image를 prune하지 않는다.

### P06-B2 paired host 준비 계약

`deploy-release.sh <web digest> <console digest> <base64url candidate>`가 strict 인자·root 파일·lock을 확인한다.
paired helper는 두 앱의 Vault env/DB 동일성·Auth/MFA 분리·digest/revision·Compose를 서비스 변경 전 검증한다.
현재 pair와 후보 baseline ID, 재사용 digest/build source, 실행 image/config hash·보호 env가 맞아야 한다.
`baseline=null`은 paired state가 아직 없는 첫 배포만 허용한다. 증거 만료로 baseline을 얻지 못하면
두 앱을 빌드해도 기존 paired VM에 무조건 적용할 수 없다. 정상 배포 증거 복원/새 검증이 먼저다.

기존 host의 설치 변경은 별도 승인 후 `install-host-assets.sh --upgrade-paired`로 실행한다.
installer는 기존 Compose/script/deploy.conf를 root-only `deploy/legacy-host`에 보존하며 배포 lock을 획득한다.
보호된 deploy.conf의 Console repository/port/smoke와 두 Console env 파일을 운영자가 명시적으로 준비하고
preflight를 통과해야 한다. 예시는 자동 덮어쓰기/Secret 생성이 아니다. 설치 자체로 container/state를 전환하지 않는다.

배포 시간 계측은 `materialize_web/console`, `pull_web/console`, `activate`, `smoke`, `rollback`,
`total`의 monotonic 밀리초만 출력한다. Run Command adapter는 단계 allowlist·숫자 범위·중복을
검사하고 원격 원문을 가린 채 Actions summary와 별도 `deployment-timing-<run>-<attempt>` artifact에
기록한다. 명령 생성과 대기/실행 시간은 별도로 기록하며 대기 시간을 순수 VM 실행 시간으로 해석하지 않는다.
이 측정값은 배포 성공 증거가 아니며 측정 실패가 apply/rollback의 exit 0/20/21을 바꾸지 않는다.
기존 host helper에 계측이 없으면 host 항목은 비어 있고 기존 배포 동작을 유지한다. repo 병합만으로
보호된 host 파일을 갱신하지 않으며 실제 적용도 위 승인·lock·백업·권한/해시 확인 절차를 따른다.

2026-11-04 Run Command 지연 진단: [배포 #424](https://github.com/goldmayo/oioi-bwg/pull/424)의
서비스 생성→agent ACK는 약 199.6초, agent 실행은 28.4초였다. 당시 이 VM의
`/etc/oracle-cloud-agent/plugins/runcommand/config.yml`은 `pollCommandInterval: 4m`이었으며
실제 로그도 4분 간격이었다. 전체 관측 차이를 CI polling/RPC 비용으로 해석하지 않는다.
CI adapter는 Python monotonic 시계로 경과 시간과 900초 제한을 측정하고 `poll`에 조회 횟수·
NotFound 횟수·요청 시간·첫 실행/진행 상태 관측 시간·유효한 서비스 경과 시간을 고정 숫자로만 남긴다.
서비스 시간은 UTC offset이 있고 0~1시간 범위인 경우만 기록하며 누락/오류가 배포 exit를 바꾸지 않는다.

agent의 `4m → 10s` 변경은 기존 host 변경 승인·백업·복구 기준을 따른다. 검토한 원본 해시·root
소유권·단일 poll 키와 비실행 상태를 대조하고 한 파일만 원자 교체한다. 현재 active unit은
`snap.oracle-cloud-agent.oracle-cloud-agent.service`이며 reload를 지원하지 않아 재시작이 필요하다.
파일 내용·소유권·mode를 복구할 root 보호 백업을 먼저 만들고, 실패하면 원본 복원 후 service를 복구한다.
앱/DB container·IAM·transport는 이 변경 대상이 아니다. 적용 후 agent 정상 상태·실제 poll 간격·오류와
기존 두 앱/DB container 불변을 확인하고, 정상 Promotion 1회에서 source/digest·새 구간 시간을 대조한다.
이 repo 변경만으로 운영 agent 설정이 갱신되거나 실측 단축이 확정된 것으로 처리하지 않는다.

2026-11-04 사용자 승인 후 해당 VM의 poll 값만 `10s`로 변경하고 agent 재시작·약 10초 조회 간격을
확인했다. 원본은 root 보호 백업으로 보존했고 agent 변경 직후 두 앱·DB container는 그대로였다.
[Promotion #431](https://github.com/goldmayo/oioi-bwg/pull/431)의 정상 배포에서 동일 candidate digest·
receipt exit 0·두 앱 health/readiness 200·DB container 불변을 확인했다. 구간별 실측, 원본/변경 해시,
백업·실행 근거와 전체 시간 비교는 해당 PR 본문이 소유한다.

성공 pair는 `deploy/current-pair` → root-only snapshot이며 `previous-pair`에 직전 pair를 보관한다.
웹/콘솔 runtime env 경로는 `web.env`·`console.env`로 고정한다. pending-pair가 남으면 새 배포를 거절한다.
중단/복구 실패 시 maintenance를 유지하고 current snapshot의 candidate/env/Compose/config를 검토하여 명시적으로
복구한다. pending 파일만 지우고 계속하지 않는다. 기존 legacy current/app.env/설치 backup은 보존한다.
첫 pair 실패 시 새 두 서비스를 중지하고 기존 app을 복구한다. DB migration/rollback은 자동 수행하지 않는다.

CI는 최근 성공한 실제 배포의 candidate/receipt artifact와 원래 verify artifact/check를 대조한 뒤 Turbo로
앱별 build를 선택한다. 재사용 digest도 새 조합에서 동시에 smoke하며 actual build SHA label을 확인한다.
exit 0 이후만 90일 paired-deployment artifact를 기록한다. 임시 workflow 차단의 제거 조건은 active runbook §21을 따른다.
실제 배포와 복구 실증은 승인된 host upgrade·설정·DB 준비 후 별도 승인한 Promotion으로 진행한다.
VM metadata/재시작 지속성의 실제 증거를 확인하기 전 B2 완료나 공개 전환으로 기록하지 않는다.

## 9. P06 최초 host 전환

적용 기준은 `d95d368a425ca59991ac3834b421508b56447919`다. 현재 관찰은
[B2-3 RESULT](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-B2-3-RESULT.md#2026-10-17-병합-후-vm-읽기-조회),
실행 승인 범위는 [P06 PLAN](https://github.com/goldmayo/oioi-bwg/blob/e93ae610169e4ce0e9b7f1a75a9a02cbf179d46f/docs/migration/implementation/console-guide-editor/P06-PLAN.md#2026-10-17-host-전환-준비)이 소유한다.
아래는 **승인 후 실행할 제안**이며 이번 문서 갱신에서는 실행하지 않았다.

### 9.1. Asset 설치만 먼저 승인

현재 사용자 소유인 runtime·scripts 두 디렉터리만 root/0750으로 보호한다. recursive chown/chmod는 하지 않는다.
기존 app·PostgreSQL·guard·Caddy·키·DB·env 값은 유지한다. installer는 Compose·여섯 script·sudoers·metric unit을
설치하고 systemd daemon-reload를 실행하지만 서비스/타이머를 enable/restart하지 않는다.
이 단계는 Console 설정 작성이나 실제 배포 승인을 포함하지 않는다.

검토한 source archive는 다음 명령으로 로컬에서 생성한다. 개인 env나 운영 설정을 포함하지 않는다.

```bash
git archive --format=tar --output=/tmp/p06-host-assets-d95d368.tar \
  d95d368a425ca59991ac3834b421508b56447919 \
  compose.oci-development.yml ops/oci app.env.oci-development.example .env.oci-secrets.example
sha256sum /tmp/p06-host-assets-d95d368.tar
```

SHA-256은 `d61643bf60c1b9b4f2eb8c5de32e963ab9f5171bdf7a579418837424b64fbfb7`다.
승인 후 기존 SSH로 VM 사용자 staging `/home/oioi/p06-host-assets-d95d368.tar`에 전달하고,
사용자가 기존 sudo 인증으로 아래 블록을 실행한다. 비밀번호는 에이전트에게 전달하지 않는다.
실행 중 다른 배포/설치 작업을 금지하며 workflow 배포 차단은 유지한다.

```bash
sudo bash --noprofile --norc <<'SH'
set -Eeuo pipefail
umask 077
work=/var/lib/oioi-p06-upgrade-d95d368
[[ ! -e "$work" && ! -L "$work" ]]
python3 -I - <<'PY'
import stat
from pathlib import Path
for name, uid in [('/var', 0), ('/var/lib', 0), ('/srv', 0),
                  ('/srv/oioibawige', 1002), ('/srv/oioibawige/scripts', 1002),
                  ('/srv/oioibawige/deploy', 0), ('/etc', 0), ('/etc/oioibawige', 0)]:
    s = Path(name).lstat()
    assert stat.S_ISDIR(s.st_mode) and s.st_uid == uid and not s.st_mode & 0o022
PY
install -d -o root -g root -m 0700 "$work" "$work/source" "$work/before"
install -o root -g root -m 0600 /home/oioi/p06-host-assets-d95d368.tar "$work/source.tar"
printf '%s  %s\n' d61643bf60c1b9b4f2eb8c5de32e963ab9f5171bdf7a579418837424b64fbfb7 "$work/source.tar" |
  sha256sum --check --status
# Parent protection precedes privileged state/backup access; preserve the observed old metadata separately.
stat -c '%u:%g %a %n' /srv/oioibawige /srv/oioibawige/scripts > "$work/before/directories.txt"
chown root:root /srv/oioibawige /srv/oioibawige/scripts
chmod 0750 /srv/oioibawige /srv/oioibawige/scripts
python3 -I - <<'PY'
import stat
from pathlib import Path
s = Path('/srv/oioibawige/deploy/deployment.lock').lstat()
assert stat.S_ISREG(s.st_mode) and s.st_uid == 0 and s.st_nlink == 1 and not s.st_mode & 0o077
PY
exec 9<>/srv/oioibawige/deploy/deployment.lock
flock -n 9
app_id=$(docker ps -q --filter label=com.docker.compose.project=oioi-bwg-development --filter label=com.docker.compose.service=app)
[[ "$app_id" =~ ^[0-9a-f]{12}$ ]]
before=$(docker inspect --format '{{.Id}} {{.State.StartedAt}} {{.State.Running}} {{.State.Health.Status}}' "$app_id")
[[ "$before" == *' true healthy' ]]
printf '%s\n' "$before" > "$work/before/app-state.txt"
paths=(srv/oioibawige/compose.oci-development.yml srv/oioibawige/scripts
       srv/oioibawige/app.env srv/oioibawige/deploy etc/oioibawige)
for path in etc/sudoers.d/oioi-bwg-ocarun etc/systemd/system/oioi-filesystem-metric.service etc/systemd/system/oioi-filesystem-metric.timer; do
  [[ ! -e "/$path" ]] || paths+=("$path")
done
tar -C / -cpf "$work/before/host.tar" "${paths[@]}"
cp -a /etc/oioibawige "$work/before/config"
flock -u 9
exec 9>&-
tar -xf "$work/source.tar" -C "$work/source"
bash "$work/source/ops/oci/install-host-assets.sh" --upgrade-paired
for name in deploy.conf runtime-public.env runtime-secrets.env; do
  cmp -s "$work/before/config/$name" "/etc/oioibawige/$name"
done
tar -xOf "$work/before/host.tar" srv/oioibawige/app.env | cmp -s - /srv/oioibawige/app.env
tar -xOf "$work/before/host.tar" srv/oioibawige/deploy/current | cmp -s - /srv/oioibawige/deploy/current
[[ "$before" == "$(docker inspect --format '{{.Id}} {{.State.StartedAt}} {{.State.Running}} {{.State.Health.Status}}' "$app_id")" ]]
printf 'paired_host_assets_installed_existing_web_preserved\n'
SH
```

어느 단계든 실패하면 중단한다. 새 root 작업 경로는 재사용하지 않으며 실패 원인과 backup/legacy-host를
먼저 확인한다. 설치 전에 경로 보호만 적용된 경우에는 그 보호를 유지한다. 실패했다고 자동 재실행하거나
사용자 소유권으로 되돌리지 않는다. 이 블록의 shell 구문 검증과 실제 VM 설치 성공은 구분한다.

### 9.2. 보호 설정과 DB 준비

설치 성공 후에도 Console 설정이 없으므로 paired preflight 완료로 기록하지 않는다. 다음 설정 변경을 별도로 승인한다.

| 파일                        | 변경안                                                                                                                                                                                    |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 기존 deploy.conf            | 기존 Web repository·DB·network·port·smoke·metric 항목 보존. `CONSOLE_IMAGE_REPOSITORY`는 GitHub Console repository와 대조, `CONSOLE_PORT=3001`, `CONSOLE_SMOKE_PATHS="/admin-login"` 추가 |
| console-runtime-public.env  | root/0600·일반 파일·link 1. `CONSOLE_ORIGIN=http://127.0.0.1:3001`, `CONSOLE_MFA_ENROLLMENT_ENABLED=false`. 필요한 R2 공개 항목만 명시                                                    |
| console-runtime-secrets.env | root/0600·일반 파일·link 1. 기존 DB 앱 password와 준비된 Console Auth/MFA Secret OCID만 매핑. 업로드 검증 전에 기존 R2 매핑 검토                                                          |
| 기존 Web public/map·app.env | 이번 설정 작업에서 변경하지 않음. Auth/MFA 값·version 재생성/교체 없음                                                                                                                    |

실제 ID는 비공개 VM 기록에서 운영자가 입력하며 template placeholder를 그대로 설치하지 않는다.
`sudo /srv/oioibawige/scripts/preflight-host.sh`는 설정·root 경로·Agent·Compose·Instance Principal을 확인한다.
이 검사는 두 앱 Vault env materialization·digest pull·앱 간 키/DB 비교·실제 metadata 차단을 대신하지 않는다.
DB journal/schema·app 권한 확인 및 필요한 migration은 별도 승인 작업이며 installer/deploy에서 실행하지 않는다.

### 9.2.1. Console 업로드 설정과 앱별 Sentry

Console의 활성 업로드 consumer에는 R2 설정 5개가 필수다. `console-runtime-public.env`에
`R2_ENDPOINT`, `R2_BUCKET`, `ASSETS_PUBLIC_BASE_URL`을 설정하고, `console-runtime-secrets.env`에는
기존 Vault의 `R2_ACCESS_KEY_ID`·`R2_SECRET_ACCESS_KEY` Secret OCID를 매핑한다. 값 자체를 기록하지 않는다.
새 materializer 설치 전에 기존 보호 파일을 백업하고 이 설정을 준비한다. 새 materializer는 누락 시
임시 env를 승격하지 않고 실패하므로 예전 auth/MFA-only 설정으로 새 배포를 실행하지 않는다.
기존 R2 bucket·assets 도메인과 Auth/MFA key/version을 보존하며 자동으로 키를 새로 만들지 않는다.

로컬은 `apps/console/.env.example`을 기준으로 Console의 `.env.local`에 같은 5개를 설정한다.
Web `.env`는 자동으로 읽지 않는다. `dev:console:local`은 DB/Auth/MFA에 더해 R2 누락도 검사한다.
기존 개인 `.env*`는 Git에 추가하지 않고 값이 포함된 로그를 남기지 않는다.

Sentry는 기존 공용 프로젝트를 유지한다. GitHub `oci-development-image`의
`NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT`가 두 앱 build에 전달되며,
각 앱의 로컬 입력은 자신의 `.env.local`에 명시한다. `local`에서는 전송하지 않는다.
새 프로젝트·DSN·GitHub 변수 생성을 이번 회수의 선행 조건으로 추가하지 않는다.

#### 이미지 업로드 결과가 불명확할 때

1. 감사 이력의 `image.requested` 기록 ID와 `image.storage`의 요청 ID를 대조한다. 서버는 확인된 결과의 DB 기록만 한 번 더 시도한다. 결과가 없으면 전체가 저장됐을 수도 있고, 거절 기록이 있어도 앞서 저장한 파생본은 남을 수 있다. 업로드를 자동 반복하지 않는다.
2. 조회 승인을 받은 범위에서 요청의 자산 ID로 R2 객체 목록과 크기를 확인한다. 단일 파일은 `images/albums/<자산 ID>.<확장자>` 또는 `images/home-carousel/<자산 ID>.webp`다. 앨범 묶음은 `images/albums/v1/<자산 ID>/` 아래의 [기본 파일과 폭별 WebP](../../docs/architecture/11-content-i18n-assets-runtime-architecture.md)를 함께 확인한다. 감사 원장의 예정 바이트는 묶음 합계다. 합계만으로 완전성을 판단하지 않는다.
3. `album.image_url`과 `home_carousel`의 `draft_slides`·`published_slides`에서 이미지 주소를 대조한다. 기본 파일을 참조하면 화면에서 파생본도 사용할 수 있다. DB에 참조가 없어도 저장 전 편집본이나 외부에서 쓸 수 있으므로 미사용 후보로만 남긴다.
4. 불완전한 묶음을 재사용하거나 삭제하지 않는다. 담당자가 다시 업로드하기로 결정하면 새 자산 ID로 저장된다. 자산 파기는 보존 조건과 승인을 별도로 확인한다.

### 9.2.2. Console FCM 알림 활성화

`CONSOLE_PUSH_ENABLED=false`가 기본이다. 알림 schema migration·앱 runtime role 권한을 먼저 검토하고 적용한다.
활성 환경은 앱 갱신 전에 [Console 작업 큐 설치와 권한 검증](../../docs/architecture/12-deployment-migration-runbook.md#152-console-작업-큐-설치)을 마친다.
Firebase 프로젝트에 Web 앱과 Web Push VAPID 키를 등록하고 [공식 시작 절차](https://firebase.google.com/docs/cloud-messaging/web/get-started)를 따른다.
`console-runtime-public.env`에 `FIREBASE_PROJECT_ID`, `FIREBASE_API_KEY`, `FIREBASE_APP_ID`,
`FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_VAPID_PUBLIC_KEY`를 설정한다. 이 공개 설정은 runtime에 주입하며 이미지를 다시 만들지 않는다.
FCM 발송 권한을 가진 service account JSON은 한 줄 JSON으로 Vault에 보관하고
`console-runtime-secrets.env`의 `FIREBASE_SERVICE_ACCOUNT_JSON`에 그 Secret OCID를 매핑한다.
[환경 생성기](materialize-runtime-env.py)는 푸시가 꺼져도 매핑된 비밀을 조회한다. 비활성 복귀 기준을 만들 때도
매핑의 조회 가능 여부를 확인한다. Vault 장애로 조회할 수 없으면 승인된 비활성 설정에서 해당 매핑 제외 여부를 검토한다.
새 Secret은 기존 Auth/MFA와 같은 `secret_compartment_ocid` 범위에 생성하고, 기존 Resource Manager Stack의
`runtime_secret_ocids` 목록을 보존한 채 새 OCID를 추가한다. Plan에서 해당 Secret의 `read secret-bundles`
한 줄 추가와 다른 변경 유무를 검토한 뒤 승인한 Plan을 Apply한다. 목록에 없으면 VM의 Instance Principal은
`NotAuthorizedOrNotFound`로 읽기를 거절한다. GitHub 배포 계정에 Vault 권한이나 JSON 원문을 추가하지 않는다.
운영 helper가 FCM 항목을 허용하는 버전인지 확인하고, 보호된 백업·현행 host upgrade 절차로
`materialize-runtime-env.py`를 갱신한 뒤 새 설정을 검증한다. 현재 컨테이너의 Auth/MFA·DB·R2 값은 보존한다.
Web·Runner·분석 worker에는 전달하지 않으며 Firebase Auth·Firestore·Cloud Functions는 사용하지 않는다.
실제 수신을 검증할 로컬 Console은 자신의 `.env.local`에 같은 이름으로 설정한다.
foreground·background·닫힌 탭·알림 클릭과 로그아웃/권한 거부를 검증한 뒤 별도 Promotion에서 활성화한다.
iOS/iPadOS는 홈 화면 웹 앱에서 검증한다. Service Worker는 API·HTML을 캐시하지 않는다.
큐 클라이언트의 비동기 오류는 `notification.queue_error`로 확인한다.
발송 장애 시 알림/작업 결과를 보존하고 `notification_delivery`의 상태·오류 코드와 `notification.dispatch_failed`를 확인한다.
Console Node의 pg-boss 워커가 기기별 발송을 담당한다. [워커 전환과 인계 절차](../../docs/architecture/12-deployment-migration-runbook.md#푸시-워커-전환과-기존-작업-인계)를 따른다.
[기기별 상태](../../docs/domain/DOMAIN_SPECIFICATION.md#기기별-발송과-복구)에 따라 발송 ID·상태·시도 수·다음 가능 시각·접수 및 중단 시각과 정제된 코드만 대조한다.
`OUTCOME_UNKNOWN`은 제출 중이거나 제출 결과가 불분명한 건이다. 큐 작업이 끝나도 접수 여부를 추정하거나 대기로 되돌리지 않는다.
토큰과 기기 식별자, 응답 본문은 복사하지 않는다. 푸시가 빠질 수 있으므로 인앱 알림과 원래 작업 결과를 확인한다.
FCM 접수와 사용자의 수신·읽음은 다르며, 생성 후 24시간이 지나면 push를 중단한다.
전환과 복귀 모두 이전 Dispatcher와 워커의 동시 실행을 금지한다. 자동 복귀 시에도 발송이 꺼지도록 이전 릴리스의 설정을 확인한다.

### 9.2.3. Console GA4 조회 설정

Console GA4 설정은 선택 사항이다. 운영에서 사용하려면 다음 두 항목을 함께 준비한다.

| 보호 파일                     | 입력                                                    |
| ----------------------------- | ------------------------------------------------------- |
| `console-runtime-public.env`  | `GA4_PROPERTY_ID`에 숫자 GA4 속성 ID                    |
| `console-runtime-secrets.env` | `GA4_SERVICE_ACCOUNT_JSON`에 GA4 전용 Vault Secret OCID |

GA4 속성에서 뷰어 권한을 받은 서비스 계정의 JSON을 한 줄로 만들어 기존 Secret compartment의
별도 Vault Secret에 저장한다. [OCI Secret 생성 안내](https://docs.oracle.com/en-us/iaas/Content/secret-management/Tasks/create-secret.htm)를
따른다. 기존 Resource Manager Stack의 `runtime_secret_ocids`를 보존하고 GA4 Secret OCID 한 개를
추가한다. 승인한 Plan에서 Compute Instance Principal의 해당 Secret에 대한 `read secret-bundles`
추가만 확인하고 적용한다. JSON 원문은 Vault에 두며 운영에는 파일 경로를 공급하지 않는다.

별도 승인한 host 변경에서 deployment lock을 확보한 뒤, 현행 materializer와 두 Console 설정을
root 보호 경로에 백업한다. GA4를 지원하는 materializer와 두 입력을 함께 적용하고
`preflight-host.sh` 및 root 전용 임시 파일을 대상으로 Console materialization을 확인한다.
값을 출력하지 않고 종료 상태를 확인한 뒤 임시 파일을 정리한다. 실패하면 백업한 helper와 설정을
복원한다. 실제 적용은 이후 정상 Promotion이 새 Console env를 만들어 수행한다. 배포 후 관리자로
`/admin`에 접속해 GA4 요약과 기기·브라우저 보고서가 조회되는지 확인한다.

### 9.2.4. Console 인증 전환과 전용 키

전환 전에는 [운영 준비와 승인 순서](#925-운영-준비와-승인-순서)를 먼저 확인한다.

[#502](https://github.com/goldmayo/oioi-bwg/issues/502)에서 추가한 설정이다. 운영 변경은 별도 승인을 받는다.
두 보호 파일의 소유권과 권한은 §9.2를 유지한다. 기존 `CONSOLE_AUTH_SECRET`과
`CONSOLE_MFA_ENCRYPTION_KEY`는 모든 모드에서 필요하다. 아래 두 신규 모드는
`CONSOLE_MFA_ENROLLMENT_ENABLED=false`를 사용한다.

| `console-runtime-public.env`의 `CONSOLE_AUTH_MODE` | 조직과 Vault 설정                                                                                 | 동작                                                             |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| 미설정                                             | 두 신규 항목 모두 생략                                                                            | 기존 배포의 Auth.js 경로 유지                                    |
| `disabled`                                         | 두 신규 항목 모두 생략                                                                            | 인증 중단. `/admin-login`은 중단 안내를 표시한다.                |
| `better-auth`                                      | 공개 설정의 `CONSOLE_BETTER_AUTH_ORGANIZATION_ID`와 비밀 매핑의 `CONSOLE_BETTER_AUTH_SECRET` 필수 | Better Auth만 허용. `/admin-login`은 `/admin-access`로 이동한다. |

각 모드 변경은 [정상 Promotion](../../docs/architecture/12-deployment-migration-runbook.md#21-cicd)으로 진행한다.
성공한 후보의 재실행은 현재 baseline과 맞지 않는다. 다음 단계는 직전 수용 근거와 다음 승인 조건을
반영한 실제 변경을 main에서 검증한 뒤 새 후보를 준비한다. 두 앱의 digest는 계획이 허용할 때만 재사용한다.
단계별로 source·tree, 두 digest와 build source, 직전 receipt와 후보 ID, 보호된 설정 버전, 성공 receipt를
대조한다. 중단용 변경과 승인 담당자를 전환 전에 준비한다. 후보가 준비되지 않으면 접근을 열지 않는다.

1. **중단 배포 전**에 전환을 지원하는 이미지와 #506 호스트 helper를 확인한다. Console 외부 HTTP·HTTPS 403,
   작업자 중지와 진행 중인 요청 종료를 확인한다. 기존 Auth.js에서 첫 `disabled`로 들어갈 때
   `CONSOLE_AUTH_SECRET`을 새 버전으로 교체한다. 이 배포의 스냅샷이 이후 자동 복귀 대상이다.
   기존 MFA 암호화 키를 보존한다. Console의 `/api/auth/session`과 `/admin-access`가 모두 503이고
   로그인 안내, Web과 Console의 health·readiness 및 smoke가 정상이어야 다음 단계로 진행한다.
2. [이전·복구 절차](../../docs/guide/LOCAL-DEVELOPMENT.md#계정-이전-중단과-복구-리허설)와
   운영 계정 대조 후 §10.1의 `auth-cutover`를 `cutover`로 점검·승인·적용한다. 다시 점검해
   슈퍼 준비와 모든 조직의 세션·로그인 증명·Operator·활성 푸시 연결 회수 완료를 확인한다.
   새 서명 키와 기존 MFA 키는 전환·복귀 내내 유지한다. 과거 키를 다시 주입하지 않는다.
   로컬 전용 CLI의 제한을 해제하지 않는다. [호스트 실행 경로](#101-p12-인증-관리-명령)의 설치와
   격리 등록·복구 경로를 사전 승인하고 검증하지 못했으면 중단한다.
   운영 Console의 `CONSOLE_ORIGIN`은 HTTPS와
   루프백 외 호스트를 사용한다. 대상 조직 ID는 소문자 UUIDv7이다. 전용 Vault에는 이전 시 사용한
   `targetKey`와 같은 32바이트 표준 Base64 문자열을 둔다. Web·기존 Console 인증·MFA 키와 분리하며
   승인된 Secret OCID에만 읽기 권한을 부여한다. Web 환경에 이 설정을 넣지 않는다.
3. **전환 배포 시** `better-auth`와 조직 ID, 전용 Secret OCID 매핑을 함께 적용한다. 배포와 자동 복귀 모두
   호스트에서 구 세션 경로와 신규 로그인 화면을 검사한다. 전환 시 각각 404·200이어야 한다.
   외부 차단을 유지하고 승인한 제한 경로에서 아래 항목을 확인한 후에만 접근과 작업자를 재개한다.

| 대상          | 공개 재개 조건                                                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Web·Console   | 두 앱의 실행 digest·설정과 receipt 일치, pending 없음. Web 공개 화면·세션 동작 유지, Console 전용 설정 유출 없음                     |
| 인증·권한     | `/admin-login`에서 `/admin-access` 이동, 기존 JWT·구세션 거절, 슈퍼 MFA 성공, 위임한 업무만 허용, 금지된 변경의 API 거절과 감사 확인 |
| Rust Operator | 이전 토큰·대기 승인 거절, 브라우저 MFA로 재승인, `auth status`·허용 곡 조회 성공, 미위임 계정 거절. 실데이터 변경은 별도 승인        |

#### 중단과 복귀 판정 (#506)

| 상황                         | 외부 접근을 닫은 채 수행할 작업                                                                                                                                                                                                                                |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 최초 중단 실패               | 기존 Auth.js가 계속 실행될 수 있다. 이전과 회수를 시작하지 않고 직전 pair와 실패 원인을 대조한다.                                                                                                                                                              |
| 전환 후보 실패               | 변경 전 거절 또는 exit 20이면 직전 성공 `disabled` pair의 두 503·서명 키 버전·receipt를 대조한다. 후보가 기동했다면 아래 중단 회수를 수행한다.                                                                                                                 |
| 성공 후 수동 중단            | 계정 불일치·권한 오류·슈퍼 접근 상실 시 먼저 외부 차단과 작업 중지를 확인한다. 새 Promotion으로 `disabled`를 명시하고 조직 ID와 전용 키 매핑을 함께 뺀다. 이 배포의 exit 20은 `better-auth` 복귀일 수 있다. 실제 중단 확인 전에는 회수 완료로 처리하지 않는다. |
| exit 21·pending·receipt 누락 | §9.3에 따라 증거를 대조하고 복구 대상을 확정한다. 일괄 재시도·스냅샷 임의 복사·모드 삭제를 금지한다.                                                                                                                                                           |

중단 회수는 실제 `disabled`와 차단을 확인한 뒤 현재 배포에 맞춰 운영자 설정을 다시 승인한다.
§10.1의 `auth-cutover`를 `abort`로 새로 점검하고 같은 조건의 확인값으로 적용한 다음 네 가지 회수 건수가
모두 0인지 확인한다. 기존 전환 확인값을 재사용하지 않는다. 계정·MFA 버전·사용한 OTP·역할·감사와
이전용 키는 보존한다. 원인 해결 후 다시 `cutover`부터 검증한다. DB 백업 복원으로 로그인 상태를 되살리지 않는다.

초대 메일은 [Console 초대 메일 계약](../../docs/architecture/11-content-i18n-assets-runtime-architecture.md#console-관리자-초대-메일)에
따라 별도 승인 후 운영 HTTPS Console에서만 활성화한다. 호스트가 Instance Principal로 Vault를 읽고
Console은 전용 OCI 사용자의 서명 키로 제출한다. [Instance Principal 인증](https://docs.oracle.com/en-us/iaas/tools/python/latest/api/signing.html)은
인스턴스 메타데이터에 의존하므로 컨테이너에서는 사용하지 않는다. 두 앱의 IMDS 차단을 유지한다.

- §9.2.3의 절차로 기존 `runtime_secret_ocids`를 보존하고 초대 전용 Secret OCID 한 건만 추가한다.
  [호스트 권한](../../infra/oci/iam.tf) 변경 계획에서 해당 Secret의 `read secret-bundles` 추가만 확인한다.
  Web 메일 비밀을 복사하거나 GitHub에 Vault 권한을 부여하지 않는다.
- `console-runtime-public.env`의 `CONSOLE_INVITATION_EMAIL_ENABLED=true`와
  [비밀 매핑](console-runtime-secrets.env.example)의 `CONSOLE_INVITATION_EMAIL_JSON`을 함께 적용한다.
  비활성화 시 플래그를 끄고 매핑을 뺀다. 기존 인증·MFA 설정은 유지한다.
- §9.2.5의 호스트 파일 대조 후 보호된 임시 파일에서 설정 생성을 확인한다. 이때 메일을 보내지 않는다.
  발신 주소·리전·OCID·지문과 PEM의 형식만 검사한다. 키 일치와 제출 권한은 별도로 확인한다.

### 9.2.5. 운영 준비와 승인 순서

[#507](https://github.com/goldmayo/oioi-bwg/issues/507)은 준비 절차를 다룬다. 실제 실행은 별도 승인한다.
계정·주소·설정값·해시·DB 출력은 보호된 환경에서만 대조한다. 이슈에는 승인 참조, 소스 커밋,
검사 시각, 건수와 판정만 남긴다.

| 담당          | 사전에 모아 둘 항목                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 서비스 책임자 | 점검 시간대와 중단 결정자, 운영자와 최초 슈퍼관리자, 기존 관리자별 유지·제외·위임 역할, Rust Operator 사용자, 실수신 담당자                       |
| 운영 담당자   | 서로 다른 개인 SSH 계정과 녹화 없는 터미널, 독립적인 본인 확인 수단, 백업·복원 담당자, Vault와 메일 발신 권한, 중단 후보와 복구 연락망            |
| 승인자        | 운영 조회·백업, DB 적용과 권한 보정, 호스트 설치, 키 공급·교체, 계정 이전·세션 회수, 단계별 Promotion, 실발송의 대상과 승인 범위를 각각 구분한다. |

승인된 소스에서 §10의 `pnpm build:console-operator`를 한 번 실행한다. 로컬
`.local/console-operator/provenance.json`의 `migrations`와 `hostHashes`는 비교할 원본이다.
빌드만으로 운영 DB 일치나 설치 완료를 판정하지 않는다.

#### DB 이력과 복원

1. 승인된 읽기 전용 연결에서 대상 DB와 PostgreSQL 17을 확인한다. 아래 결과를 `migrations`와
   순서대로 대조한다. 현재 이력이 연속된 앞부분과 일치할 때만 남은 SQL을 검토한다.
   마지막 시각이 맞아도 누락·중복·해시 불일치·미등록 이력이 있으면 중단한다.

   ```sql
   SELECT created_at, hash FROM drizzle.__drizzle_migrations ORDER BY id;
   ```

2. [기존 백업 절차](../../docs/architecture/12-deployment-migration-runbook.md#18-backup--restore)를
   따라 변경 전 덤프 시각·체크섬·업로드와 목록을 확인한다. 승인된 빈 격리 PostgreSQL 17에
   실제 복원하고 소유권·권한을 별도 재구성한다. 이력·스키마·제약과 계정·자격·MFA·Operator 건수를
   동일 시점 기준으로 대조하고 소요 시간과 복구 가능 시점을 기록한다. 외부 발송·작업자를 차단하고
   복원본은 보관 정책에 따라 처리한다. 복원 검증에 실패하면 진행하지 않는다.
3. `0015_home_carousel` 다음은 `0016_console_auth`, `0017_console_auth_transfer`,
   `0018_console_admin_access`, `0019_console_admin_recovery`, `0020_operator_console_session` 순이다.
   승인된 미적용분만 별도 migrator로 처리한다. 로컬 도구의 운영 제한을 유지한다.
   적용 후 이력 전체 일치, 조직·세션 FK, 승인 제약·인덱스와 앱 권한을 재검증한다.
4. [앱 역할 기준](../../scripts/configure-postgres-runtime-roles.ts)에서 아래 세 테이블은 조회·추가만
   허용한다. 기본 권한이 신규 테이블에 수정·삭제까지 부여할 수 있다. 별도 승인으로 필요한 권한만
   보정하고 아래 결과가 모두 참인지 확인한다. 역할 초기화 스크립트를 일괄 재실행하지 않는다.

   ```sql
   SELECT relation,
          has_table_privilege('oioi_app', relation, 'SELECT') AND
          has_table_privilege('oioi_app', relation, 'INSERT') AND
          NOT has_any_column_privilege('oioi_app', relation, 'UPDATE') AND
          NOT has_table_privilege('oioi_app', relation, 'DELETE,TRUNCATE') AS ok
   FROM (VALUES ('public.console_auth_transfer'), ('public.console_admin_registration'),
                ('public.console_admin_event')) AS audit(relation);
   ```

   앱 역할의 소유자·migrator 상속, 특권 속성, 스키마 생성 및 이력 변경 권한도 거부해야 한다.
   실제 DB 복구는 쓰기를 멈추고 백업 이후 변경·회수 이력을 대조한 뒤 별도 승인한다.
   복원 후 세션과 승인 상태를 재검증하고 §9.2.4의 중단 회수 전에는 접근을 열지 않는다.

#### 호스트와 Vault

- 배포 잠금과 보호 경로를 확인하고 현행 파일을 백업한다. `hostHashes` 중 `deploy-release.sh`,
  `paired-release.py`, `materialize-runtime-env.py`는 배포 도구다. `console-operator.py`,
  `console-recipient.py`와 `bundleSha256`의 번들은 §10에서 별도로 설치한다. 설치 파일의 실제 SHA-256,
  소유권·권한과 후보 `buildSourceSha`를 대조한다. `preflight-host.sh`와 대상 이미지의 Node·ARM64
  Argon2 로드, Linux 개인 터미널 연결을 확인한다. 하나라도 다르면 중단한다.
- Web 인증 키와 Console MFA 키는 보존한다. 새 Console JWT 서명 키는 **첫 중단 배포**부터 적용한다.
  이전 대상 키는 별도 32바이트 표준 Base64로 한 번 준비한다. §10.1 임시 파일과 전환 시 Vault
  `CURRENT` 문자열의 개행 제외 SHA-256이 승인된 `targetKeySha256`과 같은지 보호 환경에서 대조한다.
  값과 해시를 출력하지 않는다. 버전 변경 시 다시 대조한다. 불일치하면 전환하지 않는다.
- §9.2.3과 같이 승인된 전용 Secret에만 읽기 권한을 추가한다. 모드별로 root 전용 임시 파일에서
  두 앱의 설정 생성을 확인하고 즉시 정리한다. Web에 Console 설정을 공급하지 않는다.
  설치와 자격 설정이 끝나면 §9.2.4 순서로 진행한다.

#### 초대 메일 수용

1. 기존 `no-reply` 주소가 [승인된 발신자](https://docs.oracle.com/en-us/iaas/Content/Email/Reference/gettingstarted_topic-Create_an_approved_sender.htm)인지
   등록 리전과 구획을 대조한다. 전용 사용자에게 해당 구획의 발송에 필요한 권한만 있으면 주소를 재사용한다.
   [등록한 공개키의 지문](https://docs.oracle.com/en-us/iaas/Content/API/Concepts/apisigningkey.htm)과
   전용 서명 키의 일치 여부, [발송 어댑터](../../packages/server/src/email/console-admin-invitation.ts)가
   지원하는 리전과 HTTPS Console 주소를 확인한다. 불일치하면 활성화를 보류한다.
2. 승인 전에는 발송을 끄고 전용 매핑을 생략한다. §9.2.4 설정을 승인된 정상 Promotion으로 적용한 뒤
   실발송·계정 등록 승인을 별도로 확인한다. 기존 계정과 겹치지 않는 담당자 소유 수신함 하나에
   최소 권한의 초대 한 건으로 제한한다.
3. 제출 결과·실수신·정상 도메인·수락·MFA 로그인·권한 제한과 사용한 링크 거절을 확인한다.
   결과가 불명확하면 자동 재전송하지 않는다. 승인 후 재발송했다면 이전 링크 거절도 확인한다.
   실패 시 남은 초대를 취소하고 발송을 중지한다. 검증용 역할과 세션을 정리하고 실수신 근거로
   [#498](https://github.com/goldmayo/oioi-bwg/issues/498)을 갱신한다.

### 9.3. 첫 배포와 실패 복구의 구분

최신 후보 성공, DB 준비, 유지보수 접근 제한과 구체적인 실패/중단 복구안이 갖춰진 뒤 첫 배포 실행 범위를 승인한다.
현재 Caddy에는 maintenance가 없으므로 기존 preview block을 보존한 503 전환·`caddy validate`·reload·복원안을
실제 파일 기준으로 먼저 검토한다. Console 외부 route/DNS는 추가하지 않는다. workflow 차단 해제는 별도 코드 변경이다.
정상 배포는 승인된 Promotion 경로를 사용하며 검증용 #142를 병합하거나 SSH 직접 배포로 대체하지 않는다.
활성화 전 별도 rehearsal이 필요하면 격리 범위·candidate 출처·state/receipt 처리·복구 절차를 승인안에 포함한다.

| 실패 시점                         | 보존/복구와 재개 조건                                                                                                                                                                                                                                |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| asset 설치 실패, app 정상         | 새 배포 금지. root backup을 별도 보호 경로에 풀고 기존 Compose·네 script·sudoers·metric unit을 검토해 원래 경로에 원래 파일 mode로 복원. 기존 설정/env/current 및 root 디렉터리 보호·IMDS guard 유지. visudo/daemon-reload와 기존 app health/ID 확인 |
| 첫 후보 사전 검사 실패            | app을 정지하기 전이므로 기존 Web/env/current 무변경을 확인. 원인만 수정하고 후보/기준을 다시 검증                                                                                                                                                    |
| 첫 app 전환 실패·exit 20          | helper가 web/console을 stop하고 legacy-host의 Compose/config + 기존 current/app.env로 app 복구. 양쪽 새 서비스 중지·Web readiness·외부 접근 제한·IMDS를 확인한 뒤 재개 판단                                                                          |
| paired 후보 실패·exit 20          | 직전 snapshot의 두 env/Compose/설정/digest pair 복원과 두 앱 smoke 확인. 새로운 성공 receipt를 만들지 않음                                                                                                                                           |
| exit 21·중단·pending 잔존         | maintenance 유지. current/previous/pending·snapshot·실제 실행 image를 읽고 복구 대상을 확정. 최초 전환이면 legacy app, 정상 pair가 있으면 그 pair를 명시적으로 복구/검증한 뒤 pending 정리. pending만 지우거나 배포 재시도 금지                      |
| host 성공 후 CI receipt 저장 실패 | VM current-pair를 지우거나 baseline=null을 강제 적용하지 않음. 해당 성공 실행의 검증 가능한 증거 복원·receipt 처리부터 검토                                                                                                                          |

실제 첫 전환·rollback·중단 수동 복구는 아직 미검증이다. 적용 전에는 해당 snapshot의 경로·digest·env를 대조한
실행 명령과 복구 완료 판정을 확정한다. OCI API/agent 오류 원문·runtime env·Secret은 CI/공개 기록으로 보내지 않는다.
실제 두 앱의 container ID/StartedAt·health/readiness·IMDS 차단/host 양성 대조와 재시작 지속성까지 확인한 뒤 B2를 완료한다.

## 10. Console 운영자 CLI (P06-D)

공통 계약은 [P06 계획 §6](https://github.com/goldmayo/oioi-bwg/blob/e93ae610169e4ce0e9b7f1a75a9a02cbf179d46f/docs/migration/implementation/console-guide-editor/P06-PLAN.md#6-https등록운영자-경계)과
[AUTH-009](../../docs/domain/DOMAIN_SPECIFICATION.md#auth-009-console-mfa-등록과-회수)를 따른다.
기존 `pnpm console:mfa`는 로컬 Compose 전용으로 유지한다.
운영 경로는 개인 SSH 운영자가 검토한 요청을 sudo로 실행하며 배포·HTTP 경로에 연결하지 않는다.
실제 설치·실물 MFA 회수/재등록·HTTPS 복구 증거는 [P06-D 결과](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/P06-D1-RESULT.md)를 따른다.

2026-10-26 UUID 전환 이후 account-id는 UUIDv7 문자열이며 version은 정수다. 구버전 bundle과 이전
release에 봉인한 설정을 그대로 재사용하지 않고 아래 source 대조·설치·봉인 절차를 수행한다.
UUID 전환으로 지정한 관리자 한 명의 일회성 재등록은 [#264의 SSH 실행 기록](https://github.com/goldmayo/oioi-bwg/pull/264)을
따른다. 이 경로는 현재 이미지·DB 인스턴스·UUID·version을 고정하고 기존 credential/MFA 서비스를 호출하며,
공개 HTTP 등록은 계속 닫혀 있다. 일반 회수·권한 변경 CLI의 설치·보호 계약을 대체하지 않는다.

1. 검토한 source에서 `pnpm build:console-operator`를 실행한다.
   `.local/console-operator/`의 bundle과 provenance를 함께 검토한다. provenance의 서버 소스는
   candidate의 Console `buildSourceSha`에 있는 서비스·스키마와 대조한다. 차이가 있으면 설치하지 않는다.
2. 개인 운영자가 launcher를 root 소유의 `/usr/local/lib/oioibawige/console-operator.py`(0755),
   bundle을 같은 디렉터리의 `console-operator.cjs`(0600)로 설치한다. 부모는 root 소유·그룹/기타 쓰기 금지다.
   일반 host installer·ocarun sudoers·배포 workflow에는 이 설치나 실행을 추가하지 않는다.
3. Console 외부 HTTP/HTTPS가 모두 403이고 등록 flag가 false인 상태에서 아래 값을 직접 대조해
   `/etc/oioibawige/console-operator.json`을 root:root 0600으로 작성한다. 운영 DB 자격 증명은 넣지 않는다.
   machine ID 원문은 기록하지 않고 SHA-256만 보관한다. Caddy 값은 admin API의 전체 JSON을
   Python `json.dumps(value, sort_keys=True, separators=(',', ':'))`로 직렬화한 SHA-256이다.
   공개 접근이 닫힌 설정임을 확인한 뒤 해당 hash를 승인한다. 컨테이너·배포·DB 재시작·Caddy 변경 시 다시 대조한다.

   ```json
   {
     "operatorUid": 1002,
     "machineIdSha256": "<해당 VM machine-id를 strip한 SHA-256>",
     "containerId": "<현재 Console의 64자리 ID>",
     "image": "<현재 Console repository>@sha256:<digest>",
     "databaseStartedAt": "<READ ONLY 조회한 postmaster epoch, 소수점 6자리>",
     "bundleSha256": "<검토한 bundle SHA-256>",
     "releaseId": "<current-pair candidate identity>",
     "caddyConfigSha256": "<승인한 전체 닫힌 Caddy 설정 SHA-256>"
   }
   ```

4. 개인 운영자가 소유한 0600 일반 파일에 요청을 준비한다. hardlink·symlink는 거부한다.
   사유에는 secret을 넣지 않는다. `approvalReference`는 승인자와 승인 내용을 확인할 수 있는 변경 기록을 가리킨다.
   계정 ID와 현재 version을 먼저 READ ONLY로 대조하고 `--expected-version`에 명시한다.

   ```json
   {
     "args": [
       "mfa-reset",
       "--account-id",
       "019a0170-0000-7000-8000-000000000001",
       "--expected-version",
       "3",
       "--apply"
     ],
     "approvalReference": "P06-D/approved-change-id",
     "reason": "승인된 MFA 회수와 재등록 검증"
   }
   ```

   `account-access`는 같은 인자에 `--expected-role`, `--expected-status`, `--role`, `--status`를 추가한다.
   위 예시의 계정·version은 실행 지시가 아니다. 모든 기대값은 실제 승인 대상으로 치환한다.

5. 개인 운영자의 sudo로 다음 고정 entry point를 호출한다.

   ```sh
   sudo python3 -I -B /usr/local/lib/oioibawige/console-operator.py --request /절대/요청.json --apply
   ```

실행은 기존 deployment lock을 공유하고 현재 release·건강한 non-root Console·loopback binding·등록 닫힘을
검사한다. pin한 컨테이너 안에서만 기존 app DB 자격 증명을 사용한다. DB명·role·PostgreSQL 17·재시작 시각·
비소유자/비특권 역할을 확인한 뒤 기존 service의 version 조건부 transaction을 실행한다.
배포 계정 `ocarun`과 root 직접 호출은 거부한다. 이 도구를 위한 새 sudo/docker 권한을 부여하지 않는다.

`/var/lib/oioi-console-operator`(root 0700)의 0600 attempt/result에는 개인 UID·UTC·승인 참조·요청 hash가 남는다.
attempt에 사유·변경 인자를 기록하고 파일과 디렉터리를 fsync한 뒤 mutation한다. 같은 요청은 재실행할 수 없다.
`OUTCOME_UNCERTAIN`이나 result 부재는 실패 확정이 아니다. Console을 닫은 채 DB version과 감사 기록을
READ ONLY로 대조해 실제 결과를 판단한다. 요청 내용을 바꾸어 자동 재시도하거나 version을 되돌리지 않는다.
MFA reset은 암호문을 폐기하므로 새 등록이 필요하다. 이전 JWT 401·실제 OTP 재등록·새 로그인·등록 재차단·
관리 CRUD 검증을 마친 뒤 공개 접근을 복원한다. 설치/호출 자체가 D 완료를 뜻하지 않는다.

### 10.1. P12 인증 관리 명령

[#504](https://github.com/goldmayo/oioi-bwg/issues/504)는 위 개인 운영자의 실행 절차와 배포 잠금,
호스트·컨테이너·DB 식별, 외부 접근 차단 및 감사 파일을 재사용한다. 운영 설치와 실제 계정 처리는
별도 승인한다. 로컬 명령의 DB 제한은 유지한다. 신규 명령은 외부 접근을 닫고 `disabled` 배포를
확인한 상태에서만 실행한다. 이때 수락 화면도 차단된다. 발급 전에 [#505](https://github.com/goldmayo/oioi-bwg/issues/505)의
격리 수락·복구 절차와 유효 시간 내 전달 가능 여부를 확인한다. 검증되지 않으면 발급을 중단한다.

1. §10의 검토·설치 대상은 같은 소스의 launcher와 bundle이다. 작업자는 컨테이너의
   `/app/node_modules/.pnpm/node_modules/argon2`를 사용한다. 실제 대상 이미지에서 네이티브 모듈 로드와
   지정 계정의 실행 권한을 점검한다. 설치·키 공급을 CI나 배포 계정에서 수행하지 않는다.
2. 기존 요청의 `args`를 아래 `action` 하나로 교체하고 `approvalReference`와 `reason`을 유지한다.
   개인 소유 0600 JSON은 8 KiB 이하다. 승인 참조와 사유는 감사에 남으므로 비밀을 넣지 않는다.
3. 승인자가 §10의 root 설정에 `access` 객체를 추가한다. 조직 UUIDv7 `organizationId`,
   검토한 요청 파일 **원문 바이트**의 `requestSha256`, 이전 대상 키의 표준 Base64 문자열에서
   끝 개행을 제외한 `targetKeySha256`만 넣는다. 해시는 소문자 64자리다. 점검과 적용은 별개로
   승인한다. 이 객체가 있으면 기존 명령은 거부하고 없으면 신규 명령을 거부한다.
4. 최초 등록·복구·역할 준비·이전에만 승인된 별도 키를 `/etc/oioibawige/console-operator-target.key`에
   root 소유 0600 단일 일반 파일로 일시 공급한다. DB 자격과 기존 MFA 키는 대상 컨테이너에서만
   읽는다. 등록 상태 조회와 전체 회수에는 키 파일이 필요 없다. 종료 후 임시 키 파일과 승인 설정을 회수하고
   전환 시 동일한 대상 키를 Vault에서 공급한다.

| action.command                    | 점검과 적용                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bootstrap-status`                | `apply: false`. 승인한 조직의 최초 등록 기록과 현재 멤버십을 대조한다.                                                                                                                                                                                                                                                                                      |
| `first-super`                     | `apply: true`. 비공개 터미널에서 신규 주소를 두 번 입력하고 기존 관리자의 이메일·비밀번호·TOTP를 확인한다.                                                                                                                                                                                                                                                  |
| `accept-first`, `accept-recovery` | `apply: true`, 본인 전용 `recipientUid`, 해당 링크 토큰의 첫 점 앞 UUIDv7인 `grantId`만 승인한다. 링크 전체나 서명을 요청에 넣지 않는다.                                                                                                                                                                                                                    |
| `prepare-role`                    | `apply: true`, `recipientUid`, `role`, `permission`으로 위임 역할 하나를 만든다. 예를 들어 `editor`에 `{"HomeCarousel":["read","update"]}`를 부여한다.                                                                                                                                                                                                      |
| `admin-recovery`                  | 사전 본인 확인과 증빙 확보 후 `apply: true`, `identityVerified: true`, `accountId`, `expectedVersion`, 증빙 UUIDv7 `requestId`를 준다. 대상 UUID를 터미널에서 재확인한다.                                                                                                                                                                                   |
| `admin-transfer`                  | [배정표](../../docs/guide/LOCAL-DEVELOPMENT.md#console-관리자-계정-이전-점검과-실행)를 `plan`으로 넣고 `apply: false`로 점검한다. [최초 본인 지정](../../docs/architecture/06-server-data-access-architecture.md#solo-registration)은 한 명만 별도로 점검한다. 명단 대조 후 같은 계획에 `apply: true`, 점검 결과의 `confirm`을 넣고 운영자 인증을 진행한다. |
| `auth-cutover`                    | `mode`는 `cutover` 또는 `abort`다. `apply: false`로 점검하고 전체 조직 회수 범위와 건수를 대조한다. 적용 요청에는 `apply: true`, `allConsole: true`, 같은 모드에서 받은 `confirm`이 모두 필요하다.                                                                                                                                                          |

점검은 §10의 고정 호출에서 `--apply`를 `--check`로 바꾼다. 실제 변경에는 요청의 적용 표시와
launcher의 `--apply`가 모두 필요하다. 점검은 반복 가능하며 적용 요청은 한 번만 접수한다.
승인 파일을 바꿔 재실행하기 전에 불확실한 결과나 부분 이전 건을 대조한다.

발급 성공 시 `linkFile`은 실행자 소유의 전용 디렉터리 아래 0600 파일 경로다. 본인에게 안전하게
전달한 직후 파일과 빈 디렉터리를 폐기한다. 링크는 자동 발송되지 않는다. 발급 후 전달 실패도
이미 승인 상태가 바뀌었을 수 있으므로 재발급 전에 감사 기록을 확인한다. 등록·복구 승인 만료는
파일을 자동 삭제하지 않는다. 공유 터미널·입력 녹화 환경을 사용하지 않는다.

#### 격리 등록과 마지막 슈퍼관리자 복구 (#505)

1. 승인 전에 개인 SSH 계정 두 개와 별도의 보안 전달 경로를 확인한다. 운영자와 수락자의 UID는
   서로 다르고 1000 이상이어야 한다. 수락자에게 sudo·Docker 권한을 주지 않는다. 같은 릴리스의
   `console-recipient.py`를 검토해 `/usr/local/lib/oioibawige/console-recipient.py`에 root 소유
   0755 단일 일반 파일로 설치한다. 상위 디렉터리는 root 소유이고 다른 사용자는 쓸 수 없어야 한다.
   개인 계정이나 녹화 없는 전용 TTY가 없으면 중단한다. 외부 접근과 일반 등록 화면은 계속 닫아 둔다.
2. `bootstrap-status`로 확인한다. `new`는 조직 없음, `pending`은 조직만 있고 최초 등록과 멤버가 없는
   상태다. 승인한 조직 ID를 먼저 대조한다. 신규면 `first-super`로 발급하고, 대기 중이면 기존 전달
   이력과 만료부터 확인한다. 재발급하면 이전 링크는 폐기된다. `registered`는 기존 계정을 유지하고
   필요할 때만 복구한다. `inconsistent`는 중단하고 등록·권한 이력을 대조한다.
3. 최초 등록은 `accept-first`로 진행한다. 마지막 슈퍼의 인증기 분실은 등록된 독립 연락처와
   기존 계정·조직·MFA 버전을 대조하고 승인 근거를 남긴 뒤 `admin-recovery` → `accept-recovery`로
   진행한다. 현재 비밀번호도 분실했다면 중단한다. 본인 확인을 대체하는 비밀번호 초기화는 제공하지 않는다.
4. 운영자가 수락 명령을 실행하고 표준 오류에 표시된 일회용 소켓 경로만 본인에게 전달한다.
   본인은 같은 호스트의 개인 터미널에서 다음 명령을 실행한다. 실제 출력 경로로 바꿔 쓴다.

   ```sh
   python3 -I -B /usr/local/lib/oioibawige/console-recipient.py --connect /run/console-recipient-XXXXXXXX/peer
   ```

   작업 종류와 승인 UUID를 확인하고 비공개 입력란에 전체 링크, 신규 또는 현재 비밀번호를 입력한다.
   새 인증기에 표시된 등록 키를 넣고 6자리 코드를 제출한다. 연결 대기부터 완료까지 5분 이내이며
   발급 시각 기준 최초 24시간·복구 10분의 만료도 적용한다. 복구 키를 한 번 조회하면 다시 볼 수 없다.
   중단·만료·결과 불명 시 감사와 상태부터 대조하고 필요한 경우 새 승인으로 재발급한다.

5. `registered`를 다시 확인한다. 최초 등록 후 위임 역할이 필요하면 `prepare-role`을 별도 승인해
   같은 방식으로 연결한다. 슈퍼관리자가 권한을 읽고 역할 이름을 다시 입력한 뒤 이메일·비밀번호와
   다음 TOTP로 인증한다. 반환된 `roleId`와 역할 이름을 배정표에 함께 기록해 `admin-transfer`를
   `--check`로 점검한다. 복구 시에는 기존 계정과 역할이 유지되고 기존 세션과 이전 인증기가 거절되며
   새 인증기로 로그인되는지 전환 검증에서 확인한다. 실제 이전·공개 재개는 별도 승인한다.

## 11. P08 Runner 설치와 시작 분리

2026-10-31 현재 기본 경로는 관리자 로컬 분석·Console JSON 등록이다. 연결 해제/회수는 [§11.5](#115-로컬-json-등록-전환과-vm-실행-구성-회수--2026-10-31)를 따른다. 아래 설치·연결 기록을 자동 재설치/기동 근거로 사용하지 않는다.

실제 VM 적용은 별도 승인 후 수행한다. `install-waveform-runner.py`는 root 보호 staging에서만 실행한다.
성공한 Verify의 `waveform-runner-arm64` artifact에서 `verified-commit.txt`·`verified-tree.txt`·SHA256SUMS를
대조한 binary와 같은 승인 source의 `ops/oci` 파일을 준비한다. 전체 staging 상위 경로도 root 소유·쓰기 금지여야 한다.
installer는 ARM64 ELF·checksum을 확인하고 `/usr/local/lib/oioi-waveform-runner/`에 runner/준비/토큰/egress 도구,
`/etc/systemd/system/oioi-waveform-runner.service`에 unit과 `/etc/tmpfiles.d/oioi-waveform.conf`를 설치하며 `oioi-waveform-console` 그룹을 생성한다.
예: `sudo python3 -I -B /root/p08-stage/ops/oci/install-waveform-runner.py --install /root/p08-stage/runner <검증한-SHA256>`.
이 명령은 파일별 원자 교체와 daemon-reload까지만 한다. 서비스 enable/start, Secret 조회, 네트워크 생성은 하지 않는다.
기존 서비스는 inactive/failed 및 disabled 상태여야 하고, Runner host 잠금이 있으면 실패한다. 기존 파일은
자동 backup하지 않으므로 upgrade 전 보호된 복구 사본을 준비한다. 중간 설치 실패 후에는 같은 검증 source로
재실행을 완료하고 unit/파일 검사를 마치기 전 시작하지 않는다. 기존 비보호 경로는 자동 수정하지 않는다.

시작 전 `/etc/oioibawige/waveform-runner.json`(root 0600)에 `queueId`, `endpoint`, `consolePort`,
`socketGroup`(위 전용 그룹 GID), `image`(검증한 local sha256 image ID), `approvedVideoIds: []`를 준비한다.
같은 디렉터리의 `waveform-runner-secret.json`(root 0600)은 `{"secretId":"<기존 Vault Secret OCID>"}`만 받는다.
CLI 및 `/opt/oci-cli` 실행기/라이브러리도 root 보호 경로여야 한다. 값 자체를 명령행·문서·로그에 넣지 않는다.
Console의 동일 token/내부 API 준비·socket mount·공개 Caddy 차단과 worker image 검증을 먼저 완료한다.
현재 이 installer는 Console env/Compose를 바꾸지 않는다. 그 연결 전에는 서비스를 시작하지 않는다.

별도 승인한 시작에서 unit은 root runtime 디렉터리 → 기존 metadata 확인 → 전용 egress apply → 고정 bridge
생성(부재 확인 때만)/정합 검사 → 잔존 worker 정리 → Vault token 공급 → Runner 순서로 실행한다.
실패 단계 뒤 명령은 실행되지 않는다. 중지는 Go의 drain/정리와 ExecStopPost cleanup을 거치며 Docker 재시작은
PartOf로 연동한다. Type=exec의 active는 OCI 인증·소비 readiness 보장이 아니므로 실제 API/Queue 수용을 따로 확인한다.
실제 재부팅·종료/재전달·DNS/내부망 차단·Console DAC·허용 입력은 VM 수용 관문이다. 로컬 systemd parser와
mock 제어 명령 검증을 실제 서비스 기동으로 간주하지 않는다. 일반 app installer는 이 unit을 설치하지 않는다.

### 11.1. Console 연결과 배포 복구

2026-10-30 추가. 일반 host installer는 `compose.waveform.yml`을 배치하지만 기본 배포는 이를 사용하지 않는다.
승인 후 `deploy.conf`의 `CONSOLE_WAVEFORM_SOCKET_GID`에 `oioi-waveform-console`의 실제 숫자 GID를 설정하고,
Console public env에서 `CONSOLE_WAVEFORM_RUNNER_ENABLED=true`를 설정한다. Console secret mapping에는
`CONSOLE_WAVEFORM_RUNNER_TOKEN`으로 Runner와 **동일한 기존 Vault secret OCID**를 연결한다. 값은 직접 기록하지 않는다.
Runner flag가 꺼져 있으면 token mapping도 제거한다. 두 Auth secret과 Runner token은 달라야 한다.
`CONSOLE_WAVEFORM_GENERATION_ENABLED=false`, 빈 `CONSOLE_WAVEFORM_ALLOWED_VIDEO_IDS`, Runner의
`approvedVideoIds: []`는 실제 입력 이용 승인 전까지 유지한다. 생성 허용 시 양쪽 승인 목록을 대조한다.

첫 연결 전 승인된 `systemd-tmpfiles --create /etc/tmpfiles.d/oioi-waveform.conf`로 root 소유
`/run/oioi-waveform`을 전용 GID·0750으로 준비한다. installer 자체는 이 명령을 실행하지 않는다. 배포 preflight는 디렉터리 부재,
잘못된 소유권·그룹·mode·symlink·전용 그룹의 host 사용자 연결을 거절한다. Compose의 경로 자동 생성 방지에만
의존하지 않는다. 실제 mount는 Console에만 읽기 전용/rprivate로 추가하며 Web 구성은 보존한다.
이 준비는 VM 변경이므로 source·artifact·설정·복구 범위를 검토한 별도 승인 단계에서 수행한다.

초기 순서는 설치 산출물 및 worker image 검증 → host asset/전용 runtime 디렉터리 준비 → Caddy 내부 API 차단과
Console token/mount를 포함한 승인된 Promotion → metadata `probe-console`/DAC 확인 → 생성은 닫은 상태에서
Runner 시작·OCI Queue 수용 → 허용 입력 승인과 생성 활성화다. 검토 전 위 설정을 운영에 복사하지 않는다.
Runner 시작 시 디렉터리를 다시 검증한다. 부팅 초기 tmpfiles가 디렉터리를 복원하도록 구성하며, 호스트 재부팅 후에는 실제 생성 시점과
Console 자동 재시작/mount 복구 순서를 실제 VM에서 확인해야 한다. 코드 검증으로 이 수용을 대체하지 않는다.

배포 snapshot에는 활성 GID와 overlay를 보존한다. 실패 rollback은 이전 Console env·GID·overlay를 복원하고,
이전 snapshot에 GID가 없으면 mount 없는 상태로 복구한다. ambient GID는 이전 배포에 상속하지 않는다.
자동 rollback은 app 컨테이너/config에 한정되며 systemd·Vault CURRENT 버전·방화벽 변경을 되돌리지 않는다.
새 release 활성화 실패 시 runtime 원본 설정과 current snapshot의 차이를 확인한 뒤 재시도한다.

### 11.2. 검증한 Worker 이미지 전달

Worker는 성공한 Verify run의 `waveform-worker-arm64` artifact로 전달한다. CI가 합성 음원·획득 실패 경계·
Docker lifecycle·격리 커널 테스트를 마친 **동일 local image ID**를 save/gzip하며 재빌드하거나 OCI에 게시하지 않는다.
Runner binary artifact와 같은 run의 `verified-commit.txt`·`verified-tree.txt`를 대조한다. 전체 Verify 성공과
병합 tree 일치를 확인한 뒤 ZIP 다운로드 digest 및 내부 SHA256SUMS를 검증한다. manifest에는 secret이 없다.

별도 승인된 VM 설치에서는 보호 staging의 `worker-image.tar.gz`를 `docker load --input`으로 적재하고,
CI의 `image-id.txt`를 모든 Docker store의 적재 후 ID라고 가정하지 않는다. 2026-10-30 실제 #711 archive를
containerd store에 적재했을 때 CI의 config digest와 다른 OCI manifest digest가 `.Id`로 반환됐다.
검증한 archive의 `index.json` → manifest blob SHA-256 → `config.digest` → config blob SHA-256이
CI ID로 이어지는지 대조한다. VM의 적재 ID는 이 검증된 config/manifest ID 중 하나여야 하며 다른 ID는 거절한다.
`docker image inspect`로 arm64·고정 entrypoint/user도 확인하고 **해당 VM에서 검증된 local ID**만
Runner config의 image에 넣는다. tag를 다시 resolve하지 않으며 VM에서 도구를 재설치/재빌드하지 않는다.
load는 서비스 시작·실제 입력 분석·운영 활성화 승인을 포함하지 않는다. 공급받은 이미지를 실제 VM의
cgroup/DAC/egress 제약에서 검증한 뒤에만 허용 입력 수용을 진행한다. artifact 보존은 90일이므로 승인된
원본 ZIP·checksum·검증 run/tree 근거를 보호된 운영 보관소에도 보존한다.

### 11.3. 첫 VM 적용 승인 관문 — 2026-10-30

코드/검증 기준은 #341 → #343 → #344 병합이며 [Verify #711](https://github.com/goldmayo/oioi-bwg/actions/runs/40902045185) 전체가 성공했다.
검증 merge commit `b1d9a1a9e10ca8354e5a9e6acfe68034a7a24764`와 통합 commit
`b146bce1de9c139f88c5b7ae57377506a8ffdaf7`의 tree는 `f1edd886fe666d2495cf25b12aef9641fd87cf79`로 같다.
Runner artifact `12909908056`·Worker artifact `12910835851`의 ZIP digest와 내부 checksum을 대조했다.
이번 Worker의 config digest는 `sha256:bed4bf48fe325872606541d0ec5233e14dfc5b32ede53482234c11b107a37247`,
연결된 OCI manifest digest는 `sha256:60276ecfe9f487ffb50c18cee030e680833c394113b2cd5e3e3e553f29d82039`다.
로컬 containerd store에서 후자 ID·arm64·65532:65532·고정 entrypoint를 실제 확인했다. VM 적재 확인은 아직이다.

첫 승인 제안 범위는 검증 묶음을 root 보호 staging으로 옮기고 checksum 대조 후 Runner 파일·전용 그룹·
unit/tmpfiles 설정을 설치해 daemon-reload하며 Worker 이미지를 load하는 것이다. 설치기는 기존 unit이
active/enable이면 거절한다. 기존 설치 파일이 있으면 덮어쓰기 전에 보호 backup과 복구 범위를 추가 확인한다.
이 단계에는 Vault 조회·runtime token/config 작성·서비스 start/enable·방화벽/Queue 변경·앱 배포가 포함되지 않는다.
다음 단계의 Console host asset·Caddy·runtime 설정·Promotion과 Runner 시작은 실제 적용 범위를 다시 확정한다.
원래 사용자 지시의 운영 변경 별도 승인 조건을 유지하며, 위 제안은 아직 실행 승인이나 완료 기록이 아니다.

### 11.4. 첫 VM 설치 확인과 Console 연결 준비 — 2026-10-30

§11.3의 첫 설치 범위를 사용자가 승인하고 VM에서 실행한 출력을 제공했다. 묶음 내부 checksum 전부 성공,
`waveform_runner_assets_installed`의 started=false, Worker manifest ID
`sha256:60276ecfe9f487ffb50c18cee030e680833c394113b2cd5e3e3e553f29d82039` 적재·검증,
전용 그룹 `oioi-waveform-console` GID **986**, 서비스 inactive/disabled를 확인했다.
Runner 파일 root:root 0755, unit/tmpfiles root:root 0644다. 이것은 OCI 통신·분석 성공이나 앱 배포 완료가 아니다.

후속 읽기 조회의 현재 app source는 `5bed878e03edf05b00ce335059c361f7f46810cb`다.
기본 Compose는 저장소와 동일하다. Console 소켓 overlay와 배포 helper 3개, Console용 metadata probe를
검증 source로 연결해야 한다. Caddy main은 `/etc/caddy/p06-c/active.caddy`와 기존 Web 조각을 import한다.
기존 공개 상태를 보존하며 active 조각의 `console_upstream` 내부에 Runner API 차단만 추가하고 validate/reload한다.
저장소의 기본 closed403 조각 전체를 운영 active 파일에 덮어쓰지 않는다.

사용자가 후속 Console 연결 준비를 지시했다. 먼저 확인된 GID·image와 기존 Queue/Secret OCID로 root 0600
Runner 설정을 준비하며 `approvedVideoIds: []`를 유지한다. config 작성은 Vault 값 조회가 아니다.
다음 host source 설정에는 Console Runner 연결을 지정하되 generation=false·빈 허용 목록을 유지한다.
현재 app runtime env와 과거 pair snapshot은 직접 편집하지 않고 별도 Promotion이 새 runtime env를 공급한다.
Caddy/host 준비 결과와 검증 candidate를 대조한 뒤 배포·서비스 시작 범위를 확정한다. 아직 후속 설정 적용,
Caddy reload, Vault 조회, 새 Promotion, Runner 시작을 수행했다는 증거는 없다.

### 11.5. 로컬 JSON 등록 전환과 VM 실행 구성 회수 — 2026-10-31

로컬 생성/등록 사용법은 [로컬 개발 안내](../../docs/guide/LOCAL-DEVELOPMENT.md#로컬-파형-json-생성관리자-등록-2026-10-31), 현재 계약·보존 범위는 [DESIGN §6.5](https://github.com/goldmayo/oioi-bwg/blob/1befc0ef3a5cd5d8a4264868e39ce2f0701a2914/docs/migration/implementation/console-guide-editor/DESIGN.md#65-로컬-분석json-등록-2026-10-31-개정)가 소유한다. 실제 변경 source/artifact·승인·hash·수용 결과는 [Promotion #360](https://github.com/goldmayo/oioi-bwg/pull/360) 본문에 둔다.

전환 순서는 deployment lock 안에서 root 전용 설정 백업 → Runner/생성 flag false·빈 영상 목록·socket GID 해제·Runner token 매핑 제거 → 정상 Promotion → 새 pair healthy/ready·Console mount/GID 없음·관리자 JSON 등록/Job/알림 확인 → 전용 VM 구성 회수다. 현재 앱 env와 과거 pair snapshot을 직접 수정하지 않는다. root 설정 변경은 다음 정상 배포가 적용한다.

회수 전 실제 배포 candidate/source tree, live flag, 무 mount/GID, Runner inactive/disabled, worker/image 참조·전용 network 사용 부재, asset의 root 보호와 전용 그룹의 host 사용자 미사용을 확인한다. 준비 백업과 비교해 파형 관련 키 외 공통 public/secret 매핑이 동일해야 한다. 계획 확인을 기본으로 하고 승인된 적용만 수행한다. unit/tmpfiles·실행기/설정·overlay는 보호된 백업으로 회수하고 runtime socket/token·전용 network/nft table·해당 worker image만 제거한다. 공유 metadata guard와 양 앱의 실제 차단을 다시 확인한다. 전역 Docker prune·공통 Caddy/OCI CLI/Logging/FCM 제거·DB 이력 삭제는 하지 않는다.

공통 알림의 테이블/dispatcher·재시도·기기 등록·알림함·foreground/background 전달과 Queue/Runner/Worker 소스·OCI Queue/IAM/Vault Secret은 보존한다. VM 실행 구성 회수는 OCI 자원 폐기가 아니며 `waveform_queue_enabled=false`로 바꾸지 않는다. Queue/DLQ의 잔여와 DB terminal은 별도로 대조한다.

구 Runner 연결 snapshot으로 되돌리려면 전용 asset·그룹·network·검증 image의 복원이 선행돼야 한다. 회수 백업과 검증 archive/source를 보호해 보관하며 자동 app rollback이 host 구성까지 복원한다고 가정하지 않는다. 새 JSON 등록 release 이후의 무 mount pair는 기존 B2 복구 절차를 따른다. 설치·삭제·복구는 각각 승인한 VM 범위에서만 수행한다.
