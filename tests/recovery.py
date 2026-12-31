import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

with tempfile.TemporaryDirectory() as tmp:
    source = sqlite3.connect(":memory:")
    for path in ['migrations/0001_initial_schema', 'migrations/0004_audit_logs',
                 'migrations/0090_cashfree_sandbox', 'migrations/0091_coupons', 'seed/0001_initial_data']:
        source.executescript(Path('db', path + '.sql').read_text())
    source.execute("INSERT INTO coupons(code,kind,value,minimum,cap,max_uses,expires_at,updated_by) "
                   "VALUES('TEST','fixed',25,100,0,1,unixepoch()+3600,'test')")
    source.execute("INSERT INTO coupon_redemptions(order_id,code,savings) VALUES('test','TEST',25)")
    dump = Path(tmp, 'sample.sql')
    dump.write_text('\n'.join(source.iterdump()))
    subprocess.run([sys.executable, 'scripts/verify-backup.py', str(dump)], check=True)
    restored = sqlite3.connect(':memory:')
    restored.executescript(dump.read_text())
    for table in ('products', 'orders', 'users'):
        query = f'SELECT * FROM {table} ORDER BY id'
        assert restored.execute(query).fetchall() == source.execute(query).fetchall()
    for table in ('coupons', 'coupon_events', 'coupon_redemptions'):
        query = f'SELECT * FROM {table}'
        assert restored.execute(query).fetchall() == source.execute(query).fetchall()
    print('Seed records match after recovery')
