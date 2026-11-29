import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { Device, DeviceType } from '../types';
import {
  analyzeDeviceMetrics,
  computeChampions,
  generateDeviceTakeaways,
  getDeviceConditionLabel,
  hasRowDifference,
  ParsedDeviceMetrics,
} from '../utils/compareEngine';
import { checkPincodeServiceability, getEstimatedDateString, PincodeDetails } from '../utils/pincodeService';
import {
  GitCompare, Plus, X, ArrowLeftRight, Trophy, Sparkles, Share2, Printer,
  Trash2, ShoppingCart, MessageCircle, Search, Check, Cpu, Monitor, Camera,
  BatteryCharging, Smartphone, ShieldCheck, IndianRupee, Truck, ChevronDown,
  ChevronUp, ChevronRight, ArrowLeft, Eye, Award, Zap, SlidersHorizontal,
  Heart, HelpCircle, Columns, Layers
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
    wishlist,
    toggleWishlist,
    navigateTo,
    showToast,
    storeSettings,
    whatsAppSettings,
    trackWhatsAppClick,
  } = useApp();

  // Interactive UI controls
  const [differencesOnly, setDifferencesOnly] = useState(false);
  const [highlightWinners, setHighlightWinners] = useState(true);
  const [mobileViewMode, setMobileViewMode] = useState<'split' | 'scroll'>('split');
  const [mobileLeftIdx, setMobileLeftIdx] = useState(0);
  const [mobileRightIdx, setMobileRightIdx] = useState(1);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [activeCategory, setActiveCategory] = useState<string>('overview');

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

  // FAQ accordion state
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const urlHydratedRef = useRef(false);

  // Hydrate comparison devices from hash URL (?ids=...) if present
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
    // Run only when devices catalog becomes ready or route mounts with params
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [devices.length]);

  // Keep ordered compare devices matching comparisonList sequence
  const compareDevices = useMemo(() => {
    return comparisonList
      .map(id => devices.find(d => d.id === id && d.status !== 'archived'))
      .filter((d): d is Device => Boolean(d));
  }, [comparisonList, devices]);

  // Keep mobile 2-up indices in bounds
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

  // Metrics, champions, takeaways
  const metricsMap = useMemo(() => {
    const map: Record<string, ParsedDeviceMetrics> = {};
    compareDevices.forEach(d => {
      map[d.id] = analyzeDeviceMetrics(d, flashSales);
    });
    return map;
  }, [compareDevices, flashSales]);

  const champions = useMemo(() => computeChampions(compareDevices, metricsMap), [compareDevices, metricsMap]);

  // Winner lookup by specific row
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

  // Active catalog devices for picker & presets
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

  // Generate Popular Matchups dynamically from real inventory
  const popularMatchups = useMemo(() => {
    if (activeCatalog.length < 2) return [];
    const presets: { title: string; subtitle: string; badge: string; ids: string[] }[] = [];

    const byPriceDesc = [...activeCatalog].sort((a, b) => b.offerPrice - a.offerPrice);
    if (byPriceDesc.length >= 2) {
      presets.push({
        title: `${byPriceDesc[0].brand} ${byPriceDesc[0].modelName} vs ${byPriceDesc[1].brand} ${byPriceDesc[1].modelName}`,
        subtitle: 'Flagship Head-to-Head Showdown',
        badge: 'Flagship Battle',
        ids: [byPriceDesc[0].id, byPriceDesc[1].id],
      });
    }

    const byPopular = [...activeCatalog].sort((a, b) => (b.views || 0) - (a.views || 0));
    if (byPopular.length >= 2 && byPopular[0].id !== byPopular[1].id) {
      const candidate = [byPopular[0].id, byPopular[1].id];
      if (!presets.some(p => p.ids.join(',') === candidate.join(','))) {
        presets.push({
          title: `${byPopular[0].brand} ${byPopular[0].modelName} vs ${byPopular[1].brand} ${byPopular[1].modelName}`,
          subtitle: 'Most Viewed Smartphones at Sri Sai Mobiles',
          badge: 'Trending',
          ids: candidate,
        });
      }
    }

    const brandNewOne = activeCatalog.find(d => d.deviceType === 'brand_new');
    const preOwnedOne = activeCatalog.find(d => d.deviceType === 'used' || d.deviceType === 'open_box' || d.deviceType === 'refurbished');
    if (brandNewOne && preOwnedOne && brandNewOne.id !== preOwnedOne.id) {
      presets.push({
        title: `${brandNewOne.modelName} (New) vs ${preOwnedOne.modelName} (${getDeviceConditionLabel(preOwnedOne)})`,
        subtitle: 'Compare Brand New vs Store-Certified Value',
        badge: 'Smart Saver',
        ids: [brandNewOne.id, preOwnedOne.id],
      });
    }

    if (byPriceDesc.length >= 3) {
      presets.push({
        title: `3-Way Arena: Top ${Math.min(3, byPriceDesc.length)} Devices`,
        subtitle: byPriceDesc.slice(0, 3).map(d => d.modelName).join(' vs '),
        badge: '3-Way Compare',
        ids: byPriceDesc.slice(0, 3).map(d => d.id),
      });
    }

    return presets.slice(0, 4);
  }, [activeCatalog]);

  // Dynamic SEO Metadata & JSON-LD Schema Injection (FAQPage + ItemList + BreadcrumbList + WebPage)
  useEffect(() => {
    const names = compareDevices.map(d => `${d.brand} ${d.modelName}`);
    const pageTitle =
      names.length >= 2
        ? `${names.join(' vs ')} — Full Specs & Price Comparison | ${storeSettings.storeName}`
        : names.length === 1
        ? `Compare ${names[0]} with Other Smartphones | ${storeSettings.storeName}`
        : `Compare Smartphones Side-by-Side (Specs, Camera, Battery, Price) | ${storeSettings.storeName}`;

    const pageDesc =
      names.length >= 2
        ? `Detailed side-by-side comparison of ${names.join(' vs ')} at ${storeSettings.storeName} Jagtial. Compare price, EMI, RAM, processor, camera, battery, charging & condition warranty.`
        : `Compare up to 4 new and certified pre-owned smartphones side-by-side at ${storeSettings.storeName} Jagtial. Compare specs, EMI, battery health, cameras & live store offers.`;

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
                text: 'You can compare up to 4 smartphones side-by-side across pricing, EMI, processor, RAM, storage, display, camera, battery charging, and verified store condition details.',
              },
            },
            {
              '@type': 'Question',
              name: 'Can I compare Brand New Sealed phones with Certified Pre-Owned devices?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Yes. Sri Sai Mobiles lets you compare Brand New Sealed phones side-by-side with Certified Pre-Owned, Open Box, and Refurbished phones including Battery Health percentage, box/charger availability, and condition grade.',
              },
            },
            {
              '@type': 'Question',
              name: 'Are No-Cost EMI and Exchange offers available on compared phones?',
              acceptedAnswer: {
                '@type': 'Answer',
                text: 'Yes. Use the interactive EMI and Exchange simulator on the compare page to estimate monthly installments and net payable price after exchanging your current smartphone in Jagtial.',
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

  // Handlers
  const openPickerForSlot = (targetIdx: number | null) => {
    setSwapTargetIndex(targetIdx);
    setPickerSearch('');
    setPickerBrand('ALL');
    setPickerType('ALL');
    setPickerOpen(true);
  };

  const handleSelectPickerDevice = (device: Device) => {
    if (comparisonList.includes(device.id)) {
      showToast(`${device.brand} ${device.modelName} is already in your comparison`, 'info');
      return;
    }

    if (swapTargetIndex !== null && swapTargetIndex >= 0 && swapTargetIndex < comparisonList.length) {
      const updated = [...comparisonList];
      updated[swapTargetIndex] = device.id;
      setCompareDevices(updated);
      showToast(`Swapped slot with ${device.brand} ${device.modelName}`, 'success');
    } else {
      const added = addToCompare(device.id);
      if (!added) {
        showToast('Maximum 4 devices can be compared. Remove or swap one slot.', 'error');
        return;
      }
      showToast(`Added ${device.brand} ${device.modelName} to comparison`, 'success');
    }
    setPickerOpen(false);
  };

  const handleShareComparison = async () => {
    const shareUrl = `${window.location.origin}/#compare?ids=${compareDevices.map(d => encodeURIComponent(d.id)).join(',')}`;
    const title = compareDevices.map(d => `${d.brand} ${d.modelName}`).join(' vs ');
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${title} Comparison | ${storeSettings.storeName}`,
          text: `Compare ${title} specs, EMI & prices at ${storeSettings.storeName}`,
          url: shareUrl,
        });
        return;
      }
    } catch {
      // fall through to clipboard
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Shareable comparison link copied to clipboard!', 'success');
    } catch {
      showToast('Copy URL from browser address bar to share.', 'info');
    }
  };

  const handleWhatsAppCompareInquiry = (d: Device) => {
    trackWhatsAppClick('product', d.id);
    const m = metricsMap[d.id];
    const countryCode = whatsAppSettings?.countryCode || '91';
    const number = whatsAppSettings?.salesNumber || storeSettings.whatsappNumber || '8688303048';
    const comparedNames = compareDevices.map(x => `${x.brand} ${x.modelName}`).join(' vs ');
    const msg = `Hi ${storeSettings.storeName}! I am comparing ${comparedNames} on your website and I'm interested in *${d.brand} ${d.modelName} (${d.variant})* priced at ₹${(m?.effectivePrice || d.offerPrice).toLocaleString('en-IN')}. Is it available for pickup/delivery?`;
    window.open(`https://api.whatsapp.com/send?phone=${countryCode}${number}&text=${encodeURIComponent(msg)}`, '_blank');
  };

  const handleBuyDevice = (d: Device) => {
    if (d.stockCount === 0) return;
    const defaultColor = d.colors?.[0] || 'Default';
    addToCart(d.id, defaultColor);
    navigateTo('cart');
  };

  const handleAddCart = (d: Device) => {
    if (d.stockCount === 0) return;
    const defaultColor = d.colors?.[0] || 'Default';
    addToCart(d.id, defaultColor);
    showToast(`${d.brand} ${d.modelName} (${defaultColor}) added to cart`, 'success');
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
      setPincodeError('Enter 6-digit Indian pincode');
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
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Build categorized comparison rows
  const specCategories: SpecCategoryConfig[] = useMemo(() => {
    if (compareDevices.length === 0) return [];

    const hasAnyNonNew = compareDevices.some(d => d.deviceType !== 'brand_new');

    const categories: SpecCategoryConfig[] = [
      {
        id: 'pricing',
        title: 'Pricing, Flash Deals & Financing',
        icon: <IndianRupee size={17} style={{ color: 'var(--success)' }} />,
        rows: [
          {
            id: 'offerPrice',
            label: 'Effective Store Price',
            bestWinnerId: rowWinners.price,
            bestTag: 'Best Price',
            rawValue: (_, m) => m.effectivePrice,
            render: (_, m) => (
              <div>
                <div style={{ fontSize: '16px', fontWeight: 900, color: m.hasActiveFlashDeal ? 'var(--error)' : 'var(--text-main)' }}>
                  ₹{m.effectivePrice.toLocaleString('en-IN')}
                </div>
                {m.originalPrice > m.effectivePrice && (
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', textDecoration: 'line-through' }}>
                    MRP ₹{m.originalPrice.toLocaleString('en-IN')}
                  </div>
                )}
              </div>
            ),
          },
          {
            id: 'netAfterExchange',
            label: exchangeValue > 0 ? `Net Price (After ₹${exchangeValue.toLocaleString('en-IN')} Exchange)` : `Est. ${emiTenure}-Mo No-Cost EMI`,
            rawValue: (_, m) => Math.max(0, m.effectivePrice - exchangeValue),
            render: (_, m) => {
              const net = Math.max(0, m.effectivePrice - exchangeValue);
              const emi = Math.round(net / emiTenure);
              return (
                <div>
                  {exchangeValue > 0 && (
                    <div style={{ fontWeight: 800, color: 'var(--primary)', fontSize: '14px' }}>
                      ₹{net.toLocaleString('en-IN')}
                    </div>
                  )}
                  <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--success)' }}>
                    ₹{emi.toLocaleString('en-IN')}/mo × {emiTenure} mos
                  </div>
                </div>
              );
            },
          },
          {
            id: 'discount',
            label: 'Total Savings / Discount',
            bestWinnerId: rowWinners.discount,
            bestTag: 'Highest Off',
            rawValue: (_, m) => m.discountPercent,
            render: (_, m) =>
              m.discountPercent > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  <span style={{ fontWeight: 800, color: 'var(--success)' }}>
                    {m.discountPercent}% OFF (Save ₹{(m.originalPrice - m.effectivePrice).toLocaleString('en-IN')})
                  </span>
                  {m.hasActiveFlashDeal && (
                    <span className="badge badge-sale" style={{ width: 'fit-content', fontSize: '10px' }}>
                      ⚡ Flash Deal
                    </span>
                  )}
                </div>
              ) : (
                <span style={{ color: 'var(--text-muted)' }}>Standard MRP</span>
              ),
          },
          {
            id: 'stock',
            label: 'Availability',
            rawValue: d => (d.stockCount > 0 ? 'In Stock' : 'Out of Stock'),
            render: d =>
              d.stockCount === 0 ? (
                <span className="badge badge-out">Out of Stock</span>
              ) : d.stockCount <= 2 ? (
                <span className="badge badge-low-stock">Only {d.stockCount} Left</span>
              ) : (
                <span className="badge badge-stock">In Stock ({d.stockCount})</span>
              ),
          },
        ],
      },
      {
        id: 'performance',
        title: 'Performance, Memory & Storage',
        icon: <Cpu size={17} style={{ color: 'var(--primary)' }} />,
        rows: [
          {
            id: 'processor',
            label: 'Processor / Chipset',
            rawValue: d => d.specifications?.processor || d.processor || '—',
            render: d => (
              <span style={{ fontWeight: 600 }}>{d.specifications?.processor || d.processor || '—'}</span>
            ),
          },
          {
            id: 'ram',
            label: 'RAM Memory',
            bestWinnerId: rowWinners.ram,
            bestTag: 'Most RAM',
            rawValue: d => d.specifications?.ram || d.ram || '—',
            render: d => <span style={{ fontWeight: 700 }}>{d.specifications?.ram || d.ram || '—'}</span>,
          },
          {
            id: 'storage',
            label: 'Internal Storage',
            bestWinnerId: rowWinners.storage,
            bestTag: 'Largest Storage',
            rawValue: d => d.specifications?.storage || d.storage || '—',
            render: d => <span style={{ fontWeight: 700 }}>{d.specifications?.storage || d.storage || '—'}</span>,
          },
          {
            id: 'variant',
            label: 'Selected Model Variant',
            rawValue: d => d.variant || '—',
            render: d => d.variant || '—',
          },
        ],
      },
      {
        id: 'display',
        title: 'Display & Visual Experience',
        icon: <Monitor size={17} style={{ color: 'var(--info)' }} />,
        rows: [
          {
            id: 'displaySpecs',
            label: 'Panel & Resolution',
            rawValue: d => d.specifications?.display || d.display || '—',
            render: d => d.specifications?.display || d.display || '—',
          },
          {
            id: 'refreshRate',
            label: 'Refresh Rate',
            bestWinnerId: rowWinners.refreshRate,
            bestTag: 'Smoothest',
            rawValue: (_, m) => m.refreshRateHz,
            render: (_, m) => (
              <span style={{ fontWeight: 700 }}>{m.refreshRateHz ? `${m.refreshRateHz} Hz` : 'Standard 60 Hz'}</span>
            ),
          },
        ],
      },
      {
        id: 'camera',
        title: 'Camera System & Photography',
        icon: <Camera size={17} style={{ color: 'var(--accent)' }} />,
        rows: [
          {
            id: 'cameraSummary',
            label: 'Camera Setup Overview',
            bestWinnerId: rowWinners.camera,
            bestTag: 'Highest MP',
            rawValue: d => d.cameras || '—',
            render: d => <span style={{ fontWeight: 600 }}>{d.cameras || '—'}</span>,
          },
          {
            id: 'cameraDetailed',
            label: 'Detailed Sensor Specs',
            rawValue: d => d.specifications?.camera || d.cameras || '—',
            render: d => d.specifications?.camera || d.cameras || '—',
          },
        ],
      },
      {
        id: 'battery',
        title: 'Battery Capacity & Charging Tech',
        icon: <BatteryCharging size={17} style={{ color: 'var(--success)' }} />,
        rows: [
          {
            id: 'batteryCap',
            label: 'Battery Capacity',
            bestWinnerId: rowWinners.battery,
            bestTag: 'Largest Battery',
            rawValue: d => d.specifications?.battery || d.battery || '—',
            render: d => <span style={{ fontWeight: 700 }}>{d.specifications?.battery || d.battery || '—'}</span>,
          },
          {
            id: 'charging',
            label: 'Fast & Wireless Charging',
            bestWinnerId: rowWinners.charging,
            bestTag: 'Fastest Charge',
            rawValue: d => d.specifications?.charging || d.charging || '—',
            render: d => d.specifications?.charging || d.charging || '—',
          },
        ],
      },
      {
        id: 'design',
        title: 'Design, Weight, Colors & Connectivity',
        icon: <Smartphone size={17} style={{ color: '#8b5cf6' }} />,
        rows: [
          {
            id: 'weight',
            label: 'Body Weight',
            bestWinnerId: rowWinners.weight,
            bestTag: 'Lightest',
            rawValue: d => d.specifications?.weight || d.weight || '—',
            render: d => d.specifications?.weight || d.weight || '—',
          },
          {
            id: 'connectivity',
            label: 'Connectivity & Ports',
            rawValue: d => d.specifications?.connectivity || '—',
            render: d => d.specifications?.connectivity || '—',
          },
          {
            id: 'colors',
            label: 'Available Finishes',
            rawValue: d => (d.colors || []).join(', '),
            render: d => (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                {(d.colors || []).map(c => (
                  <span
                    key={c}
                    style={{
                      fontSize: '11px',
                      padding: '2px 7px',
                      borderRadius: '6px',
                      backgroundColor: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                    }}
                  >
                    {c}
                  </span>
                ))}
              </div>
            ),
          },
          {
            id: 'features',
            label: 'Key Highlights',
            rawValue: d => (d.features || []).join(' '),
            render: d =>
              d.features && d.features.length > 0 ? (
                <ul style={{ paddingLeft: '14px', margin: 0, display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px' }}>
                  {d.features.slice(0, 4).map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              ) : (
                '—'
              ),
          },
        ],
      },
      {
        id: 'condition',
        title: 'Condition, Authenticity & Warranty',
        icon: <ShieldCheck size={17} style={{ color: 'var(--primary)' }} />,
        rows: [
          {
            id: 'deviceType',
            label: 'Condition Type',
            rawValue: d => getDeviceConditionLabel(d),
            render: d => (
              <span style={{ fontWeight: 700, color: d.deviceType === 'brand_new' ? 'var(--success)' : 'var(--warning)' }}>
                {getDeviceConditionLabel(d)}
              </span>
            ),
          },
          {
            id: 'warranty',
            label: 'Warranty Coverage',
            rawValue: d => d.specifications?.warranty || d.warranty || '—',
            render: d => d.specifications?.warranty || d.warranty || '—',
          },
          ...(hasAnyNonNew
            ? [
                {
                  id: 'batteryHealth',
                  label: 'Verified Battery Health',
                  rawValue: (d: Device) => (d.deviceType === 'brand_new' ? 100 : d.batteryHealth ?? 'N/A'),
                  render: (d: Device) =>
                    d.deviceType === 'brand_new' ? (
                      <span style={{ color: 'var(--success)', fontWeight: 700 }}>100% (Factory New)</span>
                    ) : typeof d.batteryHealth === 'number' ? (
                      <span style={{ color: d.batteryHealth >= 90 ? 'var(--success)' : 'var(--warning)', fontWeight: 800 }}>
                        {d.batteryHealth}%
                      </span>
                    ) : (
                      'Checked at Store'
                    ),
                },
                {
                  id: 'inboxKit',
                  label: 'Box & Accessories Included',
                  rawValue: (d: Device) =>
                    d.deviceType === 'brand_new'
                      ? 'Sealed Complete Kit'
                      : `${d.boxAvailable ? 'Box' : ''}${d.originalChargerAvailable ? ' Charger' : ''}`,
                  render: (d: Device) => {
                    if (d.deviceType === 'brand_new') return 'Full Factory Sealed Box & Kit';
                    if (d.deviceType === 'open_box') {
                      return `${d.openBoxBoxAvailable ? 'Box Included' : 'No Box'} • ${d.openBoxAccessoriesAvailable ? 'All Accessories' : 'Check Store'}`;
                    }
                    if (d.deviceType === 'used') {
                      const items = [
                        d.boxAvailable ? 'Original Box' : null,
                        d.originalChargerAvailable ? 'Charger' : null,
                        d.originalCableAvailable ? 'USB Cable' : null,
                        d.purchaseBillAvailable ? 'Bill' : null,
                      ].filter(Boolean);
                      return items.length > 0 ? items.join(' • ') : 'Handset Tested & Certified';
                    }
                    return 'Store Verified Kit';
                  },
                },
                {
                  id: 'cosmetics',
                  label: 'Inspection & Repair History',
                  rawValue: (d: Device) =>
                    d.deviceType === 'brand_new'
                      ? 'Brand New'
                      : d.cosmeticConditionDescription || d.repairHistory || 'Lab Checked',
                  render: (d: Device) => {
                    if (d.deviceType === 'brand_new') return 'Zero usage • Sealed';
                    if (d.deviceType === 'used') {
                      return (
                        <div style={{ fontSize: '12px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          {d.displayCondition && <span>Display: <strong style={{ textTransform: 'capitalize' }}>{d.displayCondition.replace(/_/g, ' ')}</strong></span>}
                          {d.repairHistory && <span>Repairs: <strong style={{ textTransform: 'capitalize' }}>{d.repairHistory.replace(/_/g, ' ')}</strong></span>}
                          {d.networkLockStatus && <span>SIM: <strong style={{ textTransform: 'capitalize' }}>{d.networkLockStatus.replace(/_/g, ' ')}</strong></span>}
                        </div>
                      );
                    }
                    return d.refurbishedPartsReplaced || d.demoPhysicalCondition || '40+ Point Quality Checked';
                  },
                },
              ]
            : []),
        ],
      },
    ];

    if (/^\d{6}$/.test(pincode)) {
      categories.push({
        id: 'delivery',
        title: `Delivery Serviceability (${pincode})`,
        icon: <Truck size={17} style={{ color: 'var(--primary)' }} />,
        rows: [
          {
            id: 'pincodeService',
            label: `Delivery to ${pincode}`,
            rawValue: (_, m) => checkPincodeServiceability(pincode, m.effectivePrice).deliveryCharge,
            render: (_, m) => {
              const res: PincodeDetails = checkPincodeServiceability(pincode, m.effectivePrice);
              return res.serviceable ? (
                <div style={{ fontSize: '12px' }}>
                  <div style={{ color: 'var(--success)', fontWeight: 700 }}>
                    ✓ {res.deliveryCharge === 0 ? 'FREE Delivery' : `₹${res.deliveryCharge} Delivery`}
                  </div>
                  <div style={{ color: 'var(--text-muted)' }}>
                    Est: {getEstimatedDateString(res.estimatedDays)} ({res.locationName})
                  </div>
                </div>
              ) : (
                <span style={{ color: 'var(--error)', fontSize: '12px' }}>Unserviceable for {pincode}</span>
              );
            },
          },
        ],
      });
    }

    return categories;
  }, [compareDevices, rowWinners, exchangeValue, emiTenure, pincode]);

  // Visible columns on mobile Split 2-Up mode
  const mobilePairDevices = useMemo(() => {
    if (compareDevices.length <= 2) return compareDevices;
    const left = compareDevices[mobileLeftIdx] || compareDevices[0];
    const right = compareDevices[mobileRightIdx] || compareDevices[1];
    return left.id === right.id ? [left] : [left, right];
  }, [compareDevices, mobileLeftIdx, mobileRightIdx]);

  const navSectionItems = useMemo(() => {
    return [
      { id: 'overview', label: 'Scores & Verdict' },
      ...specCategories.map(c => ({ id: c.id, label: c.title.split(',')[0].split('&')[0].trim() })),
    ];
  }, [specCategories]);

  // Filter rows inside a category when "Show Differences Only" is active
  const getVisibleRows = (rows: SpecRowConfig[], activeDevices: Device[]) => {
    if (!differencesOnly || activeDevices.length <= 1) return rows;
    return rows.filter(row =>
      hasRowDifference(activeDevices.map(d => row.rawValue(d, metricsMap[d.id])))
    );
  };

  // Render table / card rows uniformly for both desktop (all compareDevices) and mobile (either split pair or scroll all)
  const renderSpecCell = (row: SpecRowConfig, d: Device) => {
    const m = metricsMap[d.id];
    const isWin = highlightWinners && compareDevices.length > 1 && row.bestWinnerId === d.id;
    return (
      <td key={d.id} className={`compare-spec-cell ${isWin ? 'compare-cell-winner' : ''}`}>
        {row.render(d, m)}
        {isWin && row.bestTag && (
          <span className="compare-win-pill">
            <Trophy size={10} /> {row.bestTag}
          </span>
        )}
      </td>
    );
  };

  return (
    <article className="compare-page-root animate-fade" aria-label="Smartphone Comparison Studio">
      {/* Breadcrumb Navigation (SEO + UX) */}
      <nav aria-label="Breadcrumb" className="compare-breadcrumb">
        <button type="button" onClick={() => navigateTo('home')} className="compare-crumb-link btn-compact">
          Home
        </button>
        <ChevronRight size={14} aria-hidden="true" />
        <button type="button" onClick={() => navigateTo('home')} className="compare-crumb-link btn-compact">
          Smartphones
        </button>
        <ChevronRight size={14} aria-hidden="true" />
        <span aria-current="page" style={{ color: 'var(--text-main)', fontWeight: 700 }}>
          Compare Smartphones
        </span>
      </nav>

      {/* Hero Header */}
      <header className="glass-card compare-hero-header">
        <div className="compare-hero-top">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
              <span className="compare-eyebrow-badge">
                <GitCompare size={13} />
                <span>Comparison Studio</span>
              </span>
              <span className="compare-slot-pill">
                {compareDevices.length} / 4 Devices Selected
              </span>
            </div>
            <h1 className="compare-main-h1">
              {compareDevices.length >= 2
                ? compareDevices.map(d => `${d.brand} ${d.modelName}`).join(' vs ')
                : compareDevices.length === 1
                ? `Compare ${compareDevices[0].brand} ${compareDevices[0].modelName}`
                : 'Compare Smartphones Side-by-Side'}
            </h1>
            <p className="compare-hero-subtitle">
              Deep technical specification matrix, live EMI &amp; exchange calculator, store condition diagnostics, and intelligent winner insights at {storeSettings.storeName}.
            </p>
          </div>

          <div className="compare-hero-actions">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className="premium-btn btn-secondary compare-action-chip"
            >
              <ArrowLeft size={14} />
              <span>Catalog</span>
            </button>
            {compareDevices.length < 4 && (
              <button
                type="button"
                onClick={() => openPickerForSlot(null)}
                className="premium-btn btn-primary compare-action-chip"
              >
                <Plus size={15} />
                <span>Add Phone</span>
              </button>
            )}
            {compareDevices.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleShareComparison}
                  className="premium-btn btn-secondary compare-action-chip"
                  title="Share Comparison URL"
                >
                  <Share2 size={14} />
                  <span>Share</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="premium-btn btn-secondary compare-action-chip desktop-only-flex"
                  title="Print or Save PDF"
                >
                  <Printer size={14} />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearCompare();
                    showToast('Comparison list cleared', 'info');
                  }}
                  className="premium-btn btn-secondary compare-action-chip"
                  style={{ color: 'var(--error)' }}
                  title="Clear all compared devices"
                >
                  <Trash2 size={14} />
                  <span>Clear</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Controls Bar when >= 1 device */}
        {compareDevices.length > 0 && (
          <div className="compare-controls-deck">
            <div className="compare-toggles-group">
              <label className="compare-toggle-pill">
                <input
                  type="checkbox"
                  checked={differencesOnly}
                  onChange={e => setDifferencesOnly(e.target.checked)}
                />
                <SlidersHorizontal size={13} />
                <span>Differences Only</span>
              </label>

              <label className="compare-toggle-pill">
                <input
                  type="checkbox"
                  checked={highlightWinners}
                  onChange={e => setHighlightWinners(e.target.checked)}
                />
                <Trophy size={13} />
                <span>Highlight Winners</span>
              </label>

              {/* Mobile View Mode Switcher */}
              {compareDevices.length > 2 && (
                <div className="mobile-only-flex compare-mode-switch" role="group" aria-label="Mobile view mode">
                  <button
                    type="button"
                    onClick={() => setMobileViewMode('split')}
                    className={`btn-compact ${mobileViewMode === 'split' ? 'active' : ''}`}
                  >
                    <Columns size={13} /> 2-Up View
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileViewMode('scroll')}
                    className={`btn-compact ${mobileViewMode === 'scroll' ? 'active' : ''}`}
                  >
                    <Layers size={13} /> All ({compareDevices.length})
                  </button>
                </div>
              )}
            </div>

            {/* Category Jump Links */}
            <div className="compare-jump-pills" role="navigation" aria-label="Spec sections">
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

      {/* EMPTY OR SINGLE DEVICE PROMPT + POPULAR MATCHUPS */}
      {compareDevices.length < 2 && (
        <section className="glass-card compare-presets-section" aria-label="Quick Start Comparison Matchups">
          {compareDevices.length === 0 ? (
            <div className="compare-empty-banner">
              <div className="compare-empty-icon">
                <GitCompare size={32} />
              </div>
              <h2 style={{ fontSize: '20px', fontWeight: 800, margin: '8px 0 4px' }}>
                Start Comparing Smartphones
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', maxWidth: '540px', margin: '0 auto 16px' }}>
                Pick up to 4 phones from our inventory to compare specs, No-Cost EMI, battery health, cameras, and store warranty side-by-side—or launch a curated battle below.
              </p>
              <button
                type="button"
                onClick={() => openPickerForSlot(null)}
                className="premium-btn btn-primary"
                style={{ borderRadius: '24px', padding: '12px 24px' }}
              >
                <Plus size={16} />
                <span>Choose Smartphones to Compare</span>
              </button>
            </div>
          ) : (
            <div className="compare-single-notice">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <img
                  src={compareDevices[0].images[0] || '/logo.jpg'}
                  alt={compareDevices[0].modelName}
                  style={{ width: '48px', height: '48px', objectFit: 'contain', borderRadius: '10px', background: 'var(--bg-subtle)', padding: '4px' }}
                />
                <div style={{ flex: 1, minWidth: '180px' }}>
                  <div style={{ fontSize: '14px', fontWeight: 800 }}>
                    {compareDevices[0].brand} {compareDevices[0].modelName} selected
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    Add at least 1 more device to unlock full side-by-side scoring &amp; difference highlights.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openPickerForSlot(null)}
                  className="premium-btn btn-primary"
                  style={{ borderRadius: '12px', fontSize: '13px' }}
                >
                  <Plus size={15} />
                  <span>Select 2nd Phone</span>
                </button>
              </div>
            </div>
          )}

          {popularMatchups.length > 0 && (
            <div style={{ marginTop: '24px' }}>
              <h3 style={{ fontSize: '14px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: '12px' }}>
                Popular Instant Matchups
              </h3>
              <div className="compare-matchups-grid">
                {popularMatchups.map((m, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setCompareDevices(m.ids);
                      showToast(`Loaded matchup: ${m.badge}`, 'success');
                    }}
                    className="compare-matchup-card"
                  >
                    <span className="compare-matchup-badge">{m.badge}</span>
                    <div className="compare-matchup-title">{m.title}</div>
                    <div className="compare-matchup-sub">{m.subtitle}</div>
                    <span className="compare-matchup-cta">Compare Side-by-Side &rarr;</span>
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
          {/* MOBILE 2-UP PAIR SELECTOR BAR (only when >2 devices on mobile split view) */}
          {compareDevices.length > 2 && mobileViewMode === 'split' && (
            <div className="mobile-only-flex compare-pair-switcher glass-card">
              <div style={{ flex: 1, minWidth: 0 }}>
                <label className="compare-pair-label" htmlFor="mobile-left-slot">Left Phone</label>
                <select
                  id="mobile-left-slot"
                  className="input-field"
                  value={mobileLeftIdx}
                  onChange={e => setMobileLeftIdx(Number(e.target.value))}
                  style={{ width: '100%', fontSize: '12px', padding: '8px' }}
                >
                  {compareDevices.map((d, idx) => (
                    <option key={d.id} value={idx} disabled={idx === mobileRightIdx}>
                      #{idx + 1} {d.brand} {d.modelName}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                aria-label="Swap left and right phone"
                className="compare-pair-swap-btn btn-compact"
                onClick={() => {
                  const prevL = mobileLeftIdx;
                  setMobileLeftIdx(mobileRightIdx);
                  setMobileRightIdx(prevL);
                }}
              >
                <ArrowLeftRight size={15} />
              </button>
              <div style={{ flex: 1, minWidth: 0 }}>
                <label className="compare-pair-label" htmlFor="mobile-right-slot">Right Phone</label>
                <select
                  id="mobile-right-slot"
                  className="input-field"
                  value={mobileRightIdx}
                  onChange={e => setMobileRightIdx(Number(e.target.value))}
                  style={{ width: '100%', fontSize: '12px', padding: '8px' }}
                >
                  {compareDevices.map((d, idx) => (
                    <option key={d.id} value={idx} disabled={idx === mobileLeftIdx}>
                      #{idx + 1} {d.brand} {d.modelName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* STICKY DEVICE HEADER CARDS DECK (Desktop: up to 4 cols, Mobile Split: 2-up, Mobile Scroll: horizontal) */}
          <section
            aria-label="Selected Devices Overview"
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
                  {/* Top Bar: Score Badge + Swap/Move/Remove */}
                  <div className="compare-card-top-ops">
                    <span
                      className={`compare-score-chip ${isOverallBest ? 'winner' : ''}`}
                      title="Composite Hardware & Value Score"
                    >
                      {isOverallBest ? <Trophy size={11} /> : <Zap size={11} />}
                      <span>{m.scores.overall}/100</span>
                    </span>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      {idx < compareDevices.length - 1 && (
                        <button
                          type="button"
                          onClick={() => swapCompareDevices(idx, idx + 1)}
                          aria-label={`Move ${d.modelName} right`}
                          title="Swap order"
                          className="compare-mini-icon-btn btn-compact desktop-only-flex"
                        >
                          <ArrowLeftRight size={13} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openPickerForSlot(idx)}
                        aria-label={`Swap ${d.modelName} with another phone`}
                        title="Swap device"
                        className="compare-mini-icon-btn btn-compact"
                      >
                        <Search size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleWishlist(d.id)}
                        aria-label={`Wishlist ${d.modelName}`}
                        title="Save to Wishlist"
                        className="compare-mini-icon-btn btn-compact"
                        style={{ color: wishlist.includes(d.id) ? 'var(--error)' : undefined }}
                      >
                        <Heart size={13} fill={wishlist.includes(d.id) ? 'var(--error)' : 'none'} />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeFromCompare(d.id)}
                        aria-label={`Remove ${d.modelName} from comparison`}
                        title="Remove"
                        className="compare-mini-icon-btn btn-compact danger"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Image & Clickable Title */}
                  <div
                    onClick={() => navigateTo(`product/${d.id}`)}
                    style={{ cursor: 'pointer', textAlign: 'center', marginTop: '6px' }}
                  >
                    <div className="compare-card-img-wrap">
                      <img
                        src={d.images?.[0] || '/logo.jpg'}
                        alt={`${d.brand} ${d.modelName}`}
                        loading="lazy"
                      />
                      {m.hasActiveFlashDeal && (
                        <span className="badge badge-sale compare-flash-tag">⚡ {m.flashDiscountPercent}% OFF</span>
                      )}
                    </div>
                    <div className="compare-card-brand">{d.brand} • {getDeviceConditionLabel(d)}</div>
                    <h2 className="compare-card-title">{d.modelName}</h2>
                    <div className="compare-card-variant">{d.ram} RAM • {d.storage}</div>
                  </div>

                  {/* Live Price & Net Exchange / EMI */}
                  <div className="compare-card-price-box">
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span className="compare-card-price">₹{m.effectivePrice.toLocaleString('en-IN')}</span>
                      {m.originalPrice > m.effectivePrice && (
                        <span className="compare-card-mrp">₹{m.originalPrice.toLocaleString('en-IN')}</span>
                      )}
                    </div>
                    <div className="compare-card-emi">
                      EMI ₹{Math.round(Math.max(0, m.effectivePrice - exchangeValue) / emiTenure).toLocaleString('en-IN')}/mo
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="compare-card-cta-row">
                    <button
                      type="button"
                      onClick={() => handleAddCart(d)}
                      disabled={d.stockCount === 0}
                      className="premium-btn btn-secondary compare-btn-sq btn-compact"
                      aria-label={`Add ${d.modelName} to cart`}
                      title="Add to Cart"
                    >
                      <ShoppingCart size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleWhatsAppCompareInquiry(d)}
                      className="premium-btn btn-secondary compare-btn-sq btn-compact"
                      aria-label={`Inquire about ${d.modelName} on WhatsApp`}
                      title="WhatsApp Store"
                      style={{ color: '#128C7E', borderColor: 'rgba(37, 211, 102, 0.35)' }}
                    >
                      <MessageCircle size={14} fill="#25D366" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBuyDevice(d)}
                      disabled={d.stockCount === 0}
                      className="premium-btn btn-primary btn-compact"
                      style={{ flex: 1, fontSize: '12px', padding: '8px 10px', opacity: d.stockCount === 0 ? 0.5 : 1 }}
                    >
                      {d.stockCount === 0 ? 'Sold Out' : 'Buy Now'}
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Add Another Slot (Desktop or when < 2 devices) */}
            {compareDevices.length < 4 && (
              <button
                type="button"
                onClick={() => openPickerForSlot(null)}
                className={`compare-add-slot-card ${compareDevices.length >= 2 ? 'desktop-only-flex' : ''}`}
              >
                <div className="compare-add-plus">
                  <Plus size={22} />
                </div>
                <span style={{ fontWeight: 700, fontSize: '13px', color: 'var(--text-main)' }}>Add Smartphone</span>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  Compare up to 4 phones
                </span>
              </button>
            )}
          </section>

          {/* SCORE BREAKDOWN & INTELLIGENT VERDICT (when >= 2 devices) */}
          {compareDevices.length >= 2 && (
            <section id="compare-sec-overview" className="glass-card compare-verdict-section" aria-label="Score Breakdown and Winner Summary">
              <div className="compare-section-heading">
                <Award size={20} style={{ color: 'var(--accent)' }} />
                <h2>Performance &amp; Value Score Breakdown</h2>
              </div>

              {/* Category Champions Strip */}
              {champions.length > 0 && (
                <div className="compare-champions-strip">
                  {champions.map(ch => {
                    const champDevice = compareDevices.find(d => d.id === ch.deviceId);
                    if (!champDevice) return null;
                    return (
                      <div key={ch.metric} className="compare-champion-pill">
                        <div className="compare-champion-tag">
                          <Trophy size={12} /> {ch.label}
                        </div>
                        <div className="compare-champion-model">
                          {champDevice.brand} {champDevice.modelName}
                        </div>
                        <div className="compare-champion-val">{ch.valueText}</div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* 5-Pillar Comparative Score Bars */}
              <div className="compare-pillars-grid">
                {[
                  { key: 'performance', label: 'Performance & Memory', color: '#3b82f6' },
                  { key: 'display', label: 'Display Tech', color: '#06b6d4' },
                  { key: 'camera', label: 'Camera Hardware', color: '#f59e0b' },
                  { key: 'battery', label: 'Battery & Charging', color: '#10b981' },
                  { key: 'value', label: 'Value for Money', color: '#8b5cf6' },
                ].map(pillar => {
                  const maxScore = Math.max(
                    ...compareDevices.map(d => metricsMap[d.id].scores[pillar.key as keyof ParsedDeviceMetrics['scores']])
                  );
                  return (
                    <div key={pillar.key} className="compare-pillar-card">
                      <div className="compare-pillar-title">{pillar.label}</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {compareDevices.map(d => {
                          const score = metricsMap[d.id].scores[pillar.key as keyof ParsedDeviceMetrics['scores']];
                          const isTop = score === maxScore && compareDevices.length > 1;
                          return (
                            <div key={d.id}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginBottom: '3px' }}>
                                <span style={{ fontWeight: isTop ? 800 : 500, color: isTop ? 'var(--text-main)' : 'var(--text-muted)' }}>
                                  {d.modelName}
                                </span>
                                <span style={{ fontWeight: 800, color: isTop ? pillar.color : 'var(--text-muted)' }}>
                                  {score}/100
                                </span>
                              </div>
                              <div className="compare-bar-track">
                                <div
                                  className="compare-bar-fill"
                                  style={{
                                    width: `${score}%`,
                                    backgroundColor: pillar.color,
                                    opacity: isTop ? 1 : 0.45,
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Key Reasons to Choose Each Phone */}
              <div className="compare-takeaways-grid">
                {compareDevices.map(d => {
                  const takeaways = generateDeviceTakeaways(d, compareDevices, metricsMap);
                  return (
                    <div key={d.id} className="compare-takeaway-card">
                      <div style={{ fontWeight: 800, fontSize: '14px', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Sparkles size={14} style={{ color: 'var(--primary)' }} />
                        <span>Why choose {d.brand} {d.modelName}</span>
                      </div>
                      {takeaways.length > 0 ? (
                        <ul className="compare-takeaway-list">
                          {takeaways.map((reason, i) => (
                            <li key={i}>
                              <Check size={13} style={{ color: 'var(--success)', flexShrink: 0, marginTop: '2px' }} />
                              <span>{reason}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>
                          Balanced hardware specs with {getDeviceConditionLabel(d)} assurance.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* INTERACTIVE FINANCING, EXCHANGE & PINCODE SIMULATOR */}
          <section className="glass-card compare-tools-panel" aria-label="EMI, Exchange and Delivery Calculator">
            <div className="compare-tools-grid">
              {/* EMI Tenure */}
              <div className="compare-tool-block">
                <div className="compare-tool-title">
                  <IndianRupee size={15} style={{ color: 'var(--success)' }} />
                  <span>No-Cost EMI Tenure</span>
                </div>
                <div className="compare-tenure-pills">
                  {([3, 6, 9, 12] as const).map(mo => (
                    <button
                      key={mo}
                      type="button"
                      onClick={() => setEmiTenure(mo)}
                      className={`compare-tenure-btn btn-compact ${emiTenure === mo ? 'active' : ''}`}
                    >
                      {mo} Months
                    </button>
                  ))}
                </div>
              </div>

              {/* Exchange Bonus Slider */}
              <div className="compare-tool-block">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <div className="compare-tool-title" style={{ marginBottom: 0 }}>
                    <ArrowLeftRight size={15} style={{ color: 'var(--primary)' }} />
                    <span>Old Phone Exchange Value</span>
                  </div>
                  <strong style={{ color: 'var(--primary)', fontSize: '13px' }}>
                    {exchangeValue > 0 ? `- ₹${exchangeValue.toLocaleString('en-IN')}` : 'None'}
                  </strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={50000}
                  step={1000}
                  value={exchangeValue}
                  onChange={e => setExchangeValue(Number(e.target.value))}
                  aria-label="Estimated old phone exchange value"
                  style={{ width: '100%', accentColor: 'var(--primary)', cursor: 'pointer' }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: 'var(--text-muted)', marginTop: '2px' }}>
                  <span>₹0</span>
                  <span>₹25,000</span>
                  <span>₹50,000</span>
                </div>
              </div>

              {/* Delivery Pincode Check */}
              <div className="compare-tool-block">
                <div className="compare-tool-title">
                  <Truck size={15} style={{ color: 'var(--accent)' }} />
                  <span>Delivery ETA for All Phones</span>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={pincode}
                    onChange={e => handlePincodeInput(e.target.value)}
                    placeholder="Enter 6-digit Pincode (e.g. 505327)"
                    className="input-field"
                    aria-label="Delivery pincode across compared phones"
                    style={{ flex: 1, fontSize: '13px' }}
                  />
                  {pincode && (
                    <button
                      type="button"
                      onClick={() => handlePincodeInput('')}
                      className="premium-btn btn-secondary"
                      style={{ padding: '8px 12px', fontSize: '12px' }}
                    >
                      Clear
                    </button>
                  )}
                </div>
                {pincodeError && <span style={{ fontSize: '11px', color: 'var(--error)' }}>{pincodeError}</span>}
              </div>
            </div>
          </section>

          {/* CATEGORIZED COMPARISON MATRIX */}
          <section aria-label="Full Specifications Matrix" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {specCategories.map(cat => {
              // On mobile split view, check rows against pair; on desktop, against all
              const visibleDesktopRows = getVisibleRows(cat.rows, compareDevices);
              const visibleMobileRows = getVisibleRows(cat.rows, mobilePairDevices);
              if (differencesOnly && visibleDesktopRows.length === 0) return null;

              const isCollapsed = Boolean(collapsedSections[cat.id]);

              return (
                <div key={cat.id} id={`compare-sec-${cat.id}`} className="glass-card compare-category-block">
                  <button
                    type="button"
                    onClick={() => toggleSection(cat.id)}
                    className="compare-category-header"
                    aria-expanded={!isCollapsed}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      {cat.icon}
                      <h3 style={{ fontSize: '16px', fontWeight: 800, margin: 0 }}>{cat.title}</h3>
                      <span className="compare-row-count">{cat.rows.length} specs</span>
                    </div>
                    {isCollapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
                  </button>

                  {!isCollapsed && (
                    <>
                      {/* DESKTOP & SCROLL MODE TABLE */}
                      <div className={`compare-table-wrap ${mobileViewMode === 'scroll' ? 'force-show-mobile' : 'desktop-only-block'}`}>
                        <table className="compare-matrix-table">
                          <thead>
                            <tr>
                              <th className="compare-sticky-col">Specification</th>
                              {compareDevices.map(d => (
                                <th key={d.id}>
                                  {d.brand} {d.modelName}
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

                      {/* MOBILE 2-UP CLEAN CARD SPEC VIEW (Zero horizontal scroll!) */}
                      {mobileViewMode === 'split' && (
                        <div className="mobile-only-block compare-mobile-spec-list">
                          {visibleMobileRows.map(row => (
                            <div key={row.id} className="compare-mobile-spec-row">
                              <div className="compare-mobile-spec-label">{row.label}</div>
                              <div
                                className="compare-mobile-spec-grid"
                                style={{ gridTemplateColumns: mobilePairDevices.length === 1 ? '1fr' : '1fr 1fr' }}
                              >
                                {mobilePairDevices.map(d => {
                                  const m = metricsMap[d.id];
                                  const isWin = highlightWinners && compareDevices.length > 1 && row.bestWinnerId === d.id;
                                  return (
                                    <div key={d.id} className={`compare-mobile-cell ${isWin ? 'compare-cell-winner' : ''}`}>
                                      <div className="compare-mobile-cell-model">{d.modelName}</div>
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

      {/* SEO & BUYER GUIDE + INTERACTIVE FAQ SECTION */}
      <section className="glass-card compare-faq-section" aria-label="Smartphone Comparison Guide and FAQ">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
          <HelpCircle size={20} style={{ color: 'var(--primary)' }} />
          <h2 style={{ fontSize: '18px', fontWeight: 800, margin: 0 }}>
            Smartphone Comparison Guide &amp; Frequently Asked Questions
          </h2>
        </div>

        <div className="compare-faq-list">
          {[
            {
              q: 'How do Sri Sai Mobiles comparison scores work?',
              a: 'Each score is computed transparently from verified technical attributes in our catalog—including RAM size, internal storage, chipset tier, display refresh rate, camera megapixels, battery capacity, charging wattage, and current offer discount.',
            },
            {
              q: 'Can I compare Brand New phones with Certified Pre-Owned smartphones?',
              a: 'Yes. Select any combination of Brand New Sealed, Open Box, Refurbished, or Certified Pre-Owned phones. When pre-owned devices are selected, an extra Condition & Inspection matrix compares Battery Health percentage, inbox accessories, repair logs, and store warranty side-by-side.',
            },
            {
              q: 'How can I share a comparison with friends or family?',
              a: 'Click the Share button at the top of the page. It generates a direct link containing all selected device IDs so anyone opening the link sees the exact same smartphones pre-loaded.',
            },
            {
              q: 'Are EMI and Exchange offers available at Sri Sai Mobiles Jagtial?',
              a: `Yes! Visit ${storeSettings.storeName} at ${storeSettings.storeAddress} or click "WhatsApp Store" next to any device to lock in your exchange valuation and zero-interest EMI plan.`,
            },
          ].map((faq, idx) => (
            <div key={idx} className="compare-faq-item">
              <button
                type="button"
                onClick={() => setOpenFaqIdx(openFaqIdx === idx ? null : idx)}
                className="compare-faq-q"
                aria-expanded={openFaqIdx === idx}
              >
                <span>{faq.q}</span>
                {openFaqIdx === idx ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>
              {openFaqIdx === idx && <p className="compare-faq-a">{faq.a}</p>}
            </div>
          ))}
        </div>

        {/* Helpful Internal Links for Crawlability & User Navigation */}
        <div className="compare-internal-links">
          <button type="button" onClick={() => navigateTo('home')} className="compare-link-pill btn-compact">
            Browse All Smartphones &rarr;
          </button>
          <button type="button" onClick={() => navigateTo('filter/deviceType/used')} className="compare-link-pill btn-compact">
            Certified Pre-Owned Phones &rarr;
          </button>
          <button type="button" onClick={() => navigateTo('accessories')} className="compare-link-pill btn-compact">
            Mobile Accessories &rarr;
          </button>
          <button type="button" onClick={() => navigateTo('contact')} className="compare-link-pill btn-compact">
            Visit Jagtial Showroom &rarr;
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
                <h2 style={{ fontSize: '18px', fontWeight: 800, margin: 0 }}>
                  {swapTargetIndex !== null ? 'Swap Smartphone Slot' : 'Add Smartphone to Compare'}
                </h2>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  Select from {activeCatalog.length} available devices ({comparisonList.length}/4 selected)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="Close device picker"
                className="compare-mini-icon-btn btn-compact"
                style={{ width: '36px', height: '36px' }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Search & Filters */}
            <div className="compare-picker-filters">
              <div style={{ position: 'relative', flex: 1 }}>
                <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  autoFocus
                  value={pickerSearch}
                  onChange={e => setPickerSearch(e.target.value)}
                  placeholder="Search model, brand, processor, RAM..."
                  className="input-field"
                  style={{ width: '100%', paddingLeft: '36px', fontSize: '13px' }}
                />
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <select
                  value={pickerBrand}
                  onChange={e => setPickerBrand(e.target.value)}
                  className="input-field"
                  aria-label="Filter by brand"
                  style={{ fontSize: '12px', flex: '1 1 120px' }}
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
                  aria-label="Filter by condition"
                  style={{ fontSize: '12px', flex: '1 1 140px' }}
                >
                  <option value="ALL">All Conditions</option>
                  <option value="brand_new">Brand New Sealed</option>
                  <option value="used">Certified Pre-Owned</option>
                  <option value="open_box">Open Box</option>
                  <option value="refurbished">Refurbished</option>
                  <option value="demo_unit">Demo Unit</option>
                </select>
              </div>
            </div>

            {/* Device Results List */}
            <div className="compare-picker-list">
              {filteredPickerDevices.length === 0 ? (
                <div style={{ padding: '40px 16px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  <Eye size={32} strokeWidth={1.5} style={{ marginBottom: '8px' }} />
                  <p style={{ fontSize: '13px', margin: 0 }}>No smartphones match your search.</p>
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
                      className={`compare-picker-item ${alreadyIn ? 'is-selected' : ''}`}
                    >
                      <img
                        src={d.images?.[0] || '/logo.jpg'}
                        alt={d.modelName}
                        style={{ width: '52px', height: '52px', objectFit: 'contain', borderRadius: '10px', background: 'var(--bg-subtle)', padding: '4px', flexShrink: 0 }}
                      />
                      <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                        <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)' }}>
                          {d.brand} • {getDeviceConditionLabel(d)}
                        </div>
                        <div style={{ fontSize: '14px', fontWeight: 800, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {d.modelName} ({d.variant})
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          {d.ram} • {d.storage} • {d.battery}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{ fontSize: '14px', fontWeight: 900, color: 'var(--primary)' }}>
                          ₹{m.effectivePrice.toLocaleString('en-IN')}
                        </div>
                        <span style={{ fontSize: '11px', fontWeight: 700, color: alreadyIn ? 'var(--success)' : 'var(--text-muted)' }}>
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
