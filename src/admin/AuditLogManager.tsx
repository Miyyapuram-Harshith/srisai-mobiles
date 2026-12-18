import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { AuditModule } from '../types';
import {
  AUDIT_MODULE_META,
  AUDIT_ROLE_META,
  formatDiffSummary,
  resolveAuditLogMeta,
} from '../utils/auditDiff';
import {
  ShieldCheck, Search, Trash2, Terminal, Users, Activity,
  RefreshCw, Download, ChevronDown, ChevronUp, Lock, ShieldAlert, ArrowRight
} from 'lucide-react';

export const AuditLogManager: React.FC = () => {
  const {
    auditLogs, clearAuditLogs, adminRole, currentUser, admins, refetchAuditLogs, showToast,
  } = useApp();

  const [activeView, setActiveView] = useState<'employee_tracking' | 'system_audit'>('system_audit');
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [adminFilter, setAdminFilter] = useState('all');
  const [moduleFilter, setModuleFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState('');
  const [expandedLogIds, setExpandedLogIds] = useState<Record<string, boolean>>({});
  const [isRefreshing, setIsRefreshing] = useState(false);

  const isSuperAdmin = currentUser?.role === 'super_admin' && adminRole === 'super_admin';

  if (!isSuperAdmin) {
    return (
      <div className="audit-restricted-card glass-card">
        <div className="audit-restricted-icon">
          <Lock size={26} />
        </div>
        <h3>Super Admin Clearance Required</h3>
        <p>
          Full multi-role activity logs, field-by-field change telemetry, and origin metadata are restricted strictly to Super Admin sessions.
        </p>
      </div>
    );
  }

  const toggleExpand = (id: string) => {
    setExpandedLogIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleRefreshFromCloud = async () => {
    setIsRefreshing(true);
    try {
      await refetchAuditLogs();
      showToast('Synced latest operational logs across all staff roles.', 'success');
    } catch {
      showToast('Unable to reach cloud audit endpoint.', 'error');
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleClearLogs = () => {
    if (window.confirm('WARNING: Permanently clear all operational audit logs? This action is irreversible.')) {
      clearAuditLogs();
      showToast('Operational audit feed cleared.', 'info');
    }
  };

  // Non-super-admin / staff actions
  const employeeLogs = auditLogs.filter(log => {
    const meta = resolveAuditLogMeta(log);
    return meta.roleKey !== 'super_admin' && meta.roleKey !== 'system';
  });

  const baseList = activeView === 'employee_tracking' && adminFilter === 'all' ? employeeLogs : auditLogs;

  const filteredLogs = baseList.filter(log => {
    const meta = resolveAuditLogMeta(log);
    const matchesSearch =
      !searchTerm.trim() ||
      log.action.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (log.summary || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (log.entityLabel || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.adminName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (log.actorEmail || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.ipAddress.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (log.changes || []).some(
        c =>
          c.label.toLowerCase().includes(searchTerm.toLowerCase()) ||
          c.before.toLowerCase().includes(searchTerm.toLowerCase()) ||
          c.after.toLowerCase().includes(searchTerm.toLowerCase())
      );

    const matchesRole = roleFilter === 'all' || meta.roleKey === roleFilter;
    const matchesAdmin = adminFilter === 'all' || log.adminName === adminFilter;
    const matchesModule = moduleFilter === 'all' || meta.moduleKey === moduleFilter;
    const matchesSeverity = severityFilter === 'all' || meta.severityKey === severityFilter;
    const matchesDate = !dateFilter || log.date === new Date(dateFilter).toLocaleDateString('en-IN');

    return matchesSearch && matchesRole && matchesAdmin && matchesModule && matchesSeverity && matchesDate;
  });

  const handleExportCsv = () => {
    const headers = ['Date', 'Time', 'Actor', 'Email', 'Role', 'Module', 'Severity', 'Entity', 'Action', 'Field Changes', 'Origin IP'];
    const escapeCsv = (val: string) => `"${String(val || '').replace(/"/g, '""')}"`;
    const rows = filteredLogs.map(log => {
      const meta = resolveAuditLogMeta(log);
      const changesText = (log.changes || []).map(c => `${c.label}: ${c.before} -> ${c.after}`).join(' | ');
      return [
        log.date,
        log.time,
        log.adminName,
        log.actorEmail || '',
        meta.role.label,
        meta.moduleMeta.label,
        meta.severity.label,
        log.entityLabel || log.entityId || '',
        log.action,
        changesText || log.summary || '',
        log.ipAddress,
      ].map(escapeCsv).join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `srisai-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${filteredLogs.length} audit event(s) to CSV.`, 'success');
  };

  // Unique staff actors across logs
  const uniqueActors = Array.from(new Set(auditLogs.map(l => l.adminName)));
  const actorCards = uniqueActors.map(actorName => {
    const logsForActor = auditLogs.filter(l => l.adminName === actorName);
    const latest = logsForActor[0];
    const resolvedMeta = latest ? resolveAuditLogMeta(latest) : null;
    const matchingAdmin = admins.find(
      a => a.name.toLowerCase() === actorName.toLowerCase() || a.email.toLowerCase() === (latest?.actorEmail || actorName).toLowerCase()
    );
    const modulesTouched = Array.from(new Set(logsForActor.map(l => resolveAuditLogMeta(l).moduleMeta.label))).slice(0, 3);
    const criticalCount = logsForActor.filter(l => resolveAuditLogMeta(l).severityKey === 'critical').length;

    return {
      name: actorName,
      email: latest?.actorEmail || matchingAdmin?.email || '',
      roleKey: resolvedMeta?.roleKey || matchingAdmin?.role || 'admin',
      roleMeta: resolvedMeta?.role || AUDIT_ROLE_META.admin,
      actionCount: logsForActor.length,
      criticalCount,
      modulesTouched,
      lastActive: latest ? `${latest.date} @ ${latest.time}` : 'N/A',
    };
  });

  const criticalEventsCount = auditLogs.filter(l => resolveAuditLogMeta(l).severityKey === 'critical').length;
  const totalFieldMutations = auditLogs.reduce((acc, l) => acc + (l.changes?.length || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Console Header */}
      <div className="audit-console-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h2 style={{ fontSize: '20px', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Activity size={21} style={{ color: 'var(--primary)' }} />
              <span>Operational Telemetry &amp; Audit Console</span>
            </h2>
            <span className="audit-super-pill">
              <Lock size={11} />
              <span>Super Admin Only</span>
            </span>
          </div>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
            Every field-level change across all staff roles (Managers, Catalog, Orders, Sales, Delivery, Support) persisted in real time.
          </p>
        </div>

        <div className="audit-header-actions">
          <button
            type="button"
            onClick={handleRefreshFromCloud}
            disabled={isRefreshing}
            className="premium-btn btn-secondary btn-compact"
            style={{ borderRadius: '10px', fontSize: '12px' }}
          >
            <RefreshCw size={14} className={isRefreshing ? 'ig-spin' : ''} />
            <span>{isRefreshing ? 'Syncing...' : 'Sync Logs'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredLogs.length === 0}
            className="premium-btn btn-secondary btn-compact"
            style={{ borderRadius: '10px', fontSize: '12px' }}
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>
          {auditLogs.length > 0 && (
            <button
              type="button"
              onClick={handleClearLogs}
              className="premium-btn btn-secondary btn-compact"
              style={{
                borderRadius: '10px',
                borderColor: 'rgba(239, 68, 68, 0.35)',
                color: 'var(--error)',
                background: 'rgba(239, 68, 68, 0.07)',
                fontSize: '12px',
              }}
            >
              <Trash2 size={14} />
              <span>Clear Feed</span>
            </button>
          )}
        </div>
      </div>

      {/* Telemetry Summary KPIs */}
      <div className="audit-kpi-grid">
        <div className="glass-card audit-kpi-card">
          <span className="audit-kpi-label">Logged Events</span>
          <strong className="audit-kpi-val">{auditLogs.length}</strong>
        </div>
        <div className="glass-card audit-kpi-card">
          <span className="audit-kpi-label">Staff / Actors Seen</span>
          <strong className="audit-kpi-val">{uniqueActors.length}</strong>
        </div>
        <div className="glass-card audit-kpi-card">
          <span className="audit-kpi-label">Exact Field Mutations</span>
          <strong className="audit-kpi-val" style={{ color: 'var(--primary)' }}>{totalFieldMutations}</strong>
        </div>
        <div className="glass-card audit-kpi-card">
          <span className="audit-kpi-label">Critical Role / Delete Alerts</span>
          <strong className="audit-kpi-val" style={{ color: criticalEventsCount > 0 ? 'var(--error)' : 'var(--success)' }}>
            {criticalEventsCount}
          </strong>
        </div>
      </div>

      {/* Mode Switch Tabs */}
      <div className="audit-mode-tabs">
        <button
          type="button"
          onClick={() => { setActiveView('system_audit'); setAdminFilter('all'); }}
          className={`premium-btn btn-compact ${activeView === 'system_audit' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ borderRadius: '10px', fontSize: '12.5px' }}
        >
          <ShieldCheck size={15} />
          <span>All Operational Events ({auditLogs.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveView('employee_tracking')}
          className={`premium-btn btn-compact ${activeView === 'employee_tracking' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ borderRadius: '10px', fontSize: '12.5px' }}
        >
          <Users size={15} />
          <span>Non-SuperAdmin Employee Tracker ({employeeLogs.length})</span>
        </button>
      </div>

      {/* Clickable Actor / Role Activity Cards */}
      {actorCards.length > 0 && (
        <div className="audit-actor-grid">
          {actorCards.map(actor => {
            const isSelected = adminFilter === actor.name;
            return (
              <button
                key={actor.name}
                type="button"
                onClick={() => setAdminFilter(isSelected ? 'all' : actor.name)}
                className={`audit-actor-card btn-compact${isSelected ? ' is-selected' : ''}`}
              >
                <div className="audit-actor-top">
                  <strong>{actor.name}</strong>
                  <span
                    className="audit-role-badge"
                    style={{ color: actor.roleMeta.color, backgroundColor: actor.roleMeta.bg }}
                  >
                    {actor.roleMeta.label}
                  </span>
                </div>
                {actor.email && <div className="audit-actor-email">{actor.email}</div>}
                {actor.modulesTouched.length > 0 && (
                  <div className="audit-actor-modules">
                    {actor.modulesTouched.join(' • ')}
                  </div>
                )}
                <div className="audit-actor-foot">
                  <span style={{ color: 'var(--primary)', fontWeight: 700 }}>{actor.actionCount} events</span>
                  {actor.criticalCount > 0 && (
                    <span style={{ color: 'var(--error)', fontWeight: 700 }}>{actor.criticalCount} critical</span>
                  )}
                  <span style={{ color: 'var(--text-muted)' }}>{actor.lastActive}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Multi-Axis Search & Filter Toolbar */}
      <div className="glass-card audit-toolbar">
        <div className="audit-search-wrap">
          <Search size={15} className="audit-search-icon" />
          <input
            type="text"
            className="input-field"
            placeholder="Search employee, item name, changed field, before/after value..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="input-field audit-select">
          <option value="all">All Roles</option>
          {Object.entries(AUDIT_ROLE_META).map(([key, meta]) => (
            <option key={key} value={key}>{meta.label}</option>
          ))}
        </select>

        <select value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} className="input-field audit-select">
          <option value="all">All Modules</option>
          {(Object.entries(AUDIT_MODULE_META) as [AuditModule, { label: string }][]).map(([key, meta]) => (
            <option key={key} value={key}>{meta.label}</option>
          ))}
        </select>

        <select value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)} className="input-field audit-select">
          <option value="all">All Severities</option>
          <option value="info">Standard</option>
          <option value="warning">Modified (Price/Stock/Status)</option>
          <option value="critical">Critical (Roles/Delete/Refund)</option>
        </select>

        <input
          type="date"
          className="input-field audit-date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          aria-label="Filter logs by date"
        />
      </div>

      {/* Results View */}
      {filteredLogs.length === 0 ? (
        <div className="glass-card" style={{ padding: '48px 20px', textAlign: 'center', borderRadius: '16px' }}>
          <Terminal size={38} strokeWidth={1.3} style={{ color: 'var(--text-muted)', marginBottom: '10px' }} />
          <p style={{ color: 'var(--text-muted)', fontSize: '13.5px', margin: 0 }}>
            No operational activity events match the active filters.
          </p>
        </div>
      ) : (
        <div className="glass-card" style={{ borderRadius: '16px', overflow: 'hidden', padding: 0 }}>
          {/* Desktop Structured Table */}
          <div className="desktop-only" style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-color)', backgroundColor: 'var(--bg-subtle)' }}>
                  <th style={{ padding: '12px 14px' }}>When</th>
                  <th style={{ padding: '12px 14px' }}>Actor &amp; Role</th>
                  <th style={{ padding: '12px 14px' }}>Module</th>
                  <th style={{ padding: '12px 14px' }}>Operation &amp; Field Changes</th>
                  <th style={{ padding: '12px 14px' }}>Origin IP</th>
                  <th style={{ padding: '12px 14px', textAlign: 'right' }}>Diffs</th>
                </tr>
              </thead>
              <tbody>
                {filteredLogs.map(log => {
                  const meta = resolveAuditLogMeta(log);
                  const hasDiffs = Boolean(log.changes && log.changes.length > 0);
                  const isExpanded = Boolean(expandedLogIds[log.id]);
                  return (
                    <React.Fragment key={log.id}>
                      <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                          <div style={{ fontWeight: 700, fontSize: '12.5px' }}>{log.date}</div>
                          <div style={{ color: 'var(--text-muted)', fontSize: '11px' }}>{log.time}</div>
                        </td>
                        <td style={{ padding: '12px 14px' }}>
                          <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>{log.adminName}</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px', flexWrap: 'wrap' }}>
                            <span
                              className="audit-role-badge"
                              style={{ color: meta.role.color, backgroundColor: meta.role.bg }}
                            >
                              {meta.role.label}
                            </span>
                            {log.actorEmail && (
                              <span style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>{log.actorEmail}</span>
                            )}
                          </div>
                        </td>
                        <td style={{ padding: '12px 14px' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                            <span
                              className="audit-role-badge"
                              style={{ color: meta.moduleMeta.color, backgroundColor: meta.moduleMeta.bg }}
                            >
                              {meta.moduleMeta.label}
                            </span>
                            <span
                              className="audit-severity-text"
                              style={{ color: meta.severity.color }}
                            >
                              {meta.severityKey === 'critical' && <ShieldAlert size={11} />}
                              <span>{meta.severity.label}</span>
                            </span>
                          </div>
                        </td>
                        <td style={{ padding: '12px 14px', maxWidth: '420px' }}>
                          <div style={{ fontWeight: 700, color: 'var(--text-main)', lineHeight: 1.35 }}>
                            {log.action}
                          </div>
                          {(log.summary || hasDiffs) && (
                            <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px', lineHeight: 1.4 }}>
                              {log.summary || formatDiffSummary(log.changes || [])}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>
                          <code className="audit-ip-code">{log.ipAddress}</code>
                        </td>
                        <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                          {hasDiffs ? (
                            <button
                              type="button"
                              onClick={() => toggleExpand(log.id)}
                              className="btn-compact audit-expand-btn"
                            >
                              <span>{log.changes!.length}</span>
                              {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                            </button>
                          ) : (
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>—</span>
                          )}
                        </td>
                      </tr>

                      {isExpanded && hasDiffs && (
                        <tr style={{ backgroundColor: 'var(--bg-subtle)', borderBottom: '1px solid var(--border-color)' }}>
                          <td colSpan={6} style={{ padding: '12px 18px' }}>
                            <div className="audit-diff-panel">
                              {log.changes!.map((diff, idx) => (
                                <div key={`${log.id}-${diff.field}-${idx}`} className="audit-diff-row">
                                  <span className="audit-diff-field">{diff.label}</span>
                                  <span className="audit-diff-before">{diff.before}</span>
                                  <ArrowRight size={13} className="audit-diff-arrow" />
                                  <span className="audit-diff-after">{diff.after}</span>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile-First Interactive Timeline Cards */}
          <div className="mobile-only-flex audit-mobile-list">
            {filteredLogs.map(log => {
              const meta = resolveAuditLogMeta(log);
              const hasDiffs = Boolean(log.changes && log.changes.length > 0);
              const isExpanded = Boolean(expandedLogIds[log.id]);
              return (
                <div key={log.id} className="audit-mobile-card">
                  <div className="audit-mobile-card-top">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span
                        className="audit-role-badge"
                        style={{ color: meta.role.color, backgroundColor: meta.role.bg }}
                      >
                        {meta.role.label}
                      </span>
                      <span
                        className="audit-role-badge"
                        style={{ color: meta.moduleMeta.color, backgroundColor: meta.moduleMeta.bg }}
                      >
                        {meta.moduleMeta.label}
                      </span>
                    </div>
                    <span className="audit-mobile-time">{log.date} • {log.time}</span>
                  </div>

                  <div className="audit-mobile-action">{log.action}</div>

                  {(log.summary || hasDiffs) && (
                    <div className="audit-mobile-summary">
                      {log.summary || formatDiffSummary(log.changes || [])}
                    </div>
                  )}

                  {hasDiffs && (
                    <button
                      type="button"
                      onClick={() => toggleExpand(log.id)}
                      className="btn-compact audit-expand-btn"
                      style={{ alignSelf: 'flex-start' }}
                    >
                      <span>{isExpanded ? 'Hide exact field diffs' : `Inspect ${log.changes!.length} field change${log.changes!.length === 1 ? '' : 's'}`}</span>
                      {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    </button>
                  )}

                  {isExpanded && hasDiffs && (
                    <div className="audit-diff-panel">
                      {log.changes!.map((diff, idx) => (
                        <div key={`${log.id}-m-${diff.field}-${idx}`} className="audit-diff-row">
                          <span className="audit-diff-field">{diff.label}</span>
                          <span className="audit-diff-before">{diff.before}</span>
                          <ArrowRight size={12} className="audit-diff-arrow" />
                          <span className="audit-diff-after">{diff.after}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="audit-mobile-foot">
                    <span>
                      <strong>{log.adminName}</strong>
                      {log.actorEmail ? ` (${log.actorEmail})` : ''}
                    </span>
                    <code className="audit-ip-code">{log.ipAddress}</code>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
