import React, { useEffect, useRef, useState } from 'react';
import {
  X, Save, AlertCircle, CheckSquare, Square, Smartphone,
  ShieldCheck, Sparkles, Camera, Cpu, Tag
} from 'lucide-react';
import { Device, DeviceType, Specifications } from '../types';
import { ProductImageManager } from './ProductImageManager';

interface DeviceEditorModalProps {
  isOpen: boolean;
  editingDevice: Device | null;
  onClose: () => void;
  onSave: (device: Device, isEdit: boolean) => void;
}

const PRESET_BRANDS = [
  'Apple', 'Samsung', 'OnePlus', 'Nothing', 'Xiaomi', 'Vivo',
  'Oppo', 'Realme', 'Motorola', 'Google', 'Poco', 'iQOO'
];

const QUICK_COLOR_CHIPS = [
  'Black', 'Natural Titanium', 'White Titanium', 'Blue Titanium',
  'Midnight', 'Starlight', 'Silver', 'Emerald Green'
];

const QC_OPTIONS = [
  'Charging Tested',
  'Speaker Tested',
  'Microphone Tested',
  'Camera Tested',
  'WiFi Tested',
  'Bluetooth Tested',
  'SIM Tested',
  'Fingerprint Tested',
  'Face Unlock Tested'
];

const DEVICE_TYPE_CARDS: { value: DeviceType; label: string; sub: string }[] = [
  { value: 'brand_new', label: 'Brand New', sub: 'Factory sealed' },
  { value: 'used', label: 'Used', sub: 'Pre-owned graded' },
  { value: 'open_box', label: 'Open Box', sub: 'Unsealed trial' },
  { value: 'refurbished', label: 'Refurbished', sub: 'Lab restored' },
  { value: 'demo_unit', label: 'Demo Unit', sub: 'Store display' },
];

const DEFAULT_SAMPLE_IMAGE =
  'https://images.unsplash.com/photo-1695048133142-1a20484d2569?q=80&w=800&auto=format&fit=crop';

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const DeviceEditorModal: React.FC<DeviceEditorModalProps> = ({
  isOpen,
  editingDevice,
  onClose,
  onSave,
}) => {
  const formBodyRef = useRef<HTMLFormElement | null>(null);
  const essentialsRef = useRef<HTMLElement | null>(null);
  const specsRef = useRef<HTMLElement | null>(null);
  const mediaRef = useRef<HTMLElement | null>(null);
  const conditionRef = useRef<HTMLElement | null>(null);

  const [activeSection, setActiveSection] = useState<'essentials' | 'specs' | 'media' | 'condition'>('essentials');
  const [validationError, setValidationError] = useState<string | null>(null);

  // Core Form States
  const [brandSelect, setBrandSelect] = useState('Apple');
  const [customBrand, setCustomBrand] = useState('');
  const [modelName, setModelName] = useState('');
  const [variant, setVariant] = useState('128GB');
  const [ram, setRam] = useState('8GB');
  const [storage, setStorage] = useState('128GB');
  const [processor, setProcessor] = useState('');
  const [display, setDisplay] = useState('');
  const [battery, setBattery] = useState('');
  const [charging, setCharging] = useState('');
  const [cameras, setCameras] = useState('');
  const [weight, setWeight] = useState('');
  const [colors, setColors] = useState('Natural Titanium, White Titanium');
  const [warranty, setWarranty] = useState('1 Year Brand Warranty');
  const [price, setPrice] = useState<number>(0);
  const [offerPrice, setOfferPrice] = useState<number>(0);
  const [stockCount, setStockCount] = useState<number>(5);
  const [description, setDescription] = useState('');
  const [features, setFeatures] = useState('');
  const [images, setImages] = useState<string[]>([DEFAULT_SAMPLE_IMAGE]);
  const [videoUrl, setVideoUrl] = useState('');

  // Classification State
  const [deviceType, setDeviceType] = useState<DeviceType>('brand_new');

  // Brand New Sealed fields
  const [factorySealed, setFactorySealed] = useState(true);
  const [officialBrandWarrantyAvailable, setOfficialBrandWarrantyAvailable] = useState(true);
  const [warrantyDuration, setWarrantyDuration] = useState('12 Months');
  const [launchDate, setLaunchDate] = useState('');
  const [invoiceAvailable, setInvoiceAvailable] = useState(true);

  // Used / Pre-Owned fields
  const [ownershipDetails, setOwnershipDetails] = useState<Device['ownershipDetails']>('first_owner');
  const [usedDuration, setUsedDuration] = useState('Less than 1 month');
  const [originalPurchaseDate, setOriginalPurchaseDate] = useState('');
  const [purchaseBillAvailable, setPurchaseBillAvailable] = useState(true);
  const [boxAvailable, setBoxAvailable] = useState(true);
  const [originalChargerAvailable, setOriginalChargerAvailable] = useState(true);
  const [originalCableAvailable, setOriginalCableAvailable] = useState(true);
  const [earphonesAvailable, setEarphonesAvailable] = useState(false);
  const [backCoverAvailable, setBackCoverAvailable] = useState(true);
  const [screenGuardApplied, setScreenGuardApplied] = useState(true);
  const [currentWarrantyStatus, setCurrentWarrantyStatus] = useState<Device['currentWarrantyStatus']>('under_brand');
  const [warrantyExpiryDate, setWarrantyExpiryDate] = useState('');
  const [batteryHealth, setBatteryHealth] = useState(100);
  const [deviceConditionGrade, setDeviceConditionGrade] = useState<Device['deviceConditionGrade']>('A');
  const [cosmeticConditionDescription, setCosmeticConditionDescription] = useState('');
  const [displayCondition, setDisplayCondition] = useState<Device['displayCondition']>('perfect');
  const [frameCondition, setFrameCondition] = useState<Device['frameCondition']>('excellent');
  const [backPanelCondition, setBackPanelCondition] = useState<Device['backPanelCondition']>('excellent');
  const [biometricStatus, setBiometricStatus] = useState<Device['biometricStatus']>('working');
  const [cameraCondition, setCameraCondition] = useState<Device['cameraCondition']>('perfect');
  const [speakerCondition, setSpeakerCondition] = useState<Device['speakerCondition']>('perfect');
  const [microphoneCondition, setMicrophoneCondition] = useState<Device['microphoneCondition']>('perfect');
  const [networkLockStatus, setNetworkLockStatus] = useState<Device['networkLockStatus']>('factory_unlocked');
  const [repairHistory, setRepairHistory] = useState<Device['repairHistory']>('never');
  const [repairDescription, setRepairDescription] = useState('');
  const [qualityCheckStatus, setQualityCheckStatus] = useState<string[]>([...QC_OPTIONS]);
  const [sellerNotes, setSellerNotes] = useState('');

  // Open Box fields
  const [openBoxBoxAvailable, setOpenBoxBoxAvailable] = useState(true);
  const [openBoxAccessoriesAvailable, setOpenBoxAccessoriesAvailable] = useState(true);
  const [openBoxWarrantyRemaining, setOpenBoxWarrantyRemaining] = useState('11 Months');
  const [openBoxActivationDate, setOpenBoxActivationDate] = useState('');
  const [openBoxReason, setOpenBoxReason] = useState('');

  // Refurbished fields
  const [refurbishedGrade, setRefurbishedGrade] = useState('Excellent (A)');
  const [refurbishedPartsReplaced, setRefurbishedPartsReplaced] = useState('None');
  const [refurbishedDate, setRefurbishedDate] = useState('');
  const [refurbishedBy, setRefurbishedBy] = useState('SriSai Mobile Lab');
  const [refurbishedWarrantyOffered, setRefurbishedWarrantyOffered] = useState('6 Months Store Warranty');

  // Demo Unit fields
  const [demoStoreUsageDuration, setDemoStoreUsageDuration] = useState('3 Months');
  const [demoUsageHours, setDemoUsageHours] = useState('120 Hours');
  const [demoPhysicalCondition, setDemoPhysicalCondition] = useState('Excellent (Flawless)');
  const [demoWarrantyStatus, setDemoWarrantyStatus] = useState('Warranty Expired');

  useEffect(() => {
    if (!isOpen) return;
    setValidationError(null);
    setActiveSection('essentials');

    if (editingDevice) {
      const isPresetBrand = PRESET_BRANDS.includes(editingDevice.brand);
      setBrandSelect(isPresetBrand ? editingDevice.brand : 'Other');
      setCustomBrand(isPresetBrand ? '' : editingDevice.brand);
      setModelName(editingDevice.modelName);
      setVariant(editingDevice.variant);
      setRam(editingDevice.ram);
      setStorage(editingDevice.storage);
      setProcessor(editingDevice.processor);
      setDisplay(editingDevice.display);
      setBattery(editingDevice.battery);
      setCharging(editingDevice.charging);
      setCameras(editingDevice.cameras);
      setWeight(editingDevice.weight);
      setColors((editingDevice.colors || []).join(', '));
      setWarranty(editingDevice.warranty);
      setPrice(editingDevice.price);
      setOfferPrice(editingDevice.offerPrice);
      setStockCount(editingDevice.stockCount);
      setDescription(editingDevice.description || '');
      setFeatures((editingDevice.features || []).join('\n'));
      setImages(editingDevice.images && editingDevice.images.length > 0 ? editingDevice.images : []);
      setVideoUrl(editingDevice.videoUrl || '');

      setDeviceType(editingDevice.deviceType || 'brand_new');
      setFactorySealed(editingDevice.factorySealed !== false);
      setOfficialBrandWarrantyAvailable(editingDevice.officialBrandWarrantyAvailable !== false);
      setWarrantyDuration(editingDevice.warrantyDuration || '12 Months');
      setLaunchDate(editingDevice.launchDate || '');
      setInvoiceAvailable(editingDevice.invoiceAvailable !== false);

      setOwnershipDetails(editingDevice.ownershipDetails || 'first_owner');
      setUsedDuration(editingDevice.usedDuration || 'Less than 1 month');
      setOriginalPurchaseDate(editingDevice.originalPurchaseDate || '');
      setPurchaseBillAvailable(editingDevice.purchaseBillAvailable !== false);
      setBoxAvailable(editingDevice.boxAvailable !== false);
      setOriginalChargerAvailable(editingDevice.originalChargerAvailable !== false);
      setOriginalCableAvailable(editingDevice.originalCableAvailable !== false);
      setEarphonesAvailable(!!editingDevice.earphonesAvailable);
      setBackCoverAvailable(editingDevice.backCoverAvailable !== false);
      setScreenGuardApplied(!!editingDevice.screenGuardApplied);
      setCurrentWarrantyStatus(editingDevice.currentWarrantyStatus || 'under_brand');
      setWarrantyExpiryDate(editingDevice.warrantyExpiryDate || '');
      setBatteryHealth(editingDevice.batteryHealth ?? 100);
      setDeviceConditionGrade(editingDevice.deviceConditionGrade || 'A');
      setCosmeticConditionDescription(editingDevice.cosmeticConditionDescription || '');
      setDisplayCondition(editingDevice.displayCondition || 'perfect');
      setFrameCondition(editingDevice.frameCondition || 'excellent');
      setBackPanelCondition(editingDevice.backPanelCondition || 'excellent');
      setBiometricStatus(editingDevice.biometricStatus || 'working');
      setCameraCondition(editingDevice.cameraCondition || 'perfect');
      setSpeakerCondition(editingDevice.speakerCondition || 'perfect');
      setMicrophoneCondition(editingDevice.microphoneCondition || 'perfect');
      setNetworkLockStatus(editingDevice.networkLockStatus || 'factory_unlocked');
      setRepairHistory(editingDevice.repairHistory || 'never');
      setRepairDescription(editingDevice.repairDescription || '');
      setQualityCheckStatus(editingDevice.qualityCheckStatus || []);
      setSellerNotes(editingDevice.sellerNotes || '');

      setOpenBoxBoxAvailable(editingDevice.openBoxBoxAvailable !== false);
      setOpenBoxAccessoriesAvailable(editingDevice.openBoxAccessoriesAvailable !== false);
      setOpenBoxWarrantyRemaining(editingDevice.openBoxWarrantyRemaining || '11 Months');
      setOpenBoxActivationDate(editingDevice.openBoxActivationDate || '');
      setOpenBoxReason(editingDevice.openBoxReason || '');

      setRefurbishedGrade(editingDevice.refurbishedGrade || 'Excellent (A)');
      setRefurbishedPartsReplaced(editingDevice.refurbishedPartsReplaced || 'None');
      setRefurbishedDate(editingDevice.refurbishedDate || '');
      setRefurbishedBy(editingDevice.refurbishedBy || 'SriSai Mobile Lab');
      setRefurbishedWarrantyOffered(editingDevice.refurbishedWarrantyOffered || '6 Months Store Warranty');

      setDemoStoreUsageDuration(editingDevice.demoStoreUsageDuration || '3 Months');
      setDemoUsageHours(editingDevice.demoUsageHours || '120 Hours');
      setDemoPhysicalCondition(editingDevice.demoPhysicalCondition || 'Excellent (Flawless)');
      setDemoWarrantyStatus(editingDevice.demoWarrantyStatus || 'Warranty Expired');
    } else {
      setBrandSelect('Apple');
      setCustomBrand('');
      setModelName('');
      setVariant('128GB');
      setRam('8GB');
      setStorage('128GB');
      setProcessor('');
      setDisplay('');
      setBattery('');
      setCharging('');
      setCameras('');
      setWeight('');
      setColors('Natural Titanium, White Titanium');
      setWarranty('1 Year Brand Warranty');
      setPrice(0);
      setOfferPrice(0);
      setStockCount(5);
      setDescription('');
      setFeatures('Fast wireless charging\nCrisp flagship display');
      setImages([]);
      setVideoUrl('');

      setDeviceType('brand_new');
      setFactorySealed(true);
      setOfficialBrandWarrantyAvailable(true);
      setWarrantyDuration('12 Months');
      setLaunchDate('');
      setInvoiceAvailable(true);

      setOwnershipDetails('first_owner');
      setUsedDuration('Less than 1 month');
      setOriginalPurchaseDate('');
      setPurchaseBillAvailable(true);
      setBoxAvailable(true);
      setOriginalChargerAvailable(true);
      setOriginalCableAvailable(true);
      setEarphonesAvailable(false);
      setBackCoverAvailable(true);
      setScreenGuardApplied(true);
      setCurrentWarrantyStatus('under_brand');
      setWarrantyExpiryDate('');
      setBatteryHealth(100);
      setDeviceConditionGrade('A');
      setCosmeticConditionDescription('');
      setDisplayCondition('perfect');
      setFrameCondition('excellent');
      setBackPanelCondition('excellent');
      setBiometricStatus('working');
      setCameraCondition('perfect');
      setSpeakerCondition('perfect');
      setMicrophoneCondition('perfect');
      setNetworkLockStatus('factory_unlocked');
      setRepairHistory('never');
      setRepairDescription('');
      setQualityCheckStatus([...QC_OPTIONS]);
      setSellerNotes('');

      setOpenBoxBoxAvailable(true);
      setOpenBoxAccessoriesAvailable(true);
      setOpenBoxWarrantyRemaining('11 Months');
      setOpenBoxActivationDate('');
      setOpenBoxReason('');

      setRefurbishedGrade('Excellent (A)');
      setRefurbishedPartsReplaced('None');
      setRefurbishedDate('');
      setRefurbishedBy('SriSai Mobile Lab');
      setRefurbishedWarrantyOffered('6 Months Store Warranty');

      setDemoStoreUsageDuration('3 Months');
      setDemoUsageHours('120 Hours');
      setDemoPhysicalCondition('Excellent (Flawless)');
      setDemoWarrantyStatus('Warranty Expired');
    }
  }, [isOpen, editingDevice]);

  if (!isOpen) return null;

  const resolvedBrand = brandSelect === 'Other' ? customBrand.trim() : brandSelect;

  const scrollToSection = (section: 'essentials' | 'specs' | 'media' | 'condition') => {
    setActiveSection(section);
    const map = {
      essentials: essentialsRef.current,
      specs: specsRef.current,
      media: mediaRef.current,
      condition: conditionRef.current,
    };
    const target = map[section];
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const toggleColorChip = (chip: string) => {
    const existing = colors
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const has = existing.some(c => c.toLowerCase() === chip.toLowerCase());
    const next = has
      ? existing.filter(c => c.toLowerCase() !== chip.toLowerCase())
      : [...existing, chip];
    setColors(next.join(', '));
  };

  const activeColorSet = new Set(
    colors
      .split(',')
      .map(s => s.trim().toLowerCase())
      .filter(Boolean)
  );

  const handleToggleQCOption = (opt: string) => {
    setQualityCheckStatus(prev =>
      prev.includes(opt) ? prev.filter(o => o !== opt) : [...prev, opt]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (!resolvedBrand) {
      setValidationError('Please select or enter a valid Brand name.');
      scrollToSection('essentials');
      return;
    }
    if (!modelName.trim()) {
      setValidationError('Please enter the Smartphone Model Name.');
      scrollToSection('essentials');
      return;
    }
    if (!variant.trim() || !ram.trim() || !storage.trim()) {
      setValidationError('Please enter Variant, RAM, and Storage capacity.');
      scrollToSection('specs');
      return;
    }
    if (Number(price) <= 0 || Number(offerPrice) <= 0) {
      setValidationError('Please enter valid Base MRP and Offer Price greater than ₹0.');
      scrollToSection('essentials');
      return;
    }
    if (images.length === 0) {
      setValidationError('Please upload at least 1 smartphone photo (or paste an image URL) in Section 3.');
      scrollToSection('media');
      return;
    }

    const colorList = colors
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const featureList = features
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean);

    const specs: Specifications = {
      display: display.trim() || 'OLED Display Screen',
      processor: processor.trim(),
      ram: ram.trim(),
      storage: storage.trim(),
      battery: battery.trim() || '5000 mAh',
      charging: charging.trim(),
      camera: cameras.trim(),
      weight: weight.trim(),
      connectivity: editingDevice?.specifications?.connectivity || '5G, Wi-Fi 7, Bluetooth 5.4, NFC',
      warranty: warranty.trim() || '1 Year Warranty',
    };

    const generatedId =
      editingDevice?.id ||
      `${slugify(resolvedBrand) || 'brand'}-${slugify(modelName) || 'phone'}-${Date.now().toString().slice(-4)}`;

    const newOrUpdated: Device = {
      id: generatedId,
      brand: resolvedBrand,
      modelName: modelName.trim(),
      variant: variant.trim(),
      ram: ram.trim(),
      storage: storage.trim(),
      processor: processor.trim(),
      display: display.trim(),
      battery: battery.trim(),
      charging: charging.trim(),
      cameras: cameras.trim(),
      weight: weight.trim(),
      colors: colorList.length > 0 ? colorList : ['Default'],
      warranty: warranty.trim() || '1 Year Warranty',
      price: Number(price),
      offerPrice: Number(offerPrice),
      stockCount: Math.max(0, Number(stockCount)),
      description: description.trim(),
      specifications: specs,
      features: featureList,
      images,
      videoUrl: videoUrl.trim() || undefined,
      status: Number(stockCount) > 0 ? 'available' : 'out_of_stock',
      views: editingDevice?.views || 0,
      sales: editingDevice?.sales || 0,
      deviceType,
      factorySealed,
      officialBrandWarrantyAvailable,
      warrantyDuration,
      launchDate: launchDate || undefined,
      invoiceAvailable,
      ownershipDetails,
      usedDuration,
      originalPurchaseDate: originalPurchaseDate || undefined,
      purchaseBillAvailable,
      boxAvailable,
      originalChargerAvailable,
      originalCableAvailable,
      earphonesAvailable,
      backCoverAvailable,
      screenGuardApplied,
      currentWarrantyStatus,
      warrantyExpiryDate:
        currentWarrantyStatus === 'under_brand' || currentWarrantyStatus === 'under_extended'
          ? warrantyExpiryDate
          : undefined,
      batteryHealth: Number(batteryHealth),
      deviceConditionGrade,
      cosmeticConditionDescription,
      displayCondition,
      frameCondition,
      backPanelCondition,
      biometricStatus,
      cameraCondition,
      speakerCondition,
      microphoneCondition,
      networkLockStatus,
      repairHistory,
      repairDescription,
      qualityCheckStatus: deviceType === 'used' ? qualityCheckStatus : [],
      sellerNotes,
      openBoxBoxAvailable,
      openBoxAccessoriesAvailable,
      openBoxWarrantyRemaining,
      openBoxActivationDate: openBoxActivationDate || undefined,
      openBoxReason,
      refurbishedGrade,
      refurbishedPartsReplaced,
      refurbishedDate: refurbishedDate || undefined,
      refurbishedBy,
      refurbishedWarrantyOffered,
      demoStoreUsageDuration,
      demoUsageHours,
      demoPhysicalCondition,
      demoWarrantyStatus,
    };

    onSave(newOrUpdated, Boolean(editingDevice));
  };

  const savings = price > offerPrice && offerPrice > 0 ? price - offerPrice : 0;
  const discountPct = price > 0 && savings > 0 ? Math.round((savings / price) * 100) : 0;
  const estEmi = offerPrice > 0 ? Math.round(offerPrice / 12) : 0;
  const priceAnomaly = price > 0 && offerPrice > price;

  return (
    <div
      className="device-editor-backdrop animate-fade"
      role="dialog"
      aria-modal="true"
      aria-label={editingDevice ? `Edit ${editingDevice.modelName}` : 'Add Smartphone Catalog Entry'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="device-editor-sheet">
        {/* Sticky Top Header */}
        <header className="device-editor-header">
          <div className="device-editor-title-wrap">
            <div className="device-editor-title-icon">
              <Smartphone size={18} />
            </div>
            <div>
              <h3>{editingDevice ? `Edit ${editingDevice.modelName}` : 'Add Smartphone Catalog Entry'}</h3>
              <p>
                {editingDevice
                  ? `${resolvedBrand || editingDevice.brand} • ${variant || editingDevice.variant}`
                  : 'Complete mobile-first smartphone studio with multi-photo crop & QC'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="device-editor-close btn-compact"
            aria-label="Close editor"
          >
            <X size={18} />
          </button>
        </header>

        {/* Quick Section Anchor Pills */}
        <nav className="device-editor-nav" aria-label="Form sections">
          <button
            type="button"
            className={`device-editor-nav-pill btn-compact${activeSection === 'essentials' ? ' is-active' : ''}`}
            onClick={() => scrollToSection('essentials')}
          >
            <Tag size={13} />
            <span>1. Essentials</span>
          </button>
          <button
            type="button"
            className={`device-editor-nav-pill btn-compact${activeSection === 'specs' ? ' is-active' : ''}`}
            onClick={() => scrollToSection('specs')}
          >
            <Cpu size={13} />
            <span>2. Hardware</span>
          </button>
          <button
            type="button"
            className={`device-editor-nav-pill btn-compact${activeSection === 'media' ? ' is-active' : ''}`}
            onClick={() => scrollToSection('media')}
          >
            <Camera size={13} />
            <span>3. Photos ({images.length})</span>
          </button>
          <button
            type="button"
            className={`device-editor-nav-pill btn-compact${activeSection === 'condition' ? ' is-active' : ''}`}
            onClick={() => scrollToSection('condition')}
          >
            <ShieldCheck size={13} />
            <span>4. Condition &amp; QC</span>
          </button>
        </nav>

        {/* Form Body */}
        <form id="device-editor-form" ref={formBodyRef} onSubmit={handleSubmit} className="device-editor-body">
          {validationError && (
            <div className="device-editor-error" role="alert">
              <AlertCircle size={16} style={{ flexShrink: 0 }} />
              <span>{validationError}</span>
            </div>
          )}

          {/* SECTION 1: ESSENTIALS & CLASSIFICATION */}
          <section ref={essentialsRef} className="device-editor-section">
            <div className="device-editor-section-head">
              <h4>1. Essentials, Condition Type &amp; Pricing</h4>
            </div>

            <div>
              <label className="device-editor-label">Device Classification *</label>
              <div className="device-editor-type-grid">
                {DEVICE_TYPE_CARDS.map(card => (
                  <button
                    key={card.value}
                    type="button"
                    onClick={() => setDeviceType(card.value)}
                    className={`device-editor-type-card btn-compact${deviceType === card.value ? ' is-active' : ''}`}
                  >
                    <strong>{card.label}</strong>
                    <span>{card.sub}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="device-editor-grid-3">
              <div>
                <label className="device-editor-label">Brand *</label>
                <select
                  value={brandSelect}
                  onChange={(e) => setBrandSelect(e.target.value)}
                  className="input-field"
                  required
                >
                  {PRESET_BRANDS.map(b => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                  <option value="Other">Other / Custom Brand</option>
                </select>
              </div>
              {brandSelect === 'Other' && (
                <div>
                  <label className="device-editor-label">Custom Brand Name *</label>
                  <input
                    type="text"
                    value={customBrand}
                    onChange={(e) => setCustomBrand(e.target.value)}
                    className="input-field"
                    placeholder="e.g. Asus ROG / Honor"
                    required
                  />
                </div>
              )}
              <div>
                <label className="device-editor-label">Model Name *</label>
                <input
                  type="text"
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  className="input-field"
                  placeholder="e.g. iPhone 16 Pro Max"
                  required
                />
              </div>
              <div>
                <label className="device-editor-label">Variant Label *</label>
                <input
                  type="text"
                  value={variant}
                  onChange={(e) => setVariant(e.target.value)}
                  className="input-field"
                  placeholder="e.g. 256GB"
                  required
                />
              </div>
            </div>

            <div className="device-editor-grid-3">
              <div>
                <label className="device-editor-label">Base MRP (₹) *</label>
                <input
                  type="number"
                  min={1}
                  value={price || ''}
                  onChange={(e) => setPrice(Number(e.target.value))}
                  className="input-field"
                  placeholder="149900"
                  required
                />
              </div>
              <div>
                <label className="device-editor-label">Offer Price (₹) *</label>
                <input
                  type="number"
                  min={1}
                  value={offerPrice || ''}
                  onChange={(e) => setOfferPrice(Number(e.target.value))}
                  className="input-field"
                  placeholder="134900"
                  required
                />
              </div>
              <div>
                <label className="device-editor-label">Available Stock *</label>
                <input
                  type="number"
                  min={0}
                  value={stockCount}
                  onChange={(e) => setStockCount(Number(e.target.value))}
                  className="input-field"
                  required
                />
              </div>
            </div>

            {/* Live Pricing Summary Strip */}
            {(price > 0 || offerPrice > 0) && (
              <div className={`device-editor-price-preview${priceAnomaly ? ' is-warn' : ''}`}>
                {priceAnomaly ? (
                  <span>Offer Price (₹{offerPrice.toLocaleString('en-IN')}) is higher than Base MRP (₹{price.toLocaleString('en-IN')}). Double check pricing.</span>
                ) : (
                  <>
                    <span>
                      <Sparkles size={13} style={{ verticalAlign: 'middle', marginRight: '5px', color: 'var(--success)' }} />
                      Selling at <strong>₹{offerPrice.toLocaleString('en-IN')}</strong>
                      {savings > 0 && ` • Customer saves ₹${savings.toLocaleString('en-IN')} (${discountPct}% OFF)`}
                    </span>
                    {estEmi > 0 && (
                      <span className="device-editor-emi-tag">~₹{estEmi.toLocaleString('en-IN')}/mo EMI</span>
                    )}
                  </>
                )}
              </div>
            )}

            <div>
              <label className="device-editor-label">Available Colors (comma separated or tap chips) *</label>
              <input
                type="text"
                value={colors}
                onChange={(e) => setColors(e.target.value)}
                className="input-field"
                placeholder="Natural Titanium, White Titanium"
                required
              />
              <div className="device-editor-chip-row">
                {QUICK_COLOR_CHIPS.map(chip => {
                  const active = activeColorSet.has(chip.toLowerCase());
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => toggleColorChip(chip)}
                      className={`device-editor-chip btn-compact${active ? ' is-active' : ''}`}
                    >
                      {active ? '✓ ' : '+ '}{chip}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* SECTION 2: HARDWARE SPECIFICATIONS */}
          <section ref={specsRef} className="device-editor-section">
            <div className="device-editor-section-head">
              <h4>2. Hardware &amp; Core Specifications</h4>
            </div>

            <div className="device-editor-grid-3">
              <div>
                <label className="device-editor-label">RAM Space *</label>
                <input
                  type="text"
                  value={ram}
                  onChange={(e) => setRam(e.target.value)}
                  className="input-field"
                  placeholder="e.g. 8GB"
                  required
                />
              </div>
              <div>
                <label className="device-editor-label">Storage Capacity *</label>
                <input
                  type="text"
                  value={storage}
                  onChange={(e) => setStorage(e.target.value)}
                  className="input-field"
                  placeholder="e.g. 256GB"
                  required
                />
              </div>
              <div>
                <label className="device-editor-label">Warranty Summary</label>
                <input
                  type="text"
                  value={warranty}
                  onChange={(e) => setWarranty(e.target.value)}
                  className="input-field"
                  placeholder="1 Year Brand Warranty"
                />
              </div>
            </div>

            <div className="device-editor-grid-2">
              <div>
                <label className="device-editor-label">Processor / Chipset</label>
                <input
                  type="text"
                  value={processor}
                  onChange={(e) => setProcessor(e.target.value)}
                  className="input-field"
                  placeholder="e.g. A18 Pro / Snapdragon 8 Elite"
                />
              </div>
              <div>
                <label className="device-editor-label">Display Screen Specs</label>
                <input
                  type="text"
                  value={display}
                  onChange={(e) => setDisplay(e.target.value)}
                  className="input-field"
                  placeholder="e.g. 6.7-inch LTPO OLED 120Hz"
                />
              </div>
            </div>

            <div className="device-editor-grid-3">
              <div>
                <label className="device-editor-label">Battery Capacity</label>
                <input
                  type="text"
                  value={battery}
                  onChange={(e) => setBattery(e.target.value)}
                  className="input-field"
                  placeholder="e.g. 4685 mAh"
                />
              </div>
              <div>
                <label className="device-editor-label">Charging Speed</label>
                <input
                  type="text"
                  value={charging}
                  onChange={(e) => setCharging(e.target.value)}
                  className="input-field"
                  placeholder="e.g. 45W wired / MagSafe"
                />
              </div>
              <div>
                <label className="device-editor-label">Weight</label>
                <input
                  type="text"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  className="input-field"
                  placeholder="e.g. 221g"
                />
              </div>
            </div>

            <div>
              <label className="device-editor-label">Rear &amp; Front Cameras</label>
              <input
                type="text"
                value={cameras}
                onChange={(e) => setCameras(e.target.value)}
                className="input-field"
                placeholder="e.g. 48MP + 48MP + 12MP Periscope | 12MP TrueDepth"
              />
            </div>
          </section>

          {/* SECTION 3: MULTI-IMAGE GALLERY & COPY */}
          <section ref={mediaRef} className="device-editor-section">
            <div className="device-editor-section-head">
              <h4>3. Multi-Image Gallery Studio &amp; Highlights</h4>
            </div>

            <ProductImageManager
              images={images}
              onChange={setImages}
              deviceLabel={modelName.trim() || resolvedBrand}
            />

            <div className="device-editor-grid-2">
              <div>
                <label className="device-editor-label">Key Highlights (one per line) *</label>
                <textarea
                  rows={3}
                  value={features}
                  onChange={(e) => setFeatures(e.target.value)}
                  className="input-field"
                  placeholder="Grade-5 aerospace titanium frame&#10;5x Optical Telephoto Zoom"
                  style={{ resize: 'vertical' }}
                />
              </div>
              <div>
                <label className="device-editor-label">Product Description</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="input-field"
                  placeholder="Highlight condition, key benefits, and box contents..."
                  style={{ resize: 'vertical' }}
                />
              </div>
            </div>

            <div>
              <label className="device-editor-label">Hands-on Video URL (optional MP4 link)</label>
              <input
                type="text"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                className="input-field"
                placeholder="https://..."
              />
            </div>
          </section>

          {/* SECTION 4: DYNAMIC CLASSIFICATION & QC DIAGNOSTICS */}
          <section ref={conditionRef} className="device-editor-section">
            <div className="device-editor-section-head">
              <h4>
                4. Inventory Diagnostics:{' '}
                {DEVICE_TYPE_CARDS.find(c => c.value === deviceType)?.label}
              </h4>
            </div>

            {/* BRAND NEW SEALED */}
            {deviceType === 'brand_new' && (
              <div className="device-editor-grid-3">
                <div>
                  <label className="device-editor-label">Factory Sealed *</label>
                  <select
                    value={factorySealed ? 'yes' : 'no'}
                    onChange={(e) => setFactorySealed(e.target.value === 'yes')}
                    className="input-field"
                  >
                    <option value="yes">Yes (Sealed Box)</option>
                    <option value="no">No (Unsealed)</option>
                  </select>
                </div>
                <div>
                  <label className="device-editor-label">Brand Warranty *</label>
                  <select
                    value={officialBrandWarrantyAvailable ? 'yes' : 'no'}
                    onChange={(e) => setOfficialBrandWarrantyAvailable(e.target.value === 'yes')}
                    className="input-field"
                  >
                    <option value="yes">Warranty Available</option>
                    <option value="no">No Brand Warranty</option>
                  </select>
                </div>
                <div>
                  <label className="device-editor-label">Warranty Duration</label>
                  <input
                    type="text"
                    value={warrantyDuration}
                    onChange={(e) => setWarrantyDuration(e.target.value)}
                    className="input-field"
                    placeholder="e.g. 12 Months"
                  />
                </div>
                <div>
                  <label className="device-editor-label">Launch Date</label>
                  <input
                    type="date"
                    value={launchDate}
                    onChange={(e) => setLaunchDate(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="device-editor-label">GST Invoice Provided *</label>
                  <select
                    value={invoiceAvailable ? 'yes' : 'no'}
                    onChange={(e) => setInvoiceAvailable(e.target.value === 'yes')}
                    className="input-field"
                  >
                    <option value="yes">Yes (GST Invoice)</option>
                    <option value="no">No Invoice</option>
                  </select>
                </div>
              </div>
            )}

            {/* USED / PRE-OWNED */}
            {deviceType === 'used' && (
              <div className="device-editor-stack">
                <div className="device-editor-grid-3">
                  <div>
                    <label className="device-editor-label">Ownership *</label>
                    <select
                      value={ownershipDetails}
                      onChange={(e) => setOwnershipDetails(e.target.value as any)}
                      className="input-field"
                    >
                      <option value="first_owner">First Owner</option>
                      <option value="second_owner">Second Owner</option>
                      <option value="third_owner_plus">Third Owner+</option>
                      <option value="unknown">Unknown Ownership</option>
                    </select>
                  </div>
                  <div>
                    <label className="device-editor-label">Used Duration *</label>
                    <select
                      value={usedDuration}
                      onChange={(e) => setUsedDuration(e.target.value)}
                      className="input-field"
                    >
                      <option value="Less than 1 month">Less than 1 month</option>
                      <option value="1-3 months">1-3 months</option>
                      <option value="3-6 months">3-6 months</option>
                      <option value="6-12 months">6-12 months</option>
                      <option value="1-2 years">1-2 years</option>
                      <option value="More than 2 years">More than 2 years</option>
                    </select>
                  </div>
                  <div>
                    <label className="device-editor-label">Original Purchase Date</label>
                    <input
                      type="date"
                      value={originalPurchaseDate}
                      onChange={(e) => setOriginalPurchaseDate(e.target.value)}
                      className="input-field"
                    />
                  </div>
                </div>

                <div className="device-editor-grid-3">
                  <div>
                    <label className="device-editor-label">Warranty Status *</label>
                    <select
                      value={currentWarrantyStatus}
                      onChange={(e) => setCurrentWarrantyStatus(e.target.value as any)}
                      className="input-field"
                    >
                      <option value="under_brand">Under Brand Warranty</option>
                      <option value="under_extended">Under Extended Warranty</option>
                      <option value="expired">Warranty Expired</option>
                      <option value="no_warranty">No Warranty</option>
                    </select>
                  </div>
                  {(currentWarrantyStatus === 'under_brand' || currentWarrantyStatus === 'under_extended') && (
                    <div>
                      <label className="device-editor-label">Warranty Expiry Date</label>
                      <input
                        type="date"
                        value={warrantyExpiryDate}
                        onChange={(e) => setWarrantyExpiryDate(e.target.value)}
                        className="input-field"
                      />
                    </div>
                  )}
                  <div>
                    <label className="device-editor-label">Battery Health (%) *</label>
                    <input
                      type="number"
                      min={30}
                      max={100}
                      value={batteryHealth}
                      onChange={(e) => setBatteryHealth(Number(e.target.value))}
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="device-editor-label">Condition Grade *</label>
                    <select
                      value={deviceConditionGrade}
                      onChange={(e) => setDeviceConditionGrade(e.target.value as any)}
                      className="input-field"
                    >
                      <option value="A_plus">Like New (A+)</option>
                      <option value="A">Excellent (A)</option>
                      <option value="B_plus">Good (B+)</option>
                      <option value="B">Average (B)</option>
                      <option value="C">Heavy Usage (C)</option>
                    </select>
                  </div>
                </div>

                <div className="device-editor-subbox">
                  <div className="device-editor-subbox-title">Inclusions &amp; Papers</div>
                  <div className="device-editor-grid-auto">
                    <label>
                      <span>Purchase Bill</span>
                      <select value={purchaseBillAvailable ? 'y' : 'n'} onChange={(e) => setPurchaseBillAvailable(e.target.value === 'y')} className="input-field">
                        <option value="y">Yes</option><option value="n">No</option>
                      </select>
                    </label>
                    <label>
                      <span>Original Box</span>
                      <select value={boxAvailable ? 'y' : 'n'} onChange={(e) => setBoxAvailable(e.target.value === 'y')} className="input-field">
                        <option value="y">Yes</option><option value="n">No</option>
                      </select>
                    </label>
                    <label>
                      <span>Original Charger</span>
                      <select value={originalChargerAvailable ? 'y' : 'n'} onChange={(e) => setOriginalChargerAvailable(e.target.value === 'y')} className="input-field">
                        <option value="y">Yes</option><option value="n">No</option>
                      </select>
                    </label>
                    <label>
                      <span>Original Cable</span>
                      <select value={originalCableAvailable ? 'y' : 'n'} onChange={(e) => setOriginalCableAvailable(e.target.value === 'y')} className="input-field">
                        <option value="y">Yes</option><option value="n">No</option>
                      </select>
                    </label>
                    <label>
                      <span>Earphones</span>
                      <select value={earphonesAvailable ? 'y' : 'n'} onChange={(e) => setEarphonesAvailable(e.target.value === 'y')} className="input-field">
                        <option value="y">Yes</option><option value="n">No</option>
                      </select>
                    </label>
                    <label>
                      <span>Back Cover</span>
                      <select value={backCoverAvailable ? 'y' : 'n'} onChange={(e) => setBackCoverAvailable(e.target.value === 'y')} className="input-field">
                        <option value="y">Yes</option><option value="n">No</option>
                      </select>
                    </label>
                    <label>
                      <span>Screen Guard</span>
                      <select value={screenGuardApplied ? 'y' : 'n'} onChange={(e) => setScreenGuardApplied(e.target.value === 'y')} className="input-field">
                        <option value="y">Yes</option><option value="n">No</option>
                      </select>
                    </label>
                  </div>
                </div>

                <div className="device-editor-subbox">
                  <div className="device-editor-subbox-title">Hardware Cosmetic Checks</div>
                  <div className="device-editor-grid-auto">
                    <label>
                      <span>Display Screen</span>
                      <select value={displayCondition} onChange={(e) => setDisplayCondition(e.target.value as any)} className="input-field">
                        <option value="perfect">Perfect</option>
                        <option value="minor_scratches">Minor Scratches</option>
                        <option value="visible_scratches">Visible Scratches</option>
                        <option value="replaced">Replaced Display</option>
                      </select>
                    </label>
                    <label>
                      <span>Frame Condition</span>
                      <select value={frameCondition} onChange={(e) => setFrameCondition(e.target.value as any)} className="input-field">
                        <option value="excellent">Excellent</option>
                        <option value="minor_scratches">Minor Scratches</option>
                        <option value="dents">Dents Present</option>
                        <option value="replaced">Replaced Frame</option>
                      </select>
                    </label>
                    <label>
                      <span>Back Panel</span>
                      <select value={backPanelCondition} onChange={(e) => setBackPanelCondition(e.target.value as any)} className="input-field">
                        <option value="excellent">Excellent</option>
                        <option value="minor_scratches">Minor Scratches</option>
                        <option value="cracked">Cracked Back</option>
                        <option value="replaced">Replaced Panel</option>
                      </select>
                    </label>
                    <label>
                      <span>Biometrics Lock</span>
                      <select value={biometricStatus} onChange={(e) => setBiometricStatus(e.target.value as any)} className="input-field">
                        <option value="working">Working</option>
                        <option value="not_working">Not Working</option>
                        <option value="not_available">Not Available</option>
                      </select>
                    </label>
                    <label>
                      <span>Cameras</span>
                      <select value={cameraCondition} onChange={(e) => setCameraCondition(e.target.value as any)} className="input-field">
                        <option value="perfect">Perfect</option>
                        <option value="minor_issues">Minor Issues</option>
                        <option value="needs_repair">Needs Repair</option>
                      </select>
                    </label>
                    <label>
                      <span>Speakers</span>
                      <select value={speakerCondition} onChange={(e) => setSpeakerCondition(e.target.value as any)} className="input-field">
                        <option value="perfect">Perfect</option>
                        <option value="distorted">Distorted Sound</option>
                        <option value="needs_repair">Needs Repair</option>
                      </select>
                    </label>
                    <label>
                      <span>Microphone</span>
                      <select value={microphoneCondition} onChange={(e) => setMicrophoneCondition(e.target.value as any)} className="input-field">
                        <option value="perfect">Perfect</option>
                        <option value="minor_issue">Minor Issue</option>
                        <option value="needs_repair">Needs Repair</option>
                      </select>
                    </label>
                  </div>
                </div>

                <div className="device-editor-grid-2">
                  <div>
                    <label className="device-editor-label">Carrier Network Lock *</label>
                    <select value={networkLockStatus} onChange={(e) => setNetworkLockStatus(e.target.value as any)} className="input-field">
                      <option value="factory_unlocked">Factory Unlocked (All SIMs)</option>
                      <option value="carrier_locked">Carrier Locked</option>
                    </select>
                  </div>
                  <div>
                    <label className="device-editor-label">Repairs History *</label>
                    <select value={repairHistory} onChange={(e) => setRepairHistory(e.target.value as any)} className="input-field">
                      <option value="never">Never Repaired (All OEM Stock)</option>
                      <option value="screen">Screen Replaced</option>
                      <option value="battery">Battery Replaced</option>
                      <option value="camera">Camera Replaced</option>
                      <option value="motherboard">Motherboard Repaired</option>
                      <option value="multiple">Multiple Repairs</option>
                    </select>
                  </div>
                </div>

                {repairHistory !== 'never' && (
                  <div>
                    <label className="device-editor-label">Repair Description</label>
                    <textarea
                      rows={2}
                      value={repairDescription}
                      onChange={(e) => setRepairDescription(e.target.value)}
                      className="input-field"
                      placeholder="Replacement parts source, quality grade, etc."
                    />
                  </div>
                )}

                <div>
                  <label className="device-editor-label">Cosmetic Condition Notes</label>
                  <textarea
                    rows={2}
                    value={cosmeticConditionDescription}
                    onChange={(e) => setCosmeticConditionDescription(e.target.value)}
                    className="input-field"
                    placeholder="e.g. Tiny hairline mark near charging port, screen & back flawless."
                  />
                </div>

                <div>
                  <div className="device-editor-qc-head">
                    <label className="device-editor-label" style={{ margin: 0 }}>Lab Quality Check Pass List ({qualityCheckStatus.length}/{QC_OPTIONS.length})</label>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        type="button"
                        className="btn-compact device-editor-qc-util"
                        onClick={() => setQualityCheckStatus([...QC_OPTIONS])}
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        className="btn-compact device-editor-qc-util"
                        onClick={() => setQualityCheckStatus([])}
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="device-editor-qc-grid">
                    {QC_OPTIONS.map(opt => {
                      const isChecked = qualityCheckStatus.includes(opt);
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => handleToggleQCOption(opt)}
                          className={`device-editor-qc-item btn-compact${isChecked ? ' is-checked' : ''}`}
                        >
                          {isChecked ? <CheckSquare size={14} /> : <Square size={14} />}
                          <span>{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="device-editor-label">Seller / Internal Notes</label>
                  <textarea
                    rows={2}
                    value={sellerNotes}
                    onChange={(e) => setSellerNotes(e.target.value)}
                    className="input-field"
                    placeholder="Internal acquisition notes, customer remarks, etc."
                  />
                </div>
              </div>
            )}

            {/* OPEN BOX */}
            {deviceType === 'open_box' && (
              <div className="device-editor-stack">
                <div className="device-editor-grid-3">
                  <div>
                    <label className="device-editor-label">Original Box Available *</label>
                    <select value={openBoxBoxAvailable ? 'y' : 'n'} onChange={(e) => setOpenBoxBoxAvailable(e.target.value === 'y')} className="input-field">
                      <option value="y">Yes (Box Included)</option>
                      <option value="n">No Box</option>
                    </select>
                  </div>
                  <div>
                    <label className="device-editor-label">Accessories Included *</label>
                    <select value={openBoxAccessoriesAvailable ? 'y' : 'n'} onChange={(e) => setOpenBoxAccessoriesAvailable(e.target.value === 'y')} className="input-field">
                      <option value="y">Yes (All OEM Accessories)</option>
                      <option value="n">No / Missing Items</option>
                    </select>
                  </div>
                  <div>
                    <label className="device-editor-label">Remaining Warranty</label>
                    <input type="text" value={openBoxWarrantyRemaining} onChange={(e) => setOpenBoxWarrantyRemaining(e.target.value)} className="input-field" placeholder="e.g. 11 Months" />
                  </div>
                </div>
                <div className="device-editor-grid-2">
                  <div>
                    <label className="device-editor-label">Activation Date</label>
                    <input type="date" value={openBoxActivationDate} onChange={(e) => setOpenBoxActivationDate(e.target.value)} className="input-field" />
                  </div>
                  <div>
                    <label className="device-editor-label">Reason for Open Box</label>
                    <input type="text" value={openBoxReason} onChange={(e) => setOpenBoxReason(e.target.value)} className="input-field" placeholder="e.g. Unboxed customer return within 24h" />
                  </div>
                </div>
              </div>
            )}

            {/* REFURBISHED */}
            {deviceType === 'refurbished' && (
              <div className="device-editor-stack">
                <div className="device-editor-grid-3">
                  <div>
                    <label className="device-editor-label">Refurbishment Grade *</label>
                    <select value={refurbishedGrade} onChange={(e) => setRefurbishedGrade(e.target.value)} className="input-field">
                      <option value="Like New (A+)">Like New (A+)</option>
                      <option value="Excellent (A)">Excellent (A)</option>
                      <option value="Good (B+)">Good (B+)</option>
                    </select>
                  </div>
                  <div>
                    <label className="device-editor-label">Refurbished Date</label>
                    <input type="date" value={refurbishedDate} onChange={(e) => setRefurbishedDate(e.target.value)} className="input-field" />
                  </div>
                  <div>
                    <label className="device-editor-label">Refurbished By</label>
                    <input type="text" value={refurbishedBy} onChange={(e) => setRefurbishedBy(e.target.value)} className="input-field" placeholder="SriSai Mobile Lab" />
                  </div>
                </div>
                <div className="device-editor-grid-2">
                  <div>
                    <label className="device-editor-label">Warranty Offered</label>
                    <input type="text" value={refurbishedWarrantyOffered} onChange={(e) => setRefurbishedWarrantyOffered(e.target.value)} className="input-field" placeholder="e.g. 6 Months Store Warranty" />
                  </div>
                  <div>
                    <label className="device-editor-label">Parts Replaced / Repaired</label>
                    <input type="text" value={refurbishedPartsReplaced} onChange={(e) => setRefurbishedPartsReplaced(e.target.value)} className="input-field" placeholder="e.g. Original Battery Replaced" />
                  </div>
                </div>
              </div>
            )}

            {/* DEMO UNIT */}
            {deviceType === 'demo_unit' && (
              <div className="device-editor-grid-2">
                <div>
                  <label className="device-editor-label">Store Usage Duration</label>
                  <input type="text" value={demoStoreUsageDuration} onChange={(e) => setDemoStoreUsageDuration(e.target.value)} className="input-field" placeholder="e.g. 3 Months" />
                </div>
                <div>
                  <label className="device-editor-label">Total Screen Usage Hours</label>
                  <input type="text" value={demoUsageHours} onChange={(e) => setDemoUsageHours(e.target.value)} className="input-field" placeholder="e.g. 120 Hours" />
                </div>
                <div>
                  <label className="device-editor-label">Physical Condition</label>
                  <input type="text" value={demoPhysicalCondition} onChange={(e) => setDemoPhysicalCondition(e.target.value)} className="input-field" placeholder="e.g. Flawless condition" />
                </div>
                <div>
                  <label className="device-editor-label">Warranty Status</label>
                  <input type="text" value={demoWarrantyStatus} onChange={(e) => setDemoWarrantyStatus(e.target.value)} className="input-field" placeholder="Warranty Expired" />
                </div>
              </div>
            )}
          </section>
        </form>

        {/* Sticky Footer Actions */}
        <footer className="device-editor-footer">
          <button
            type="button"
            onClick={onClose}
            className="premium-btn btn-secondary"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="device-editor-form"
            className="premium-btn btn-primary"
          >
            <Save size={16} />
            <span>{editingDevice ? 'Update Smartphone' : 'Add to Catalog'}</span>
          </button>
        </footer>
      </div>
    </div>
  );
};
