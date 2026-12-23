CREATE TABLE IF NOT EXISTS cashfree_sandbox (
  id TEXT PRIMARY KEY,
  paise INTEGER NOT NULL CHECK (paise > 0),
  request_body TEXT NOT NULL,
  paid_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
