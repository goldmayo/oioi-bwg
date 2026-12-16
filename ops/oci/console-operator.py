#!/usr/bin/env python3
"""Approved Console operations for personal SSH users only."""
import argparse
import datetime
import fcntl
import getpass
import hashlib
import http.client
import json
import os
from pathlib import Path
import pwd
import re
import runpy
import stat
import subprocess
import sys
import tempfile
import warnings

CONFIG = Path('/etc/oioibawige/console-operator.json')
TARGET_KEY = CONFIG.with_name('console-operator-target.key')
BUNDLE = Path('/usr/local/lib/oioibawige/console-operator.cjs')
RECIPIENT = BUNDLE.with_name('console-recipient.py')
PERSONAL = {'accept-first', 'accept-recovery', 'prepare-role'}
UUID = r'[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
AUDIT = Path('/var/lib/oioi-console-operator')
STATE = Path('/srv/oioibawige/deploy')
CONSOLE = 'oioi-bwg-development-console-1'
HOST = 'console.oioibawige.com'
SAFE_ENV = {'PATH': '/usr/sbin:/usr/bin:/sbin:/bin'}
TRANSFER_CODES = {'INVALID_CREDENTIAL', 'TRANSFER_CONFLICT', 'INVALID_ASSIGNMENT',
                  'TRANSFER_READ_FAILED', 'INELIGIBLE_ACCOUNT', 'SOURCE_CHANGED',
                  'OPERATOR_REJECTED', 'INVALID_ROLE', 'TRANSFER_WRITE_FAILED'}
ACCESS_CODES = TRANSFER_CODES | {'INVALID_REQUEST', 'INVALID_KEYS', 'DATABASE_TARGET_REJECTED',
                                 'CONFIRMATION_MISMATCH', 'STATE_CHANGED', 'OPERATION_FAILED',
                                 'DUPLICATE_ACCOUNT', 'LINK_DELIVERY_FAILED', 'SUPER_NOT_READY'}
LOADER = """const fs=require('node:fs'),Module=require('node:module');
const data=fs.readFileSync(0);if(data.length>8032768)throw Error('input');
const length=parseInt(data.subarray(0,8).toString(),16);
if(!Number.isInteger(length)||length<1||length>8000000)throw Error('length');
const m=new Module('/tmp/oioi-console-operator.cjs',module);
m.filename='/tmp/oioi-console-operator.cjs';
m.paths=['/app/node_modules/.pnpm/node_modules'];
m._compile(data.subarray(8,8+length).toString(),m.filename);
m.exports.run(JSON.parse(data.subarray(8+length))).then(v=>{
process.stdout.write(JSON.stringify(v));process.exitCode=v.success?0:1;
}).catch(()=>{process.stdout.write('{"success":false,"code":"OPERATION_FAILED"}');process.exitCode=1;});"""


def require(value):
    if not value:
        raise ValueError('OPERATOR_GUARD_REJECTED')


def protected_read(path, uid=0, limit=8192, mode=0o600):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        info = os.fstat(stream.fileno())
        require(stat.S_ISREG(info.st_mode) and info.st_uid == uid and
                stat.S_IMODE(info.st_mode) == mode and info.st_nlink == 1 and info.st_size <= limit)
        body = stream.read(limit + 1)
        require(len(body) <= limit)
        return body


def root_parents(path):
    for parent in path.parents:
        info = parent.lstat()
        require(stat.S_ISDIR(info.st_mode) and info.st_uid == 0 and not info.st_mode & 0o022)


def config_for_operator(config, uid, machine):
    require(set(config) - {'access'} == {'operatorUid', 'machineIdSha256', 'containerId', 'image',
                            'databaseStartedAt', 'bundleSha256', 'releaseId', 'caddyConfigSha256'})
    require(type(config['operatorUid']) is int and config['operatorUid'] == uid and uid >= 1000)
    require(config['machineIdSha256'] == hashlib.sha256(machine.strip()).hexdigest())
    for key in ('containerId', 'bundleSha256', 'releaseId', 'caddyConfigSha256'):
        require(isinstance(config[key], str) and re.fullmatch('[a-f0-9]{64}', config[key]))
    require(isinstance(config['image'], str) and re.fullmatch(
        r'[a-z0-9.-]+(?:/[a-z0-9._-]+)+@sha256:[a-f0-9]{64}', config['image']))
    require(isinstance(config['databaseStartedAt'], str) and
            re.fullmatch(r'\d+\.\d{6}', config['databaseStartedAt']))
    if 'access' in config:
        access = config['access']
        require(set(access) == {'organizationId', 'requestSha256', 'targetKeySha256'})
        require(re.fullmatch(UUID, access['organizationId']))
        for key in ('requestSha256', 'targetKeySha256'):
            require(re.fullmatch(r'[a-f0-9]{64}', access[key]))


def request_for_operator(request, check=False):
    require(set(request) == {'action' if 'action' in request else 'args', 'approvalReference', 'reason'})
    require(isinstance(request['approvalReference'], str) and
            re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._:/#-]{0,127}', request['approvalReference']))
    require(isinstance(request['reason'], str) and 0 < len(request['reason'].strip()) <= 200)
    if 'action' in request:
        action = request['action']
        require(isinstance(action, dict) and action['apply'] is (not check))
        name = action['command']
        fields = {'command', 'apply'}
        if name == 'bootstrap-status':
            require(check)
        elif name in PERSONAL:
            require(not check and type(action['recipientUid']) is int and
                    1000 <= action['recipientUid'] <= 2147483647)
            fields.add('recipientUid')
            if name == 'prepare-role':
                require(re.fullmatch('[a-z][a-z0-9_-]{0,62}', action['role']) and
                        isinstance(action['permission'], dict))
                fields.update(('role', 'permission'))
            else:
                require(re.fullmatch(UUID, action['grantId']))
                fields.add('grantId')
        elif name == 'auth-cutover':
            require(action['mode'] in ('abort', 'cutover'))
            fields.add('mode')
            if not check:
                require(action['allConsole'] is True)
                fields.add('allConsole')
        elif name == 'admin-transfer':
            require(isinstance(action['plan'], dict))
            fields.add('plan')
        elif name == 'admin-recovery':
            require(not check and action['identityVerified'] is True)
            fields.update(('accountId', 'requestId', 'expectedVersion', 'identityVerified'))
        else:
            require(name == 'first-super' and not check)
        if not check and name in ('auth-cutover', 'admin-transfer'):
            require(re.fullmatch('[0-9a-f]{64}', action['confirm']))
            fields.add('confirm')
        require(set(action) == fields)
        return
    require(not check)
    args = request['args']
    require(isinstance(args, list) and 1 <= len(args) <= 20 and
            all(isinstance(v, str) and 0 < len(v) <= 128 for v in args))
    require(args[0] in ('mfa-reset', 'account-access') and '--apply' in args)
    require('--config' not in args and '--reason-file' not in args)


def command(args, data=None):
    return subprocess.run(args, input=data, capture_output=True, env=SAFE_ENV, timeout=45)


def inspect_target(config):
    result = command(['docker', 'inspect', CONSOLE])
    require(result.returncode == 0)
    item = json.loads(result.stdout)[0]
    require(item['Id'] == config['containerId'] and item['Config']['Image'] == config['image'])
    require(item['State']['Running'] and item['State']['Health']['Status'] == 'healthy')
    require(item['Config']['User'] == 'node' and
            'CONSOLE_MFA_ENROLLMENT_ENABLED=false' in item['Config']['Env'])
    if 'access' in config:
        env = item['Config']['Env']
        for name, expected in (('CONSOLE_AUTH_MODE', 'disabled'), ('CONSOLE_MFA_ENROLLMENT_ENABLED', 'false')):
            require([v for v in env if v.startswith(name + '=')] == [name + '=' + expected])
        origins = [v for v in env if v.startswith('CONSOLE_ORIGIN=')]
        require(len(origins) == 1 and origins[0] in ('CONSOLE_ORIGIN=https://' + HOST,
                                                     'CONSOLE_ORIGIN=https://' + HOST + '/'))
        require(not any(v.startswith(('CONSOLE_LOCAL_BETTER_AUTH_', 'CONSOLE_BETTER_AUTH_')) for v in env))
    require(item['HostConfig']['PortBindings'] == {'3000/tcp': [{'HostIp': '127.0.0.1', 'HostPort': '3001'}]})
    require(not os.path.lexists(STATE / 'pending-pair'))
    candidate = json.loads((STATE / 'current-pair/candidate.json').read_text())
    release = hashlib.sha256(json.dumps(candidate, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()
    require(release == config['releaseId'])
    image = candidate['images']['console']
    require(image['repository'] + '@' + image['digest'] == config['image'])
    c = http.client.HTTPConnection('127.0.0.1', 2019, timeout=5)
    try:
        c.request('GET', '/config/'); response = c.getresponse()
        require(response.status == 200)
        routes = json.load(response)
    finally:
        c.close()
    verify_closed_ingress(routes, config['caddyConfigSha256'])


def verify_closed_ingress(routes, expected_hash):
    require(hashlib.sha256(json.dumps(routes, sort_keys=True, separators=(',', ':')).encode()).hexdigest() == expected_hash)
    matches = []
    def walk(value):
        if isinstance(value, dict):
            if HOST in json.dumps(value.get('match', [])):
                serialized = json.dumps(value)
                matches.append('reverse_proxy' not in serialized and
                               ('"status_code": 403' in serialized or '"status_code": "403"' in serialized))
            for child in value.values():
                walk(child)
        elif isinstance(value, list):
            for child in value:
                walk(child)
    walk(routes)
    require(matches and all(matches))


def audit_write(path, value):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'w') as stream:
        json.dump(value, stream)
        stream.flush()
        os.fsync(stream.fileno())
    directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)


def private_line(prompt):
    require(sys.stdin.isatty() and sys.stderr.isatty())
    with warnings.catch_warnings():
        warnings.simplefilter('error', getpass.GetPassWarning)
        value = getpass.getpass(prompt)
    require(0 < len(value) <= 1024)
    return value


def access_payload(action, pins, uid):
    name = action['command']
    access = {'action': action, 'operatorUid': uid, 'organizationId': pins['organizationId']}
    if name in ('auth-cutover', 'bootstrap-status'):
        return access
    if name in PERSONAL:
        require(action['recipientUid'] != uid and
                pwd.getpwuid(action['recipientUid']).pw_name not in ('root', 'ocarun', 'nobody'))
    root_parents(TARGET_KEY)
    key = protected_read(TARGET_KEY, limit=45).removesuffix(b'\n')
    require(hashlib.sha256(key).hexdigest() == pins['targetKeySha256'])
    access['targetKey'] = key.decode('ascii')
    if name == 'admin-recovery':
        require(private_line('Confirm account UUID: ').strip().lower() == action['accountId'])
    if name == 'first-super':
        email = private_line('Recipient: ').strip().lower()
        require(email == private_line('Confirm recipient: ').strip().lower())
        access['recipient'] = email
    if name == 'first-super' or (name == 'admin-transfer' and action['apply']):
        access['credentials'] = {'email': private_line('Operator email: '),
                                 'password': private_line('Password: '),
                                 'otp': private_line('TOTP: ')}
    return access


def deliver_link(name, token, uid):
    require(re.fullmatch(r'[a-f0-9-]{36}\.[a-zA-Z0-9_-]{43}', token))
    page = 'admin-invite' if name == 'first-super' else 'admin-recover'
    # Private, short-lived delivery outside the durable audit directory.
    folder = Path(tempfile.mkdtemp(prefix='console-link-', dir='/run'))
    path = folder / 'link.txt'
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, 'w') as file:
            file.write(f'https://{HOST}/{page}#token={token}\n')
            file.flush()
            os.fsync(fd)
            os.fchown(fd, uid, -1)
        os.chown(folder, uid, -1)
    except Exception:
        path.unlink(missing_ok=True)
        folder.rmdir()
        raise
    return str(path)


def access_result(action, value, uid):
    name = action['command']
    if name in PERSONAL or name == 'bootstrap-status':
        if value['success'] is False:
            require(set(value) == {'success', 'code'} and value['code'] in ACCESS_CODES)
        elif name == 'bootstrap-status':
            require(set(value) == {'success', 'state'} and
                    value['state'] in ('new', 'pending', 'registered', 'inconsistent'))
        elif name == 'prepare-role':
            require(set(value) == {'success', 'roleId'} and re.fullmatch(UUID, value['roleId']))
        else:
            require(set(value) == {'success'})
        return value, None
    if 'token' in value:
        require(value['success'] and set(value) == {'success', 'token'} and
                name in ('first-super', 'admin-recovery'))
        return {'success': True, 'delivery': 'private-file'}, deliver_link(name, value['token'], uid)
    if name in ('first-super', 'admin-recovery'):
        require(not value['success'])
    counts = {'total', 'skipped', 'ready', 'transferred', 'sessions', 'loginProofs', 'operators', 'push'}
    require(set(value) <= counts | {'success', 'code', 'confirm', 'issues', 'mode', 'scope', 'superReady', 'applied'})
    for field in counts & value.keys():
        require(type(value[field]) is int and value[field] >= 0)
    for field in {'superReady', 'applied'} & value.keys():
        require(type(value[field]) is bool)
    if 'code' in value:
        require(not value['success'] and value['code'] in ACCESS_CODES)
    if 'issues' in value:
        require(not value['success'] and all(k in TRANSFER_CODES and type(v) is int
                                             for k,v in value['issues'].items()))
    if 'mode' in value or 'scope' in value:
        require(value['mode'] == action['mode'] and value['scope'] == 'all-console')
    if value['success'] and name == 'auth-cutover':
        require(value['applied'] == action['apply'] and value['mode'] == action['mode'])
        require({'sessions', 'operators', 'loginProofs', 'push', 'superReady'} <= value.keys())
    if value['success'] and name == 'admin-transfer':
        require({'total', 'skipped', 'transferred' if action['apply'] else 'ready'} <= value.keys())
    if 'confirm' in value:
        require(not action['apply'] and value['success'] and re.fullmatch('[a-f0-9]{64}', value['confirm']))
    if value['success'] and not action['apply']:
        require('confirm' in value)
    return value, None


def invoke_worker(config, code, payload):
    encoded = json.dumps(payload).encode()
    require(len(encoded) <= 32768)
    result = command(['docker', 'exec', '-i', config['containerId'],
                      'node', '--input-type=commonjs', '-e', LOADER],
                     f'{len(code):08x}'.encode() + code + encoded)
    value = json.loads(result.stdout)
    require(type(value.get('success')) is bool)
    require(result.returncode == (0 if value['success'] else 1))
    inspect_target(config)
    return value


def personal_session(config, code, payload):
    root_parents(RECIPIENT)
    protected_read(RECIPIENT, limit=65536, mode=0o755)
    run_session = runpy.run_path(str(RECIPIENT))['run_session']
    access = payload['access']

    def invoke(private):
        # Recheck after each human interaction. Never return intermediate MFA data to the launcher.
        inspect_target(config)
        return invoke_worker(config, code, {**payload, 'access': {**access, 'private': private}})

    return run_session(access['action'], access['operatorUid'], invoke)


def apply(request_path, check=False):
    require(os.geteuid() == 0)
    uid = int(os.environ.get('SUDO_UID', '-1'))
    user = os.environ.get('SUDO_USER', '')
    require(user not in ('root', 'ocarun') and pwd.getpwnam(user).pw_uid == uid)
    for path in (CONFIG, BUNDLE, STATE / 'deployment.lock'):
        root_parents(path)
    config = json.loads(protected_read(CONFIG))
    config_for_operator(config, uid, Path('/etc/machine-id').read_bytes())
    body = protected_read(request_path, uid)
    request = json.loads(body)
    request_for_operator(request, check)
    operation = hashlib.sha256(body).hexdigest()
    access = 'access' in config
    require(access == ('action' in request))
    if access:
        require(config['access']['requestSha256'] == operation)
    code = protected_read(BUNDLE, limit=8000000)
    require(hashlib.sha256(code).hexdigest() == config['bundleSha256'])
    root_parents(AUDIT)
    if not AUDIT.exists():
        AUDIT.mkdir(mode=0o700)
    info = AUDIT.lstat()
    require(stat.S_ISDIR(info.st_mode) and info.st_uid == 0 and stat.S_IMODE(info.st_mode) == 0o700)
    fd = os.open(STATE / 'deployment.lock', os.O_RDWR | os.O_NOFOLLOW)
    try:
        info = os.fstat(fd)
        require(stat.S_ISREG(info.st_mode) and info.st_uid == 0 and
                not info.st_mode & 0o022 and info.st_nlink == 1)
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        inspect_target(config)
        # A preview is repeatable. A mutation retains the P06-D exclusive request ID.
        if check:
            operation = hashlib.sha256(body + os.urandom(32)).hexdigest()
        started = {'operatorUid': uid, 'utc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
                   'approvalReference': request['approvalReference'], 'operationId': operation}
        if access:
            action = request['action']
            if action['command'] in PERSONAL:
                started['recipientUid'] = action['recipientUid']
            started.update(command=action['command'], check=check, requestSha256=config['access']['requestSha256'],
                           releaseId=config['releaseId'])
            payload = {'scope': 'oci-console-access', 'serverStartedAt': config['databaseStartedAt'],
                       'access': access_payload(action, config['access'], uid)}
            inspect_target(config)
            details = {'reason': request['reason']}
        else:
            payload = {'scope': 'oci-console', 'args': request['args'],
                       'serverStartedAt': config['databaseStartedAt']}
            details = {'args': request['args'], 'reason': request['reason']}
        audit_write(AUDIT / (operation + '.started.json'), {**started, **details})
        link = None
        try:
            if access and action['command'] in PERSONAL:
                value = personal_session(config, code, payload)
            else:
                value = invoke_worker(config, code, payload)
            if access:
                value, link = access_result(action, value, uid)
            else:
                require(set(value) <= {'success', 'code', 'command', 'accountId', 'previousVersion',
                                       'version', 'previousRole', 'previousStatus', 'role', 'status'})
        except Exception:
            value = {'success': False, 'code': 'OUTCOME_UNCERTAIN'}
        audit_write(AUDIT / (operation + '.result.json'),
                    {**started, **{k: v for k,v in value.items() if k != 'confirm'}})
        print(json.dumps({**started, **value, **({'linkFile': link} if link else {})}))
        return 0 if value['success'] else 1
    finally:
        os.close(fd)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--request', required=True, type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--apply', action='store_true')
    mode.add_argument('--check', action='store_true')
    try:
        options = parser.parse_args()
        raise SystemExit(apply(options.request, options.check))
    except Exception:
        print(json.dumps({'success': False, 'code': 'OPERATOR_GUARD_REJECTED'}))
        raise SystemExit(1)
