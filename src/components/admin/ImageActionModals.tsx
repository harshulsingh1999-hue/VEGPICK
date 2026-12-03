import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Image as ImageIcon,
  Link2,
  RefreshCw,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { Coupon, Product, StoreBanner } from '../../lib/data';
import { uploadCompressedMedia } from '../../lib/imageUtils';
import { handleImageFallback } from '../../lib/utils';

export type ImageTargetType = 'product' | 'coupon' | 'banner' | 'proof';

export interface ImageConnectionRef {
  key: string;
  type: ImageTargetType;
  targetId: string;
  targetName: string;
  detail: string;
  isSoleProductImage?: boolean;
}

export interface MediaFileEntry {
  url: string;
  fileName: string;
  prefix: 'product' | 'coupon' | 'banner' | 'proof' | 'system' | 'other';
  storageBackend: 'local' | 'r2' | 'public';
  sizeBytes: number;
  updatedAt: string;
}

export interface ManagedImageItem {
  url: string;
  matchedUrls?: string[];
  fileName: string;
  category: 'product' | 'coupon' | 'banner' | 'proof' | 'system' | 'other';
  storageBackend: 'local' | 'r2' | 'external' | 'public';
  sizeBytes: number | null;
  updatedAt: string | null;
  fileExists: boolean;
  isSystemProtected: boolean;
  connections: ImageConnectionRef[];
  status: 'connected' | 'unconnected' | 'broken' | 'system';
}

export const formatImageBytes = (bytes: number | null): string => {
  if (bytes === null || !Number.isFinite(bytes)) return 'External CDN';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

interface ChangeImageModalProps {
  item: ManagedImageItem | null;
  balancedImages: ManagedImageItem[];
  onClose: () => void;
  onConfirmChange: (
    item: ManagedImageItem,
    newUrl: string,
    deleteOldStorageFile: boolean
  ) => Promise<void>;
}

export const ChangeImageModal: React.FC<ChangeImageModalProps> = ({
  item,
  balancedImages,
  onClose,
  onConfirmChange
}) => {
  const [newUrl, setNewUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteOldFile, setDeleteOldFile] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (item) {
      setNewUrl('');
      setDeleteOldFile(item.storageBackend === 'local' || item.storageBackend === 'r2');
      setErrorMsg('');
    }
  }, [item]);

  if (!item) return null;

  const preferredPrefix: 'product' | 'coupon' | 'banner' | 'proof' =
    item.category === 'coupon' ||
    item.category === 'banner' ||
    item.category === 'proof'
      ? item.category
      : item.connections[0]?.type || 'product';

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setErrorMsg('');
    try {
      const uploaded = await uploadCompressedMedia(file, preferredPrefix);
      setNewUrl(uploaded.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newUrl.trim().slice(0, 500);
    if (!clean) {
      setErrorMsg('Please upload a new image, pick a balanced image, or paste a valid URL.');
      return;
    }
    if (clean === item.url) {
      setErrorMsg('Please choose a different image than the current one.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      await onConfirmChange(item, clean, deleteOldFile);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to replace image.');
    } finally {
      setSaving(false);
    }
  };

  const selectableBalanced = balancedImages.filter((b) => b.url !== item.url);

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3">
          <div>
            <h3 className="font-bold text-lg text-gray-900">
              {item.status === 'broken' ? 'Re-upload / Fix Missing Image' : 'Change / Replace Image'}
            </h3>
            <p className="text-xs text-gray-500">
              {item.connections.length > 0
                ? `Updates ${item.connections.length} connected record(s) automatically across your store.`
                : 'Replace this stored image file cleanly.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 p-1"
            aria-label="Close change image modal"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl border border-gray-200">
            <img
              src={item.url}
              alt={item.fileName}
              referrerPolicy="no-referrer"
              onError={(e) => handleImageFallback(e)}
              className="w-16 h-16 rounded-xl object-cover border border-gray-200 bg-white shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-gray-800 truncate">Current: {item.fileName}</p>
              <p className="text-[11px] font-mono text-gray-500 truncate">{item.url}</p>
              <p className="text-[11px] text-gray-500 mt-0.5">
                {item.connections.length > 0
                  ? `Connected in: ${item.connections.map((c) => c.targetName).join(', ')}`
                  : 'Not connected anywhere (Balanced storage file)'}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-gray-700">New Image Upload or URL</label>
              <label className="text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-3 py-1.5 rounded-lg cursor-pointer inline-flex items-center gap-1.5 transition">
                <Upload size={13} />
                {uploading ? 'Compressing (<200KB)...' : 'Upload New Photo'}
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploading || saving}
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            <input
              type="text"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder="Paste https://... or /uploads/... image URL"
              className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-mono outline-none focus:ring-2 focus:ring-blue-500"
            />

            {newUrl.trim() && (
              <div className="flex items-center gap-3 p-2.5 bg-green-50 border border-green-200 rounded-xl">
                <img
                  src={newUrl.trim()}
                  alt="Replacement preview"
                  referrerPolicy="no-referrer"
                  onError={(e) => handleImageFallback(e)}
                  className="w-12 h-12 rounded-lg object-cover border border-green-200 bg-white shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-green-800 flex items-center gap-1">
                    <CheckCircle2 size={13} /> New Image Ready
                  </p>
                  <p className="text-[11px] font-mono text-green-700 truncate">{newUrl.trim()}</p>
                </div>
              </div>
            )}
          </div>

          {selectableBalanced.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold text-gray-600">
                Or Reuse a Balanced (Unconnected) Stored Image ({selectableBalanced.length}):
              </p>
              <div className="grid grid-cols-5 gap-2 max-h-28 overflow-y-auto p-2 bg-amber-50/50 border border-amber-200 rounded-xl">
                {selectableBalanced.map((bal) => (
                  <button
                    key={bal.url}
                    type="button"
                    onClick={() => setNewUrl(bal.url)}
                    title={bal.fileName}
                    className={`relative rounded-lg overflow-hidden border-2 aspect-square transition ${
                      newUrl === bal.url ? 'border-blue-600 ring-2 ring-blue-300' : 'border-white'
                    }`}
                  >
                    <img
                      src={bal.url}
                      alt={bal.fileName}
                      onError={(e) => handleImageFallback(e)}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {(item.storageBackend === 'local' || item.storageBackend === 'r2') && (
            <label className="flex items-center gap-2.5 p-3 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={deleteOldFile}
                onChange={(e) => setDeleteOldFile(e.target.checked)}
                className="w-4 h-4 accent-red-600 rounded"
              />
              <span>Also delete old file ({item.fileName}) from storage after replacing</span>
            </label>
          )}

          {errorMsg && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium">
              {errorMsg}
            </div>
          )}

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading || saving || !newUrl.trim()}
              className="flex-1 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
            >
              <RefreshCw size={14} className={saving ? 'animate-spin' : ''} />
              {saving ? 'Applying Change...' : 'Save Changed Image'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface ConnectBalancedImageModalProps {
  item: ManagedImageItem | null;
  products: Product[];
  coupons: Coupon[];
  banners: StoreBanner[];
  onClose: () => void;
  onConnect: (
    imageUrl: string,
    targetType: 'product_front' | 'product_gallery' | 'coupon' | 'banner',
    targetId: string
  ) => Promise<void>;
}

export const ConnectBalancedImageModal: React.FC<ConnectBalancedImageModalProps> = ({
  item,
  products,
  coupons,
  banners,
  onClose,
  onConnect
}) => {
  const [targetType, setTargetType] = useState<'product_front' | 'product_gallery' | 'coupon' | 'banner'>('product_front');
  const [targetId, setTargetId] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!item) return;
    setErrorMsg('');
    if (item.category === 'coupon' && coupons.length > 0) {
      setTargetType('coupon');
      setTargetId(coupons[0].code);
    } else if (item.category === 'banner' && banners.length > 0) {
      setTargetType('banner');
      setTargetId(banners[0].id);
    } else if (products.length > 0) {
      setTargetType('product_front');
      setTargetId(products[0].id);
    }
  }, [item, products, coupons, banners]);

  if (!item) return null;

  const options =
    targetType === 'coupon'
      ? coupons.map((c) => ({ id: c.code, label: `${c.code} — ${c.description}` }))
      : targetType === 'banner'
      ? banners.map((b) => ({ id: b.id, label: `${b.title} (${b.placement})` }))
      : products.map((p) => ({ id: p.id, label: `${p.name} (${p.category})` }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetId) return;
    setSaving(true);
    setErrorMsg('');
    try {
      await onConnect(item.url, targetType, targetId);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to connect image.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3">
          <div>
            <h3 className="font-bold text-lg text-gray-900">Connect Balanced Image</h3>
            <p className="text-xs text-gray-500">
              Assign this unconnected image to a Product, Coupon, or Banner.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center gap-3 p-3 bg-amber-50/70 border border-amber-200 rounded-xl">
            <img
              src={item.url}
              alt={item.fileName}
              onError={(e) => handleImageFallback(e)}
              className="w-14 h-14 rounded-xl object-cover border border-amber-200 bg-white shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs font-bold text-gray-900 truncate">{item.fileName}</p>
              <p className="text-[11px] text-amber-800">
                {formatImageBytes(item.sizeBytes)} • Ready to connect
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Connect As</label>
            <select
              value={targetType}
              onChange={(e) => {
                const nextType = e.target.value as 'product_front' | 'product_gallery' | 'coupon' | 'banner';
                setTargetType(nextType);
                if (nextType === 'coupon') setTargetId(coupons[0]?.code || '');
                else if (nextType === 'banner') setTargetId(banners[0]?.id || '');
                else setTargetId(products[0]?.id || '');
              }}
              className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold outline-none"
            >
              <option value="product_front">Product Front Image (Main)</option>
              <option value="product_gallery">Product Gallery Photo (Additional)</option>
              <option value="coupon">Coupon Offer Image</option>
              <option value="banner">Storefront Banner Image</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Select Item</label>
            {options.length === 0 ? (
              <p className="text-xs text-gray-500 p-2.5 bg-gray-50 rounded-xl border border-gray-200">
                No items available for this type yet.
              </p>
            ) : (
              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs outline-none"
              >
                {options.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          {errorMsg && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium">
              {errorMsg}
            </div>
          )}

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-700 text-xs font-bold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !targetId}
              className="flex-1 py-2.5 rounded-xl bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Link2 size={14} />
              {saving ? 'Connecting...' : 'Connect Image'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface DeleteImageModalProps {
  item: ManagedImageItem | null;
  onClose: () => void;
  onConfirmDelete: (item: ManagedImageItem, soleProductFallbackUrl: string) => Promise<void>;
}

export const DeleteImageModal: React.FC<DeleteImageModalProps> = ({
  item,
  onClose,
  onConfirmDelete
}) => {
  const [fallbackUrl, setFallbackUrl] = useState('/app-logo.png');
  const [uploadingFallback, setUploadingFallback] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (item) {
      setFallbackUrl('/app-logo.png');
      setErrorMsg('');
    }
  }, [item]);

  if (!item) return null;

  const soleProductConnections = item.connections.filter(
    (c) => c.type === 'product' && c.isSoleProductImage
  );

  const handleFallbackUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingFallback(true);
    setErrorMsg('');
    try {
      const res = await uploadCompressedMedia(file, 'product');
      setFallbackUrl(res.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Fallback image upload failed.');
    } finally {
      setUploadingFallback(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
              <Trash2 size={18} />
            </div>
            <div>
              <h3 className="font-bold text-base text-gray-900">Delete Image From Data</h3>
              <p className="text-xs text-gray-500">
                {item.connections.length > 0
                  ? 'Unlinks from all connected records and deletes file from storage.'
                  : 'Permanently removes this unconnected image file from storage.'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X size={20} />
          </button>
        </div>

        <div className="flex items-center gap-3 p-3 bg-gray-50 border border-gray-200 rounded-xl">
          <img
            src={item.url}
            alt={item.fileName}
            referrerPolicy="no-referrer"
            onError={(e) => handleImageFallback(e)}
            className="w-14 h-14 rounded-xl object-cover border border-gray-200 bg-white shrink-0"
          />
          <div className="min-w-0">
            <p className="text-xs font-bold text-gray-900 truncate">{item.fileName}</p>
            <p className="text-[11px] font-mono text-gray-500 truncate">{item.url}</p>
            <p className="text-[11px] text-gray-500">{formatImageBytes(item.sizeBytes)}</p>
          </div>
        </div>

        {item.connections.length > 0 && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-xl space-y-1.5">
            <p className="text-xs font-bold text-red-800 flex items-center gap-1.5">
              <AlertTriangle size={14} /> Connected in {item.connections.length} place(s):
            </p>
            <ul className="text-[11px] text-red-700 space-y-0.5 max-h-24 overflow-y-auto pl-4 list-disc">
              {item.connections.map((c) => (
                <li key={c.key}>
                  <strong>{c.targetName}</strong> ({c.detail})
                </li>
              ))}
            </ul>
          </div>
        )}

        {soleProductConnections.length > 0 && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-2">
            <p className="text-[11px] text-amber-900 font-semibold">
              {soleProductConnections.map((c) => c.targetName).join(', ')}{' '}
              {soleProductConnections.length === 1 ? 'uses' : 'use'} this as the only photo. Choose a replacement fallback image so catalog data stays valid:
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={fallbackUrl}
                onChange={(e) => setFallbackUrl(e.target.value)}
                className="flex-1 p-2 bg-white border border-amber-300 rounded-lg text-[11px] font-mono outline-none"
                placeholder="/app-logo.png"
              />
              <label className="px-2.5 py-2 rounded-lg bg-white border border-amber-300 text-[11px] font-bold text-amber-900 cursor-pointer shrink-0 inline-flex items-center gap-1">
                <ImageIcon size={12} />
                {uploadingFallback ? '...' : 'Upload'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFallbackUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium">
            {errorMsg}
          </div>
        )}

        <div className="flex gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting || uploadingFallback}
            onClick={async () => {
              setDeleting(true);
              setErrorMsg('');
              try {
                await onConfirmDelete(item, fallbackUrl.trim() || '/app-logo.png');
                onClose();
              } catch (err) {
                setErrorMsg(err instanceof Error ? err.message : 'Unable to delete image.');
              } finally {
                setDeleting(false);
              }
            }}
            className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Trash2 size={14} />
            {deleting ? 'Deleting...' : 'Delete Permanently'}
          </button>
        </div>
      </div>
    </div>
  );
};
