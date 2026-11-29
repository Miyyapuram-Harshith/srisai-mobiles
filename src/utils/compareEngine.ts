import { Device, FlashSale } from '../types';

export interface ParsedDeviceMetrics {
  deviceId: string;
  effectivePrice: number;
  originalPrice: number;
  discountPercent: number;
  hasActiveFlashDeal: boolean;
  flashDiscountPercent: number;
  ramGb: number;
  storageGb: number;
  batteryMah: number;
  chargingWatts: number;
  hasWirelessCharging: boolean;
  mainCameraMp: number;
  totalCameraMp: number;
  frontCameraMp: number;
  displayInches: number;
  refreshRateHz: number;
  peakBrightnessNits: number;
  weightGrams: number;
  has5G: boolean;
  hasNFC: boolean;
  batteryHealthPct: number;
  scores: {
    performance: number;
    display: number;
    camera: number;
    battery: number;
    value: number;
    overall: number;
  };
}

export interface ComparisonChampion {
  metric: string;
  label: string;
  deviceId: string;
  valueText: string;
}

/** Extract the first positive number matching a regex or plain digits. */
export const extractNumber = (raw?: string | number | null, pattern?: RegExp): number => {
  if (raw === undefined || raw === null) return 0;
  const text = String(raw).trim();
  if (!text) return 0;
  const match = pattern ? text.match(pattern) : text.match(/(\d+(?:\.\d+)?)/);
  if (!match) return 0;
  const val = parseFloat(match[1] ?? match[0]);
  return Number.isFinite(val) ? val : 0;
};

/** Normalize storage strings like "1TB" -> 1024 GB, "256GB" -> 256 GB. */
export const parseStorageGb = (raw?: string | null): number => {
  if (!raw) return 0;
  const tbMatch = raw.match(/(\d+(?:\.\d+)?)\s*tb/i);
  if (tbMatch) return Math.round(parseFloat(tbMatch[1]) * 1024);
  return extractNumber(raw, /(\d+(?:\.\d+)?)\s*(?:gb)?/i);
};

/** Parse all numeric MP camera values; returns main MP, rear sum, and front MP. */
export const parseCameraMetrics = (
  cameras?: string | null,
  specCamera?: string | null
): { mainMp: number; totalMp: number; frontMp: number } => {
  const combined = `${specCamera || ''} ${cameras || ''}`.trim();
  if (!combined) return { mainMp: 0, totalMp: 0, frontMp: 0 };

  const source = (cameras || specCamera || '').trim();
  const [rearPart, frontPart] = source.split(/\|/i);
  const rearMatches = Array.from((rearPart || source).matchAll(/(\d+)\s*mp/gi)).map(m => parseInt(m[1], 10));
  const frontMatches = Array.from((frontPart || '').matchAll(/(\d+)\s*mp/gi)).map(m => parseInt(m[1], 10));

  const mainMp = rearMatches.length > 0 ? Math.max(...rearMatches) : 0;
  const rearSum = rearMatches.reduce((acc, v) => acc + v, 0);
  const frontMp = frontMatches.length > 0 ? Math.max(...frontMatches) : 0;

  return {
    mainMp,
    totalMp: rearSum + frontMp,
    frontMp,
  };
};

/** Compute effective price factoring in an active enabled FlashSale. */
export const getEffectiveDevicePricing = (
  device: Device,
  flashSales: FlashSale[] = []
): {
  effectivePrice: number;
  originalPrice: number;
  discountPercent: number;
  hasActiveFlashDeal: boolean;
  flashDiscountPercent: number;
} => {
  const now = Date.now();
  const activeFlash = flashSales.find(
    fs =>
      fs.deviceId === device.id &&
      fs.enabled &&
      new Date(fs.endTime).getTime() > now &&
      (fs.stockLimit === 0 || fs.soldCount < fs.stockLimit)
  );

  const effectivePrice =
    activeFlash && activeFlash.discountPercentage > 0
      ? Math.round(device.price * (1 - activeFlash.discountPercentage / 100))
      : device.offerPrice;

  const discountPercent =
    device.price > effectivePrice
      ? Math.round(((device.price - effectivePrice) / device.price) * 100)
      : 0;

  return {
    effectivePrice,
    originalPrice: device.price,
    discountPercent,
    hasActiveFlashDeal: Boolean(activeFlash),
    flashDiscountPercent: activeFlash?.discountPercentage || 0,
  };
};

/** Human-friendly label for device condition classification. */
export const getDeviceConditionLabel = (device: Device): string => {
  switch (device.deviceType) {
    case 'brand_new':
      return device.factorySealed ? 'Brand New Sealed' : 'Brand New';
    case 'open_box':
      return 'Open Box';
    case 'refurbished':
      return `Refurbished${device.refurbishedGrade ? ` (${device.refurbishedGrade})` : ''}`;
    case 'demo_unit':
      return 'Store Demo Unit';
    case 'used':
    default:
      return device.deviceConditionGrade
        ? `Pre-Owned (Grade ${device.deviceConditionGrade.replace('_plus', '+')})`
        : 'Certified Pre-Owned';
  }
};

/** Ultra-concise condition tag for tight mobile comparison headers. */
export const getShortConditionLabel = (device: Device): string => {
  switch (device.deviceType) {
    case 'brand_new':
      return 'Brand New';
    case 'open_box':
      return 'Open Box';
    case 'refurbished':
      return 'Refurbished';
    case 'demo_unit':
      return 'Demo Unit';
    case 'used':
    default:
      return device.deviceConditionGrade
        ? `Used · ${device.deviceConditionGrade.replace('_plus', '+')}`
        : 'Pre-Owned';
  }
};

/** Split combined camera summary into concise Rear and Front strings. */
export const splitCameraOverview = (
  cameras?: string | null,
  specCamera?: string | null
): { rear: string; front: string } => {
  const source = (cameras || specCamera || '').trim();
  if (!source) return { rear: '—', front: '—' };
  const parts = source.split('|').map(s => s.trim());
  const rear = parts[0] || '—';
  const rawFront = parts[1] ? parts[1].replace(/^front:\s*/i, '').replace(/\s*front$/i, '').trim() : '';
  return {
    rear,
    front: rawFront || '—',
  };
};

/** Parse all measurable metrics and deterministic pillar scores (0-100) from verified device data. */
export const analyzeDeviceMetrics = (
  device: Device,
  flashSales: FlashSale[] = []
): ParsedDeviceMetrics => {
  const pricing = getEffectiveDevicePricing(device, flashSales);
  const ramGb = extractNumber(device.ram || device.specifications?.ram, /(\d+)\s*gb/i) || extractNumber(device.ram);
  const storageGb = parseStorageGb(device.storage || device.specifications?.storage || device.variant);
  const batteryMah = extractNumber(device.battery || device.specifications?.battery, /(\d{3,5})\s*mah/i) || extractNumber(device.battery);

  const chargingText = `${device.charging || ''} ${device.specifications?.charging || ''}`;
  const wattMatches = Array.from(chargingText.matchAll(/(\d+)\s*w/gi)).map(m => parseInt(m[1], 10));
  const chargingWatts = wattMatches.length > 0 ? Math.max(...wattMatches) : 0;
  const hasWirelessCharging = /wireless|magsafe|qi/i.test(chargingText);

  const camStats = parseCameraMetrics(device.cameras, device.specifications?.camera);

  const displayText = `${device.display || ''} ${device.specifications?.display || ''}`;
  const displayInches = extractNumber(displayText, /(\d\.\d+)\s*(?:-| )?inch|(\d\.\d+)"/i);
  const refreshRateHz = extractNumber(displayText, /(\d{2,3})\s*hz/i) || 60;
  const peakBrightnessNits = extractNumber(displayText, /(\d{3,4})\s*nits/i);

  const weightGrams = extractNumber(device.weight || device.specifications?.weight, /(\d{2,3}(?:\.\d+)?)\s*g/i) || extractNumber(device.weight);
  const connectivityText = `${device.specifications?.connectivity || ''}`;
  const has5G = /\b5g\b/i.test(connectivityText);
  const hasNFC = /\bnfc\b/i.test(connectivityText);

  const batteryHealthPct =
    device.deviceType === 'brand_new'
      ? 100
      : typeof device.batteryHealth === 'number'
      ? device.batteryHealth
      : 90;

  // Deterministic 0-100 pillar scores based purely on verified attributes
  const ramScore = Math.min(100, (ramGb / 16) * 100);
  const storageScore = Math.min(100, (Math.log2(Math.max(32, storageGb)) / Math.log2(1024)) * 100);
  const procFlagshipBonus = /a1[789]|snapdragon 8|dimensity 9|tensor g[345]/i.test(`${device.processor} ${device.specifications?.processor}`) ? 15 : 0;
  const performance = Math.round(Math.min(100, ramScore * 0.45 + storageScore * 0.4 + procFlagshipBonus));

  const hzScore = Math.min(100, (refreshRateHz / 120) * 75);
  const oledBonus = /oled|amoled|xdr|ltpo/i.test(displayText) ? 20 : 8;
  const nitsBonus = peakBrightnessNits >= 2000 ? 5 : peakBrightnessNits >= 1200 ? 3 : 0;
  const display = Math.round(Math.min(100, hzScore + oledBonus + nitsBonus));

  const mainMpScore = Math.min(70, (camStats.mainMp / 108) * 65);
  const multiLensBonus = camStats.totalMp > camStats.mainMp ? 20 : 8;
  const teleBonus = /telephoto|periscope|optical/i.test(`${device.cameras} ${device.specifications?.camera}`) ? 10 : 0;
  const camera = Math.round(Math.min(100, mainMpScore + multiLensBonus + teleBonus));

  const mahScore = Math.min(60, (batteryMah / 5500) * 60);
  const wattScore = Math.min(30, (chargingWatts / 100) * 30);
  const wirelessBonus = hasWirelessCharging ? 10 : 0;
  const battery = Math.round(Math.min(100, (mahScore + wattScore + wirelessBonus) * (batteryHealthPct / 100)));

  const hardwareAvg = (performance + display + camera + battery) / 4;
  const discountBoost = Math.min(18, pricing.discountPercent * 0.7);
  const priceEfficiency = pricing.effectivePrice > 0 ? Math.min(25, (35000 / pricing.effectivePrice) * 18) : 10;
  const value = Math.round(Math.min(100, hardwareAvg * 0.62 + discountBoost + priceEfficiency));

  const overall = Math.round((performance * 0.24 + display * 0.2 + camera * 0.22 + battery * 0.2 + value * 0.14));

  return {
    deviceId: device.id,
    ...pricing,
    ramGb,
    storageGb,
    batteryMah,
    chargingWatts,
    hasWirelessCharging,
    mainCameraMp: camStats.mainMp,
    totalCameraMp: camStats.totalMp,
    frontCameraMp: camStats.frontMp,
    displayInches,
    refreshRateHz,
    peakBrightnessNits,
    weightGrams,
    has5G,
    hasNFC,
    batteryHealthPct,
    scores: { performance, display, camera, battery, value, overall },
  };
};

/** Identify category winners across the selected comparison devices. */
export const computeChampions = (
  devices: Device[],
  metricsMap: Record<string, ParsedDeviceMetrics>
): ComparisonChampion[] => {
  if (devices.length < 2) return [];
  const list = devices.map(d => ({ device: d, m: metricsMap[d.id] })).filter(x => Boolean(x.m));
  if (list.length < 2) return [];

  const champions: ComparisonChampion[] = [];

  // Overall top scorer
  const topOverall = [...list].sort((a, b) => b.m.scores.overall - a.m.scores.overall)[0];
  champions.push({
    metric: 'overall',
    label: 'Top Overall Score',
    deviceId: topOverall.device.id,
    valueText: `${topOverall.m.scores.overall}/100`,
  });

  // Lowest price
  const lowestPrice = [...list].sort((a, b) => a.m.effectivePrice - b.m.effectivePrice)[0];
  if (new Set(list.map(x => x.m.effectivePrice)).size > 1) {
    champions.push({
      metric: 'price',
      label: 'Lowest Price',
      deviceId: lowestPrice.device.id,
      valueText: `₹${lowestPrice.m.effectivePrice.toLocaleString('en-IN')}`,
    });
  }

  // Largest battery
  const topBattery = [...list].sort((a, b) => b.m.batteryMah - a.m.batteryMah)[0];
  if (topBattery.m.batteryMah > 0 && new Set(list.map(x => x.m.batteryMah)).size > 1) {
    champions.push({
      metric: 'battery',
      label: 'Biggest Battery',
      deviceId: topBattery.device.id,
      valueText: `${topBattery.m.batteryMah} mAh`,
    });
  }

  // Fastest charging
  const topCharge = [...list].sort((a, b) => b.m.chargingWatts - a.m.chargingWatts)[0];
  if (topCharge.m.chargingWatts > 0 && new Set(list.map(x => x.m.chargingWatts)).size > 1) {
    champions.push({
      metric: 'charging',
      label: 'Fastest Charging',
      deviceId: topCharge.device.id,
      valueText: `${topCharge.m.chargingWatts}W`,
    });
  }

  // Highest Main Camera MP
  const topCam = [...list].sort((a, b) => b.m.mainCameraMp - a.m.mainCameraMp)[0];
  if (topCam.m.mainCameraMp > 0 && new Set(list.map(x => x.m.mainCameraMp)).size > 1) {
    champions.push({
      metric: 'camera',
      label: 'Highest Res Camera',
      deviceId: topCam.device.id,
      valueText: `${topCam.m.mainCameraMp} MP`,
    });
  }

  // Lightest weight
  const withWeight = list.filter(x => x.m.weightGrams > 0);
  if (withWeight.length >= 2 && new Set(withWeight.map(x => x.m.weightGrams)).size > 1) {
    const lightest = [...withWeight].sort((a, b) => a.m.weightGrams - b.m.weightGrams)[0];
    champions.push({
      metric: 'weight',
      label: 'Lightest Design',
      deviceId: lightest.device.id,
      valueText: `${lightest.m.weightGrams}g`,
    });
  }

  return champions;
};

/** Generate factual head-to-head insights comparing two or more devices. */
export const generateDeviceTakeaways = (
  device: Device,
  allDevices: Device[],
  metricsMap: Record<string, ParsedDeviceMetrics>
): string[] => {
  const m = metricsMap[device.id];
  if (!m || allDevices.length < 2) return [];

  const others = allDevices.filter(d => d.id !== device.id).map(d => metricsMap[d.id]).filter(Boolean);
  if (others.length === 0) return [];

  const reasons: string[] = [];

  const maxOtherPrice = Math.max(...others.map(o => o.effectivePrice));
  if (m.effectivePrice < maxOtherPrice) {
    const savings = maxOtherPrice - m.effectivePrice;
    reasons.push(`Save ₹${savings.toLocaleString('en-IN')}`);
  }

  if (m.ramGb > Math.max(...others.map(o => o.ramGb))) {
    reasons.push(`${m.ramGb}GB RAM`);
  }

  if (m.storageGb > Math.max(...others.map(o => o.storageGb))) {
    const label = m.storageGb >= 1024 ? `${(m.storageGb / 1024).toFixed(0)}TB` : `${m.storageGb}GB`;
    reasons.push(`${label} Storage`);
  }

  if (m.batteryMah > Math.max(...others.map(o => o.batteryMah)) && m.batteryMah > 0) {
    reasons.push(`${m.batteryMah} mAh Battery`);
  }

  if (m.chargingWatts > Math.max(...others.map(o => o.chargingWatts)) && m.chargingWatts > 0) {
    reasons.push(`${m.chargingWatts}W Charging`);
  }

  if (m.mainCameraMp > Math.max(...others.map(o => o.mainCameraMp)) && m.mainCameraMp > 0) {
    reasons.push(`${m.mainCameraMp}MP Main Cam`);
  }

  const validOtherWeights = others.map(o => o.weightGrams).filter(w => w > 0);
  if (m.weightGrams > 0 && validOtherWeights.length > 0 && m.weightGrams < Math.min(...validOtherWeights)) {
    reasons.push(`${m.weightGrams}g Lightest`);
  }

  if (m.hasActiveFlashDeal) {
    reasons.push(`${m.flashDiscountPercent}% Flash Deal`);
  }

  return reasons.slice(0, 3);
};

/** Helper to check if a row's display values actually differ across compared devices. */
export const hasRowDifference = (values: (string | number | boolean | null | undefined)[]): boolean => {
  if (values.length <= 1) return false;
  const normalized = values.map(v => String(v ?? '').trim().toLowerCase());
  return new Set(normalized).size > 1;
};
