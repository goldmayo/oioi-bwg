from contextlib import redirect_stderr, redirect_stdout
import importlib.util
import io
import os
from pathlib import Path
import pty
import select
import socket
import stat
import tempfile
import time
import unittest
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location('recipient', 'ops/oci/console-recipient.py')
host = importlib.util.module_from_spec(spec)
spec.loader.exec_module(host)

GRANT = '019a0170-0000-7000-8000-000000000001'
TOKEN = GRANT + '.' + 'A' * 43
LINK = 'https://console.oioibawige.com/admin-invite#token=' + TOKEN
SECRET = 'B' * 32
SETUP = {'success': True, 'secret': SECRET, 'signature': 'C' * 43}
FIRST = {'command': 'accept-first', 'apply': True, 'recipientUid': 1001, 'grantId': GRANT}
RECOVERY = {**FIRST, 'command': 'accept-recovery'}
ROLE = {'command': 'prepare-role', 'apply': True, 'recipientUid': 1001, 'role': 'editor',
        'permission': {'HomeCarousel': ['read']}}
PASSWORD = 'Fixtur3!Text'
OTP = '123456'


class PrivateTerminal(unittest.TestCase):
    def setUp(self):
        self.server, self.client = socket.socketpair(socket.AF_UNIX, socket.SOCK_SEQPACKET)
        for sock in (self.server, self.client):
            sock.settimeout(1)
            self.addCleanup(sock.close)

    def test_worker_payloads_and_setup_projection(self):
        for action in (FIRST, RECOVERY):
            password = {'password': PASSWORD}
            start = {'token': TOKEN, **(password if action == RECOVERY else {})}
            complete = {'otp': OTP, **(password if action == FIRST else {})}
            host.send(self.client, start)
            host.send(self.client, complete)
            worker = Mock(side_effect=[SETUP, {'success': True}])
            with host.deadline():
                result = host.exchange(self.server, action, worker)
            self.assertEqual(result, {'success': True})
            received = host.receive(self.client)
            self.assertLessEqual(received.pop('until'), time.time() + 300)
            self.assertEqual(received, action)
            projected = host.receive(self.client)
            self.assertEqual(set(projected), {'secret', 'until'})
            self.assertEqual(projected['secret'], SECRET)
            self.assertEqual(worker.call_args_list[0].args[0], {'step': 'begin', **start})
            worker.assert_called_with({'step': 'complete', 'token': TOKEN, 'secret': SECRET,
                                       'signature': SETUP['signature'], **complete})

    def test_invalid_start_and_expiry(self):
        worker = Mock(return_value={**SETUP, 'expiresAt': '2020-01-01T00:00:00.000Z'})
        for packet in ({'token': 'x' + TOKEN[1:]}, {'token': TOKEN, 'signature': 'injected'}):
            host.send(self.client, packet)
            with self.assertRaises(ValueError):
                host.exchange(self.server, FIRST, worker)
        worker.assert_not_called()
        host.send(self.client, {'token': TOKEN, 'password': PASSWORD})
        with host.deadline(), self.assertRaises(ValueError):
            host.exchange(self.server, RECOVERY, worker)
        worker.assert_called_once()

    def test_begin_failure_exposes_only_approved_code(self):
        result = {'success': False, 'code': 'STATE_CHANGED'}
        host.send(self.client, {'token': TOKEN})
        self.assertEqual(host.exchange(self.server, FIRST, Mock(return_value=result)), result)
        host.send(self.client, {'token': TOKEN})
        with self.assertRaises(ValueError):
            host.exchange(self.server, FIRST, Mock(return_value={**result, 'setup': SECRET}))

    def test_private_terminal_does_not_echo_input(self):
        pid, terminal = pty.fork()
        if pid == 0:
            try:
                with host.deadline(), open('/dev/tty', 'w', encoding='utf-8') as tty:
                    ok = host.prompt(tty, 'fixture') == PASSWORD
                    print('finished', file=tty, flush=True)
                os._exit(0 if ok else 1)
            except BaseException:
                os._exit(2)
        status = None
        try:
            self.assertTrue(select.select([terminal], [], [], 3)[0])
            self.assertIn(b'fixture', os.read(terminal, 512))
            os.write(terminal, (PASSWORD + '\n').encode())
            output = b''
            while b'finished' not in output:
                self.assertTrue(select.select([terminal], [], [], 3)[0])
                output += os.read(terminal, 512)
            self.assertNotIn(PASSWORD.encode(), output)
            _, status = os.waitpid(pid, 0)
        finally:
            os.close(terminal)
            if status is None:
                os.waitpid(pid, 0)
        self.assertEqual(status, 0)

    def test_role_confirmation_and_result_allowlist(self):
        tty = io.StringIO()
        host.send(self.server, {**ROLE, 'until': time.time() + 60})
        host.send(self.server, {'success': True})
        with host.deadline(), patch.object(host, 'prompt', side_effect=['editor', 'a@example.invalid', PASSWORD, OTP]):
            host.interact(self.client, tty, 1001)
        self.assertIn('HomeCarousel', tty.getvalue())
        self.assertNotIn(PASSWORD, tty.getvalue())
        worker = Mock(return_value={'success': True, 'roleId': GRANT})
        self.assertEqual(host.exchange(self.server, ROLE, worker), worker.return_value)
        worker.assert_called_once_with({'step': 'role', 'email': 'a@example.invalid',
                                        'password': PASSWORD, 'otp': OTP})
        for result in (SETUP, {'success': True, 'roleId': GRANT, 'status': 'active'},
                       {'success': False, 'code': TOKEN}):
            worker.return_value = result
            host.send(self.client, {'email': 'a@example.invalid', 'password': PASSWORD, 'otp': OTP})
            with self.assertRaises(ValueError):
                host.exchange(self.server, ROLE, worker)

    def test_secret_cleared_on_interrupt_and_never_printed_to_stdio(self):
        tty, output = io.StringIO(), io.StringIO()
        host.send(self.server, {**FIRST, 'until': time.time() + 60})
        host.send(self.server, {'secret': SECRET, 'until': time.time() + 10})
        with host.deadline(), redirect_stdout(output), redirect_stderr(output), \
                patch.object(host, 'prompt', side_effect=[LINK, PASSWORD, PASSWORD, KeyboardInterrupt]), \
                self.assertRaises(KeyboardInterrupt):
            host.interact(self.client, tty, 1001)
        self.assertEqual('', output.getvalue())
        self.assertIn(SECRET, tty.getvalue())
        self.assertTrue(tty.getvalue().endswith('\033[2J\033[H\033[?1049l'))
        self.assertNotIn(PASSWORD, tty.getvalue())
        self.assertNotIn(TOKEN, tty.getvalue())

    def test_reject_wrong_page_grant_and_uid(self):
        for link in (LINK.replace('invite', 'recover'), LINK.replace('https:', 'http:'),
                     LINK.replace(GRANT, GRANT[:-1] + '2')):
            host.send(self.server, {**FIRST, 'until': time.time() + 60})
            with host.deadline(), patch.object(host, 'prompt', return_value=link), self.assertRaises(ValueError):
                host.interact(self.client, io.StringIO(), 1001)
        host.check_peer(self.server, os.getuid())
        with self.assertRaises(ValueError):
            host.check_peer(self.client, os.getuid() + 1)
        with self.assertRaises(ValueError):
            host.connect('/run/console-recipient-x/../peer')

    def test_socket_lifetime_peer_rejection_and_redaction(self):
        # Use an unprivileged temporary directory. Connect synchronously as the path is published.
        with tempfile.TemporaryDirectory() as root, patch.object(host, 'RUN', Path(root)), \
                patch.object(os, 'geteuid', return_value=0), patch.object(os, 'chown') as chown:
            for uid in (0, 999, 1002):
                with self.assertRaises(ValueError):
                    host.run_session({**FIRST, 'recipientUid': uid}, 1002, Mock())
            chown.assert_not_called()
            uid = max(os.getuid(), 1000)
            action = {**FIRST, 'recipientUid': uid}
            for peer in (uid + 1, uid):
                with socket.socket(socket.AF_UNIX, socket.SOCK_SEQPACKET) as client:
                    def publish(path, **kwargs):
                        self.assertIs(kwargs['file'], os.sys.stderr)
                        self.assertEqual(stat.S_IMODE(os.stat(path).st_mode), 0o600)
                        self.assertEqual(stat.S_IMODE(Path(path).parent.stat().st_mode), 0o711)
                        client.connect(path)
                        host.send(client, {'token': TOKEN})
                    worker = Mock(side_effect=ValueError(TOKEN))
                    with patch('builtins.print', side_effect=publish), \
                            patch.object(host, 'check_peer', side_effect=lambda c, u: host.require(peer == u)), \
                            self.assertRaises(ValueError) as error:
                        host.run_session(action, uid + 2, worker)
                    self.assertEqual(worker.call_count, int(uid == peer))
                    self.assertNotIn(TOKEN, str(error.exception))
                    self.assertIsNone(error.exception.__context__)
                    self.assertEqual(list(Path(root).iterdir()), [])

    def test_timeout_cleanup(self):
        with tempfile.TemporaryDirectory() as root, patch.object(host, 'RUN', Path(root)), \
                patch.object(os, 'geteuid', return_value=0), patch.object(os, 'chown'), \
                patch.object(host, 'LIMIT', 0.05), redirect_stderr(io.StringIO()):
            with self.assertRaises(ValueError):
                host.run_session(FIRST, 1002, Mock())
            self.assertEqual(list(Path(root).iterdir()), [])


if __name__ == '__main__':
    unittest.main()
