import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { InstagramPost, InstagramSettings } from '../types';
import { api, ApiClientError } from '../lib/api-client';
import { BannerImageCropper } from './BannerImageCropper';
import { compressImageSource, estimateDataUrlBytes, formatByteSize, optimizeImageFile } from '../utils/bannerImageUtils';
import { computeFieldDiffs, DiffFieldSpec, formatDiffSummary } from '../utils/auditDiff';

const IG_POST_DIFF_FIELDS: DiffFieldSpec<InstagramPost>[] = [
  { key: 'url', label: 'Post URL' },
  { key: 'type', label: 'Type' },
  { key: 'position', label: 'Position' },
  { key: 'displayOrder', label: 'Order' },
  { key: 'isFeatured', label: 'Featured' },
  { key: 'isActive', label: 'Active' },
  { key: 'customTitle', label: 'Title' },
  { key: 'customDescription', label: 'Description' },
  { key: 'expiryDate', label: 'Expiry Date' },
  { key: 'thumbnailUrl', label: 'Thumbnail', summarizeDataUrl: true },
];

const IG_SETTINGS_DIFF_FIELDS: DiffFieldSpec<InstagramSettings>[] = [
  { key: 'showSection', label: 'Show Section' },
  { key: 'sectionTitle', label: 'Section Title' },
  { key: 'sectionSubtitle', label: 'Subtitle' },
  { key: 'postsCount', label: 'Posts Limit' },
  { key: 'layout', label: 'Layout' },
  { key: 'autoSlide', label: 'Auto Slide' },
  { key: 'autoSlideInterval', label: 'Slide Interval' },
  { key: 'showFollowButton', label: 'Show Follow Button' },
  { key: 'showSectionTitle', label: 'Show Heading' },
];
import {
  Plus, Trash2, Edit, Eye, EyeOff, Star, ExternalLink,
  Image, GripVertical, Camera, X, Check, Upload, RefreshCw, Crop,
  ChevronUp, ChevronDown, Settings, BarChart2, Calendar, LayoutGrid, Sliders, AlertCircle
} from 'lucide-react';

const InstagramIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" style={style}>
    <rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect>
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path>
    <line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line>
  </svg>
);

const detectPostType = (url: string): 'post' | 'reel' | 'carousel' => {
  if (url.includes('/reel/') || url.includes('/reels/')) return 'reel';
  if (url.includes('/p/')) return 'post';
  return 'post';
};

const typeColors: Record<string, string> = {
  post: '#3b82f6',
  reel: '#a855f7',
  carousel: '#f59e0b'
};

const positionLabels: Record<InstagramPost['position'], string> = {
  top: 'Homepage Top',
  middle: 'Homepage Middle',
  bottom: 'Homepage Bottom',
  offers: 'Offers Section',
  featured: 'Featured Section'
};

export const InstagramManager: React.FC = () => {
  const {
    instagramPosts, instagramSettings, showToast, registerUnsavedChanges, refetchInstagram, refetchSettings,
    addAuditLog, currentUser, adminRole
  } = useApp();

  const [showForm, setShowForm] = useState(false);
  const [editingPost, setEditingPost] = useState<InstagramPost | null>(null);
  const [activeTab, setActiveTab] = useState<'posts' | 'settings' | 'analytics'>('posts');

  // Form states
  const [formUrl, setFormUrl] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formDisplayOrder, setFormDisplayOrder] = useState(0);
  const [formFeatured, setFormFeatured] = useState(false);
  const [formActive, setFormActive] = useState(true);
  const [formThumbnail, setFormThumbnail] = useState('');
  const [formType, setFormType] = useState<'post' | 'reel' | 'carousel'>('post');
  const [formPosition, setFormPosition] = useState<InstagramPost['position']>('middle');
  const [formExpiryDate, setFormExpiryDate] = useState('');
  const [autoFetchStatus, setAutoFetchStatus] = useState<'idle' | 'loading' | 'success' | 'restricted' | 'error'>('idle');
  const [autoFetchMessage, setAutoFetchMessage] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [showCropper, setShowCropper] = useState(false);

  const debounceTimerRef = useRef<number | null>(null);
  const fetchControllerRef = useRef<AbortController | null>(null);

  // Settings states
  const [showSection, setShowSection] = useState(instagramSettings.showSection);
  const [sectionTitle, setSectionTitle] = useState(instagramSettings.sectionTitle);
  const [sectionSubtitle, setSectionSubtitle] = useState(instagramSettings.sectionSubtitle);
  const [postsCount, setPostsCount] = useState(instagramSettings.postsCount);
  const [layout, setLayout] = useState<InstagramSettings['layout']>(instagramSettings.layout);
  const [autoSlide, setAutoSlide] = useState(instagramSettings.autoSlide);
  const [autoSlideInterval, setAutoSlideInterval] = useState(instagramSettings.autoSlideInterval);
  const [showFollowButton, setShowFollowButton] = useState(instagramSettings.showFollowButton);
  const [showSectionTitle, setShowSectionTitle] = useState(instagramSettings.showSectionTitle);

  // Buffer states
  const [localPosts, setLocalPosts] = useState<InstagramPost[]>([]);
  const [deletedPostIds, setDeletedPostIds] = useState<string[]>([]);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'unsaved' | 'saving' | 'saved' | 'error'>('idle');

  // Check broken images
  const [brokenPosts, setBrokenPosts] = useState<string[]>([]);

  // Sync with context on load / save success
  useEffect(() => {
    if (saveStatus !== 'unsaved' && saveStatus !== 'saving') {
      setLocalPosts(instagramPosts);
      setDeletedPostIds([]);
      setShowSection(instagramSettings.showSection);
      setSectionTitle(instagramSettings.sectionTitle);
      setSectionSubtitle(instagramSettings.sectionSubtitle);
      setPostsCount(instagramSettings.postsCount);
      setLayout(instagramSettings.layout);
      setAutoSlide(instagramSettings.autoSlide);
      setAutoSlideInterval(instagramSettings.autoSlideInterval);
      setShowFollowButton(instagramSettings.showFollowButton);
      setShowSectionTitle(instagramSettings.showSectionTitle);
    }
  }, [instagramPosts, instagramSettings, saveStatus]);

  // Settings object helper for diffing
  const currentSettingsObj = {
    showSection,
    sectionTitle,
    sectionSubtitle,
    postsCount: Number(postsCount),
    layout,
    autoSlide,
    autoSlideInterval: Number(autoSlideInterval),
    showFollowButton,
    showSectionTitle,
    followHandle: instagramSettings.followHandle,
    followersCount: instagramSettings.followersCount
  };

  // Check for unsaved changes
  useEffect(() => {
    const postsDiff = JSON.stringify(localPosts) !== JSON.stringify(instagramPosts)
      || deletedPostIds.length > 0;
    const settingsDiff = JSON.stringify(currentSettingsObj) !== JSON.stringify(instagramSettings);
    
    if (postsDiff || settingsDiff) {
      setSaveStatus('unsaved');
      registerUnsavedChanges('instagram', true);
    } else {
      setSaveStatus('idle');
      registerUnsavedChanges('instagram', false);
    }
  }, [localPosts, deletedPostIds, showSection, sectionTitle, sectionSubtitle, postsCount, layout, autoSlide, autoSlideInterval, showFollowButton, showSectionTitle, instagramPosts, instagramSettings]);

  // Unmount protection
  useEffect(() => {
    return () => {
      registerUnsavedChanges('instagram', false);
    };
  }, []);

  useEffect(() => {
    localPosts.forEach(post => {
      const img = new window.Image();
      img.onload = () => {};
      img.onerror = () => {
        setBrokenPosts(prev => prev.includes(post.id) ? prev : [...prev, post.id]);
      };
      img.src = post.thumbnailUrl;
    });
  }, [localPosts]);

  const sortedPosts = [...localPosts].sort((a, b) => a.displayOrder - b.displayOrder);

  const resetForm = () => {
    setFormUrl('');
    setFormTitle('');
    setFormDescription('');
    setFormDisplayOrder(localPosts.length + 1);
    setFormFeatured(false);
    setFormActive(true);
    setFormThumbnail('');
    setFormType('post');
    setFormPosition('middle');
    setFormExpiryDate('');
    setAutoFetchStatus('idle');
    setAutoFetchMessage('');
    setFormError(null);
    setShowCropper(false);
    setEditingPost(null);
    if (debounceTimerRef.current) window.clearTimeout(debounceTimerRef.current);
    fetchControllerRef.current?.abort();
  };

  const openAddForm = () => {
    resetForm();
    setFormDisplayOrder(localPosts.length + 1);
    setShowForm(true);
  };

  const openEditForm = (post: InstagramPost) => {
    setEditingPost(post);
    setFormUrl(post.url);
    setFormTitle(post.customTitle || '');
    setFormDescription(post.customDescription || '');
    setFormDisplayOrder(post.displayOrder);
    setFormFeatured(post.isFeatured);
    setFormActive(post.isActive);
    setFormThumbnail(post.thumbnailUrl);
    setFormType(post.type);
    setFormPosition(post.position || 'middle');
    setFormExpiryDate(post.expiryDate ? post.expiryDate.split('T')[0] : '');
    setAutoFetchStatus('idle');
    setAutoFetchMessage('');
    setFormError(null);
    setShowCropper(false);
    setShowForm(true);
  };

  interface FetchMetaApiResult {
    resolved: boolean;
    reason?: string;
    postType?: 'post' | 'reel';
    thumbnailDataUrl?: string;
    title?: string | null;
    description?: string | null;
    message?: string;
  }

  const runServerAutoFetch = async (targetUrl: string) => {
    const trimmed = targetUrl.trim();
    if (!trimmed) return;

    fetchControllerRef.current?.abort();
    const controller = new AbortController();
    fetchControllerRef.current = controller;

    setAutoFetchStatus('loading');
    setAutoFetchMessage('Resolving post thumbnail via edge server...');

    try {
      const meta = await api.post<FetchMetaApiResult>(
        '/api/instagram-posts/fetch-meta',
        { url: trimmed },
        { signal: controller.signal }
      );

      if (controller.signal.aborted) return;

      if (meta.resolved && meta.thumbnailDataUrl) {
        let finalThumb = meta.thumbnailDataUrl;
        try {
          const compressed = await compressImageSource(meta.thumbnailDataUrl, {
            maxDimension: 900,
            maxBytes: 180 * 1024,
            useAnonymousCors: false,
          });
          finalThumb = compressed.dataUrl;
        } catch {
          // Keep original server-encoded data URL if client recompression is skipped
        }

        setFormThumbnail(finalThumb);
        if (meta.postType) setFormType(meta.postType);
        if (meta.title && !formTitle.trim()) {
          const cleanTitle = meta.title.replace(/\s+on Instagram.*$/i, '').trim();
          if (cleanTitle) setFormTitle(cleanTitle.slice(0, 80));
        }
        if (meta.description && !formDescription.trim()) {
          setFormDescription(meta.description.slice(0, 200));
        }
        setAutoFetchStatus('success');
        setAutoFetchMessage(
          `Thumbnail extracted & optimized (${formatByteSize(estimateDataUrlBytes(finalThumb))}).`
        );
        return;
      }

      setAutoFetchStatus('restricted');
      setAutoFetchMessage(
        meta.message ||
          'Instagram restricted automated preview for this link. Upload a thumbnail file or paste an image URL below.'
      );
    } catch (err: any) {
      if (controller.signal.aborted) return;

      // Secondary public oEmbed/OG JSON fallback only if same-origin Pages Functions API isn't running (e.g. standalone Vite dev)
      const isWorkerMissing =
        err instanceof ApiClientError && (err.status === 404 || err.status === 405 || err.status === 0 || err.code === 'INVALID_RESPONSE');

      if (isWorkerMissing) {
        try {
          const fallbackRes = await fetch(`https://api.microlink.io/?url=${encodeURIComponent(trimmed)}`, {
            signal: controller.signal,
          });
          if (fallbackRes.ok) {
            const payload = await fallbackRes.json();
            const remoteImg = payload?.data?.image?.url as string | undefined;
            if (remoteImg) {
              setFormThumbnail(remoteImg);
              if (payload?.data?.title && !formTitle.trim()) {
                setFormTitle(String(payload.data.title).slice(0, 80));
              }
              setAutoFetchStatus('success');
              setAutoFetchMessage('Preview thumbnail fetched via fallback metadata resolver.');
              return;
            }
          }
        } catch {
          // Ignore fallback errors cleanly
        }
        setAutoFetchStatus('restricted');
        setAutoFetchMessage(
          'Edge auto-fetch endpoint is unavailable in standalone Vite mode. Upload or paste a thumbnail image below.'
        );
        return;
      }

      if (err instanceof ApiClientError && err.code === 'INVALID_INSTAGRAM_URL') {
        setAutoFetchStatus('error');
        setAutoFetchMessage(err.message);
      } else {
        setAutoFetchStatus('restricted');
        setAutoFetchMessage(
          'Unable to retrieve preview from Instagram right now. Upload or paste a thumbnail image below.'
        );
      }
    }
  };

  const handleUrlChange = (url: string) => {
    setFormUrl(url);
    setFormType(detectPostType(url));
    setFormError(null);

    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
    }

    const isInstagramPostLink =
      /(?:instagram\.com|instagr\.am)\/(?:[^/]+\/)?(?:p|reels?|tv|share)\/[A-Za-z0-9_-]+/i.test(url.trim());

    if (isInstagramPostLink) {
      setAutoFetchStatus('loading');
      setAutoFetchMessage('Resolving post thumbnail via edge server...');
      debounceTimerRef.current = window.setTimeout(() => {
        runServerAutoFetch(url);
      }, 450);
    } else if (autoFetchStatus !== 'idle') {
      setAutoFetchStatus('idle');
      setAutoFetchMessage('');
    }
  };

  const handleThumbnailUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormError(null);
    try {
      const optimized = await optimizeImageFile(file, {
        maxDimension: 900,
        maxBytes: 180 * 1024,
      });
      setFormThumbnail(optimized.dataUrl);
      setAutoFetchStatus('success');
      setAutoFetchMessage(`Thumbnail uploaded & optimized (${formatByteSize(optimized.bytes)}).`);
    } catch (err: any) {
      setFormError(err?.message || 'Unable to process selected image file.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!formUrl.trim()) {
      setFormError('Instagram URL is required.');
      return;
    }
    if (!formThumbnail.trim()) {
      setFormError('Please upload, crop, or paste a thumbnail image before saving.');
      return;
    }

    const id = editingPost?.id || `ig-temp-${Date.now()}`;
    const postData = {
      id,
      url: formUrl.trim(),
      type: formType,
      thumbnailUrl: formThumbnail,
      customTitle: formTitle.trim() || undefined,
      customDescription: formDescription.trim() || undefined,
      displayOrder: formDisplayOrder,
      isFeatured: formFeatured,
      isActive: formActive,
      position: formPosition,
      expiryDate: formExpiryDate ? new Date(formExpiryDate).toISOString() : undefined,
      views: editingPost?.views || 0,
      clicks: editingPost?.clicks || 0,
      createdAt: editingPost?.createdAt || new Date().toISOString()
    };

    if (editingPost) {
      setLocalPosts(prev => prev.map(p => p.id === editingPost.id ? postData : p));
    } else {
      setLocalPosts(prev => [...prev, postData]);
    }

    setShowForm(false);
    resetForm();
  };

  const handleDelete = (id: string) => {
    if (window.confirm('Are you sure you want to delete this Instagram post?')) {
      setLocalPosts(prev => prev.filter(p => p.id !== id));
      if (!id.startsWith('ig-temp-') && instagramPosts.some(p => p.id === id)) {
        setDeletedPostIds(prev => [...prev, id]);
      }
      showToast("Post removed locally", "info");
    }
  };

  const movePost = (index: number, direction: 'up' | 'down') => {
    const list = [...sortedPosts];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= list.length) return;

    const temp = list[index];
    list[index] = list[targetIndex];
    list[targetIndex] = temp;

    const reordered = list.map((p, i) => ({ ...p, displayOrder: i + 1 }));
    setLocalPosts(reordered);
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    showToast("Settings buffered locally, click Save Changes at the top to save to database", "info");
  };

  const handleDiscard = () => {
    setLocalPosts(instagramPosts);
    setDeletedPostIds([]);
    setShowSection(instagramSettings.showSection);
    setSectionTitle(instagramSettings.sectionTitle);
    setSectionSubtitle(instagramSettings.sectionSubtitle);
    setPostsCount(instagramSettings.postsCount);
    setLayout(instagramSettings.layout);
    setAutoSlide(instagramSettings.autoSlide);
    setAutoSlideInterval(instagramSettings.autoSlideInterval);
    setShowFollowButton(instagramSettings.showFollowButton);
    setShowSectionTitle(instagramSettings.showSectionTitle);
    
    setSaveStatus('idle');
    registerUnsavedChanges('instagram', false);
    showToast("Changes discarded", "info");
  };

  const handleSaveChanges = async () => {
    setSaveStatus('saving');
    try {
      const actorName = currentUser?.name || currentUser?.email?.split('@')[0] || 'Admin';
      const origMap = new Map(instagramPosts.map(p => [p.id, p]));
      const settingsDiffs = computeFieldDiffs(instagramSettings, currentSettingsObj, IG_SETTINGS_DIFF_FIELDS);

      await api.put('/api/settings', {
        instagram_settings: currentSettingsObj
      });

      if (settingsDiffs.length > 0) {
        addAuditLog(
          `Updated Instagram Section Settings (${settingsDiffs.length} change${settingsDiffs.length === 1 ? '' : 's'})`,
          actorName,
          {
            actorRole: adminRole,
            module: 'instagram',
            entityType: 'instagram_settings',
            entityLabel: 'Instagram Section Config',
            severity: 'info',
            summary: formatDiffSummary(settingsDiffs),
            changes: settingsDiffs,
          }
        );
      }

      for (const id of deletedPostIds) {
        const deletedPost = origMap.get(id);
        await api.delete(`/api/instagram-posts/${encodeURIComponent(id)}`);
        addAuditLog(
          `Deleted Instagram Post: ${deletedPost?.customTitle || deletedPost?.url || id}`,
          actorName,
          {
            actorRole: adminRole,
            module: 'instagram',
            entityType: 'instagram_post',
            entityId: id,
            entityLabel: deletedPost?.customTitle || id,
            severity: 'critical',
            changes: [{ field: 'url', label: 'Instagram Post', before: deletedPost?.url || id, after: 'Deleted' }],
          }
        );
      }

      for (const p of localPosts) {
        const orig = origMap.get(p.id);
        const isCreated = p.id.startsWith('ig-temp-') || !orig;
        if (!isCreated && JSON.stringify(p) === JSON.stringify(orig)) continue;

        const dbPost = {
          url: p.url,
          type: p.type,
          thumbnail_url: p.thumbnailUrl,
          custom_title: p.customTitle || null,
          custom_description: p.customDescription || null,
          display_order: p.displayOrder,
          is_featured: p.isFeatured,
          is_active: p.isActive,
          position: p.position || 'middle',
          expiry_date: p.expiryDate || null,
          views: p.views || 0,
          clicks: p.clicks || 0
        };
        
        if (isCreated) {
          await api.post('/api/instagram-posts', dbPost);
          addAuditLog(
            `Added Instagram ${p.type.toUpperCase()}: ${p.customTitle || p.url}`,
            actorName,
            {
              actorRole: adminRole,
              module: 'instagram',
              entityType: 'instagram_post',
              entityId: p.id,
              entityLabel: p.customTitle || p.url,
              severity: 'info',
              changes: [{ field: 'position', label: 'Display Position', before: 'New', after: p.position }],
            }
          );
        } else {
          await api.put(`/api/instagram-posts/${encodeURIComponent(p.id)}`, dbPost);
          const diffs = computeFieldDiffs(orig, p, IG_POST_DIFF_FIELDS);
          addAuditLog(
            `Updated Instagram Post: ${p.customTitle || p.id} (${diffs.length} change${diffs.length === 1 ? '' : 's'})`,
            actorName,
            {
              actorRole: adminRole,
              module: 'instagram',
              entityType: 'instagram_post',
              entityId: p.id,
              entityLabel: p.customTitle || p.id,
              severity: 'info',
              summary: formatDiffSummary(diffs),
              changes: diffs,
            }
          );
        }
      }

      await refetchInstagram();
      await refetchSettings();
      setSaveStatus('saved');
      registerUnsavedChanges('instagram', false);
      showToast("Instagram configuration saved successfully!", "success");
      setTimeout(() => setSaveStatus('idle'), 3000);
    } catch (err: any) {
      console.error("Failed to save Instagram:", err);
      setSaveStatus('error');
      showToast("Failed to save Instagram: " + err.message, "error");
    }
  };

  // Analytics Helpers
  const totalViews = localPosts.reduce((acc, p) => acc + (p.views || 0), 0);
  const totalClicks = localPosts.reduce((acc, p) => acc + (p.clicks || 0), 0);
  const sortedByViews = [...localPosts].sort((a, b) => (b.views || 0) - (a.views || 0));
  const sortedByClicks = [...localPosts].sort((a, b) => (b.clicks || 0) - (a.clicks || 0));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      
      {/* Header */}
      <div className="ig-mgr-header">
        <div>
          <h2 style={{ fontSize: '20px', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
            <InstagramIcon size={22} style={{ color: '#E1306C' }} />
            <span>Instagram Feed Manager</span>
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
            Manage Instagram posts &amp; reels, auto-cache thumbnails server-side, and configure storefront layouts.
          </p>
        </div>

        <div className="ig-mgr-tabs">
          <button
            onClick={() => setActiveTab('posts')}
            className={`premium-btn btn-compact ${activeTab === 'posts' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ borderRadius: '8px', fontSize: '12px', padding: '8px 14px' }}
          >
            <Camera size={14} />
            <span>Posts ({localPosts.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('settings')}
            className={`premium-btn btn-compact ${activeTab === 'settings' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ borderRadius: '8px', fontSize: '12px', padding: '8px 14px' }}
          >
            <Settings size={14} />
            <span>Config</span>
          </button>
          <button
            onClick={() => setActiveTab('analytics')}
            className={`premium-btn btn-compact ${activeTab === 'analytics' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ borderRadius: '8px', fontSize: '12px', padding: '8px 14px' }}
          >
            <BarChart2 size={14} />
            <span>Analytics</span>
          </button>
        </div>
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
              {saveStatus === 'unsaved' && 'You have unpublished Instagram changes'}
              {saveStatus === 'saving' && 'Syncing Instagram posts to cloud...'}
              {saveStatus === 'saved' && 'Instagram configuration saved successfully!'}
              {saveStatus === 'error' && 'Failed to save Instagram changes. Please retry.'}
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
              {saveStatus === 'saving' ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      )}

      {activeTab === 'posts' && (
        <>
          {/* Main Action Bar */}
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              onClick={openAddForm}
              className="premium-btn btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px', borderRadius: '12px' }}
            >
              <Plus size={16} />
              <span>Add Instagram Post</span>
            </button>
          </div>

          {/* Inline Form */}
          {showForm && (
            <div className="glass-card" style={{ padding: '24px', borderRadius: '16px', border: '1px solid var(--primary)', position: 'relative' }}>
              <button
                onClick={() => { setShowForm(false); resetForm(); }}
                style={{ position: 'absolute', top: '12px', right: '12px', border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
              >
                <X size={18} />
              </button>

              <h3 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Camera size={18} style={{ color: 'var(--primary)' }} />
                <span>{editingPost ? 'Edit Instagram Post' : 'Add New Instagram Post'}</span>
              </h3>

              <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {formError && (
                  <div className="product-img-alert" role="alert">
                    <AlertCircle size={15} style={{ flexShrink: 0 }} />
                    <span>{formError}</span>
                  </div>
                )}

                {/* Instagram URL + Server Auto-Fetch trigger */}
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    Instagram Post or Reel URL *
                  </label>
                  <div className="ig-url-fetch-row">
                    <input
                      type="url"
                      value={formUrl}
                      onChange={(e) => handleUrlChange(e.target.value)}
                      className="input-field"
                      placeholder="https://www.instagram.com/p/... or /reel/..."
                      required
                    />
                    <button
                      type="button"
                      className="premium-btn btn-secondary btn-compact"
                      onClick={() => runServerAutoFetch(formUrl)}
                      disabled={!formUrl.trim() || autoFetchStatus === 'loading'}
                      title="Fetch thumbnail & metadata via server"
                    >
                      <RefreshCw size={14} className={autoFetchStatus === 'loading' ? 'ig-spin' : ''} />
                      <span>{autoFetchStatus === 'loading' ? 'Fetching...' : 'Fetch Preview'}</span>
                    </button>
                  </div>

                  {/* Edge extraction status */}
                  {autoFetchStatus !== 'idle' && autoFetchMessage && (
                    <div
                      className={`ig-fetch-banner is-${autoFetchStatus}`}
                      role="status"
                    >
                      <span>{autoFetchMessage}</span>
                      {autoFetchStatus === 'restricted' && formUrl.trim() && (
                        <a
                          href={formUrl.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ig-fetch-open-link"
                        >
                          <ExternalLink size={12} />
                          <span>Open Post</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>

                {/* Overrides and Position */}
                <div className="ig-form-grid-2">
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Post Type Override
                    </label>
                    <select
                      value={formType}
                      onChange={(e) => setFormType(e.target.value as 'post' | 'reel' | 'carousel')}
                      className="input-field"
                      style={{ padding: '8px' }}
                    >
                      <option value="post">Standard Post</option>
                      <option value="reel">Reel Video</option>
                      <option value="carousel">Carousel Slide</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Display Position
                    </label>
                    <select
                      value={formPosition}
                      onChange={(e) => setFormPosition(e.target.value as any)}
                      className="input-field"
                      style={{ padding: '8px' }}
                    >
                      {Object.entries(positionLabels).map(([key, label]) => (
                        <option key={key} value={key}>{label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Thumbnail Upload & Cropper */}
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '6px' }}>
                    Thumbnail Cache Image *
                  </label>
                  <div className="ig-thumb-row">
                    <label className="premium-btn btn-secondary btn-compact" style={{ cursor: 'pointer' }}>
                      <Upload size={14} />
                      <span>Upload Image</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleThumbnailUpload}
                        style={{ display: 'none' }}
                      />
                    </label>
                    {formThumbnail && (
                      <button
                        type="button"
                        className="premium-btn btn-secondary btn-compact"
                        onClick={() => setShowCropper(s => !s)}
                      >
                        <Crop size={14} />
                        <span>{showCropper ? 'Hide Cropper' : 'Crop & Enhance'}</span>
                      </button>
                    )}
                    {formThumbnail && (
                      <img
                        src={formThumbnail}
                        alt="Thumbnail preview"
                        style={{
                          width: '56px',
                          height: '56px',
                          objectFit: 'cover',
                          borderRadius: '10px',
                          border: '1px solid var(--border-color)'
                        }}
                      />
                    )}
                  </div>

                  {showCropper && formThumbnail && (
                    <div className="product-img-crop-panel" style={{ marginTop: '10px' }}>
                      <BannerImageCropper
                        mode="product"
                        sourceImage={formThumbnail}
                        maxOutputWidth={900}
                        maxBytes={180 * 1024}
                        onCancel={() => setShowCropper(false)}
                        onApply={(result) => {
                          setFormThumbnail(result.dataUrl);
                          setAutoFetchStatus('success');
                          setAutoFetchMessage(`Thumbnail cropped & optimized (${formatByteSize(result.bytes)}).`);
                          setShowCropper(false);
                        }}
                      />
                    </div>
                  )}

                  <input
                    type="text"
                    value={formThumbnail}
                    onChange={(e) => setFormThumbnail(e.target.value)}
                    className="input-field"
                    placeholder="Or paste custom image URL directly..."
                    style={{ marginTop: '8px' }}
                  />
                </div>

                {/* Title, Display Order, Expiry */}
                <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 1.5fr', gap: '12px' }}>
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Custom Title (optional)
                    </label>
                    <input
                      type="text"
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      className="input-field"
                      placeholder="e.g. Unboxing S24 Ultra"
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Display Order
                    </label>
                    <input
                      type="number"
                      value={formDisplayOrder}
                      onChange={(e) => setFormDisplayOrder(Number(e.target.value))}
                      className="input-field"
                      min={1}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                      Expiry Date (hides after date)
                    </label>
                    <input
                      type="date"
                      value={formExpiryDate}
                      onChange={(e) => setFormExpiryDate(e.target.value)}
                      className="input-field"
                    />
                  </div>
                </div>

                {/* Description */}
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>
                    Custom Description (optional)
                  </label>
                  <textarea
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    className="input-field"
                    placeholder="Provide a caption or key tag info..."
                    rows={2}
                    style={{ resize: 'vertical' }}
                  />
                </div>

                {/* Featured & Active Toggles */}
                <div style={{ display: 'flex', gap: '24px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px' }}>
                    <input type="checkbox" checked={formFeatured} onChange={(e) => setFormFeatured(e.target.checked)} style={{ width: '16px', height: '16px' }} />
                    <Star size={14} style={{ color: formFeatured ? '#f59e0b' : 'var(--text-muted)' }} />
                    <span>Featured Post</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px' }}>
                    <input type="checkbox" checked={formActive} onChange={(e) => setFormActive(e.target.checked)} style={{ width: '16px', height: '16px' }} />
                    {formActive ? <Eye size={14} style={{ color: 'var(--success)' }} /> : <EyeOff size={14} style={{ color: 'var(--text-muted)' }} />}
                    <span>Active Display Status</span>
                  </label>
                </div>

                {/* Actions */}
                <div style={{ display: 'flex', gap: '12px', marginTop: '6px' }}>
                  <button
                    type="button"
                    onClick={() => { setShowForm(false); resetForm(); }}
                    className="premium-btn btn-secondary"
                    style={{ flex: 1, padding: '12px' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="premium-btn btn-primary"
                    style={{ flex: 1.5, padding: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                  >
                    <Check size={16} />
                    <span>{editingPost ? 'Update Post' : 'Save Post'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Posts List */}
          {sortedPosts.length === 0 ? (
            <div className="glass-card" style={{ padding: '60px 20px', textAlign: 'center', borderRadius: '16px' }}>
              <Image size={48} strokeWidth={1} style={{ color: 'var(--text-muted)', marginBottom: '12px' }} />
              <p style={{ color: 'var(--text-muted)', fontSize: '14px' }}>No Instagram posts configured in the system.</p>
              <button
                onClick={openAddForm}
                className="premium-btn btn-primary"
                style={{ marginTop: '12px', borderRadius: '20px', fontSize: '12px', padding: '8px 20px' }}
              >
                Configure First Post
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {sortedPosts.map((post, index) => {
                const isBroken = brokenPosts.includes(post.id);
                const isExpired = post.expiryDate && new Date(post.expiryDate) < new Date();

                return (
                  <div
                    key={post.id}
                    className="glass-card"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '14px',
                      padding: '12px 16px',
                      borderRadius: '14px',
                      border: isBroken ? '1px solid var(--error)' : '1px solid var(--border-color)',
                      opacity: post.isActive && !isExpired ? 1 : 0.55
                    }}
                  >
                    {/* Reorder Buttons */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <button
                        onClick={() => movePost(index, 'up')}
                        disabled={index === 0}
                        style={{
                          border: 'none', background: 'none', cursor: index === 0 ? 'not-allowed' : 'pointer',
                          color: index === 0 ? 'var(--border-color)' : 'var(--text-muted)', padding: '2px'
                        }}
                      >
                        <ChevronUp size={14} />
                      </button>
                      <button
                        onClick={() => movePost(index, 'down')}
                        disabled={index === sortedPosts.length - 1}
                        style={{
                          border: 'none', background: 'none',
                          cursor: index === sortedPosts.length - 1 ? 'not-allowed' : 'pointer',
                          color: index === sortedPosts.length - 1 ? 'var(--border-color)' : 'var(--text-muted)', padding: '2px'
                        }}
                      >
                        <ChevronDown size={14} />
                      </button>
                    </div>

                    {/* Order # */}
                    <div style={{ fontSize: '12px', fontWeight: 'bold', color: 'var(--text-muted)', width: '24px', textAlign: 'center' }}>
                      #{post.displayOrder}
                    </div>

                    {/* Thumbnail */}
                    <div style={{ position: 'relative' }}>
                      <img
                        src={post.thumbnailUrl}
                        alt={post.customTitle || 'Instagram post'}
                        style={{
                          width: '56px', height: '56px', objectFit: 'cover',
                          borderRadius: '8px', border: '1px solid var(--border-color)', flexShrink: 0
                        }}
                      />
                      {isBroken && (
                        <div style={{
                          position: 'absolute', inset: 0, backgroundColor: 'rgba(239, 68, 68, 0.7)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '8px',
                          color: 'white', fontSize: '9px', fontWeight: 'bold'
                        }}>
                          BROKEN
                        </div>
                      )}
                    </div>

                    {/* Details */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '13px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '200px' }}>
                          {post.customTitle || 'Untitled Post'}
                        </strong>
                        <span style={{
                          fontSize: '9px', fontWeight: 700, textTransform: 'uppercase',
                          backgroundColor: `${typeColors[post.type]}22`,
                          color: typeColors[post.type],
                          padding: '2px 8px', borderRadius: '6px'
                        }}>
                          {post.type}
                        </span>
                        <span style={{
                          fontSize: '9px', fontWeight: 700,
                          backgroundColor: 'var(--border-color)',
                          color: 'var(--text-main)',
                          padding: '2px 8px', borderRadius: '6px'
                        }}>
                          📍 {positionLabels[post.position] || 'Homepage'}
                        </span>
                        {post.isFeatured && (
                          <span style={{
                            fontSize: '9px', fontWeight: 700,
                            backgroundColor: 'rgba(245, 158, 11, 0.15)',
                            color: '#f59e0b',
                            padding: '2px 8px', borderRadius: '6px',
                            display: 'flex', alignItems: 'center', gap: '3px'
                          }}>
                            <Star size={9} fill="#f59e0b" /> Featured
                          </span>
                        )}
                        {isExpired && (
                          <span style={{
                            fontSize: '9px', fontWeight: 700,
                            backgroundColor: 'rgba(239, 68, 68, 0.15)',
                            color: 'var(--error)',
                            padding: '2px 8px', borderRadius: '6px'
                          }}>
                            Expired (Hidden)
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginTop: '4px', fontSize: '11px', color: 'var(--text-muted)' }}>
                        <a
                          href={post.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            color: 'var(--text-muted)', display: 'inline-flex',
                            alignItems: 'center', gap: '4px', textDecoration: 'none'
                          }}
                        >
                          <ExternalLink size={10} />
                          <span>View Original Post</span>
                        </a>
                        {post.expiryDate && (
                          <span>• Expiry: {new Date(post.expiryDate).toLocaleDateString('en-IN')}</span>
                        )}
                        <span>• Views: <strong>{post.views || 0}</strong></span>
                        <span>• Clicks: <strong>{post.clicks || 0}</strong></span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                      <button
                        onClick={() => {
                          setLocalPosts(prev => prev.map(p => p.id === post.id ? { ...p, isActive: !p.isActive } : p));
                          showToast(`Post ${post.isActive ? 'deactivated' : 'activated'} locally`, "info");
                        }}
                        title={post.isActive ? 'Deactivate' : 'Activate'}
                        style={{
                          border: 'none', background: 'var(--bg-subtle)',
                          cursor: 'pointer', padding: '7px', borderRadius: '6px',
                          color: post.isActive ? 'var(--success)' : 'var(--text-muted)',
                          display: 'flex', alignItems: 'center'
                        }}
                      >
                        {post.isActive ? <Eye size={14} /> : <EyeOff size={14} />}
                      </button>
                      <button
                        onClick={() => openEditForm(post)}
                        className="premium-btn btn-secondary"
                        style={{ padding: '6px 10px', borderRadius: '6px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}
                      >
                        <Edit size={12} />
                        <span>Edit</span>
                      </button>
                      <button
                        onClick={() => handleDelete(post.id)}
                        style={{
                          border: 'none', background: 'rgba(239,68,68,0.1)',
                          color: 'var(--error)', cursor: 'pointer',
                          padding: '7px', borderRadius: '6px', display: 'flex', alignItems: 'center'
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {activeTab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="glass-card" style={{ padding: '24px', borderRadius: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700, borderBottom: '1px solid var(--border-color)', paddingBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sliders size={18} style={{ color: 'var(--primary)' }} />
            <span>Storefront Section Display Settings</span>
          </h3>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            {/* Show section toggle */}
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px' }}>
              <input type="checkbox" checked={showSection} onChange={(e) => setShowSection(e.target.checked)} style={{ width: '16px', height: '16px' }} />
              <div>
                <strong>Display Instagram Feed on Homepage</strong>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>If disabled, the entire section will be hidden.</div>
              </div>
            </label>

            {/* Layout type */}
            <div>
              <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>FEED LAYOUT LAYOUT</label>
              <select value={layout} onChange={(e) => setLayout(e.target.value as any)} className="input-field" style={{ padding: '6px' }}>
                <option value="grid">Responsive Cards Grid</option>
                <option value="carousel">Horizontal Scroll Carousel</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '16px' }}>
            {/* Titles */}
            <div>
              <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>SECTION TITLE</label>
              <input type="text" value={sectionTitle} onChange={(e) => setSectionTitle(e.target.value)} className="input-field" placeholder="📸 Latest From Instagram" />
            </div>
            
            {/* Number of posts */}
            <div>
              <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>POSTS COUNT LIMIT</label>
              <input type="number" value={postsCount} onChange={(e) => setPostsCount(Number(e.target.value))} className="input-field" min={1} max={24} />
            </div>
          </div>

          <div>
            <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>SECTION SUBTITLE</label>
            <input type="text" value={sectionSubtitle} onChange={(e) => setSectionSubtitle(e.target.value)} className="input-field" placeholder="Join 40K+ followers..." />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', borderTop: '1px dashed var(--border-color)', paddingTop: '14px' }}>
            {/* Show section title */}
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px' }}>
              <input type="checkbox" checked={showSectionTitle} onChange={(e) => setShowSectionTitle(e.target.checked)} style={{ width: '16px', height: '16px' }} />
              <div>
                <strong>Show Header Title & Subtitle</strong>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Displays section name over feed cards</div>
              </div>
            </label>

            {/* Show follow button */}
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px' }}>
              <input type="checkbox" checked={showFollowButton} onChange={(e) => setShowFollowButton(e.target.checked)} style={{ width: '16px', height: '16px' }} />
              <div>
                <strong>Show Instagram Follow Profile CTA Button</strong>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Adds follow button widget under grid</div>
              </div>
            </label>
          </div>

          {layout === 'carousel' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', borderTop: '1px dashed var(--border-color)', paddingTop: '14px' }}>
              {/* Auto slide */}
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px' }}>
                <input type="checkbox" checked={autoSlide} onChange={(e) => setAutoSlide(e.target.checked)} style={{ width: '16px', height: '16px' }} />
                <div>
                  <strong>Enable Auto-Slide Carousel</strong>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Automatically slide posts horizontally</div>
                </div>
              </label>

              {/* Interval */}
              <div>
                <label style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>SLIDE TIMER INTERVAL (SECONDS)</label>
                <input type="number" value={autoSlideInterval} onChange={(e) => setAutoSlideInterval(Number(e.target.value))} className="input-field" min={2} max={30} disabled={!autoSlide} />
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
            <button type="submit" className="premium-btn btn-primary" style={{ padding: '10px 24px', borderRadius: '10px' }}>
              Save Section Configurations
            </button>
          </div>
        </form>
      )}

      {activeTab === 'analytics' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Stats Badges */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '16px' }}>
            <div className="glass-card" style={{ padding: '20px', borderRadius: '16px', textAlign: 'center' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Total Feed Views</div>
              <div style={{ fontSize: '28px', fontWeight: 800, color: 'var(--primary)', marginTop: '8px' }}>{totalViews.toLocaleString()}</div>
            </div>
            <div className="glass-card" style={{ padding: '20px', borderRadius: '16px', textAlign: 'center' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Total Outbound Clicks</div>
              <div style={{ fontSize: '28px', fontWeight: 800, color: '#E1306C', marginTop: '8px' }}>{totalClicks.toLocaleString()}</div>
            </div>
            <div className="glass-card" style={{ padding: '20px', borderRadius: '16px', textAlign: 'center' }}>
              <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Average Click-Through Rate (CTR)</div>
              <div style={{ fontSize: '28px', fontWeight: 800, color: 'var(--success)', marginTop: '8px' }}>
                {totalViews > 0 ? `${((totalClicks / totalViews) * 100).toFixed(1)}%` : '0.0%'}
              </div>
            </div>
          </div>

          {/* Leaders Tables */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
            
            {/* Views Leaders */}
            <div className="glass-card" style={{ padding: '20px', borderRadius: '16px' }}>
              <h4 style={{ fontSize: '14px', fontWeight: 800, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Eye size={16} style={{ color: 'var(--primary)' }} />
                <span>Most Viewed Instagram Posts</span>
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {sortedByViews.slice(0, 5).map((post, idx) => (
                  <div key={post.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '12px', borderBottom: '1px solid var(--border-color)', paddingBottom: '8px' }}>
                    <span style={{ fontWeight: 'bold', width: '16px' }}>{idx + 1}</span>
                    <img src={post.thumbnailUrl} alt="" style={{ width: '32px', height: '32px', objectFit: 'cover', borderRadius: '6px' }} />
                    <div style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <strong>{post.customTitle || 'Untitled Post'}</strong>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{post.url}</div>
                    </div>
                    <span style={{ backgroundColor: 'rgba(59, 130, 246, 0.1)', color: 'var(--primary)', padding: '2px 6px', borderRadius: '6px', fontWeight: 'bold' }}>
                      {post.views || 0} views
                    </span>
                  </div>
                ))}
                {instagramPosts.length === 0 && <p style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center' }}>No posts configured.</p>}
              </div>
            </div>

            {/* Clicks Leaders */}
            <div className="glass-card" style={{ padding: '20px', borderRadius: '16px' }}>
              <h4 style={{ fontSize: '14px', fontWeight: 800, marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <ExternalLink size={16} style={{ color: '#E1306C' }} />
                <span>Most Clicked Instagram Posts</span>
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {sortedByClicks.slice(0, 5).map((post, idx) => (
                  <div key={post.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '12px', borderBottom: '1px solid var(--border-color)', paddingBottom: '8px' }}>
                    <span style={{ fontWeight: 'bold', width: '16px' }}>{idx + 1}</span>
                    <img src={post.thumbnailUrl} alt="" style={{ width: '32px', height: '32px', objectFit: 'cover', borderRadius: '6px' }} />
                    <div style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <strong>{post.customTitle || 'Untitled Post'}</strong>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{post.url}</div>
                    </div>
                    <span style={{ backgroundColor: 'rgba(225, 48, 108, 0.1)', color: '#E1306C', padding: '2px 6px', borderRadius: '6px', fontWeight: 'bold' }}>
                      {post.clicks || 0} clicks
                    </span>
                  </div>
                ))}
                {instagramPosts.length === 0 && <p style={{ fontSize: '12px', color: 'var(--text-muted)', textAlign: 'center' }}>No posts configured.</p>}
              </div>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};
