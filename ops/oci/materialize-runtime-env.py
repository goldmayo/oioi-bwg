#!/usr/bin/env python3
"""Build one app's temporary raw env; never print Vault values or errors."""
import base64
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import quote, urlsplit

SECRETS = {
    'web': {'DB_APP_PASSWORD', 'AUTH_SECRET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'},
    'console': {'DB_APP_PASSWORD', 'CONSOLE_AUTH_SECRET', 'CONSOLE_MFA_ENCRYPTION_KEY',
                'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'FIREBASE_SERVICE_ACCOUNT_JSON',
                'CONSOLE_WAVEFORM_RUNNER_TOKEN', 'GA4_SERVICE_ACCOUNT_JSON',
                'CONSOLE_INVITATION_EMAIL_JSON', 'CONSOLE_BETTER_AUTH_SECRET'},
}
CONSOLE_PUBLIC = {'CONSOLE_ORIGIN', 'CONSOLE_MFA_ENROLLMENT_ENABLED', 'CONSOLE_OPERATOR_ENABLED',
                  'CONSOLE_AUTH_MODE', 'CONSOLE_BETTER_AUTH_ORGANIZATION_ID',
                  'R2_ENDPOINT', 'R2_BUCKET', 'ASSETS_PUBLIC_BASE_URL', 'CONSOLE_PUSH_ENABLED',
                  'FIREBASE_PROJECT_ID', 'FIREBASE_API_KEY', 'FIREBASE_APP_ID',
                  'FIREBASE_MESSAGING_SENDER_ID', 'FIREBASE_VAPID_PUBLIC_KEY',
                  'CONSOLE_WAVEFORM_RUNNER_ENABLED', 'CONSOLE_WAVEFORM_GENERATION_ENABLED',
                  'CONSOLE_WAVEFORM_ALLOWED_VIDEO_IDS', 'GA4_PROPERTY_ID',
                  'CONSOLE_INVITATION_EMAIL_ENABLED'}


def require(condition):
    if not condition:
        raise ValueError('Invalid runtime configuration')


def require_auth_key(key):
    decoded = base64.b64decode(key, validate=True)
    require(len(decoded) == 32 and base64.b64encode(decoded).decode() == key)


def require_invitation_email(raw):
    mail = json.loads(raw)
    require(isinstance(mail, dict) and mail.keys() == {
        'tenancyId', 'userId', 'fingerprint', 'privateKey',
        'region', 'compartmentId', 'senderAddress',
    } and all(isinstance(value, str) and value.strip() for value in mail.values()))
    for kind in ('tenancy', 'user', 'compartment'):
        require(re.fullmatch(rf'ocid1\.{kind}\.[a-z0-9.-]+', mail[kind + 'Id']))
    require(re.fullmatch(r'(?:[A-Fa-f0-9]{2}:){15}[A-Fa-f0-9]{2}', mail['fingerprint']))
    require(re.fullmatch(r'[a-z]+(?:-[a-z0-9]+)+-[0-9]+', mail['region']))
    # Match the invitation adapter's z.email() format.
    require(re.fullmatch(r"(?!\.)(?!.*\.\.)[\w'+.-]*[\w+-]@(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}",
                         mail['senderAddress'], re.ASCII | re.IGNORECASE))

    # Check PEM framing only. Key ownership, fingerprint and sender approval need separate checks.
    lines = mail['privateKey'].rstrip().splitlines()
    if lines[-1] == 'OCI_API_KEY':
        lines.pop()
    require(len(lines) >= 3 and lines[0] in {'-----BEGIN PRIVATE KEY-----', '-----BEGIN RSA PRIVATE KEY-----'})
    require(lines[-1] == lines[0].replace('BEGIN', 'END'))
    require(base64.b64decode(''.join(lines[1:-1]), validate=True))


def require_console_https(origin):
    require(origin.scheme == 'https' and origin.hostname not in {'127.0.0.1', 'localhost', '::1'})


def console_auth_secrets(public, mapping, origin):
    mode = public.get('CONSOLE_AUTH_MODE')
    require(mode in {None, 'disabled', 'better-auth'})
    if mode is not None:
        require(public['CONSOLE_MFA_ENROLLMENT_ENABLED'] == 'false')
    organization = public.get('CONSOLE_BETTER_AUTH_ORGANIZATION_ID')
    if mode != 'better-auth':
        require(organization is None and 'CONSOLE_BETTER_AUTH_SECRET' not in mapping)
        return set()
    require_console_https(origin)
    require(organization and
            re.fullmatch(r'[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}', organization))
    return {'CONSOLE_BETTER_AUTH_SECRET'}


def read_env(path):
    values = {}
    for line in Path(path).read_text(encoding='utf-8').splitlines():
        if not line or line.startswith('#'):
            continue
        require(re.fullmatch(r'[A-Z][A-Z0-9_]*=[^\r\n\x00]*', line))
        key, value = line.split('=', 1)
        require(key not in values)
        values[key] = value
    return values


def materialize(app, public_path, map_path, output):
    require(app in SECRETS)
    public, mapping = read_env(public_path), read_env(map_path)
    require(not (public.keys() & (SECRETS['web'] | SECRETS['console'] | {'DATABASE_URL'})))
    require(mapping.keys() <= SECRETS[app])
    if app == 'web':
        require(not any(key.startswith(('CONSOLE_', 'GA4_')) for key in public))
        required = {'DB_APP_PASSWORD', 'AUTH_SECRET'}
    else:
        require(public.keys() <= CONSOLE_PUBLIC)
        value = public.get('CONSOLE_ORIGIN', '')
        origin = urlsplit(value)
        host = f'[{origin.hostname}]' if ':' in (origin.hostname or '') else origin.hostname
        port = origin.port
        authority = f'{host}:{port}' if port and port != (443 if origin.scheme == 'https' else 80) else host
        require((origin.scheme == 'https' or
                 (origin.scheme == 'http' and origin.hostname in {'127.0.0.1', 'localhost', '::1'}))
                and origin.hostname and re.fullmatch(r'[a-z0-9.:-]+', origin.hostname)
                and not origin.username and not origin.password
                and value in {f'{origin.scheme}://{authority}', f'{origin.scheme}://{authority}/'})
        if port is not None:
            require(0 < port <= 65535)
        public.setdefault('CONSOLE_MFA_ENROLLMENT_ENABLED', 'false')
        require(public['CONSOLE_MFA_ENROLLMENT_ENABLED'] in {'true', 'false'})
        required = {'DB_APP_PASSWORD', 'CONSOLE_AUTH_SECRET', 'CONSOLE_MFA_ENCRYPTION_KEY',
                    'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'}
        required.update(console_auth_secrets(public, mapping, origin))
        public.setdefault('CONSOLE_OPERATOR_ENABLED', 'false')
        require(public['CONSOLE_OPERATOR_ENABLED'] in {'true', 'false'})
        public.setdefault('CONSOLE_PUSH_ENABLED', 'false')
        require(public['CONSOLE_PUSH_ENABLED'] in {'true', 'false'})
        if public['CONSOLE_PUSH_ENABLED'] == 'true':
            required.add('FIREBASE_SERVICE_ACCOUNT_JSON')
            require(all(public.get(name, '').strip() for name in (
                'FIREBASE_PROJECT_ID', 'FIREBASE_API_KEY', 'FIREBASE_APP_ID',
                'FIREBASE_MESSAGING_SENDER_ID', 'FIREBASE_VAPID_PUBLIC_KEY')))
        if 'GA4_PROPERTY_ID' in public:
            require(re.fullmatch(r'[0-9]+', public['GA4_PROPERTY_ID']))
            required.add('GA4_SERVICE_ACCOUNT_JSON')
        else:
            require('GA4_SERVICE_ACCOUNT_JSON' not in mapping)
        invitation_email = public.get('CONSOLE_INVITATION_EMAIL_ENABLED', 'false')
        require(invitation_email in {'true', 'false'})
        if invitation_email == 'true':
            require_console_https(origin)
            required.add('CONSOLE_INVITATION_EMAIL_JSON')
        else:
            require('CONSOLE_INVITATION_EMAIL_JSON' not in mapping)
        for flag in ('CONSOLE_WAVEFORM_RUNNER_ENABLED', 'CONSOLE_WAVEFORM_GENERATION_ENABLED'):
            if flag in public:
                require(public[flag] in {'true', 'false'})
        runner = public.get('CONSOLE_WAVEFORM_RUNNER_ENABLED') == 'true'
        generation = public.get('CONSOLE_WAVEFORM_GENERATION_ENABLED') == 'true'
        ids = public.get('CONSOLE_WAVEFORM_ALLOWED_VIDEO_IDS', '')
        require(not ids or all(re.fullmatch(r'[A-Za-z0-9_-]{11}', value) for value in ids.split(',')))
        require(not generation or (runner and ids))
        if runner:
            required.add('CONSOLE_WAVEFORM_RUNNER_TOKEN')
        else:
            require('CONSOLE_WAVEFORM_RUNNER_TOKEN' not in mapping)
        require(public.get('R2_BUCKET', '').strip())
        for name in ('R2_ENDPOINT', 'ASSETS_PUBLIC_BASE_URL'):
            asset_url = urlsplit(public.get(name, ''))
            require(asset_url.scheme == 'https' and asset_url.hostname and
                    not asset_url.username and not asset_url.password and
                    not asset_url.query and not asset_url.fragment)
    require(required <= mapping.keys())
    require(len(set(mapping.values())) == len(mapping))
    require(all(re.fullmatch(r'ocid1\.vaultsecret\.[a-z0-9.-]+', value) for value in mapping.values()))
    host, port, name, user = (os.environ[key] for key in
                             ('DATABASE_HOST', 'DATABASE_PORT', 'DATABASE_NAME', 'DATABASE_USER'))
    require(re.fullmatch(r'[A-Za-z0-9.-]+', host) and re.fullmatch(r'[0-9]{1,5}', port)
            and 0 < int(port) <= 65535 and re.fullmatch(r'[A-Za-z0-9_-]+', name) and user == 'oioi_app')
    values = dict(public)
    for key, ocid in mapping.items():
        result = subprocess.run(['oci', 'secrets', 'secret-bundle', 'get', '--auth', 'instance_principal',
                                 '--secret-id', ocid, '--stage', 'CURRENT', '--query',
                                 'data."secret-bundle-content".content', '--raw-output'],
                                capture_output=True, check=True, timeout=60)
        value = base64.b64decode(result.stdout.strip(), validate=True).decode('utf-8')
        require(value and not any(character in value for character in '\r\n\x00'))
        values[key] = value
    if app == 'console':
        key = values['CONSOLE_MFA_ENCRYPTION_KEY']
        require_auth_key(key)
        require(key != values['CONSOLE_AUTH_SECRET'] and len(values['CONSOLE_AUTH_SECRET'].encode('utf-16-le')) >= 64)
        if 'CONSOLE_BETTER_AUTH_SECRET' in values:
            secret = values['CONSOLE_BETTER_AUTH_SECRET']
            require_auth_key(secret)
            require(secret not in {key, values['CONSOLE_AUTH_SECRET']})
        token = values.get('CONSOLE_WAVEFORM_RUNNER_TOKEN')
        if token is not None:
            require(re.fullmatch(r'[0-9a-f]{64}', token) and token != values['CONSOLE_AUTH_SECRET'])
        if 'GA4_SERVICE_ACCOUNT_JSON' in values:
            account = json.loads(values['GA4_SERVICE_ACCOUNT_JSON'])
            require(isinstance(account, dict) and account.get('type') == 'service_account'
                    and all(isinstance(account.get(field), str) and account[field].strip()
                            for field in ('client_email', 'private_key')))
        if 'CONSOLE_INVITATION_EMAIL_JSON' in values:
            require_invitation_email(values['CONSOLE_INVITATION_EMAIL_JSON'])
    password = values.pop('DB_APP_PASSWORD')
    values['DATABASE_URL'] = f'postgresql://{user}:{quote(password, safe="")}@{host}:{port}/{name}'
    required_keys = os.environ.get('REQUIRED_RUNTIME_KEYS', '').split()
    require(all(re.fullmatch(r'[A-Z][A-Z0-9_]*', key) and values.get(key) for key in required_keys))
    # The caller owns the protected temporary path and promotes it only after all preflight checks.
    with open(output, 'w', encoding='utf-8', opener=lambda path, flags: os.open(path, flags | os.O_NOFOLLOW, 0o600)) as file:
        os.fchmod(file.fileno(), 0o600)
        file.write(''.join(f'{key}={value}\n' for key, value in values.items()))


if __name__ == '__main__':
    try:
        require(len(sys.argv) == 5)
        materialize(*sys.argv[1:])
    except Exception:
        print('Runtime env materialization failed', file=sys.stderr)
        sys.exit(1)
