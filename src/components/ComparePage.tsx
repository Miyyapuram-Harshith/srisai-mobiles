import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { Device, DeviceType } from '../types';
import {
  analyzeDeviceMetrics,
  computeChampions,
  generateDeviceTakeaways,
  getDeviceConditionLabel,
  getShortConditionLabel,
  splitCameraOverview,
  hasRowDifference,
  ParsedDeviceMetrics,
} from '../utils/compareEngine';
import { checkPincodeServiceability, getEstimatedDateString, PincodeDetails } from '../utils/pincodeService';
import {
  GitCompare, Plus, X, ArrowLeftRight, Trophy, Share2, Printer,
  Trash2, ShoppingCart, MessageCircle, Search, Check, Cpu, Camera,
  Smartphone, ShieldCheck, IndianRupee, Truck, ChevronDown,
  ChevronUp, ChevronRight, SlidersHorizontal, HelpCircle, Columns, Layers, Zap
} from 'lucide-react';

interface SpecRowConfig {
  id: string;
  label: string;
  render: (d: Device, m: ParsedDeviceMetrics) => React.ReactNode;
  rawValue: (d: Device, m: ParsedDeviceMetrics) => string | number | boolean;
  bestWinnerId?: string | null;
  bestTag?: string;
}

interface SpecCategoryConfig {
  id: string;
  shortLabel: string;
  title: string;
  icon: React.ReactNode;
  rows: SpecRowConfig[];
}

export const ComparePage: React.FC = () => {
  const {
    devices,
    flashSales,
    comparisonList,
    addToCompare,
    removeFromCompare,
    clearCompare,
    setCompareDevices,
    swapCompareDevices,
    addToCart,
    navigateTo,
    showToast,
    storeSettings,
    whatsAppSettings,
    trackWhatsAppClick,
  } = useApp();

  // Minimal UI Controls
  const [differencesOnly, setDifferencesOnly] = useState(false);
  const [highlightWinners, setHighlightWinners] = useState(true);
  const [mobileViewMode, setMobileViewMode] = useState<'split' | 'scroll'>('split');
  const [mobileLeftIdx, setMobileLeftIdx] = useState(0);
  const [mobileRightIdx, setMobileRightIdx] = useState(1);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [activeCategory, setActiveCategory] = useState<string>('overview');
  const [showToolsPanel, setShowToolsPanel] = useState(false);
  const [showFaqSection, setShowFaqSection] = useState(false);
  const [selectedColors, setSelectedColors] = useState<Record<string, string>>({});
  const [expandedPillar, setExpandedPillar] = useState<string | null>(null);

  // Financing & Exchange Simulator
  const [emiTenure, setEmiTenure] = useState<3 | 6 | 9 | 12>(12);
  const [exchangeValue, setExchangeValue] = useState<number>(0);

  // Delivery Pincode Check
  const [pincode, setPincode] = useState<string>(() => {
    try {
      return localStorage.getItem('ssm_pincode') || '';
    } catch {
      return '';
    }
  });
  const [pincodeError, setPincodeError] = useState('');

  // Device Picker Modal
  const [pickerOpen, setPickerOpen] = useState(false);
  const [swapTargetIndex, setSwapTargetIndex] = useState<number | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerBrand, setPickerBrand] = useState<string>('ALL');
  const [pickerType, setPickerType] = useState<string>('ALL');

  // FAQ accordion item
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const urlHydratedRef = useRef(false);

  // Hydrate comparison devices from hash URL (?ids=...)
  useEffect(() => {
    const hash = window.location.hash || '';
    const queryIdx = hash.indexOf('?');
    if (queryIdx !== -1) {
      const params = new URLSearchParams(hash.slice(queryIdx + 1));
      const idsParam = params.get('ids');
      if (idsParam) {
        if (devices.length === 0) return;
        const validIds = idsParam
          .split(',')
          .map(s => s.trim())
          .filter(id => devices.some(d => d.id === id && d.status !== 'archived'))
          .slice(0, 4);
        if (validIds.length > 0) {
          setCompareDevices(validIds);
        }
      }
    }
    urlHydratedRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [devices.length]);

  const compareDevices = useMemo(() => {
    return comparisonList
      .map(id => devices.find(d => d.id === id && d.status !== 'archived'))
      .filter((d): d is Device => Boolean(d));
  }, [comparisonList, devices]);

  useEffect(() => {
    if (compareDevices.length <= 1) {
      setMobileLeftIdx(0);
      setMobileRightIdx(1);
    } else {
      if (mobileLeftIdx >= compareDevices.length) setMobileLeftIdx(0);
      if (mobileRightIdx >= compareDevices.length || mobileRightIdx === mobileLeftIdx) {
        setMobileRightIdx(mobileLeftIdx === 0 ? 1 : 0);
      }
    }
  }, [compareDevices.length, mobileLeftIdx, mobileRightIdx]);

  // Sync URL cleanly without triggering hashchange loops
  useEffect(() => {
    if (!urlHydratedRef.current) return;
    const base = '#compare';
    const nextHash =
      compareDevices.length > 0
        ? `${base}?ids=${compareDevices.map(d => encodeURIComponent(d.id)).join(',')}`
        : base;
    if (window.location.hash !== nextHash) {
      try {
        window.history.replaceState(null, '', nextHash);
      } catch {
        // ignore if restricted
      }
    }
  }, [compareDevices]);

  const metricsMap = useMemo(() => {
    const map: Record<string, ParsedDeviceMetrics> = {};
    compareDevices.forEach(d => {
      map[d.id] = analyzeDeviceMetrics(d, flashSales);
    });
    return map;
  }, [compareDevices, flashSales]);

  const champions = useMemo(() => computeChampions(compareDevices, metricsMap), [compareDevices, metricsMap]);

  const rowWinners = useMemo(() => {
    if (compareDevices.length < 2) return {};
    const list = compareDevices.map(d => ({ d, m: metricsMap[d.id] }));

    const getWinner = (
      scorer: (m: ParsedDeviceMetrics) => number,
      mode: 'max' | 'min',
      minValid = 0
    ): string | null => {
      const valid = list.filter(x => scorer(x.m) > minValid);
      if (valid.length < 2) return null;
      const values = valid.map(x => scorer(x.m));
      if (new Set(values).size <= 1) return null;
      const best = mode === 'max' ? Math.max(...values) : Math.min(...values);
      const winners = valid.filter(x => scorer(x.m) === best);
      return winners.length === 1 ? winners[0].d.id : null;
    };

    return {
      price: getWinner(m => m.effectivePrice, 'min', 0),
      discount: getWinner(m => m.discountPercent, 'max', 0),
      ram: getWinner(m => m.ramGb, 'max', 0),
      storage: getWinner(m => m.storageGb, 'max', 0),
      refreshRate: getWinner(m => m.refreshRateHz, 'max', 0),
      battery: getWinner(m => m.batteryMah, 'max', 0),
      charging: getWinner(m => m.chargingWatts, 'max', 0),
      camera: getWinner(m => m.mainCameraMp, 'max', 0),
      weight: getWinner(m => m.weightGrams, 'min', 0),
      overall: getWinner(m => m.scores.overall, 'max', 0),
    };
  }, [compareDevices, metricsMap]);

  const activeCatalog = useMemo(() => devices.filter(d => d.status !== 'archived'), [devices]);
  const availableBrands = useMemo(
    () => Array.from(new Set(activeCatalog.map(d => d.brand))).sort(),
    [activeCatalog]
  );

  const filteredPickerDevices = useMemo(() => {
    return activeCatalog.filter(d => {
      if (pickerBrand !== 'ALL' && d.brand !== pickerBrand) return false;
      if (pickerType !== 'ALL' && d.deviceType !== pickerType) return false;
      if (pickerSearch.trim()) {
        const q = pickerSearch.trim().toLowerCase();
        const hay = `${d.brand} ${d.modelName} ${d.variant} ${d.processor} ${d.ram} ${d.storage}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeCatalog, pickerBrand, pickerType, pickerSearch]);

  const popularMatchups = useMemo(() => {
    if (activeCatalog.length < 2) return [];
    const presets: { title: string; subtitle: string; badge: string; ids: string[] }[] = [];

    const byPriceDesc = [...activeCatalog].sort((a, b) => b.offerPrice - a.offerPrice);
    if (byPriceDesc.length >= 2) {
      presets.push({
        title: `${byPriceDesc[0].modelName} vs ${byPriceDesc[1].modelName}`,
        subtitle: 'Flagship Battle',
        badge: 'Top Picks',
        ids: [byPriceDesc[0].id, byPriceDesc[1].id],
      });
    }

    const byPopular = [...activeCatalog].sort((a, b) => (b.views || 0) - (a.views || 0));
    if (byPopular.length >= 2 && byPopular[0].id !== byPopular[1].id) {
      const candidate = [byPopular[0].id, byPopular[1].id];
      if (!presets.some(p => p.ids.join(',') === candidate.join(','))) {
        presets.push({
          title: `${byPopular[0].modelName} vs ${byPopular[1].modelName}`,
          subtitle: 'Most Viewed',
          badge: 'Trending',
          ids: candidate,
        });
      }
    }

    const brandNewOne = activeCatalog.find(d => d.deviceType === 'brand_new');
    const preOwnedOne = activeCatalog.find(d => d.deviceType === 'used' || d.deviceType === 'open_box' || d.deviceType === 'refurbished');
    if (brandNewOne && preOwnedOne && brandNewOne.id !== preOwnedOne.id) {
      presets.push({
        title: `${brandNewOne.modelName} vs ${preOwnedOne.modelName}`,
        subtitle: `New vs ${getShortConditionLabel(preOwnedOne)}`,
        badge: 'Value',
        ids: [brandNewOne.id, preOwnedOne.id],
      });
    }

    if (byPriceDesc.length >= 3) {
      presets.push({
        title: `3-Way: ${byPriceDesc.slice(0, 3).map(d => d.modelName).join(' · ')}`,
        subtitle: '3 Phones Side-by-Side',
        badge: '3-Way',
        ids: byPriceDesc.slice(0, 3).map(d => d.id),
      });
    }

    return presets.slice(0, 4);
  }, [activeCatalog]);

  // Dynamic SEO Metadata & JSON-LD Schema Injection
  useEffect(() => {
    const names = compareDevices.map(d => `${d.brand} ${d.modelName}`);
    const pageTitle =
      names.length >= 2
        ? `${names.join(' vs ')} — Compare Specs & Price | ${storeSettings.storeName}`
        : names.length === 1
        ? `Compare ${names[0]} | ${storeSettings.storeName}`
        : `Compare Smartphones Side-by-Side | ${storeSettings.storeName}`;

    const pageDesc =
      names.length >= 2
        ? `Compare ${names.join(' vs ')} price, EMI, RAM, processor, camera, battery & store warranty at ${storeSettings.storeName}, Jagtial.`
        : `Compare up to 4 new & certified pre-owned smartphones side-by-side at ${storeSettings.storeName}, Jagtial.`;

    document.title = pageTitle;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', pageDesc);
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', pageTitle);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', pageDesc);

    let schemaScript = document.getElementById('srisai-compare-schema');
    if (!schemaScript) {
      schemaScript = document.createElement('script');
      schemaScript.id = 'srisai-compare-schema';
      schemaScript.setAttribute('type', 'application/ld+json');
      document.head.appendChild(schemaScript);
    }

    const origin = window.location.origin || 'https://srisaimobiles.articlarity.com';
    const conditionToSchema = (t: DeviceType) => {
      if (t === 'brand_new') return 'https://schema.org/NewCondition';
      if (t === 'refurbished') return 'https://schema.org/RefurbishedCondition';
      return 'https://schema.org/UsedCondition';
    };

    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          '@id': `${origin}/#compare`,
          url: `${origin}/#compare`,
          name: pageTitle,
          description: pageDesc,
          isPartOf: { '@id': `${origin}/#website` },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
            { '@type': 'ListItem', position: 2, name: 'Compare Smartphones', item: `${origin}/#compare` },
          ],
        },
        ...(compareDevices.length > 0
          ? [
              {
                '@type': 'ItemList',
                name: names.join(' vs '),
                numberOfItems: compareDevices.length,
                itemListElement: compareDevices.map((d, idx) => {
                  const m = metricsMap[d.id];
                  return {
                    '@type': 'ListItem',
                    position: idx + 1,
                    item: {
                      '@type': 'Product',
                      name: `${d.brand} ${d.modelName} (${d.variant})`,
                      brand: { '@type': 'Brand', name: d.brand },
                      description: d.description,
                      image: d.images[0] || `${origin}/logo.jpg`,
                      url: `${origin}/#product/${d.id}`,
                      offers: {
                        '@type': 'Offer',
                        priceCurrency: 'INR',
                        price: m ? m.effectivePrice : d.offerPrice,
                        availability: d.stockCount > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
                        itemCondition: conditionToSchema(d.deviceType),
                      },
                    },
                  };
                }),
              },
            ]
          : []),
        {
          '@type': 'FAQPage',
          mainEntity: [
            {
              '@type': 'Question',
              name: 'How many smartphones can I compare at once on Sri Sai Mobiles?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Compare up to 4 smartphones side-by-side across pricing, EMI, specs, camera, battery, and condition details.',
              },
            },
            {
              '@type': 'Question',
              name: 'Can I compare Brand New phones with Certified Pre-Owned devices?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Yes. Compare Brand New Sealed phones with Pre-Owned, Open Box, or Refurbished phones including Battery Health, box/charger, and warranty.',
              },
            },
            {
              '@type': 'Question',
              name: 'Are No-Cost EMI and Exchange offers available on compared phones?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Yes. Use the EMI and Exchange bar to calculate monthly installments and net payable price after exchanging your old phone.',
              },
            },
          ],
        },
      ],
    };

    schemaScript.textContent = JSON.stringify(jsonLd);
    return () => {
      const existing = document.getElementById('srisai-compare-schema');
      if (existing) existing.remove();
    };
  }, [compareDevices, metricsMap, storeSettings.storeName]);

  const openPickerForSlot = (targetIdx: number | null) => {
    setSwapTargetIndex(targetIdx);
    setPickerSearch('');
    setPickerBrand('ALL');
    setPickerType('ALL');
    setPickerOpen(true);
  };

  const handleSelectPickerDevice = (device: Device) => {
    if (comparisonList.includes(device.id)) {
      showToast(`${device.modelName} is already added`, 'info');
      return;
    }

    if (swapTargetIndex !== null && swapTargetIndex >= 0 && swapTargetIndex < comparisonList.length) {
      const updated = [...comparisonList];
      updated[swapTargetIndex] = device.id;
      setCompareDevices(updated);
      showToast(`Swapped with ${device.brand} ${device.modelName}`, 'success');
    } else {
      const added = addToCompare(device.id);
      if (!added) {
        showToast('Max 4 phones allowed. Swap or remove one first.', 'error');
        return;
      }
      showToast(`Added ${device.brand} ${device.modelName}`, 'success');
    }
    setPickerOpen(false);
  };

  const handleShareComparison = async () => {
    const shareUrl = `${window.location.origin}/#compare?ids=${compareDevices.map(d => encodeURIComponent(d.id)).join(',')}`;
    const title = compareDevices.map(d => `${d.brand} ${d.modelName}`).join(' vs ');
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${title} | ${storeSettings.storeName}`,
          url: shareUrl,
        });
        return;
      }
    } catch {
      // ignore cancel and try clipboard
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Comparison link copied!', 'success');
    } catch {
      showToast('Copy link from address bar to share.', 'info');
    }
  };

  const handleWhatsAppCompareInquiry = (d: Device) => {
    trackWhatsAppClick('product', d.id);
    const m = metricsMap[d.id];
    const col = selectedColors[d.id] || d.colors?.[0] || 'Default';
    const countryCode = whatsAppSettings?.countryCode || '91';
    const number = whatsAppSettings?.salesNumber || storeSettings.whatsappNumber || '8688303048';
    const comparedNames = compareDevices.map(x => `${x.brand} ${x.modelName}`).join(' vs ');
    const msg = `Hi ${storeSettings.storeName}! Comparing ${comparedNames}. Interested in *${d.brand} ${d.modelName} (${d.variant}, ${col})* at ₹${(m?.effectivePrice || d.offerPrice).toLocaleString('en-IN')}. Is it in stock?`;
    window.open(`https://api.whatsapp.com/send?phone=${countryCode}${number}&text=${encodeURIComponent(msg)}`, '_blank');
  };

  const handleBuyDevice = (d: Device) => {
    if (d.stockCount === 0) return;
    const col = selectedColors[d.id] || d.colors?.[0] || 'Default';
    addToCart(d.id, col);
    navigateTo('cart');
  };

  const handleAddCart = (d: Device) => {
    if (d.stockCount === 0) return;
    const col = selectedColors[d.id] || d.colors?.[0] || 'Default';
    addToCart(d.id, col);
    showToast(`${d.modelName} (${col}) added to cart`, 'success');
  };

  const handlePincodeInput = (val: string) => {
    const clean = val.replace(/\D/g, '').slice(0, 6);
    setPincode(clean);
    if (clean.length === 6) {
      setPincodeError('');
      try {
        localStorage.setItem('ssm_pincode', clean);
      } catch {}
    } else if (clean.length > 0 && clean.length < 6) {
      setPincodeError('6 digits required');
    } else {
      setPincodeError('');
    }
  };

  const toggleSection = (id: string) => {
    setCollapsedSections(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const scrollToSection = (sectionId: string) => {
    setActiveCategory(sectionId);
    if (collapsedSections[sectionId]) {
      setCollapsedSections(prev => ({ ...prev, [sectionId]: false }));
    }
    const el = document.getElementById(`compare-sec-${sectionId}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Concise, high-signal spec categories
  const specCategories: SpecCategoryConfig[] = useMemo(() => {
    if (compareDevices.length === 0) return [];
    const hasAnyNonNew = compareDevices.some(d => d.deviceType !== 'brand_new');

    const categories: SpecCategoryConfig[] = [
      {
        id: 'pricing',
        shortLabel: 'Pricing',
        title: 'Pricing & EMI',
        icon: <IndianRupee size={16} style={{ color: 'var(--success)' }} />,
        rows: [
          {
            id: 'offerPrice',
            label: 'Price',
            bestWinnerId: rowWinners.price,
            bestTag: 'Lowest',
            rawValue: (_, m) => m.effectivePrice,
            render: (_, m) => (
              <div>
                <div className="compare-val-strong" style={{ color: m.hasActiveFlashDeal ? 'var(--error)' : 'var(--text-main)' }}>
                  ₹{m.effectivePrice.toLocaleString('en-IN')}
                </div>
                {m.originalPrice > m.effectivePrice && (
                  <div className="compare-val-sub" style={{ textDecoration: 'line-through' }}>
                    ₹{m.originalPrice.toLocaleString('en-IN')}
                  </div>
                )}
              </div>
            ),
          },
          {
            id: 'emiNet',
            label: exchangeValue > 0 ? 'Net / EMI' : `${emiTenure}M EMI`,
            rawValue: (_, m) => Math.max(0, m.effectivePrice - exchangeValue),
            render: (_, m) => {
              const net = Math.max(0, m.effectivePrice - exchangeValue);
              const emi = Math.round(net / emiTenure);
              return (
                <div>
                  {exchangeValue > 0 && (
                    <div className="compare-val-strong" style={{ color: 'var(--primary)' }}>
                      ₹{net.toLocaleString('en-IN')}
                    </div>
                  )}
                  <div className="compare-val-sub" style={{ color: 'var(--success)', fontWeight: 700 }}>
                    ₹{emi.toLocaleString('en-IN')}/mo
                  </div>
                </div>
              );
            },
          },
          {
            id: 'discount',
            label: 'Savings',
            bestWinnerId: rowWinners.discount,
            bestTag: 'Max Off',
            rawValue: (_, m) => m.discountPercent,
            render: (_, m) =>
              m.discountPercent > 0 ? (
                <span style={{ fontWeight: 700, color: 'var(--success)' }}>
                  {m.discountPercent}% OFF{m.hasActiveFlashDeal ? ' ⚡' : ''}
                </span>
              ) : (
                <span style={{ color: 'var(--text-muted)' }}>—</span>
              ),
          },
          {
            id: 'stock',
            label: 'Stock',
            rawValue: d => (d.stockCount > 0 ? 'In Stock' : 'Out of Stock'),
            render: d =>
              d.stockCount === 0 ? (
                <span className="badge badge-out">Sold Out</span>
              ) : d.stockCount <= 2 ? (
                <span className="badge badge-low-stock">{d.stockCount} Left</span>
              ) : (
                <span className="badge badge-stock">In Stock</span>
              ),
          },
        ],
      },
      {
        id: 'performance',
        shortLabel: 'Specs',
        title: 'Performance & Display',
        icon: <Cpu size={16} style={{ color: 'var(--primary)' }} />,
        rows: [
          {
            id: 'processor',
            label: 'Chipset',
            rawValue: d => d.specifications?.processor || d.processor || '—',
            render: d => <span style={{ fontWeight: 600 }}>{d.processor || d.specifications?.processor || '—'}</span>,
          },
          {
            id: 'ram',
            label: 'RAM',
            bestWinnerId: rowWinners.ram,
            bestTag: 'Most',
            rawValue: d => d.ram || d.specifications?.ram || '—',
            render: d => <span style={{ fontWeight: 700 }}>{d.ram || d.specifications?.ram || '—'}</span>,
          },
          {
            id: 'storage',
            label: 'Storage',
            bestWinnerId: rowWinners.storage,
            bestTag: 'Max',
            rawValue: d => d.storage || d.specifications?.storage || '—',
            render: d => <span style={{ fontWeight: 700 }}>{d.storage || d.specifications?.storage || '—'}</span>,
          },
          {
            id: 'displaySpecs',
            label: 'Display',
            rawValue: d => d.display || d.specifications?.display || '—',
            render: d => d.display || d.specifications?.display || '—',
          },
          {
            id: 'refreshRate',
            label: 'Refresh',
            bestWinnerId: rowWinners.refreshRate,
            bestTag: 'Smooth',
            rawValue: (_, m) => m.refreshRateHz,
            render: (_, m) => <span style={{ fontWeight: 700 }}>{m.refreshRateHz} Hz</span>,
          },
        ],
      },
      {
        id: 'camera',
        shortLabel: 'Camera',
        title: 'Camera & Battery',
        icon: <Camera size={16} style={{ color: 'var(--accent)' }} />,
        rows: [
          {
            id: 'rearCamera',
            label: 'Rear Cam',
            bestWinnerId: rowWinners.camera,
            bestTag: 'Top MP',
            rawValue: d => splitCameraOverview(d.cameras, d.specifications?.camera).rear,
            render: d => <span style={{ fontWeight: 600 }}>{splitCameraOverview(d.cameras, d.specifications?.camera).rear}</span>,
          },
          {
            id: 'frontCamera',
            label: 'Front Cam',
            rawValue: d => splitCameraOverview(d.cameras, d.specifications?.camera).front,
            render: d => splitCameraOverview(d.cameras, d.specifications?.camera).front,
          },
          {
            id: 'batteryCap',
            label: 'Battery',
            bestWinnerId: rowWinners.battery,
            bestTag: 'Largest',
            rawValue: d => d.battery || d.specifications?.battery || '—',
            render: d => <span style={{ fontWeight: 700 }}>{d.battery || d.specifications?.battery || '—'}</span>,
          },
          {
            id: 'charging',
            label: 'Charging',
            bestWinnerId: rowWinners.charging,
            bestTag: 'Fastest',
            rawValue: d => d.charging || d.specifications?.charging || '—',
            render: d => d.charging || d.specifications?.charging || '—',
          },
        ],
      },
      {
        id: 'design',
        shortLabel: 'Build',
        title: 'Build, Connectivity & Warranty',
        icon: <Smartphone size={16} style={{ color: '#8b5cf6' }} />,
        rows: [
          {
            id: 'weight',
            label: 'Weight',
            bestWinnerId: rowWinners.weight,
            bestTag: 'Lightest',
            rawValue: d => d.weight || d.specifications?.weight || '—',
            render: d => d.weight || d.specifications?.weight || '—',
          },
          {
            id: 'connectivity',
            label: 'Network',
            rawValue: d => d.specifications?.connectivity || '—',
            render: d => d.specifications?.connectivity || '—',
          },
          {
            id: 'colors',
            label: 'Colors',
            rawValue: d => (d.colors || []).join(', '),
            render: d => (
              <div className="compare-color-chips">
                {(d.colors || []).slice(0, 4).map(c => (
                  <span key={c} className="compare-color-chip">{c}</span>
                ))}
              </div>
            ),
          },
          {
            id: 'warranty',
            label: 'Warranty',
            rawValue: d => d.warranty || d.specifications?.warranty || '—',
            render: d => d.warranty || d.specifications?.warranty || '—',
          },
        ],
      },
    ];

    if (hasAnyNonNew) {
      categories.push({
        id: 'condition',
        shortLabel: 'Condition',
        title: 'Condition & Store Inspection',
        icon: <ShieldCheck size={16} style={{ color: 'var(--primary)' }} />,
        rows: [
          {
            id: 'deviceType',
            label: 'Type',
            rawValue: d => getDeviceConditionLabel(d),
            render: d => (
              <span style={{ fontWeight: 700, color: d.deviceType === 'brand_new' ? 'var(--success)' : 'var(--warning)' }}>
                {getDeviceConditionLabel(d)}
              </span>
            ),
          },
          {
            id: 'batteryHealth',
            label: 'Bat. Health',
            rawValue: d => (d.deviceType === 'brand_new' ? 100 : d.batteryHealth ?? 'N/A'),
            render: d =>
              d.deviceType === 'brand_new' ? (
                <span style={{ color: 'var(--success)', fontWeight: 700 }}>100%</span>
              ) : typeof d.batteryHealth === 'number' ? (
                <span style={{ color: d.batteryHealth >= 90 ? 'var(--success)' : 'var(--warning)', fontWeight: 800 }}>
                  {d.batteryHealth}%
                </span>
              ) : (
                'Verified'
              ),
          },
          {
            id: 'inboxKit',
            label: 'Box & Kit',
            rawValue: d => (d.deviceType === 'brand_new' ? 'Full Box' : `${d.boxAvailable ? 'Box' : ''}`),
            render: d => {
              if (d.deviceType === 'brand_new') return 'Sealed Box & Kit';
              if (d.deviceType === 'open_box') {
                return [d.openBoxBoxAvailable && 'Box', d.openBoxAccessoriesAvailable && 'Accessories']
                  .filter(Boolean)
                  .join(' · ') || 'Handset Only';
              }
              if (d.deviceType === 'used') {
                return [d.boxAvailable && 'Box', d.originalChargerAvailable && 'Charger', d.purchaseBillAvailable && 'Bill']
                  .filter(Boolean)
                  .join(' · ') || 'Tested Handset';
              }
              return 'Store Verified Kit';
            },
          },
          {
            id: 'inspection',
            label: 'Condition',
            rawValue: d => (d.deviceType === 'brand_new' ? 'Unopened' : d.repairHistory || 'Checked'),
            render: d => {
              if (d.deviceType === 'brand_new') return 'Sealed';
              if (d.deviceType === 'used') {
                return [
                  d.displayCondition && `Screen: ${d.displayCondition.replace(/_/g, ' ')}`,
                  d.repairHistory && `Repairs: ${d.repairHistory.replace(/_/g, ' ')}`,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'Lab Checked';
              }
              return d.refurbishedPartsReplaced || d.demoPhysicalCondition || 'Lab Verified';
            },
          },
        ],
      });
    }

    if (/^\d{6}$/.test(pincode)) {
      categories.push({
        id: 'delivery',
        shortLabel: 'Delivery',
        title: `Delivery (${pincode})`,
        icon: <Truck size={16} style={{ color: 'var(--primary)' }} />,
        rows: [
          {
            id: 'pincodeService',
            label: 'ETA & Fee',
            rawValue: (_, m) => checkPincodeServiceability(pincode, m.effectivePrice).deliveryCharge,
            render: (_, m) => {
              const res: PincodeDetails = checkPincodeServiceability(pincode, m.effectivePrice);
              return res.serviceable ? (
                <div>
                  <span style={{ color: 'var(--success)', fontWeight: 700 }}>
                    {res.deliveryCharge === 0 ? 'FREE' : `₹${res.deliveryCharge}`}
                  </span>
                  <span className="compare-val-sub" style={{ display: 'block' }}>
                    {getEstimatedDateString(res.estimatedDays)}
                  </span>
                </div>
              ) : (
                <span style={{ color: 'var(--error)' }}>Unserviceable</span>
              );
            },
          },
        ],
      });
    }

    return categories;
  }, [compareDevices, rowWinners, exchangeValue, emiTenure, pincode]);

  const mobilePairDevices = useMemo(() => {
    if (compareDevices.length <= 2) return compareDevices;
    const left = compareDevices[mobileLeftIdx] || compareDevices[0];
    const right = compareDevices[mobileRightIdx] || compareDevices[1];
    return left.id === right.id ? [left] : [left, right];
  }, [compareDevices, mobileLeftIdx, mobileRightIdx]);

  const navSectionItems = useMemo(() => {
    return [
      { id: 'overview', label: 'Scores' },
      ...specCategories.map(c => ({ id: c.id, label: c.shortLabel })),
    ];
  }, [specCategories]);

  const getVisibleRows = (rows: SpecRowConfig[], activeDevices: Device[]) => {
    if (!differencesOnly || activeDevices.length <= 1) return rows;
    return rows.filter(row =>
      hasRowDifference(activeDevices.map(d => row.rawValue(d, metricsMap[d.id])))
    );
  };

  const renderSpecCell = (row: SpecRowConfig, d: Device) => {
    const m = metricsMap[d.id];
    const isWin = highlightWinners && compareDevices.length > 1 && row.bestWinnerId === d.id;
    return (
      <td key={d.id} className={`compare-spec-cell ${isWin ? 'compare-cell-winner' : ''}`}>
        {row.render(d, m)}
        {isWin && row.bestTag && (
          <span className="compare-win-pill">
            <Trophy size={9} /> {row.bestTag}
          </span>
        )}
      </td>
    );
  };

  return (
    <article className="compare-page-root animate-fade" aria-label="Smartphone Comparison Studio">
      {/* Compact Breadcrumb + Slot Status */}
      <div className="compare-top-meta">
        <nav aria-label="Breadcrumb" className="compare-breadcrumb">
          <button type="button" onClick={() => navigateTo('home')} className="compare-crumb-link btn-compact">
            Home
          </button>
          <ChevronRight size={13} aria-hidden="true" />
          <span aria-current="page" style={{ color: 'var(--text-main)', fontWeight: 700 }}>
            Compare
          </span>
        </nav>
        <span className="compare-slot-pill">{compareDevices.length} / 4</span>
      </div>

      {/* Minimal Header & Controls */}
      <header className="glass-card compare-hero-header">
        <div className="compare-hero-top">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1 className="compare-main-h1">
              {compareDevices.length >= 2
                ? compareDevices.map(d => d.modelName).join(' vs ')
                : compareDevices.length === 1
                ? `Compare ${compareDevices[0].brand} ${compareDevices[0].modelName}`
                : 'Compare Smartphones'}
            </h1>
          </div>

          <div className="compare-hero-actions">
            {compareDevices.length < 4 && (
              <button
                type="button"
                onClick={() => openPickerForSlot(null)}
                className="premium-btn btn-primary compare-action-chip btn-compact"
              >
                <Plus size={14} />
                <span>Add</span>
              </button>
            )}
            {compareDevices.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleShareComparison}
                  className="premium-btn btn-secondary compare-action-chip btn-compact"
                  title="Share comparison link"
                  aria-label="Share comparison"
                >
                  <Share2 size={14} />
                  <span className="desktop-only">Share</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="premium-btn btn-secondary compare-action-chip btn-compact desktop-only-flex"
                  title="Print or save PDF"
                  aria-label="Print comparison"
                >
                  <Printer size={14} />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearCompare();
                    showToast('Comparison cleared', 'info');
                  }}
                  className="premium-btn btn-secondary compare-action-chip btn-compact"
                  style={{ color: 'var(--error)' }}
                  title="Clear comparison"
                  aria-label="Clear comparison"
                >
                  <Trash2 size={14} />
                  <span className="desktop-only">Clear</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Compact Toggles + Jump Pills */}
        {compareDevices.length > 0 && (
          <div className="compare-controls-deck">
            <div className="compare-toggles-group">
              <label className="compare-toggle-pill">
                <input
                  type="checkbox"
                  checked={differencesOnly}
                  onChange={e => setDifferencesOnly(e.target.checked)}
                />
                <SlidersHorizontal size={12} />
                <span>Diffs Only</span>
              </label>

              <label className="compare-toggle-pill">
                <input
                  type="checkbox"
                  checked={highlightWinners}
                  onChange={e => setHighlightWinners(e.target.checked)}
                />
                <Trophy size={12} />
                <span>Winners</span>
              </label>

              <button
                type="button"
                onClick={() => setShowToolsPanel(prev => !prev)}
                className={`compare-toggle-pill btn-compact ${showToolsPanel ? 'active-pill' : ''}`}
              >
                <IndianRupee size={12} />
                <span>EMI / Pincode</span>
              </button>

              {specCategories.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const allCollapsed = specCategories.every(c => collapsedSections[c.id]);
                    const next: Record<string, boolean> = {};
                    specCategories.forEach(c => {
                      next[c.id] = !allCollapsed;
                    });
                    setCollapsedSections(next);
                  }}
                  className="compare-toggle-pill btn-compact desktop-only-flex"
                >
                  <span>{specCategories.every(c => collapsedSections[c.id]) ? 'Expand All' : 'Collapse All'}</span>
                </button>
              )}

              {compareDevices.length > 2 && (
                <div className="mobile-only-flex compare-mode-switch" role="group" aria-label="Mobile layout mode">
                  <button
                    type="button"
                    onClick={() => setMobileViewMode('split')}
                    className={`btn-compact ${mobileViewMode === 'split' ? 'active' : ''}`}
                  >
                    <Columns size={12} /> 2-Up
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileViewMode('scroll')}
                    className={`btn-compact ${mobileViewMode === 'scroll' ? 'active' : ''}`}
                  >
                    <Layers size={12} /> All ({compareDevices.length})
                  </button>
                </div>
              )}
            </div>

            <div className="compare-jump-pills" role="navigation" aria-label="Jump to section">
              {navSectionItems.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className={`btn-compact compare-jump-pill ${activeCategory === item.id ? 'active' : ''}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* Collapsible Compact Tools Bar (EMI / Exchange / Pincode) */}
      {compareDevices.length > 0 && showToolsPanel && (
        <section className="glass-card compare-tools-panel animate-fade" aria-label="EMI, Exchange and Delivery Calculator">
          <div className="compare-tools-grid">
            <div className="compare-tool-block">
              <div className="compare-tool-title">EMI Tenure</div>
              <div className="compare-tenure-pills">
                {([3, 6, 9, 12] as const).map(mo => (
                  <button
                    key={mo}
                    type="button"
                    onClick={() => setEmiTenure(mo)}
                    className={`compare-tenure-btn btn-compact ${emiTenure === mo ? 'active' : ''}`}
                  >
                    {mo}M
                  </button>
                ))}
              </div>
            </div>

            <div className="compare-tool-block">
              <div className="compare-tool-row-between">
                <span className="compare-tool-title" style={{ marginBottom: 0 }}>Exchange Bonus</span>
                <strong style={{ color: 'var(--primary)', fontSize: '12px' }}>
                  {exchangeValue > 0 ? `- ₹${exchangeValue.toLocaleString('en-IN')}` : '₹0'}
                </strong>
              </div>
              <input
                type="range"
                min={0}
                max={50000}
                step={1000}
                value={exchangeValue}
                onChange={e => setExchangeValue(Number(e.target.value))}
                aria-label="Exchange value"
                style={{ width: '100%', accentColor: 'var(--primary)', cursor: 'pointer', marginTop: '6px' }}
              />
            </div>

            <div className="compare-tool-block">
              <div className="compare-tool-title">Delivery Pincode</div>
              <div className="compare-pincode-input-row">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pincode}
                  onChange={e => handlePincodeInput(e.target.value)}
                  placeholder="6-digit Pincode"
                  className="input-field"
                  aria-label="Pincode"
                  style={{ flex: 1, fontSize: '13px', minHeight: '38px', padding: '6px 10px' }}
                />
                {pincode && (
                  <button
                    type="button"
                    onClick={() => handlePincodeInput('')}
                    className="premium-btn btn-secondary btn-compact"
                    style={{ padding: '6px 10px', fontSize: '12px' }}
                  >
                    Clear
                  </button>
                )}
              </div>
              {pincodeError && <span style={{ fontSize: '11px', color: 'var(--error)' }}>{pincodeError}</span>}
            </div>
          </div>
        </section>
      )}

      {/* EMPTY OR SINGLE DEVICE PROMPT + POPULAR MATCHUPS */}
      {compareDevices.length < 2 && (
        <section className="glass-card compare-presets-section" aria-label="Quick Matchups">
          {compareDevices.length === 0 ? (
            <div className="compare-empty-banner">
              <div className="compare-empty-icon">
                <GitCompare size={26} />
              </div>
              <h2 style={{ fontSize: '17px', fontWeight: 800, margin: '6px 0 4px' }}>
                Select Phones to Compare
              </h2>
              <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: '0 auto 14px', maxWidth: '420px' }}>
                Compare up to 4 phones side-by-side or pick a matchup below.
              </p>
              <button
                type="button"
                onClick={() => openPickerForSlot(null)}
                className="premium-btn btn-primary"
                style={{ borderRadius: '20px', padding: '10px 20px', fontSize: '13px' }}
              >
                <Plus size={15} />
                <span>Add Smartphone</span>
              </button>
            </div>
          ) : (
            <div className="compare-single-notice">
              <img
                src={compareDevices[0].images[0] || '/logo.jpg'}
                alt={compareDevices[0].modelName}
                style={{ width: '40px', height: '40px', objectFit: 'contain', borderRadius: '8px', background: 'var(--bg-subtle)', padding: '3px' }}
              />
              <div style={{ flex: 1, minWidth: '140px' }}>
                <div style={{ fontSize: '13px', fontWeight: 800 }}>
                  {compareDevices[0].brand} {compareDevices[0].modelName}
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                  Add 1 more phone to start comparing
                </div>
              </div>
              <button
                type="button"
                onClick={() => openPickerForSlot(null)}
                className="premium-btn btn-primary btn-compact"
                style={{ borderRadius: '10px', fontSize: '12px', padding: '8px 14px' }}
              >
                <Plus size={14} />
                <span>Add 2nd</span>
              </button>
            </div>
          )}

          {popularMatchups.length > 0 && (
            <div style={{ marginTop: '18px' }}>
              <h3 className="compare-sub-heading">Popular Matchups</h3>
              <div className="compare-matchups-grid">
                {popularMatchups.map((m, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setCompareDevices(m.ids);
                      showToast(`Loaded ${m.badge}`, 'success');
                    }}
                    className="compare-matchup-card btn-compact"
                  >
                    <div className="compare-matchup-top">
                      <span className="compare-matchup-badge">{m.badge}</span>
                      <span className="compare-matchup-sub">{m.subtitle}</span>
                    </div>
                    <div className="compare-matchup-title">{m.title}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* MAIN COMPARISON WORKSPACE */}
      {compareDevices.length > 0 && (
        <>
          {/* MOBILE 2-UP SELECTOR (only when >2 devices on mobile split view) */}
          {compareDevices.length > 2 && mobileViewMode === 'split' && (
            <div className="mobile-only-flex compare-pair-switcher glass-card">
              <div className="compare-pair-select-wrap">
                <select
                  aria-label="Left comparison phone"
                  className="input-field"
                  value={mobileLeftIdx}
                  onChange={e => setMobileLeftIdx(Number(e.target.value))}
                >
                  {compareDevices.map((d, idx) => (
                    <option key={d.id} value={idx} disabled={idx === mobileRightIdx}>
                      {d.modelName}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                aria-label="Swap sides"
                className="compare-pair-swap-btn btn-compact"
                onClick={() => {
                  const prevL = mobileLeftIdx;
                  setMobileLeftIdx(mobileRightIdx);
                  setMobileRightIdx(prevL);
                }}
              >
                <ArrowLeftRight size={14} />
              </button>
              <div className="compare-pair-select-wrap">
                <select
                  aria-label="Right comparison phone"
                  className="input-field"
                  value={mobileRightIdx}
                  onChange={e => setMobileRightIdx(Number(e.target.value))}
                >
                  {compareDevices.map((d, idx) => (
                    <option key={d.id} value={idx} disabled={idx === mobileLeftIdx}>
                      {d.modelName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* COMPACT SIDE-BY-SIDE DEVICE CARDS */}
          <section
            aria-label="Compared Devices"
            className={`compare-cards-deck ${mobileViewMode === 'scroll' ? 'mode-scroll' : 'mode-split'}`}
            style={{ '--cols': Math.min(4, Math.max(compareDevices.length + (compareDevices.length < 4 ? 1 : 0), 2)) } as React.CSSProperties}
          >
            {compareDevices.map((d, idx) => {
              const m = metricsMap[d.id];
              const isOverallBest = rowWinners.overall === d.id && highlightWinners;
              const isMobileVisible =
                mobileViewMode === 'scroll' ||
                compareDevices.length <= 2 ||
                idx === mobileLeftIdx ||
                idx === mobileRightIdx;

              return (
                <div
                  key={d.id}
                  className={`glass-card compare-device-card ${isOverallBest ? 'is-overall-winner' : ''} ${!isMobileVisible ? 'compare-mobile-hidden' : ''}`}
                >
                  <div className="compare-card-top-ops">
                    <span className={`compare-score-chip ${isOverallBest ? 'winner' : ''}`} title="Overall Score">
                      {isOverallBest ? <Trophy size={10} /> : <Zap size={10} />}
                      <span>{m.scores.overall}</span>
                    </span>

                    <div className="compare-card-mini-actions">
                      {idx < compareDevices.length - 1 && (
                        <button
                          type="button"
                          onClick={() => swapCompareDevices(idx, idx + 1)}
                          aria-label={`Move ${d.modelName}`}
                          title="Move"
                          className="compare-mini-icon-btn btn-compact desktop-only-flex"
                        >
                          <ArrowLeftRight size={12} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openPickerForSlot(idx)}
                        aria-label={`Swap ${d.modelName}`}
                        title="Swap"
                        className="compare-mini-icon-btn btn-compact"
                      >
                        <Search size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeFromCompare(d.id)}
                        aria-label={`Remove ${d.modelName}`}
                        title="Remove"
                        className="compare-mini-icon-btn btn-compact danger"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>

                  <div onClick={() => navigateTo(`product/${d.id}`)} className="compare-card-link-area">
                    <div className="compare-card-img-wrap">
                      <img
                        src={d.images?.[0] || '/logo.jpg'}
                        alt={`${d.brand} ${d.modelName}`}
                        loading="lazy"
                      />
                      {m.hasActiveFlashDeal && (
                        <span className="badge badge-sale compare-flash-tag">-{m.flashDiscountPercent}%</span>
                      )}
                    </div>
                    <div className="compare-card-brand">{d.brand} · {getShortConditionLabel(d)}</div>
                    <h2 className="compare-card-title">{d.modelName}</h2>
                    <div className="compare-card-variant">{d.ram} · {d.storage}</div>
                  </div>

                  <div className="compare-card-price-box">
                    <span className="compare-card-price">₹{m.effectivePrice.toLocaleString('en-IN')}</span>
                    <span className="compare-card-emi">
                      EMI ₹{Math.round(Math.max(0, m.effectivePrice - exchangeValue) / emiTenure).toLocaleString('en-IN')}/mo
                    </span>
                  </div>

                  {d.colors && d.colors.length > 0 && (
                    <div className="compare-card-color-pick" role="radiogroup" aria-label={`Select color for ${d.modelName}`}>
                      {d.colors.map(col => {
                        const isActiveColor = (selectedColors[d.id] || d.colors[0]) === col;
                        return (
                          <button
                            key={col}
                            type="button"
                            role="radio"
                            aria-checked={isActiveColor}
                            onClick={() => setSelectedColors(prev => ({ ...prev, [d.id]: col }))}
                            className={`compare-color-pill-btn btn-compact ${isActiveColor ? 'active' : ''}`}
                            title={col}
                          >
                            {col}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="compare-card-cta-row">
                    <button
                      type="button"
                      onClick={() => handleAddCart(d)}
                      disabled={d.stockCount === 0}
                      className="premium-btn btn-secondary compare-btn-sq btn-compact"
                      aria-label={`Add ${d.modelName} to cart`}
                      title="Add to Cart"
                    >
                      <ShoppingCart size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleWhatsAppCompareInquiry(d)}
                      className="premium-btn btn-secondary compare-btn-sq btn-compact"
                      aria-label={`WhatsApp about ${d.modelName}`}
                      title="WhatsApp"
                      style={{ color: '#128C7E', borderColor: 'rgba(37, 211, 102, 0.35)' }}
                    >
                      <MessageCircle size={13} fill="#25D366" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBuyDevice(d)}
                      disabled={d.stockCount === 0}
                      className="premium-btn btn-primary btn-compact"
                      style={{ flex: 1, opacity: d.stockCount === 0 ? 0.5 : 1 }}
                    >
                      {d.stockCount === 0 ? 'Sold Out' : 'Buy'}
                    </button>
                  </div>
                </div>
              );
            })}

            {compareDevices.length < 4 && (
              <button
                type="button"
                onClick={() => openPickerForSlot(null)}
                className={`compare-add-slot-card ${compareDevices.length >= 2 ? 'desktop-only-flex' : ''}`}
              >
                <div className="compare-add-plus">
                  <Plus size={20} />
                </div>
                <span style={{ fontWeight: 700, fontSize: '13px', color: 'var(--text-main)' }}>Add Phone</span>
              </button>
            )}
          </section>

          {/* UNIFIED SCORE SUMMARY & KEY WINS (Compact on Mobile, Rich Grid on PC) */}
          {compareDevices.length >= 2 && (
            <section id="compare-sec-overview" className="glass-card compare-verdict-section" aria-label="Score Summary">
              {champions.length > 0 && (
                <div className="compare-champions-strip">
                  {champions.map(ch => {
                    const champDevice = compareDevices.find(d => d.id === ch.deviceId);
                    if (!champDevice) return null;
                    return (
                      <div key={ch.metric} className="compare-champion-pill">
                        <span className="compare-champion-tag">
                          <Trophy size={10} /> {ch.label}
                        </span>
                        <span className="compare-champion-model">{champDevice.modelName}</span>
                        <span className="compare-champion-val">{ch.valueText}</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Unified 5-Metric Compact Bar Card (Tap any metric for detail drivers) */}
              <div className="compare-pillars-unified">
                {[
                  {
                    key: 'performance',
                    label: 'Performance',
                    color: '#3b82f6',
                    detail: (d: Device) => `${d.ram} · ${d.storage} · ${(d.processor || '').split(' ')[0] || 'CPU'}`,
                  },
                  {
                    key: 'display',
                    label: 'Display',
                    color: '#06b6d4',
                    detail: (d: Device, m: ParsedDeviceMetrics) => `${m.refreshRateHz}Hz · ${(d.display || '').split(',')[0] || 'Panel'}`,
                  },
                  {
                    key: 'camera',
                    label: 'Camera',
                    color: '#f59e0b',
                    detail: (_d: Device, m: ParsedDeviceMetrics) => `${m.mainCameraMp > 0 ? `${m.mainCameraMp}MP Main` : 'Multi-Cam'}${m.frontCameraMp > 0 ? ` · ${m.frontCameraMp}MP Front` : ''}`,
                  },
                  {
                    key: 'battery',
                    label: 'Battery',
                    color: '#10b981',
                    detail: (_d: Device, m: ParsedDeviceMetrics) => `${m.batteryMah > 0 ? `${m.batteryMah}mAh` : 'Li-Ion'}${m.chargingWatts > 0 ? ` · ${m.chargingWatts}W` : ''}`,
                  },
                  {
                    key: 'value',
                    label: 'Value',
                    color: '#8b5cf6',
                    detail: (_d: Device, m: ParsedDeviceMetrics) => `₹${m.effectivePrice.toLocaleString('en-IN')}${m.discountPercent > 0 ? ` (${m.discountPercent}% OFF)` : ''}`,
                  },
                ].map(pillar => {
                  const maxScore = Math.max(
                    ...compareDevices.map(d => metricsMap[d.id].scores[pillar.key as keyof ParsedDeviceMetrics['scores']])
                  );
                  const isExpanded = expandedPillar === pillar.key;
                  return (
                    <div
                      key={pillar.key}
                      className={`compare-pillar-row ${isExpanded ? 'is-expanded' : ''}`}
                      onClick={() => setExpandedPillar(isExpanded ? null : pillar.key)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setExpandedPillar(isExpanded ? null : pillar.key);
                        }
                      }}
                      title="Tap to see metric breakdown"
                    >
                      <div className="compare-pillar-head-row">
                        <span className="compare-pillar-label">{pillar.label}</span>
                        <span className="compare-pillar-tap-hint">{isExpanded ? '−' : '+'}</span>
                      </div>
                      <div className="compare-pillar-bars">
                        {compareDevices.map(d => {
                          const score = metricsMap[d.id].scores[pillar.key as keyof ParsedDeviceMetrics['scores']];
                          const isTop = score === maxScore;
                          return (
                            <div key={d.id} className="compare-single-bar-item">
                              <div className="compare-single-bar-meta">
                                <span style={{ fontWeight: isTop ? 700 : 500, color: isTop ? 'var(--text-main)' : 'var(--text-muted)' }}>
                                  {d.modelName}
                                </span>
                                <strong style={{ color: isTop ? pillar.color : 'var(--text-muted)' }}>{score}</strong>
                              </div>
                              <div className="compare-bar-track">
                                <div
                                  className="compare-bar-fill"
                                  style={{ width: `${score}%`, backgroundColor: pillar.color, opacity: isTop ? 1 : 0.4 }}
                                />
                              </div>
                              {isExpanded && (
                                <div className="compare-pillar-detail-note">
                                  {pillar.detail(d, metricsMap[d.id])}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Concise Takeaways Chips */}
              <div className="compare-takeaways-grid">
                {compareDevices.map(d => {
                  const takeaways = generateDeviceTakeaways(d, compareDevices, metricsMap);
                  if (takeaways.length === 0) return null;
                  return (
                    <div key={d.id} className="compare-takeaway-card">
                      <div className="compare-takeaway-head">{d.modelName} Edges</div>
                      <div className="compare-takeaway-chips">
                        {takeaways.map((reason, i) => (
                          <span key={i} className="compare-takeaway-chip">
                            <Check size={11} style={{ color: 'var(--success)' }} /> {reason}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* STICKY COLUMN HEADER BAR ON MOBILE SPLIT VIEW (Eliminates repetitive labels inside rows) */}
          {mobileViewMode === 'split' && mobilePairDevices.length > 0 && (
            <div className={`mobile-only-block compare-mobile-sticky-head ${mobilePairDevices.length === 1 ? 'cols-1' : 'cols-2'}`}>
              {mobilePairDevices.map(d => {
                const isBest = rowWinners.overall === d.id && highlightWinners;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                    className="compare-mobile-sticky-col btn-compact"
                  >
                    <span className="compare-mobile-sticky-name">
                      {isBest ? '🏆 ' : ''}{d.modelName}
                    </span>
                    <span className="compare-mobile-sticky-price">
                      ₹{metricsMap[d.id].effectivePrice.toLocaleString('en-IN')}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* CATEGORIZED COMPARISON MATRIX */}
          <section aria-label="Technical Specifications" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {specCategories.map(cat => {
              const visibleDesktopRows = getVisibleRows(cat.rows, compareDevices);
              const visibleMobileRows = getVisibleRows(cat.rows, mobilePairDevices);
              if (differencesOnly && visibleDesktopRows.length === 0) return null;

              const isCollapsed = Boolean(collapsedSections[cat.id]);

              return (
                <div key={cat.id} id={`compare-sec-${cat.id}`} className="glass-card compare-category-block">
                  <button
                    type="button"
                    onClick={() => toggleSection(cat.id)}
                    className="compare-category-header btn-compact"
                    aria-expanded={!isCollapsed}
                  >
                    <div className="compare-category-title-wrap">
                      {cat.icon}
                      <h3 style={{ fontSize: '15px', fontWeight: 800, margin: 0 }}>{cat.title}</h3>
                    </div>
                    {isCollapsed ? <ChevronDown size={17} /> : <ChevronUp size={17} />}
                  </button>

                  {!isCollapsed && (
                    <>
                      {/* DESKTOP & ALL-COLUMNS SCROLL TABLE */}
                      <div className={`compare-table-wrap ${mobileViewMode === 'scroll' ? 'force-show-mobile' : 'desktop-only-block'}`}>
                        <table className="compare-matrix-table">
                          <thead>
                            <tr>
                              <th className="compare-sticky-col">Spec</th>
                              {compareDevices.map(d => (
                                <th key={d.id}>
                                  <div className="compare-th-model">{d.brand} {d.modelName}</div>
                                  <div className="compare-th-price">₹{metricsMap[d.id].effectivePrice.toLocaleString('en-IN')}</div>
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {visibleDesktopRows.map(row => (
                              <tr key={row.id}>
                                <th scope="row" className="compare-sticky-col compare-spec-label">
                                  {row.label}
                                </th>
                                {compareDevices.map(d => renderSpecCell(row, d))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* MOBILE 2-UP CLEAN SIDE-BY-SIDE VIEW */}
                      {mobileViewMode === 'split' && (
                        <div className="mobile-only-block compare-mobile-spec-list">
                          {visibleMobileRows.map(row => (
                            <div key={row.id} className="compare-mobile-spec-row">
                              <div className="compare-mobile-spec-label">{row.label}</div>
                              <div className={`compare-mobile-spec-grid ${mobilePairDevices.length === 1 ? 'cols-1' : 'cols-2'}`}>
                                {mobilePairDevices.map(d => {
                                  const m = metricsMap[d.id];
                                  const isWin = highlightWinners && compareDevices.length > 1 && row.bestWinnerId === d.id;
                                  return (
                                    <div key={d.id} className={`compare-mobile-cell ${isWin ? 'compare-cell-winner' : ''}`}>
                                      <div>{row.render(d, m)}</div>
                                      {isWin && row.bestTag && (
                                        <span className="compare-win-pill" style={{ marginTop: '4px' }}>
                                          <Trophy size={9} /> {row.bestTag}
                                        </span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </section>
        </>
      )}

      {/* COLLAPSIBLE FAQ + CLEAN STORE LINKS */}
      <section className="glass-card compare-faq-section" aria-label="Comparison FAQ">
        <button
          type="button"
          onClick={() => setShowFaqSection(prev => !prev)}
          className="compare-category-header btn-compact"
          aria-expanded={showFaqSection}
        >
          <div className="compare-category-title-wrap">
            <HelpCircle size={17} style={{ color: 'var(--primary)' }} />
            <h2 style={{ fontSize: '15px', fontWeight: 800, margin: 0 }}>Compare FAQ &amp; Store Links</h2>
          </div>
          {showFaqSection ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
        </button>

        {showFaqSection && (
          <div className="compare-faq-list animate-fade" style={{ marginTop: '12px' }}>
            {[
              {
                q: 'How are comparison scores calculated?',
                a: 'Scores are calculated directly from RAM, storage, processor tier, display refresh rate, camera MP, battery mAh, charging wattage, and live store discount.',
              },
              {
                q: 'Can I compare New phones with Pre-Owned phones?',
                a: 'Yes. Selecting any Pre-Owned, Open Box, or Refurbished phone adds Battery Health %, box/accessories, and store inspection rows.',
              },
              {
                q: 'Are EMI & Exchange valid in Jagtial?',
                a: `Yes, available online and at ${storeSettings.storeName}, ${storeSettings.storeAddress}.`,
              },
            ].map((faq, idx) => (
              <div key={idx} className="compare-faq-item">
                <button
                  type="button"
                  onClick={() => setOpenFaqIdx(openFaqIdx === idx ? null : idx)}
                  className="compare-faq-q btn-compact"
                  aria-expanded={openFaqIdx === idx}
                >
                  <span>{faq.q}</span>
                  {openFaqIdx === idx ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
                {openFaqIdx === idx && <p className="compare-faq-a">{faq.a}</p>}
              </div>
            ))}
          </div>
        )}

        <div className="compare-internal-links">
          <button type="button" onClick={() => navigateTo('home')} className="compare-link-pill btn-compact">
            All Smartphones
          </button>
          <button type="button" onClick={() => navigateTo('filter/deviceType/used')} className="compare-link-pill btn-compact">
            Pre-Owned
          </button>
          <button type="button" onClick={() => navigateTo('accessories')} className="compare-link-pill btn-compact">
            Accessories
          </button>
          <button type="button" onClick={() => navigateTo('contact')} className="compare-link-pill btn-compact">
            Contact Store
          </button>
        </div>
      </section>

      {/* DEVICE PICKER MODAL */}
      {pickerOpen && (
        <div
          className="compare-picker-backdrop animate-fade"
          onClick={() => setPickerOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Select smartphone to compare"
        >
          <div className="glass compare-picker-modal animate-slide" onClick={e => e.stopPropagation()}>
            <div className="compare-picker-header">
              <div>
                <h2 style={{ fontSize: '17px', fontWeight: 800, margin: 0 }}>
                  {swapTargetIndex !== null ? 'Swap Phone' : 'Add Phone'}
                </h2>
                <p style={{ fontSize: '11.5px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  {comparisonList.length}/4 selected
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="Close picker"
                className="compare-mini-icon-btn btn-compact"
                style={{ width: '34px', height: '34px' }}
              >
                <X size={17} />
              </button>
            </div>

            <div className="compare-picker-filters">
              <div style={{ position: 'relative' }}>
                <Search size={14} style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  autoFocus
                  value={pickerSearch}
                  onChange={e => setPickerSearch(e.target.value)}
                  placeholder="Search model, brand, RAM..."
                  className="input-field"
                  style={{ width: '100%', paddingLeft: '34px', fontSize: '13px' }}
                />
              </div>

              <div className="compare-picker-selects">
                <select
                  value={pickerBrand}
                  onChange={e => setPickerBrand(e.target.value)}
                  className="input-field"
                  aria-label="Brand filter"
                >
                  <option value="ALL">All Brands</option>
                  {availableBrands.map(b => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>

                <select
                  value={pickerType}
                  onChange={e => setPickerType(e.target.value)}
                  className="input-field"
                  aria-label="Condition filter"
                >
                  <option value="ALL">All Conditions</option>
                  <option value="brand_new">Brand New</option>
                  <option value="used">Pre-Owned</option>
                  <option value="open_box">Open Box</option>
                  <option value="refurbished">Refurbished</option>
                  <option value="demo_unit">Demo Unit</option>
                </select>
              </div>
            </div>

            <div className="compare-picker-list">
              {filteredPickerDevices.length === 0 ? (
                <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
                  No phones found.
                </div>
              ) : (
                filteredPickerDevices.map(d => {
                  const alreadyIn = comparisonList.includes(d.id);
                  const m = analyzeDeviceMetrics(d, flashSales);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      disabled={alreadyIn}
                      onClick={() => handleSelectPickerDevice(d)}
                      className={`compare-picker-item btn-compact ${alreadyIn ? 'is-selected' : ''}`}
                    >
                      <img
                        src={d.images?.[0] || '/logo.jpg'}
                        alt={d.modelName}
                        style={{ width: '46px', height: '46px', objectFit: 'contain', borderRadius: '8px', background: 'var(--bg-subtle)', padding: '3px', flexShrink: 0 }}
                      />
                      <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                        <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)' }}>
                          {d.brand} · {getShortConditionLabel(d)}
                        </div>
                        <div style={{ fontSize: '13.5px', fontWeight: 800, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {d.modelName} ({d.variant})
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {d.ram} · {d.storage}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{ fontSize: '13.5px', fontWeight: 900, color: 'var(--primary)' }}>
                          ₹{m.effectivePrice.toLocaleString('en-IN')}
                        </div>
                        <span style={{ fontSize: '10.5px', fontWeight: 700, color: alreadyIn ? 'var(--success)' : 'var(--text-muted)' }}>
                          {alreadyIn ? '✓ Added' : '+ Select'}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </article>
  );
};

export default ComparePage;
