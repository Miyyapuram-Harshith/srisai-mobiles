import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Banner } from '../types';
import { api } from '../lib/api-client';
import {
  Plus, Trash, GripVertical, ChevronUp, ChevronDown,
  Copy, Edit3, Power, Clock, ExternalLink, Image as ImageIcon
} from 'lucide-react';
import { BannerEditorModal } from './BannerEditorModal';
import { computeFieldDiffs, DiffFieldSpec, formatDiffSummary } from '../utils/auditDiff';

const BANNER_DIFF_FIELDS: DiffFieldSpec<Banner>[] = [
  { key: 'title', label: 'Title' },
  { key: 'subtitle', label: 'Subtitle' },
  { key: 'active', label: 'Active' },
  { key: 'priority', label: 'Slide Order' },
  { key: 'redirect_link', label: 'Redirect Link' },
  { key: 'start_date', label: 'Start Time' },
  { key: 'end_date', label: 'End Time' },
  { key: 'slideshow_timer', label: 'Timer (sec)' },
  { key: 'image_url', label: 'Banner Image', summarizeDataUrl: true },
];

type BannerFilterStatus = 'all' | 'active' | 'scheduled' | 'expired' | 'disabled';

const normalizeBannerForDiff = (b: Banner, index: number) => ({
  id: b.id,
  title: b.title || '',
  subtitle: b.subtitle || '',
  image_url: b.image_url || '',
  redirect_link: b.redirect_link || '',
  start_date: b.start_date || '',
  end_date: b.end_date || '',
  slideshow_timer: Number(b.slideshow_timer || 5),
  active: Boolean(b.active),
  priority: index + 1,
});

const getBannerStatus = (b: Banner): { key: Exclude<BannerFilterStatus, 'all'>; text: string; color: string; bg: string } => {
  if (!b.active) {
    return {
      key: 'disabled',
      text: 'Paused',
      color: 'var(--text-muted)',
      bg: 'rgba(148, 163, 184, 0.14)',
    };
  }
  const now = Date.now();
  const start = b.start_date ? new Date(b.start_date).getTime() : 0;
  const end = b.end_date ? new Date(b.end_date).getTime() : Infinity;

  if (!isNaN(start) && now < start) {
    return {
      key: 'scheduled',
      text: 'Scheduled',
      color: 'var(--warning)',
      bg: 'rgba(249, 115, 22, 0.14)',
    };
  }
  if (!isNaN(end) && now > end) {
    return {
      key: 'expired',
      text: 'Expired',
      color: 'var(--error)',
      bg: 'rgba(239, 68, 68, 0.14)',
    };
  }
  return {
    key: 'active',
    text: 'Active',
    color: 'var(--success)',
    bg: 'rgba(16, 185, 129, 0.14)',
  };
};

export const BannerManager: React.FC = () => {
  const { banners, devices, showToast, registerUnsavedChanges, refetchBanners, addAuditLog, currentUser, adminRole } = useApp();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBanner, setEditingBanner] = useState<Banner | null>(null);
  const [statusFilter, setStatusFilter] = useState<BannerFilterStatus>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Buffer & Edit states
  const [localBanners, setLocalBanners] = useState<Banner[]>([]);
  const [deletedBannerIds, setDeletedBannerIds] = useState<string[]>([]);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'unsaved' | 'saving' | 'saved' | 'error'>('idle');
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

  // Sync with context banners on initial load or successful save
  useEffect(() => {
    if (saveStatus !== 'unsaved' && saveStatus !== 'saving') {
      setLocalBanners(banners);
      setDeletedBannerIds([]);
    }
  }, [banners, saveStatus]);

  // Detect any local diff including title, image, schedule, timer, link, order, and active state
  useEffect(() => {
    const normLocal = localBanners.map((b, idx) => normalizeBannerForDiff(b, idx));
    const normContext = banners.map((b, idx) => normalizeBannerForDiff(b, idx));

    const hasDiff =
      JSON.stringify(normLocal) !== JSON.stringify(normContext) ||
      localBanners.some((b, idx) => b.priority !== idx + 1) ||
      deletedBannerIds.length > 0;

    if (hasDiff) {
      setSaveStatus('unsaved');
      registerUnsavedChanges('banners', true);
    } else {
      setSaveStatus('idle');
      registerUnsavedChanges('banners', false);
    }
  }, [localBanners, deletedBannerIds, banners, registerUnsavedChanges]);

  // Clear unsaved warning lock on unmount
  useEffect(() => {
    return () => {
      registerUnsavedChanges('banners', false);
    };
  }, [registerUnsavedChanges]);

  const openAddModal = () => {
    setEditingBanner(null);
    setIsModalOpen(true);
  };

  const openEditModal = (b: Banner) => {
    setEditingBanner(b);
    setIsModalOpen(true);
  };

  const handleModalSave = (savedBanner: Banner) => {
    if (editingBanner) {
      setLocalBanners(prev => prev.map(b => (b.id === editingBanner.id ? savedBanner : b)));
      showToast('Banner slide updated locally. Click "Save Changes" to publish.', 'info');
    } else {
      setLocalBanners(prev => [...prev, savedBanner].map((b, idx) => ({ ...b, priority: idx + 1 })));
      showToast('Banner slide added locally. Click "Save Changes" to publish.', 'info');
    }
    setIsModalOpen(false);
  };

  const handleDiscard = () => {
    setLocalBanners(banners);
    setDeletedBannerIds([]);
    setConfirmDeleteId(null);
    setSaveStatus('idle');
    registerUnsavedChanges('banners', false);
    showToast('Changes discarded', 'info');
  };

  const handleSaveChanges = async () => {
    setSaveStatus('saving');
    try {
      const origMap = new Map(banners.map((b, idx) => [b.id, normalizeBannerForDiff(b, idx)]));
      const actorName = currentUser?.name || currentUser?.email?.split('@')[0] || 'Admin';

      for (const id of deletedBannerIds) {
        const deletedObj = origMap.get(id);
        await api.delete(`/api/banners/${encodeURIComponent(id)}`);
        addAuditLog(
          `Deleted Banner Slide: ${deletedObj?.title || id}`,
          actorName,
          {
            actorRole: adminRole,
            module: 'banners',
            entityType: 'banner',
            entityId: id,
            entityLabel: deletedObj?.title || id,
            severity: 'critical',
            changes: [{ field: 'active', label: 'Slide', before: deletedObj?.title || id, after: 'Deleted' }],
          }
        );
      }

      for (const [index, b] of localBanners.entries()) {
        const normalizedLocal = normalizeBannerForDiff(b, index);
        const orig = origMap.get(b.id);
        const isCreated = b.id.startsWith('banner-temp-') || !orig;

        if (!isCreated && JSON.stringify(normalizedLocal) === JSON.stringify(orig)) {
          continue;
        }

        const dbBanner = {
          title: b.title,
          subtitle: b.subtitle || b.title,
          image_url: b.image_url,
          active: b.active,
          priority: index + 1,
          redirect_link: b.redirect_link,
          start_date: b.start_date,
          end_date: b.end_date,
          slideshow_timer: b.slideshow_timer,
        };

        if (isCreated) {
          await api.post('/api/banners', dbBanner);
          addAuditLog(
            `Added Hero Banner: ${b.title || 'Untitled Banner'}`,
            actorName,
            {
              actorRole: adminRole,
              module: 'banners',
              entityType: 'banner',
              entityId: b.id,
              entityLabel: b.title || 'Banner Slide',
              severity: 'info',
              summary: `Slide #${index + 1} • ${b.active ? 'Active' : 'Paused'}`,
              changes: [
                { field: 'title', label: 'Title', before: 'New', after: b.title || 'Untitled' },
                { field: 'priority', label: 'Slide Order', before: 'New', after: `#${index + 1}` },
              ],
            }
          );
        } else {
          await api.put(`/api/banners/${encodeURIComponent(b.id)}`, dbBanner);
          const diffs = computeFieldDiffs(orig as Banner, normalizedLocal as Banner, BANNER_DIFF_FIELDS);
          addAuditLog(
            `Updated Hero Banner: ${b.title || b.id} (${diffs.length} change${diffs.length === 1 ? '' : 's'})`,
            actorName,
            {
              actorRole: adminRole,
              module: 'banners',
              entityType: 'banner',
              entityId: b.id,
              entityLabel: b.title || b.id,
              severity: diffs.some(df => df.field === 'active') ? 'warning' : 'info',
              summary: formatDiffSummary(diffs),
              changes: diffs,
            }
          );
        }
      }

      await refetchBanners();
      setSaveStatus('saved');
      registerUnsavedChanges('banners', false);
      showToast('Banners saved successfully!', 'success');
      setTimeout(() => setSaveStatus('idle'), 3000);
    } catch (err: any) {
      console.error('Failed to save banners:', err);
      setSaveStatus('error');
      showToast('Failed to save banners: ' + (err?.message || 'Unknown error'), 'error');
    }
  };

  const handleMove = (fromIndex: number, direction: -1 | 1) => {
    const toIndex = fromIndex + direction;
    if (toIndex < 0 || toIndex >= localBanners.length) return;
    const list = [...localBanners];
    const [moved] = list.splice(fromIndex, 1);
    list.splice(toIndex, 0, moved);
    setLocalBanners(list.map((b, idx) => ({ ...b, priority: idx + 1 })));
  };

  const handleDuplicate = (b: Banner) => {
    const clone: Banner = {
      ...b,
      id: `banner-temp-${Date.now()}`,
      title: `${b.title} (Copy)`,
      priority: localBanners.length + 1,
    };
    setLocalBanners(prev => [...prev, clone].map((item, idx) => ({ ...item, priority: idx + 1 })));
    showToast('Banner duplicated', 'info');
  };

  const handleToggleActive = (id: string) => {
    setLocalBanners(prev => prev.map(b => (b.id === id ? { ...b, active: !b.active } : b)));
  };

  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === index) return;

    const list = [...localBanners];
    const [item] = list.splice(draggedIndex, 1);
    list.splice(index, 0, item);

    setDraggedIndex(index);
    setLocalBanners(list.map((b, idx) => ({ ...b, priority: idx + 1 })));
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
  };

  const handleDelete = (id: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      setTimeout(() => {
        setConfirmDeleteId(prev => (prev === id ? null : prev));
      }, 3500);
      return;
    }

    setConfirmDeleteId(null);
    setLocalBanners(prev =>
      prev.filter(b => b.id !== id).map((b, idx) => ({ ...b, priority: idx + 1 }))
    );
    if (!id.startsWith('banner-temp-')) {
      setDeletedBannerIds(prev => [...prev, id]);
    }
    showToast('Slide removed. Save changes to finalize.', 'info');
  };

  const filteredBanners = localBanners
    .map((banner, actualIndex) => ({ banner, actualIndex, status: getBannerStatus(banner) }))
    .filter(item => statusFilter === 'all' || item.status.key === statusFilter);

  const counts = {
    all: localBanners.length,
    active: localBanners.filter(b => getBannerStatus(b).key === 'active').length,
    scheduled: localBanners.filter(b => getBannerStatus(b).key === 'scheduled').length,
    expired: localBanners.filter(b => getBannerStatus(b).key === 'expired').length,
    disabled: localBanners.filter(b => getBannerStatus(b).key === 'disabled').length,
  };

  return (
    <div className="banner-mgr-root">
      {/* Top Controls */}
      <div className="banner-mgr-top">
        <div>
          <h2 className="banner-mgr-heading">Hero Carousel Banners</h2>
          <p className="banner-mgr-subheading">
            Upload, crop, preview, schedule, and reorder homepage promotional slides.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="premium-btn btn-primary banner-mgr-add-btn"
        >
          <Plus size={16} />
          <span>Add Banner Slide</span>
        </button>
      </div>

      {/* Status Filter Tabs */}
      {localBanners.length > 0 && (
        <div className="banner-mgr-filter-row" role="tablist" aria-label="Filter banners by status">
          {([
            { key: 'all', label: `All (${counts.all})` },
            { key: 'active', label: `Active (${counts.active})` },
            { key: 'scheduled', label: `Scheduled (${counts.scheduled})` },
            { key: 'expired', label: `Expired (${counts.expired})` },
            { key: 'disabled', label: `Paused (${counts.disabled})` },
          ] as { key: BannerFilterStatus; label: string }[]).map(tab => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.key}
              onClick={() => setStatusFilter(tab.key)}
              className={`banner-mgr-filter-pill btn-compact${statusFilter === tab.key ? ' is-active' : ''}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* Floating Save Changes Bar */}
      {saveStatus !== 'idle' && (
        <div className="banner-save-bar glass">
          <div className="banner-save-status">
            <span className={`banner-save-dot state-${saveStatus}`} />
            <span>
              {saveStatus === 'unsaved' && 'You have unsaved banner changes'}
              {saveStatus === 'saving' && 'Saving banner updates...'}
              {saveStatus === 'saved' && 'Banners published successfully!'}
              {saveStatus === 'error' && 'Save failed. Please retry.'}
            </span>
          </div>

          <div className="banner-save-actions">
            <button
              type="button"
              onClick={handleDiscard}
              className="premium-btn btn-secondary btn-compact"
              disabled={saveStatus === 'saving'}
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleSaveChanges}
              className="premium-btn btn-primary btn-compact"
              disabled={saveStatus !== 'unsaved'}
            >
              {saveStatus === 'saving' ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      )}

      {/* Responsive Banner Slide List */}
      {filteredBanners.length === 0 ? (
        <div className="glass-card banner-mgr-empty">
          <ImageIcon size={36} strokeWidth={1.3} style={{ color: 'var(--text-muted)' }} />
          <h3>No banner slides {statusFilter !== 'all' ? `in "${statusFilter}"` : 'configured'}</h3>
          <p>Create a carousel banner with image upload, cropping, and mobile preview.</p>
          {statusFilter === 'all' && (
            <button type="button" onClick={openAddModal} className="premium-btn btn-primary btn-compact">
              <Plus size={15} /> Create First Banner
            </button>
          )}
        </div>
      ) : (
        <div className="banner-mgr-list">
          {filteredBanners.map(({ banner: b, actualIndex, status }) => (
            <div
              key={b.id}
              draggable={statusFilter === 'all'}
              onDragStart={(e) => statusFilter === 'all' && handleDragStart(e, actualIndex)}
              onDragOver={(e) => statusFilter === 'all' && handleDragOver(e, actualIndex)}
              onDragEnd={handleDragEnd}
              className={`glass-card banner-mgr-card${draggedIndex === actualIndex ? ' is-dragging' : ''}`}
            >
              {/* Drag Grip & Priority + Thumbnail */}
              <div className="banner-mgr-card-media">
                <div className="banner-mgr-order-controls">
                  {statusFilter === 'all' && (
                    <span className="banner-mgr-grip" title="Drag to reorder">
                      <GripVertical size={17} />
                    </span>
                  )}
                  <span className="banner-mgr-priority">#{actualIndex + 1}</span>
                </div>

                <div className="banner-mgr-thumb-wrap" onClick={() => openEditModal(b)}>
                  <img
                    src={b.image_url}
                    alt={b.title}
                    className="banner-mgr-thumb"
                  />
                </div>
              </div>

              {/* Slide Metadata */}
              <div className="banner-mgr-card-info" onClick={() => openEditModal(b)}>
                <div className="banner-mgr-title-row">
                  <strong>{b.title}</strong>
                  <span
                    className="banner-mgr-status-badge"
                    style={{ color: status.color, backgroundColor: status.bg }}
                  >
                    {status.text}
                  </span>
                </div>

                <div className="banner-mgr-meta-row">
                  <span>
                    <ExternalLink size={11} /> {b.redirect_link || '#home'}
                  </span>
                  <span>
                    <Clock size={11} /> {b.slideshow_timer}s
                  </span>
                  {b.end_date && (
                    <span>
                      Ends {new Date(b.end_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                    </span>
                  )}
                </div>
              </div>

              {/* Action Controls (touch-friendly for mobile + desktop) */}
              <div className="banner-mgr-card-actions">
                <div className="banner-mgr-move-btns">
                  <button
                    type="button"
                    onClick={() => handleMove(actualIndex, -1)}
                    disabled={actualIndex === 0}
                    className="banner-mgr-icon-btn btn-compact"
                    aria-label="Move slide up"
                    title="Move up"
                  >
                    <ChevronUp size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(actualIndex, 1)}
                    disabled={actualIndex === localBanners.length - 1}
                    className="banner-mgr-icon-btn btn-compact"
                    aria-label="Move slide down"
                    title="Move down"
                  >
                    <ChevronDown size={15} />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleToggleActive(b.id)}
                  className={`banner-mgr-icon-btn btn-compact${b.active ? ' is-on' : ''}`}
                  aria-label={b.active ? 'Pause banner slide' : 'Enable banner slide'}
                  title={b.active ? 'Pause slide' : 'Enable slide'}
                >
                  <Power size={14} />
                </button>

                <button
                  type="button"
                  onClick={() => handleDuplicate(b)}
                  className="banner-mgr-icon-btn btn-compact"
                  aria-label="Duplicate banner slide"
                  title="Duplicate slide"
                >
                  <Copy size={14} />
                </button>

                <button
                  type="button"
                  onClick={() => openEditModal(b)}
                  className="premium-btn btn-secondary btn-compact banner-mgr-edit-btn"
                >
                  <Edit3 size={13} />
                  <span>Edit</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDelete(b.id)}
                  className={`banner-mgr-delete-btn btn-compact${confirmDeleteId === b.id ? ' is-confirm' : ''}`}
                  aria-label={confirmDeleteId === b.id ? 'Confirm delete banner slide' : 'Delete banner slide'}
                  title={confirmDeleteId === b.id ? 'Tap again to confirm' : 'Delete slide'}
                >
                  <Trash size={14} />
                  {confirmDeleteId === b.id && <span>Confirm</span>}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Advanced Responsive Banner Studio & Cropper Modal */}
      {isModalOpen && (
        <BannerEditorModal
          banner={editingBanner}
          devices={devices}
          defaultPriority={localBanners.length + 1}
          onSave={handleModalSave}
          onClose={() => setIsModalOpen(false)}
        />
      )}
    </div>
  );
};
