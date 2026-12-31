import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  formatDiffSummary,
  resolveAuditLogMeta,
  AUDIT_ROLE_META,
} from '../utils/auditDiff';
import { 
  ShoppingBag, ShieldAlert, Award, TrendingUp, 
  Smartphone, BarChart2, IndianRupee, Eye, Map, Clock,
  MessageCircle, RefreshCw, Truck, Package, Lock, ArrowRight,
  ChevronDown, ChevronUp, Search, ExternalLink
} from 'lucide-react';

function Metric({value, money=false}:{value:number;money?:boolean}) {
  const [shown,setShown] = useState(value);
  const previous = React.useRef(value);
  useEffect(() => {
    const from = previous.current;
    previous.current = value;
    if (from === value || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(value);
      return;
    }
    const start = performance.now();
    let frame: number;
    const tick = (now:number) => {
      const t = Math.min(1, Math.max(0, (now-start)/260));
      setShown(t === 1 ? value : Math.round(from+(value-from)*(1-(1-t)**3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  },[value]);
  return <span style={{fontVariantNumeric:'tabular-nums'}}>{money && '₹'}{shown.toLocaleString('en-IN')}</span>;
}

interface AdminDashboardProps {
  onOpenAuditLogs?: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onOpenAuditLogs }) => {
  const { 
    devices, orders, auditLogs, whatsAppAnalytics,
    refetchOrders, refetchProducts, refetchAccessories, refetchAuditLogs,
    currentUser, adminRole, showToast 
  } = useApp();

  const isSuperAdmin = currentUser?.role === 'super_admin' && adminRole === 'super_admin';

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState('');
  const [opsRoleFilter, setOpsRoleFilter] = useState<string>('all');
  const [opsModuleFilter, setOpsModuleFilter] = useState<string>('all');
  const [opsSearch, setOpsSearch] = useState<string>('');
  const [expandedOpsIds, setExpandedOpsIds] = useState<Record<string, boolean>>({});

  // Auto-refresh real-time data on mount
  useEffect(() => {
    handleRefresh(true);
  }, []);

  const handleRefresh = async (silent = false) => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        refetchOrders?.(),
        refetchProducts?.(),
        refetchAccessories?.(),
        ...(isSuperAdmin ? [refetchAuditLogs?.()] : [])
      ]);
      setLastRefreshed(new Date().toLocaleTimeString('en-IN'));
      if (!silent) {
        showToast('Dashboard metrics refreshed from database!', 'success');
      }
    } catch (err: any) {
      setLastRefreshed('');
      if (!silent) {
        showToast('Failed to refresh live data: ' + err.message, 'error');
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  // Metrics Calculations
  
  // Real-time Revenue & Orders Calculations
  const storeDay = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(date);
  const todayDateStr = storeDay(new Date());
  const validOrders = orders.filter(o => o.status !== 'cancelled' && o.status !== 'refunded' && o.paymentStatus === 'paid');
  const orderDay = (o: typeof orders[number]) => {
    const date = new Date(o.orderDate?.replace(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/, '$1T$2Z'));
    return Number.isFinite(date.getTime()) ? storeDay(date) : '';
  };
  const ordersToday = validOrders.filter(o => orderDay(o) === todayDateStr);
  const revenueToday = ordersToday.reduce((acc, o) => acc + (Number(o.total) || 0), 0);

  // Total products bought / units sold calculation
  const totalUnitsSold = validOrders.reduce((acc, o) => {
    if (Array.isArray(o.items)) {
      return acc + o.items.reduce((sum, item) => sum + (Number(item?.quantity) || 1), 0);
    }
    return acc;
  }, 0);

  const unitsSoldToday = ordersToday.reduce((acc, o) => {
    if (Array.isArray(o.items)) {
      return acc + o.items.reduce((sum, item) => sum + (Number(item?.quantity) || 1), 0);
    }
    return acc;
  }, 0);

  const totalRevenue = validOrders.reduce((acc, o) => acc + (Number(o.total) || 0), 0);

  // Average Order Value (AOV)
  const aov = validOrders.length > 0 ? Math.round(totalRevenue / validOrders.length) : 0;

  // Refunded amount

  // Status breakdown
  const pendingOrders = orders.filter(o => o.status === 'pending');
  const inTransitOrders = orders.filter(o => ['confirmed', 'packed', 'shipped', 'out_for_delivery'].includes(o.status));

  // Low stock warning list
  const lowStockProducts = devices.filter(d => d.stockCount <= 2 && d.status === 'available');

  // Popular and sales
  const mostViewed = [...devices].sort((a, b) => b.views - a.views).slice(0, 5);
  const bestSelling = [...devices].sort((a, b) => b.sales - a.sales).slice(0, 5);

  // Top Purchasing Cities (Null-Safe)
  const cityCount = validOrders.reduce((acc: Record<string, number>, o) => {
    let city = 'Store Pickup';
    if (o.shippingAddress && typeof o.shippingAddress === 'object' && o.shippingAddress.city) {
      city = o.shippingAddress.city;
    } else if (o.deliveryType === 'home_delivery') {
      city = 'Jagtial';
    }
    acc[city] = (acc[city] || 0) + 1;
    return acc;
  }, {});
  const topCities = Object.entries(cityCount).sort((a, b) => b[1] - a[1]).slice(0, 4);

  // Best Selling Brands list (Null-Safe)
  const brandSales = validOrders.reduce((acc: Record<string, number>, o) => {
    if (Array.isArray(o.items)) {
      o.items.forEach(item => {
        if (item && item.brand) {
          acc[item.brand] = (acc[item.brand] || 0) + (Number(item.quantity) || 1);
        }
      });
    }
    return acc;
  }, {});
  const bestBrands = Object.entries(brandSales).sort((a, b) => b[1] - a[1]).slice(0, 4);

  // 📈 REAL 7-DAY REVENUE CALCULATION
  const now = new Date();
  const chartData = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getTime() - (6 - i) * 86400000);
    const dateStr = storeDay(d);
    const dayLabel = d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short' });
    const dayRevenue = validOrders.filter(o => orderDay(o) === dateStr)
      .reduce((acc, o) => acc + (Number(o.total) || 0), 0);

    return {
      day: dayLabel,
      date: dateStr,
      revenue: dayRevenue
    };
  });

  const chartWidth = 500;
  const chartHeight = 160;
  const padding = 20;
  const graphWidth = chartWidth - padding * 2;
  const graphHeight = chartHeight - padding * 2;
  const maxVal = Math.max(...chartData.map(d => d.revenue), 10000);

  const points = chartData.map((d, i) => {
    const x = padding + (i * (graphWidth / (chartData.length - 1)));
    const y = chartHeight - padding - ((d.revenue / maxVal) * graphHeight);
    return `${x},${y}`;
  }).join(' ');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* Page Header with Real-Time Refresh Button */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span>SriSai Operations Dashboard</span>
            <span role="status" style={{fontSize: 12, color: isRefreshing ? 'var(--text-muted)' : lastRefreshed ? 'var(--success)' : 'var(--error)'}}>
            {isRefreshing ? 'SYNCING' : lastRefreshed ? 'SYNCED' : 'SYNC FAILED'}
          </span>
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
            {isRefreshing ? 'Checking store records…' : lastRefreshed ? 'Last refreshed at ' + lastRefreshed : 'Figures may be incomplete or outdated. Retry sync.'} Sales include only orders marked paid.
          </p>
        </div>

        <button
          onClick={() => handleRefresh(false)}
          disabled={isRefreshing}
          className="premium-btn btn-secondary"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '8px 16px',
            borderRadius: '12px',
            fontSize: '12px',
            fontWeight: 700
          }}
        >
          <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
          <span>{isRefreshing ? 'Refreshing...' : 'Sync Live Data'}</span>
        </button>
      </div>

      {/* 🚀 PRIMARY KPI GRID */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: '16px'
      }}>
        
        {/* Total Revenue */}
        <div className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '16px 20px' }}>
          <div style={{
            width: '42px', height: '42px', borderRadius: '10px',
            backgroundColor: 'rgba(16, 185, 129, 0.12)', color: 'var(--success)',
            display: 'flex', alignItems: 'center', justifySelf: 'center', justifyContent: 'center'
          }}>
            <IndianRupee size={20} />
          </div>
          <div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, display: 'block' }}>PAID ORDER VALUE</span>
            <span style={{ fontSize: '20px', fontWeight: 800 }}><Metric value={totalRevenue} money /></span>
          </div>
        </div>

        {/* Today's Revenue */}
        <div className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '16px 20px' }}>
          <div style={{
            width: '42px', height: '42px', borderRadius: '10px',
            backgroundColor: 'rgba(245, 158, 11, 0.12)', color: '#f59e0b',
            display: 'flex', alignItems: 'center', justifySelf: 'center', justifyContent: 'center'
          }}>
            <Clock size={20} />
          </div>
          <div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, display: 'block' }}>TODAY'S SALES ({ordersToday.length})</span>
            <span style={{ fontSize: '20px', fontWeight: 800 }}><Metric value={revenueToday} money /></span>
          </div>
        </div>

        {/* Total Orders */}
        <div className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '16px 20px' }}>
          <div style={{
            width: '42px', height: '42px', borderRadius: '10px',
            backgroundColor: 'rgba(59, 130, 246, 0.12)', color: 'var(--primary)',
            display: 'flex', alignItems: 'center', justifySelf: 'center', justifyContent: 'center'
          }}>
            <Package size={20} />
          </div>
          <div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, display: 'block' }}>TOTAL ORDERS</span>
            <span style={{ fontSize: '20px', fontWeight: 800 }}><Metric value={orders.length} /></span>
          </div>
        </div>

        {/* Units Sold / Products Bought */}
        <div className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '16px 20px' }}>
          <div style={{
            width: '42px', height: '42px', borderRadius: '10px',
            backgroundColor: 'rgba(99, 102, 241, 0.12)', color: '#6366f1',
            display: 'flex', alignItems: 'center', justifySelf: 'center', justifyContent: 'center'
          }}>
            <Smartphone size={20} />
          </div>
          <div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, display: 'block' }}>UNITS SOLD ({unitsSoldToday} today)</span>
            <span style={{ fontSize: '20px', fontWeight: 800 }}><Metric value={totalUnitsSold} /></span>
          </div>
        </div>

        {/* Pending Orders */}
        <div className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '16px 20px' }}>
          <div style={{
            width: '42px', height: '42px', borderRadius: '10px',
            backgroundColor: pendingOrders.length > 0 ? 'rgba(239, 68, 68, 0.12)' : 'rgba(16, 185, 129, 0.12)',
            color: pendingOrders.length > 0 ? 'var(--error)' : 'var(--success)',
            display: 'flex', alignItems: 'center', justifySelf: 'center', justifyContent: 'center'
          }}>
            <ShoppingBag size={20} />
          </div>
          <div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, display: 'block' }}>PENDING ORDERS</span>
            <span style={{ fontSize: '20px', fontWeight: 800, color: pendingOrders.length > 0 ? 'var(--error)' : 'inherit' }}>
              <Metric value={pendingOrders.length} />
            </span>
          </div>
        </div>

        {/* In-Transit Orders */}
        <div className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '16px 20px' }}>
          <div style={{
            width: '42px', height: '42px', borderRadius: '10px',
            backgroundColor: 'rgba(6, 182, 212, 0.12)', color: '#06b6d4',
            display: 'flex', alignItems: 'center', justifySelf: 'center', justifyContent: 'center'
          }}>
            <Truck size={20} />
          </div>
          <div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, display: 'block' }}>IN DISPATCH / TRANSIT</span>
            <span style={{ fontSize: '20px', fontWeight: 800 }}><Metric value={inTransitOrders.length} /></span>
          </div>
        </div>

        {/* Average Order Value (AOV) */}
        <div className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '16px 20px' }}>
          <div style={{
            width: '42px', height: '42px', borderRadius: '10px',
            backgroundColor: 'rgba(139, 92, 246, 0.12)', color: '#8b5cf6',
            display: 'flex', alignItems: 'center', justifySelf: 'center', justifyContent: 'center'
          }}>
            <TrendingUp size={20} />
          </div>
          <div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, display: 'block' }}>AVG. PAID ORDER</span>
            <span style={{ fontSize: '20px', fontWeight: 800 }}><Metric value={aov} money /></span>
          </div>
        </div>

        {/* Low Stock Alerts */}
        <div className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '16px 20px' }}>
          <div style={{
            width: '42px', height: '42px', borderRadius: '10px',
            backgroundColor: lowStockProducts.length > 0 ? 'rgba(245, 158, 11, 0.12)' : 'rgba(16, 185, 129, 0.12)',
            color: lowStockProducts.length > 0 ? '#f59e0b' : 'var(--success)',
            display: 'flex', alignItems: 'center', justifySelf: 'center', justifyContent: 'center'
          }}>
            <ShieldAlert size={20} />
          </div>
          <div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, display: 'block' }}>LOW STOCK ALERTS</span>
            <span style={{ fontSize: '20px', fontWeight: 800, color: lowStockProducts.length > 0 ? '#f59e0b' : 'inherit' }}>
              <Metric value={lowStockProducts.length} />
            </span>
          </div>
        </div>

        {/* WhatsApp Support Clicks */}
        <div className="glass-card" style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '16px 20px' }}>
          <div style={{
            width: '42px', height: '42px', borderRadius: '10px',
            backgroundColor: 'rgba(37, 211, 102, 0.12)', color: '#25D366',
            display: 'flex', alignItems: 'center', justifySelf: 'center', justifyContent: 'center'
          }}>
            <MessageCircle size={20} />
          </div>
          <div>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, display: 'block' }}>WHATSAPP INQUIRIES</span>
            <span style={{ fontSize: '20px', fontWeight: 800 }}><Metric value={whatsAppAnalytics?.totalClicks || 0} /></span>
          </div>
        </div>

      </div>

      {/* 📊 REAL 7-DAY SALES PERFORMANCE & AUDIT ACTIVITY FEED */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
        gap: '20px'
      }}>
        
        {/* Real 7-day Line Chart */}
        <div className="glass-card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <span style={{ fontSize: '14px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <BarChart2 size={16} style={{ color: 'var(--primary)' }} />
              <span>Paid orders by order date · 7 days</span>
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              Total 7D: ₹{chartData.reduce((acc, d) => acc + d.revenue, 0).toLocaleString('en-IN')}
            </span>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', width: '100%', overflowX: 'auto' }}>
            <svg width="100%" height={chartHeight} viewBox={`0 0 ${chartWidth} ${chartHeight}`} preserveAspectRatio="none">
              <line x1={padding} y1={padding} x2={chartWidth - padding} y2={padding} stroke="var(--border-color)" strokeWidth={0.5} strokeDasharray="3 3" />
              <line x1={padding} y1={chartHeight / 2} x2={chartWidth - padding} y2={chartHeight / 2} stroke="var(--border-color)" strokeWidth={0.5} strokeDasharray="3 3" />
              <line x1={padding} y1={chartHeight - padding} x2={chartWidth - padding} y2={chartHeight - padding} stroke="var(--border-color)" strokeWidth={1} />
              
              <polyline key={points} className="sales-line" pathLength="1" fill="none" stroke="var(--primary)" strokeWidth="3" points={points} />

              {chartData.map((d, i) => {
                const x = padding + (i * (graphWidth / (chartData.length - 1)));
                const y = chartHeight - padding - ((d.revenue / maxVal) * graphHeight);
                return (
                  <g key={i}>
                    <circle cx={x} cy={y} r="5" fill="var(--primary)" stroke="var(--card-bg)" strokeWidth="2" />
                    <text x={x} y={chartHeight - 4} fontSize="9" textAnchor="middle" fill="var(--text-muted)" fontWeight="600">{d.day}</text>
                    <text x={x} y={Math.max(14, y - 8)} fontSize="8" textAnchor="middle" fill="var(--text-main)" fontWeight="bold">₹{Math.round(d.revenue / 1000)}k</text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* 🔒 SUPER ADMIN ONLY: ADVANCED MULTI-ROLE OPERATIONAL ACTIONS FEED */}
        {isSuperAdmin && (() => {
          const allLogs = auditLogs || [];
          const filteredOpsLogs = allLogs.filter(log => {
            const meta = resolveAuditLogMeta(log);
            if (opsRoleFilter !== 'all' && meta.roleKey !== opsRoleFilter) return false;
            if (opsModuleFilter !== 'all' && meta.moduleKey !== opsModuleFilter) return false;
            if (opsSearch.trim()) {
              const q = opsSearch.trim().toLowerCase();
              const safeChanges = Array.isArray(log.changes) ? log.changes : [];
              const hay = `${log.action || ''} ${log.summary || ''} ${log.adminName || ''} ${log.actorEmail || ''} ${log.entityLabel || ''} ${safeChanges.map(c => `${c?.label || ''} ${c?.before || ''} ${c?.after || ''}`).join(' ')}`.toLowerCase();
              if (!hay.includes(q)) return false;
            }
            return true;
          });

          const roleCountMap = allLogs.reduce((acc: Record<string, number>, l) => {
            const rk = resolveAuditLogMeta(l).roleKey;
            acc[rk] = (acc[rk] || 0) + 1;
            return acc;
          }, {});

          const quickRoles = ['super_admin', 'manager', 'catalog_manager', 'order_manager', 'sales_staff', 'delivery_staff', 'support_agent'];

          return (
            <div className="glass-card ops-feed-card">
              <div className="ops-feed-header">
                <div className="ops-feed-title-row">
                  <span className="ops-live-dot" aria-hidden="true" />
                  <Clock size={16} style={{ color: 'var(--primary)' }} />
                  <span className="ops-feed-title">Recent Operational Actions</span>
                  <span className="audit-super-pill">
                    <Lock size={10} />
                    <span>Super Admin Only</span>
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>
                    {filteredOpsLogs.length}/{allLogs.length} events
                  </span>
                  {onOpenAuditLogs && (
                    <button
                      type="button"
                      onClick={onOpenAuditLogs}
                      className="btn-compact ops-console-btn"
                    >
                      <span>Full Console</span>
                      <ExternalLink size={11} />
                    </button>
                  )}
                </div>
              </div>

              {/* Scrollable Role Filter Pills */}
              <div className="ops-role-pills">
                <button
                  type="button"
                  onClick={() => setOpsRoleFilter('all')}
                  className={`ops-role-pill btn-compact${opsRoleFilter === 'all' ? ' is-active' : ''}`}
                >
                  All Roles ({allLogs.length})
                </button>
                {quickRoles.map(rk => {
                  const meta = AUDIT_ROLE_META[rk];
                  const count = roleCountMap[rk] || 0;
                  return (
                    <button
                      key={rk}
                      type="button"
                      onClick={() => setOpsRoleFilter(opsRoleFilter === rk ? 'all' : rk)}
                      className={`ops-role-pill btn-compact${opsRoleFilter === rk ? ' is-active' : ''}`}
                    >
                      {meta.label} ({count})
                    </button>
                  );
                })}
              </div>

              {/* Search & Module Filter */}
              <div className="ops-filter-row">
                <div className="ops-search-wrap">
                  <Search size={13} className="ops-search-icon" />
                  <input
                    type="text"
                    className="input-field"
                    value={opsSearch}
                    onChange={(e) => setOpsSearch(e.target.value)}
                    placeholder="Filter by staff, product, price/stock change..."
                  />
                </div>
                <select
                  value={opsModuleFilter}
                  onChange={(e) => setOpsModuleFilter(e.target.value)}
                  className="input-field ops-module-select"
                  aria-label="Filter operational actions by module"
                >
                  <option value="all">All Modules</option>
                  <option value="devices">Smartphones</option>
                  <option value="orders">Orders &amp; Dispatch</option>
                  <option value="banners">Banners</option>
                  <option value="flash_sales">Flash Sales</option>
                  <option value="accessories">Accessories</option>
                  <option value="instagram">Instagram</option>
                  <option value="staff">Staff &amp; Roles</option>
                  <option value="communications">Comms &amp; Store</option>
                </select>
              </div>

              {/* Interactive Timeline Feed */}
              <div className="ops-feed-scroll">
                {filteredOpsLogs.length > 0 ? (
                  filteredOpsLogs.slice(0, 25).map(log => {
                    const meta = resolveAuditLogMeta(log);
                    const hasDiffs = Array.isArray(log.changes) && log.changes.length > 0;
                    const expanded = Boolean(expandedOpsIds[log.id]);
                    return (
                      <div key={log.id} className={`ops-event-item sev-${meta.severityKey}`}>
                        <div className="ops-event-top">
                          <div className="ops-event-badges">
                            <span
                              className="audit-role-badge"
                              style={{ color: meta.role.color, backgroundColor: meta.role.bg }}
                            >
                              {meta.role.label}
                            </span>
                            <strong className="ops-event-actor">{log.adminName}</strong>
                            <span
                              className="audit-role-badge"
                              style={{ color: meta.moduleMeta.color, backgroundColor: meta.moduleMeta.bg }}
                            >
                              {meta.moduleMeta.label}
                            </span>
                          </div>
                          <span className="ops-event-time">{log.date} • {log.time}</span>
                        </div>

                        <div className="ops-event-action">{log.action}</div>

                        {(log.summary || hasDiffs) && (
                          <div className="ops-event-summary">
                            {log.summary || formatDiffSummary(log.changes || [])}
                          </div>
                        )}

                        {hasDiffs && (
                          <div style={{ marginTop: '4px' }}>
                            <button
                              type="button"
                              onClick={() => setExpandedOpsIds(prev => ({ ...prev, [log.id]: !prev[log.id] }))}
                              className="btn-compact audit-expand-btn"
                            >
                              <span>
                                {expanded
                                  ? 'Hide field diffs'
                                  : `View ${log.changes!.length} exact change${log.changes!.length === 1 ? '' : 's'}`}
                              </span>
                              {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                            </button>
                            {expanded && (
                              <div className="audit-diff-panel" style={{ marginTop: '6px' }}>
                                {log.changes!.map((diff, idx) => (
                                  <div key={`${log.id}-d-${idx}`} className="audit-diff-row">
                                    <span className="audit-diff-field">{diff.label}</span>
                                    <span className="audit-diff-before">{diff.before}</span>
                                    <ArrowRight size={11} className="audit-diff-arrow" />
                                    <span className="audit-diff-after">{diff.after}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <div style={{ textAlign: 'center', padding: '24px 12px', color: 'var(--text-muted)', fontSize: '12px' }}>
                    No operational actions match this role/module filter.
                  </div>
                )}
              </div>
            </div>
          );
        })()}

      </div>

      {/* 📈 PERFORMANCE STATS AND REGIONAL METRICS */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
        gap: '20px'
      }}>
        
        {/* Top Cities */}
        <div className="glass-card" style={{ padding: '16px 20px' }}>
          <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px' }}>
            <Map size={14} />
            <span>Top Purchasing Cities</span>
          </span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {topCities.length > 0 ? (
              topCities.map(([city, count]) => (
                <div key={city} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', borderBottom: '1px solid var(--border-color)', paddingBottom: '4px' }}>
                  <strong style={{ textTransform: 'capitalize' }}>{city}</strong>
                  <span style={{ color: 'var(--primary)', fontWeight: 'bold' }}>{count} Order(s)</span>
                </div>
              ))
            ) : (
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>No local sales mapped.</div>
            )}
          </div>
        </div>

        {/* Best Brands */}
        <div className="glass-card" style={{ padding: '16px 20px' }}>
          <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px' }}>
            <Award size={14} />
            <span>Best Selling Brands</span>
          </span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {bestBrands.length > 0 ? (
              bestBrands.map(([brand, count]) => (
                <div key={brand} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', borderBottom: '1px solid var(--border-color)', paddingBottom: '4px' }}>
                  <strong style={{ textTransform: 'capitalize' }}>{brand}</strong>
                  <span style={{ color: 'var(--success)', fontWeight: 'bold' }}>{count} Unit(s)</span>
                </div>
              ))
            ) : (
              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>No products sold yet.</div>
            )}
          </div>
        </div>

        {/* Top Selling Products */}
        <div className="glass-card" style={{ padding: '16px 20px' }}>
          <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px' }}>
            <TrendingUp size={14} />
            <span>Top Selling Products</span>
          </span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {bestSelling.slice(0, 4).map(d => (
              <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', borderBottom: '1px solid var(--border-color)', paddingBottom: '4px' }}>
                <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '140px' }}>{d.modelName}</span>
                <span style={{ color: 'var(--success)', fontWeight: 'bold' }}>{d.sales} sold ({d.stockCount} left)</span>
              </div>
            ))}
          </div>
        </div>

        {/* Popular Devices */}
        <div className="glass-card" style={{ padding: '16px 20px' }}>
          <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px' }}>
            <Eye size={14} />
            <span>Top Viewed Products</span>
          </span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {mostViewed.slice(0, 4).map(d => (
              <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', borderBottom: '1px solid var(--border-color)', paddingBottom: '4px' }}>
                <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '140px' }}>{d.modelName}</span>
                <span style={{ color: 'var(--text-muted)' }}>{d.views} views</span>
              </div>
            ))}
          </div>
        </div>

      </div>

    </div>
  );
};
