import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { checkPincodeServiceability, getEstimatedDateString, PincodeDetails } from '../utils/pincodeService';
import { 
  Heart, ShoppingCart, GitCompare, ShieldCheck, Truck, 
  Tag, Play, Sparkles, ChevronRight, Check, AlertCircle, Info, MessageCircle,
  X
} from 'lucide-react';

interface ProductDetailPageProps {
  deviceId: string;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({ deviceId }) => {
  const { 
    devices, wishlist, toggleWishlist, comparisonList, addToCompare, 
    removeFromCompare, addToCart, navigateTo, addRecentlyViewed, 
    recentlyViewed, incrementDeviceViews, whatsAppSettings, trackWhatsAppClick, flashSales, showToast
  } = useApp();

  const device = devices.find(d => d.id === deviceId);

  // State Management
  const [activeImage, setActiveImage] = useState(device?.images?.[0] || 'logo.jpg');
  const [selectedColor, setSelectedColor] = useState(device?.colors?.[0] || 'Default');
  const [mobileImageIndex, setMobileImageIndex] = useState(0);
  const mobileGalleryRef = useRef<HTMLDivElement>(null);
  
  // Initialize pincode from localStorage if available
  const [pincode, setPincode] = useState<string>(() => {
    try {
      return localStorage.getItem('ssm_pincode') || '';
    } catch {
      return '';
    }
  });

  const [pincodeResult, setPincodeResult] = useState<PincodeDetails | null>(() => {
    try {
      const saved = localStorage.getItem('ssm_pincode');
      if (saved && /^\d{6}$/.test(saved) && device) {
        return checkPincodeServiceability(saved, device.offerPrice);
      }
    } catch {
      // fallback
    }
    return null;
  });

  const [pincodeError, setPincodeError] = useState<string>('');
  const [showVideo, setShowVideo] = useState(false);
  const [zoomStyle, setZoomStyle] = useState<React.CSSProperties>({ display: 'none' });
  const viewLoggedForRef = useRef<string | null>(null);

  // Reset product configuration strictly when deviceId changes (NOT on every device object reference change)
  useEffect(() => {
    if (!device) return;
    setActiveImage(device.images?.[0] || 'logo.jpg');
    setMobileImageIndex(0);
    setSelectedColor(device.colors?.[0] || 'Default');
    setShowVideo(false);
    setPincodeError('');

    // Re-verify saved pincode against new device offer price
    try {
      const savedPin = localStorage.getItem('ssm_pincode');
      if (savedPin && /^\d{6}$/.test(savedPin)) {
        setPincode(savedPin);
        setPincodeResult(checkPincodeServiceability(savedPin, device.offerPrice));
      }
    } catch {
      // ignore
    }
  }, [deviceId]);

  // Log view counts strictly ONCE per deviceId navigation
  useEffect(() => {
    if (!deviceId || viewLoggedForRef.current === deviceId) return;
    viewLoggedForRef.current = deviceId;
    incrementDeviceViews(deviceId);
    addRecentlyViewed(deviceId);
  }, [deviceId, incrementDeviceViews, addRecentlyViewed]);

  if (!device) {
    return (
      <div style={{ padding: '80px 20px', textAlign: 'center' }}>
        <h2>Product not found</h2>
        <button className="premium-btn btn-primary" onClick={() => navigateTo('home')}>Go Home</button>
      </div>
    );
  }

  const isWishlisted = wishlist.includes(device.id);
  const isCompared = comparisonList.includes(device.id);

  const activeFlash = flashSales?.find(fs => 
    fs.deviceId === device.id && 
    fs.enabled && 
    new Date(fs.endTime).getTime() > Date.now() &&
    (fs.stockLimit === 0 || fs.soldCount < fs.stockLimit)
  );
  const effectivePrice = activeFlash && activeFlash.discountPercentage > 0
    ? Math.round(device.price * (1 - activeFlash.discountPercentage / 100))
    : device.offerPrice;

  const discountPercent = Math.round(((device.price - effectivePrice) / device.price) * 100);
  const emiPrice = Math.round(effectivePrice / 12);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    const x = ((e.pageX - window.scrollX - left) / width) * 100;
    const y = ((e.pageY - window.scrollY - top) / height) * 100;
    setZoomStyle({
      display: 'block',
      backgroundImage: `url(${activeImage})`,
      backgroundPosition: `${x}% ${y}%`,
      backgroundSize: '200%'
    });
  };

  const handleMouseLeave = () => {
    setZoomStyle({ display: 'none' });
  };

  const handlePincodeCheck = (e?: React.FormEvent, overridePin?: string) => {
    if (e) e.preventDefault();
    const pinToCheck = (overridePin !== undefined ? overridePin : pincode).trim().replace(/\D/g, '');
    
    if (pinToCheck.length !== 6) {
      setPincodeError('Please enter a valid 6-digit PIN code.');
      setPincodeResult(null);
      return;
    }

    setPincodeError('');
    const res = checkPincodeServiceability(pinToCheck, device.offerPrice);
    setPincodeResult(res);
    try {
      localStorage.setItem('ssm_pincode', pinToCheck);
    } catch {
      // ignore
    }
  };

  const handleQuickPincodeSelect = (quickPin: string) => {
    setPincode(quickPin);
    setPincodeError('');
    handlePincodeCheck(undefined, quickPin);
  };

  const handlePincodeClear = () => {
    setPincode('');
    setPincodeResult(null);
    setPincodeError('');
    try {
      localStorage.removeItem('ssm_pincode');
    } catch {
      // ignore
    }
  };

  const handleCompareClick = () => {
    if (isCompared) {
      removeFromCompare(device.id);
      showToast(`Removed ${device.modelName} from comparison`, 'info');
    } else {
      const added = addToCompare(device.id);
      if (!added) {
        showToast('You can compare up to 4 devices at a time.', 'info');
      } else {
        showToast(`Added ${device.brand} ${device.modelName} to comparison`, 'success');
      }
    }
  };

  const handleAddToCart = () => {
    addToCart(device.id, selectedColor);
    showToast(`${device.modelName} (${selectedColor}) added to cart`, 'success');
  };

  const handleBuyNow = () => {
    addToCart(device.id, selectedColor);
    navigateTo('cart');
  };

  const handleWhatsAppInquiry = () => {
    if (!device) return;
    
    // Log analytics click
    trackWhatsAppClick('product', device.id);

    // Build template message text
    const countryCode = whatsAppSettings?.countryCode || '91';
    const number = whatsAppSettings?.salesNumber || '9876543210';
    const link = window.location.href;
    
    const messageText = `Hello Sri Sai Mobiles,\nI am interested in:\n\nProduct: ${device.brand} ${device.modelName}\nStorage Variant: ${device.variant}\nPrice: ₹${effectivePrice.toLocaleString('en-IN')}${activeFlash ? ' (Flash Deal)' : ''}\nLink: ${link}\n\nCan you provide availability details?`;

    const url = `https://api.whatsapp.com/send?phone=${countryCode}${number}&text=${encodeURIComponent(messageText)}`;
    window.open(url, '_blank');
  };

  // Helper: Format Condition Grade
  const getGradeText = (grade?: string) => {
    if (!grade) return '';
    if (grade === 'A_plus') return 'A+ Grade (Like New)';
    if (grade === 'A') return 'A Grade (Excellent)';
    if (grade === 'B_plus') return 'B+ Grade (Good)';
    if (grade === 'B') return 'B Grade (Average)';
    return 'C Grade (Heavy Usage)';
  };

  const warrantyLabel = () => {
    const status = device.currentWarrantyStatus;
    if (status === 'expired') return 'Warranty Expired';
    if (status === 'no_warranty') return 'No warranty';
    if (!status) return 'Check with store';
    const type = status === 'under_brand' ? 'Brand warranty' : 'Extended warranty';
    const expiry = new Date(device.warrantyExpiryDate || '');
    if (Number.isNaN(expiry.getTime())) return type + ' (expiry date not listed)';
    return type + ' · ' + expiry.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  // Catalog imports may store specs in individual columns or in the specs object.
  const specs = Object.fromEntries(
    Object.entries(device.specifications).filter(([, value]) => String(value ?? '').trim())
  );
  for (const key of ['ram', 'storage', 'processor', 'display', 'battery', 'charging', 'weight'] as const) {
    if (device[key]?.trim()) specs[key] = device[key];
  }
  if (device.cameras?.trim()) specs.camera = device.cameras;
  if (/^\d+$/.test(specs.ram)) specs.ram += 'GB';
  const overview = [
    specs.ram && `${specs.ram} RAM`,
    specs.storage && `${specs.storage} Storage`,
    specs.processor,
    device.variant && device.variant.trim().toLowerCase() !== String(specs.storage).trim().toLowerCase() && device.variant,
  ].filter(Boolean).join(' • ');

  // Related & Similar Lists
  const relatedProducts = devices.filter(d => d.brand === device.brand && d.id !== device.id).slice(0, 4);
  const similarProducts = devices.filter(d => Math.abs(d.offerPrice - device.offerPrice) <= 25000 && d.id !== device.id).slice(0, 4);
  const viewedDevices = devices.filter(d => recentlyViewed.includes(d.id) && d.id !== device.id).slice(0, 4);

  // Device type label resolver
  const getClassificationLabel = () => {
    switch (device.deviceType) {
      case 'brand_new': return 'Brand New Sealed';
      case 'open_box': return 'Open Box';
      case 'refurbished': return 'Refurbished';
      case 'demo_unit': return 'Demo Unit';
      case 'used':
      default: return 'Used / Pre-Owned';
    }
  };

  return (
    <div 
      className="animate-fade" 
      style={{ 
        padding: '20px 0', 
        paddingBottom: '90px',
        width: '100%', 
        maxWidth: '100%', 
        overflowX: 'hidden', 
        boxSizing: 'border-box' 
      }}
    >
      
      {/* Breadcrumb */}
      <div style={{ 
        display: 'flex', 
        alignItems: 'center', 
        gap: '6px', 
        fontSize: '13px', 
        color: 'var(--text-muted)',
        marginBottom: '20px',
        flexWrap: 'wrap',
        wordBreak: 'break-word',
        maxWidth: '100%'
      }}>
        <span style={{ cursor: 'pointer' }} onClick={() => navigateTo('home')}>Home</span>
        <ChevronRight size={14} style={{ flexShrink: 0 }} />
        <span>{device.brand}</span>
        <ChevronRight size={14} style={{ flexShrink: 0 }} />
        <span style={{ color: 'var(--text-main)', fontWeight: 600 }}>{device.modelName}</span>
      </div>

      <div className="product-grid-layout">
        
        {/* Left Column: Image Gallery & Video Player */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          
          {/* Desktop Zoom Gallery Viewer */}
          <div className="desktop-only-flex" style={{ flexDirection: 'column', gap: '16px', width: '100%' }}>
            <div style={{ position: 'relative', width: '100%' }}>
              {showVideo && device.videoUrl ? (
                <div style={{
                  position: 'relative',
                  width: '100%',
                  height: '400px',
                  borderRadius: '20px',
                  backgroundColor: 'black',
                  overflow: 'hidden'
                }}>
                  <video src={device.videoUrl} controls autoPlay style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                  <button 
                    onClick={() => setShowVideo(false)}
                    style={{
                      position: 'absolute', top: '12px', right: '12px', border: 'none',
                      backgroundColor: 'rgba(0,0,0,0.6)', color: 'white', padding: '6px 12px',
                      borderRadius: '20px', cursor: 'pointer', fontSize: '12px', fontWeight: 600
                    }}
                  >
                    Close Video
                  </button>
                </div>
              ) : (
                <div 
                  style={{
                    position: 'relative',
                    width: '100%',
                    height: '400px',
                    borderRadius: '20px',
                    backgroundColor: 'var(--bg-solid)',
                    border: '1px solid var(--border-color)',
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'zoom-in'
                  }}
                  onMouseMove={handleMouseMove}
                  onMouseLeave={handleMouseLeave}
                >
                  <img key={activeImage} className="gallery-photo" src={activeImage} alt={device.modelName} loading="lazy" style={{ maxHeight: '85%', maxWidth: '85%', objectFit: 'contain' }} />
                  <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 10, ...zoomStyle }} />
                  {device.videoUrl && (
                    <button 
                      onClick={() => setShowVideo(true)}
                      style={{
                        position: 'absolute', bottom: '16px', right: '16px', border: 'none',
                        backgroundColor: 'var(--primary)', color: 'white', width: '42px', height: '42px',
                        borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                        cursor: 'pointer', boxShadow: '0 4px 12px rgba(59, 130, 246, 0.4)'
                      }}
                      title="Play Video"
                    >
                      <Play size={18} fill="white" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Thumbnails row */}
            <div style={{ display: 'flex', gap: '12px', overflowX: 'auto', padding: '4px 0' }}>
              {device.images.map((img, index) => (
                <button
                  key={index}
                  onClick={() => {
                    setActiveImage(img);
                    setShowVideo(false);
                  }}
                  style={{
                    flex: '0 0 70px',
                    height: '70px',
                    borderRadius: '10px',
                    backgroundColor: 'var(--bg-solid)',
                    border: activeImage === img && !showVideo ? '2px solid var(--primary)' : '1px solid var(--border-color)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '6px',
                    overflow: 'hidden'
                  }}
                >
                  <img src={img} alt="thumbnail" loading="lazy" style={{ maxHeight: '100%', maxWidth: '100%', objectFit: 'contain' }} />
                </button>
              ))}
              {device.videoUrl && (
                <button
                  onClick={() => setShowVideo(true)}
                  style={{
                    flex: '0 0 70px', height: '70px', borderRadius: '10px',
                    backgroundColor: '#000', border: showVideo ? '2px solid var(--primary)' : '1px solid var(--border-color)',
                    cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: 'white', position: 'relative'
                  }}
                >
                  <Play size={20} fill="white" />
                  <span style={{ fontSize: '9px', position: 'absolute', bottom: '4px', left: '50%', transform: 'translateX(-50%)', fontWeight: 'bold' }}>VIDEO</span>
                </button>
              )}
            </div>
          </div>

          {/* Mobile Swipe Gallery */}
          <div className="mobile-only-flex" style={{ flexDirection: 'column', gap: '10px', width: '100%', maxWidth: '100%' }}>
            <div style={{ position: 'relative', width: '100%', maxWidth: '100%' }}>
              {showVideo && device.videoUrl ? (
                <div style={{
                  position: 'relative',
                  width: '100%',
                  height: 'clamp(210px, min(82vw, 46vh), 340px)',
                  borderRadius: '20px',
                  backgroundColor: 'black',
                  overflow: 'hidden'
                }}>
                  <video src={device.videoUrl} controls autoPlay style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                  <button 
                    onClick={() => setShowVideo(false)}
                    style={{
                      position: 'absolute', top: '10px', right: '10px', border: 'none',
                      backgroundColor: 'rgba(0,0,0,0.7)', color: 'white', padding: '6px 12px',
                      borderRadius: '20px', cursor: 'pointer', fontSize: '12px', fontWeight: 600,
                      zIndex: 10
                    }}
                    aria-label="Close video"
                  >
                    Close Video
                  </button>
                </div>
              ) : (
                <div 
                  ref={mobileGalleryRef} className="phone-gallery"
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    const idx = Math.round(el.scrollLeft / (el.clientWidth || 1));
                    if (idx !== mobileImageIndex && device.images[idx]) {
                      setMobileImageIndex(idx);
                      setActiveImage(device.images[idx]);
                    }
                  }}
                  style={{ 
                    display: 'flex', 
                    overflowX: 'auto', 
                    scrollSnapType: 'x mandatory', 
                    width: '100%', 
                    maxWidth: '100%', 
                    height: 'clamp(210px, min(82vw, 46vh), 340px)',
                    scrollbarWidth: 'none', 
                    border: '1px solid var(--border-color)', 
                    borderRadius: '20px', 
                    backgroundColor: 'var(--bg-solid)',
                    position: 'relative',
                    WebkitOverflowScrolling: 'touch',
                    boxSizing: 'border-box'
                  }}
                >
                  {device.images.map((img, i) => (
                    <div 
                      key={i} 
                      style={{ 
                        flex: '0 0 100%', 
                        width: '100%', 
                        minWidth: '100%', 
                        maxWidth: '100%', 
                        height: '100%', 
                        display: 'flex', 
                        alignItems: 'center', 
                        justifyContent: 'center', 
                        scrollSnapAlign: 'center',
                        padding: '16px',
                        boxSizing: 'border-box'
                      }}
                    >
                      <img 
                        src={img} 
                        alt={`${device.modelName} photo ${i + 1}`} 
                        loading={Math.abs(i - mobileImageIndex) <= 1 ? "eager" : "lazy"}
                        style={{ height: "90%", width: "90%", objectFit: "contain" }}
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Mobile Video Play Button */}
              {!showVideo && device.videoUrl && (
                <button 
                  onClick={() => setShowVideo(true)}
                  style={{
                    position: 'absolute', bottom: '12px', right: '12px', border: 'none',
                    backgroundColor: 'var(--primary)', color: 'white', width: '42px', height: '42px',
                    borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    cursor: 'pointer', boxShadow: '0 4px 12px rgba(59, 130, 246, 0.4)',
                    zIndex: 5
                  }}
                  title="Play Video"
                  aria-label="Play product video"
                >
                  <Play size={18} fill="white" />
                </button>
              )}

              {/* Mobile Image Counter Badge */}
              {!showVideo && device.images.length > 1 && (
                <div style={{
                  position: 'absolute',
                  top: '12px',
                  right: '12px',
                  backgroundColor: 'rgba(0,0,0,0.65)',
                  color: 'white',
                  fontSize: '11px',
                  fontWeight: 700,
                  padding: '3px 8px',
                  borderRadius: '12px',
                  pointerEvents: 'none',
                  zIndex: 5
                }}>
                  {mobileImageIndex + 1} / {device.images.length}
                </div>
              )}
            </div>

            {/* Swiping Dots */}
            {device.images.length > 1 && (
              <div className="gallery-dots">
                {device.images.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => {
                      setMobileImageIndex(i);
                      setActiveImage(device.images[i]);
                      if (mobileGalleryRef.current) {
                        mobileGalleryRef.current.scrollTo({
                          left: i * mobileGalleryRef.current.clientWidth,
                          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
                        });
                      }
                    }}
                    aria-pressed={mobileImageIndex === i}
                    aria-label={`Go to slide ${i + 1}`}
                  />
                ))}
              </div>
            )}

            {/* Mobile Thumbnails Strip */}
            <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', padding: '2px 0', width: '100%', maxWidth: '100%', scrollbarWidth: 'none' }}>
              {device.images.map((img, index) => (
                <button
                  key={index}
                  onClick={() => {
                    setActiveImage(img);
                    setMobileImageIndex(index);
                    setShowVideo(false);
                    if (mobileGalleryRef.current) {
                      mobileGalleryRef.current.scrollTo({
                        left: index * mobileGalleryRef.current.clientWidth,
                        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
                      });
                    }
                  }}
                  style={{
                    flex: '0 0 54px',
                    height: '54px',
                    borderRadius: '10px',
                    backgroundColor: 'var(--bg-solid)',
                    border: mobileImageIndex === index && !showVideo ? '2px solid var(--primary)' : '1px solid var(--border-color)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '4px',
                    boxSizing: 'border-box'
                  }}
                  aria-label={`Select view ${index + 1}`}
                >
                  <img src={img} alt="thumbnail" loading="lazy" style={{ maxHeight: '100%', maxWidth: '100%', objectFit: 'contain' }} />
                </button>
              ))}
              {device.videoUrl && (
                <button
                  onClick={() => setShowVideo(true)}
                  style={{
                    flex: '0 0 54px', height: '54px', borderRadius: '10px',
                    backgroundColor: '#000', border: showVideo ? '2px solid var(--primary)' : '1px solid var(--border-color)',
                    cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                    color: 'white', position: 'relative', padding: '4px', boxSizing: 'border-box'
                  }}
                  aria-label="Play video"
                >
                  <Play size={16} fill="white" />
                  <span style={{ fontSize: '8px', fontWeight: 'bold', marginTop: '2px' }}>VIDEO</span>
                </button>
              )}
            </div>
          </div>

        </div>

        {/* Right Column: Pricing & Spec Config */}
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <span style={{ fontSize: '14px', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>
              {device.brand}
            </span>
            <span style={{
              fontSize: '11px',
              backgroundColor: 'var(--border-color)',
              color: 'var(--text-main)',
              padding: '2px 8px',
              borderRadius: '10px',
              fontWeight: 'bold'
            }}>
              {getClassificationLabel()}
            </span>
          </div>

          <h1 style={{ fontSize: 'clamp(22px, 5vw, 28px)', fontWeight: 800, margin: '0 0 8px 0', lineHeight: 1.15, wordBreak: 'break-word' }}>
            {device.modelName}
          </h1>
          {overview && (
            <p style={{ fontSize: '14px', color: 'var(--text-muted)', marginBottom: '16px', overflowWrap: 'anywhere' }}>
              {overview}
            </p>
          )}

          {/* Pricing Info */}
          <div style={{ 
            backgroundColor: 'var(--bg-subtle)',
            borderRadius: '16px',
            padding: 'clamp(12px, 3.5vw, 20px)',
            border: '1px solid var(--border-color)',
            marginBottom: '24px',
            boxSizing: 'border-box',
            width: '100%',
            maxWidth: '100%'
          }}>
            {activeFlash && (
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                backgroundColor: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: 'var(--error)',
                padding: '4px 10px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 800,
                marginBottom: '10px'
              }}>
                <span>⚡ Limited Time Flash Deal • Save {activeFlash.discountPercentage}%</span>
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 'clamp(26px, 6vw, 32px)', fontWeight: 900, color: activeFlash ? 'var(--error)' : 'var(--text-main)' }}>
                ₹{effectivePrice.toLocaleString('en-IN')}
              </span>
              {device.price > effectivePrice && (
                <>
                  <span style={{ fontSize: '15px', textDecoration: 'line-through', color: 'var(--text-muted)' }}>
                    ₹{device.price.toLocaleString('en-IN')}
                  </span>
                  <span className="badge badge-sale" style={{ fontSize: '11px', backgroundColor: activeFlash ? 'var(--error)' : undefined }}>
                    {discountPercent}% OFF
                  </span>
                </>
              )}
            </div>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
              Inclusive of all taxes
            </p>
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '8px', 
              marginTop: '12px', 
              paddingTop: '12px', 
              borderTop: '1px solid var(--border-color)',
              fontSize: '13px',
              color: 'var(--success)',
              fontWeight: 600,
              flexWrap: 'wrap',
              wordBreak: 'break-word'
            }}>
              <Tag size={14} style={{ flexShrink: 0 }} />
              <span>No Cost EMI available from ₹{emiPrice.toLocaleString('en-IN')}/month. 100% Interest waiver.</span>
            </div>
          </div>

          {/* Color Selector */}
          <div style={{ marginBottom: '24px', width: '100%', maxWidth: '100%' }}>
            <span style={{ fontSize: '13px', fontWeight: 700, display: 'block', marginBottom: '8px' }}>
              Select Color: <span style={{ color: 'var(--text-muted)' }}>{selectedColor}</span>
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', width: '100%', maxWidth: '100%' }}>
              {device.colors.map(color => (
                <button
                  key={color}
                  onClick={() => setSelectedColor(color)}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '20px',
                    border: selectedColor === color ? '2px solid var(--primary)' : '1px solid var(--border-color)',
                    backgroundColor: selectedColor === color ? 'var(--bg-solid)' : 'var(--bg-subtle)',
                    color: selectedColor === color ? 'var(--primary)' : 'var(--text-main)',
                    cursor: 'pointer',
                    fontSize: '12px',
                    fontWeight: 600,
                    transition: 'all 0.2s',
                    boxSizing: 'border-box'
                  }}
                >
                  {color}
                </button>
              ))}
            </div>
          </div>

          {/* Delivery & Pincode Checker */}
          <div style={{ 
            border: '1px solid var(--border-color)',
            borderRadius: '16px',
            padding: '16px',
            marginBottom: '24px',
            backgroundColor: 'var(--bg-subtle)',
            boxSizing: 'border-box',
            width: '100%',
            maxWidth: '100%'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', fontWeight: 700 }}>
                <Truck size={18} style={{ color: 'var(--primary)' }} />
                <span>Delivery Serviceability Check</span>
              </span>
              {pincodeResult?.serviceable && (
                <span style={{ 
                  fontSize: '11px', 
                  color: 'var(--success)', 
                  fontWeight: 700, 
                  display: 'inline-flex', 
                  alignItems: 'center', 
                  gap: '4px',
                  backgroundColor: 'rgba(16, 185, 129, 0.1)',
                  padding: '2px 8px',
                  borderRadius: '10px'
                }}>
                  <Check size={12} strokeWidth={3} />
                  <span>Verified Serviceable</span>
                </span>
              )}
            </div>

            <form onSubmit={(e) => handlePincodeCheck(e)} style={{ display: 'flex', gap: '8px', width: '100%', maxWidth: '100%' }}>
              <div style={{ position: 'relative', flex: '1 1 auto', minWidth: 0 }}>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="postal-code"
                  placeholder="Enter 6-digit Pincode (e.g. 505327)"
                  value={pincode}
                  onChange={(e) => {
                    const clean = e.target.value.replace(/\D/g, '').slice(0, 6);
                    setPincode(clean);
                    if (pincodeError) setPincodeError('');
                    if (clean.length === 6) {
                      handlePincodeCheck(undefined, clean);
                    } else if (pincodeResult) {
                      setPincodeResult(null);
                    }
                  }}
                  className="input-field"
                  style={{
                    width: '100%',
                    minWidth: 0,
                    height: '44px',
                    padding: '8px 36px 8px 12px',
                    fontSize: '14px',
                    boxSizing: 'border-box',
                    borderColor: pincodeError ? 'var(--error)' : undefined
                  }}
                  maxLength={6}
                  aria-label="Delivery Pincode"
                />
                {pincode && (
                  <button
                    type="button"
                    onClick={handlePincodeClear}
                    style={{
                      position: 'absolute',
                      right: '8px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--text-muted)',
                      padding: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: '50%'
                    }}
                    title="Clear pincode"
                    aria-label="Clear pincode"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
              <button 
                type="submit" 
                className="premium-btn btn-primary"
                style={{ 
                  flexShrink: 0, 
                  height: '44px', 
                  padding: '0 18px', 
                  borderRadius: '10px', 
                  fontSize: '13px', 
                  fontWeight: 700 
                }}
              >
                Check
              </button>
            </form>

            {pincodeError && (
              <div style={{ fontSize: '12px', color: 'var(--error)', marginTop: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <AlertCircle size={14} />
                <span>{pincodeError}</span>
              </div>
            )}

            {/* Quick check chips */}
            <div style={{ marginTop: '12px' }}>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '6px' }}>
                Quick Check Locations:
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {[
                  { pin: '505327', label: '505327 (Jagitial HQ)' },
                  { pin: '500001', label: '500001 (Hyderabad)' },
                  { pin: '560001', label: '560001 (Bengaluru)' },
                  { pin: '400001', label: '400001 (Mumbai)' }
                ].map(item => (
                  <button
                    key={item.pin}
                    type="button"
                    onClick={() => handleQuickPincodeSelect(item.pin)}
                    style={{
                      border: pincode === item.pin ? '1px solid var(--primary)' : '1px solid var(--border-color)',
                      backgroundColor: pincode === item.pin ? 'rgba(59, 130, 246, 0.1)' : 'var(--bg-solid)',
                      color: pincode === item.pin ? 'var(--primary)' : 'var(--text-muted)',
                      fontSize: '11px',
                      padding: '4px 8px',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      fontWeight: 600,
                      transition: 'all 0.15s'
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {pincodeResult && (
              <div style={{ 
                marginTop: '12px', 
                padding: '12px', 
                borderRadius: '10px', 
                backgroundColor: pincodeResult.serviceable ? 'rgba(16, 185, 129, 0.08)' : 'rgba(239, 68, 68, 0.08)',
                border: pincodeResult.serviceable ? '1px solid rgba(16, 185, 129, 0.25)' : '1px solid rgba(239, 68, 68, 0.25)',
                fontSize: '12px'
              }}>
                <div style={{ 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'space-between', 
                  gap: '8px',
                  fontWeight: 700, 
                  color: pincodeResult.serviceable ? 'var(--success)' : 'var(--error)' 
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {pincodeResult.serviceable ? <Check size={16} strokeWidth={2.5} /> : <AlertCircle size={16} />}
                    <span>{pincodeResult.serviceable ? `Serviceable • ${pincodeResult.locationName}` : 'Location Currently Unserviceable'}</span>
                  </div>
                  {pincodeResult.serviceable && (
                    <span style={{ 
                      backgroundColor: pincodeResult.deliveryCharge === 0 ? 'rgba(16, 185, 129, 0.2)' : 'rgba(59, 130, 246, 0.15)',
                      color: pincodeResult.deliveryCharge === 0 ? 'var(--success)' : 'var(--primary)',
                      padding: '2px 8px',
                      borderRadius: '6px',
                      fontSize: '11px',
                      fontWeight: 800
                    }}>
                      {pincodeResult.deliveryCharge === 0 ? 'FREE DELIVERY' : `₹${pincodeResult.deliveryCharge} Delivery`}
                    </span>
                  )}
                </div>
                <div style={{ color: 'var(--text-main)', marginTop: '6px', lineHeight: 1.4 }}>
                  {pincodeResult.message}
                </div>
                {pincodeResult.serviceable ? (
                  <div style={{ fontWeight: 600, color: 'var(--primary)', marginTop: '6px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Truck size={14} />
                    <span>Estimated Delivery: {getEstimatedDateString(pincodeResult.estimatedDays)}</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleWhatsAppInquiry}
                    style={{
                      marginTop: '8px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      color: '#128C7E',
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      fontWeight: 700,
                      fontSize: '12px'
                    }}
                  >
                    <MessageCircle size={14} fill="#25D366" />
                    <span>Ask Store on WhatsApp if delivery can be arranged</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', gap: '12px', marginBottom: '12px' }}>
            <button
              onClick={handleAddToCart}
              disabled={device.stockCount === 0}
              className="premium-btn btn-secondary"
              style={{ flex: 1, padding: '12px', borderRadius: '12px', fontSize: '14px', opacity: device.stockCount === 0 ? 0.5 : 1 }}
            >
              <ShoppingCart size={16} />
              <span>Add to Cart</span>
            </button>

            <button
              onClick={handleBuyNow}
              disabled={device.stockCount === 0}
              className="premium-btn btn-primary"
              style={{ flex: 1.5, padding: '12px', borderRadius: '12px', fontSize: '14px', opacity: device.stockCount === 0 ? 0.5 : 1 }}
            >
              <span>Buy Now</span>
            </button>
          </div>

          {/* WhatsApp Product Inquiry Button */}
          <button
            onClick={handleWhatsAppInquiry}
            className="premium-btn btn-secondary"
            style={{
              width: '100%',
              padding: '12px',
              borderRadius: '12px',
              fontSize: '14px',
              borderColor: '#25D366',
              color: '#128C7E',
              backgroundColor: 'rgba(37, 211, 102, 0.08)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              fontWeight: 700,
              marginBottom: '24px'
            }}
          >
            <MessageCircle size={16} fill="#25D366" style={{ color: '#128C7E' }} />
            <span>Inquire on WhatsApp</span>
          </button>

          {/* Toolbar Ops */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', fontSize: '13px', color: 'var(--text-muted)', width: '100%', maxWidth: '100%', alignItems: 'center' }}>
            <button
              onClick={() => toggleWishlist(device.id)}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'none', border: 'none', cursor: 'pointer', color: isWishlisted ? 'var(--error)' : 'inherit' }}
            >
              <Heart size={16} fill={isWishlisted ? 'var(--error)' : 'none'} />
              <span>{isWishlisted ? 'Wishlisted' : 'Add to Wishlist'}</span>
            </button>

            <button
              onClick={handleCompareClick}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'none', border: 'none', cursor: 'pointer', color: isCompared ? 'var(--primary)' : 'inherit', fontWeight: isCompared ? 700 : 400 }}
            >
              <GitCompare size={16} />
              <span>{isCompared ? 'Comparing' : 'Compare Device'}</span>
            </button>

            {comparisonList.length > 0 && (
              <button
                onClick={() => navigateTo('compare')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  background: 'rgba(59, 130, 246, 0.12)',
                  border: '1px solid rgba(59, 130, 246, 0.28)',
                  color: 'var(--primary)',
                  padding: '4px 10px',
                  borderRadius: '14px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                <span>Open Compare Studio ({comparisonList.length})</span>
                <ChevronRight size={13} />
              </button>
            )}

            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <ShieldCheck size={16} />
              <span>{device.warranty}</span>
            </span>
          </div>

        </div>

      </div>

      {/* CLASSIFICATION SPECIFIC DETAILS */}
      <div className="glass-card" style={{ marginBottom: '40px', padding: 'clamp(16px, 4vw, 24px)', width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
        <h2 style={{ fontSize: '20px', fontWeight: 800, marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Info style={{ color: 'var(--primary)' }} size={20} />
          <span>Device Condition & Inventory Details</span>
        </h2>
        
        {/* Brand New sealed details */}
        {device.deviceType === 'brand_new' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '20px', fontSize: '13px', width: '100%', maxWidth: '100%' }}>
            <div>Factory Sealed: <strong>{device.factorySealed ? 'Yes (Unopened Box)' : 'No'}</strong></div>
            <div>Invoice Available: <strong>{device.invoiceAvailable ? 'Yes (Official Store Receipt)' : 'No'}</strong></div>
            <div>Brand Warranty: <strong>{device.officialBrandWarrantyAvailable ? `${device.warrantyDuration} Brand Warranty` : 'No'}</strong></div>
            {device.launchDate && <div>Official Launch Date: <strong>{new Date(device.launchDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</strong></div>}
          </div>
        )}

        {/* Used phone diagnostics */}
        {device.deviceType === 'used' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', width: '100%', maxWidth: '100%' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '16px', fontSize: '13px', borderBottom: '1px solid var(--border-color)', paddingBottom: '16px', width: '100%', maxWidth: '100%' }}>
              <div>Condition Grade: <strong>{getGradeText(device.deviceConditionGrade)}</strong></div>
              <div>Battery Health: <strong>{device.batteryHealth == null ? 'Not listed' : `${device.batteryHealth}%`}</strong></div>
              <div>Ownership: <strong style={{ textTransform: 'capitalize' }}>{device.ownershipDetails?.replace(/_/g, ' ')}</strong></div>
              <div>Usage Duration: <strong>{device.usedDuration}</strong></div>
              {device.originalPurchaseDate && <div>Original Purchase: <strong>{new Date(device.originalPurchaseDate).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</strong></div>}
              <div>Warranty Status: <strong>{warrantyLabel()}</strong></div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '20px', width: '100%', maxWidth: '100%' }}>
              {/* Accessory checks */}
              <div>
                <h4 style={{ fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '8px' }}>Accessories Included</h4>
                <ul style={{ paddingLeft: '16px', fontSize: '13px', display: 'flex', flexDirection: 'column', gap: '4px', wordBreak: 'break-word' }}>
                  <li>Box Available: <strong>{device.boxAvailable ? 'Yes' : 'No'}</strong></li>
                  <li>Original Charger: <strong>{device.originalChargerAvailable ? 'Yes' : 'No'}</strong></li>
                  <li>Original USB Cable: <strong>{device.originalCableAvailable ? 'Yes' : 'No'}</strong></li>
                  <li>Earphones: <strong>{device.earphonesAvailable ? 'Yes' : 'No'}</strong></li>
                  <li>Back Cover: <strong>{device.backCoverAvailable ? 'Yes' : 'No'}</strong></li>
                  <li>Screen Guard Installed: <strong>{device.screenGuardApplied ? 'Yes' : 'No'}</strong></li>
                </ul>
              </div>

              {/* Hardware diagnostics */}
              <div>
                <h4 style={{ fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '8px' }}>Cosmetic Conditions</h4>
                <ul style={{ paddingLeft: '16px', fontSize: '13px', display: 'flex', flexDirection: 'column', gap: '4px', wordBreak: 'break-word' }}>
                  <li style={{ textTransform: 'capitalize' }}>Display Screen: <strong>{device.displayCondition?.replace('_', ' ')}</strong></li>
                  <li style={{ textTransform: 'capitalize' }}>Frame / Border: <strong>{device.frameCondition?.replace('_', ' ')}</strong></li>
                  <li style={{ textTransform: 'capitalize' }}>Back Glass Panel: <strong>{device.backPanelCondition?.replace('_', ' ')}</strong></li>
                  <li style={{ textTransform: 'capitalize' }}>Face ID / Fingerprint: <strong>{device.biometricStatus?.replace('_', ' ')}</strong></li>
                  <li style={{ textTransform: 'capitalize' }}>Camera Condition: <strong>{device.cameraCondition?.replace('_', ' ')}</strong></li>
                  <li style={{ textTransform: 'capitalize' }}>Speaker Sound: <strong>{device.speakerCondition?.replace('_', ' ')}</strong></li>
                </ul>
              </div>

              {/* Repairs & Notes */}
              <div>
                <h4 style={{ fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '8px' }}>Repair Logs & Unlock</h4>
                <ul style={{ paddingLeft: '16px', fontSize: '13px', display: 'flex', flexDirection: 'column', gap: '4px', wordBreak: 'break-word' }}>
                  <li style={{ textTransform: 'capitalize' }}>Carrier / SIM Lock: <strong>{device.networkLockStatus?.replace('_', ' ')}</strong></li>
                  <li style={{ textTransform: 'capitalize' }}>Repair History: <strong>{device.repairHistory?.replace('_', ' ')}</strong></li>
                  {device.repairDescription && <li>Repair notes: <em>{device.repairDescription}</em></li>}
                </ul>
              </div>
            </div>

            {/* Quality Checklist */}
            {device.qualityCheckStatus && device.qualityCheckStatus.length > 0 && (
              <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px', width: '100%', maxWidth: '100%' }}>
                <h4 style={{ fontSize: '12px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '10px' }}>SriSai Lab Quality Checklists (Pass Status)</h4>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', width: '100%', maxWidth: '100%' }}>
                  {device.qualityCheckStatus.map(chk => (
                    <span key={chk} style={{
                      fontSize: '11px',
                      backgroundColor: 'rgba(16, 185, 129, 0.1)',
                      color: 'var(--success)',
                      padding: '4px 10px',
                      borderRadius: '6px',
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}>
                      <Check size={10} strokeWidth={4} />
                      <span>{chk}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Open Box */}
        {device.deviceType === 'open_box' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '20px', fontSize: '13px', width: '100%', maxWidth: '100%' }}>
            <div>Box Included: <strong>{device.openBoxBoxAvailable ? 'Yes' : 'No'}</strong></div>
            <div>All Inbox Accessories: <strong>{device.openBoxAccessoriesAvailable ? 'Yes' : 'No'}</strong></div>
            <div>Remaining Warranty: <strong>{device.openBoxWarrantyRemaining}</strong></div>
            {device.openBoxActivationDate && <div>Activation Date: <strong>{new Date(device.openBoxActivationDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</strong></div>}
            {device.openBoxReason && <div style={{ gridColumn: '1 / -1' }}>Reason for Open Box: <em>{device.openBoxReason}</em></div>}
          </div>
        )}

        {/* Refurbished */}
        {device.deviceType === 'refurbished' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '20px', fontSize: '13px', width: '100%', maxWidth: '100%' }}>
            <div>Refurbished Grade: <strong>{device.refurbishedGrade}</strong></div>
            <div>Refurbished By: <strong>{device.refurbishedBy}</strong></div>
            <div>Warranty Offered: <strong>{device.refurbishedWarrantyOffered}</strong></div>
            {device.refurbishedDate && <div>Refurbishment Date: <strong>{new Date(device.refurbishedDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</strong></div>}
            {device.refurbishedPartsReplaced && <div style={{ gridColumn: '1 / -1' }}>Parts Repaired / Replaced: <strong>{device.refurbishedPartsReplaced}</strong></div>}
          </div>
        )}

        {/* Demo Unit */}
        {device.deviceType === 'demo_unit' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '20px', fontSize: '13px', width: '100%', maxWidth: '100%' }}>
            <div>Store Demo Duration: <strong>{device.demoStoreUsageDuration}</strong></div>
            <div>Total Screen Usage: <strong>{device.demoUsageHours}</strong></div>
            <div>Cosmetic State: <strong>{device.demoPhysicalCondition}</strong></div>
            <div>Warranty status: <strong>{device.demoWarrantyStatus}</strong></div>
          </div>
        )}

      </div>

      {/* Mid Section: Features Overview */}
      <div className="glass-card" style={{ marginBottom: '40px', padding: 'clamp(16px, 4vw, 24px)', width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
        <h2 style={{ fontSize: '20px', fontWeight: 800, marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Sparkles style={{ color: 'var(--accent)' }} size={20} />
          <span>Product Key Features</span>
        </h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: '16px', width: '100%', maxWidth: '100%' }}>
          {device.features.map((feature, idx) => (
            <div key={idx} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
              <div style={{ 
                color: 'var(--success)', 
                backgroundColor: 'rgba(16, 185, 129, 0.1)', 
                borderRadius: '50%',
                padding: '4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                <Check size={14} />
              </div>
              <p style={{ fontSize: '13px', color: 'var(--text-main)', lineHeight: 1.4, wordBreak: 'break-word' }}>{feature}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Specifications Table */}
      <div className="glass-card" style={{ marginBottom: '40px', padding: 'clamp(16px, 4vw, 24px)', width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
        <h2 style={{ fontSize: '20px', fontWeight: 800, marginBottom: '20px' }}>Technical Specifications</h2>
        <div style={{ overflowX: 'auto', width: '100%', maxWidth: '100%', WebkitOverflowScrolling: 'touch' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'left', tableLayout: 'auto' }}>
            <tbody>
              {Object.entries(specs).map(([key, value]) => (
                <tr key={key} style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <td style={{ 
                    padding: '12px 10px', 
                    fontWeight: 700, 
                    color: 'var(--text-muted)', 
                    width: '35%',
                    minWidth: '90px',
                    wordBreak: 'break-word',
                    textTransform: 'capitalize' 
                  }}>
                    {key === 'ram' ? 'RAM' : key.replace(/([A-Z])/g, ' $1')}
                  </td>
                  <td style={{ padding: '12px 10px', color: 'var(--text-main)', wordBreak: 'break-word' }}>
                    {value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recommendations Slider: Related Devices */}
      {relatedProducts.length > 0 && (
        <section style={{ marginBottom: '40px', width: '100%', maxWidth: '100%' }}>
          <h2 style={{ fontSize: '20px', fontWeight: 800, marginBottom: '16px' }}>More from {device.brand}</h2>
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 200px), 1fr))', 
            gap: '16px',
            width: '100%',
            maxWidth: '100%'
          }}>
            {relatedProducts.map(d => (
              <div 
                key={d.id} 
                className="glass-card" 
                onClick={() => {
                  navigateTo(`product/${d.id}`);
                  window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
                }} 
                style={{ cursor: 'pointer', padding: '16px', display: 'flex', flexDirection: 'column' }}
              >
                <img src={d.images[0]} alt={d.modelName} loading="lazy" style={{ height: '120px', objectFit: 'contain', margin: '10px auto', maxWidth: '100%' }} />
                <h4 style={{ fontSize: '14px', margin: '12px 0 4px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.modelName}</h4>
                <div style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '14px' }}>₹{d.offerPrice.toLocaleString('en-IN')}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recommendations Slider: Similar Price range */}
      {similarProducts.length > 0 && (
        <section style={{ marginBottom: '40px', width: '100%', maxWidth: '100%' }}>
          <h2 style={{ fontSize: '20px', fontWeight: 800, marginBottom: '16px' }}>Similar Smartphones</h2>
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 200px), 1fr))', 
            gap: '16px',
            width: '100%',
            maxWidth: '100%'
          }}>
            {similarProducts.map(d => (
              <div 
                key={d.id} 
                className="glass-card" 
                onClick={() => {
                  navigateTo(`product/${d.id}`);
                  window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
                }} 
                style={{ cursor: 'pointer', padding: '16px', display: 'flex', flexDirection: 'column' }}
              >
                <img src={d.images[0]} alt={d.modelName} loading="lazy" style={{ height: '120px', objectFit: 'contain', margin: '10px auto', maxWidth: '100%' }} />
                <h4 style={{ fontSize: '14px', margin: '12px 0 4px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.modelName}</h4>
                <div style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '14px' }}>₹{d.offerPrice.toLocaleString('en-IN')}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recommendations Slider: Recently Viewed */}
      {viewedDevices.length > 0 && (
        <section style={{ marginBottom: '40px', width: '100%', maxWidth: '100%' }}>
          <h2 style={{ fontSize: '20px', fontWeight: 800, marginBottom: '16px' }}>Recently Viewed Products</h2>
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 200px), 1fr))', 
            gap: '16px',
            width: '100%',
            maxWidth: '100%'
          }}>
            {viewedDevices.map(d => (
              <div 
                key={d.id} 
                className="glass-card" 
                onClick={() => {
                  navigateTo(`product/${d.id}`);
                  window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
                }} 
                style={{ cursor: 'pointer', padding: '16px', display: 'flex', flexDirection: 'column' }}
              >
                <img src={d.images[0]} alt={d.modelName} loading="lazy" style={{ height: '120px', objectFit: 'contain', margin: '10px auto', maxWidth: '100%' }} />
                <h4 style={{ fontSize: '14px', margin: '12px 0 4px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.modelName}</h4>
                <div style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '14px' }}>₹{d.offerPrice.toLocaleString('en-IN')}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Mobile Sticky Actions Bar */}
      <div 
        className="mobile-only product-actions"
        style={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          width: '100%',
          maxWidth: '100vw',
          boxSizing: 'border-box',
          backgroundColor: 'var(--bg-surface)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          borderTop: '1px solid var(--border-color)',
          padding: '10px 16px',
          paddingBottom: 'calc(10px + env(safe-area-inset-bottom, 0px))',
          zIndex: 100,
          boxShadow: '0 -4px 20px rgba(0,0,0,0.1)'
        }}
      >
        <div style={{ display: 'flex', gap: '8px', width: '100%', maxWidth: '100%', alignItems: 'center' }}>
          <button
            onClick={handleWhatsAppInquiry}
            className="premium-btn btn-secondary"
            style={{ 
              padding: '10px', 
              borderRadius: '12px', 
              borderColor: '#25D366', 
              color: '#128C7E', 
              backgroundColor: 'rgba(37, 211, 102, 0.08)', 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center', 
              width: '44px', 
              height: '44px', 
              minWidth: '44px',
              flexShrink: 0
            }}
            title="Inquire on WhatsApp"
            aria-label="Inquire about this product on WhatsApp"
          >
            <MessageCircle size={20} fill="#25D366" style={{ color: '#128C7E' }} />
          </button>
          <button
            onClick={handleAddToCart}
            disabled={device.stockCount === 0}
            className="premium-btn btn-secondary"
            style={{ 
              flex: 1, 
              height: '44px', 
              borderRadius: '12px', 
              fontSize: '13px', 
              fontWeight: 700,
              opacity: device.stockCount === 0 ? 0.5 : 1,
              whiteSpace: 'nowrap'
            }}
            aria-label="Add product to cart"
          >
            <ShoppingCart size={16} />
            <span>Add to Cart</span>
          </button>
          <button
            onClick={handleBuyNow}
            disabled={device.stockCount === 0}
            className="premium-btn btn-primary"
            style={{ 
              flex: 1.3, 
              height: '44px', 
              borderRadius: '12px', 
              fontSize: '13px', 
              fontWeight: 700,
              opacity: device.stockCount === 0 ? 0.5 : 1,
              whiteSpace: 'nowrap'
            }}
            aria-label="Buy product now"
          >
            Buy Now
          </button>
        </div>
      </div>

    </div>
  );
};
