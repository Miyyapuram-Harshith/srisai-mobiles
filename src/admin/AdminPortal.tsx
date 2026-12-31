import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { AdminDashboard } from './AdminDashboard';
import { DeviceManager } from './DeviceManager';
import { BannerManager } from './BannerManager';
import { FlashSaleManager } from './FlashSaleManager';
import { CouponManager } from './CouponManager';
import { AdminManager } from './AdminManager';
import { NotificationCenter } from './NotificationCenter';
import { OrderManager } from './OrderManager';
import { CommunicationManager } from './CommunicationManager';
import { InstagramManager } from './InstagramManager';
import { AccessoryManager } from './AccessoryManager';
import { AuditLogManager } from './AuditLogManager';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { 
  LayoutDashboard, Smartphone, Image as ImageIcon, Flame, 
  Users, Bell, Home, Menu, X, ShieldCheck, Package, ChevronDown, ChevronRight,
  MessageCircle, Camera, Tag, TicketPercent, FileText, LogIn, Lock
} from 'lucide-react';

interface AdminPortalProps {
  onOpenLogin?: () => void;
}

const ADMIN_TAB_TITLES: Record<string, string> = {
  dashboard: 'Executive Dashboard',
  orders: 'Order Management',
  devices: 'Smartphone Catalog',
  accessories: 'Accessories Catalog',
  banners: 'Hero Banners Studio',
  sales: 'Flash Sales Studio',
  coupons: 'Coupons',
  admins: 'Staff & Role Controls',
  audit_logs: 'Employee Activity Tracking',
  notifications: 'System Alerts',
  communications: 'Communication Settings',
  instagram: 'Instagram Showcase'
};

export const AdminPortal: React.FC<AdminPortalProps> = ({ onOpenLogin }) => {
  const { currentUser, navigateTo, notifications, orders, adminRole, setAdminRole, hasAnyUnsavedChanges, showToast } = useApp();
  const [activeSubRoute, setActiveSubRoute] = useState<'dashboard' | 'devices' | 'banners' | 'sales' | 'coupons' | 'admins' | 'notifications' | 'orders' | 'communications' | 'instagram' | 'accessories' | 'audit_logs'>('dashboard');
  const [ordersFilter, setOrdersFilter] = useState<string>('all');
  const [ordersMenuExpanded, setOrdersMenuExpanded] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 900 : true
  );

  const handleSubRouteSwitch = (route: typeof activeSubRoute, orderFilterVal?: string) => {
    if (hasAnyUnsavedChanges) {
      if (window.confirm("You have unsaved changes in the admin panel. Switching tabs will discard them. Are you sure you want to proceed?")) {
        setActiveSubRoute(route);
        if (orderFilterVal !== undefined) setOrdersFilter(orderFilterVal);
        if (typeof window !== 'undefined' && window.innerWidth < 900) setSidebarOpen(false);
      } else {
        showToast("Tab switch cancelled. Save your changes first.", "info");
      }
    } else {
      setActiveSubRoute(route);
      if (orderFilterVal !== undefined) setOrdersFilter(orderFilterVal);
      if (typeof window !== 'undefined' && window.innerWidth < 900) setSidebarOpen(false);
    }
  };

  const canAccessCatalog = adminRole === 'super_admin' || adminRole === 'manager' || adminRole === 'catalog_manager';
  const canAccessAlerts = adminRole === 'super_admin' || adminRole === 'manager' || adminRole === 'sales_staff' || adminRole === 'order_manager' || adminRole === 'support_agent';

  // Permissions path guard
  useEffect(() => {
    if (!currentUser || currentUser.role === 'customer') return;
    if (
      activeSubRoute === 'devices' ||
      activeSubRoute === 'banners' ||
      activeSubRoute === 'sales' ||
      activeSubRoute === 'communications' ||
      activeSubRoute === 'accessories' ||
      activeSubRoute === 'instagram'
    ) {
      if (!canAccessCatalog) {
        setActiveSubRoute('orders');
      }
    }
    if (activeSubRoute === 'coupons' && (adminRole !== 'super_admin' || currentUser.role !== 'super_admin')) {
      setActiveSubRoute('orders');
    }
    if (activeSubRoute === 'admins' || activeSubRoute === 'audit_logs') {
      if (adminRole !== 'super_admin') {
        setActiveSubRoute('orders');
      }
    }
    if (activeSubRoute === 'notifications' && !canAccessAlerts) {
      setActiveSubRoute('orders');
    }
  }, [currentUser, adminRole, activeSubRoute, canAccessCatalog, canAccessAlerts]);

  if (!currentUser || currentUser.role === 'customer') {
    return (
      <div className="admin-auth-gate animate-fade">
        <div className="glass-card admin-auth-card">
          <div className="admin-auth-icon">
            <Lock size={26} />
          </div>
          <h1 style={{ fontSize: '22px', fontWeight: 800, margin: '0 0 8px 0' }}>
            Sri Sai Mobiles Admin Portal
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '13.5px', lineHeight: 1.55, margin: '0 0 22px 0' }}>
            {currentUser
              ? `Signed in as ${currentUser.email} (Customer account). Sign in with an authorized administrator email to manage catalog, banners, and orders.`
              : 'Sign in with your administrator email via OTP verification to access catalog inventory, banners, flash sales, and order controls.'}
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%' }}>
            <button
              type="button"
              className="premium-btn btn-primary"
              onClick={() => (onOpenLogin ? onOpenLogin() : navigateTo('home'))}
              style={{ width: '100%' }}
            >
              <LogIn size={16} />
              <span>{currentUser ? 'Switch to Admin Account' : 'Sign In as Admin'}</span>
            </button>
            <button
              type="button"
              className="premium-btn btn-secondary"
              onClick={() => navigateTo('home')}
              style={{ width: '100%' }}
            >
              <Home size={16} />
              <span>Return to Storefront</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const unreadNotificationsCount = notifications.filter(n => !n.read).length;

  // Order Counts by Status/Category
  const getOrderCount = (type: string) => {
    switch (type) {
      case 'all': return orders.length;
      case 'pending': return orders.filter(o => o.status === 'pending').length;
      case 'confirmed': return orders.filter(o => o.status === 'confirmed').length;
      case 'packed': return orders.filter(o => o.status === 'packed').length;
      case 'shipped': return orders.filter(o => o.status === 'shipped').length;
      case 'out_for_delivery': return orders.filter(o => o.status === 'out_for_delivery').length;
      case 'delivered': return orders.filter(o => o.status === 'delivered').length;
      case 'cancelled': return orders.filter(o => o.status === 'cancelled').length;
      case 'returned': return orders.filter(o => o.status === 'returned').length;
      case 'refund_requested': return orders.filter(o => o.status === 'refund_requested').length;
      case 'preorder': return orders.filter(o => o.isPreorder).length;
      case 'store_pickup': return orders.filter(o => o.deliveryType === 'store_pickup').length;
      default: return 0;
    }
  };

  const orderSubMenus = [
    { label: 'All Orders', key: 'all' },
    { label: 'Pending Orders', key: 'pending' },
    { label: 'Confirmed Orders', key: 'confirmed' },
    { label: 'Packed Orders', key: 'packed' },
    { label: 'Shipped Orders', key: 'shipped' },
    { label: 'Out For Delivery', key: 'out_for_delivery' },
    { label: 'Delivered Orders', key: 'delivered' },
    { label: 'Cancelled Orders', key: 'cancelled' },
    { label: 'Returned Orders', key: 'returned' },
    { label: 'Refund Requests', key: 'refund_requested' },
    { label: 'Preorders', key: 'preorder' },
    { label: 'Store Pickup', key: 'store_pickup' }
  ];

  return (
    <div className="admin-shell animate-fade">
      {sidebarOpen && (
        <div
          className="admin-sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Navigation */}
      <aside className={`glass admin-sidebar${sidebarOpen ? '' : ' is-collapsed'}`}>
        {/* User Card & Permission Switcher */}
        <div style={{
          padding: '16px 20px',
          borderBottom: '1px solid var(--border-color)',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              backgroundColor: 'var(--accent)',
              color: 'white',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: '16px'
            }}>
              {(currentUser.email || 'Admin').slice(0, 2).toUpperCase()}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <span style={{ fontSize: '13px', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{(currentUser.email || 'Admin').split('@')[0]}</span>
              <span style={{ fontSize: '10px', color: 'var(--accent)', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '3px' }}>
                <ShieldCheck size={11} />
                <span>{String(adminRole || 'admin').replace(/_/g, ' ').toUpperCase()}</span>
              </span>
            </div>
          </div>
          
          {/* Permission Switcher Widget (Super Admin only) */}
          {currentUser.role === 'super_admin' && (
            <div style={{ marginTop: '4px' }}>
              <label style={{ fontSize: '9px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '2px' }}>Role Simulator (Test Permissions)</label>
              <select
                value={adminRole}
                onChange={(e) => setAdminRole(e.target.value as any)}
                className="input-field"
                style={{ fontSize: '11px', padding: '4px 8px', height: '28px', width: '100%', cursor: 'pointer' }}
              >
                <option value="super_admin">Super Admin (Full Access)</option>
                <option value="manager">Manager (Inventory + Orders)</option>
                <option value="catalog_manager">Catalog Manager (Products &amp; Banners)</option>
                <option value="order_manager">Order Manager (Orders)</option>
                <option value="sales_staff">Sales Staff (Orders &amp; Alerts)</option>
                <option value="support_agent">Support Agent (Orders &amp; Alerts)</option>
                <option value="delivery_staff">Delivery Staff (Dispatches)</option>
              </select>
            </div>
          )}
        </div>

        {/* Navigation list */}
        <nav style={{ padding: '16px 12px', display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
          
          <button
            onClick={() => handleSubRouteSwitch('dashboard')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              width: '100%',
              padding: '10px 14px',
              borderRadius: '10px',
              border: 'none',
              background: activeSubRoute === 'dashboard' ? 'var(--gradient-blue)' : 'none',
              color: activeSubRoute === 'dashboard' ? 'white' : 'var(--text-main)',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '13px',
              textAlign: 'left'
            }}
          >
            <LayoutDashboard size={18} />
            <span>Dashboard</span>
          </button>

          {/* 📦 ORDER MANAGEMENT SECTION (nested sub-menus) */}
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <button
              onClick={() => {
                handleSubRouteSwitch('orders');
                setOrdersMenuExpanded(!ordersMenuExpanded);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
                padding: '10px 14px',
                borderRadius: '10px',
                border: 'none',
                background: activeSubRoute === 'orders' ? 'rgba(59, 130, 246, 0.08)' : 'none',
                color: activeSubRoute === 'orders' ? 'var(--primary)' : 'var(--text-main)',
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: '13px',
                textAlign: 'left'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <Package size={18} style={{ color: activeSubRoute === 'orders' ? 'var(--primary)' : 'inherit' }} />
                <span>Order Management</span>
              </div>
              {ordersMenuExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>

            {ordersMenuExpanded && (
              <div style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '2px',
                paddingLeft: '32px',
                marginTop: '4px',
                borderLeft: '1px solid var(--border-color)',
                marginLeft: '22px'
              }}>
                {orderSubMenus.map(sub => {
                  const isActive = activeSubRoute === 'orders' && ordersFilter === sub.key;
                  const count = getOrderCount(sub.key);
                  return (
                    <button
                      key={sub.key}
                      onClick={() => {
                        handleSubRouteSwitch('orders', sub.key);
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        width: '100%',
                        padding: '6px 10px',
                        borderRadius: '6px',
                        border: 'none',
                        background: isActive ? 'var(--gradient-blue)' : 'none',
                        color: isActive ? 'white' : 'var(--text-muted)',
                        cursor: 'pointer',
                        fontWeight: isActive ? 700 : 500,
                        fontSize: '12px',
                        textAlign: 'left'
                      }}
                    >
                      <span style={{ textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>{sub.label}</span>
                      <span style={{
                        fontSize: '10px',
                        backgroundColor: isActive ? 'rgba(255, 255, 255, 0.25)' : 'var(--bg-subtle)',
                        color: isActive ? 'white' : 'var(--text-main)',
                        padding: '1px 6px',
                        borderRadius: '8px',
                        fontWeight: 'bold'
                      }}>
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Manage Devices */}
          {canAccessCatalog && (
            <button
              onClick={() => handleSubRouteSwitch('devices')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '10px 14px',
                borderRadius: '10px',
                border: 'none',
                background: activeSubRoute === 'devices' ? 'var(--gradient-blue)' : 'none',
                color: activeSubRoute === 'devices' ? 'white' : 'var(--text-main)',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '13px',
                textAlign: 'left'
              }}
            >
              <Smartphone size={18} />
              <span>Manage Devices</span>
            </button>
          )}

          {/* Accessories */}
          {canAccessCatalog && (
            <button
              onClick={() => handleSubRouteSwitch('accessories')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '10px 14px',
                borderRadius: '10px',
                border: 'none',
                background: activeSubRoute === 'accessories' ? 'var(--gradient-blue)' : 'none',
                color: activeSubRoute === 'accessories' ? 'white' : 'var(--text-main)',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '13px',
                textAlign: 'left'
              }}
            >
              <Tag size={18} />
              <span>Manage Accessories</span>
            </button>
          )}

          {/* Banners */}
          {canAccessCatalog && (
            <button
              onClick={() => handleSubRouteSwitch('banners')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '10px 14px',
                borderRadius: '10px',
                border: 'none',
                background: activeSubRoute === 'banners' ? 'var(--gradient-blue)' : 'none',
                color: activeSubRoute === 'banners' ? 'white' : 'var(--text-main)',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '13px',
                textAlign: 'left'
              }}
            >
              <ImageIcon size={18} />
              <span>Banners Management</span>
            </button>
          )}

          {/* Flash Sales */}
          {canAccessCatalog && (
            <button
              onClick={() => handleSubRouteSwitch('sales')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '10px 14px',
                borderRadius: '10px',
                border: 'none',
                background: activeSubRoute === 'sales' ? 'var(--gradient-blue)' : 'none',
                color: activeSubRoute === 'sales' ? 'white' : 'var(--text-main)',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '13px',
                textAlign: 'left'
              }}
            >
              <Flame size={18} />
              <span>Flash Sales</span>
            </button>
          )}

          {/* Coupons */}
          {adminRole === 'super_admin' && currentUser.role === 'super_admin' && (
            <button
              onClick={() => handleSubRouteSwitch('coupons')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '10px 14px',
                borderRadius: '10px',
                border: 'none',
                background: activeSubRoute === 'coupons' ? 'var(--gradient-blue)' : 'none',
                color: activeSubRoute === 'coupons' ? 'white' : 'var(--text-main)',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '13px',
                textAlign: 'left'
              }}
            >
              <TicketPercent size={18} />
              <span>Coupons</span>
            </button>
          )}

          {/* Manage Admins */}
          {adminRole === 'super_admin' && (
            <button
              onClick={() => handleSubRouteSwitch('admins')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '10px 14px',
                borderRadius: '10px',
                border: 'none',
                background: activeSubRoute === 'admins' ? 'var(--gradient-blue)' : 'none',
                color: activeSubRoute === 'admins' ? 'white' : 'var(--text-main)',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '13px',
                textAlign: 'left'
              }}
            >
              <Users size={18} />
              <span>Staff & Role Controls</span>
            </button>
          )}

          {/* Audit Logs (Super Admin Only) */}
          {adminRole === 'super_admin' && currentUser.role === 'super_admin' && (
            <button
              onClick={() => handleSubRouteSwitch('audit_logs')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '10px 14px',
                borderRadius: '10px',
                border: 'none',
                background: activeSubRoute === 'audit_logs' ? 'var(--gradient-blue)' : 'none',
                color: activeSubRoute === 'audit_logs' ? 'white' : 'var(--text-main)',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '13px',
                textAlign: 'left'
              }}
            >
              <FileText size={18} />
              <span>Employee Activity Tracking</span>
            </button>
          )}

          {/* Alerts Notifications */}
          {canAccessAlerts && (
            <button
              onClick={() => handleSubRouteSwitch('notifications')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
                padding: '10px 14px',
                borderRadius: '10px',
                border: 'none',
                background: activeSubRoute === 'notifications' ? 'var(--gradient-blue)' : 'none',
                color: activeSubRoute === 'notifications' ? 'white' : 'var(--text-main)',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '13px',
                textAlign: 'left'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <Bell size={18} />
                <span>System Alerts</span>
              </div>
              {unreadNotificationsCount > 0 && (
                <span style={{
                  backgroundColor: activeSubRoute === 'notifications' ? 'white' : 'var(--error)',
                  color: activeSubRoute === 'notifications' ? 'var(--primary)' : 'white',
                  fontSize: '10px',
                  fontWeight: 'bold',
                  padding: '2px 6px',
                  borderRadius: '10px'
                }}>
                  {unreadNotificationsCount}
                </span>
              )}
            </button>
          )}

          {/* Comm Settings */}
          {canAccessCatalog && (
            <button
              onClick={() => handleSubRouteSwitch('communications')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '10px 14px',
                borderRadius: '10px',
                border: 'none',
                background: activeSubRoute === 'communications' ? 'var(--gradient-blue)' : 'none',
                color: activeSubRoute === 'communications' ? 'white' : 'var(--text-main)',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '13px',
                textAlign: 'left'
              }}
            >
              <MessageCircle size={18} />
              <span>Comm Settings</span>
            </button>
          )}

          {/* Instagram Feed */}
          {canAccessCatalog && (
            <button
              onClick={() => handleSubRouteSwitch('instagram')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                width: '100%',
                padding: '10px 14px',
                borderRadius: '10px',
                border: 'none',
                background: activeSubRoute === 'instagram' ? 'var(--gradient-blue)' : 'none',
                color: activeSubRoute === 'instagram' ? 'white' : 'var(--text-main)',
                cursor: 'pointer',
                fontWeight: 600,
                fontSize: '13px',
                textAlign: 'left'
              }}
            >
              <Camera size={18} />
              <span>Instagram Feed</span>
            </button>
          )}
        </nav>

        {/* Exit footer */}
        <div style={{ padding: '20px 12px', borderTop: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <button
            onClick={() => {
              if (hasAnyUnsavedChanges) {
                if (window.confirm("You have unsaved changes in the admin panel. Leaving will discard them. Are you sure you want to proceed?")) {
                  navigateTo('home');
                }
              } else {
                navigateTo('home');
              }
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              width: '100%',
              padding: '10px 14px',
              borderRadius: '10px',
              border: 'none',
              background: 'none',
              cursor: 'pointer',
              color: 'var(--text-main)',
              fontWeight: 600,
              fontSize: '13px',
              textAlign: 'left'
            }}
            onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--border-color)'}
            onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
          >
            <Home size={18} />
            <span>Customer Store</span>
          </button>
        </div>

      </aside>

      {/* Main Administrative Screen Area */}
      <main className="admin-main">
        {/* Sticky Admin Workspace Header Bar */}
        <header className="admin-topbar glass">
          <div className="admin-topbar-left">
            <button
              type="button"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="admin-nav-toggle btn-compact"
            >
              {sidebarOpen ? <X size={15} /> : <Menu size={15} />}
              <span>{sidebarOpen ? 'Hide Menu' : 'Admin Menu'}</span>
            </button>
            <div className="admin-topbar-title-wrap">
              <span className="admin-topbar-title">{ADMIN_TAB_TITLES[activeSubRoute] || 'Admin Portal'}</span>
              <span className="admin-role-chip">{adminRole.replace('_', ' ')}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (hasAnyUnsavedChanges) {
                if (window.confirm("You have unsaved changes in the admin panel. Leaving will discard them. Are you sure you want to proceed?")) {
                  navigateTo('home');
                }
              } else {
                navigateTo('home');
              }
            }}
            className="premium-btn btn-secondary btn-compact"
            style={{ fontSize: '12px', padding: '7px 12px', borderRadius: '10px' }}
          >
            <Home size={14} />
            <span className="desktop-only">Storefront</span>
          </button>
        </header>

        <ErrorBoundary key={activeSubRoute}>
          <div className="animate-fade">
            {activeSubRoute === 'dashboard' && (
              <AdminDashboard
                onOpenAuditLogs={
                  currentUser.role === 'super_admin' && adminRole === 'super_admin'
                    ? () => handleSubRouteSwitch('audit_logs')
                    : undefined
                }
              />
            )}
            {activeSubRoute === 'devices' && <DeviceManager />}
            {activeSubRoute === 'accessories' && <AccessoryManager />}
            {activeSubRoute === 'banners' && <BannerManager />}
            {activeSubRoute === 'sales' && <FlashSaleManager />}
            {activeSubRoute === 'instagram' && <InstagramManager />}
            {activeSubRoute === 'coupons' && currentUser.role === 'super_admin' && adminRole === 'super_admin' && <CouponManager />}
            {activeSubRoute === 'admins' && <AdminManager />}
            {activeSubRoute === 'notifications' && <NotificationCenter />}
            {activeSubRoute === 'orders' && <OrderManager defaultFilter={ordersFilter} />}
            {activeSubRoute === 'communications' && <CommunicationManager />}
            {activeSubRoute === 'audit_logs' && <AuditLogManager />}
          </div>
        </ErrorBoundary>
      </main>

    </div>
  );
};
