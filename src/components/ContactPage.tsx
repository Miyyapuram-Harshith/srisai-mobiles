import './ContactPage.css';
import React, { useState, useEffect } from 'react';
import { Phone, MessageCircle, MapPin, Clock, ArrowUpRight, Navigation, LocateFixed } from 'lucide-react';

const Instagram: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 20, style }) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    stroke="currentColor"
    strokeWidth="2"
    fill="none"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={style}
  >
    <rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect>
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path>
    <line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line>
  </svg>
);
import { useApp } from '../context/AppContext';

const maps = 'https://maps.app.goo.gl/oXeGVnZbnvHN6pNV6';
const external = { target: '_blank', rel: 'noopener noreferrer' };
const indiaClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata', weekday: 'short', hourCycle: 'h23', hour: '2-digit'
});

function openNow() {
  const parts = indiaClock.formatToParts(new Date());
  const hour = Number(parts.find(part => part.type === 'hour')?.value);
  return !parts.some(part => part.value === 'Sun') && hour >= 10 && hour < 21;
}

export function ContactPage({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(openNow);
  useEffect(() => {
    const timer = window.setInterval(() => setOpen(openNow()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState(false);
  const { storeSettings } = useApp();
  const [distance, setDistance] = useState<number | null>(null);

  // Sri Sai Mobiles coordinates
  const STORE_LAT = 18.7930915;
  const STORE_LON = 78.9185849;

  // Haversine formula to calculate distance in km
  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const R = 6371; // Radius of Earth in km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return parseFloat((R * c).toFixed(1));
  };

  function findDistance() {
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setDistance(calculateDistance(coords.latitude, coords.longitude, STORE_LAT, STORE_LON));
        setLocating(false);
      },
      () => {
        setLocationError(true);
        setLocating(false);
      },
      { timeout: 8000, maximumAge: 60000 }
    );
  }

  const lines = [
    { name: storeSettings.storeName || 'Sri Sai Mobiles', phone: storeSettings.storePhone || '8688303048', handle: 'sri_sai_mobiles3048' },
    { name: 'Sri Sai Mobiles 2.0', phone: '9640403048', handle: 'srisaimobiles2.0' }
  ];
  const whatsapp = (storeSettings.whatsappNumber || '8688303048').replace(/\D/g, '');
  const Heading = compact ? 'h2' : 'h1';

  return (
    <section className="showroom" aria-label="Jagtial showroom">
      <header className="showroom-intro">
        <Heading>{compact ? 'Visit our showroom' : 'Contact Sri Sai Mobiles'}</Heading>
        <p>Buy ◇ Sell ◇ Exchange</p>
        {!compact && <p>We value your money.</p>}
      </header>
      <div className="showroom-panel">
        <div className="showroom-info">
          <div className="showroom-city">
            <MapPin size={21} />
            <h3>Jagtial, Telangana</h3>
            <span data-open={open}>{open ? 'Open now' : 'Closed'}</span>
          </div>
          <address>{storeSettings.storeAddress || 'Opposite Big C, Angadi Bazar, Jagtial, Telangana 505327'}</address>
          <div className="showroom-hours"><Clock size={16} /><span>Mon–Sat · 10 AM – 9 PM IST</span><span>Sunday closed</span></div>
          <div className="showroom-actions">
            <a href={maps} {...external}><Navigation size={17} />Get directions</a>
            <a href={`https://wa.me/${whatsapp.length === 10 ? '91' : ''}${whatsapp}?text=${encodeURIComponent(storeSettings.defaultGreeting || '')}`} {...external}><MessageCircle size={18} />WhatsApp</a>
          </div>
          {lines.map(({ name, phone, handle }) => {
            const digits = phone.replace(/\D/g, '');
            const number = digits.length === 10 ? '91' + digits : digits;
            return (
              <div className="showroom-line" key={handle}>
                <strong>{name}</strong>
                <a href={`tel:+${number}`} aria-label={`Call ${name} at ${phone}`}>
                  <Phone size={15} />{number.replace(/^91(\d{5})(\d{5})$/, '+91 $1 $2')}
                </a>
                <a href={`https://www.instagram.com/${handle}/`} {...external}>
                  <Instagram size={16} />@{handle}<ArrowUpRight size={14} />
                </a>
              </div>
            );
          })}
        </div>
        <div className="showroom-map">
          <iframe title="Sri Sai Mobiles showroom in Jagtial" loading="lazy" allowFullScreen
            src="https://maps.google.com/maps?q=18.7930915,78.9185849&z=17&output=embed" />
        </div>
      </div>
      {!compact && <footer className="showroom-extra">
        {'geolocation' in navigator && <button type="button" onClick={findDistance} disabled={locating} aria-live="polite">
          <LocateFixed size={16} />{locating ? 'Locating…' : distance !== null ? `Approx. ${distance} km away in a straight line` : locationError ? 'Location unavailable · Retry' : 'Check distance from me'}
        </button>}
        <a href="https://www.whatsapp.com/channel/0029VbDEZqR1noz4vtAjLc1B" {...external}>Join our WhatsApp channel <ArrowUpRight size={16} /></a>
      </footer>}
    </section>
  );
}
