import React, { useRef, useState } from 'react';
import {
  UploadCloud, Link as LinkIcon, Star, ChevronLeft, ChevronRight,
  Crop, Trash2, AlertCircle, Image as ImageIcon, CheckCircle2, Code
} from 'lucide-react';
import { BannerImageCropper } from './BannerImageCropper';
import {
  estimateDataUrlBytes,
  formatByteSize,
  optimizeImageFile,
} from '../utils/bannerImageUtils';

interface ProductImageManagerProps {
  images: string[];
  onChange: (nextImages: string[]) => void;
  deviceLabel?: string;
}

const MAX_GALLERY_IMAGES = 8;
const D1_GALLERY_SOFT_LIMIT_BYTES = 780 * 1024;

export const ProductImageManager: React.FC<ProductImageManagerProps> = ({
  images,
  onChange,
  deviceLabel,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [processingText, setProcessingText] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [showRawUrls, setShowRawUrls] = useState(false);
  const [cropIndex, setCropIndex] = useState<number | null>(null);
  const [dragSourceIdx, setDragSourceIdx] = useState<number | null>(null);

  const totalInlineBytes = images.reduce((sum, src) => sum + estimateDataUrlBytes(src), 0);
  const budgetPercent = Math.min(100, Math.round((totalInlineBytes / D1_GALLERY_SOFT_LIMIT_BYTES) * 100));

  const appendFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter(f => f.type.startsWith('image/'));
    if (files.length === 0) {
      setUploadError('Please choose valid image files (JPG, PNG, or WebP).');
      return;
    }

    const slotsRemaining = MAX_GALLERY_IMAGES - images.length;
    if (slotsRemaining <= 0) {
      setUploadError(`Gallery limit reached (max ${MAX_GALLERY_IMAGES} images per phone). Remove one before adding more.`);
      return;
    }

    const selected = files.slice(0, slotsRemaining);
    if (files.length > slotsRemaining) {
      setUploadError(`Only ${slotsRemaining} more photo(s) can be added (max ${MAX_GALLERY_IMAGES}). Extra files were skipped.`);
    } else {
      setUploadError(null);
    }

    const added: string[] = [];
    let runningBytes = totalInlineBytes;
    const errors: string[] = [];

    for (let i = 0; i < selected.length; i++) {
      const file = selected[i];
      setProcessingText(`Optimizing photo ${i + 1} of ${selected.length}...`);
      try {
        const result = await optimizeImageFile(file, {
          maxDimension: 1200,
          maxBytes: 210 * 1024,
        });
        if (runningBytes + result.bytes > 900 * 1024) {
          errors.push(`"${file.name}" skipped to stay inside cloud save size limit.`);
          continue;
        }
        runningBytes += result.bytes;
        added.push(result.dataUrl);
      } catch (err: any) {
        errors.push(err?.message || `Failed to process "${file.name}".`);
      }
    }

    setProcessingText(null);
    if (added.length > 0) {
      onChange([...images, ...added]);
    }
    if (errors.length > 0) {
      setUploadError(errors.join(' '));
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      appendFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      appendFiles(e.dataTransfer.files);
    }
  };

  const handleAddUrl = () => {
    const entries = urlInput
      .split(/[\n,]/)
      .map(s => s.trim())
      .filter(Boolean);

    if (entries.length === 0) return;

    const valid = entries.filter(u =>
      u.startsWith('http://') ||
      u.startsWith('https://') ||
      u.startsWith('/') ||
      u.startsWith('data:image/')
    );

    if (valid.length === 0) {
      setUploadError('Enter valid image URLs starting with https://, http://, or /');
      return;
    }

    const available = MAX_GALLERY_IMAGES - images.length;
    if (available <= 0) {
      setUploadError(`Maximum ${MAX_GALLERY_IMAGES} images allowed per product.`);
      return;
    }

    const uniqueNew = valid.filter(v => !images.includes(v)).slice(0, available);
    onChange([...images, ...uniqueNew]);
    setUrlInput('');
    setUploadError(null);
  };

  const moveImage = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= images.length || fromIdx === toIdx) return;
    const next = [...images];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    onChange(next);
  };

  const setAsCover = (idx: number) => {
    if (idx === 0) return;
    moveImage(idx, 0);
  };

  const removeImage = (idx: number) => {
    const next = images.filter((_, i) => i !== idx);
    onChange(next);
    if (cropIndex === idx) setCropIndex(null);
    else if (cropIndex !== null && cropIndex > idx) setCropIndex(cropIndex - 1);
  };

  const handleCardDragStart = (idx: number) => setDragSourceIdx(idx);
  const handleCardDrop = (targetIdx: number) => {
    if (dragSourceIdx === null || dragSourceIdx === targetIdx) {
      setDragSourceIdx(null);
      return;
    }
    moveImage(dragSourceIdx, targetIdx);
    setDragSourceIdx(null);
  };

  return (
    <div className="product-img-mgr">
      {/* Top Upload Dropzone */}
      <div
        className={`product-img-dropzone${isDragOver ? ' is-dragover' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        aria-label="Upload multiple product photos"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleFileChange}
          style={{ display: 'none' }}
        />
        <div className="product-img-drop-icon">
          <UploadCloud size={22} />
        </div>
        <div className="product-img-drop-copy">
          <strong>{processingText || 'Tap or drop multiple phone photos here'}</strong>
          <span>
            Select up to {MAX_GALLERY_IMAGES} JPG, PNG, or WebP photos • Auto-resized for crisp mobile speed
          </span>
        </div>
      </div>

      {/* Paste Image URL bar + Budget Status */}
      <div className="product-img-url-row">
        <div className="product-img-url-input-wrap">
          <LinkIcon size={14} className="product-img-url-icon" />
          <input
            type="text"
            className="input-field"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddUrl();
              }
            }}
            placeholder="Paste image URL (https://...) or press Add"
          />
        </div>
        <button
          type="button"
          className="premium-btn btn-secondary btn-compact"
          onClick={handleAddUrl}
          disabled={!urlInput.trim()}
        >
          Add URL
        </button>
      </div>

      {/* Storage & Count Budget */}
      <div className="product-img-budget-bar">
        <div className="product-img-budget-top">
          <span>
            <ImageIcon size={13} style={{ verticalAlign: 'middle', marginRight: '5px' }} />
            <strong>{images.length} / {MAX_GALLERY_IMAGES}</strong> gallery photos
            {deviceLabel ? ` for ${deviceLabel}` : ''}
          </span>
          <span style={{ color: budgetPercent > 85 ? 'var(--warning)' : 'var(--success)', fontWeight: 700 }}>
            {totalInlineBytes > 0
              ? `${formatByteSize(totalInlineBytes)} / ${formatByteSize(D1_GALLERY_SOFT_LIMIT_BYTES)}`
              : 'External URLs (0 KB local)'}
          </span>
        </div>
        <div className="product-img-budget-track">
          <div
            className="product-img-budget-fill"
            style={{
              width: `${budgetPercent}%`,
              background: budgetPercent > 85 ? 'var(--warning)' : 'var(--primary)',
            }}
          />
        </div>
      </div>

      {uploadError && (
        <div className="product-img-alert">
          <AlertCircle size={15} style={{ flexShrink: 0 }} />
          <span>{uploadError}</span>
        </div>
      )}

      {/* Inline Photo Cropper Studio */}
      {cropIndex !== null && images[cropIndex] && (
        <div className="product-img-crop-panel">
          <div className="product-img-crop-head">
            <span>Cropping Photo #{cropIndex + 1} {cropIndex === 0 ? '(Primary Cover)' : ''}</span>
            <button
              type="button"
              className="btn-compact"
              onClick={() => setCropIndex(null)}
              style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', fontWeight: 700 }}
            >
              Close
            </button>
          </div>
          <BannerImageCropper
            mode="product"
            sourceImage={images[cropIndex]}
            onCancel={() => setCropIndex(null)}
            onApply={(result) => {
              const next = [...images];
              next[cropIndex] = result.dataUrl;
              onChange(next);
              setCropIndex(null);
            }}
          />
        </div>
      )}

      {/* Gallery Grid with Cover Promotion, Reorder, Crop, Delete */}
      {images.length === 0 ? (
        <div className="product-img-empty">
          <CheckCircle2 size={18} style={{ opacity: 0.5 }} />
          <span>No photos yet. Upload device photos above or paste image URLs.</span>
        </div>
      ) : (
        <div className="product-img-grid">
          {images.map((src, idx) => {
            const bytes = estimateDataUrlBytes(src);
            const isCover = idx === 0;
            return (
              <div
                key={`${idx}-${src.slice(0, 32)}`}
                className={`product-img-card${isCover ? ' is-cover' : ''}${dragSourceIdx === idx ? ' is-dragging' : ''}`}
                draggable
                onDragStart={() => handleCardDragStart(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleCardDrop(idx)}
              >
                <div className="product-img-thumb-wrap">
                  <img src={src} alt={`Product photo ${idx + 1}`} loading="lazy" />
                  <span className={`product-img-badge${isCover ? ' is-primary' : ''}`}>
                    {isCover ? '★ Cover' : `#${idx + 1}`}
                  </span>
                  <span className="product-img-size-tag">
                    {bytes > 0 ? formatByteSize(bytes) : 'URL'}
                  </span>
                </div>

                <div className="product-img-actions">
                  {!isCover && (
                    <button
                      type="button"
                      className="btn-compact product-img-act-btn"
                      onClick={() => setAsCover(idx)}
                      title="Make Primary Cover Photo"
                      aria-label={`Set photo ${idx + 1} as primary cover`}
                    >
                      <Star size={12} />
                      <span>Cover</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-compact product-img-act-btn"
                    onClick={() => moveImage(idx, idx - 1)}
                    disabled={idx === 0}
                    title="Move Left"
                    aria-label={`Move photo ${idx + 1} left`}
                  >
                    <ChevronLeft size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn-compact product-img-act-btn"
                    onClick={() => moveImage(idx, idx + 1)}
                    disabled={idx === images.length - 1}
                    title="Move Right"
                    aria-label={`Move photo ${idx + 1} right`}
                  >
                    <ChevronRight size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn-compact product-img-act-btn"
                    onClick={() => setCropIndex(idx)}
                    title="Crop, Rotate & Enhance"
                    aria-label={`Crop photo ${idx + 1}`}
                  >
                    <Crop size={12} />
                  </button>
                  <button
                    type="button"
                    className="btn-compact product-img-act-btn is-danger"
                    onClick={() => removeImage(idx)}
                    title="Remove Photo"
                    aria-label={`Remove photo ${idx + 1}`}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Power-user Raw URL toggle */}
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          type="button"
          className="btn-compact"
          onClick={() => setShowRawUrls(v => !v)}
          style={{
            border: 'none',
            background: 'transparent',
            color: 'var(--text-muted)',
            fontSize: '11.5px',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '2px 4px',
          }}
        >
          <Code size={12} />
          <span>{showRawUrls ? 'Hide Raw Image URLs' : 'Edit Raw Image URLs'}</span>
        </button>
      </div>

      {showRawUrls && (
        <textarea
          className="input-field"
          rows={3}
          value={images.join('\n')}
          onChange={(e) => {
            const parsed = e.target.value
              .split('\n')
              .map(s => s.trim())
              .filter(Boolean)
              .slice(0, MAX_GALLERY_IMAGES);
            onChange(parsed);
          }}
          placeholder="One image URL per line (Data URLs also shown when uploaded)"
          style={{ fontSize: '11.5px', fontFamily: 'monospace' }}
        />
      )}
    </div>
  );
};
