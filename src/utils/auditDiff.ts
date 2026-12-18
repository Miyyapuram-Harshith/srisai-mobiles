import { AuditFieldDiff, AuditLog, AuditModule, AuditSeverity } from '../types';

export interface DiffFieldSpec<T> {
  key: keyof T;
  label: string;
  currency?: boolean;
  summarizeDataUrl?: boolean;
}

const formatAuditValue = (val: unknown, options: { currency?: boolean; summarizeDataUrl?: boolean } = {}): string => {
  if (val === undefined || val === null || val === '') return 'Empty';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'number') {
    if (options.currency) return `₹${val.toLocaleString('en-IN')}`;
    return String(val);
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return '0 items';
    const hasDataUri = val.some(v => typeof v === 'string' && v.startsWith('data:'));
    if (hasDataUri || options.summarizeDataUrl) {
      const uploaded = val.filter(v => typeof v === 'string' && v.startsWith('data:')).length;
      const ext = val.length - uploaded;
      const parts: string[] = [];
      if (uploaded > 0) parts.push(`${uploaded} uploaded`);
      if (ext > 0) parts.push(`${ext} URL${ext > 1 ? 's' : ''}`);
      return `${val.length} photo${val.length > 1 ? 's' : ''}${parts.length ? ` (${parts.join(', ')})` : ''}`;
    }
    const joined = val.map(v => String(v)).join(', ');
    return joined.length > 70 ? `${val.length} items (${joined.slice(0, 56)}...)` : joined;
  }
  if (typeof val === 'object') {
    const str = JSON.stringify(val);
    return str.length > 70 ? `${str.slice(0, 67)}...` : str;
  }

  const str = String(val).trim();
  if (str.startsWith('data:image/')) {
    const kb = Math.max(1, Math.round((str.length * 0.75) / 1024));
    return `Uploaded image (~${kb} KB)`;
  }
  if (str.length > 85) {
    return `${str.slice(0, 82)}...`;
  }
  return str;
};

/**
 * Computes exact before -> after diffs between two versions of an entity
 * while collapsing base64 Data URLs into readable KB/photo summaries.
 */
export const computeFieldDiffs = <T extends Record<string, any>>(
  prev: T,
  next: T,
  fields: DiffFieldSpec<T>[]
): AuditFieldDiff[] => {
  const diffs: AuditFieldDiff[] = [];

  for (const spec of fields) {
    const rawBefore = prev?.[spec.key];
    const rawAfter = next?.[spec.key];

    if (JSON.stringify(rawBefore ?? null) === JSON.stringify(rawAfter ?? null)) {
      continue;
    }

    const formattedBefore = formatAuditValue(rawBefore, spec);
    const formattedAfter = formatAuditValue(rawAfter, spec);

    if (
      formattedBefore === formattedAfter &&
      (spec.summarizeDataUrl ||
        (typeof rawBefore === 'string' && rawBefore.startsWith('data:')) ||
        (Array.isArray(rawBefore) && rawBefore.some((v: unknown) => typeof v === 'string' && v.startsWith('data:'))))
    ) {
      diffs.push({
        field: String(spec.key),
        label: spec.label,
        before: `${formattedBefore} (previous)`,
        after: `${formattedAfter} (replaced/cropped)`,
      });
      continue;
    }

    diffs.push({
      field: String(spec.key),
      label: spec.label,
      before: formattedBefore,
      after: formattedAfter,
    });
  }

  return diffs;
};

export const formatDiffSummary = (diffs: AuditFieldDiff[], maxItems = 3): string => {
  if (!Array.isArray(diffs) || diffs.length === 0) return 'No field changes';
  const shown = diffs.slice(0, maxItems).map(d => `${d?.label || 'Field'}: ${d?.before ?? ''} → ${d?.after ?? ''}`);
  if (diffs.length > maxItems) {
    shown.push(`+${diffs.length - maxItems} more`);
  }
  return shown.join(' • ');
};

export const AUDIT_ROLE_META: Record<string, { label: string; color: string; bg: string }> = {
  super_admin: { label: 'Super Admin', color: '#7c3aed', bg: 'rgba(124, 58, 237, 0.12)' },
  manager: { label: 'Manager', color: '#2563eb', bg: 'rgba(37, 99, 235, 0.12)' },
  catalog_manager: { label: 'Catalog Mgr', color: '#059669', bg: 'rgba(5, 150, 105, 0.12)' },
  order_manager: { label: 'Order Mgr', color: '#0284c7', bg: 'rgba(2, 132, 199, 0.12)' },
  sales_staff: { label: 'Sales Staff', color: '#d97706', bg: 'rgba(217, 119, 6, 0.12)' },
  delivery_staff: { label: 'Delivery', color: '#ea580c', bg: 'rgba(234, 88, 12, 0.12)' },
  support_agent: { label: 'Support', color: '#0d9488', bg: 'rgba(13, 148, 136, 0.12)' },
  customer: { label: 'Customer', color: '#64748b', bg: 'rgba(100, 116, 139, 0.12)' },
  system: { label: 'System', color: '#64748b', bg: 'rgba(100, 116, 139, 0.12)' },
  admin: { label: 'Admin', color: '#2563eb', bg: 'rgba(37, 99, 235, 0.12)' },
};

export const AUDIT_MODULE_META: Record<AuditModule, { label: string; color: string; bg: string }> = {
  orders: { label: 'Orders & Dispatch', color: '#2563eb', bg: 'rgba(37, 99, 235, 0.1)' },
  devices: { label: 'Smartphones', color: '#059669', bg: 'rgba(5, 150, 105, 0.1)' },
  accessories: { label: 'Accessories', color: '#10b981', bg: 'rgba(16, 185, 129, 0.1)' },
  banners: { label: 'Hero Banners', color: '#d97706', bg: 'rgba(217, 119, 6, 0.1)' },
  flash_sales: { label: 'Flash Sales', color: '#ea580c', bg: 'rgba(234, 88, 12, 0.1)' },
  instagram: { label: 'Instagram Feed', color: '#db2777', bg: 'rgba(219, 39, 119, 0.1)' },
  staff: { label: 'Staff & Roles', color: '#dc2626', bg: 'rgba(220, 38, 38, 0.1)' },
  communications: { label: 'Comms & Store', color: '#7c3aed', bg: 'rgba(124, 58, 237, 0.1)' },
  settings: { label: 'Settings', color: '#4f46e5', bg: 'rgba(79, 70, 229, 0.1)' },
  system: { label: 'System', color: '#64748b', bg: 'rgba(100, 116, 139, 0.1)' },
};

export const AUDIT_SEVERITY_META: Record<AuditSeverity, { label: string; color: string; bg: string }> = {
  info: { label: 'Standard', color: '#2563eb', bg: 'rgba(37, 99, 235, 0.1)' },
  warning: { label: 'Modified', color: '#d97706', bg: 'rgba(245, 158, 11, 0.14)' },
  critical: { label: 'Critical', color: '#dc2626', bg: 'rgba(239, 68, 68, 0.14)' },
};

export const resolveAuditLogMeta = (log: AuditLog) => {
  const safeAdminName = String(log?.adminName || 'Admin');
  const safeAction = String(log?.action || '');
  const roleKey = String(log?.actorRole || (safeAdminName.toLowerCase().includes('super') ? 'super_admin' : 'admin')).toLowerCase();
  const role = AUDIT_ROLE_META[roleKey] || { label: roleKey.replace(/_/g, ' '), color: '#475569', bg: 'rgba(148, 163, 184, 0.14)' };

  let moduleKey: AuditModule = log?.module || 'system';
  if (!log?.module) {
    const lower = safeAction.toLowerCase();
    if (lower.includes('order') || lower.includes('refund') || lower.includes('invoice') || lower.includes('sms')) moduleKey = 'orders';
    else if (lower.includes('smartphone') || lower.includes('device') || lower.includes('catalog')) moduleKey = 'devices';
    else if (lower.includes('accessory')) moduleKey = 'accessories';
    else if (lower.includes('banner')) moduleKey = 'banners';
    else if (lower.includes('flash') || lower.includes('sale')) moduleKey = 'flash_sales';
    else if (lower.includes('instagram')) moduleKey = 'instagram';
    else if (lower.includes('employee') || lower.includes('role') || lower.includes('appointed') || lower.includes('admin')) moduleKey = 'staff';
    else if (lower.includes('whatsapp') || lower.includes('communication')) moduleKey = 'communications';
  }
  const moduleMeta = AUDIT_MODULE_META[moduleKey] || AUDIT_MODULE_META.system;

  const severityKey: AuditSeverity = log?.severity || 'info';
  const severity = AUDIT_SEVERITY_META[severityKey] || AUDIT_SEVERITY_META.info;

  return { roleKey, role, moduleKey, moduleMeta, severityKey, severity };
};
