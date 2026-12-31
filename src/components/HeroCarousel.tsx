import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export const HeroCarousel: React.FC = () => {
  const { banners, unavailableSections } = useApp();
  const activeBanners = banners.filter(b => {
    if (!b.active) return false;
    const now = new Date();

    if (b.start_date) {
      const start = new Date(b.start_date);
      if (!isNaN(start.getTime()) && now < start) {
        return false;
      }
    }

    if (b.end_date) {
      const end = new Date(b.end_date);
      if (!isNaN(end.getTime()) && now > end) {
        return false;
      }
    }

    return true;
  }).sort((a, b) => a.priority - b.priority);

  const [slide, setCurrentIndex] = useState(0);
  const currentIndex = slide < activeBanners.length ? slide : 0;
  const timerRef = useRef<any>(null);
  const touchStartX = useRef<number | null>(null);
  const touchEndX = useRef<number | null>(null);

  const resetTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
    }

    if (activeBanners.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const currentBanner = activeBanners[currentIndex];
    const duration = (currentBanner?.slideshow_timer || 5) * 1000;

    timerRef.current = setInterval(() => {
      setCurrentIndex(prevIndex => (prevIndex + 1) % activeBanners.length);
    }, duration);
  };

  useEffect(() => {
    resetTimer();
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [currentIndex, activeBanners.length]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.targetTouches[0].clientX;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.targetTouches[0].clientX;
  };

  const handleTouchEnd = () => {
    if (touchStartX.current === null || touchEndX.current === null) return;
    const distance = touchStartX.current - touchEndX.current;
    if (distance > 45) {
      handleNext();
    } else if (distance < -45) {
      handlePrev();
    }
    touchStartX.current = null;
    touchEndX.current = null;
  };

  if (activeBanners.length === 0 && unavailableSections.includes('banners')) return null;
  if (activeBanners.length === 0) {
    return (
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '240px',
          overflow: 'hidden',
          borderRadius: '20px',
          margin: '20px 0',
          boxShadow: 'var(--glass-shadow)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'rgba(255, 255, 255, 0.02)',
          border: '1px solid var(--border-color)',
          color: 'var(--text-muted)'
        }}
      >
        <span style={{ fontSize: '32px', marginBottom: '10px' }}>📱</span>
        <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '4px' }}>Welcome to Sri Sai Mobiles</h3>
        <p style={{ fontSize: '13px' }}>Explore premium smartphones and top quality accessories at unbeatable prices.</p>
      </div>
    );
  }

  const handlePrev = () => {
    setCurrentIndex((currentIndex - 1 + activeBanners.length) % activeBanners.length);
  };

  const handleNext = () => {
    setCurrentIndex((currentIndex + 1) % activeBanners.length);
  };

  const handleDotClick = (index: number) => {
    setCurrentIndex(index);
  };

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '420px',
        overflow: 'hidden',
        borderRadius: '20px',
        margin: '20px 0',
        boxShadow: 'var(--glass-shadow)'
      }}
      className="hero-carousel-container"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Slides wrapper */}
      <div
        style={{
          display: 'flex',
          width: '100%',
          height: '100%',
          transform: `translateX(-${currentIndex * 100}%)`,
          transition: 'transform 0.6s cubic-bezier(0.16, 1, 0.3, 1)'
        }}
      >
        {activeBanners.map((banner, index) => (
          <a
            key={banner.id}
            href={banner.redirect_link}
            style={{
              flex: '0 0 100%',
              width: '100%',
              height: '100%',
              position: 'relative',
              display: 'block',
              textDecoration: 'none',
              background: 'linear-gradient(135deg, #0b1220, #1d3e66)',
            }}
          >
            {/* Dark background overlay */}
            <div style={{
              position: 'absolute',
              inset: 0,
              background: 'linear-gradient(to top, rgba(8, 10, 16, 0.95) 10%, rgba(8, 10, 16, 0.2) 60%)',
              zIndex: 1
            }} />

            <img
              src={banner.image_url}
              alt={banner.title}
              onError={(event) => { event.currentTarget.style.visibility = 'hidden'; }}
              onLoad={(event) => { event.currentTarget.style.visibility = 'visible'; }}
              width="1200"
              height="420"
              loading={index === currentIndex || index === currentIndex + 1 ? "eager" : "lazy"}
              decoding="async"
              fetchPriority={index === currentIndex ? "high" : "auto"}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover'
              }}
            />

            {/* Banner description overlay */}
            <div
              style={{
                position: 'absolute',
                bottom: '40px',
                left: '40px',
                right: '40px',
                zIndex: 2,
                color: 'white',
                maxWidth: '600px'
              }}
              className="animate-slide banner-overlay-text"
            >
              <h2 style={{
                fontSize: '32px',
                lineHeight: 1.2,
                marginBottom: '12px',
                fontFamily: 'var(--font-display)',
                fontWeight: 800,
                textShadow: '0 2px 4px rgba(0,0,0,0.5)'
              }}>
                {banner.title}
              </h2>
              <div
                className="banner-cta"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '6px 16px',
                  borderRadius: '30px',
                  background: 'var(--gradient-blue)',
                  fontSize: '13px',
                  fontWeight: 600,
                  boxShadow: '0 4px 14px rgba(59, 130, 246, 0.4)'
                }}
              >
                Shop Now &rarr;
              </div>
            </div>
          </a>
        ))}
      </div>

      {/* Manual Arrows */}
      {activeBanners.length > 1 && (
        <>
          <button
            onClick={handlePrev}
            aria-label="Previous slide"
            style={{
              position: 'absolute',
              top: '50%',
              left: '20px',
              transform: 'translateY(-50%)',
              zIndex: 10,
              background: 'rgba(255,255,255,0.15)',
              backdropFilter: 'blur(8px)',
              border: '1px solid rgba(255,255,255,0.2)',
              color: 'white',
              borderRadius: '50%',
              width: '44px',
              height: '44px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              transition: 'background 0.2s'
            }}
            className="carousel-control"
            onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.25)'}
            onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.15)'}
          >
            <ChevronLeft size={24} />
          </button>

          <button
            onClick={handleNext}
            aria-label="Next slide"
            style={{
              position: 'absolute',
              top: '50%',
              right: '20px',
              transform: 'translateY(-50%)',
              zIndex: 10,
              background: 'rgba(255,255,255,0.15)',
              backdropFilter: 'blur(8px)',
              border: '1px solid rgba(255,255,255,0.2)',
              color: 'white',
              borderRadius: '50%',
              width: '44px',
              height: '44px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              transition: 'background 0.2s'
            }}
            className="carousel-control"
            onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.25)'}
            onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.15)'}
          >
            <ChevronRight size={24} />
          </button>
        </>
      )}

      {/* Pagination Dots */}
      {activeBanners.length > 1 && (
        <div className="carousel-indicators-container">
          {activeBanners.map((_, index) => (
            <button
              key={index}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                handleDotClick(index);
              }}
              aria-label={`Go to slide ${index + 1}`}
              className={`carousel-indicator-dot ${index === currentIndex ? 'active' : ''}`}
            />
          ))}
        </div>
      )}
    </div>
  );
};
