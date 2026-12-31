import { api, ApiClientError, timeoutSignal } from '../lib/api-client';
import type { CouponQuote } from '../coupons';
import React, { useState } from 'react';
import { CheckoutCheck } from './CheckoutCheck';
import { testCheckout } from '../lib/cashfree';
import { useApp } from '../context/AppContext';
import { checkPincodeServiceability } from '../utils/pincodeService';
import { X, Plus, Minus, Trash, ShoppingBag, CreditCard, Tag, MapPin, Store, ChevronLeft, Sparkles } from 'lucide-react';
import { Address, Order } from '../types';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenLogin: () => void;
  onOpenAddress: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({ 
  isOpen, onClose, onOpenLogin
}) => {
  const { 
    cart, devices, accessories, flashSales, updateCartQty, removeFromCart, selectedAddress, setSelectedAddress,
    currentUser, createOrder, navigateTo, addresses, addAddress, storeSettings, showToast
  } = useApp();

  const [coupon, setCoupon] = useState('');
  const [verification, setVerification] = useState<string|null>(null);
  const [sandboxEnabled, setSandboxEnabled] = useState(false);
  const [challenge, resetChallenge] = useState(0);
  const [paying, setPaying] = useState(false);
  const [quote, setQuote] = useState<(CouponQuote & {cartKey: string}) | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [orderSuccess, setOrderSuccess] = useState<Order | null>(null);

  // Checkout Wizard States
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [deliveryType, setDeliveryType] = useState<'home_delivery' | 'store_pickup'>('home_delivery');
  const [paymentMethod, setPaymentMethod] = useState<Order['paymentMethod']>('cod');
  const sandboxMethods = sandboxEnabled ? [{ name: 'Cashfree (test only)', key: 'upi' }] : [];
  const [pickupDate, setPickupDate] = useState('');
  const [pickupTime, setPickupTime] = useState('10:00 AM - 1:00 PM');
  
  // Custom New Address fields in wizard
  const [showNewAddressForm, setShowNewAddressForm] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [alternatePhone, setAlternatePhone] = useState('');
  const [houseNumber, setHouseNumber] = useState('');
  const [apartmentName, setApartmentName] = useState('');
  const [streetName, setStreetName] = useState('');
  const [landmark, setLandmark] = useState('');
  const [areaColony, setAreaColony] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [state, setState] = useState('');
  const [pincode, setPincode] = useState('');
  const [googleMapsLink, setGoogleMapsLink] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [preferredTimeSlot, setPreferredTimeSlot] = useState('Anytime (9 AM - 7 PM)');
  const [pincodeWarning, setPincodeWarning] = useState<string | null>(null);

  if (!isOpen) return null;

  // Resolve Cart Items details
  const cartWithDetails = cart.map(item => {
    const device = devices.find(d => d.id === item.deviceId);
    const accessory = !device ? accessories.find(a => a.id === item.deviceId) : null;
    
    if (device) {
      const activeFlash = flashSales?.find(fs => 
        fs.deviceId === device.id && 
        fs.enabled && new Date(fs.startTime).getTime() <= Date.now() &&
        new Date(fs.endTime).getTime() > Date.now() && 
        (fs.stockLimit === 0 || fs.soldCount < fs.stockLimit)
      );
      const effectivePrice = activeFlash && activeFlash.discountPercentage > 0
        ? Math.round(device.price * (1 - activeFlash.discountPercentage / 100))
        : device.offerPrice;

      return {
        ...item,
        name: device.modelName,
        brand: device.brand,
        image: device.images[0] || 'logo.jpg',
        price: effectivePrice,
        isFlashSale: !!activeFlash,
        stockCount: device.stockCount,
        ram: device.ram,
        storage: device.storage,
        isAccessory: false
      };
    } else if (accessory) {
      return {
        ...item,
        name: accessory.name,
        brand: accessory.brand,
        image: accessory.images[0] || 'logo.jpg',
        price: accessory.offerPrice,
        stockCount: accessory.stockCount,
        ram: 'N/A',
        storage: 'N/A',
        isAccessory: true
      };
    }
    return null;
  }).filter(Boolean) as Array<{
    deviceId: string;
    quantity: number;
    selectedColor: string;
    name: string;
    brand: string;
    image: string;
    price: number;
    stockCount: number;
    ram: string;
    storage: string;
    isAccessory: boolean;
  }>;

  // Calculations
  const subtotal = cartWithDetails.reduce((acc, item) => acc + (item.price * item.quantity), 0);
  
  const cartLines = cart.map(({deviceId, quantity}) => ({deviceId, quantity}));
  const cartKey = JSON.stringify(cartLines);
  const staleQuote = quote && (quote.cartKey !== cartKey || quote.subtotal !== subtotal);
  const shippingApplies = deliveryType === 'home_delivery' && (!selectedAddress ||
    checkPincodeServiceability(selectedAddress.pincode, subtotal).deliveryCharge > 0);
  const applied = staleQuote || (quote?.freeShipping && !shippingApplies) ? null : quote;
  const discount = applied?.discount ?? 0;

  // Delivery estimation from pincode
  let deliveryFee = 0;

  if (selectedAddress && deliveryType === 'home_delivery') {
    const serviceRes = checkPincodeServiceability(selectedAddress.pincode, subtotal - discount);
    if (serviceRes.serviceable) {
      deliveryFee = serviceRes.deliveryCharge;
      if (applied?.freeShipping) {
        deliveryFee = 0;
      }
    }
  }

  const gstAmount = Math.round((subtotal - discount) * 18 / 118); // inclusive breakdown
  const grandTotal = subtotal - discount + deliveryFee;

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (checkingCoupon || !coupon.trim()) return;
    setCheckingCoupon(true);
    setCouponError(null);
    try {
      const result = await api.post<CouponQuote>('/api/coupons/quote', {
        code: coupon.trim(), cart: cartLines
      }, { signal: timeoutSignal(12000) });
      if (result.subtotal !== subtotal) throw new Error('Cart prices changed. Refresh your cart.');
      setQuote({ ...result, cartKey });
    } catch (err) {
      setQuote(null);
      setCouponError(err instanceof ApiClientError && err.status >= 500
        ? 'Coupon checks are temporarily unavailable. Try again later.'
        : err instanceof Error ? err.message : 'Unable to verify this code.');
    } finally {
      setCheckingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    setQuote(null);
    setCoupon('');
    setCouponError(null);
  };

  const checkoutError = (error: unknown) => {
    if (error instanceof ApiClientError && error.code === 'COUPON_UNAVAILABLE') {
      setIsCheckingOut(false);
      setQuote(null);
      setCouponError(error.message);
    } else {
      alert(error instanceof Error ? error.message : 'Check My Orders before retrying.');
    }
  };

  const handlePincodeChangeInCheckout = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '').slice(0, 6);
    setPincode(val);

    if (val.length === 6) {
      const res = checkPincodeServiceability(val, 0);
      if (!res.serviceable) {
        setPincodeWarning(`Warning: ${res.message}`);
      } else {
        setPincodeWarning(null);
        setCity(res.locationName.split(' ')[0] || '');
        setDistrict(res.locationName.split(' ')[0] || '');
        setState(val.startsWith('505') || val.startsWith('506') || val.startsWith('500') ? 'Telangana' : '');
      }
    } else {
      setPincodeWarning(null);
    }
  };

  const handleNewAddressSubmitInCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName || !phone || !pincode || !houseNumber || !streetName || !areaColony || !city || !state) {
      alert('Please fill out all required address fields.');
      return;
    }

    const res = checkPincodeServiceability(pincode, 0);
    if (!res.serviceable) {
      alert(`Pincode Error: ${res.message}. We cannot deliver to unserviceable pincodes.`);
      return;
    }

    addAddress({
      fullName,
      phone,
      alternatePhone: alternatePhone || undefined,
      houseNumber,
      apartmentName: apartmentName || undefined,
      streetName,
      landmark: landmark || undefined,
      areaColony,
      city,
      district: district || undefined,
      state,
      pincode,
      isDefault: false,
      googleMapsLink: googleMapsLink || undefined,
      deliveryInstructions: deliveryInstructions || undefined,
      preferredTimeSlot
    });

    // Reset Address Form States
    setFullName('');
    setPhone('');
    setAlternatePhone('');
    setHouseNumber('');
    setApartmentName('');
    setStreetName('');
    setLandmark('');
    setAreaColony('');
    setCity('');
    setDistrict('');
    setState('');
    setPincode('');
    setGoogleMapsLink('');
    setDeliveryInstructions('');
    setPreferredTimeSlot('Anytime (9 AM - 7 PM)');
    setShowNewAddressForm(false);
  };

  const online = paymentMethod !== 'cod' && paymentMethod !== 'store_payment';
  const handlePlaceOrder = async () => {
    if (staleQuote || checkingCoupon || paying || verification === null || (online && !sandboxEnabled)) return;
    if (!currentUser) {
      onOpenLogin();
      return;
    }

    if (deliveryType === 'home_delivery' && !selectedAddress) {
      alert('Please select or add a delivery address.');
      return;
    }

    if (deliveryType === 'store_pickup' && (!pickupDate || !pickupTime)) {
      alert('Please select a pickup date and time.');
      return;
    }

    if (online) {
      setPaying(true);
      try {
        const paid = await testCheckout({
          cart: cart.map(({deviceId, quantity}) => ({deviceId, quantity})),
          pin: selectedAddress?.pincode, pickup: deliveryType === 'store_pickup',
          coupon: applied?.code ?? null, paise: Math.round(grandTotal * 100)
        }, verification);
        showToast(paid ? 'Sandbox payment verified. No real order placed.' : 'Sandbox payment not confirmed.', paid ? 'success' : 'info');
      } catch (error) {
        checkoutError(error);
      } finally {
        setVerification(null);
        resetChallenge(n => n + 1);
        setPaying(false);
      }
      return;
    }

    // Set fallback default address for store pickup so createOrder succeeds
    const dummyAddr: Address = selectedAddress || addresses[0] || {
      id: 'addr-pickup',
      fullName: currentUser.name || 'Store Customer',
      phone: currentUser.mobileNumber || '9876543210',
      pincode: '505327',
      addressLine: `Store Pickup - ${storeSettings.storeName} (${storeSettings.storeAddress})`,
      city: 'Jagitial',
      state: 'Telangana',
      isDefault: false
    };

    // Determine preorder
    const isPreorder = cartWithDetails.some(item => !item.isAccessory && item.stockCount === 0);

    setPaying(true);
    try {
      const order = await createOrder(
        deliveryType === 'home_delivery' ? selectedAddress! : dummyAddr,
        applied,
        deliveryType,
        paymentMethod,
        isPreorder,
        deliveryType === 'store_pickup' ? pickupDate : undefined,
        deliveryType === 'store_pickup' ? pickupTime : undefined, verification
      );

      if (order) {
        setOrderSuccess(order);
        handleRemoveCoupon();
        setIsCheckingOut(false);
      } else {
        alert('Failed to process order. Please verify pincode serviceability.');
      }
    } catch (error) {
      checkoutError(error);
    } finally {
      setVerification(null);
      resetChallenge(n => n + 1);
      setPaying(false);
    }
  };

  const handleStartCheckout = () => {
    if (!currentUser) {
      onOpenLogin();
      return;
    }
    setVerification(null);
    setSandboxEnabled(false);
    setPaymentMethod(deliveryType === 'store_pickup' ? 'store_payment' : 'cod');
    setIsCheckingOut(true);
  };

  if (orderSuccess) {
    return (
      <div className="mobile-sheet-backdrop animate-fade">
        <div role="status" className="mobile-sheet-panel is-narrow checkout-confirmed" style={{
          textAlign: 'center',
          padding: '32px 22px',
          alignItems: 'center',
          gap: '16px'
        }}>
          <div style={{
            width: '60px',
            height: '60px',
            borderRadius: '50%',
            backgroundColor: 'rgba(16, 185, 129, 0.15)',
            color: 'var(--success)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <ShoppingBag size={30} />
          </div>
          <h2 style={{ fontSize: '22px', fontWeight: 800 }}>Order Confirmed!</h2>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            Thank you for shopping at Sri Sai Mobiles. Your order has been registered successfully.
          </p>
          <div style={{
            backgroundColor: 'var(--bg-subtle)',
            border: '1px solid var(--border-color)',
            borderRadius: '12px',
            padding: '12px 16px',
            width: '100%',
            fontSize: '13px',
            textAlign: 'left',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px'
          }}>
            <div>Order ID: <strong>{orderSuccess.id}</strong></div>
            {orderSuccess.deliveryType === 'home_delivery' ? (
              <>
                <div>Delivery Type: <strong>Home Delivery</strong></div>
                <div>Address: {orderSuccess.shippingAddress.fullName} ({orderSuccess.shippingAddress.pincode})</div>
                <div>Expected Delivery: <strong>{orderSuccess.estimatedDeliveryDate}</strong></div>
              </>
            ) : (
              <>
                <div>Delivery Type: <strong>Store Pickup</strong></div>
                <div>Pickup OTP: <strong style={{ color: 'var(--primary)', letterSpacing: '0.1em' }}>{orderSuccess.pickupOtp}</strong></div>
                <div>Pickup Schedule: <strong>{orderSuccess.pickupDate} ({orderSuccess.pickupTime})</strong></div>
              </>
            )}
            <div>Payment Mode: <strong style={{ textTransform: 'uppercase' }}>{orderSuccess.paymentMethod}</strong></div>
            <div>Grand Total: <strong>₹{orderSuccess.total.toLocaleString('en-IN')}</strong></div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
            <button
              onClick={() => {
                setOrderSuccess(null);
                onClose();
                navigateTo('orders');
              }}
              className="premium-btn btn-primary"
              style={{ width: '100%', borderRadius: '12px', padding: '12px', fontWeight: 800 }}
            >
              Track Order Live
            </button>
            <button
              onClick={() => {
                setOrderSuccess(null);
                onClose();
                navigateTo('home');
              }}
              className="premium-btn btn-secondary"
              style={{ width: '100%', borderRadius: '12px', padding: '10px' }}
            >
              Continue Shopping
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="cart-drawer-backdrop animate-fade" onClick={onClose}>
      
      {/* Drawer Body */}
      <div 
        onClick={(e) => e.stopPropagation()}
        className="glass cart-drawer-panel animate-drawer-right"
      >
        
        {/* Header */}
        <div className="cart-drawer-header">
          {isCheckingOut ? (
            <button 
              onClick={() => setIsCheckingOut(false)}
              className="btn-compact"
              style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'none', border: 'none', color: 'var(--primary)', cursor: 'pointer', fontWeight: 700, fontSize: '14px' }}
            >
              <ChevronLeft size={16} />
              <span>Back to Cart</span>
            </button>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ShoppingBag size={20} style={{ color: 'var(--primary)' }} />
              <h2 style={{ fontSize: '18px', fontWeight: 800 }}>Your Cart</h2>
              <span style={{ fontSize: '11px', backgroundColor: 'var(--border-color)', padding: '2px 8px', borderRadius: '10px', fontWeight: 'bold' }}>
                {cartWithDetails.length} Items
              </span>
            </div>
          )}
          <button 
            onClick={onClose}
            aria-label="Close cart"
            className="modal-close-btn btn-compact"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content area */}
        <div className="cart-drawer-body">
          
          {/* STEP 1: CART OVERVIEW */}
          {!isCheckingOut ? (
            cartWithDetails.length === 0 ? (
              <div style={{
                textAlign: 'center',
                padding: '60px 0',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '12px',
                color: 'var(--text-muted)'
              }}>
                <ShoppingBag size={48} strokeWidth={1} />
                <p>Your shopping cart is empty.</p>
                <button 
                  onClick={onClose} 
                  className="premium-btn btn-primary"
                  style={{ borderRadius: '20px', fontSize: '12px' }}
                >
                  Browse Products
                </button>
              </div>
            ) : (
              cartWithDetails.map(item => (
                <div 
                  key={`${item.deviceId}-${item.selectedColor}`}
                  style={{
                    display: 'flex',
                    gap: '12px',
                    borderBottom: '1px solid var(--border-color)',
                    paddingBottom: '16px'
                  }}
                >
                  <img 
                    src={item.image} 
                    alt={item.name} 
                    style={{ width: '60px', height: '60px', objectFit: 'contain', backgroundColor: 'var(--bg-subtle)', borderRadius: '8px', padding: '4px' }}
                  />
                  
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <h4 style={{ fontSize: '13px', fontWeight: 700, margin: 0 }}>{item.brand} {item.name}</h4>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      Color: {item.selectedColor} {!item.isAccessory && `• RAM/ROM: ${item.ram}/${item.storage}`}
                    </div>
                    
                    {/* Quantity Control */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        border: '1px solid var(--border-color)',
                        borderRadius: '6px',
                        overflow: 'hidden'
                      }}>
                        <button 
                          onClick={() => updateCartQty(item.deviceId, item.selectedColor, item.quantity - 1)}
                          aria-label={`Decrease quantity of ${item.name}`}
                          className="btn-compact"
                          style={{ border: 'none', background: 'none', cursor: 'pointer', padding: '6px 10px', minHeight: '30px', display: 'flex', alignItems: 'center' }}
                        >
                          <Minus size={12} />
                        </button>
                        <span style={{ padding: '0 8px', fontSize: '12px', fontWeight: 600 }}>{item.quantity}</span>
                        <button 
                          onClick={() => updateCartQty(item.deviceId, item.selectedColor, item.quantity + 1)}
                          aria-label={`Increase quantity of ${item.name}`}
                          className="btn-compact"
                          style={{ border: 'none', background: 'none', cursor: 'pointer', padding: '6px 10px', minHeight: '30px', display: 'flex', alignItems: 'center' }}
                        >
                          <Plus size={12} />
                        </button>
                      </div>

                      <button 
                        onClick={() => removeFromCart(item.deviceId, item.selectedColor)}
                        aria-label={`Remove ${item.name} from cart`}
                        className="btn-compact"
                        style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '6px', minHeight: '30px' }}
                        onMouseEnter={(e) => e.currentTarget.style.color = 'var(--error)'}
                        onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
                      >
                        <Trash size={12} />
                      </button>
                    </div>
                  </div>

                  <div style={{ textAlign: 'right', fontWeight: 700, fontSize: '13px' }}>
                    ₹{(item.price * item.quantity).toLocaleString('en-IN')}
                  </div>
                </div>
              ))
            )
          ) : (
            
            /* STEP 2: CHECKOUT WIZARD */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              
              {/* Delivery Type Switch */}
              <div>
                <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '8px' }}>Delivery Method</span>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <button
                    onClick={() => { setDeliveryType('home_delivery'); setPaymentMethod('cod'); }}
                    style={{
                      padding: '12px', borderRadius: '12px', border: deliveryType === 'home_delivery' ? '2px solid var(--primary)' : '1px solid var(--border-color)',
                      backgroundColor: deliveryType === 'home_delivery' ? 'rgba(59, 130, 246, 0.05)' : 'transparent',
                      cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600
                    }}
                  >
                    <MapPin size={18} style={{ color: deliveryType === 'home_delivery' ? 'var(--primary)' : 'inherit' }} />
                    <span>Home Delivery</span>
                  </button>
                  <button
                    onClick={() => { setDeliveryType('store_pickup'); setPaymentMethod('store_payment'); }}
                    style={{
                      padding: '12px', borderRadius: '12px', border: deliveryType === 'store_pickup' ? '2px solid var(--primary)' : '1px solid var(--border-color)',
                      backgroundColor: deliveryType === 'store_pickup' ? 'rgba(59, 130, 246, 0.05)' : 'transparent',
                      cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600
                    }}
                  >
                    <Store size={18} style={{ color: deliveryType === 'store_pickup' ? 'var(--primary)' : 'inherit' }} />
                    <span>Store Pickup</span>
                  </button>
                </div>
              </div>

              {/* HOME DELIVERY SPECIFICS */}
              {deliveryType === 'home_delivery' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  
                  {/* Address Selection */}
                  {!showNewAddressForm ? (
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                        <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Shipping Address</span>
                        <button onClick={() => setShowNewAddressForm(true)} style={{ background: 'none', border: 'none', color: 'var(--primary)', cursor: 'pointer', fontSize: '12px', fontWeight: 600 }}>+ Add New</button>
                      </div>

                      {addresses.length === 0 ? (
                        <div style={{ padding: '14px', border: '1px dashed var(--border-color)', borderRadius: '12px', textAlign: 'center', fontSize: '12px' }}>
                          No addresses found. Please click add new address.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          {addresses.map(addr => {
                            const isSelected = selectedAddress?.id === addr.id;
                            return (
                              <div
                                key={addr.id}
                                onClick={() => setSelectedAddress(addr)}
                                style={{
                                  padding: '12px', border: isSelected ? '2px solid var(--primary)' : '1px solid var(--border-color)',
                                  borderRadius: '12px', backgroundColor: isSelected ? 'rgba(59,130,246,0.02)' : 'var(--bg-subtle)',
                                  cursor: 'pointer', display: 'flex', gap: '10px', fontSize: '12px'
                                }}
                              >
                                <div style={{
                                  width: '16px', height: '16px', borderRadius: '50%', border: isSelected ? '5px solid var(--primary)' : '2px solid var(--text-muted)',
                                  backgroundColor: 'white', marginTop: '2px'
                                }} />
                                <div>
                                  <strong>{addr.fullName}</strong> ({addr.pincode})<br />
                                  <span style={{ color: 'var(--text-muted)' }}>
                                    {addr.houseNumber} {addr.apartmentName && `, ${addr.apartmentName}`} {addr.streetName}, {addr.areaColony}, {addr.city}, {addr.state}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    
                    /* Detailed Address Entry Form */
                    <form onSubmit={handleNewAddressSubmitInCheckout} style={{
                      backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--border-color)',
                      padding: '16px', borderRadius: '16px', display: 'flex', flexDirection: 'column', gap: '10px'
                    }}>
                      <span style={{ fontSize: '13px', fontWeight: 800 }}>Enter Detailed Address</span>
                      
                      <div className="checkout-form-grid">
                        <div>
                          <label className="checkout-label">Full Name *</label>
                          <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" name="name" autoCapitalize="words" className="input-field" placeholder="Full Name" required />
                        </div>
                        <div>
                          <label className="checkout-label">Mobile Number *</label>
                          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d+ ]/g, '').slice(0, 15))} autoComplete="tel" name="tel" inputMode="numeric" className="input-field" placeholder="10-digit mobile number" required />
                        </div>
                      </div>

                      <div className="checkout-form-grid">
                        <div>
                          <label className="checkout-label">Alt Mobile Number</label>
                          <input type="tel" value={alternatePhone} onChange={(e) => setAlternatePhone(e.target.value.replace(/[^\d+ ]/g, '').slice(0, 15))} autoComplete="tel" name="alt-tel" inputMode="numeric" className="input-field" placeholder="Optional alternate mobile" />
                        </div>
                        <div>
                          <label className="checkout-label">Pincode *</label>
                          <input type="text" value={pincode} onChange={handlePincodeChangeInCheckout} autoComplete="postal-code" name="pincode" inputMode="numeric" className="input-field" placeholder="6-digit pincode" maxLength={6} required />
                        </div>
                      </div>

                      {pincodeWarning && <div style={{ fontSize: '11px', color: 'var(--error)' }}>{pincodeWarning}</div>}

                      <div className="checkout-form-grid">
                        <div>
                          <label className="checkout-label">Flat / House Number *</label>
                          <input type="text" value={houseNumber} onChange={(e) => setHouseNumber(e.target.value)} autoComplete="address-line1" name="house-no" className="input-field" placeholder="Flat 2A, H.No 2-4-5" required />
                        </div>
                        <div>
                          <label className="checkout-label">Building / Apartment</label>
                          <input type="text" value={apartmentName} onChange={(e) => setApartmentName(e.target.value)} autoComplete="address-line2" name="apartment" className="input-field" placeholder="Sai Residency" />
                        </div>
                      </div>

                      <div className="checkout-form-grid">
                        <div>
                          <label className="checkout-label">Street Name *</label>
                          <input type="text" value={streetName} onChange={(e) => setStreetName(e.target.value)} className="input-field" placeholder="Main Bazaar Rd" required />
                        </div>
                        <div>
                          <label className="checkout-label">Landmark</label>
                          <input type="text" value={landmark} onChange={(e) => setLandmark(e.target.value)} className="input-field" placeholder="Near Clock Tower, Opp Big C" />
                        </div>
                      </div>

                      <div className="checkout-form-grid">
                        <div>
                          <label className="checkout-label">Area / Colony *</label>
                          <input type="text" value={areaColony} onChange={(e) => setAreaColony(e.target.value)} className="input-field" placeholder="Ganesh Nagar" required />
                        </div>
                        <div>
                          <label className="checkout-label">City *</label>
                          <input type="text" value={city} onChange={(e) => setCity(e.target.value)} autoComplete="address-level2" name="city" className="input-field" placeholder="City / Town" required />
                        </div>
                      </div>

                      <div className="checkout-form-grid">
                        <div>
                          <label className="checkout-label">District *</label>
                          <input type="text" value={district} onChange={(e) => setDistrict(e.target.value)} className="input-field" placeholder="District" required />
                        </div>
                        <div>
                          <label className="checkout-label">State *</label>
                          <input type="text" value={state} onChange={(e) => setState(e.target.value)} autoComplete="address-level1" name="state" className="input-field" placeholder="State" required />
                        </div>
                      </div>

                      <div>
                        <label className="checkout-label">Google Maps Location URL</label>
                        <input type="url" value={googleMapsLink} onChange={(e) => setGoogleMapsLink(e.target.value)} className="input-field" placeholder="https://maps.google.com/..." />
                      </div>

                      <div className="checkout-form-grid">
                        <div>
                          <label className="checkout-label">Delivery Instructions</label>
                          <input type="text" value={deliveryInstructions} onChange={(e) => setDeliveryInstructions(e.target.value)} className="input-field" placeholder="Drop at security gate" />
                        </div>
                        <div>
                          <label className="checkout-label">Time Slot Preference</label>
                          <select value={preferredTimeSlot} onChange={(e) => setPreferredTimeSlot(e.target.value)} className="input-field" style={{ fontSize: '13px' }}>
                            <option value="Anytime (9 AM - 7 PM)">Anytime (9 AM - 7 PM)</option>
                            <option value="Morning (9 AM - 12 PM)">Morning (9 AM - 12 PM)</option>
                            <option value="Afternoon (12 PM - 4 PM)">Afternoon (12 PM - 4 PM)</option>
                            <option value="Evening (4 PM - 7 PM)">Evening (4 PM - 7 PM)</option>
                          </select>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                        <button type="button" onClick={() => setShowNewAddressForm(false)} className="premium-btn btn-secondary" style={{ flex: 1, padding: '10px', fontSize: '13px' }}>Cancel</button>
                        <button type="submit" className="premium-btn btn-primary" style={{ flex: 1.5, padding: '10px', fontSize: '13px' }}>Save Address</button>
                      </div>
                    </form>
                  )}

                  {/* Payment Select Home Delivery */}
                  <div>
                    <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '8px' }}>Select Payment Method</span>
                    <div className="checkout-payment-grid">
                      {[
                        { name: 'Cash On Delivery', key: 'cod' },
                        ...sandboxMethods
                      ].map(p => (
                        <label 
                          key={p.key} 
                          onClick={() => setPaymentMethod(p.key as any)}
                          style={{
                            padding: '10px', border: paymentMethod === p.key ? '2px solid var(--primary)' : '1px solid var(--border-color)',
                            borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: paymentMethod === p.key ? 700 : 'normal'
                          }}
                        >
                          <input type="radio" checked={paymentMethod === p.key} onChange={() => setPaymentMethod(p.key as any)} style={{ accentColor: 'var(--primary)' }} />
                          <span>{p.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                </div>
              )}

              {/* STORE PICKUP SPECIFICS */}
              {deliveryType === 'store_pickup' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  
                  {/* Select pickup slot */}
                  <div style={{ backgroundColor: 'var(--bg-subtle)', padding: '14px', border: '1px solid var(--border-color)', borderRadius: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <span style={{ fontSize: '13px', fontWeight: 'bold' }}>Schedule Pickup</span>
                    <div>
                      <label style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Pickup Date *</label>
                      <input type="date" value={pickupDate} onChange={(e) => setPickupDate(e.target.value)} className="input-field" style={{ padding: '6px' }} required />
                    </div>
                    <div>
                      <label style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Preferred Time Slot *</label>
                      <select value={pickupTime} onChange={(e) => setPickupTime(e.target.value)} className="input-field" style={{ padding: '6px' }} required>
                        <option value="10:00 AM - 1:00 PM">10:00 AM - 1:00 PM (Morning)</option>
                        <option value="1:00 PM - 4:00 PM">1:00 PM - 4:00 PM (Afternoon)</option>
                        <option value="4:00 PM - 7:00 PM">4:00 PM - 7:00 PM (Evening)</option>
                        <option value="7:00 PM - 9:00 PM">7:00 PM - 9:00 PM (Late evening)</option>
                      </select>
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                      ℹ️ A pickup OTP will be generated on placement. Please show the OTP at {storeSettings.storeName} ({storeSettings.storeAddress}) to collect your order.
                    </div>
                  </div>

                  {/* Payment Select Store Pickup */}
                  <div>
                    <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', display: 'block', marginBottom: '8px' }}>Select Payment Method</span>
                    <div className="checkout-payment-grid">
                      {[
                        { name: 'Pay at Store Counter', key: 'store_payment' },
                        ...sandboxMethods
                      ].map(p => (
                        <label 
                          key={p.key} 
                          onClick={() => setPaymentMethod(p.key as any)}
                          style={{
                            padding: '10px', border: paymentMethod === p.key ? '2px solid var(--primary)' : '1px solid var(--border-color)',
                            borderRadius: '8px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: paymentMethod === p.key ? 700 : 'normal'
                          }}
                        >
                          <input type="radio" checked={paymentMethod === p.key} onChange={() => setPaymentMethod(p.key as any)} style={{ accentColor: 'var(--primary)' }} />
                          <span>{p.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                </div>
              )}

            </div>
          )}

        </div>

        {/* Pricing Summary */}
        {cartWithDetails.length > 0 && (
          <div style={{
            borderTop: '1px solid var(--border-color)',
            padding: '16px 20px',
            paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))',
            backgroundColor: 'var(--bg-subtle)'
          }}>
            
            {/* Promo Codes (only in step 1 overview) */}
            {!isCheckingOut && (
              <div style={{ marginBottom: '16px' }}>
                {quote && !staleQuote ? (
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: 'rgba(16, 185, 129, 0.1)',
                    border: '1px dashed var(--success)',
                    color: 'var(--success)',
                    borderRadius: '10px',
                    padding: '8px 12px',
                    fontSize: '12px',
                    fontWeight: 600
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Tag size={12} />
                      <span style={{ overflowWrap: 'anywhere' }}>{quote.code} · {quote.freeShipping ? 'Free shipping on paid delivery' : 'Applied'}</span>
                    </div>
                    <button 
                      onClick={handleRemoveCoupon} 
                      style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--error)', fontWeight: 'bold' }}
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleApplyCoupon} style={{ display: 'flex', gap: '8px' }}>
                    <input
                      type="text"
                      placeholder="Enter coupon code"
                      aria-label="Coupon code" maxLength={32} required disabled={checkingCoupon}
                      autoCapitalize="characters" autoComplete="off" spellCheck={false}
                      value={coupon}
                      onChange={(e) => { setCoupon(e.target.value); setCouponError(null); setQuote(null); }}
                      className="input-field"
                      style={{ padding: '8px 12px', fontSize: '16px', borderRadius: '8px', minWidth: 0 }}
                    />
                    <button 
                      type="submit" disabled={checkingCoupon || !coupon.trim()}
                      className="premium-btn btn-secondary"
                      style={{ padding: '6px 14px', borderRadius: '8px', fontSize: '12px' }}
                    >
                      {checkingCoupon ? 'Checking…' : 'Apply'}
                    </button>
                  </form>
                )}
                {couponError && (
                  <div role="alert" style={{ fontSize: '13px', color: 'var(--error)', marginTop: '6px' }}>
                    {couponError}
                  </div>
                )}
              </div>
            )}

            {staleQuote && <p role="alert" style={{fontSize: 13, marginBottom: 8}}>
              Cart changed. Reapply your code or <button type="button" className="premium-btn btn-secondary"
                onClick={() => {setIsCheckingOut(false); handleRemoveCoupon();}}>Remove coupon</button>
            </p>}
            {!staleQuote && quote?.freeShipping && !shippingApplies &&
              <p role="status" style={{fontSize: 13, marginBottom: 8}}>No delivery fee. Your coupon won’t be used.</p>}
            {/* Detailed Bill */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px', color: 'var(--text-muted)', marginBottom: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Subtotal</span>
                <span>₹{subtotal.toLocaleString('en-IN')}</span>
              </div>
              {discount > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--success)' }}>
                  <span>Coupon Discount</span>
                  <span>- ₹{discount.toLocaleString('en-IN')}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Delivery Charge</span>
                <span>{deliveryType === 'home_delivery' && deliveryFee > 0 ? `₹${deliveryFee}` : 'Free'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', borderBottom: '1px solid var(--border-color)', paddingBottom: '6px' }}>
                <span>Tax Breakdown (18% GST Incl.)</span>
                <span>₹{gstAmount.toLocaleString('en-IN')}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '16px', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>
                <span>Total Amount</span>
                <span>₹{grandTotal.toLocaleString('en-IN')}</span>
              </div>
            </div>

            {isCheckingOut && <CheckoutCheck key={challenge} onToken={setVerification} onSandbox={setSandboxEnabled} />}
            {/* Checkout Action Button */}
            {!isCheckingOut ? (
              <button
                onClick={handleStartCheckout} disabled={checkingCoupon || !!staleQuote}
                className="premium-btn btn-primary"
                style={{
                  width: '100%', padding: '12px', borderRadius: '12px', fontSize: '14px',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px'
                }}
              >
                <CreditCard size={16} />
                <span>Proceed to Checkout</span>
              </button>
            ) : (
              <button
                onClick={handlePlaceOrder}
                disabled={!!staleQuote || checkingCoupon || paying || verification === null || (online && !sandboxEnabled)}
                className="premium-btn btn-primary"
                style={{
                  width: '100%', padding: '12px', borderRadius: '12px', fontSize: '14px',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                  boxShadow: '0 4px 14px rgba(59, 130, 246, 0.4)'
                }}
              >
                <Sparkles size={16} fill="white" />
                <span>{paying ? 'Confirming…' : verification === null ? 'Verifying…' : online ? 'Test Cashfree checkout' : 'Confirm Order'}</span>
              </button>
            )}

          </div>
        )}

      </div>
    </div>
  );
};
