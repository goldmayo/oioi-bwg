import base64
import hashlib
import json
import runpy
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
SECRET = 'fixture-console-private-secret-32-characters'
ROTATED = 'fixture-rotated-auth-secret-32-characters'
BETTER_AUTH = base64.b64encode(bytes(range(32))).decode()


def digest(c): return 'sha256:' + c * 64


def identity(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def candidate(source='a', web='b', console='c', baseline=None):
    return dict(prNumber=142, sourceSha=source * 40, sourceTree='d' * 40, runId=17, runAttempt=1,
                buildConfigHash='e' * 64, baseline=baseline, images={app: dict(
                    repository='registry.test/namespace/' + app, digest=digest(value),
                    buildSourceSha=source * 40, origin='built') for app, value in [('web', web), ('console', console)]})


class PairedDeployTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='paired-deploy-')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.runtime, self.config, self.bin = [self.root / name for name in ('runtime', 'config', 'bin')]
        for path in (self.runtime / 'deploy', self.config, self.bin): path.mkdir(parents=True)
        self.state = self.runtime / 'deploy'
        self.file = self.runtime / 'compose.yml'
        self.file.write_text((ROOT / 'ops/oci/compose.yml').read_text())
        self.overlay = self.file.with_name('compose.waveform.yml')
        self.overlay.write_text((ROOT / 'ops/oci/compose.waveform.yml').read_text())
        self.configuration = '''IMAGE_REPOSITORY=registry.test/namespace/web
CONSOLE_IMAGE_REPOSITORY=registry.test/namespace/console
POSTGRES_NETWORK=fixture-network
DATABASE_HOST=postgres
DATABASE_PORT=5432
DATABASE_NAME=fixture
DATABASE_USER=oioi_app
APP_BIND_ADDRESS=127.0.0.1
APP_PORT=3000
CONSOLE_PORT=3001
SMOKE_PATHS="/ /api/auth/session"
CONSOLE_SMOKE_PATHS="/admin-login"
REQUIRED_RUNTIME_KEYS="DATABASE_URL AUTH_SECRET"
'''
        (self.config / 'deploy.conf').write_text(self.configuration)
        (self.config / 'runtime-public.env').write_text('AUTH_TRUST_HOST=true\n')
        (self.config / 'runtime-secrets.env').write_text('DB_APP_PASSWORD=ocid1.vaultsecret.test.db\nAUTH_SECRET=ocid1.vaultsecret.test.web\n')
        (self.config / 'console-runtime-public.env').write_text('CONSOLE_ORIGIN=http://127.0.0.1:3001\nR2_ENDPOINT=https://account.r2.cloudflarestorage.com\nR2_BUCKET=fixture-albums\nASSETS_PUBLIC_BASE_URL=https://assets.example.test\n')
        (self.config / 'console-runtime-secrets.env').write_text('DB_APP_PASSWORD=ocid1.vaultsecret.test.db\nCONSOLE_AUTH_SECRET=ocid1.vaultsecret.test.auth\nCONSOLE_MFA_ENCRYPTION_KEY=ocid1.vaultsecret.test.mfa\nR2_ACCESS_KEY_ID=ocid1.vaultsecret.test.r2id\nR2_SECRET_ACCESS_KEY=ocid1.vaultsecret.test.r2secret\n')
        (self.bin / 'oci').write_text('''#!/usr/bin/python3
import base64,os,sys
if os.environ.get('MOCK_VAULT_FAIL'): print(''' + repr(SECRET) + ''', file=sys.stderr); sys.exit(1)
key=sys.argv[sys.argv.index('--secret-id')+1].rsplit('.',1)[-1]
values=dict(db='fixture-password',web=os.environ.get('MOCK_WEB_AUTH','fixture-web-secret'),auth=''' + repr(SECRET) + ''',mfa='AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',r2id='fixture-r2-id',r2secret='fixture-r2-secret',runner='a'*64)
values['better'] = ''' + repr(BETTER_AUTH) + '''
values['rotated'] = ''' + repr(ROTATED) + '''
print(base64.b64encode(values[key].encode()).decode())
''')
        (self.bin / 'curl').write_text('''#!/usr/bin/python3
import os,sys
if os.environ.get('MOCK_SMOKE_FAIL') and ':3001/' in sys.argv[-1]: print(''' + repr(SECRET) + ''', file=sys.stderr); sys.exit(1)
if '--write-out' in sys.argv:
    from pathlib import Path
    env=(Path(os.environ['OIOI_RUNTIME_ROOT'])/'console.env').read_text()
    disabled='CONSOLE_AUTH_MODE=disabled' in env
    if disabled and os.environ.get('MOCK_DISABLED_OPEN'): print(200)
    elif disabled: print(503)
    elif sys.argv[-1].endswith('/api/auth/session'): print(404)
    else: print(200)
''')
        (self.bin / 'docker').write_text('''#!/usr/bin/python3
import hashlib,json,os,pathlib,sys
root=pathlib.Path(os.environ['MOCK_ROOT']); args=sys.argv[1:]
with (root/'calls').open('a') as f: f.write(json.dumps(args)+'\\n')
state=root/'containers'; running=json.loads(state.read_text()) if state.exists() else {}
if args[0]=='pull':
    if os.environ.get('MOCK_PULL_FAIL'): print(''' + repr(SECRET) + ''',file=sys.stderr); sys.exit(1)
elif args[:2]==['image','inspect']:
    revisions=json.loads((root/'revisions').read_text()); reference=args[-1]
    print(json.dumps([dict(Architecture='arm64',Config=dict(Labels={'org.opencontainers.image.revision':revisions[reference]}))]))
elif args[0]=='inspect':
    print(json.dumps([next(value for value in running.values() if value['Id']==args[-1])]))
elif args[0]=='compose':
    file=args[args.index('-f')+1]
    first=args.index('-f'); file_indices=[first]
    if args[first+2:first+3]==['-f']: file_indices.append(first+2)
    overlay=pathlib.Path(args[file_indices[-1]+1]).read_text() if len(file_indices)>1 else ''
    operation=args[file_indices[-1]+2:]
    if operation[:2]==['config','--quiet']:
        if os.environ.get('MOCK_CONFIG_FAIL'): print(''' + repr(SECRET) + ''',file=sys.stderr); sys.exit(1)
    elif operation[0]=='ps': print(running.get(operation[-1],{}).get('Id',''))
    elif operation[0]=='up':
        apps=['app'] if operation[-1]=='app' else ['web','console']
        for app in apps:
            prefix='APP' if app=='app' else app.upper()
            image=os.environ[prefix+'_IMAGE']; env=pathlib.Path(os.environ[prefix+'_ENV_FILE']).read_text()
            config=hashlib.sha256((image+env+pathlib.Path(file).read_text()+os.environ.get('APP_PORT','')+os.environ.get('CONSOLE_PORT','')+(overlay+os.environ.get('CONSOLE_WAVEFORM_SOCKET_GID','') if app=='console' else '')).encode()).hexdigest()
            if app not in running or running[app]['Config']['Labels']['com.docker.compose.config-hash']!=config:
                count=int((root/'counter').read_text())+1 if (root/'counter').exists() else 1
                (root/'counter').write_text(str(count))
                running[app]=dict(Id=hex(count)[2:].zfill(64),StartedAt=str(count),Config=dict(Image=image,Labels={'com.docker.compose.config-hash':config}),State=dict(Running=True,Health=dict(Status='healthy')))
            running[app]['State']['Running']=True
            state.write_text(json.dumps(running))
            if os.environ.get('MOCK_FAIL_ALL') or (app==os.environ.get('MOCK_FAIL_APP') and image.endswith(os.environ.get('MOCK_FAIL_DIGEST','impossible'))):
                print(''' + repr(SECRET) + ''',file=sys.stderr); sys.exit(1)
    elif operation[0] in ['stop','rm']:
        for app in operation[1:]:
            if app in running:
                if operation[0]=='rm': running.pop(app)
                else: running[app]['State']['Running']=False
        state.write_text(json.dumps(running))
''')
        for file in self.bin.iterdir(): file.chmod(0o700)
        self.revisions = {}
        self.first = candidate()

    def execute(self, value, **extra):
        for image in value['images'].values(): self.revisions[image['repository'] + '@' + image['digest']] = image['buildSourceSha']
        (self.root / 'revisions').write_text(json.dumps(self.revisions))
        encoded = base64.urlsafe_b64encode(json.dumps(value).encode()).decode().rstrip('=')
        result = subprocess.run(['bash', str(ROOT / 'ops/oci/deploy-release.sh'),
                                 value['images']['web']['digest'], value['images']['console']['digest'], encoded],
                                capture_output=True, text=True, timeout=10, env={**os.environ,
                                    'PATH': str(self.bin) + ':' + os.environ['PATH'], 'MOCK_ROOT': str(self.root),
                                    'M9_DEPLOY_TEST_MODE': '1', 'OIOI_RUNTIME_ROOT': str(self.runtime),
                                    'OIOI_CONFIG_ROOT': str(self.config), 'OIOI_COMPOSE_FILE': str(self.file), **extra})
        self.assertNotIn(SECRET, result.stdout + result.stderr)
        self.assertNotIn(ROTATED, result.stdout + result.stderr)
        self.assertNotIn(BETTER_AUTH, result.stdout + result.stderr)
        self.assertNotIn('fixture-password', result.stdout + result.stderr)
        return result

    def running(self): return json.loads((self.root / 'containers').read_text())

    def next(self, app='web'):
        self.assertEqual(self.execute(self.first).returncode, 0)
        value = candidate('f', '1' if app=='web' else 'b', '2' if app=='console' else 'c',
                          dict(releaseId=identity(self.first), artifactId=99, runId=31, runAttempt=1))
        other = 'console' if app=='web' else 'web'
        value['images'][other].update(buildSourceSha=self.first['sourceSha'], origin='reused')
        return value

    def waveform(self, enabled):
        (self.config/'deploy.conf').write_text(self.configuration + ('CONSOLE_WAVEFORM_SOCKET_GID=1234\n' if enabled else ''))
        public = self.config/'console-runtime-public.env'
        mapping = self.config/'console-runtime-secrets.env'
        for path in (public, mapping):
            path.write_text(''.join(line+'\n' for line in path.read_text().splitlines() if not line.startswith('CONSOLE_WAVEFORM_')))
        if enabled:
            public.write_text(public.read_text()+'CONSOLE_WAVEFORM_RUNNER_ENABLED=true\n')
            mapping.write_text(mapping.read_text()+'CONSOLE_WAVEFORM_RUNNER_TOKEN=ocid1.vaultsecret.test.runner\n')

    def test_auth_cutover_preserves_web_and_rolls_back_to_disabled(self):
        public = self.config/'console-runtime-public.env'
        mapping = self.config/'console-runtime-secrets.env'
        config = public.read_text().replace('http://127.0.0.1:3001', 'https://console.example')
        public.write_text(config + 'CONSOLE_AUTH_MODE=disabled\n')
        value = self.next('console')
        before = self.running()
        stopped = (self.runtime/'console.env').read_bytes()
        public.write_text(config + 'CONSOLE_AUTH_MODE=better-auth\n'
                          'CONSOLE_BETTER_AUTH_ORGANIZATION_ID=019a0170-0000-7000-8000-000000000001\n')
        mapping.write_text(mapping.read_text() + 'CONSOLE_BETTER_AUTH_SECRET=ocid1.vaultsecret.test.better\n')
        self.assertEqual(self.execute(value, MOCK_WEB_AUTH=BETTER_AUTH).returncode, 1)
        self.assertEqual(before, self.running())
        result = self.execute(value, MOCK_FAIL_APP='console', MOCK_FAIL_DIGEST=digest('2'))
        self.assertEqual(result.returncode, 20, result.stderr)
        self.assertEqual((self.runtime/'console.env').read_bytes(), stopped)
        self.assertEqual(self.execute(value).returncode, 0)
        self.assertEqual(before['web'], self.running()['web'])
        self.assertNotIn(BETTER_AUTH, (self.runtime/'web.env').read_text())
        self.assertIn('CONSOLE_BETTER_AUTH_SECRET=' + BETTER_AUTH + '\n',
                      (self.runtime/'console.env').read_text())

    def test_auth_cutover_then_manual_stop_uses_new_baselines_and_never_restores_old_jwt(self):
        public = self.config/'console-runtime-public.env'
        mapping = self.config/'console-runtime-secrets.env'
        config = public.read_text().replace('http://127.0.0.1:3001', 'https://console.example')
        original = mapping.read_text()
        rotated = original.replace('vaultsecret.test.auth', 'vaultsecret.test.rotated')
        closed = config + 'CONSOLE_AUTH_MODE=disabled\n'
        opened = config + ('CONSOLE_AUTH_MODE=better-auth\n'
                           'CONSOLE_BETTER_AUTH_ORGANIZATION_ID=019a0170-0000-7000-8000-000000000001\n')
        target = 'CONSOLE_BETTER_AUTH_SECRET=ocid1.vaultsecret.test.better\n'
        active = self.runtime/'console.env'
        current = self.state/'current-pair'/'candidate.json'

        def promote(previous, source):
            value = candidate(source, baseline=dict(releaseId=identity(previous), artifactId=99,
                                                    runId=31, runAttempt=1))
            value['images'] = {app: dict(image, origin='reused') for app, image in previous['images'].items()}
            return value

        maintenance = self.next('console')
        web = self.running()['web']
        public.write_text(opened)
        mapping.write_text(rotated + target)
        self.assertEqual(self.execute(maintenance).returncode, 1)  # no disabled baseline
        public.write_text(closed)
        mapping.write_text(original)
        self.assertEqual(self.execute(maintenance).returncode, 1)  # previous signing key
        self.assertEqual(json.loads(current.read_text()), self.first)
        mapping.write_text(rotated)
        self.assertEqual(self.execute(maintenance).returncode, 0)
        stopped = active.read_bytes()
        self.assertIn(ROTATED.encode(), stopped)
        self.assertNotIn(SECRET.encode(), stopped)

        switch = promote(maintenance, '3')
        public.write_text(config)
        self.assertEqual(self.execute(switch).returncode, 1)  # omission cannot reopen Auth.js
        public.write_text(opened)
        mapping.write_text(original + target)
        self.assertEqual(self.execute(switch).returncode, 1)
        mapping.write_text(rotated + target)
        self.assertEqual(self.execute(switch).returncode, 0)
        self.assertEqual(self.execute(switch).returncode, 1)  # stale baseline
        self.assertEqual(json.loads(current.read_text()), switch)
        public.write_text(closed)
        mapping.write_text(rotated)
        abort = promote(switch, '4')
        # A failed stop can roll back to Better Auth. Access must stay closed outside the host.
        self.assertEqual(self.execute(abort, MOCK_DISABLED_OPEN='1').returncode, 20)
        self.assertEqual(json.loads(current.read_text()), switch)
        self.assertIn('CONSOLE_AUTH_MODE=better-auth\n', active.read_text())
        self.assertEqual(self.execute(abort).returncode, 0)
        self.assertEqual(json.loads(current.read_text()), abort)
        self.assertEqual(active.read_bytes(), stopped)
        self.assertEqual(web, self.running()['web'])
        self.assertFalse((self.state/'pending-pair').exists())

    def test_waveform_enable_preserves_web(self):
        value = self.next('console'); before = self.running()
        self.waveform(True)
        self.assertEqual(self.execute(value).returncode, 0)
        self.assertEqual(before['web'], self.running()['web'])
        self.assertTrue((self.state/'current-pair'/'compose.waveform.yml').exists())
        self.assertNotIn('CONSOLE_WAVEFORM', (self.runtime/'web.env').read_text())

    def test_waveform_toggle_rollback(self):
        for was_enabled in (False, True):
            with self.subTest(was_enabled=was_enabled):
                # 매 하위 사례는 독립 배포를 사용한다.
                self.setUp()
                self.waveform(was_enabled)
                value = self.next('console'); before = self.running()
                old_overlay = self.overlay.read_bytes()
                if not was_enabled:
                    config = self.state/'current-pair'/'config.json'
                    old = json.loads(config.read_text()); old.pop('CONSOLE_WAVEFORM_SOCKET_GID')
                    config.write_text(json.dumps(old))
                self.waveform(not was_enabled)
                self.overlay.write_bytes(old_overlay + b'\n# candidate overlay\n')
                result = self.execute(value, MOCK_FAIL_APP='console', MOCK_FAIL_DIGEST=digest('2'), CONSOLE_WAVEFORM_SOCKET_GID='9999')
                self.assertEqual(result.returncode, 20, result.stderr)
                self.assertEqual(before['web'], self.running()['web'])
                self.assertEqual(before['console']['Config'], self.running()['console']['Config'])
                if was_enabled: self.assertEqual(old_overlay, self.overlay.read_bytes())

    def test_waveform_missing_gid_or_overlay_is_rejected(self):
        value = self.next('console'); before = self.running()
        self.waveform(True)
        (self.config/'deploy.conf').write_text(self.configuration)
        self.assertEqual(self.execute(value).returncode, 1)
        self.waveform(True)
        self.overlay.unlink()
        self.assertEqual(self.execute(value).returncode, 1)
        self.assertEqual(before, self.running())

    def test_selective_apply(self):
        value = self.next('web'); before = self.running()
        result = self.execute(value)
        self.assertEqual(result.returncode, 0, result.stderr)
        after = self.running()
        self.assertEqual(before['console'], after['console'])
        self.assertNotEqual(before['web']['Id'], after['web']['Id'])
        self.assertEqual(json.loads((self.state/'previous-pair'/'candidate.json').read_text()), self.first)
        calls = [json.loads(line) for line in (self.root/'calls').read_text().splitlines()]
        self.assertTrue(any(call[-5:] == ['up','-d','--wait','web','console'] for call in calls))
        self.assertFalse(any('down' in call or '--force-recreate' in call for call in calls))

    def test_console_only(self):
        value = self.next('console'); before = self.running()
        self.assertEqual(self.execute(value).returncode, 0)
        self.assertEqual(before['web'], self.running()['web'])
        self.assertNotEqual(before['console']['Id'], self.running()['console']['Id'])

    def test_same_images_and_runtime_configuration_change(self):
        value = self.next(); value['images']['web'] = dict(self.first['images']['web'], origin='reused')
        before = self.running()
        (self.config/'runtime-public.env').write_text('AUTH_TRUST_HOST=true\nR2_BUCKET=new-config\n')
        self.assertEqual(self.execute(value).returncode, 0)
        self.assertNotEqual(before['web']['Id'], self.running()['web']['Id'])
        self.assertEqual(before['console'], self.running()['console'])

    def test_no_changes(self):
        value = self.next(); value['images']['web'] = dict(self.first['images']['web'], origin='reused')
        before = self.running()
        self.assertEqual(self.execute(value).returncode, 0)
        self.assertEqual(before, self.running())

    def test_rejects_changed_baseline_and_missing_evidence(self):
        value = self.next(); before = self.running()
        for baseline in (None, dict(value['baseline'], releaseId='0'*64)):
            value['baseline'] = baseline
            self.assertEqual(self.execute(value).returncode, 1)
            self.assertEqual(before, self.running())
            if baseline is None: value['baseline'] = dict(releaseId=identity(self.first), artifactId=99, runId=31, runAttempt=1)

    def test_preflight_failures_leave_pair_untouched(self):
        value = self.next(); before = self.running(); state = (self.state/'current-pair').readlink()
        for failure in ('MOCK_VAULT_FAIL', 'MOCK_PULL_FAIL', 'MOCK_CONFIG_FAIL'):
            self.assertEqual(self.execute(value, **{failure: '1'}).returncode, 1)
            self.assertEqual(before, self.running())
            self.assertEqual(state, (self.state/'current-pair').readlink())
        self.assertEqual(self.execute(value, MOCK_WEB_AUTH=SECRET).returncode, 1)

    def test_reused_image_substitution_is_rejected(self):
        value = self.next(); before = self.running()
        value['images']['console']['buildSourceSha'] = '0' * 40
        self.assertEqual(self.execute(value).returncode, 1)
        self.assertEqual(before, self.running())

    def test_running_drift_is_rejected(self):
        value = self.next(); running = self.running()
        running['console']['Config']['Image']='attacker/image@'+digest('9')
        (self.root/'containers').write_text(json.dumps(running))
        self.assertEqual(self.execute(value).returncode, 1)
        self.assertFalse((self.state/'pending-pair').exists())

    def test_one_app_failure_restores_pair(self):
        value = self.next('console'); before = self.running()
        result = self.execute(value, MOCK_FAIL_APP='console', MOCK_FAIL_DIGEST=digest('2'))
        self.assertEqual(result.returncode, 20, result.stderr)
        self.assertEqual(self.running()['web'], before['web'])
        self.assertEqual(self.running()['console']['Config'], before['console']['Config'])
        self.assertEqual(json.loads((self.state/'current-pair'/'candidate.json').read_text()), self.first)
        self.assertFalse((self.state/'pending-pair').exists())

    def test_smoke_and_rollback_failure_keeps_pending(self):
        value = self.next()
        result = self.execute(value, MOCK_SMOKE_FAIL='1')
        self.assertEqual(result.returncode, 21, result.stderr)
        self.assertTrue((self.state/'pending-pair').exists())
        self.assertEqual(self.execute(value).returncode, 1)
        self.assertEqual(json.loads((self.state/'current-pair'/'candidate.json').read_text()), self.first)

    def test_rollback_after_web_failure_restores_both_envs_and_compose(self):
        value = self.next('web')
        original = {app: (self.runtime/(app+'.env')).read_bytes() for app in ('web','console')}
        old_compose = self.file.read_bytes()
        public = self.config/'console-runtime-public.env'
        public.write_text(public.read_text().replace('R2_BUCKET=fixture-albums', 'R2_BUCKET=new-config'))
        self.file.write_bytes(old_compose + b'\n# candidate configuration\n')
        result = self.execute(value, MOCK_FAIL_APP='web', MOCK_FAIL_DIGEST=digest('1'))
        self.assertEqual(result.returncode, 20, result.stderr)
        self.assertEqual(self.file.read_bytes(), old_compose)
        for app in ('web','console'):
            self.assertEqual((self.runtime/(app+'.env')).read_bytes(), original[app])

    def test_lock(self):
        import fcntl
        with (self.state/'deployment.lock').open('w') as file:
            fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
            self.assertEqual(self.execute(self.first).returncode, 1)
        self.assertFalse((self.root/'calls').exists())

    def prepare_legacy(self):
        legacy = self.state/'legacy-host'; legacy.mkdir()
        (legacy/'compose.yml').write_text('name: oioi-bwg-development\nservices:\n  app:\n    image: ${APP_IMAGE}\n')
        (legacy/'deploy.conf').write_text(self.configuration)
        (legacy/'deploy-release.sh').write_text('original-script')
        (self.state/'current').write_text(digest('9'))
        (self.runtime/'app.env').write_text('AUTH_SECRET=legacy-protected\n')
        (self.root/'containers').write_text(json.dumps(dict(app=dict(Id='9'*64,StartedAt='legacy',Config=dict(Image='registry.test/namespace/web@'+digest('9'),Labels={'com.docker.compose.config-hash':'legacy'}),State=dict(Running=True,Health=dict(Status='healthy'))))))
    def test_legacy_success_removes_app_only_after_paired_smoke(self):
        self.prepare_legacy()
        result = self.execute(self.first)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn('app', self.running())
        self.assertTrue((self.state/'current-pair').exists())
        self.assertEqual((self.state/'current').read_text(), digest('9'))

    def test_legacy_failure_restores_web_and_stops_pair(self):
        self.prepare_legacy()
        result = self.execute(self.first, MOCK_FAIL_APP='console', MOCK_FAIL_DIGEST=digest('c'))
        self.assertEqual(result.returncode, 20, result.stderr)
        self.assertTrue(self.running()['app']['State']['Running'])
        self.assertFalse(self.running()['console']['State']['Running'])
        self.assertFalse((self.state/'current-pair').exists())
        self.assertEqual((self.runtime/'app.env').read_text(), 'AUTH_SECRET=legacy-protected\n')

    def test_fresh_failure_stops_both(self):
        self.assertEqual(self.execute(self.first, MOCK_FAIL_APP='console', MOCK_FAIL_DIGEST=digest('c')).returncode, 21)
        self.assertTrue(all(not item['State']['Running'] for item in self.running().values()))
        self.assertFalse((self.state/'current-pair').exists())


class DeploymentTimingTest(unittest.TestCase):
    def setUp(self):
        self.module = runpy.run_path(str(ROOT / 'ops/oci/paired-release.py'))

    def test_fixed_stage_and_monotonic_duration_survive_failure(self):
        with patch.object(self.module['time'], 'monotonic_ns', side_effect=[0, 123_000_000]), patch.object(self.module['os'], 'write') as output:
            with self.assertRaisesRegex(ValueError, 'fixture failure'):
                with self.module['timing']('pull_web'):
                    raise ValueError('fixture failure')
        output.assert_called_once_with(1, b'OIOI_DEPLOY_TIMING pull_web 123\n')
        self.assertEqual(self.module['timings_from_output'](output.call_args[0][1].decode()), {'pull_web': 123})

    def test_parser_rejects_unknown_duplicate_oversized_and_non_numeric_fields(self):
        parse = self.module['timings_from_output']
        for value in [None, 'x' * 65_537,
                      'OIOI_DEPLOY_TIMING unknown 1',
                      'OIOI_DEPLOY_TIMING total 1\nOIOI_DEPLOY_TIMING total 2',
                      'OIOI_DEPLOY_TIMING total 1800001',
                      'OIOI_DEPLOY_TIMING total -1',
                      'OIOI_DEPLOY_TIMING total ' + SECRET]:
            self.assertEqual(parse(value), {})
        self.assertEqual(parse(SECRET + '\nOIOI_DEPLOY_TIMING smoke 7\n'), {'smoke': 7})

    def test_timing_output_failure_preserves_original_error(self):
        with patch.object(self.module['os'], 'write', side_effect=OSError('closed output')):
            with self.assertRaisesRegex(ValueError, 'original failure'):
                with self.module['timing']('rollback'):
                    raise ValueError('original failure')

    def test_closed_stdout_keeps_real_process_exit_codes(self):
        for code in (0, 20, 21):
            read_fd, write_fd = os.pipe()
            os.close(read_fd)
            try:
                script = ("import runpy,sys\nm=runpy.run_path('ops/oci/paired-release.py')\n"
                          "with m['timing']('total'):\n sys.exit(" + str(code) + ")")
                result = subprocess.run(['python3', '-I', '-c', script], cwd=ROOT,
                                        stdout=write_fd, stderr=subprocess.PIPE, timeout=5)
                self.assertEqual(result.returncode, code, result.stderr)
            finally:
                os.close(write_fd)


if __name__ == '__main__': unittest.main()
