import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

with tempfile.TemporaryDirectory() as tmp:
    source = sqlite3.connect(":memory:")
    for path in ['migrations/0001_initial_schema', 'migrations/0004_audit_logs',
                 'migrations/0090_cashfree_sandbox', 'seed/0001_initial_data']:
        source.executescript(Path('db', path + '.sql').read_text())
    dump = Path(tmp, 'sample.sql')
    dump.write_text('\n'.join(source.iterdump()))
    subprocess.run([sys.executable, 'scripts/verify-backup.py', str(dump)], check=True)
    restored = sqlite3.connect(':memory:')
    restored.executescript(dump.read_text())
    for table in ('products', 'orders', 'users'):
        query = f'SELECT * FROM {table} ORDER BY id'
        assert restored.execute(query).fetchall() == source.execute(query).fetchall()
    print('Seed records match after recovery')
