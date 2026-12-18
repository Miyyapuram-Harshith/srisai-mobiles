/**
 * Pure client-side helpers for hero banner scheduling, file sizing,
 * HTML5 Canvas rotation/flipping, cropping, and adaptive compression.
 */

export interface NormalizedCropRect {
  x: number; // 0..1 from left
  y: number; // 0..1 from top
  w: number; // 0..1 fraction of width
  h: number; // 0..1 fraction of height
}

export interface CroppedBannerResult {
  dataUrl: string;
  width: number;
  height: number;
  bytes: number;
  format: 'webp' | 'jpeg';
}

export interface BannerFilterAdjustments {
  brightness: number; // percentage, default 100
  contrast: number;   // percentage, default 100
  saturate: number;   // percentage, default 100
}

/**
 * Formats a Date/ISO string into `YYYY-MM-DDTHH:mm` in the user's local timezone
 * for `<input type="datetime-local">`, preventing UTC offset shifts on edit.
 */
export const toLocalDatetimeInput = (dateInput?: string | Date | number): string => {
  if (dateInput === undefined || dateInput === null || dateInput === '') return '';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * Estimates raw byte size of a base64 Data URL or returns 0 for HTTP URLs.
 */
export const estimateDataUrlBytes = (url: string): number => {
  if (!url || !url.startsWith('data:')) return 0;
  const commaIdx = url.indexOf(',');
  if (commaIdx === -1) return url.length;
  const base64 = url.slice(commaIdx + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
};

export const formatByteSize = (bytes: number): string => {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

/**
 * Loads an image URL into an HTMLImageElement.
 * Uses `crossOrigin="anonymous"` for remote URLs so canvas pixel export can succeed if CORS allows.
 */
export const loadImageElement = (src: string, useAnonymousCors = true): Promise<HTMLImageElement> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (useAnonymousCors && !src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to load image. Check the link or upload from your device.'));
    img.src = src;
  });
};

/**
 * Materializes rotation (multiples of 90 deg) and horizontal flip onto an upright Data URL
 * so subsequent crop coordinates remain simple normalized [0..1] percentages.
 */
export const transformImageSource = async (
  src: string,
  rotationDeg: number,
  flipH: boolean,
  maxWorkingWidth = 1800
): Promise<{ dataUrl: string; width: number; height: number }> => {
  const img = await loadImageElement(src, true);
  const normalizedRot = ((rotationDeg % 360) + 360) % 360;
  const swapAxes = normalizedRot === 90 || normalizedRot === 270;

  const rawW = img.naturalWidth || img.width;
  const rawH = img.naturalHeight || img.height;
  if (!rawW || !rawH) {
    throw new Error('Image dimensions could not be read.');
  }

  // Cap intermediate working canvas size so huge phone photos stay smooth on mobile RAM
  const scale = Math.min(1, maxWorkingWidth / Math.max(rawW, rawH));
  const drawW = Math.max(1, Math.round(rawW * scale));
  const drawH = Math.max(1, Math.round(rawH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = swapAxes ? drawH : drawW;
  canvas.height = swapAxes ? drawW : drawH;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is not available.');

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  if (normalizedRot !== 0) {
    ctx.rotate((normalizedRot * Math.PI) / 180);
  }
  if (flipH) {
    ctx.scale(-1, 1);
  }
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  try {
    // Prefer WebP for smaller intermediate payload; fall back to PNG if unsupported
    const webp = canvas.toDataURL('image/webp', 0.92);
    const outUrl = webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png');
    return { dataUrl: outUrl, width: canvas.width, height: canvas.height };
  } catch {
    throw new Error(
      'This external website blocks browser cropping (CORS policy). Please download the image and upload it directly.'
    );
  }
};

const encodeCanvasWithCap = (
  canvas: HTMLCanvasElement,
  preferredFormat: 'webp' | 'jpeg',
  maxBytes = 420 * 1024
): { dataUrl: string; format: 'webp' | 'jpeg'; bytes: number } => {
  const mime = preferredFormat === 'webp' ? 'image/webp' : 'image/jpeg';
  const qualities = [0.88, 0.8, 0.72, 0.62, 0.5, 0.4];

  let chosenUrl = '';
  let chosenFormat: 'webp' | 'jpeg' = preferredFormat;

  for (const q of qualities) {
    let url = canvas.toDataURL(mime, q);
    // Older Safari may silently return image/png when encoding image/webp
    if (preferredFormat === 'webp' && !url.startsWith('data:image/webp')) {
      chosenFormat = 'jpeg';
      url = canvas.toDataURL('image/jpeg', q);
    }
    chosenUrl = url;
    const size = estimateDataUrlBytes(url);
    if (size <= maxBytes) {
      return { dataUrl: url, format: chosenFormat, bytes: size };
    }
  }

  return {
    dataUrl: chosenUrl,
    format: chosenFormat,
    bytes: estimateDataUrlBytes(chosenUrl),
  };
};

/**
 * Exports the cropped region with optional tonal adjustments and adaptive compression
 * so the resulting image fits cleanly in Cloudflare D1 rows and loads fast on mobile.
 */
export const exportCroppedBanner = async (
  sourceDataUrl: string,
  crop: NormalizedCropRect,
  adjustments: BannerFilterAdjustments,
  maxOutputWidth = 1440,
  maxBytes = 420 * 1024
): Promise<CroppedBannerResult> => {
  const img = await loadImageElement(sourceDataUrl, true);
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;

  const sx = Math.max(0, Math.round(crop.x * naturalW));
  const sy = Math.max(0, Math.round(crop.y * naturalH));
  const sw = Math.max(20, Math.min(naturalW - sx, Math.round(crop.w * naturalW)));
  const sh = Math.max(20, Math.min(naturalH - sy, Math.round(crop.h * naturalH)));

  const downscale = sw > maxOutputWidth ? maxOutputWidth / sw : 1;
  const targetW = Math.max(1, Math.round(sw * downscale));
  const targetH = Math.max(1, Math.round(sh * downscale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is not available.');

  if ('filter' in ctx) {
    ctx.filter = `brightness(${adjustments.brightness}%) contrast(${adjustments.contrast}%) saturate(${adjustments.saturate}%)`;
  }

  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

  try {
    const encoded = encodeCanvasWithCap(canvas, 'webp', maxBytes);
    return {
      dataUrl: encoded.dataUrl,
      width: targetW,
      height: targetH,
      bytes: encoded.bytes,
      format: encoded.format,
    };
  } catch {
    throw new Error(
      'Cannot export cropped image due to external host security restrictions. Upload the image file instead.'
    );
  }
};

export const readFileAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Unable to read "${file.name}".`));
    reader.readAsDataURL(file);
  });

/**
 * Resizes and compresses any image Data URL or CORS-accessible image URL client-side
 * so cached thumbnails and product photos fit comfortably within Cloudflare D1 limits.
 */
export const compressImageSource = async (
  sourceUrl: string,
  options: { maxDimension?: number; maxBytes?: number; useAnonymousCors?: boolean } = {}
): Promise<CroppedBannerResult> => {
  const maxDimension = options.maxDimension ?? 1200;
  const maxBytes = options.maxBytes ?? 210 * 1024;
  const useCors = options.useAnonymousCors ?? !sourceUrl.startsWith('data:');

  const img = await loadImageElement(sourceUrl, useCors);
  const rawW = img.naturalWidth || img.width || 1200;
  const rawH = img.naturalHeight || img.height || 1200;

  const scale = Math.min(1, maxDimension / Math.max(rawW, rawH));
  const targetW = Math.max(1, Math.round(rawW * scale));
  const targetH = Math.max(1, Math.round(rawH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is not available.');

  ctx.drawImage(img, 0, 0, targetW, targetH);
  const encoded = encodeCanvasWithCap(canvas, 'webp', maxBytes);

  return {
    dataUrl: encoded.dataUrl,
    width: targetW,
    height: targetH,
    bytes: encoded.bytes,
    format: encoded.format,
  };
};

/**
 * Resizes and compresses a selected product/banner image file client-side
 * so multiple high-res photos fit comfortably within Cloudflare D1 row limits.
 */
export const optimizeImageFile = async (
  file: File,
  options: { maxDimension?: number; maxBytes?: number } = {}
): Promise<CroppedBannerResult> => {
  if (!file.type.startsWith('image/')) {
    throw new Error(`"${file.name}" is not a valid image file.`);
  }
  const rawUrl = await readFileAsDataUrl(file);
  return compressImageSource(rawUrl, { ...options, useAnonymousCors: false });
};
