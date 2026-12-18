import React, { useState, useEffect, useRef } from 'react';
import {
  RotateCcw, RotateCw, FlipHorizontal, Check, X, Sparkles, Grid,
  Smartphone, Sun, Contrast, AlertCircle
} from 'lucide-react';
import {
  BannerFilterAdjustments,
  CroppedBannerResult,
  NormalizedCropRect,
  exportCroppedBanner,
  formatByteSize,
  transformImageSource,
} from '../utils/bannerImageUtils';

export interface AspectPreset {
  id: string;
  label: string;
  ratio: number | null;
}

const BANNER_ASPECT_PRESETS: AspectPreset[] = [
  { id: 'hero_wide', label: 'Hero 20:7', ratio: 1200 / 420 },
  { id: 'balanced', label: 'Wide 16:6', ratio: 16 / 6 },
  { id: 'mobile_safe', label: 'Mobile 16:9', ratio: 16 / 9 },
  { id: 'card_4_3', label: 'Promo 4:3', ratio: 4 / 3 },
  { id: 'free', label: 'Free', ratio: null },
];

const PRODUCT_ASPECT_PRESETS: AspectPreset[] = [
  { id: 'square', label: 'Square 1:1', ratio: 1 },
  { id: 'portrait_4_5', label: 'Portrait 4:5', ratio: 4 / 5 },
  { id: 'card_4_3', label: 'Card 4:3', ratio: 4 / 3 },
  { id: 'free', label: 'Free', ratio: null },
];

interface TonePreset {
  id: string;
  label: string;
  values: BannerFilterAdjustments;
}

const TONE_PRESETS: TonePreset[] = [
  { id: 'original', label: 'Original', values: { brightness: 100, contrast: 100, saturate: 100 } },
  { id: 'vibrant', label: 'Vibrant', values: { brightness: 104, contrast: 108, saturate: 122 } },
  { id: 'cinema', label: 'Dark Scrim', values: { brightness: 86, contrast: 114, saturate: 105 } },
  { id: 'crisp', label: 'Crisp Bright', values: { brightness: 108, contrast: 106, saturate: 110 } },
];

type DragHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se';

interface DragSession {
  mode: DragHandle;
  startX: number;
  startY: number;
  startCrop: NormalizedCropRect;
  stageWidth: number;
  stageHeight: number;
}

interface BannerImageCropperProps {
  sourceImage: string;
  onApply: (result: CroppedBannerResult) => void;
  onCancel: () => void;
  mode?: 'banner' | 'product';
  maxOutputWidth?: number;
  maxBytes?: number;
}

const MIN_CROP_FRACTION = 0.14;

const clamp = (val: number, min: number, max: number) => Math.min(max, Math.max(min, val));

const fitCenteredCrop = (ratio: number | null, imgW: number, imgH: number): NormalizedCropRect => {
  if (!ratio || !imgW || !imgH) {
    return { x: 0.04, y: 0.04, w: 0.92, h: 0.92 };
  }
  const imgAspect = imgW / imgH;
  const normRatio = ratio / imgAspect;
  let w = 0.92;
  let h = w / normRatio;
  if (h > 0.92) {
    h = 0.92;
    w = h * normRatio;
  }
  return {
    x: (1 - w) / 2,
    y: (1 - h) / 2,
    w,
    h,
  };
};

export const BannerImageCropper: React.FC<BannerImageCropperProps> = ({
  sourceImage,
  onApply,
  onCancel,
  mode = 'banner',
  maxOutputWidth,
  maxBytes,
}) => {
  const aspectPresets = mode === 'product' ? PRODUCT_ASPECT_PRESETS : BANNER_ASPECT_PRESETS;
  const resolvedMaxWidth = maxOutputWidth ?? (mode === 'product' ? 1200 : 1440);
  const resolvedMaxBytes = maxBytes ?? (mode === 'product' ? 210 * 1024 : 420 * 1024);

  const [rotation, setRotation] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [workingSrc, setWorkingSrc] = useState<string>('');
  const [imageSize, setImageSize] = useState<{ width: number; height: number }>({ width: 1200, height: mode === 'product' ? 1200 : 420 });
  const [loadingStage, setLoadingStage] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [selectedPresetId, setSelectedPresetId] = useState<string>(aspectPresets[0].id);
  const [crop, setCrop] = useState<NormalizedCropRect>({ x: 0.04, y: 0.1, w: 0.92, h: 0.8 });
  const [showMobileSafeGuide, setShowMobileSafeGuide] = useState(mode === 'banner');
  const [showThirdsGrid, setShowThirdsGrid] = useState(true);

  const [toneId, setToneId] = useState<string>('original');
  const [adjustments, setAdjustments] = useState<BannerFilterAdjustments>({
    brightness: 100,
    contrast: 100,
    saturate: 100,
  });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragSession | null>(null);

  const activePreset = aspectPresets.find(p => p.id === selectedPresetId) || aspectPresets[0];
  const activeRatioRef = useRef<number | null>(activePreset.ratio);
  activeRatioRef.current = activePreset.ratio;

  // Materialize rotated/flipped source whenever transform controls change
  useEffect(() => {
    let cancelled = false;
    setLoadingStage(true);
    setLoadError(null);

    transformImageSource(sourceImage, rotation, flipH)
      .then(({ dataUrl, width, height }) => {
        if (cancelled) return;
        setWorkingSrc(dataUrl);
        setImageSize({ width, height });
        setCrop(fitCenteredCrop(activeRatioRef.current, width, height));
        setLoadingStage(false);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setLoadError(err.message || 'Unable to prepare image for cropping.');
        setLoadingStage(false);
      });

    return () => {
      cancelled = true;
    };
  }, [sourceImage, rotation, flipH]);

  const handleSelectAspect = (preset: AspectPreset) => {
    setSelectedPresetId(preset.id);
    setCrop(fitCenteredCrop(preset.ratio, imageSize.width, imageSize.height));
  };

  const handleSelectTone = (tone: TonePreset) => {
    setToneId(tone.id);
    setAdjustments(tone.values);
  };

  const handleResetAll = () => {
    setRotation(0);
    setFlipH(false);
    setToneId('original');
    setAdjustments({ brightness: 100, contrast: 100, saturate: 100 });
    setSelectedPresetId(aspectPresets[0].id);
    setCrop(fitCenteredCrop(aspectPresets[0].ratio, imageSize.width, imageSize.height));
  };

  const beginDrag = (e: React.PointerEvent, mode: DragHandle) => {
    e.preventDefault();
    e.stopPropagation();
    const stageEl = stageRef.current;
    if (!stageEl) return;
    const rect = stageEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors on synthetic pointer events
    }

    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: { ...crop },
      stageWidth: rect.width,
      stageHeight: rect.height,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const session = dragRef.current;
    if (!session) return;

    const dx = (e.clientX - session.startX) / session.stageWidth;
    const dy = (e.clientY - session.startY) / session.stageHeight;
    const sc = session.startCrop;

    if (session.mode === 'move') {
      setCrop({
        ...sc,
        x: clamp(sc.x + dx, 0, 1 - sc.w),
        y: clamp(sc.y + dy, 0, 1 - sc.h),
      });
      return;
    }

    const ratio = activePreset.ratio;
    if (ratio) {
      const imgAspect = imageSize.width / imageSize.height;
      const normRatio = ratio / imgAspect;
      const anchorX = session.mode.includes('w') ? sc.x + sc.w : sc.x;
      const anchorY = session.mode.includes('n') ? sc.y + sc.h : sc.y;

      const maxW = session.mode.includes('w') ? anchorX : 1 - anchorX;
      const maxH = session.mode.includes('n') ? anchorY : 1 - anchorY;
      const limitW = Math.min(maxW, maxH * normRatio);
      const minW = Math.max(MIN_CROP_FRACTION, MIN_CROP_FRACTION * normRatio);

      const rawW = session.mode.includes('w') ? sc.w - dx : sc.w + dx;
      const nextW = clamp(rawW, Math.min(minW, limitW), limitW);
      const nextH = nextW / normRatio;

      const nextX = session.mode.includes('w') ? anchorX - nextW : anchorX;
      const nextY = session.mode.includes('n') ? anchorY - nextH : anchorY;

      setCrop({ x: nextX, y: nextY, w: nextW, h: nextH });
      return;
    }

    // Free aspect crop resizing
    let nextX = sc.x;
    let nextY = sc.y;
    let nextW = sc.w;
    let nextH = sc.h;

    if (session.mode.includes('w')) {
      const right = sc.x + sc.w;
      nextX = clamp(sc.x + dx, 0, right - MIN_CROP_FRACTION);
      nextW = right - nextX;
    } else {
      nextW = clamp(sc.w + dx, MIN_CROP_FRACTION, 1 - sc.x);
    }

    if (session.mode.includes('n')) {
      const bottom = sc.y + sc.h;
      nextY = clamp(sc.y + dy, 0, bottom - MIN_CROP_FRACTION);
      nextH = bottom - nextY;
    } else {
      nextH = clamp(sc.h + dy, MIN_CROP_FRACTION, 1 - sc.y);
    }

    setCrop({ x: nextX, y: nextY, w: nextW, h: nextH });
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const handleApplyCrop = async () => {
    if (!workingSrc || exporting) return;
    setExporting(true);
    setLoadError(null);
    try {
      const result = await exportCroppedBanner(
        workingSrc,
        crop,
        adjustments,
        resolvedMaxWidth,
        resolvedMaxBytes
      );
      onApply(result);
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to export cropped image.');
    } finally {
      setExporting(false);
    }
  };

  const projectedW = Math.min(resolvedMaxWidth, Math.round(crop.w * imageSize.width));
  const projectedH = Math.max(1, Math.round((crop.h * imageSize.height * projectedW) / Math.max(1, Math.round(crop.w * imageSize.width))));
  const cssFilterPreview = `brightness(${adjustments.brightness}%) contrast(${adjustments.contrast}%) saturate(${adjustments.saturate}%)`;

  // Estimate center safe strip (~68% of ultra-wide crop width) visible on portrait phones
  const cropPixelAspect = (crop.w * imageSize.width) / Math.max(1, crop.h * imageSize.height);
  const mobileViewportAspect = 1.95;
  const mobileSafePercent = clamp((mobileViewportAspect / Math.max(0.5, cropPixelAspect)) * 100, 45, 96);

  return (
    <div className="banner-crop-root">
      {/* Aspect Ratio Bar */}
      <div className="banner-crop-toolbar-row">
        <div className="banner-crop-pill-group" role="group" aria-label="Crop aspect ratios">
          {aspectPresets.map(preset => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectAspect(preset)}
              className={`banner-crop-pill btn-compact${selectedPresetId === preset.id ? ' is-active' : ''}`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="banner-crop-icon-actions">
          <button
            type="button"
            onClick={() => setRotation(r => (r - 90 + 360) % 360)}
            className="banner-crop-icon-btn btn-compact"
            title="Rotate Left 90 deg"
            aria-label="Rotate left 90 degrees"
          >
            <RotateCcw size={14} />
          </button>
          <button
            type="button"
            onClick={() => setRotation(r => (r + 90) % 360)}
            className="banner-crop-icon-btn btn-compact"
            title="Rotate Right 90 deg"
            aria-label="Rotate right 90 degrees"
          >
            <RotateCw size={14} />
          </button>
          <button
            type="button"
            onClick={() => setFlipH(f => !f)}
            className={`banner-crop-icon-btn btn-compact${flipH ? ' is-active' : ''}`}
            title="Flip Horizontal"
            aria-label="Flip image horizontally"
          >
            <FlipHorizontal size={14} />
          </button>
          <button
            type="button"
            onClick={() => setShowThirdsGrid(g => !g)}
            className={`banner-crop-icon-btn btn-compact${showThirdsGrid ? ' is-active' : ''}`}
            title="Toggle rule-of-thirds grid"
            aria-label="Toggle grid overlay"
          >
            <Grid size={14} />
          </button>
          {mode === 'banner' && (
            <button
              type="button"
              onClick={() => setShowMobileSafeGuide(s => !s)}
              className={`banner-crop-icon-btn btn-compact${showMobileSafeGuide ? ' is-active' : ''}`}
              title="Toggle mobile viewport safe-zone guide"
              aria-label="Toggle mobile safe zone guide"
            >
              <Smartphone size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Interactive Crop Surface */}
      <div className="banner-crop-stage-outer">
        {loadingStage ? (
          <div className="banner-crop-status-box">
            <div className="banner-crop-spinner" />
            <span>Preparing high-resolution cropper...</span>
          </div>
        ) : loadError ? (
          <div className="banner-crop-error-box">
            <AlertCircle size={24} style={{ color: 'var(--error)', flexShrink: 0 }} />
            <p>{loadError}</p>
            <button type="button" onClick={onCancel} className="premium-btn btn-secondary btn-compact">
              Back to Editor
            </button>
          </div>
        ) : (
          <div
            ref={stageRef}
            className="banner-crop-stage-wrap"
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <img
              src={workingSrc}
              alt="Crop stage"
              draggable={false}
              className="banner-crop-stage-img"
              style={{ filter: cssFilterPreview }}
            />

            {/* Movable & Resizable Selection Frame */}
            <div
              className="banner-crop-selection"
              onPointerDown={(e) => beginDrag(e, 'move')}
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.w * 100}%`,
                height: `${crop.h * 100}%`,
              }}
            >
              {/* Rule-of-thirds gridlines */}
              {showThirdsGrid && (
                <div className="banner-crop-thirds" aria-hidden="true">
                  <span className="line-v l1" />
                  <span className="line-v l2" />
                  <span className="line-h l1" />
                  <span className="line-h l2" />
                </div>
              )}

              {/* Mobile center crop safe guide */}
              {showMobileSafeGuide && mobileSafePercent < 95 && (
                <div
                  className="banner-crop-mobile-guide"
                  style={{ width: `${mobileSafePercent}%` }}
                  aria-hidden="true"
                >
                  <span className="banner-crop-mobile-tag">Mobile View Area</span>
                </div>
              )}

              {/* Corner Drag Handles (expanded touch targets for mobile) */}
              {(['nw', 'ne', 'sw', 'se'] as const).map(corner => (
                <div
                  key={corner}
                  onPointerDown={(e) => beginDrag(e, corner)}
                  className={`banner-crop-handle handle-${corner}`}
                  role="slider"
                  aria-label={`Resize ${corner} corner`}
                  aria-valuenow={Math.round(crop.w * 100)}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Tone Presets & Quick Adjustments */}
      <div className="banner-crop-adjustments">
        <div className="banner-crop-tone-row">
          <span className="banner-crop-section-label">
            <Sparkles size={12} /> Tone
          </span>
          <div className="banner-crop-pill-group">
            {TONE_PRESETS.map(tone => (
              <button
                key={tone.id}
                type="button"
                onClick={() => handleSelectTone(tone)}
                className={`banner-crop-pill btn-compact${toneId === tone.id ? ' is-active' : ''}`}
              >
                {tone.label}
              </button>
            ))}
          </div>
        </div>

        <div className="banner-crop-sliders-grid">
          <label className="banner-crop-slider-item">
            <span className="banner-crop-slider-label">
              <Sun size={12} /> Brightness <strong>{adjustments.brightness}%</strong>
            </span>
            <input
              type="range"
              min={60}
              max={140}
              value={adjustments.brightness}
              onChange={(e) => {
                setToneId('custom');
                setAdjustments(prev => ({ ...prev, brightness: Number(e.target.value) }));
              }}
            />
          </label>
          <label className="banner-crop-slider-item">
            <span className="banner-crop-slider-label">
              <Contrast size={12} /> Contrast <strong>{adjustments.contrast}%</strong>
            </span>
            <input
              type="range"
              min={60}
              max={150}
              value={adjustments.contrast}
              onChange={(e) => {
                setToneId('custom');
                setAdjustments(prev => ({ ...prev, contrast: Number(e.target.value) }));
              }}
            />
          </label>
        </div>
      </div>

      {/* Crop Footer Actions */}
      <div className="banner-crop-footer">
        <div className="banner-crop-meta">
          Output: <strong>{projectedW}×{projectedH}px</strong> (auto-optimized under {formatByteSize(resolvedMaxBytes)})
        </div>
        <div className="banner-crop-footer-btns">
          <button type="button" onClick={handleResetAll} className="premium-btn btn-secondary btn-compact">
            Reset
          </button>
          <button type="button" onClick={onCancel} className="premium-btn btn-secondary btn-compact">
            <X size={14} /> Cancel
          </button>
          <button
            type="button"
            onClick={handleApplyCrop}
            disabled={loadingStage || Boolean(loadError) || exporting}
            className="premium-btn btn-primary btn-compact"
          >
            <Check size={14} />
            <span>{exporting ? 'Optimizing...' : 'Apply Crop'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
