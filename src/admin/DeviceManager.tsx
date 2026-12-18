import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { Device, DeviceType } from '../types';
import { mapDeviceToDbProduct } from '../lib/mappers';
import { api } from '../lib/api-client';
import { DeviceEditorModal } from './DeviceEditorModal';
import { computeFieldDiffs, DiffFieldSpec, formatDiffSummary } from '../utils/auditDiff';
import { Plus, Edit2, Copy, Trash2, Search, Smartphone } from 'lucide-react';

const DEVICE_DIFF_FIELDS: DiffFieldSpec<Device>[] = [
  { key: 'brand', label: 'Brand' },
  { key: 'modelName', label: 'Model' },
  { key: 'variant', label: 'Variant' },
  { key: 'deviceType', label: 'Classification' },
  { key: 'price', label: 'MRP', currency: true },
  { key: 'offerPrice', label: 'Offer Price', currency: true },
  { key: 'stockCount', label: 'Stock Count' },
  { key: 'status', label: 'Stock Status' },
  { key: 'ram', label: 'RAM' },
  { key: 'storage', label: 'Storage' },
  { key: 'processor', label: 'Processor' },
  { key: 'display', label: 'Display' },
  { key: 'battery', label: 'Battery' },
  { key: 'charging', label: 'Charging' },
  { key: 'cameras', label: 'Cameras' },
  { key: 'warranty', label: 'Warranty' },
  { key: 'colors', label: 'Colors' },
  { key: 'images', label: 'Photos', summarizeDataUrl: true },
  { key: 'features', label: 'Features' },
  { key: 'description', label: 'Description' },
  { key: 'batteryHealth', label: 'Battery Health %' },
  { key: 'deviceConditionGrade', label: 'Condition Grade' },
  { key: 'networkLockStatus', label: 'Network Lock' },
  { key: 'repairHistory', label: 'Repair History' },
  { key: 'qualityCheckStatus', label: 'QC Tests' },
  { key: 'sellerNotes', label: 'Seller Notes' },
];

export const DeviceManager: React.FC = () => {
  const { devices, showToast, registerUnsavedChanges, refetchProducts, addAuditLog, currentUser, adminRole } = useApp();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingDevice, setEditingDevice] = useState<Device | null>(null);

  // Buffer and Edit states
  const [localDevices, setLocalDevices] = useState<Device[]>([]);
  const [deletedDeviceIds, setDeletedDeviceIds] = useState<string[]>([]);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'unsaved' | 'saving' | 'saved' | 'error'>('idle');

  // Filter & search states for admin table
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<DeviceType | 'all'>('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock'>('all');

  // Sync with context devices
  React.useEffect(() => {
    if (saveStatus !== 'unsaved' && saveStatus !== 'saving') {
      setLocalDevices(devices);
      setDeletedDeviceIds([]);
    }
  }, [devices, saveStatus]);

  // Check for unsaved changes
  React.useEffect(() => {
    const hasDiff =
      JSON.stringify(localDevices) !== JSON.stringify(devices) ||
      deletedDeviceIds.length > 0;

    if (hasDiff) {
      setSaveStatus('unsaved');
      registerUnsavedChanges('devices', true);
    } else {
      setSaveStatus('idle');
      registerUnsavedChanges('devices', false);
    }
  }, [localDevices, deletedDeviceIds, devices]);

  // Unmount protection
  React.useEffect(() => {
    return () => {
      registerUnsavedChanges('devices', false);
    };
  }, []);

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return localDevices.filter(d => {
      if (typeFilter !== 'all' && d.deviceType !== typeFilter) return false;
      if (stockFilter === 'in_stock' && d.stockCount <= 0) return false;
      if (stockFilter === 'low_stock' && (d.stockCount <= 0 || d.stockCount > 2)) return false;
      if (stockFilter === 'out_of_stock' && d.stockCount !== 0) return false;
      if (q) {
        const hay = `${d.brand} ${d.modelName} ${d.variant} ${d.ram} ${d.storage} ${d.id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [localDevices, searchQuery, typeFilter, stockFilter]);

  const openAddModal = () => {
    setEditingDevice(null);
    setIsModalOpen(true);
  };

  const openEditModal = (device: Device) => {
    setEditingDevice(device);
    setIsModalOpen(true);
  };

  const handleSaveFromModal = (device: Device, isEdit: boolean) => {
    if (isEdit) {
      setLocalDevices(prev => prev.map(d => (d.id === device.id ? device : d)));
      showToast(`${device.modelName} staged locally. Click "Save Changes" to publish.`, 'info');
    } else {
      setLocalDevices(prev => [...prev, device]);
      showToast(`${device.modelName} added locally. Click "Save Changes" to publish.`, 'info');
    }
    setIsModalOpen(false);
  };

  const handleDuplicate = (id: string) => {
    const source = localDevices.find(d => d.id === id);
    if (!source) return;
    const dup: Device = {
      ...source,
      id: `${source.id}-copy-${Date.now().toString().slice(-3)}`,
      modelName: `${source.modelName} (Copy)`,
      views: 0,
      sales: 0,
    };
    setLocalDevices(prev => [...prev, dup]);
    showToast('Product duplicated locally', 'info');
  };

  const handleDelete = (id: string) => {
    if (window.confirm('Are you sure you want to delete this device catalog entry?')) {
      setLocalDevices(prev => prev.filter(d => d.id !== id));
      if (devices.some(d => d.id === id)) {
        setDeletedDeviceIds(prev => (prev.includes(id) ? prev : [...prev, id]));
      }
      showToast('Product removed locally', 'info');
    }
  };

  const handleDiscard = () => {
    setLocalDevices(devices);
    setDeletedDeviceIds([]);
    setSaveStatus('idle');
    registerUnsavedChanges('devices', false);
    showToast('Changes discarded', 'info');
  };

  const handleSaveChanges = async () => {
    setSaveStatus('saving');
    try {
      const origMap = new Map(devices.map(d => [d.id, d]));
      const actorName = currentUser?.name || currentUser?.email?.split('@')[0] || 'Admin';

      // 1. Delete removed devices
      for (const id of deletedDeviceIds) {
        const deletedObj = origMap.get(id);
        await api.delete(`/api/products/${encodeURIComponent(id)}`);
        addAuditLog(
          `Deleted Smartphone: ${deletedObj ? `${deletedObj.brand} ${deletedObj.modelName}` : id}`,
          actorName,
          {
            actorRole: adminRole,
            module: 'devices',
            entityType: 'device',
            entityId: id,
            entityLabel: deletedObj ? `${deletedObj.brand} ${deletedObj.modelName}` : id,
            severity: 'critical',
            summary: deletedObj ? `Removed MRP ₹${deletedObj.price.toLocaleString('en-IN')} • Stock ${deletedObj.stockCount}` : 'Deleted smartphone entry',
            changes: deletedObj
              ? [{ field: 'status', label: 'Catalog Entry', before: `${deletedObj.brand} ${deletedObj.modelName}`, after: 'Deleted' }]
              : [],
          }
        );
      }

      // 2. Only insert added devices or update modified devices (avoids rewriting untouched rows)
      for (const d of localDevices) {
        const orig = origMap.get(d.id);
        const isCreated = !orig || d.id.includes('-copy-') || d.id.includes('-temp-');
        if (!isCreated && JSON.stringify(d) === JSON.stringify(orig)) {
          continue;
        }

        const dbProduct = mapDeviceToDbProduct(d);
        dbProduct.status = d.stockCount > 0 ? 'available' : 'out_of_stock';

        if (isCreated) {
          await api.post('/api/products', dbProduct);
          addAuditLog(
            `Added Smartphone: ${d.brand} ${d.modelName} (${d.variant})`,
            actorName,
            {
              actorRole: adminRole,
              module: 'devices',
              entityType: 'device',
              entityId: d.id,
              entityLabel: `${d.brand} ${d.modelName}`,
              severity: 'info',
              summary: `MRP ₹${d.price.toLocaleString('en-IN')} • Offer ₹${d.offerPrice.toLocaleString('en-IN')} • Stock ${d.stockCount}`,
              changes: [
                { field: 'offerPrice', label: 'Offer Price', before: 'New', after: `₹${d.offerPrice.toLocaleString('en-IN')}` },
                { field: 'stockCount', label: 'Stock Count', before: 'New', after: String(d.stockCount) },
                { field: 'deviceType', label: 'Condition', before: 'New', after: d.deviceType },
              ],
            }
          );
        } else {
          await api.put(`/api/products/${encodeURIComponent(d.id)}`, dbProduct);
          const diffs = computeFieldDiffs(orig, d, DEVICE_DIFF_FIELDS);
          const hasPriceOrStockChange = diffs.some(df => ['price', 'offerPrice', 'stockCount'].includes(df.field));
          addAuditLog(
            `Updated Smartphone: ${d.brand} ${d.modelName} (${diffs.length} field${diffs.length === 1 ? '' : 's'})`,
            actorName,
            {
              actorRole: adminRole,
              module: 'devices',
              entityType: 'device',
              entityId: d.id,
              entityLabel: `${d.brand} ${d.modelName}`,
              severity: hasPriceOrStockChange ? 'warning' : 'info',
              summary: formatDiffSummary(diffs),
              changes: diffs,
            }
          );
        }
      }

      await refetchProducts();
      setSaveStatus('saved');
      registerUnsavedChanges('devices', false);
      showToast('Catalog published successfully!', 'success');
      setTimeout(() => setSaveStatus('idle'), 2800);
    } catch (err: any) {
      console.error('Failed to save products:', err);
      setSaveStatus('error');
      showToast(`Failed to save products: ${err.message || 'Check connection or image sizes.'}`, 'error');
    }
  };

  const getDeviceTypeLabel = (type: DeviceType) => {
    switch (type) {
      case 'brand_new': return '🟢 Brand New';
      case 'open_box': return '🟡 Open Box';
      case 'refurbished': return '🔵 Refurbished';
      case 'demo_unit': return '🟣 Demo Unit';
      case 'used': return '🟠 Used Phone';
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Action Header */}
      <div className="device-mgr-header">
        <div>
          <h2 style={{ fontSize: '20px', fontWeight: 800, margin: 0 }}>Smartphone Catalog</h2>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
            Add phones with multi-photo upload &amp; cropping, edit specs, or sync stock to the store.
          </p>
        </div>

        <button
          onClick={openAddModal}
          className="premium-btn btn-primary"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '10px 18px', borderRadius: '12px' }}
        >
          <Plus size={16} />
          <span>Add Smartphone</span>
        </button>
      </div>

      {/* Floating Save Changes Bar */}
      {saveStatus !== 'idle' && (
        <div className="banner-save-bar">
          <div className="banner-save-status">
            <span
              className={`banner-save-dot ${
                saveStatus === 'unsaved'
                  ? 'state-unsaved'
                  : saveStatus === 'saving'
                    ? 'state-saving'
                    : saveStatus === 'saved'
                      ? 'state-saved'
                      : 'state-error'
              }`}
            />
            <span>
              {saveStatus === 'unsaved' && 'You have unpublished catalog changes'}
              {saveStatus === 'saving' && 'Syncing catalog changes to cloud...'}
              {saveStatus === 'saved' && 'Catalog published successfully!'}
              {saveStatus === 'error' && 'Failed to publish changes. Check connection or image sizes.'}
            </span>
          </div>

          <div className="banner-save-actions">
            <button
              type="button"
              onClick={handleDiscard}
              className="premium-btn btn-secondary btn-compact"
              style={{ padding: '8px 14px', borderRadius: '10px', fontSize: '12px' }}
              disabled={saveStatus === 'saving'}
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleSaveChanges}
              className="premium-btn btn-primary btn-compact"
              style={{ padding: '8px 18px', borderRadius: '10px', fontSize: '12px' }}
              disabled={saveStatus !== 'unsaved'}
            >
              {saveStatus === 'saving' ? 'Publishing...' : 'Save Changes'}
            </button>
          </div>
        </div>
      )}

      {/* Search & Classification Filter Bar */}
      <div className="device-mgr-filters glass-card">
        <div className="device-mgr-search-wrap">
          <Search size={15} className="device-mgr-search-icon" />
          <input
            type="text"
            className="input-field"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search brand, model, variant, or RAM..."
          />
        </div>

        <div className="device-mgr-filter-pills">
          {(
            [
              { id: 'all', label: `All (${localDevices.length})` },
              { id: 'brand_new', label: 'Brand New' },
              { id: 'used', label: 'Used' },
              { id: 'open_box', label: 'Open Box' },
              { id: 'refurbished', label: 'Refurbished' },
              { id: 'demo_unit', label: 'Demo' },
            ] as const
          ).map(pill => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setTypeFilter(pill.id)}
              className={`device-mgr-pill btn-compact${typeFilter === pill.id ? ' is-active' : ''}`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <select
          value={stockFilter}
          onChange={(e) => setStockFilter(e.target.value as any)}
          className="input-field device-mgr-stock-select"
          aria-label="Filter by stock level"
        >
          <option value="all">All Stock Levels</option>
          <option value="in_stock">In Stock (&gt;0)</option>
          <option value="low_stock">Low Stock (1-2)</option>
          <option value="out_of_stock">Out of Stock (0)</option>
        </select>
      </div>

      {/* Catalog Table */}
      <div className="glass-card" style={{ padding: '0', overflow: 'hidden', borderRadius: '16px' }}>
        {/* Desktop View */}
        <div className="desktop-only" style={{ overflowX: 'auto', width: '100%' }}>
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '13px',
              textAlign: 'left',
            }}
          >
            <thead>
              <tr
                style={{
                  borderBottom: '2px solid var(--border-color)',
                  color: 'var(--text-muted)',
                  backgroundColor: 'var(--bg-subtle)',
                }}
              >
                <th style={{ padding: '14px 16px' }}>Device Details</th>
                <th style={{ padding: '14px 16px' }}>Classification</th>
                <th style={{ padding: '14px 16px' }}>Specs</th>
                <th style={{ padding: '14px 16px', textAlign: 'right' }}>MRP</th>
                <th style={{ padding: '14px 16px', textAlign: 'right' }}>Offer Price</th>
                <th style={{ padding: '14px 16px', textAlign: 'center' }}>Stock</th>
                <th style={{ padding: '14px 16px' }}>Status</th>
                <th style={{ padding: '14px 16px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredDevices.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    No smartphones match the current filter.
                  </td>
                </tr>
              ) : (
                filteredDevices.map(d => (
                  <tr
                    key={d.id}
                    style={{
                      borderBottom: '1px solid var(--border-color)',
                      transition: 'background-color 0.2s',
                    }}
                  >
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div style={{ position: 'relative', flexShrink: 0 }}>
                          <img
                            src={d.images[0] || '/logo.jpg'}
                            alt={d.modelName}
                            style={{
                              width: '44px',
                              height: '44px',
                              objectFit: 'contain',
                              backgroundColor: 'var(--bg-subtle)',
                              borderRadius: '8px',
                              padding: '3px',
                            }}
                          />
                          {d.images.length > 1 && (
                            <span
                              style={{
                                position: 'absolute',
                                right: '-4px',
                                bottom: '-4px',
                                fontSize: '9px',
                                fontWeight: 800,
                                background: 'var(--primary)',
                                color: '#fff',
                                borderRadius: '999px',
                                padding: '1px 5px',
                              }}
                            >
                              {d.images.length}
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <strong style={{ fontSize: '14px' }}>{d.modelName}</strong>
                          <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                            {d.brand} • {d.variant}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td style={{ padding: '12px 16px', fontWeight: 600 }}>
                      {getDeviceTypeLabel(d.deviceType)}
                    </td>

                    <td style={{ padding: '12px 16px', color: 'var(--text-muted)' }}>
                      {d.ram} / {d.storage}
                    </td>

                    <td style={{ padding: '12px 16px', textAlign: 'right', color: 'var(--text-muted)' }}>
                      ₹{d.price.toLocaleString('en-IN')}
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 'bold' }}>
                      ₹{d.offerPrice.toLocaleString('en-IN')}
                    </td>

                    <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                      <span
                        style={{
                          fontWeight: 700,
                          color: d.stockCount <= 2 ? 'var(--error)' : 'inherit',
                        }}
                      >
                        {d.stockCount}
                      </span>
                    </td>

                    <td style={{ padding: '12px 16px' }}>
                      {d.stockCount === 0 ? (
                        <span className="badge badge-out">Out of stock</span>
                      ) : d.stockCount <= 2 ? (
                        <span className="badge badge-low-stock">Low Stock</span>
                      ) : (
                        <span className="badge badge-stock">Active</span>
                      )}
                    </td>

                    <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '8px' }}>
                        <button
                          onClick={() => openEditModal(d)}
                          style={{
                            border: 'none',
                            background: 'var(--bg-subtle)',
                            color: 'var(--text-main)',
                            cursor: 'pointer',
                            padding: '6px',
                            borderRadius: '6px',
                          }}
                          title="Edit Device"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          onClick={() => handleDuplicate(d.id)}
                          style={{
                            border: 'none',
                            background: 'var(--bg-subtle)',
                            color: 'var(--text-main)',
                            cursor: 'pointer',
                            padding: '6px',
                            borderRadius: '6px',
                          }}
                          title="Duplicate Device"
                        >
                          <Copy size={13} />
                        </button>
                        <button
                          onClick={() => handleDelete(d.id)}
                          style={{
                            border: 'none',
                            background: 'rgba(239,68,68,0.1)',
                            color: 'var(--error)',
                            cursor: 'pointer',
                            padding: '6px',
                            borderRadius: '6px',
                          }}
                          title="Delete Device"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile View */}
        <div className="mobile-only-flex" style={{ flexDirection: 'column', gap: '12px', padding: '12px' }}>
          {filteredDevices.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '28px 16px', color: 'var(--text-muted)' }}>
              <Smartphone size={24} style={{ opacity: 0.45, marginBottom: '6px' }} />
              <div>No smartphones match the current filter.</div>
            </div>
          ) : (
            filteredDevices.map(d => (
              <div key={d.id} className="device-mgr-mobile-card">
                <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                  <div style={{ position: 'relative', flexShrink: 0 }}>
                    <img
                      src={d.images[0] || '/logo.jpg'}
                      alt={d.modelName}
                      style={{
                        width: '54px',
                        height: '54px',
                        objectFit: 'contain',
                        backgroundColor: 'var(--bg-subtle)',
                        borderRadius: '10px',
                        padding: '4px',
                      }}
                    />
                    {d.images.length > 1 && (
                      <span
                        style={{
                          position: 'absolute',
                          right: '-4px',
                          bottom: '-4px',
                          fontSize: '9px',
                          fontWeight: 800,
                          background: 'var(--primary)',
                          color: '#fff',
                          borderRadius: '999px',
                          padding: '1px 5px',
                        }}
                      >
                        {d.images.length}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
                    <strong style={{ fontSize: '14.5px', lineHeight: 1.25 }}>{d.modelName}</strong>
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      {d.brand} • {d.variant}
                    </span>
                  </div>
                  <div>
                    {d.stockCount === 0 ? (
                      <span className="badge badge-out">Out</span>
                    ) : d.stockCount <= 2 ? (
                      <span className="badge badge-low-stock">Low</span>
                    ) : (
                      <span className="badge badge-stock">Active</span>
                    )}
                  </div>
                </div>

                <div className="device-mgr-mobile-meta">
                  <div>
                    Type:{' '}
                    <strong style={{ color: 'var(--text-main)' }}>
                      {getDeviceTypeLabel(d.deviceType).split(' ').slice(1).join(' ') || getDeviceTypeLabel(d.deviceType)}
                    </strong>
                  </div>
                  <div>
                    Specs: <strong style={{ color: 'var(--text-main)' }}>{d.ram}/{d.storage}</strong>
                  </div>
                  <div>
                    Stock:{' '}
                    <strong style={{ color: d.stockCount <= 2 ? 'var(--error)' : 'var(--text-main)' }}>
                      {d.stockCount} units
                    </strong>
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    borderTop: '1px solid var(--border-color)',
                    paddingTop: '8px',
                  }}
                >
                  <div>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Offer Price: </span>
                    <strong style={{ fontSize: '15px', color: 'var(--text-main)' }}>
                      ₹{d.offerPrice.toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <span style={{ fontSize: '12px', textDecoration: 'line-through', color: 'var(--text-muted)' }}>
                    ₹{d.price.toLocaleString('en-IN')}
                  </span>
                </div>

                <div style={{ display: 'flex', gap: '6px', borderTop: '1px solid var(--border-color)', paddingTop: '8px' }}>
                  <button
                    onClick={() => openEditModal(d)}
                    className="premium-btn btn-primary btn-compact"
                    style={{ flex: 1, borderRadius: '9px', fontSize: '12px', minHeight: '38px' }}
                  >
                    <Edit2 size={13} />
                    <span>Edit</span>
                  </button>
                  <button
                    onClick={() => handleDuplicate(d.id)}
                    className="premium-btn btn-secondary btn-compact"
                    style={{ flex: 1, borderRadius: '9px', fontSize: '12px', minHeight: '38px' }}
                  >
                    <Copy size={13} />
                    <span>Duplicate</span>
                  </button>
                  <button
                    onClick={() => handleDelete(d.id)}
                    className="premium-btn btn-secondary btn-compact"
                    style={{
                      padding: '8px 12px',
                      borderRadius: '9px',
                      minHeight: '38px',
                      borderColor: 'var(--error)',
                      color: 'var(--error)',
                    }}
                    title="Delete"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Responsive Add / Edit Smartphone Studio Modal */}
      <DeviceEditorModal
        isOpen={isModalOpen}
        editingDevice={editingDevice}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSaveFromModal}
      />
    </div>
  );
};
