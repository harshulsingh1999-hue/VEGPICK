import { BannerPatternStyle } from './data';

export interface BannerThemePreset {
  id: string;
  name: string;
  bgStartColor: string;
  bgEndColor: string;
  accentColor: string;
  textColor: string;
  patternStyle: BannerPatternStyle;
}

export const BANNER_THEME_PRESETS: BannerThemePreset[] = [
  {
    id: 'emerald-harvest',
    name: 'Emerald Harvest',
    bgStartColor: '#047857',
    bgEndColor: '#10b981',
    accentColor: '#fbbf24',
    textColor: '#ffffff',
    patternStyle: 'botanical'
  },
  {
    id: 'saffron-citrus',
    name: 'Saffron Citrus',
    bgStartColor: '#ea580c',
    bgEndColor: '#f59e0b',
    accentColor: '#111827',
    textColor: '#ffffff',
    patternStyle: 'waves'
  },
  {
    id: 'berry-crimson',
    name: 'Berry Crimson',
    bgStartColor: '#be123c',
    bgEndColor: '#fb7185',
    accentColor: '#fef08a',
    textColor: '#ffffff',
    patternStyle: 'dots'
  },
  {
    id: 'ocean-mint',
    name: 'Ocean Mint',
    bgStartColor: '#0f766e',
    bgEndColor: '#06b6d4',
    accentColor: '#fde047',
    textColor: '#ffffff',
    patternStyle: 'diagonal'
  },
  {
    id: 'royal-plum',
    name: 'Royal Aubergine',
    bgStartColor: '#5b21b6',
    bgEndColor: '#c026d3',
    accentColor: '#fde047',
    textColor: '#ffffff',
    patternStyle: 'waves'
  },
  {
    id: 'sunset-coral',
    name: 'Sunset Coral',
    bgStartColor: '#c2410c',
    bgEndColor: '#e11d48',
    accentColor: '#ffffff',
    textColor: '#ffffff',
    patternStyle: 'botanical'
  },
  {
    id: 'morning-lime',
    name: 'Morning Meadow',
    bgStartColor: '#ecfccb',
    bgEndColor: '#bbf7d0',
    accentColor: '#15803d',
    textColor: '#14532d',
    patternStyle: 'botanical'
  },
  {
    id: 'midnight-gold',
    name: 'Midnight Gold',
    bgStartColor: '#111827',
    bgEndColor: '#1e293b',
    accentColor: '#f59e0b',
    textColor: '#f8fafc',
    patternStyle: 'diagonal'
  }
];

export const BANNER_CTA_ROUTES = [
  { label: 'All Produce Catalog (/browse)', value: '/browse' },
  { label: 'Leafy Greens (/browse?category=Leafy Greens)', value: '/browse?category=Leafy Greens' },
  { label: 'Root Vegetables (/browse?category=Root Vegetables)', value: '/browse?category=Root Vegetables' },
  { label: 'Fresh Fruits (/browse?category=Fruits)', value: '/browse?category=Fruits' },
  { label: 'Aromatic Herbs (/browse?category=Herbs)', value: '/browse?category=Herbs' },
  { label: 'Exotic Picks (/browse?category=Exotic)', value: '/browse?category=Exotic' },
  { label: 'Shopping Cart (/cart)', value: '/cart' },
  { label: 'Checkout Offers (/checkout)', value: '/checkout' },
  { label: 'My Orders (/orders)', value: '/orders' }
];

export const getReadableContrastText = (hex: string): string => {
  const cleaned = hex.replace('#', '');
  if (!/^[0-9A-Fa-f]{6}$/.test(cleaned)) return '#ffffff';
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#111827' : '#ffffff';
};
