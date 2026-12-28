"""Local AsyncSSH test server for Maozi blog deployment integration tests.

Provides password + public-key authentication, real local shell exec, and a
standard local-filesystem SFTP server. Only listens on 127.0.0.1.
"""
import asyncio
import sys
import asyncssh

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 2223
USERNAME = 'deploy'
PASSWORD = 'maozi-test-pass'
CLIENT_PUB = '/tmp/maozi-sshd/client_ed25519.pub'
with open(CLIENT_PUB, 'rb') as fh:
    ALLOWED_KEY = asyncssh.import_public_key(fh.read())


def log(*args):
    print(*args, flush=True)


class TestServer(asyncssh.SSHServer):
    def begin_auth(self, username):
        return True

    def password_auth_supported(self):
        return True

    def validate_password(self, username, password):
        ok = username == USERNAME and password == PASSWORD
        log('AUTH password', username, 'OK' if ok else 'FAIL')
        return ok

    def public_key_auth_supported(self):
        return True

    def validate_public_key(self, username, key):
        ok = username == USERNAME and key == ALLOWED_KEY
        log('AUTH publickey', username, 'OK' if ok else 'FAIL')
        return ok

    def kbdint_auth_supported(self):
        return True

    def get_kbdint_challenge(self, username, lang, submethods):
        return ('', '', '', [('Password: ', False)])

    def validate_kbdint_response(self, username, responses):
        ok = username == USERNAME and responses == [PASSWORD]
        log('AUTH kbdint', username, 'OK' if ok else 'FAIL')
        return ok


async def handle_process(process):
    command = process.command or ''
    log('EXEC', repr(command[:160]))
    proc = await asyncio.create_subprocess_shell(
        command,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    out, err = await proc.communicate()
    if out:
        process.stdout.write(out)
    if err:
        process.stderr.write(err)
    process.exit(proc.returncode if proc.returncode is not None else 1)


async def main():
    await asyncssh.create_server(
        TestServer,
        '127.0.0.1',
        PORT,
        server_host_keys=['/tmp/maozi-sshd/host_async_ed25519'],
        process_factory=handle_process,
        sftp_factory=lambda chan, env=None: asyncssh.SFTPServer(chan),
        encoding=None,
    )
    log('READY on 127.0.0.1:%d' % PORT)
    await asyncio.Event().wait()


if __name__ == '__main__':
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
