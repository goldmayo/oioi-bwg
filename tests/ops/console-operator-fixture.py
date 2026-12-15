import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import stat
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import MagicMock, patch

spec = importlib.util.spec_from_file_location('operator_host', 'ops/oci/console-operator.py')
host = importlib.util.module_from_spec(spec)
spec.loader.exec_module(host)

ORG = '019a0170-0000-7000-8000-000000000001'
ACCOUNT = '019a0170-0000-7000-8000-000000000002'
KEY = b'YWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWE='
PINS = {'organizationId': ORG, 'requestSha256': 'a' * 64,
        'targetKeySha256': hashlib.sha256(KEY).hexdigest()}
TRANSFER = {'command': 'admin-transfer', 'apply': False, 'plan': {
    'operatorId': ACCOUNT, 'operatorVersion': 1, 'requestId': ORG,
    'assignments': [{'organizationId': ORG, 'accountId': ACCOUNT, 'mfaVersion': 1,
                     'roleId': '019a0170-0000-7000-8000-000000000003', 'role': 'editor'}]}}
RECOVERY = {'command': 'admin-recovery', 'apply': True, 'accountId': ACCOUNT,
            'expectedVersion': 1, 'requestId': ORG, 'identityVerified': True}
FIRST = {'command': 'first-super', 'apply': True}
PREVIEW = {'command': 'auth-cutover', 'apply': False, 'mode': 'cutover'}
CONFIRMED = {'apply': True, 'confirm': 'e' * 64}


class OperatorGuards(unittest.TestCase):
    def config(self):
        return {'operatorUid': 1002, 'machineIdSha256': hashlib.sha256(b'fixture').hexdigest(),
                  'containerId': 'a' * 64, 'bundleSha256': 'b' * 64, 'releaseId': 'c' * 64,
                  'caddyConfigSha256': 'd' * 64, 'image': 'registry.example/team/console@sha256:' + 'e' * 64,
                  'databaseStartedAt': '1234567890.000000'}

    def test_config_binds_operator_machine_release_and_bundle(self):
        config = self.config()
        host.config_for_operator(config, 1002, b'fixture\n')
        host.config_for_operator({**config, 'access': PINS}, 1002, b'fixture')
        for change in [{'organizationId': 'invalid'}, {'requestSha256': 'a' * 63},
                       {'targetKeySha256': 'x' * 64}, {'operatorUid': 1001}]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                host.config_for_operator({**config, 'access': {**PINS, **change}}, 1002, b'fixture')
        for changes, uid, machine in [({}, 1003, b'fixture'), ({}, 1002, b'other'),
                                     ({'operatorUid': True}, 1002, b'fixture'),
                                     ({'containerId': 'name'}, 1002, b'fixture'),
                                     ({'image': 'registry.example/team/console:latest'}, 1002, b'fixture'),
                                     ({'databaseStartedAt': 'now'}, 1002, b'fixture'),
                                     ({'extra': True}, 1002, b'fixture')]:
            with self.subTest(changes=changes, uid=uid, machine=machine), self.assertRaises(ValueError):
                host.config_for_operator({**config, **changes}, uid, machine)

    def test_files_reject_links_permissions_owner_and_oversize(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'request'
            file.write_bytes(b'{}'); file.chmod(0o600)
            self.assertEqual(host.protected_read(file, os.getuid()), b'{}')
            for uid, limit in [(os.getuid() + 1, 8192), (os.getuid(), 1)]:
                with self.assertRaises(ValueError):
                    host.protected_read(file, uid, limit)
            file.chmod(0o644)
            with self.assertRaises(ValueError):
                host.protected_read(file, os.getuid())
            file.chmod(0o600)
            link = Path(directory) / 'link'
            link.symlink_to(file)
            with self.assertRaises(OSError):
                host.protected_read(link, os.getuid())
            link.unlink(); os.link(file, link)
            with self.assertRaises(ValueError):
                host.protected_read(file, os.getuid())

    def test_request_requires_explicit_apply_and_audit_context(self):
        request = {'args': ['mfa-reset', '--account-id', '1', '--expected-version', '3', '--apply'],
                   'approvalReference': 'P06-D/review-1', 'reason': '승인된 회수 검증'}
        host.request_for_operator(request)
        for changes in [{'reason': ' '}, {'approvalReference': ''}, {'args': request['args'][:-1]},
                        {'args': request['args'] + ['--config', 'override']}, {'extra': 1}]:
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                host.request_for_operator({**request, **changes})

    def test_access_requires_exact_action_and_invocation_mode(self):
        approval = {'approvalReference': 'P12/approved', 'reason': '격리 검증'}
        revoke = {**PREVIEW, **CONFIRMED, 'allConsole': True}
        for action in [PREVIEW, revoke, {**PREVIEW, 'mode': 'abort'}, {**revoke, 'mode': 'abort'},
                       TRANSFER, {**TRANSFER, **CONFIRMED}, FIRST, RECOVERY]:
            with self.subTest(action=action['command'], apply=action['apply']):
                request = {**approval, 'action': action}
                host.request_for_operator(request, check=not action['apply'])
                with self.assertRaises(ValueError):
                    host.request_for_operator(request, check=action['apply'])
        for action in [{**FIRST, 'apply': False}, {**RECOVERY, 'apply': False},
                       {**RECOVERY, 'identityVerified': False}, {**FIRST, 'operatorUid': 1001},
                       {**FIRST, 'targetKey': KEY.decode()}, {**PREVIEW, 'mode': 'legacy'},
                       {**PREVIEW, 'allConsole': True}, {**revoke, 'allConsole': False},
                       {**revoke, 'confirm': 'bad'}, {**TRANSFER, 'plan': []},
                       {**TRANSFER, 'confirm': 'e' * 64}, {**FIRST, 'command': 'unknown'}]:
            with self.subTest(command=action['command']), self.assertRaises(ValueError):
                host.request_for_operator({**approval, 'action': action}, check=not action['apply'])
        with self.assertRaises(ValueError):
            host.request_for_operator({**approval, 'args': ['mfa-reset', '--apply']}, check=True)

    def test_bootstrap_status_and_recipient_do_not_publish_private_fields(self):
        approval = {'approvalReference': 'BWG-505', 'reason': 'test'}
        status = {'command': 'bootstrap-status', 'apply': False}
        first = {'command': 'accept-first', 'apply': True, 'recipientUid': 1003, 'grantId': ORG}
        role = {'command': 'prepare-role', 'apply': True, 'recipientUid': 1003,
                'role': 'editor', 'permission': {'HomeCarousel': ['read']}}
        for action, result in [(status, {'state': 'registered'}), (first, {}),
                               ({**first, 'command': 'accept-recovery'}, {}), (role, {'roleId': ACCOUNT})]:
            host.request_for_operator({**approval, 'action': action}, not action['apply'])
            success = {'success': True, **result}
            self.assertEqual(host.access_result(action, success, 1002), (success, None))
            with self.assertRaises(ValueError):
                host.access_result(action, {**success, 'secret': 'never-output'}, 1002)
        for action in [{**first, 'grantId': 'invalid'}, {**first, 'recipientUid': True},
                       {**role, 'otp': '123456'}, {**status, 'apply': True}]:
            with self.assertRaises(ValueError):
                host.request_for_operator({**approval, 'action': action})
        self.assertNotIn('targetKey', host.access_payload(status, PINS, 1002))
        with self.assertRaises(ValueError):
            host.access_payload(first, PINS, 1003)

    def test_personal_session_rechecks_target_and_only_passes_private_fields_to_worker(self):
        action = {'command': 'accept-first', 'apply': True, 'recipientUid': 1003, 'grantId': ORG}
        payload = {'access': {'action': action, 'operatorUid': 1002}}
        private = {'step': 'begin', 'token': 'never-output'}
        def session(actual, uid, invoke):
            self.assertEqual((actual, uid), (action, 1002))
            self.assertEqual(invoke(private), {'success': True, 'secret': 'never-output'})
            return {'success': True}
        with patch.object(host, 'root_parents'), patch.object(host, 'protected_read'), \
                patch.object(host.runpy, 'run_path', return_value={'run_session': session}), \
                patch.object(host, 'inspect_target') as inspect, patch.object(host, 'invoke_worker') as worker:
            worker.return_value = {'success': True, 'secret': 'never-output'}
            self.assertEqual(host.personal_session({}, b'', payload), {'success': True})
            inspect.assert_called_once()
            self.assertEqual(worker.call_args.args[2]['access']['private'], private)
            self.assertNotIn('private', payload['access'])

    def test_access_uses_pinned_key_and_private_confirmation(self):
        with patch.object(host, 'root_parents'), patch.object(host, 'protected_read', return_value=KEY + b'\n') as read, \
                patch.object(host, 'private_line') as line:
            access = host.access_payload(PREVIEW, PINS, 1002)
            self.assertEqual(access, {'operatorUid': 1002, 'organizationId': ORG, 'action': PREVIEW})
            read.assert_not_called()
            access = host.access_payload(TRANSFER, PINS, 1002)
            self.assertEqual(access['targetKey'], KEY.decode())
            self.assertNotIn('credentials', access)
            with self.assertRaises(ValueError):
                host.access_payload(FIRST, {**PINS, 'targetKeySha256': '0' * 64}, 1002)
            line.assert_not_called()
            line.side_effect = [ORG, ACCOUNT, 'one@example.invalid', 'two@example.invalid']
            with self.assertRaises(ValueError):
                host.access_payload(RECOVERY, PINS, 1002)
            self.assertEqual(host.access_payload(RECOVERY, PINS, 1002)['operatorUid'], 1002)
            with self.assertRaises(ValueError):
                host.access_payload(FIRST, PINS, 1002)

    def test_access_rejects_unexpected_output_and_only_delivers_links_privately(self):
        token = ACCOUNT + '.' + 't' * 43
        with patch.object(host, 'deliver_link', return_value='private-path') as deliver:
            for action, response in [
                (FIRST, {'success': False, 'token': token}),
                (FIRST, {'success': True, 'token': token, 'password': 'unsafe'}),
                (FIRST, {'success': False, 'code': 'never-print@example.invalid'}),
                (FIRST, {'success': False, 'code': 'PRIVATE_DIAGNOSTIC'}),
                (TRANSFER, {'success': True, 'token': token}),
                (TRANSFER, {'success': False, 'issues': {'UNEXPECTED': 'unsafe'}}),
                (TRANSFER, {'success': True, 'confirm': 'invalid'}),
                (PREVIEW, {'success': True, 'sessions': 'unsafe'}),
                (PREVIEW, {'success': True, 'scope': 'all-console', 'mode': 'abort'}),
            ]:
                with self.subTest(command=action['command']), self.assertRaises(ValueError):
                    host.access_result(action, response, 1002)
            deliver.assert_not_called()
            for action in (FIRST, RECOVERY):
                output, path = host.access_result(action, {'success': True, 'token': token}, 1002)
                self.assertEqual(output, {'success': True, 'delivery': 'private-file'})
                self.assertEqual(path, 'private-path')
                deliver.assert_called_with(action['command'], token, 1002)

    def test_access_apply_pins_request_and_keeps_private_fields_out_of_audit(self):
        request = Path('synthetic-request')
        body = json.dumps({'action': FIRST, 'approvalReference': 'P12/approved', 'reason': '격리 검증'}).encode()
        config = {**self.config(), 'bundleSha256': hashlib.sha256(b'fixture').hexdigest(),
                  'access': {**PINS, 'requestSha256': hashlib.sha256(body).hexdigest()}}
        files = {host.CONFIG: json.dumps(config).encode(), host.BUNDLE: b'fixture',
                 host.TARGET_KEY: KEY, request: body + b' '}
        token = ACCOUNT + '.' + 't' * 43
        hidden = ['invite@example.invalid'] * 2 + ['actor@example.invalid', 'fixture-password', '654321']
        with (patch.object(host, 'os') as system, patch.object(host, 'AUDIT') as audit,
              patch.object(host, 'root_parents'), patch.object(host.fcntl, 'flock'),
              patch.object(host.pwd, 'getpwnam', return_value=SimpleNamespace(pw_uid=1002)),
              patch.object(Path, 'read_bytes', return_value=b'fixture'),
              patch.object(host, 'protected_read', side_effect=lambda p, *a, **kw: files[p]),
              patch.object(host, 'private_line', side_effect=hidden),
              patch.object(host, 'inspect_target') as inspect,
              patch.object(host, 'audit_write') as write,
              patch.object(host, 'deliver_link', return_value='private-link') as deliver,
              patch.object(host, 'command') as command, patch('builtins.print') as output):
            system.environ = {'SUDO_UID': '1002', 'SUDO_USER': 'fixture'}
            system.geteuid.return_value = 0
            audit.lstat.return_value = SimpleNamespace(st_mode=stat.S_IFDIR | 0o700, st_uid=0)
            system.fstat.return_value = SimpleNamespace(st_mode=stat.S_IFREG | 0o600, st_uid=0, st_nlink=1)
            with self.assertRaises(ValueError):
                host.apply(request)
            command.assert_not_called()
            files[request] = body
            command.return_value = SimpleNamespace(returncode=0, stdout=json.dumps({'success': True, 'token': token}))
            self.assertEqual(host.apply(request), 0)
            self.assertEqual(inspect.call_count, 3)
            self.assertEqual(write.call_count, 2)
            deliver.assert_called_once_with('first-super', token, 1002)
            args, data = command.call_args.args
            access = json.loads(data[8 + len(b'fixture'):])['access']
            self.assertEqual(access['operatorUid'], 1002)
            self.assertEqual(access['credentials']['password'], hidden[3])
            records = [call.args[1] for call in write.call_args_list]
            for private in [*hidden, KEY.decode(), token]:
                self.assertNotIn(private, json.dumps([records, args, output.call_args.args]))
            self.assertNotIn('private-link', json.dumps(records))

    def test_ingress_must_match_reviewed_closed_configuration(self):
        routes = {'routes': [{'match': [{'host': [host.HOST]}],
                              'handle': [{'handler': 'static_response', 'status_code': 403}]}]}
        digest = lambda value: hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
        host.verify_closed_ingress(routes, digest(routes))
        opened = copy.deepcopy(routes)
        opened['routes'][0]['handle'] = [{'handler': 'reverse_proxy', 'status_code': 403}]
        for value, fingerprint in [(opened, digest(opened)), (routes, '0' * 64),
                                   ({'routes': []}, digest({'routes': []}))]:
            with self.assertRaises(ValueError):
                host.verify_closed_ingress(value, fingerprint)

    def test_target_rejects_container_release_enrollment_and_port_drift(self):
        image = 'registry.example/team/console@sha256:' + 'e' * 64
        candidate = {'images': {'console': {'repository': 'registry.example/team/console', 'digest': 'sha256:' + 'e' * 64}}}
        config = {'containerId': 'a' * 64, 'image': image, 'caddyConfigSha256': 'fixture',
                  'releaseId': hashlib.sha256(json.dumps(candidate, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()}
        item = {'Id': 'a' * 64, 'Config': {'Image': image, 'User': 'node', 'Env': ['CONSOLE_MFA_ENROLLMENT_ENABLED=false']},
                'State': {'Running': True, 'Health': {'Status': 'healthy'}},
                'HostConfig': {'PortBindings': {'3000/tcp': [{'HostIp': '127.0.0.1', 'HostPort': '3001'}]}}}
        connection = MagicMock()
        connection.getresponse.return_value.status = 200
        with tempfile.TemporaryDirectory() as directory:
            state = Path(directory); (state / 'current-pair').mkdir()
            (state / 'current-pair/candidate.json').write_text(json.dumps(candidate))
            with patch.object(host, 'STATE', state), patch.object(host, 'command') as command,                  patch.object(host.http.client, 'HTTPConnection', return_value=connection),                  patch.object(host.json, 'load', return_value={}), patch.object(host, 'verify_closed_ingress'):
                command.return_value = SimpleNamespace(returncode=0, stdout=json.dumps([item]))
                host.inspect_target(config)
                closed = ['CONSOLE_AUTH_MODE=disabled', 'CONSOLE_MFA_ENROLLMENT_ENABLED=false',
                          'CONSOLE_ORIGIN=https://' + host.HOST]
                access = {**config, 'access': PINS}
                for env in [closed, closed[1:], closed[:-1], ['CONSOLE_AUTH_MODE=better-auth', *closed[1:]],
                            closed + ['CONSOLE_AUTH_MODE=disabled'], closed + ['CONSOLE_MFA_ENROLLMENT_ENABLED=true'],
                            closed + ['CONSOLE_ORIGIN=https://other.invalid'],
                            closed + ['CONSOLE_LOCAL_BETTER_AUTH_SECRET=invalid'],
                            closed + ['CONSOLE_BETTER_AUTH_ORGANIZATION_ID=' + ORG]]:
                    command.return_value.stdout = json.dumps([{**item, 'Config': {**item['Config'], 'Env': env}}])
                    if env == closed:
                        host.inspect_target(access)
                    else:
                        with self.subTest(env=env), self.assertRaises(ValueError):
                            host.inspect_target(access)
                for path, replacement in [(('Id',), 'other'), (('Config', 'Image'), image + '1'),
                                           (('Config', 'User'), 'root'), (('Config', 'Env'), ['CONSOLE_MFA_ENROLLMENT_ENABLED=true']),
                                           (('State', 'Health', 'Status'), 'starting'), (('HostConfig', 'PortBindings'), {})]:
                    changed = copy.deepcopy(item); parent = changed
                    for key in path[:-1]: parent = parent[key]
                    parent[path[-1]] = replacement
                    command.return_value.stdout = json.dumps([changed])
                    with self.subTest(path=path), self.assertRaises(ValueError):
                        host.inspect_target(config)
                command.return_value.stdout = json.dumps([item])
                with self.assertRaises(ValueError):
                    host.inspect_target({**config, 'releaseId': '0' * 64})
                (state / 'pending-pair').touch()
                with self.assertRaises(ValueError):
                    host.inspect_target(config)

    def test_attempt_is_exclusive_and_durable_before_retry(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'attempt.started.json'
            host.audit_write(file, {'operationId': 'fixture'})
            self.assertEqual(file.stat().st_mode & 0o777, 0o600)
            with self.assertRaises(FileExistsError):
                host.audit_write(file, {'operationId': 'replacement'})
            self.assertEqual(json.loads(file.read_text())['operationId'], 'fixture')

    def test_deployment_principal_cannot_enter_operator_path(self):
        with patch.object(os, 'geteuid', return_value=0), patch.dict(os.environ, {'SUDO_UID': '1001', 'SUDO_USER': 'ocarun'}):
            with self.assertRaises(ValueError):
                host.apply(Path('/nonexistent/request'))


if __name__ == '__main__':
    unittest.main()
