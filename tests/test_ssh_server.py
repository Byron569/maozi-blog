"""Local AsyncSSH test server for Maozi blog deployment integration tests.

Provides password + public-key authentication, real local shell exec, and a
standard local-filesystem SFTP server. Only listens on 127.0.0.1.
"""
import asyncio
import os
import sys
from pathlib import Path
import asyncssh

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 2223
USERNAME = 'deploy'
PASSWORD = os.environ['MAOZI_TEST_PASS']
HOST_KEY = asyncssh.generate_private_key('ssh-ed25519')
CLIENT_KEY = asyncssh.generate_private_key('ssh-ed25519')
key_path = Path(os.environ['MAOZI_TEST_KEY'])
with key_path.open('xb') as key:
    os.fchmod(key.fileno(), 0o600)
    key.write(CLIENT_KEY.export_private_key())
ALLOWED_KEY = CLIENT_KEY.convert_to_public()


class TestServer(asyncssh.SSHServer):
    def begin_auth(self, username):
        return True

    def password_auth_supported(self):
        return True

    def validate_password(self, username, password):
        return username == USERNAME and password == PASSWORD

    def public_key_auth_supported(self):
        return True

    def validate_public_key(self, username, key):
        return username == USERNAME and key == ALLOWED_KEY

    def kbdint_auth_supported(self):
        return True

    def get_kbdint_challenge(self, username, lang, submethods):
        return ('', '', '', [('Password: ', False)])

    def validate_kbdint_response(self, username, responses):
        return username == USERNAME and responses == [PASSWORD]


async def handle_process(process):
    command = process.command or ''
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
    server = await asyncssh.create_server(
        TestServer,
        '127.0.0.1',
        PORT,
        server_host_keys=[HOST_KEY],
        process_factory=handle_process,
        sftp_factory=lambda chan, env=None: asyncssh.SFTPServer(chan),
        encoding=None,
    )
    print(server.get_port(), HOST_KEY.get_fingerprint(), flush=True)
    await asyncio.to_thread(sys.stdin.buffer.read)
    server.close()
    await server.wait_closed()


if __name__ == '__main__':
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
