import base64
import json
import os
from pathlib import Path
import runpy
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
MFA = base64.b64encode(bytes(32)).decode()
BETTER_AUTH = base64.b64encode(bytes(range(32))).decode()
ORGANIZATION = '019a0170-0000-7000-8000-000000000001'
GA4 = json.dumps(dict(type='service_account', client_email='ga4@fixture.iam.gserviceaccount.com',
                     private_key='fixture-ga4-key\nsecond-line'))
# 형식 검사 전용 모의 PEM이며 실제 서명 키가 아니다.
MAIL = dict(tenancyId='ocid1.tenancy.oc1..fixture', userId='ocid1.user.oc1..fixture',
            fingerprint=':'.join(['ab'] * 16), region='ap-osaka-1',
            privateKey='-----BEGIN PRIVATE KEY-----\nZml4dHVyZQ==\n-----END PRIVATE KEY-----\nOCI_API_KEY\n',
            compartmentId='ocid1.compartment.oc1..fixture', senderAddress='no-reply@example.test')
VALUES = dict(db='fixture-p@ss', web='fixture-web-auth-secret',
              auth='fixture-console-auth-secret-32-characters', mfa=MFA,
              r2id='fixture-r2-id', r2secret='fixture-r2-secret', runner='a'*64, ga4=GA4,
              mail=json.dumps(MAIL), better=BETTER_AUTH)


class RuntimeEnvTest(unittest.TestCase):
    def run_case(self, app, variant='valid'):
        with tempfile.TemporaryDirectory(prefix='runtime-env-') as temporary:
            root = Path(temporary)
            public = 'R2_BUCKET=literal$bucket#"quote\n' if app == 'web' else 'CONSOLE_ORIGIN=http://127.0.0.1:3001\n'
            names = {'db': 'DB_APP_PASSWORD', **({'web': 'AUTH_SECRET'} if app == 'web' else
                     {'auth': 'CONSOLE_AUTH_SECRET', 'mfa': 'CONSOLE_MFA_ENCRYPTION_KEY',
                      'r2id': 'R2_ACCESS_KEY_ID', 'r2secret': 'R2_SECRET_ACCESS_KEY'})}
            mapping = ''.join(f'{name}=ocid1.vaultsecret.test.{key}\n' for key, name in names.items())
            secrets = dict(VALUES)
            if variant.startswith('auth-'):
                if app == 'console' and variant != 'auth-http':
                    public = 'CONSOLE_ORIGIN=https://console.example\n'
                if variant == 'auth-loopback':
                    public = 'CONSOLE_ORIGIN=https://localhost:3001\n'
                mode = {'auth-disabled': 'disabled', 'auth-unknown': 'better_auth',
                        'auth-disabled-key': 'disabled', 'auth-empty': ''}.get(variant, 'better-auth')
                if variant not in {'auth-missing-mode', 'auth-web-key'}:
                    public += f'CONSOLE_AUTH_MODE={mode}\n'
                if variant not in {'auth-disabled', 'auth-missing-org', 'auth-web-key'}:
                    org = ORGANIZATION.replace('-7', '-4') if variant == 'auth-v4' else ORGANIZATION
                    public += f'CONSOLE_BETTER_AUTH_ORGANIZATION_ID={org}\n'
                if variant not in {'auth-disabled', 'auth-missing-key', 'auth-web-mode'}:
                    mapping += 'CONSOLE_BETTER_AUTH_SECRET=ocid1.vaultsecret.test.better\n'
                if variant == 'auth-public-key':
                    public += 'CONSOLE_BETTER_AUTH_SECRET=invalid-public-secret\n'
                if variant == 'auth-enrollment':
                    public += 'CONSOLE_MFA_ENROLLMENT_ENABLED=true\n'
                if variant == 'auth-reuse-mfa': secrets['better'] = MFA
                if variant == 'auth-reuse-auth': secrets['auth'] = BETTER_AUTH
                if variant == 'auth-short': secrets['better'] = base64.b64encode(bytes(31)).decode()
                if variant == 'auth-noncanonical': secrets['better'] = BETTER_AUTH[:-2] + '9='
            if variant.startswith('operator:'):
                public += 'CONSOLE_OPERATOR_ENABLED=' + variant.split(':', 1)[1] + '\n'
            if variant.startswith('mail-'):
                if app == 'console' and variant != 'mail-http':
                    public = 'CONSOLE_ORIGIN=https://console.example\n'
                if variant == 'mail-loopback':
                    public = 'CONSOLE_ORIGIN=https://localhost:3001\n'
                if variant == 'mail-ready':
                    public += f'CONSOLE_AUTH_MODE=better-auth\nCONSOLE_BETTER_AUTH_ORGANIZATION_ID={ORGANIZATION}\n'
                    mapping += 'CONSOLE_BETTER_AUTH_SECRET=ocid1.vaultsecret.test.better\n'
                if variant != 'mail-no-flag':
                    flag = {'mail-disabled': 'false', 'mail-invalid': 'TRUE'}.get(variant, 'true')
                    public += f'CONSOLE_INVITATION_EMAIL_ENABLED={flag}\n'
                if variant != 'mail-no-secret':
                    mapping += 'CONSOLE_INVITATION_EMAIL_JSON=ocid1.vaultsecret.test.mail\n'
                if variant == 'mail-public':
                    public += 'CONSOLE_INVITATION_EMAIL_JSON=invalid-public-secret\n'
                if variant == 'mail-bad-key':
                    secrets['mail'] = json.dumps(dict(MAIL, privateKey='fixture-invalid-value'))
                if variant == 'mail-missing-field':
                    secrets['mail'] = json.dumps({'privateKey': MAIL['privateKey']})
            if variant.startswith('waveform-'):
                if variant == 'waveform-public-secret':
                    public += 'CONSOLE_WAVEFORM_RUNNER_TOKEN=invalid-public-token\n'
                elif variant == 'waveform-web-token':
                    mapping += 'CONSOLE_WAVEFORM_RUNNER_TOKEN=ocid1.vaultsecret.test.runner\n'
                else:
                    public += 'CONSOLE_WAVEFORM_RUNNER_ENABLED=' + ('false' if variant == 'waveform-disabled-token' else 'true') + '\n'
                    if variant != 'waveform-missing-token':
                        mapping += 'CONSOLE_WAVEFORM_RUNNER_TOKEN=ocid1.vaultsecret.test.runner\n'
                    if variant in {'waveform-generate', 'waveform-empty-ids', 'waveform-bad-ids'}:
                        public += 'CONSOLE_WAVEFORM_GENERATION_ENABLED=true\n'
                        public += 'CONSOLE_WAVEFORM_ALLOWED_VIDEO_IDS=' + ('' if variant == 'waveform-empty-ids' else 'invalid' if variant == 'waveform-bad-ids' else 'abcdefghijk') + '\n'
                    if variant == 'waveform-bad-token': secrets['runner'] = 'A'*64
                    if variant == 'waveform-auth-reuse': secrets['auth'] = secrets['runner']
            if variant == 'push-missing': public += 'CONSOLE_PUSH_ENABLED=true\n'
            if variant == 'push-secret-public': public += 'FIREBASE_SERVICE_ACCOUNT_JSON=must-not-be-public\n'
            if variant == 'push-web-secret': mapping += 'FIREBASE_SERVICE_ACCOUNT_JSON=ocid1.vaultsecret.test.auth\n'
            if variant.startswith('ga4-'):
                if variant != 'ga4-missing-property':
                    property_id = 'G-fixture' if variant == 'ga4-invalid-property' else '123456'
                    public += f'GA4_PROPERTY_ID={property_id}\n'
                if variant not in {'ga4-missing-secret', 'ga4-web-property'}:
                    mapping += 'GA4_SERVICE_ACCOUNT_JSON=ocid1.vaultsecret.test.ga4\n'
                if variant == 'ga4-public-secret':
                    public += 'GA4_SERVICE_ACCOUNT_JSON=invalid-public-secret\n'
                if variant == 'ga4-local-file':
                    public += 'GA4_SERVICE_ACCOUNT_FILE=/local/ga4.json\n'
                if variant == 'ga4-invalid-json':
                    secrets['ga4'] = '{"type":"service_account"}'
            if variant == 'foreign-public': public += 'CONSOLE_ORIGIN=http://localhost:3001\n' if app == 'web' else 'EMAIL_DELIVERY_MODE=dev\n'
            if variant == 'public-secret': public += 'AUTH_SECRET=' + VALUES['web'] + '\n'
            if variant == 'foreign-key': mapping += 'CONSOLE_AUTH_SECRET=ocid1.vaultsecret.test.auth\n' if app == 'web' else 'AUTH_SECRET=ocid1.vaultsecret.test.web\n'
            if variant == 'duplicate': mapping += 'DB_APP_PASSWORD=ocid1.vaultsecret.test.db\n'
            if variant in {'missing', 'missing-auth'}:
                key = 'AUTH_SECRET' if app == 'web' else ('CONSOLE_AUTH_SECRET' if variant == 'missing-auth' else 'CONSOLE_MFA_ENCRYPTION_KEY')
                mapping = '\n'.join(line for line in mapping.splitlines() if not line.startswith(key + '='))
            if variant == 'origin': public = 'CONSOLE_ORIGIN=http://console.example\n'
            if variant == 'https': public = 'CONSOLE_ORIGIN=https://console.example\n'
            if variant.startswith('bad-origin:'): public = 'CONSOLE_ORIGIN=' + variant.split(':', 1)[1] + '\n'
            if variant == 'short-auth': secrets['auth'] = 'short'
            if variant == 'invalid-mfa': secrets['mfa'] = MFA[:-1]
            if variant == 'same-key': secrets['auth'] = MFA
            if variant == 'newline': secrets['db'] += '\n'
            if app == 'console':
                public += ('R2_ENDPOINT=https://account.r2.cloudflarestorage.com\n'
                           'R2_BUCKET=fixture-albums\nASSETS_PUBLIC_BASE_URL=https://assets.example.test\n')
                if variant.startswith('missing-upload:'):
                    field = variant.split(':', 1)[1]
                    public = '\n'.join(line for line in public.splitlines() if not line.startswith(field + '=')) + '\n'
                    mapping = '\n'.join(line for line in mapping.splitlines() if not line.startswith(field + '=')) + '\n'
            for name, value in {'public': public, 'mapping': mapping, 'output': 'previous-env', 'values': json.dumps(secrets)}.items():
                (root / name).write_text(value)
            (root / 'output').chmod(0o644)
            (root / 'oci').write_text('''#!/usr/bin/python3
import base64, json, os, pathlib, sys
root=pathlib.Path(os.environ['MOCK_ROOT']); args=sys.argv[1:]
with (root/'calls').open('a') as f: f.write(json.dumps(args)+'\\n')
if os.environ.get('MOCK_ERROR'):
    print('fixture-console-auth-secret-32-characters', file=sys.stderr); sys.exit(1)
key=args[args.index('--secret-id')+1].rsplit('.',1)[-1]
print(base64.b64encode(json.loads((root/'values').read_text())[key].encode()).decode())
''')
            (root / 'oci').chmod(0o700)
            result = subprocess.run(['python3', '-I', str(ROOT / 'ops/oci/materialize-runtime-env.py'), app,
                                     str(root/'public'), str(root/'mapping'), str(root/'output')],
                                    capture_output=True, text=True, timeout=5, env={
                'PATH': str(root) + ':' + os.environ['PATH'], 'MOCK_ROOT': str(root),
                'MOCK_ERROR': '1' if variant == 'oci-error' else '', 'DATABASE_HOST': 'postgres',
                'DATABASE_PORT': '5432', 'DATABASE_NAME': 'oioibawige', 'DATABASE_USER': 'oioi_app',
                'AUTH_SECRET': 'ambient-auth-is-not-a-console-fallback'})
            self.assertEqual(result.stdout, '')
            for value in VALUES.values(): self.assertNotIn(value, result.stderr)
            calls = [json.loads(line) for line in (root/'calls').read_text().splitlines()] if (root/'calls').exists() else []
            return result, (root/'output').read_text(), calls, (root/'output').stat().st_mode & 0o777

    def test_app_env(self):
        for app in ('web', 'console'):
            with self.subTest(app=app):
                result, output, calls, mode = self.run_case(app)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(mode, 0o600)
                self.assertIn('DATABASE_URL=postgresql://oioi_app:fixture-p%40ss@postgres:5432/oioibawige\n', output)
                self.assertNotIn('DB_APP_PASSWORD=', output)
                self.assertTrue(calls and all('instance_principal' in args and 'CURRENT' in args for args in calls))
                if app == 'web':
                    self.assertIn('R2_BUCKET=literal$bucket#"quote\n', output)
                    self.assertNotIn('CONSOLE_', output)
                else:
                    self.assertIn('CONSOLE_MFA_ENCRYPTION_KEY=' + MFA + '\n', output)
                    self.assertIn('CONSOLE_MFA_ENROLLMENT_ENABLED=false\n', output)
                    self.assertIn('CONSOLE_OPERATOR_ENABLED=false\n', output)
                    self.assertNotRegex(output, r'(?m)^AUTH_SECRET=')

    def test_console_auth_modes(self):
        result, output, calls, mode = self.run_case('console', 'auth-better')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(mode, 0o600)
        self.assertIn('CONSOLE_AUTH_MODE=better-auth\n', output)
        self.assertIn('CONSOLE_BETTER_AUTH_ORGANIZATION_ID=' + ORGANIZATION + '\n', output)
        self.assertIn('CONSOLE_BETTER_AUTH_SECRET=' + BETTER_AUTH + '\n', output)
        self.assertEqual(sum('ocid1.vaultsecret.test.better' in args for args in calls), 1)
        result, output, _, _ = self.run_case('console', 'auth-disabled')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('CONSOLE_AUTH_MODE=disabled\n', output)
        self.assertNotIn('CONSOLE_BETTER_AUTH_', output)
        after_fetch = ('reuse-mfa', 'reuse-auth', 'short', 'noncanonical')
        for variant in ('web-mode', 'web-key', 'http', 'loopback', 'unknown', 'empty', 'missing-mode',
                        'missing-key', 'missing-org', 'disabled-key', 'public-key', 'v4',
                        'enrollment', *after_fetch):
            with self.subTest(variant=variant):
                app = 'web' if variant.startswith('web-') else 'console'
                result, output, calls, _ = self.run_case(app, 'auth-' + variant)
                self.assertEqual(result.returncode, 1)
                self.assertEqual(output, 'previous-env')
                if variant not in after_fetch: self.assertEqual(calls, [])

    def test_invalid_input(self):
        for app in ('web', 'console'):
            for variant in ('public-secret', 'foreign-key', 'foreign-public', 'duplicate', 'missing', 'newline', 'oci-error'):
                with self.subTest(app=app, variant=variant):
                    result, output, calls, _ = self.run_case(app, variant)
                    self.assertEqual(result.returncode, 1)
                    self.assertEqual(output, 'previous-env')
                    if variant not in {'newline', 'oci-error'}: self.assertEqual(calls, [])

    def test_https_origin(self):
        result, output, _, _ = self.run_case('console', 'https')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('CONSOLE_ORIGIN=https://console.example\n', output)
        for origin in ('https://user@console.example', 'https://console.example/admin',
                       'https://console.example?', 'https://console.example#',
                       'https://console.example:0', 'https:console.example',
                       'https://console example', 'https://console.example\\evil',
                       'https://%65xample.com'):
            result, output, calls, _ = self.run_case('console', 'bad-origin:' + origin)
            self.assertEqual(result.returncode, 1)
            self.assertEqual(output, 'previous-env')
            self.assertEqual(calls, [])

    def test_missing_upload_configuration(self):
        for field in ('R2_ENDPOINT', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'ASSETS_PUBLIC_BASE_URL'):
            with self.subTest(field=field):
                result, output, calls, _ = self.run_case('console', 'missing-upload:' + field)
                self.assertEqual(result.returncode, 1)
                self.assertEqual(output, 'previous-env')
                self.assertEqual(calls, [])

    def test_console_contract(self):
        for variant in ('origin', 'short-auth', 'invalid-mfa', 'same-key', 'missing-auth'):
            with self.subTest(variant=variant):
                result, output, _, _ = self.run_case('console', variant)
                self.assertEqual(result.returncode, 1)
                self.assertEqual(output, 'previous-env')

    def test_operator_is_console_only_and_explicit_boolean(self):
        for flag in ('true', 'false'):
            result, output, calls, mode = self.run_case('console', 'operator:' + flag)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn('CONSOLE_OPERATOR_ENABLED=' + flag + '\n', output)
            self.assertEqual(mode, 0o600)
            self.assertEqual(len(calls), 5)
        for app, flag in [('web', 'true'), ('console', '1'), ('console', 'TRUE')]:
            result, output, calls, _ = self.run_case(app, 'operator:' + flag)
            self.assertEqual(result.returncode, 1)
            self.assertEqual(output, 'previous-env')
            self.assertEqual(calls, [])

    def test_waveform_configuration(self):
        for variant in ('waveform-ready', 'waveform-generate'):
            result, output, calls, mode = self.run_case('console', variant)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(mode, 0o600)
            self.assertIn('CONSOLE_WAVEFORM_RUNNER_TOKEN=' + VALUES['runner'], output)
            self.assertEqual(len(calls), 6)
        for variant in ('missing-token', 'public-secret', 'disabled-token', 'bad-token', 'auth-reuse', 'empty-ids', 'bad-ids'):
            result, output, calls, _ = self.run_case('console', 'waveform-' + variant)
            self.assertEqual(result.returncode, 1, variant)
            self.assertEqual(output, 'previous-env')
            if variant not in ('bad-token', 'auth-reuse'): self.assertEqual(calls, [])
        result, output, calls, _ = self.run_case('web', 'waveform-web-token')
        self.assertEqual(result.returncode, 1)
        self.assertEqual(output, 'previous-env')
        self.assertEqual(calls, [])

    def test_push_configuration_is_opt_in_and_console_only(self):
        for app, variant in [('console', 'push-missing'), ('console', 'push-secret-public'), ('web', 'push-web-secret')]:
            result, output, calls, _ = self.run_case(app, variant)
            self.assertEqual(result.returncode, 1)
            self.assertEqual(output, 'previous-env')
            self.assertEqual(calls, [])

    def test_invitation_email_format(self):
        validate = runpy.run_path(str(ROOT / 'ops/oci/materialize-runtime-env.py'))['require_invitation_email']
        pem = MAIL['privateKey'].removesuffix('OCI_API_KEY\n')
        validate(json.dumps(dict(MAIL, privateKey=pem.replace('PRIVATE KEY', 'RSA PRIVATE KEY'))))
        for field in (*MAIL, 'extra'):
            with self.subTest(field=field), self.assertRaises(ValueError):
                validate(json.dumps({**MAIL, field: 'fixture-invalid-value'}))
        for key in (' ', ' ' + pem, pem.replace('Zml4dHVyZQ==', '!'), pem.replace('END ', 'END RSA ')):
            with self.assertRaises(ValueError):
                validate(json.dumps(dict(MAIL, privateKey=key)))
        with self.assertRaises(ValueError):
            validate(json.dumps(dict(MAIL, senderAddress='no..reply@example.test')))

    def test_invitation_email_requires_explicit_https_console_and_vault(self):
        result, output, calls, mode = self.run_case('console', 'mail-ready')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(mode, 0o600)
        self.assertIn('CONSOLE_BETTER_AUTH_SECRET=' + BETTER_AUTH + '\n', output)
        self.assertIn('CONSOLE_INVITATION_EMAIL_ENABLED=true\n', output)
        self.assertIn('CONSOLE_INVITATION_EMAIL_JSON=' + VALUES['mail'] + '\n', output)
        self.assertEqual(sum('ocid1.vaultsecret.test.mail' in args for args in calls), 1)
        for app, variant in [('web', 'mail-no-flag'), ('web', 'mail-no-secret'),
                             ('console', 'mail-http'), ('console', 'mail-invalid'),
                             ('console', 'mail-no-flag'), ('console', 'mail-disabled'),
                             ('console', 'mail-no-secret'), ('console', 'mail-public'),
                             ('console', 'mail-loopback'), ('console', 'mail-missing-field'),
                             ('console', 'mail-bad-key')]:
            with self.subTest(app=app, variant=variant):
                result, output, calls, _ = self.run_case(app, variant)
                self.assertEqual(result.returncode, 1)
                self.assertEqual(output, 'previous-env')
                self.assertEqual(result.stderr, 'Runtime env materialization failed\n')
                if variant in {'mail-bad-key', 'mail-missing-field'}:
                    self.assertTrue(any('ocid1.vaultsecret.test.mail' in args for args in calls))
                else:
                    self.assertEqual(calls, [])

    def test_ga4_configuration_is_paired_and_console_only(self):
        result, output, calls, mode = self.run_case('console', 'ga4-ready')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('GA4_PROPERTY_ID=123456\n', output)
        self.assertIn('GA4_SERVICE_ACCOUNT_JSON=' + GA4 + '\n', output)
        self.assertEqual(mode, 0o600)
        self.assertEqual(sum('ocid1.vaultsecret.test.ga4' in args for args in calls), 1)
        for app, variant in [('web', 'ga4-web-property'), ('web', 'ga4-missing-property'),
                             ('console', 'ga4-missing-property'), ('console', 'ga4-missing-secret'),
                             ('console', 'ga4-invalid-property'), ('console', 'ga4-public-secret'),
                             ('console', 'ga4-local-file'), ('console', 'ga4-invalid-json')]:
            with self.subTest(app=app, variant=variant):
                result, output, calls, _ = self.run_case(app, variant)
                self.assertEqual(result.returncode, 1)
                self.assertEqual(output, 'previous-env')
                if variant != 'ga4-invalid-json': self.assertEqual(calls, [])


if __name__ == '__main__':
    unittest.main()
