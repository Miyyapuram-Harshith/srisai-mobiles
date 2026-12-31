"""Restore a trusted D1 SQL export into a disposable database, never the live store."""
import sqlite3
import sys
import tempfile
from pathlib import Path

with tempfile.TemporaryDirectory() as folder:
    db = sqlite3.connect(Path(folder) / "recovery.db")
    try:
        db.executescript(Path(sys.argv[1]).read_text(encoding="utf-8"))
        if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
            raise RuntimeError("Database integrity check failed")
        if db.execute("PRAGMA foreign_key_check").fetchone():
            raise RuntimeError("Inconsistent foreign keys")
        for table in ["products", "users", "orders", "accessories", "audit_logs"]:
            db.execute(f"SELECT count(*) FROM {table}").fetchone()
        print("Restored export passed schema, integrity and foreign key checks")
    finally:
        db.close()
