/**
 * /api/audit-logs
 *
 * Persistent multi-role operational audit log endpoint backed by Cloudflare D1.
 * Captures minute field-level changes across all staff roles for the Super Admin console.
 * Auto-bootstraps the audit_logs table if migration 0004 hasn't been manually applied yet.
 */

import { successResponse, errorResponse, handleCors } from '../../_shared/responses';
import { parseJsonFields, buildInsertQuery, generateId } from '../../_shared/db';

interface Env {
  DB: D1Database;
}

const AUDIT_TABLE_DDL = `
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
`;

async function ensureAuditTable(db: D1Database) {
  await db.prepare(AUDIT_TABLE_DDL).run();
}

const getClientIp = (request: Request): string => {
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp) return cfIp;
  const xff = request.headers.get('X-Forwarded-For');
  if (xff) return xff.split(',')[0].trim();
  return 'edge-session';
};

export const onRequestOptions: PagesFunction<Env> = async () => handleCors();

export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    await ensureAuditTable(context.env.DB);
    const url = new URL(context.request.url);
    const role = url.searchParams.get('role');
    const moduleName = url.searchParams.get('module');
    const severity = url.searchParams.get('severity');
    const limitParam = Number(url.searchParams.get('limit') || 250);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 500) : 250;

    const conditions: string[] = [];
    const bindings: any[] = [];

    if (role && role !== 'all') {
      conditions.push('actor_role = ?');
      bindings.push(role);
    }
    if (moduleName && moduleName !== 'all') {
      conditions.push('module = ?');
      bindings.push(moduleName);
    }
    if (severity && severity !== 'all') {
      conditions.push('severity = ?');
      bindings.push(severity);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `SELECT * FROM audit_logs ${whereClause} ORDER BY created_at DESC LIMIT ?`;
    bindings.push(limit);

    const { results } = await context.env.DB.prepare(sql).bind(...bindings).all();
    const parsed = (results || []).map((row: any) => parseJsonFields(row, 'audit_logs'));
    return successResponse(parsed);
  } catch (err: any) {
    console.error('GET /api/audit-logs error:', err);
    return errorResponse(err.message || 'Failed to fetch audit logs', 'DB_ERROR', 500);
  }
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    await ensureAuditTable(context.env.DB);
    const body = await context.request.json().catch(() => null);
    if (!body) return errorResponse('Missing audit log payload', 'BAD_REQUEST', 400);

    const entries = Array.isArray(body) ? body : [body];
    const requestIp = getClientIp(context.request);
    const requestUa = context.request.headers.get('User-Agent') || '';
    const inserted: any[] = [];

    for (const raw of entries) {
      if (!raw?.action) continue;
      const now = new Date();
      const row = {
        id: raw.id || `audit-${generateId()}`,
        action: String(raw.action).slice(0, 500),
        summary: raw.summary ? String(raw.summary).slice(0, 800) : null,
        admin_name: String(raw.admin_name || raw.adminName || 'Admin').slice(0, 120),
        actor_email: raw.actor_email || raw.actorEmail || null,
        actor_role: String(raw.actor_role || raw.actorRole || 'admin'),
        module: String(raw.module || 'system'),
        entity_type: raw.entity_type || raw.entityType || null,
        entity_id: raw.entity_id || raw.entityId || null,
        entity_label: raw.entity_label || raw.entityLabel || null,
        severity: String(raw.severity || 'info'),
        changes: Array.isArray(raw.changes) ? raw.changes.slice(0, 40) : [],
        metadata: raw.metadata && typeof raw.metadata === 'object' ? raw.metadata : {},
        ip_address: raw.ip_address && raw.ip_address !== '0.0.0.0' ? raw.ip_address : requestIp,
        user_agent: raw.user_agent || raw.userAgent || requestUa.slice(0, 240),
        date_label: raw.date_label || raw.date || now.toLocaleDateString('en-IN'),
        time_label:
          raw.time_label ||
          raw.time ||
          now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        created_at: raw.created_at || raw.createdAt || now.toISOString(),
      };

      const { sql, values } = buildInsertQuery('audit_logs', row);
      await context.env.DB.prepare(sql).bind(...values).run();
      inserted.push(row);
    }

    return successResponse(Array.isArray(body) ? inserted : inserted[0], 201);
  } catch (err: any) {
    console.error('POST /api/audit-logs error:', err);
    return errorResponse(err.message || 'Failed to record audit log', 'DB_ERROR', 500);
  }
};

export const onRequestDelete: PagesFunction<Env> = async (context) => {
  try {
    await ensureAuditTable(context.env.DB);
    await context.env.DB.prepare('DELETE FROM audit_logs').run();
    return successResponse({ cleared: true });
  } catch (err: any) {
    console.error('DELETE /api/audit-logs error:', err);
    return errorResponse(err.message || 'Failed to clear audit logs', 'DB_ERROR', 500);
  }
};
