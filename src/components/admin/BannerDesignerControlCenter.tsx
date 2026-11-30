import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Edit2,
  Eye,
  Image as ImageIcon,
  Layers,
  Monitor,
  Palette,
  Plus,
  RotateCcw,
  Smartphone,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { BannerLayoutMode, BannerPatternStyle, BannerPlacement, StoreBanner } from '../../lib/data';
import {
  BANNER_CTA_ROUTES,
  BANNER_THEME_PRESETS,
  getReadableContrastText
} from '../../lib/bannerPresets';
import { uploadCompressedMedia } from '../../lib/imageUtils';
import { getProductFrontImage } from '../../lib/utils';
import { useStore } from '../../context/StoreContext';
import { useToast } from '../../context/ToastContext';
import { BannerSlideCard } from '../CustomerBannerSlider';

const DEFAULT_DRAFT: Omit<StoreBanner, 'id'> = {
  title: 'Farm-Fresh Greens Delivered Daily',
  subtitle: 'Morning harvest leafy greens, crisp roots & seasonal fruits straight to your door.',
  badgeText: 'HARVEST SPECIAL',
  ctaLabel: 'Shop Fresh Now',
  ctaLink: '/browse',
  couponCode: '',
  imageUrl: '',
  layoutMode: 'designed',
  gradientPreset: BANNER_THEME_PRESETS[0].id,
  bgStartColor: BANNER_THEME_PRESETS[0].bgStartColor,
  bgEndColor: BANNER_THEME_PRESETS[0].bgEndColor,
  accentColor: BANNER_THEME_PRESETS[0].accentColor,
  textColor: BANNER_THEME_PRESETS[0].textColor,
  patternStyle: BANNER_THEME_PRESETS[0].patternStyle,
  placement: 'home_hero',
  showTextOverlay: true,
  isActive: true,
  sortOrder: 0
};

const PATTERN_OPTIONS: Array<{ id: BannerPatternStyle; label: string }> = [
  { id: 'botanical', label: 'Botanical' },
  { id: 'waves', label: 'Waves' },
  { id: 'dots', label: 'Polka Dots' },
  { id: 'diagonal', label: 'Stripes' },
  { id: 'none', label: 'Clean Solid' }
];

const PLACEMENT_OPTIONS: Array<{ id: BannerPlacement; label: string; hint: string }> = [
  { id: 'home_hero', label: 'Home Page', hint: 'Top hero slider on Home' },
  { id: 'browse_top', label: 'Browse Page', hint: 'Top strip on Browse catalog' },
  { id: 'all', label: 'Both Pages', hint: 'Home Hero & Browse Catalog' }
];

const wrapCanvasLines = (
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] => {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) break;
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
};

export const BannerDesignerControlCenter: React.FC = () => {
  const { banners, coupons, products, addBanner, updateBanner, deleteBanner, toggleBanner } =
    useStore();
  const { showToast } = useToast();

  const [draft, setDraft] = useState<Omit<StoreBanner, 'id'>>({ ...DEFAULT_DRAFT });
  const [editingBannerId, setEditingBannerId] = useState<string | null>(null);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingBanner, setSavingBanner] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [showAssetPicker, setShowAssetPicker] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const quickPickAssets = useMemo(() => {
    const items: Array<{ label: string; url: string }> = [];
    const seen = new Set<string>();

    coupons.forEach((c) => {
      if (c.image && !seen.has(c.image)) {
        seen.add(c.image);
        items.push({ label: `Coupon: ${c.code}`, url: c.image });
      }
    });

    products.forEach((p) => {
      const front = getProductFrontImage(p);
      if (front && !seen.has(front)) {
        seen.add(front);
        items.push({ label: p.name, url: front });
      }
    });

    return items.slice(0, 18);
  }, [coupons, products]);

  const previewBanner: StoreBanner = useMemo(
    () => ({
      id: editingBannerId || 'studio_preview',
      ...draft,
      title: draft.title.trim() || 'Your Banner Headline'
    }),
    [draft, editingBannerId]
  );

  const applyPreset = (presetId: string) => {
    const preset = BANNER_THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setDraft((prev) => ({
      ...prev,
      gradientPreset: preset.id,
      bgStartColor: preset.bgStartColor,
      bgEndColor: preset.bgEndColor,
      accentColor: preset.accentColor,
      textColor: preset.textColor,
      patternStyle: preset.patternStyle
    }));
  };

  const handleUploadBannerFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImage(true);
    try {
      const uploaded = await uploadCompressedMedia(file, 'banner');
      if (!uploaded.url) {
        throw new Error('Server did not return an uploaded image URL.');
      }
      setDraft((prev) => ({ ...prev, imageUrl: uploaded.url }));
      showToast('Banner artwork compressed & uploaded!', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to upload banner image.', 'error');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.title.trim()) {
      showToast('Please enter a banner headline.', 'error');
      return;
    }
    if (draft.layoutMode === 'uploaded' && !draft.imageUrl?.trim()) {
      showToast('Please upload or paste a banner image for Upload Artwork mode.', 'error');
      return;
    }

    setSavingBanner(true);
    try {
      if (editingBannerId) {
        await updateBanner(editingBannerId, draft);
        showToast('Storefront banner updated!', 'success');
      } else {
        await addBanner(draft);
        showToast('New banner published to Customer App!', 'success');
      }
      setEditingBannerId(null);
      setDraft({ ...DEFAULT_DRAFT, sortOrder: banners.length });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save banner.', 'error');
    } finally {
      setSavingBanner(false);
    }
  };

  const handleEditBanner = (banner: StoreBanner) => {
    setEditingBannerId(banner.id);
    setDraft({
      title: banner.title,
      subtitle: banner.subtitle,
      badgeText: banner.badgeText,
      ctaLabel: banner.ctaLabel,
      ctaLink: banner.ctaLink,
      couponCode: banner.couponCode || '',
      imageUrl: banner.imageUrl || '',
      layoutMode: banner.layoutMode,
      gradientPreset: banner.gradientPreset,
      bgStartColor: banner.bgStartColor,
      bgEndColor: banner.bgEndColor,
      accentColor: banner.accentColor,
      textColor: banner.textColor,
      patternStyle: banner.patternStyle,
      placement: banner.placement,
      showTextOverlay: banner.showTextOverlay,
      isActive: banner.isActive,
      sortOrder: banner.sortOrder
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDuplicateBanner = async (banner: StoreBanner) => {
    try {
      await addBanner({
        ...banner,
        title: `${banner.title} (Copy)`.slice(0, 120),
        isActive: false,
        sortOrder: banners.length
      });
      showToast('Banner duplicated (saved paused for editing).', 'info');
    } catch {
      showToast('Unable to duplicate banner.', 'error');
    }
  };

  const handleExportPng = async () => {
    setExportingPng(true);
    try {
      const width = 1200;
      const height = 400;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      // Base gradient fill
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, draft.bgStartColor || '#047857');
      grad.addColorStop(1, draft.bgEndColor || '#10b981');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Decorative motif overlay
      ctx.save();
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = draft.textColor || '#ffffff';
      if (draft.patternStyle === 'dots') {
        for (let x = 24; x < width; x += 40) {
          for (let y = 24; y < height; y += 40) {
            ctx.beginPath();
            ctx.arc(x, y, 4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (draft.patternStyle === 'waves') {
        ctx.beginPath();
        ctx.moveTo(0, 265);
        ctx.quadraticCurveTo(300, 170, 620, 260);
        ctx.quadraticCurveTo(920, 340, 1200, 230);
        ctx.lineTo(1200, height);
        ctx.lineTo(0, height);
        ctx.closePath();
        ctx.fill();
      } else if (draft.patternStyle === 'diagonal') {
        ctx.strokeStyle = draft.textColor || '#ffffff';
        ctx.lineWidth = 14;
        for (let i = -height; i < width + height; i += 48) {
          ctx.beginPath();
          ctx.moveTo(i, 0);
          ctx.lineTo(i + height, height);
          ctx.stroke();
        }
      } else if (draft.patternStyle === 'botanical') {
        ctx.beginPath();
        ctx.arc(1050, 75, 160, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(920, 340, 130, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      const drawRoundedRect = (x: number, y: number, w: number, h: number, r: number) => {
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(x, y, w, h, r);
        } else {
          ctx.rect(x, y, w, h);
        }
      };

      // Optional image rendering
      if (draft.imageUrl?.trim()) {
        try {
          const loadedImg = await new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('Image load failed'));
            img.src = draft.imageUrl!;
          });

          if (draft.layoutMode === 'uploaded') {
            const scale = Math.max(width / loadedImg.width, height / loadedImg.height);
            const drawW = loadedImg.width * scale;
            const drawH = loadedImg.height * scale;
            ctx.drawImage(loadedImg, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
            if (draft.showTextOverlay) {
              const scrim = ctx.createLinearGradient(0, 0, width * 0.78, 0);
              scrim.addColorStop(0, 'rgba(0,0,0,0.78)');
              scrim.addColorStop(1, 'rgba(0,0,0,0)');
              ctx.fillStyle = scrim;
              ctx.fillRect(0, 0, width, height);
            }
          } else {
            const boxSize = 270;
            const boxX = width - boxSize - 56;
            const boxY = (height - boxSize) / 2;
            ctx.save();
            drawRoundedRect(boxX, boxY, boxSize, boxSize, 28);
            ctx.clip();
            const scale = Math.max(boxSize / loadedImg.width, boxSize / loadedImg.height);
            const drawW = loadedImg.width * scale;
            const drawH = loadedImg.height * scale;
            ctx.drawImage(
              loadedImg,
              boxX + (boxSize - drawW) / 2,
              boxY + (boxSize - drawH) / 2,
              drawW,
              drawH
            );
            ctx.restore();
          }
        } catch {
          // Proceed cleanly without external CORS image
        }
      }

      // Typography & CTA pill overlay
      if (draft.layoutMode === 'designed' || draft.showTextOverlay) {
        const startX = 64;
        let cursorY = 76;
        const accentColor = draft.accentColor || '#fbbf24';
        const accentText = getReadableContrastText(accentColor);
        const headingColor =
          draft.layoutMode === 'uploaded' ? '#ffffff' : draft.textColor || '#ffffff';

        if (draft.badgeText.trim()) {
          ctx.font = '800 18px system-ui, -apple-system, sans-serif';
          const badgeTxt = draft.badgeText.trim().toUpperCase();
          const badgeW = ctx.measureText(badgeTxt).width + 28;
          ctx.fillStyle = accentColor;
          drawRoundedRect(startX, cursorY - 24, badgeW, 34, 8);
          ctx.fill();
          ctx.fillStyle = accentText;
          ctx.fillText(badgeTxt, startX + 14, cursorY);
          cursorY += 56;
        } else {
          cursorY += 16;
        }

        ctx.fillStyle = headingColor;
        ctx.font = '800 44px system-ui, -apple-system, sans-serif';
        const maxTextW = draft.layoutMode === 'designed' && draft.imageUrl ? 720 : 880;
        const titleLines = wrapCanvasLines(ctx, draft.title || 'FreshVeggie Banner', maxTextW, 2);
        titleLines.forEach((line) => {
          ctx.fillText(line, startX, cursorY);
          cursorY += 52;
        });

        if (draft.subtitle.trim()) {
          ctx.save();
          ctx.globalAlpha = 0.9;
          ctx.font = '500 22px system-ui, -apple-system, sans-serif';
          const subLines = wrapCanvasLines(ctx, draft.subtitle, maxTextW, 2);
          subLines.forEach((line) => {
            ctx.fillText(line, startX, cursorY);
            cursorY += 30;
          });
          ctx.restore();
        }

        cursorY = Math.max(cursorY + 14, 305);
        if (draft.ctaLabel.trim()) {
          ctx.font = '700 20px system-ui, -apple-system, sans-serif';
          const ctaTxt = `${draft.ctaLabel.trim()} →`;
          const ctaW = ctx.measureText(ctaTxt).width + 44;
          ctx.fillStyle = accentColor;
          drawRoundedRect(startX, cursorY - 30, ctaW, 48, 14);
          ctx.fill();
          ctx.fillStyle = accentText;
          ctx.fillText(ctaTxt, startX + 22, cursorY + 2);
        }
      }

      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      const slug = (draft.title || 'banner')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
        .slice(0, 32);
      link.download = `FreshVeggie_Banner_${slug || 'design'}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast('Banner PNG downloaded!', 'success');
    } catch {
      showToast('Unable to export PNG preview.', 'error');
    } finally {
      setExportingPng(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <Palette className="text-green-600" size={24} />
            Banner Designing Studio
          </h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Design colorful promotional banners, upload custom banner artwork, and publish live to Customer App sliders.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportPng}
            disabled={exportingPng}
            className="bg-white border border-gray-200 hover:border-gray-300 text-gray-700 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition whitespace-nowrap disabled:opacity-50"
          >
            <Download size={15} />
            {exportingPng ? 'Exporting...' : 'Export PNG'}
          </button>
          {editingBannerId && (
            <button
              type="button"
              onClick={() => {
                setEditingBannerId(null);
                setDraft({ ...DEFAULT_DRAFT, sortOrder: banners.length });
              }}
              className="bg-gray-100 hover:bg-gray-200 text-gray-700 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <RotateCcw size={14} /> New Banner
            </button>
          )}
        </div>
      </div>

      {/* Live Preview Canvas */}
      <div className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Eye size={16} className="text-green-600" />
            <span className="text-xs font-bold uppercase tracking-wider text-gray-700">
              Live Customer App Preview
            </span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-gray-100 text-gray-600">
              {PLACEMENT_OPTIONS.find((p) => p.id === draft.placement)?.label}
            </span>
          </div>

          <div className="inline-flex rounded-xl bg-gray-100 p-1">
            <button
              type="button"
              onClick={() => setPreviewViewport('desktop')}
              className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                previewViewport === 'desktop'
                  ? 'bg-white text-gray-900 shadow-xs'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              <Monitor size={13} /> Desktop
            </button>
            <button
              type="button"
              onClick={() => setPreviewViewport('mobile')}
              className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                previewViewport === 'mobile'
                  ? 'bg-white text-gray-900 shadow-xs'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              <Smartphone size={13} /> Mobile
            </button>
          </div>
        </div>

        <div
          className={`mx-auto transition-all duration-200 ${
            previewViewport === 'mobile' ? 'max-w-[390px]' : 'w-full'
          }`}
        >
          <div className="rounded-2xl overflow-hidden shadow-lg border border-black/5">
            <BannerSlideCard
              banner={previewBanner}
              compact={draft.placement === 'browse_top'}
              onCopyCoupon={(code) => showToast(`Preview coupon copied: ${code}`, 'info')}
            />
          </div>
        </div>
      </div>

      {/* Studio Design Controls */}
      <form
        onSubmit={handleSaveBanner}
        className="grid grid-cols-1 lg:grid-cols-12 gap-5"
      >
        {/* Left Column: Colors, Themes, Pattern & File Upload */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-gray-100 p-5 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <h3 className="font-bold text-gray-800 flex items-center gap-2 text-base">
              <Sparkles size={18} className="text-green-600" />
              Visual Style & Artwork Upload
            </h3>
            <div className="inline-flex rounded-xl bg-gray-100 p-1">
              {(['designed', 'uploaded'] as BannerLayoutMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, layoutMode: mode }))}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                    draft.layoutMode === mode
                      ? 'bg-green-600 text-white shadow-xs'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {mode === 'designed' ? 'Colored Design' : 'Upload Full Banner'}
                </button>
              ))}
            </div>
          </div>

          {draft.layoutMode === 'designed' ? (
            <>
              {/* Curated Multi-Color Presets */}
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-2">
                  Color Theme Presets
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {BANNER_THEME_PRESETS.map((preset) => {
                    const selected = draft.gradientPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset.id)}
                        className={`p-2 rounded-xl border text-left transition ${
                          selected
                            ? 'border-green-600 ring-2 ring-green-200'
                            : 'border-gray-200 hover:border-gray-300'
                        }`}
                      >
                        <div
                          className="h-7 rounded-lg mb-1.5 shadow-inner flex items-center justify-end px-1.5"
                          style={{
                            background: `linear-gradient(135deg, ${preset.bgStartColor}, ${preset.bgEndColor})`
                          }}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-white/60"
                            style={{ backgroundColor: preset.accentColor }}
                          />
                        </div>
                        <p className="text-[11px] font-bold text-gray-700 truncate">
                          {preset.name}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Hex Color Pickers */}
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-2">
                  Custom Gradient & Accent Colors
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {[
                    { key: 'bgStartColor' as const, label: 'Start Color' },
                    { key: 'bgEndColor' as const, label: 'End Color' },
                    { key: 'accentColor' as const, label: 'Button & Tag' },
                    { key: 'textColor' as const, label: 'Text Color' }
                  ].map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center gap-2 p-2 rounded-xl border border-gray-200 bg-gray-50 cursor-pointer"
                    >
                      <input
                        type="color"
                        value={draft[item.key]}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            gradientPreset: 'custom',
                            [item.key]: e.target.value
                          }))
                        }
                        className="w-7 h-7 rounded-lg border-0 bg-transparent cursor-pointer shrink-0"
                      />
                      <div className="min-w-0">
                        <span className="block text-[10px] font-bold text-gray-500">
                          {item.label}
                        </span>
                        <span className="block text-[11px] font-mono font-bold text-gray-800 uppercase">
                          {draft[item.key]}
                        </span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* Background Pattern Style */}
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-2">
                  Background Pattern Texture
                </label>
                <div className="flex flex-wrap gap-2">
                  {PATTERN_OPTIONS.map((pat) => (
                    <button
                      key={pat.id}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, patternStyle: pat.id }))}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                        draft.patternStyle === pat.id
                          ? 'bg-green-600 text-white border-green-600'
                          : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                      }`}
                    >
                      {pat.label}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-blue-900">
                    Overlay Headline & Button on Uploaded Image
                  </p>
                  <p className="text-[11px] text-blue-700">
                    Disable if your uploaded banner file already contains baked-in text and offer graphics.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={draft.showTextOverlay}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, showTextOverlay: e.target.checked }))
                  }
                  className="w-4 h-4 accent-green-600 cursor-pointer shrink-0"
                />
              </div>
            </div>
          )}

          {/* Banner Artwork File Upload + URL + Quick-Pick */}
          <div className="border-t border-gray-100 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                <ImageIcon size={14} className="text-green-600" />
                {draft.layoutMode === 'uploaded'
                  ? 'Upload Banner Graphic File (16:5 Recommended) *'
                  : 'Optional Side Feature Image (Upload / Pick)'}
              </label>
              {draft.imageUrl && (
                <button
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, imageUrl: '' }))}
                  className="text-[11px] font-bold text-red-600 hover:underline flex items-center gap-1"
                >
                  <X size={12} /> Remove Image
                </button>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadBannerFile}
              className="hidden"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={uploadingImage}
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 min-w-[160px] py-2.5 px-3 bg-green-50 hover:bg-green-100 text-green-800 border border-green-300 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition disabled:opacity-50"
              >
                <Upload size={15} />
                {uploadingImage ? 'Compressing & Uploading...' : 'Upload Image File'}
              </button>

              {quickPickAssets.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAssetPicker((prev) => !prev)}
                  className="py-2.5 px-3 bg-gray-50 hover:bg-gray-100 text-gray-700 border border-gray-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <Layers size={14} />
                  {showAssetPicker ? 'Hide Store Assets' : 'Pick Product / Coupon Img'}
                </button>
              )}
            </div>

            <input
              type="text"
              maxLength={500}
              placeholder="Or paste image URL (https://... or /uploads/...)"
              value={draft.imageUrl || ''}
              onChange={(e) => setDraft((prev) => ({ ...prev, imageUrl: e.target.value }))}
              className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-green-500"
            />

            {showAssetPicker && quickPickAssets.length > 0 && (
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 p-2.5 bg-gray-50 rounded-xl border border-gray-200 max-h-44 overflow-y-auto">
                {quickPickAssets.map((asset) => (
                  <button
                    key={asset.url}
                    type="button"
                    title={asset.label}
                    onClick={() => {
                      setDraft((prev) => ({ ...prev, imageUrl: asset.url }));
                      setShowAssetPicker(false);
                    }}
                    className={`rounded-lg overflow-hidden border-2 aspect-square bg-white transition ${
                      draft.imageUrl === asset.url
                        ? 'border-green-600 ring-2 ring-green-200'
                        : 'border-gray-200 hover:border-green-400'
                    }`}
                  >
                    <img
                      src={asset.url}
                      alt={asset.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Copy, Coupon Link, Placement & Publish */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-gray-100 p-5 shadow-sm space-y-4">
          <div className="border-b border-gray-100 pb-3">
            <h3 className="font-bold text-gray-800 text-base">
              Banner Copy, Offer Link & Placement
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-600 mb-1">
                Badge Tag
              </label>
              <input
                type="text"
                maxLength={40}
                placeholder="e.g. HARVEST SPECIAL"
                value={draft.badgeText}
                onChange={(e) => setDraft((prev) => ({ ...prev, badgeText: e.target.value }))}
                className="w-full p-2.5 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-green-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-600 mb-1">
                Attach Coupon Code (Optional)
              </label>
              <select
                value={draft.couponCode || ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, couponCode: e.target.value }))}
                className="w-full p-2.5 border border-gray-200 rounded-xl text-sm outline-none bg-white focus:ring-2 focus:ring-green-500"
              >
                <option value="">No coupon chip</option>
                {coupons.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.discountType === 'percent' ? `${c.discountValue}%` : `₹${c.discountValue}`} Off{c.isActive ? '' : ' - Paused'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">
              Banner Headline *
            </label>
            <input
              type="text"
              required
              maxLength={120}
              placeholder="e.g. Flat 25% OFF Organic Leafy Greens"
              value={draft.title}
              onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
              className="w-full p-2.5 border border-gray-200 rounded-xl text-sm font-bold outline-none focus:ring-2 focus:ring-green-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">
              Subtitle / Offer Details
            </label>
            <textarea
              rows={2}
              maxLength={240}
              placeholder="Describe the seasonal deal or produce collection..."
              value={draft.subtitle}
              onChange={(e) => setDraft((prev) => ({ ...prev, subtitle: e.target.value }))}
              className="w-full p-2.5 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-green-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-600 mb-1">
                Button Text
              </label>
              <input
                type="text"
                maxLength={40}
                placeholder="e.g. Shop Fresh Now"
                value={draft.ctaLabel}
                onChange={(e) => setDraft((prev) => ({ ...prev, ctaLabel: e.target.value }))}
                className="w-full p-2.5 border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-green-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-600 mb-1">
                Button Destination Route
              </label>
              <select
                value={draft.ctaLink}
                onChange={(e) => setDraft((prev) => ({ ...prev, ctaLink: e.target.value }))}
                className="w-full p-2.5 border border-gray-200 rounded-xl text-sm outline-none bg-white focus:ring-2 focus:ring-green-500"
              >
                {BANNER_CTA_ROUTES.map((route) => (
                  <option key={route.value} value={route.value}>
                    {route.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Placement + Sort Order + Active Toggle */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-gray-600 mb-1">
                Show Banner Inside Customer App On
              </label>
              <div className="grid grid-cols-3 gap-2">
                {PLACEMENT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, placement: opt.id }))}
                    className={`p-2 rounded-xl border text-left transition ${
                      draft.placement === opt.id
                        ? 'border-green-600 bg-green-50 text-green-800'
                        : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <p className="text-xs font-bold">{opt.label}</p>
                    <p className="text-[10px] opacity-75 leading-tight">{opt.hint}</p>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-600 mb-1">
                Slide Priority
              </label>
              <input
                type="number"
                min={0}
                max={10000}
                value={draft.sortOrder}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    sortOrder: Math.max(0, Number(e.target.value) || 0)
                  }))
                }
                className="w-full p-2.5 border border-gray-200 rounded-xl text-sm font-bold tabular-nums outline-none focus:ring-2 focus:ring-green-500"
              />
            </div>
          </div>

          <label className="flex items-center justify-between p-3 bg-gray-50 rounded-xl border border-gray-200 cursor-pointer">
            <div>
              <span className="text-xs font-bold text-gray-800 block">
                Publish Immediately to Customer App
              </span>
              <span className="text-[11px] text-gray-500">
                Uncheck to save as paused draft without showing customers yet.
              </span>
            </div>
            <input
              type="checkbox"
              checked={draft.isActive}
              onChange={(e) => setDraft((prev) => ({ ...prev, isActive: e.target.checked }))}
              className="w-4 h-4 accent-green-600 cursor-pointer shrink-0"
            />
          </label>

          <div className="pt-2 flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={savingBanner}
              className="flex-1 bg-green-600 hover:bg-green-700 text-white py-3 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition disabled:opacity-50"
            >
              {editingBannerId ? <CheckCircle2 size={17} /> : <Plus size={17} />}
              {savingBanner
                ? 'Saving Banner...'
                : editingBannerId
                ? 'Save Banner Updates'
                : 'Publish Banner to Customer App'}
            </button>
          </div>
        </div>
      </form>

      {/* Published Banners Inventory */}
      <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-gray-800 text-base">
              Storefront Banners ({banners.length})
            </h3>
            <p className="text-xs text-gray-500">
              Active banners appear in the Customer App Home Hero and Browse catalog carousel ordered by Slide Priority.
            </p>
          </div>
        </div>

        {banners.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-200 p-8 text-center space-y-2">
            <Palette size={28} className="text-gray-300 mx-auto" />
            <p className="text-sm font-bold text-gray-700">No custom banners created yet</p>
            <p className="text-xs text-gray-500 max-w-md mx-auto">
              Customers currently see automatic cards from active coupons. Design and publish your first colored or uploaded banner above to showcase custom promotions!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {banners.map((banner) => (
              <div
                key={banner.id}
                className={`rounded-2xl border overflow-hidden transition ${
                  banner.isActive ? 'border-gray-200 bg-white' : 'border-gray-200 bg-gray-50 opacity-80'
                }`}
              >
                <div className="h-36 relative overflow-hidden">
                  <BannerSlideCard banner={banner} compact />
                </div>

                <div className="p-3.5 flex flex-wrap items-center justify-between gap-2 bg-white border-t border-gray-100">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-gray-900 truncate max-w-[200px]">
                        {banner.title}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-600 tabular-nums">
                        Order #{banner.sortOrder}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">
                        {PLACEMENT_OPTIONS.find((p) => p.id === banner.placement)?.label}
                      </span>
                      {banner.couponCode && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-orange-50 text-orange-700">
                          <Tag size={10} /> {banner.couponCode}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-500 mt-0.5 truncate">
                      {banner.layoutMode === 'uploaded' ? 'Uploaded Artwork' : 'Colored Studio Design'} · Link: {banner.ctaLink}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await toggleBanner(banner.id);
                          showToast(
                            banner.isActive ? 'Banner paused.' : 'Banner activated!',
                            'info'
                          );
                        } catch {
                          showToast('Unable to toggle banner status.', 'error');
                        }
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                        banner.isActive
                          ? 'bg-green-100 text-green-700 hover:bg-green-200'
                          : 'bg-gray-200 text-gray-600 hover:bg-gray-300'
                      }`}
                    >
                      {banner.isActive ? 'ACTIVE' : 'PAUSED'}
                    </button>

                    <button
                      type="button"
                      title="Edit in Studio"
                      onClick={() => handleEditBanner(banner)}
                      className="p-1.5 rounded-lg text-gray-500 hover:text-blue-600 hover:bg-blue-50 transition"
                    >
                      <Edit2 size={15} />
                    </button>

                    <button
                      type="button"
                      title="Duplicate Banner"
                      onClick={() => handleDuplicateBanner(banner)}
                      className="p-1.5 rounded-lg text-gray-500 hover:text-emerald-600 hover:bg-emerald-50 transition"
                    >
                      <Copy size={15} />
                    </button>

                    <button
                      type="button"
                      title="Delete Banner"
                      onClick={async () => {
                        try {
                          await deleteBanner(banner.id);
                          if (editingBannerId === banner.id) {
                            setEditingBannerId(null);
                            setDraft({ ...DEFAULT_DRAFT });
                          }
                          showToast('Banner deleted.', 'info');
                        } catch {
                          showToast('Unable to delete banner.', 'error');
                        }
                      }}
                      className="p-1.5 rounded-lg text-gray-500 hover:text-red-600 hover:bg-red-50 transition"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
