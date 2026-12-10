import React, { useState, useEffect, useRef } from 'react';
import { Banner, Device } from '../types';
import {
  X, Save, Upload, Crop, Monitor, Smartphone, Eye, EyeOff,
  Link2, Clock, Calendar, AlertTriangle, CheckCircle2, Image as ImageIcon,
  Sparkles, Compass
} from 'lucide-react';
import { BannerImageCropper } from './BannerImageCropper';
import {
  CroppedBannerResult,
  estimateDataUrlBytes,
  formatByteSize,
  toLocalDatetimeInput,
} from '../utils/bannerImageUtils';

interface BannerEditorModalProps {
  banner: Banner | null;
  devices: Device[];
  defaultPriority: number;
  onSave: (banner: Banner) => void;
  onClose: () => void;
}

const QUICK_ROUTES = [
  { label: 'Homepage', value: '#home' },
  { label: 'Accessories', value: '#accessories' },
  { label: 'Compare Phones', value: '#compare' },
  { label: 'Wishlist', value: '#wishlist' },
  { label: 'My Orders', value: '#orders' },
  { label: 'Contact', value: '#contact' },
];

const SCHEDULE_PRESETS = [
  { label: '3 Days', days: 3 },
  { label: '7 Days', days: 7 },
  { label: '14 Days', days: 14 },
  { label: '30 Days', days: 30 },
];

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export const BannerEditorModal: React.FC<BannerEditorModalProps> = ({
  banner,
  devices,
  defaultPriority,
  onSave,
  onClose,
}) => {
  const [title, setTitle] = useState(banner?.title || '');
  const [subtitle, setSubtitle] = useState(banner?.subtitle && banner.subtitle !== banner.title ? banner.subtitle : '');
  const [imageUrl, setImageUrl] = useState(banner?.image_url || '');
  const [redirectLink, setRedirectLink] = useState(banner?.redirect_link || '#home');
  const [slideshowTimer, setSlideshowTimer] = useState(banner?.slideshow_timer || 5);
  const [enabled, setEnabled] = useState(banner ? banner.active : true);

  const [startDate, setStartDate] = useState(() => {
    if (banner?.start_date) return toLocalDatetimeInput(banner.start_date);
    return toLocalDatetimeInput(new Date());
  });
  const [endDate, setEndDate] = useState(() => {
    if (banner?.end_date) return toLocalDatetimeInput(banner.end_date);
    const future = new Date();
    future.setDate(future.getDate() + 14);
    return toLocalDatetimeInput(future);
  });

  // Studio UI states
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [showOverlayPreview, setShowOverlayPreview] = useState(true);
  const [isCropOpen, setIsCropOpen] = useState(false);
  const [cropSourceUrl, setCropSourceUrl] = useState<string>('');
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [imageStatus, setImageStatus] = useState<'idle' | 'loaded' | 'error'>('idle');
  const [imageDims, setImageDims] = useState<{ w: number; h: number } | null>(null);
  const [cropSummary, setCropSummary] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  // Clean up created object URL on unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  // Lock body scroll while studio modal is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isCropOpen) setIsCropOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isCropOpen, onClose]);

  const activeDevices = devices.filter(d => d.status !== 'archived');

  const handleFileChosen = (file?: File) => {
    if (!file) return;
    setFormError(null);

    if (file.type && !ALLOWED_IMAGE_TYPES.includes(file.type.toLowerCase())) {
      setFormError('Unsupported file format. Please choose a JPG, PNG, WebP, or GIF image.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setFormError('Image exceeds 15MB limit. Please choose a smaller file.');
      return;
    }

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    const localBlobUrl = URL.createObjectURL(file);
    objectUrlRef.current = localBlobUrl;

    setCropSummary(null);
    setCropSourceUrl(localBlobUrl);
    setIsCropOpen(true);
  };

  const handleOpenCropForExisting = () => {
    setFormError(null);
    if (!imageUrl.trim()) {
      setFormError('Upload an image or paste an image URL first before cropping.');
      return;
    }
    setCropSourceUrl(imageUrl.trim());
    setIsCropOpen(true);
  };

  const handleCropApply = (result: CroppedBannerResult) => {
    setImageUrl(result.dataUrl);
    setImageDims({ w: result.width, h: result.height });
    setImageStatus('loaded');
    setCropSummary(`Cropped ${result.width}×${result.height}px • ${result.format.toUpperCase()} • ${formatByteSize(result.bytes)}`);
    setIsCropOpen(false);
    setFormError(null);
  };

  const handleDurationPreset = (days: number) => {
    const base = startDate ? new Date(startDate) : new Date();
    const validBase = isNaN(base.getTime()) ? new Date() : base;
    if (!startDate || isNaN(new Date(startDate).getTime())) {
      setStartDate(toLocalDatetimeInput(validBase));
    }
    const end = new Date(validBase.getTime() + days * 24 * 60 * 60 * 1000);
    setEndDate(toLocalDatetimeInput(end));
    setFormError(null);
  };

  const handleStartNow = () => {
    const now = new Date();
    const nextStart = toLocalDatetimeInput(now);
    setStartDate(nextStart);
    const currentEnd = endDate ? new Date(endDate).getTime() : 0;
    if (!currentEnd || currentEnd <= now.getTime()) {
      setEndDate(toLocalDatetimeInput(new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000)));
    }
    setFormError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedTitle = title.trim();
    const trimmedUrl = imageUrl.trim();
    const trimmedRedirect = redirectLink.trim() || '#home';

    if (!trimmedTitle) {
      setFormError('Please enter a Banner Title.');
      return;
    }
    if (!trimmedUrl) {
      setFormError('Please upload a banner image or enter an image URL.');
      return;
    }
    if (!startDate || !endDate) {
      setFormError('Please specify both Start and End schedule timestamps.');
      return;
    }

    const startMs = new Date(startDate).getTime();
    const endMs = new Date(endDate).getTime();
    if (isNaN(startMs) || isNaN(endMs)) {
      setFormError('Schedule dates are invalid.');
      return;
    }
    if (endMs <= startMs) {
      setFormError('End Schedule must be later than Start Schedule.');
      return;
    }

    const saved: Banner = {
      id: banner?.id || `banner-temp-${Date.now()}`,
      image_url: trimmedUrl,
      title: trimmedTitle,
      subtitle: subtitle.trim() || trimmedTitle,
      redirect_link: trimmedRedirect,
      start_date: new Date(startMs).toISOString(),
      end_date: new Date(endMs).toISOString(),
      slideshow_timer: Math.max(2, Math.min(60, Number(slideshowTimer) || 5)),
      active: enabled,
      priority: banner?.priority || defaultPriority,
    };

    onSave(saved);
  };

  const dataUrlBytes = estimateDataUrlBytes(imageUrl);
  const selectedProductRoute = activeDevices.some(d => `#product/${d.id}` === redirectLink) ? redirectLink : '';

  return (
    <div
      className="banner-studio-backdrop animate-fade"
      onClick={() => {
        if (!isCropOpen) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="banner-studio-title"
    >
      <div className="banner-studio-modal glass animate-slide" onClick={(e) => e.stopPropagation()}>
        {/* Sticky Studio Header */}
        <div className="banner-studio-header">
          <div className="banner-studio-header-title">
            <div className="banner-studio-header-icon">
              <Sparkles size={16} />
            </div>
            <div>
              <h3 id="banner-studio-title">
                {isCropOpen ? 'Crop & Enhance Banner Image' : banner ? 'Edit Carousel Banner' : 'Create Banner Campaign'}
              </h3>
              <p>
                {isCropOpen
                  ? 'Drag corners or frame to crop, adjust tones, and optimize for fast storefront loading'
                  : 'Upload, crop, preview Desktop & Mobile views, and configure campaign schedule'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => (isCropOpen ? setIsCropOpen(false) : onClose())}
            className="banner-studio-close btn-compact"
            aria-label={isCropOpen ? 'Close cropper' : 'Close banner editor'}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body: Switch seamlessly between Studio Form & Interactive Cropper */}
        {isCropOpen && cropSourceUrl ? (
          <div className="banner-studio-crop-body">
            <BannerImageCropper
              sourceImage={cropSourceUrl}
              onApply={handleCropApply}
              onCancel={() => setIsCropOpen(false)}
            />
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="banner-studio-form">
            <div className="banner-studio-scroll-body">
              {formError && (
                <div className="banner-studio-alert" role="alert">
                  <AlertTriangle size={15} />
                  <span>{formError}</span>
                </div>
              )}

              <div className="banner-studio-grid">
                {/* LEFT COLUMN: LIVE PREVIEW & MEDIA UPLOADER */}
                <div className="banner-studio-left">
                  {/* Live Storefront Preview Box */}
                  <div className="banner-studio-card">
                    <div className="banner-studio-card-head">
                      <span className="banner-studio-label">Live Carousel Preview</span>
                      <div className="banner-studio-preview-controls">
                        <button
                          type="button"
                          onClick={() => setPreviewMode('desktop')}
                          className={`banner-preview-tab btn-compact${previewMode === 'desktop' ? ' is-active' : ''}`}
                          title="Desktop 20:7 preview"
                        >
                          <Monitor size={12} />
                          <span>Desktop</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewMode('mobile')}
                          className={`banner-preview-tab btn-compact${previewMode === 'mobile' ? ' is-active' : ''}`}
                          title="Mobile 16:9 preview"
                        >
                          <Smartphone size={12} />
                          <span>Mobile</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowOverlayPreview(s => !s)}
                          className={`banner-preview-tab btn-compact${showOverlayPreview ? ' is-active' : ''}`}
                          title="Toggle title & CTA overlay simulation"
                        >
                          {showOverlayPreview ? <Eye size={12} /> : <EyeOff size={12} />}
                          <span>Overlay</span>
                        </button>
                      </div>
                    </div>

                    <div className={`banner-live-preview-stage mode-${previewMode}`}>
                      <div className={`banner-live-frame mode-${previewMode}`}>
                        {imageUrl.trim() ? (
                          <>
                            <img
                              src={imageUrl}
                              alt={title || 'Banner preview'}
                              onLoad={(e) => {
                                const target = e.currentTarget;
                                setImageStatus('loaded');
                                setImageDims({ w: target.naturalWidth, h: target.naturalHeight });
                              }}
                              onError={() => setImageStatus('error')}
                              className="banner-live-img"
                            />
                            {showOverlayPreview && (
                              <>
                                <div className="banner-live-scrim" />
                                <div className="banner-live-overlay-text">
                                  <h4>{title.trim() || 'Your Promotional Headline'}</h4>
                                  <span className="banner-live-cta">Shop Now &rarr;</span>
                                </div>
                                <div className="banner-live-dots" aria-hidden="true">
                                  <span className="dot" />
                                  <span className="dot active" />
                                  <span className="dot" />
                                </div>
                              </>
                            )}
                          </>
                        ) : (
                          <div className="banner-live-empty">
                            <ImageIcon size={28} strokeWidth={1.5} />
                            <span>Upload or paste an image below to preview</span>
                          </div>
                        )}

                        {imageStatus === 'error' && imageUrl.trim() && (
                          <div className="banner-live-error">
                            <AlertTriangle size={20} />
                            <span>Could not load this image URL. Upload a file or verify link.</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Image Telemetry Badges */}
                    <div className="banner-media-meta-row">
                      {imageStatus === 'loaded' && imageDims && (
                        <span className="banner-meta-chip ok">
                          <CheckCircle2 size={11} />
                          {imageDims.w}×{imageDims.h}px
                        </span>
                      )}
                      {dataUrlBytes > 0 && (
                        <span className="banner-meta-chip">
                          {formatByteSize(dataUrlBytes)}
                        </span>
                      )}
                      {cropSummary && (
                        <span className="banner-meta-chip primary">{cropSummary}</span>
                      )}
                      {title.trim().length > 42 && (
                        <span className="banner-meta-chip warn">
                          Long title ({title.trim().length} chars) — may wrap tightly on mobile
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Upload / Dropzone / Crop Controls */}
                  <div className="banner-studio-card">
                    <div className="banner-studio-card-head">
                      <span className="banner-studio-label">Banner Image Source *</span>
                      {imageUrl.trim() && (
                        <button
                          type="button"
                          onClick={handleOpenCropForExisting}
                          className="banner-crop-trigger-btn btn-compact"
                        >
                          <Crop size={13} />
                          <span>Crop &amp; Adjust</span>
                        </button>
                      )}
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        handleFileChosen(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />

                    <div
                      className={`banner-upload-dropzone${isDraggingFile ? ' is-dragging' : ''}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingFile(true);
                      }}
                      onDragLeave={() => setIsDraggingFile(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingFile(false);
                        handleFileChosen(e.dataTransfer.files?.[0]);
                      }}
                      onClick={() => fileInputRef.current?.click()}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          fileInputRef.current?.click();
                        }
                      }}
                    >
                      <Upload size={18} style={{ color: 'var(--primary)' }} />
                      <div>
                        <strong>Tap or Drop Image to Upload &amp; Crop</strong>
                        <span>Supports JPG, PNG, WebP, GIF (max 15MB) • Auto-optimized</span>
                      </div>
                    </div>

                    <div className="banner-url-input-wrap">
                      <label htmlFor="banner-image-url-input" className="banner-field-label">
                        Or Paste Image URL
                      </label>
                      <div className="banner-url-input-row">
                        <input
                          id="banner-image-url-input"
                          type="text"
                          value={imageUrl.startsWith('data:') ? '' : imageUrl}
                          onChange={(e) => {
                            setImageUrl(e.target.value);
                            setImageStatus('idle');
                            setCropSummary(null);
                          }}
                          className="input-field"
                          placeholder={imageUrl.startsWith('data:') ? 'Using uploaded/cropped image (paste URL to replace)' : 'https://... image link'}
                        />
                        {imageUrl.trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              setImageUrl('');
                              setImageDims(null);
                              setImageStatus('idle');
                              setCropSummary(null);
                            }}
                            className="premium-btn btn-secondary btn-compact"
                            title="Clear image"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* RIGHT COLUMN: CONTENT, TARGET & SCHEDULE */}
                <div className="banner-studio-right">
                  {/* Headline & Subtitle */}
                  <div className="banner-studio-card">
                    <span className="banner-studio-label">Slide Copy &amp; Destination</span>

                    <div className="banner-field-group">
                      <div className="banner-field-label-row">
                        <label htmlFor="banner-title-input" className="banner-field-label">Banner Title *</label>
                        <span className="banner-char-count">{title.length}/60</span>
                      </div>
                      <input
                        id="banner-title-input"
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="input-field"
                        placeholder="e.g. iPhone 16 Pro Max — Big Festive Drop"
                        maxLength={90}
                        required
                      />
                    </div>

                    <div className="banner-field-group">
                      <label htmlFor="banner-subtitle-input" className="banner-field-label">Campaign Note / Subtitle (Optional)</label>
                      <input
                        id="banner-subtitle-input"
                        type="text"
                        value={subtitle}
                        onChange={(e) => setSubtitle(e.target.value)}
                        className="input-field"
                        placeholder="e.g. Zero Down Payment EMI • Limited Stock"
                        maxLength={100}
                      />
                    </div>

                    <div className="banner-field-group">
                      <label htmlFor="banner-redirect-input" className="banner-field-label">
                        <Link2 size={11} /> Target Redirect Link *
                      </label>
                      <input
                        id="banner-redirect-input"
                        type="text"
                        value={redirectLink}
                        onChange={(e) => setRedirectLink(e.target.value)}
                        className="input-field"
                        placeholder="#home or #product/..."
                        required
                      />

                      <div className="banner-quick-chips">
                        {QUICK_ROUTES.map(route => (
                          <button
                            key={route.value}
                            type="button"
                            onClick={() => setRedirectLink(route.value)}
                            className={`banner-chip-btn btn-compact${redirectLink === route.value ? ' is-active' : ''}`}
                          >
                            {route.label}
                          </button>
                        ))}
                      </div>

                      {activeDevices.length > 0 && (
                        <div className="banner-device-picker">
                          <label htmlFor="banner-device-link" className="banner-field-sublabel">
                            <Compass size={11} /> Or link directly to a smartphone:
                          </label>
                          <select
                            id="banner-device-link"
                            value={selectedProductRoute}
                            onChange={(e) => {
                              if (e.target.value) setRedirectLink(e.target.value);
                            }}
                            className="input-field"
                          >
                            <option value="">— Select Smartphone (Optional) —</option>
                            {activeDevices.map(dev => (
                              <option key={dev.id} value={`#product/${dev.id}`}>
                                {dev.brand} {dev.modelName} ({dev.variant}) — ₹{dev.offerPrice.toLocaleString('en-IN')}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Schedule & Playback Card */}
                  <div className="banner-studio-card">
                    <div className="banner-studio-card-head">
                      <span className="banner-studio-label">
                        <Calendar size={12} /> Campaign Schedule
                      </span>
                      <button
                        type="button"
                        onClick={handleStartNow}
                        className="banner-chip-btn btn-compact"
                      >
                        Start Now
                      </button>
                    </div>

                    <div className="banner-quick-chips">
                      {SCHEDULE_PRESETS.map(p => (
                        <button
                          key={p.days}
                          type="button"
                          onClick={() => handleDurationPreset(p.days)}
                          className="banner-chip-btn btn-compact"
                        >
                          +{p.label}
                        </button>
                      ))}
                    </div>

                    <div className="banner-schedule-grid">
                      <div>
                        <label htmlFor="banner-start-input" className="banner-field-label">Start Schedule *</label>
                        <input
                          id="banner-start-input"
                          type="datetime-local"
                          value={startDate}
                          onChange={(e) => setStartDate(e.target.value)}
                          className="input-field"
                          required
                        />
                      </div>
                      <div>
                        <label htmlFor="banner-end-input" className="banner-field-label">End Schedule *</label>
                        <input
                          id="banner-end-input"
                          type="datetime-local"
                          value={endDate}
                          min={startDate || undefined}
                          onChange={(e) => setEndDate(e.target.value)}
                          className="input-field"
                          required
                        />
                      </div>
                    </div>

                    <div className="banner-playback-row">
                      <div className="banner-timer-box">
                        <div className="banner-field-label-row">
                          <label htmlFor="banner-timer-range" className="banner-field-label">
                            <Clock size={11} /> Slide Timer
                          </label>
                          <strong style={{ fontSize: '12px', color: 'var(--primary)' }}>{slideshowTimer}s</strong>
                        </div>
                        <input
                          id="banner-timer-range"
                          type="range"
                          min={2}
                          max={20}
                          value={slideshowTimer}
                          onChange={(e) => setSlideshowTimer(Number(e.target.value))}
                        />
                      </div>

                      <label className="banner-active-toggle">
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={(e) => setEnabled(e.target.checked)}
                        />
                        <span className="toggle-pill" aria-hidden="true" />
                        <span>{enabled ? 'Banner Active' : 'Paused / Hidden'}</span>
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Sticky Studio Footer */}
            <div className="banner-studio-footer">
              <button
                type="button"
                onClick={onClose}
                className="premium-btn btn-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="premium-btn btn-primary"
                style={{ minWidth: '170px' }}
              >
                <Save size={16} />
                <span>{banner ? 'Apply Banner Updates' : 'Add Banner Slide'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
