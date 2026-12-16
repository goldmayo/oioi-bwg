#!/usr/bin/env python3
"""One personal SSH terminal for one approved P06-D operation (Linux)."""
from contextlib import contextmanager
from datetime import datetime
import getpass
import json
import os
from pathlib import Path
import re
import signal
import socket
import stat
import struct
import sys
import tempfile
import time
import warnings

RUN = Path('/run')
LIMIT = 300
UUID = r'[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
MAC = r'[A-Za-z0-9_-]{43}'
SECRET = r'[A-Z2-7]{32}'
PAGES = {'accept-first': 'admin-invite', 'accept-recovery': 'admin-recover'}
CODES = {'INVALID_REQUEST', 'INVALID_KEYS', 'DATABASE_TARGET_REJECTED', 'STATE_CHANGED',
         'OPERATION_FAILED', 'INVALID_CREDENTIAL', 'DUPLICATE_ACCOUNT', 'SUPER_NOT_READY'}


def require(value):
    if not value:
        raise ValueError('RECIPIENT_REJECTED')


def interrupt(*_):
    raise InterruptedError('RECIPIENT_INTERRUPTED')


@contextmanager
def deadline():
    # Includes waiting for a connection, both worker invocations and all prompts.
    previous = {s: signal.signal(s, interrupt) for s in
                (signal.SIGALRM, signal.SIGHUP, signal.SIGTERM, signal.SIGTSTP)}
    try:
        signal.setitimer(signal.ITIMER_REAL, LIMIT)
        yield
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        for s, handler in previous.items():
            signal.signal(s, handler)


def shorten(expires):
    remaining = min(signal.getitimer(signal.ITIMER_REAL)[0], expires - time.time())
    require(remaining > 0)
    signal.setitimer(signal.ITIMER_REAL, remaining)


def check_peer(conn, expected):
    creds = conn.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, struct.calcsize('iII'))
    require(struct.unpack('iII', creds)[1] == expected)


def send(conn, obj):
    packet = json.dumps(obj, allow_nan=False).encode()
    require(len(packet) <= 8192 and conn.send(packet) == len(packet))


def receive(conn, fields=None):
    packet = conn.recv(8193)
    require(0 < len(packet) <= 8192)
    obj = json.loads(packet)
    require(type(obj) is dict)
    if fields is not None:
        require(obj.keys() == fields and all(type(v) is str and v for v in obj.values()))
    return obj


def check_action(action):
    uid = action['recipientUid']
    require(type(uid) is int and uid >= 1000 and action['apply'] is True)
    fields = {'command', 'apply', 'recipientUid'}
    if action['command'] == 'prepare-role':
        require(action.keys() == fields | {'role', 'permission'} and
                re.fullmatch('[a-z][a-z0-9_-]{0,62}', action['role']) and
                type(action['permission']) is dict)
    else:
        require(action.keys() == fields | {'grantId'} and action['command'] in PAGES and
                re.fullmatch(UUID, action['grantId']))
    return uid


def exchange(conn, action, invoke):
    send(conn, {**action, 'until': time.time() + signal.getitimer(signal.ITIMER_REAL)[0]})
    role = action['command'] == 'prepare-role'
    if role:
        private = receive(conn, {'email', 'password', 'otp'})
        private['step'] = 'role'
    else:
        first = action['command'] == 'accept-first'
        start = receive(conn, {'token'} if first else {'token', 'password'})
        require(re.fullmatch(re.escape(action['grantId']) + r'\.' + MAC, start['token']))
        setup = invoke({'step': 'begin', **start})
        if setup['success'] is False:
            return failure(setup)
        fields = {'success', 'secret', 'signature'}
        require(setup['success'] is True and setup.keys() in (fields, fields | {'expiresAt'}) and
                re.fullmatch(SECRET, setup['secret']) and re.fullmatch(MAC, setup['signature']))
        if 'expiresAt' in setup:
            expiry = datetime.fromisoformat(setup['expiresAt'].replace('Z', '+00:00'))
            require(expiry.tzinfo is not None)
            shorten(expiry.timestamp())
        send(conn, {'secret': setup['secret'],
                    'until': time.time() + signal.getitimer(signal.ITIMER_REAL)[0]})
        response = receive(conn, {'otp', 'password'} if first else {'otp'})
        private = {'step': 'complete', 'token': start['token'], 'secret': setup['secret'],
                   'signature': setup['signature'], **response}
    require(re.fullmatch('[0-9]{6}', private['otp']))
    result = invoke(private)
    if result['success'] is False:
        return failure(result)
    require(result['success'] is True)
    if role:
        require(result.keys() == {'success', 'roleId'} and re.fullmatch(UUID, result['roleId']))
    else:
        require(result.keys() == {'success'})
    return result


def failure(result):
    require(result.keys() == {'success', 'code'} and result['code'] in CODES)
    return result


def run_session(action, operator_uid, invoke):
    try:
        uid = check_action(action)
        require(os.geteuid() == 0 and type(operator_uid) is int and
                operator_uid >= 1000 and uid != operator_uid)
        with deadline(), socket.socket(socket.AF_UNIX, socket.SOCK_SEQPACKET) as listener:
            with tempfile.TemporaryDirectory(prefix='console-recipient-', dir=RUN) as directory:
                path = directory + '/peer'
                listener.bind(path)
                os.chmod(path, 0o600)
                os.chown(path, uid, -1)
                listener.listen(1)
                os.chmod(directory, 0o711)
                print(path, file=sys.stderr, flush=True)
                conn, _ = listener.accept()
                listener.close()
            with conn:
                check_peer(conn, uid)
                result = exchange(conn, action, invoke)
                # A disconnect after a committed operation must not change the audit result.
                try:
                    send(conn, {'success': result['success']})
                except OSError:
                    pass
                return result
    except (Exception, KeyboardInterrupt):
        pass
    # No worker exception, packet contents or secret-bearing exception chain may escape.
    raise ValueError('RECIPIENT_REJECTED')


def prompt(tty, label):
    with warnings.catch_warnings():
        warnings.simplefilter('error', getpass.GetPassWarning)
        return getpass.getpass(label + ' > ', stream=tty)


def interact(conn, tty, uid):
    action = receive(conn)
    shorten(action.pop('until'))
    require(check_action(action) == uid)
    command = action['command']
    if command == 'prepare-role':
        print('위임 역할 생성', action['role'], json.dumps(action['permission']), file=tty, flush=True)
        require(prompt(tty, '위 권한을 확인하고 역할 이름을 입력하세요') == action['role'])
        send(conn, {'email': prompt(tty, '이메일'), 'password': prompt(tty, '비밀번호'),
                    'otp': prompt(tty, '인증기 6자리 코드')})
    else:
        first = command == 'accept-first'
        print('최초 슈퍼관리자 등록' if first else '관리자 인증기 교체',
              action['grantId'], file=tty, flush=True)
        prefix = 'https://console.oioibawige.com/' + PAGES[command] + '#token='
        link = prompt(tty, '본인이 받은 전체 링크')
        require(re.fullmatch(re.escape(prefix + action['grantId']) + r'\.' + MAC, link))
        start = {'token': link[len(prefix):]}
        response = {}
        if first:
            password = prompt(tty, '새 비밀번호 (영문, 숫자, 특수문자 포함 10~32자)')
            require(password and password == prompt(tty, '새 비밀번호 확인'))
            response['password'] = password
        else:
            start['password'] = prompt(tty, '현재 비밀번호')
        send(conn, start)
        setup = receive(conn)
        require(setup.keys() == {'secret', 'until'} and re.fullmatch(SECRET, setup['secret']))
        shorten(setup['until'])
        try:
            print('\033[?1049h\033[2J\033[H인증기에 아래 키를 등록하세요.\n' + setup['secret'],
                  file=tty, flush=True)
            response['otp'] = prompt(tty, '새 인증기 6자리 코드')
        finally:
            print('\033[2J\033[H\033[?1049l', end='', file=tty, flush=True)
        send(conn, response)
    result = receive(conn)
    require(result.keys() == {'success'} and result['success'] is True)
    print('완료했습니다.', file=tty, flush=True)


def connect(path):
    uid = os.getuid()
    require(uid >= 1000 and uid == os.geteuid() and
            re.fullmatch(re.escape(str(RUN)) + r'/console-recipient-[a-z0-9_]+/peer', path))
    directory = Path(path).parent.lstat()
    require(stat.S_ISDIR(directory.st_mode) and directory.st_uid == 0 and
            stat.S_IMODE(directory.st_mode) == 0o711)
    endpoint = os.lstat(path)
    require(stat.S_ISSOCK(endpoint.st_mode) and endpoint.st_uid == uid and
            stat.S_IMODE(endpoint.st_mode) == 0o600)
    with deadline(), socket.socket(socket.AF_UNIX, socket.SOCK_SEQPACKET) as conn, \
            open('/dev/tty', 'w', encoding='utf-8') as tty:
        require(tty.isatty() and os.tcgetpgrp(tty.fileno()) == os.getpgrp())
        conn.connect(path)
        check_peer(conn, 0)
        interact(conn, tty, uid)


if __name__ == '__main__':
    try:
        require(len(sys.argv) == 3 and sys.argv[1] == '--connect')
        connect(sys.argv[2])
    except (Exception, KeyboardInterrupt):
        print('작업을 확인할 수 없습니다. 운영자에게 결과 확인을 요청하세요.', file=sys.stderr)
        raise SystemExit(1)
