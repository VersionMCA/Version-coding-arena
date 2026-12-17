"""Trusted image entry point. No participant files are ever written onto the host."""
import json
import base64
import os
from pathlib import Path
import re
import resource
import subprocess
import sys

data = json.load(sys.stdin)
phase = data['phase']
MAX_ARTIFACT_BYTES = 8 * 1024 * 1024
root = Path('/work')
for file in data.get('files', []):
    path = file['path']
    parts = path.split('/')
    if any(not re.fullmatch(r'[A-Za-z0-9._-]+', p) or p in ('.', '..') for p in parts):
        raise ValueError('Unsafe path')
    target = root.joinpath(*parts)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(file['content'], encoding='utf-8')

entry = './' + data['entryFile']
if data['entryFile'] not in [f['path'] for f in data['files']]:
    raise ValueError('Missing entry file')
runtime = data['runtime']
if runtime == 'cpp':
    if phase == 'run_artifact':
        encoded = data.get('artifact', '')
        if not isinstance(encoded, str) or len(encoded) > (MAX_ARTIFACT_BYTES + 2) // 3 * 4:
            raise ValueError('Invalid compiled program')
        binary = base64.b64decode(encoded, validate=True)
        if len(binary) > MAX_ARTIFACT_BYTES or not binary.startswith(b'\x7fELF'):
            raise ValueError('Invalid compiled program')
        fd = os.open('/tmp/arena-program', os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o500)
        with os.fdopen(fd, 'wb') as program:
            program.write(binary)
    else:
        sources = ['./' + f['path'] for f in data['files'] if f['path'].endswith(('.cpp', '.cc', '.cxx'))]
        if not sources:
            sys.exit(65)
        # Compiler diagnostics never share stdout with the trusted artifact protocol.
        with open('/tmp/compiler-output', 'w+b') as diagnostics:
            compiled = subprocess.run(['g++', '-std=c++17', '-O0', '-o', '/tmp/arena-program', *sources],
                                      stdout=diagnostics, stderr=subprocess.STDOUT, check=False)
            size = diagnostics.tell()
            diagnostics.seek(0)
            sys.stderr.buffer.write(diagnostics.read(64 * 1024))
        if compiled.returncode or size > 64 * 1024:
            sys.exit(65)
        if phase == 'compile_artifact':
            program = Path('/tmp/arena-program')
            if program.stat().st_size > MAX_ARTIFACT_BYTES:
                sys.stderr.write('Compiled program exceeds 8 MiB.\n')
                sys.exit(65)
            sys.stdout.write(json.dumps({'format': 'arena-cpp-v1', 'binary': base64.b64encode(program.read_bytes()).decode('ascii')}))
            sys.exit(0)
    command = ['/tmp/arena-program']
elif runtime == 'python':
    if data['phase'] == 'compile':
        import py_compile
        for file in data['files']:
            if file['path'].endswith('.py'):
                py_compile.compile('./' + file['path'], cfile='/tmp/checked.pyc', doraise=True)
    command = ['python3', entry]
elif runtime == 'javascript':
    if data['phase'] == 'compile':
        for file in data['files']:
            if file['path'].endswith(('.js', '.cjs', '.mjs')):
                if subprocess.run(['node', '--check', './' + file['path']], check=False).returncode:
                    sys.exit(65)
    command = ['node', entry]
else:
    raise ValueError('Unsupported runtime')

if phase == 'compile':
    sys.exit(0)
# Replace the bootstrap so participant code cannot impersonate a JSON test-result protocol.
stdin = Path('/tmp/arena-stdin')
stdin.write_text(data['input'], encoding='utf-8')
fd = os.open(stdin, os.O_RDONLY)
os.dup2(fd, 0)
os.close(fd)
resource.setrlimit(resource.RLIMIT_CPU, (2, 2))
os.execvp(command[0], command)
