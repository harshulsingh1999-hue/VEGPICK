import React, { useEffect, useId, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight, Copy, Sprout, Tag } from 'lucide-react';
import { BannerPatternStyle, BannerPlacement, StoreBanner } from '../lib/data';
import { getReadableContrastText } from '../lib/bannerPresets';
import { useStore } from '../context/StoreContext';
import { useToast } from '../context/ToastContext';

interface BannerPatternOverlayProps {
  pattern: BannerPatternStyle;
  color: string;
}

const BannerPatternOverlay: React.FC<BannerPatternOverlayProps> = ({ pattern, color }) => {
  const uid = useId().replace(/:/g, '');
  if (pattern === 'none') return null;

  if (pattern === 'dots') {
    const patternId = `fv-banner-dots-${uid}`;
    return (
      <svg
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none opacity-20"
        preserveAspectRatio="none"
      >
        <defs>
          <pattern id={patternId} x="0" y="0" width="22" height="22" patternUnits="userSpaceOnUse">
            <circle cx="4" cy="4" r="2" fill={color} />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${patternId})`} />
      </svg>
    );
  }

  if (pattern === 'diagonal') {
    const patternId = `fv-banner-diagonal-${uid}`;
    return (
      <svg
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none opacity-15"
        preserveAspectRatio="none"
      >
        <defs>
          <pattern
            id={patternId}
            x="0"
            y="0"
            width="24"
            height="24"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(35)"
          >
            <line x1="0" y1="0" x2="0" y2="24" stroke={color} strokeWidth="6" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${patternId})`} />
      </svg>
    );
  }

  if (pattern === 'waves') {
    return (
      <svg
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none opacity-20"
        viewBox="0 0 800 300"
        preserveAspectRatio="none"
      >
        <path
          d="M0 190 Q 200 120 400 185 T 800 165 L 800 300 L 0 300 Z"
          fill={color}
          fillOpacity="0.28"
        />
        <path
          d="M0 230 Q 250 175 500 235 T 800 215 L 800 300 L 0 300 Z"
          fill={color}
          fillOpacity="0.2"
        />
      </svg>
    );
  }

  // 'botanical'
  return (
    <svg
      aria-hidden="true"
      className="absolute inset-0 w-full h-full pointer-events-none opacity-20"
      viewBox="0 0 800 300"
      preserveAspectRatio="xMidYMid slice"
    >
      <circle cx="710" cy="40" r="110" fill={color} fillOpacity="0.18" />
      <circle cx="640" cy="250" r="85" fill={color} fillOpacity="0.14" />
      <path
        d="M540 270 C 570 160, 670 120, 760 110 C 735 205, 650 265, 540 270 Z"
        fill={color}
        fillOpacity="0.18"
      />
      <path
        d="M80 280 C 90 220, 140 200, 185 198 C 172 245, 130 275, 80 280 Z"
        fill={color}
        fillOpacity="0.12"
      />
    </svg>
  );
};

interface BannerSlideCardProps {
  banner: StoreBanner;
  compact?: boolean;
  onCopyCoupon?: (code: string) => void;
  onNavigateLink?: (link: string) => void;
}

export const BannerSlideCard: React.FC<BannerSlideCardProps> = ({
  banner,
  compact = false,
  onCopyCoupon,
  onNavigateLink
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [banner.imageUrl]);

  const accentContrastText = getReadableContrastText(banner.accentColor || '#fbbf24');
  const heightClass = compact ? 'min-h-[168px] sm:min-h-[196px]' : 'min-h-[188px] sm:min-h-[224px]';

  if (banner.layoutMode === 'uploaded') {
    const hasValidImg = Boolean(banner.imageUrl && !imgFailed);
    return (
      <div
        className={`relative w-full h-full ${heightClass} overflow-hidden flex items-center select-none`}
        style={{
          background: `linear-gradient(135deg, ${banner.bgStartColor || '#047857'}, ${banner.bgEndColor || '#10b981'})`
        }}
      >
        {hasValidImg ? (
          <img
            src={banner.imageUrl}
            alt={banner.title}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center opacity-25">
            <Sprout size={72} color={banner.textColor || '#ffffff'} />
          </div>
        )}

        {banner.showTextOverlay && (
          <>
            <div
              className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/40 to-transparent pointer-events-none"
              aria-hidden="true"
            />
            <div className="relative z-10 p-5 sm:p-8 max-w-xl flex flex-col items-start gap-2.5">
              {banner.badgeText && (
                <span
                  className="text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-md shadow-xs"
                  style={{
                    backgroundColor: banner.accentColor || '#fbbf24',
                    color: accentContrastText
                  }}
                >
                  {banner.badgeText}
                </span>
              )}

              <h3 className="text-xl sm:text-3xl font-extrabold leading-tight tracking-tight text-white drop-shadow-xs">
                {banner.title}
              </h3>

              {banner.subtitle && (
                <p className="text-xs sm:text-sm text-white/90 line-clamp-2 max-w-md font-medium">
                  {banner.subtitle}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {banner.ctaLabel && (
                  <button
                    type="button"
                    onClick={() => onNavigateLink?.(banner.ctaLink || '/browse')}
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold px-4 py-2 rounded-xl shadow-md hover:opacity-95 active:scale-95 transition whitespace-nowrap"
                    style={{
                      backgroundColor: banner.accentColor || '#fbbf24',
                      color: accentContrastText
                    }}
                  >
                    {banner.ctaLabel} <ArrowRight size={14} />
                  </button>
                )}

                {banner.couponCode && (
                  <button
                    type="button"
                    onClick={() => onCopyCoupon?.(banner.couponCode!)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl bg-white/95 text-gray-900 hover:bg-white shadow-sm transition whitespace-nowrap"
                  >
                    <Copy size={12} /> Code: {banner.couponCode}
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        {!banner.showTextOverlay && (banner.ctaLink || banner.couponCode) && (
          <button
            type="button"
            aria-label={banner.title}
            onClick={() => {
              if (banner.couponCode && onCopyCoupon) {
                onCopyCoupon(banner.couponCode);
              }
              if (banner.ctaLink && onNavigateLink) {
                onNavigateLink(banner.ctaLink);
              }
            }}
            className="absolute inset-0 w-full h-full z-10 cursor-pointer focus:outline-none focus:ring-2 focus:ring-inset focus:ring-white/80"
          />
        )}
      </div>
    );
  }

  // 'designed' studio gradient banner
  return (
    <div
      className={`relative w-full h-full ${heightClass} p-5 sm:p-8 flex items-center justify-between gap-4 overflow-hidden`}
      style={{
        background: `linear-gradient(135deg, ${banner.bgStartColor || '#047857'} 0%, ${banner.bgEndColor || '#10b981'} 100%)`,
        color: banner.textColor || '#ffffff'
      }}
    >
      <BannerPatternOverlay
        pattern={banner.patternStyle || 'botanical'}
        color={banner.textColor || '#ffffff'}
      />

      <div className="relative z-10 flex-1 min-w-0 max-w-xl space-y-2.5">
        {banner.badgeText && (
          <span
            className="inline-block text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-md shadow-xs"
            style={{
              backgroundColor: banner.accentColor || '#fbbf24',
              color: accentContrastText
            }}
          >
            {banner.badgeText}
          </span>
        )}

        <h3 className="text-xl sm:text-3xl font-extrabold leading-tight tracking-tight">
          {banner.title}
        </h3>

        {banner.subtitle && (
          <p className="text-xs sm:text-sm opacity-90 line-clamp-2 max-w-md font-medium">
            {banner.subtitle}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {banner.ctaLabel && (
            <button
              type="button"
              onClick={() => onNavigateLink?.(banner.ctaLink || '/browse')}
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold px-4 py-2 rounded-xl shadow-md hover:opacity-95 active:scale-95 transition whitespace-nowrap"
              style={{
                backgroundColor: banner.accentColor || '#fbbf24',
                color: accentContrastText
              }}
            >
              {banner.ctaLabel} <ArrowRight size={14} />
            </button>
          )}

          {banner.couponCode && (
            <button
              type="button"
              onClick={() => onCopyCoupon?.(banner.couponCode!)}
              className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl bg-white/95 text-gray-900 hover:bg-white shadow-sm transition whitespace-nowrap"
            >
              <Tag size={12} /> Use Code: {banner.couponCode}
            </button>
          )}
        </div>
      </div>

      {/* Right-side uploaded artwork OR crisp decorative harvest emblem */}
      <div className="relative z-10 shrink-0 flex items-center justify-center">
        {banner.imageUrl && !imgFailed ? (
          <div className="w-28 h-28 sm:w-40 sm:h-40 rounded-2xl bg-white/15 backdrop-blur-xs border border-white/25 p-1.5 shadow-xl overflow-hidden flex items-center justify-center">
            <img
              src={banner.imageUrl}
              alt={banner.title}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover rounded-xl"
            />
          </div>
        ) : (
          <div
            className="hidden xs:flex sm:flex w-24 h-24 sm:w-36 sm:h-36 rounded-3xl items-center justify-center border border-white/25 shadow-inner"
            style={{ backgroundColor: 'rgba(255,255,255,0.12)' }}
          >
            <Sprout size={52} strokeWidth={1.75} style={{ color: banner.accentColor || '#fbbf24' }} />
          </div>
        )}
      </div>
    </div>
  );
};

interface CustomerBannerSliderProps {
  placement: Exclude<BannerPlacement, 'all'>;
  fallbackCoupons?: boolean;
  className?: string;
}

export const CustomerBannerSlider: React.FC<CustomerBannerSliderProps> = ({
  placement,
  fallbackCoupons = false,
  className = ''
}) => {
  const { banners, coupons, setSelectedCategory } = useStore();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const FALLBACK_GRADIENTS = [
    { start: '#ea580c', end: '#f59e0b', accent: '#111827', text: '#ffffff', pattern: 'botanical' as const },
    { start: '#be123c', end: '#f43f5e', accent: '#fef08a', text: '#ffffff', pattern: 'waves' as const },
    { start: '#047857', end: '#10b981', accent: '#fbbf24', text: '#ffffff', pattern: 'dots' as const }
  ];

  const activeBanners = useMemo<StoreBanner[]>(() => {
    const custom = banners.filter(
      (b) => b.isActive && (b.placement === placement || b.placement === 'all')
    );
    if (custom.length > 0) return custom;

    if (!fallbackCoupons) return [];

    return coupons
      .filter((c) => c.isActive)
      .map((coupon, index) => {
        const palette = FALLBACK_GRADIENTS[index % FALLBACK_GRADIENTS.length];
        return {
          id: `coupon_fallback_${coupon.code}`,
          title:
            coupon.discountType === 'percent'
              ? `Get ${coupon.discountValue}% OFF`
              : `Flat ₹${coupon.discountValue} OFF`,
          subtitle: coupon.description || `Minimum order ₹${coupon.minOrder}`,
          badgeText: 'LIVE OFFER',
          ctaLabel: 'Shop Fresh',
          ctaLink: '/browse',
          couponCode: coupon.code,
          imageUrl: coupon.image,
          layoutMode: 'designed',
          gradientPreset: 'coupon-auto',
          bgStartColor: palette.start,
          bgEndColor: palette.end,
          accentColor: palette.accent,
          textColor: palette.text,
          patternStyle: palette.pattern,
          placement: 'home_hero',
          showTextOverlay: true,
          isActive: true,
          sortOrder: index
        };
      });
  }, [banners, coupons, placement, fallbackCoupons]);

  useEffect(() => {
    setCurrentIndex((prev) => (activeBanners.length > 0 ? prev % activeBanners.length : 0));
  }, [activeBanners.length]);

  useEffect(() => {
    if (activeBanners.length <= 1 || isPaused) return undefined;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return undefined;
    }
    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % activeBanners.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [activeBanners.length, isPaused]);

  const handleCopyCoupon = async (code: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
        showToast(`Coupon ${code} copied! Apply at checkout.`, 'success');
      } else {
        showToast(`Use Code: ${code}`, 'info');
      }
    } catch {
      showToast(`Use Code: ${code}`, 'info');
    }
  };

  const handleNavigateLink = (rawLink: string) => {
    const link = (rawLink || '/browse').trim();
    if (link.startsWith('/browse')) {
      const qIdx = link.indexOf('?category=');
      if (qIdx >= 0) {
        const cat = decodeURIComponent(link.slice(qIdx + '?category='.length).split('&')[0] || 'All');
        setSelectedCategory(cat || 'All');
      } else {
        setSelectedCategory('All');
      }
    }
    if (link.startsWith('/')) {
      navigate(link);
    } else {
      navigate('/browse');
    }
  };

  if (activeBanners.length === 0) {
    if (!fallbackCoupons) return null;
    return (
      <div className={className}>
        <div className="rounded-2xl bg-gradient-to-r from-emerald-50 to-green-100 border border-green-200 p-5 flex items-center justify-between gap-4">
          <div>
            <span className="bg-green-600 text-white text-[10px] font-bold px-2.5 py-1 rounded mb-2 inline-block">
              FARM DIRECT
            </span>
            <h3 className="font-bold text-lg text-green-900">100% Harvest Fresh Produce</h3>
            <p className="text-xs text-green-700 mt-1">
              Morning-picked vegetables delivered to your neighborhood hub.
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleNavigateLink('/browse')}
            className="bg-green-600 text-white text-xs font-bold px-4 py-2.5 rounded-xl shrink-0 hover:bg-green-700 transition whitespace-nowrap"
          >
            Browse
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden rounded-2xl shadow-md border border-black/5 group ${className}`}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div
        className="flex transition-transform duration-500 ease-out"
        style={{ transform: `translateX(-${currentIndex * 100}%)` }}
      >
        {activeBanners.map((banner) => (
          <div key={banner.id} className="min-w-full">
            <BannerSlideCard
              banner={banner}
              compact={placement === 'browse_top'}
              onCopyCoupon={handleCopyCoupon}
              onNavigateLink={handleNavigateLink}
            />
          </div>
        ))}
      </div>

      {activeBanners.length > 1 && (
        <>
          <button
            type="button"
            aria-label="Previous banner"
            onClick={() =>
              setCurrentIndex((prev) => (prev - 1 + activeBanners.length) % activeBanners.length)
            }
            className="hidden sm:flex opacity-0 group-hover:opacity-100 transition-opacity absolute left-3 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/35 hover:bg-black/55 text-white items-center justify-center backdrop-blur-xs"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            aria-label="Next banner"
            onClick={() => setCurrentIndex((prev) => (prev + 1) % activeBanners.length)}
            className="hidden sm:flex opacity-0 group-hover:opacity-100 transition-opacity absolute right-3 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/35 hover:bg-black/55 text-white items-center justify-center backdrop-blur-xs"
          >
            <ChevronRight size={18} />
          </button>

          <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 bg-black/25 backdrop-blur-xs px-2.5 py-1 rounded-full">
            {activeBanners.map((b, i) => (
              <button
                key={b.id}
                type="button"
                aria-label={`View banner ${i + 1}`}
                onClick={() => setCurrentIndex(i)}
                className={`h-1.5 rounded-full transition-all ${
                  currentIndex === i ? 'bg-white w-5' : 'bg-white/50 w-1.5 hover:bg-white/80'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
};
