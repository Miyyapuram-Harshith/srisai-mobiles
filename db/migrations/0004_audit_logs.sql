-- Migration 0004: Super Admin Multi-Role Operational Audit Logs Table

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  summary TEXT,
  admin_name TEXT NOT NULL,
  actor_email TEXT,
  actor_role TEXT DEFAULT 'admin' NOT NULL,
  module TEXT DEFAULT 'system' NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  entity_label TEXT,
  severity TEXT DEFAULT 'info' NOT NULL,
  changes TEXT DEFAULT '[]' NOT NULL,
  metadata TEXT DEFAULT '{}' NOT NULL,
  ip_address TEXT DEFAULT '0.0.0.0' NOT NULL,
  user_agent TEXT,
  date_label TEXT,
  time_label TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_role ON audit_logs(actor_role);
CREATE INDEX IF NOT EXISTS idx_audit_logs_module ON audit_logs(module);
CREATE INDEX IF NOT EXISTS idx_audit_logs_severity ON audit_logs(severity);
