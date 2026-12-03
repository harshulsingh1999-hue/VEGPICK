import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  ExternalLink,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Link2,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Unlink
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useStore } from '../../context/StoreContext';
import { useToast } from '../../context/ToastContext';
import { adminApiFetch } from '../../lib/apiClient';
import { handleImageFallback, sanitizeProductImages } from '../../lib/utils';
import {
  ChangeImageModal,
  ConnectBalancedImageModal,
  DeleteImageModal,
  formatImageBytes,
  ImageConnectionRef,
  ManagedImageItem,
  MediaFileEntry
} from './ImageActionModals';

interface MediaInventoryResponse {
  ok: boolean;
  localFiles: MediaFileEntry[];
  r2Objects: MediaFileEntry[];
  systemAssets: MediaFileEntry[];
  hasR2: boolean;
  r2Bucket: string;
  r2PublicUrl: string;
  checkedAt: string;
}

type FilterMode =
  | 'all'
  | 'connected'
  | 'unconnected'
  | 'broken'
  | 'product'
  | 'coupon'
  | 'banner'
  | 'proof'
  | 'system';

export const ImagesControlCenter: React.FC = () => {
  const { firebaseUser, allOrders, updateOrderProofImage } = useAuth();
  const {
    products,
    coupons,
    banners,
    updateProduct,
    updateCoupon,
    updateBanner
  } = useStore();
  const { showToast } = useToast();

  const [inventory, setInventory] = useState<MediaInventoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [changingItem, setChangingItem] = useState<ManagedImageItem | null>(null);
  const [connectingItem, setConnectingItem] = useState<ManagedImageItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<ManagedImageItem | null>(null);
  const [confirmPurgeBalanced, setConfirmPurgeBalanced] = useState(false);
  const [purgingBalanced, setPurgingBalanced] = useState(false);

  const fetchInventory = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const token = await firebaseUser.getIdToken();
      const res = await adminApiFetch('/api/admin/media/inventory', token);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to scan server image storage.');
      }
      setInventory(data as MediaInventoryResponse);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to fetch server image inventory.'
      );
    } finally {
      setLoading(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    void fetchInventory();
  }, [fetchInventory]);

  const extractCanonicalMediaInfo = useCallback(
    (
      rawUrl: string | undefined,
      r2PublicUrl?: string
    ): { key: string; fileName: string; isManaged: boolean; cleanUrl: string } | null => {
      const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
      if (!trimmed) return null;
      const cleanNoHash = trimmed.split('#')[0].split('?')[0];
      const safeNameRe = /^[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp|ico)$/i;

      if (cleanNoHash.startsWith('/uploads/') || cleanNoHash.startsWith('uploads/')) {
        const fileName = cleanNoHash.split('/').filter(Boolean).pop() || '';
        if (safeNameRe.test(fileName)) {
          return {
            key: `managed:${fileName}`,
            fileName,
            isManaged: true,
            cleanUrl: `/uploads/${fileName}`
          };
        }
      }

      const r2Prefix = r2PublicUrl ? `${r2PublicUrl.replace(/\/+$/, '')}/` : '';
      if (r2Prefix && cleanNoHash.startsWith(r2Prefix)) {
        const fileName = cleanNoHash.slice(r2Prefix.length).split('/').filter(Boolean).pop() || '';
        if (safeNameRe.test(fileName)) {
          return {
            key: `managed:${fileName}`,
            fileName,
            isManaged: true,
            cleanUrl: cleanNoHash
          };
        }
      }

      if (/^https?:\/\//i.test(cleanNoHash)) {
        try {
          const parsed = new URL(cleanNoHash);
          if (parsed.pathname.startsWith('/uploads/')) {
            const fileName = parsed.pathname.split('/').filter(Boolean).pop() || '';
            if (safeNameRe.test(fileName)) {
              return {
                key: `managed:${fileName}`,
                fileName,
                isManaged: true,
                cleanUrl: `/uploads/${fileName}`
              };
            }
          }
        } catch {
          // ignore malformed external URL
        }
      }

      return {
        key: `url:${trimmed}`,
        fileName: cleanNoHash.split('/').filter(Boolean).pop() || 'external-image',
        isManaged: false,
        cleanUrl: trimmed
      };
    },
    []
  );

  // Cross-reference server storage (/uploads + SQLite blob mirror + R2) with Firestore Products, Coupons, Banners & Orders
  const { allImages, systemImages, stats } = useMemo(() => {
    const r2BaseUrl = inventory?.r2PublicUrl || '';
    const connMap = new Map<string, ImageConnectionRef[]>();
    const rawUrlsByKey = new Map<string, Set<string>>();
    const preferredUrlByKey = new Map<string, string>();

    const registerRawUrl = (key: string, rawUrl: string, preferredCandidate?: string) => {
      const set = rawUrlsByKey.get(key) || new Set<string>();
      set.add(rawUrl);
      rawUrlsByKey.set(key, set);
      if (!preferredUrlByKey.has(key)) {
        preferredUrlByKey.set(key, preferredCandidate || rawUrl);
      }
    };

    const pushConn = (rawUrl: string | undefined, ref: ImageConnectionRef) => {
      const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';
      if (!url) return;
      const info = extractCanonicalMediaInfo(url, r2BaseUrl);
      if (!info) return;
      registerRawUrl(info.key, url, info.cleanUrl);
      const list = connMap.get(info.key) || [];
      list.push(ref);
      connMap.set(info.key, list);
    };

    products.forEach((p) => {
      const gallery = sanitizeProductImages(p.images, p.image);
      gallery.forEach((url, idx) => {
        pushConn(url, {
          key: `prod_${p.id}_${idx}_${url}`,
          type: 'product',
          targetId: p.id,
          targetName: p.name,
          detail: idx === 0 ? 'Product Front Image' : `Product Gallery #${idx + 1}`,
          isSoleProductImage: gallery.length <= 1
        });
      });
    });

    coupons.forEach((c) => {
      if (c.image) {
        pushConn(c.image, {
          key: `cpn_${c.code}`,
          type: 'coupon',
          targetId: c.code,
          targetName: c.code,
          detail: 'Coupon Promo Image'
        });
      }
    });

    banners.forEach((b) => {
      if (b.imageUrl) {
        pushConn(b.imageUrl, {
          key: `bnr_${b.id}`,
          type: 'banner',
          targetId: b.id,
          targetName: b.title,
          detail:
            b.placement === 'home_hero'
              ? 'Home Banner'
              : b.placement === 'browse_top'
              ? 'Browse Banner'
              : 'Home & Browse Banner'
        });
      }
    });

    allOrders.forEach((o) => {
      if (o.proofImageUrl) {
        pushConn(o.proofImageUrl, {
          key: `ord_${o.id}`,
          type: 'proof',
          targetId: o.id,
          targetName: `#${o.id}`,
          detail: `Delivery Proof (${o.customerName || 'Customer'})`
        });
      }
    });

    const storageFiles = [
      ...(inventory?.localFiles || []),
      ...(inventory?.r2Objects || [])
    ];
    const storageByKey = new Map<string, MediaFileEntry>();
    const uniqueStorageSizeByKey = new Map<string, number>();
    storageFiles.forEach((file) => {
      const info = extractCanonicalMediaInfo(file.url, r2BaseUrl);
      const key = info?.key || `url:${file.url}`;
      const existing = storageByKey.get(key);
      // Prefer Cloudflare R2 URL as primary storage badge if present alongside local mirror
      if (!existing || file.storageBackend === 'r2') {
        storageByKey.set(key, file);
        preferredUrlByKey.set(key, file.url);
      }
      registerRawUrl(key, file.url, file.url);
      uniqueStorageSizeByKey.set(key, Math.max(uniqueStorageSizeByKey.get(key) || 0, file.sizeBytes || 0));
    });

    const systemUrls = new Set((inventory?.systemAssets || []).map((a) => a.url));
    const mergedKeys = new Set<string>([
      ...Array.from(storageByKey.keys()),
      ...Array.from(connMap.keys())
    ]);

    const inferCategoryFromRef = (
      connections: ImageConnectionRef[],
      fileName: string
    ): ManagedImageItem['category'] => {
      if (connections.length > 0) return connections[0].type;
      const lower = fileName.toLowerCase();
      if (lower.startsWith('product_')) return 'product';
      if (lower.startsWith('coupon_')) return 'coupon';
      if (lower.startsWith('banner_')) return 'banner';
      if (lower.startsWith('proof_')) return 'proof';
      return 'other';
    };

    const items: ManagedImageItem[] = [];
    for (const key of mergedKeys) {
      const storage = storageByKey.get(key);
      const connections = connMap.get(key) || [];
      const primaryUrl = storage?.url || preferredUrlByKey.get(key) || '';
      if (!primaryUrl) continue;
      if (systemUrls.has(primaryUrl) && !storage && connections.length === 0) {
        continue;
      }

      const info = extractCanonicalMediaInfo(primaryUrl, r2BaseUrl);
      const isManagedUploadUrl = Boolean(info?.isManaged);
      const isSystemIconFallback = systemUrls.has(primaryUrl) || primaryUrl === '/app-logo.png';

      const fileName = storage?.fileName || info?.fileName || 'external-image';
      const storageBackend: ManagedImageItem['storageBackend'] = storage
        ? storage.storageBackend
        : isSystemIconFallback
        ? 'public'
        : isManagedUploadUrl
        ? primaryUrl.startsWith('/uploads/')
          ? 'local'
          : 'r2'
        : 'external';

      const fileExists = storage
        ? true
        : isSystemIconFallback
        ? true
        : !isManagedUploadUrl;

      const status: ManagedImageItem['status'] = !fileExists
        ? 'broken'
        : connections.length > 0
        ? 'connected'
        : 'unconnected';

      items.push({
        url: primaryUrl,
        matchedUrls: Array.from(rawUrlsByKey.get(key) || [primaryUrl]),
        fileName,
        category: isSystemIconFallback ? 'system' : inferCategoryFromRef(connections, fileName),
        storageBackend,
        sizeBytes: storage?.sizeBytes ?? null,
        updatedAt: storage?.updatedAt ?? null,
        fileExists,
        isSystemProtected: isSystemIconFallback,
        connections,
        status
      });
    }

    // Sort: broken first, then connected, then unconnected (newest first)
    const rank = { broken: 0, connected: 1, unconnected: 2, system: 3 };
    items.sort((a, b) => {
      if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });

    const sysItems: ManagedImageItem[] = (inventory?.systemAssets || []).map((asset) => ({
      url: asset.url,
      matchedUrls: [asset.url],
      fileName: asset.fileName,
      category: 'system',
      storageBackend: 'public',
      sizeBytes: asset.sizeBytes,
      updatedAt: asset.updatedAt,
      fileExists: true,
      isSystemProtected: true,
      connections: connMap.get(`url:${asset.url}`) || [],
      status: 'system'
    }));

    const connectedItems = items.filter((i) => i.status === 'connected');
    const unconnectedItems = items.filter((i) => i.status === 'unconnected');
    const brokenItems = items.filter((i) => i.status === 'broken');
    const totalStoredBytes = Array.from(uniqueStorageSizeByKey.values()).reduce(
      (sum, bytes) => sum + bytes,
      0
    );
    const balancedBytes = unconnectedItems.reduce((sum, i) => sum + (i.sizeBytes || 0), 0);
    const totalLinks = items.reduce((sum, i) => sum + i.connections.length, 0);

    return {
      allImages: items,
      systemImages: sysItems,
      stats: {
        totalImages: items.length,
        connectedCount: connectedItems.length,
        unconnectedCount: unconnectedItems.length,
        brokenCount: brokenItems.length,
        totalStoredBytes,
        balancedBytes,
        totalLinks,
        localFileCount: inventory?.localFiles.length || 0,
        r2FileCount: inventory?.r2Objects.length || 0,
        systemCount: sysItems.length
      }
    };
  }, [inventory, products, coupons, banners, allOrders, extractCanonicalMediaInfo]);

  const balancedImages = useMemo(
    () => allImages.filter((i) => i.status === 'unconnected'),
    [allImages]
  );

  const visibleImages = useMemo(() => {
    const baseList = filterMode === 'system' ? systemImages : allImages;
    const query = searchTerm.trim().toLowerCase();

    return baseList.filter((item) => {
      if (filterMode === 'connected' && item.status !== 'connected') return false;
      if (filterMode === 'unconnected' && item.status !== 'unconnected') return false;
      if (filterMode === 'broken' && item.status !== 'broken') return false;
      if (
        (filterMode === 'product' ||
          filterMode === 'coupon' ||
          filterMode === 'banner' ||
          filterMode === 'proof') &&
        item.category !== filterMode &&
        !item.connections.some((c) => c.type === filterMode)
      ) {
        return false;
      }

      if (!query) return true;
      const haystack = [
        item.fileName,
        item.url,
        item.storageBackend,
        ...item.connections.map((c) => `${c.targetName} ${c.detail} ${c.targetId}`)
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [allImages, systemImages, filterMode, searchTerm]);

  const deleteStorageUrls = async (urls: string[]) => {
    if (!firebaseUser || urls.length === 0) return null;
    const token = await firebaseUser.getIdToken();
    const res = await adminApiFetch('/api/admin/media/delete', token, {
      method: 'POST',
      body: JSON.stringify({ urls })
    });
    const body = (await res.json().catch(() => ({}))) as {
      error?: string;
      deletedLocalFiles?: number;
      deletedR2Objects?: number;
    };
    if (!res.ok) {
      throw new Error(body.error || 'Failed to delete media file from storage.');
    }
    return body;
  };

  // Replace image across ALL connected products, coupons, banners, and order proofs
  const matchesTargetUrl = (candidate: string | undefined, item: ManagedImageItem): boolean => {
    const clean = typeof candidate === 'string' ? candidate.trim() : '';
    if (!clean) return false;
    if (clean === item.url || item.matchedUrls?.includes(clean)) return true;
    const targetInfo = extractCanonicalMediaInfo(item.url, inventory?.r2PublicUrl);
    const candidateInfo = extractCanonicalMediaInfo(clean, inventory?.r2PublicUrl);
    return Boolean(targetInfo?.isManaged && candidateInfo?.key === targetInfo.key);
  };

  const handleConfirmChangeImage = async (
    item: ManagedImageItem,
    newUrl: string,
    deleteOldStorageFile: boolean
  ) => {
    let updatedRecords = 0;

    for (const p of products) {
      const currentGallery = sanitizeProductImages(p.images, p.image);
      if (!currentGallery.some((u) => matchesTargetUrl(u, item))) continue;
      const replaced = Array.from(
        new Set(currentGallery.map((u) => (matchesTargetUrl(u, item) ? newUrl : u)))
      );
      await updateProduct(p.id, {
        image: replaced[0] || newUrl,
        images: replaced
      });
      updatedRecords += 1;
    }

    for (const c of coupons) {
      if (!matchesTargetUrl(c.image, item)) continue;
      await updateCoupon(c.code, { image: newUrl });
      updatedRecords += 1;
    }

    for (const b of banners) {
      if (!matchesTargetUrl(b.imageUrl, item)) continue;
      await updateBanner(b.id, { imageUrl: newUrl });
      updatedRecords += 1;
    }

    for (const o of allOrders) {
      if (!matchesTargetUrl(o.proofImageUrl, item)) continue;
      await updateOrderProofImage(o.id, newUrl);
      updatedRecords += 1;
    }

    if (deleteOldStorageFile && (item.storageBackend === 'local' || item.storageBackend === 'r2')) {
      await deleteStorageUrls(item.matchedUrls?.length ? item.matchedUrls : [item.url]);
    }

    showToast(
      updatedRecords > 0
        ? `Replaced image across ${updatedRecords} connected record(s)!`
        : 'Updated stored image file cleanly!',
      'success'
    );
    await fetchInventory();
  };

  const handleConnectBalancedImage = async (
    imageUrl: string,
    targetType: 'product_front' | 'product_gallery' | 'coupon' | 'banner',
    targetId: string
  ) => {
    if (targetType === 'product_front' || targetType === 'product_gallery') {
      const targetProd = products.find((p) => p.id === targetId);
      if (!targetProd) return;
      const existing = sanitizeProductImages(targetProd.images, targetProd.image).filter(
        (u) => u !== imageUrl
      );
      const nextGallery =
        targetType === 'product_front'
          ? [imageUrl, ...existing].slice(0, 8)
          : [...existing, imageUrl].slice(0, 8);
      await updateProduct(targetProd.id, {
        image: nextGallery[0],
        images: nextGallery
      });
      showToast(`Connected image to product "${targetProd.name}"`, 'success');
    } else if (targetType === 'coupon') {
      await updateCoupon(targetId, { image: imageUrl });
      showToast(`Connected image to coupon ${targetId}`, 'success');
    } else if (targetType === 'banner') {
      await updateBanner(targetId, { imageUrl });
      showToast('Connected image to storefront banner', 'success');
    }
    await fetchInventory();
  };

  // Delete image from Firestore references + server storage (/uploads / SQLite blob / R2)
  const handleConfirmDeleteImage = async (
    item: ManagedImageItem,
    soleProductFallbackUrl: string
  ) => {
    let unlinkedCount = 0;

    for (const p of products) {
      const currentGallery = sanitizeProductImages(p.images, p.image);
      if (!currentGallery.some((u) => matchesTargetUrl(u, item))) continue;
      const remaining = currentGallery.filter((u) => !matchesTargetUrl(u, item));
      const nextImages =
        remaining.length > 0 ? remaining : [soleProductFallbackUrl || '/app-logo.png'];
      await updateProduct(p.id, {
        image: nextImages[0],
        images: nextImages
      });
      unlinkedCount += 1;
    }

    for (const c of coupons) {
      if (!matchesTargetUrl(c.image, item)) continue;
      await updateCoupon(c.code, { image: '' });
      unlinkedCount += 1;
    }

    for (const b of banners) {
      if (!matchesTargetUrl(b.imageUrl, item)) continue;
      await updateBanner(b.id, {
        imageUrl: '',
        ...(b.layoutMode === 'uploaded' ? { layoutMode: 'designed' as const } : {})
      });
      unlinkedCount += 1;
    }

    for (const o of allOrders) {
      if (!matchesTargetUrl(o.proofImageUrl, item)) continue;
      await updateOrderProofImage(o.id, '');
      unlinkedCount += 1;
    }

    let deletedFilesCount = 0;
    if (!item.isSystemProtected && (item.storageBackend === 'local' || item.storageBackend === 'r2')) {
      const res = await deleteStorageUrls(item.matchedUrls?.length ? item.matchedUrls : [item.url]);
      deletedFilesCount = (res?.deletedLocalFiles || 0) + (res?.deletedR2Objects || 0);
    }

    showToast(
      `Deleted image from data${unlinkedCount > 0 ? ` (${unlinkedCount} link(s) removed)` : ''}${
        deletedFilesCount > 0 ? ` & ${deletedFilesCount} file removed from storage` : ''
      }.`,
      'info'
    );
    await fetchInventory();
  };

  const handlePurgeAllBalanced = async () => {
    const targetUrls = balancedImages
      .filter((i) => !i.isSystemProtected && (i.storageBackend === 'local' || i.storageBackend === 'r2'))
      .map((i) => i.url);
    if (targetUrls.length === 0) {
      setConfirmPurgeBalanced(false);
      return;
    }
    setPurgingBalanced(true);
    try {
      let deletedCount = 0;
      for (let i = 0; i < targetUrls.length; i += 200) {
        const chunk = targetUrls.slice(i, i + 200);
        const res = await deleteStorageUrls(chunk);
        deletedCount += (res?.deletedLocalFiles || 0) + (res?.deletedR2Objects || 0);
      }
      showToast(
        `Cleaned ${deletedCount} unconnected (balanced) image file(s) from storage.`,
        'success'
      );
      setConfirmPurgeBalanced(false);
      await fetchInventory();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to delete balanced images.',
        'error'
      );
    } finally {
      setPurgingBalanced(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-800 flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-green-100 text-green-700 flex items-center justify-center shrink-0">
              <ImageIcon size={20} />
            </span>
            Images Control Center
          </h2>
          <p className="text-sm text-gray-500 mt-0.5">
            The only place in the app where saved or used images are deleted from data — Clean-Up never removes saved images. Inspect every image across storage and catalog records, see where it is connected, manage unconnected (balanced) files, or replace photos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {stats.unconnectedCount > 0 && (
            <button
              type="button"
              onClick={() => setConfirmPurgeBalanced(true)}
              className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition"
            >
              <Trash2 size={14} />
              Delete All Balanced ({stats.unconnectedCount})
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchInventory()}
            className="bg-gray-900 hover:bg-gray-800 disabled:opacity-60 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            {loading ? 'Scanning Images...' : 'Refresh Image Scan'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-700 flex items-center gap-2">
          <AlertTriangle size={16} className="shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs font-bold text-gray-500 uppercase">
            <span>Total Images</span>
            <Layers size={16} className="text-blue-600" />
          </div>
          <p className="text-3xl font-extrabold text-gray-900">{stats.totalImages}</p>
          <p className="text-xs text-gray-500">
            Stored: <strong className="text-gray-700">{formatImageBytes(stats.totalStoredBytes)}</strong> ({stats.localFileCount} local, {stats.r2FileCount} R2)
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-green-100 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs font-bold text-green-700 uppercase">
            <span>Connected Images</span>
            <Link2 size={16} className="text-green-600" />
          </div>
          <p className="text-3xl font-extrabold text-green-700">{stats.connectedCount}</p>
          <p className="text-xs text-gray-500">
            Active across <strong className="text-gray-700">{stats.totalLinks}</strong> connection(s)
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-amber-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs font-bold text-amber-700 uppercase">
            <span>Balanced (Unconnected)</span>
            <Unlink size={16} className="text-amber-600" />
          </div>
          <p className="text-3xl font-extrabold text-amber-700">{stats.unconnectedCount}</p>
          <p className="text-xs text-gray-500">
            Idle in storage: <strong className="text-amber-800">{formatImageBytes(stats.balancedBytes)}</strong>
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-red-100 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-xs font-bold text-red-700 uppercase">
            <span>Missing / Broken Files</span>
            <AlertTriangle size={16} className="text-red-500" />
          </div>
          <p className="text-3xl font-extrabold text-red-600">{stats.brokenCount}</p>
          <p className="text-xs text-gray-500">
            {stats.brokenCount > 0
              ? 'Linked in data but missing on server'
              : 'All linked uploads exist on storage'}
          </p>
        </div>
      </div>

      {/* Missing / Broken Legacy File Explanation & Quick Fix Banner */}
      {stats.brokenCount > 0 && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle size={18} className="text-red-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-red-900">
                {stats.brokenCount} legacy uploaded file(s) are missing on server storage
              </p>
              <p className="text-xs text-red-800">
                Earlier uploads saved only to temporary disk before SQLite WAL durable blob backup was enabled (and Cloudflare R2 is not configured yet), so a server restart cleared those old files. All new uploads are now durably backed up in SQLite WAL &amp; auto-restored on request — click <strong>Fix / Re-upload</strong> on any broken card below to restore its photo.
              </p>
            </div>
          </div>
          {filterMode !== 'broken' && (
            <button
              type="button"
              onClick={() => setFilterMode('broken')}
              className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shrink-0 transition"
            >
              Show Missing ({stats.brokenCount})
            </button>
          )}
        </div>
      )}

      {/* Bulk Balanced Delete Confirmation Banner */}
      {confirmPurgeBalanced && (
        <div className="p-4 bg-amber-50 border border-amber-300 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle size={18} className="text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-amber-900">
                Delete {stats.unconnectedCount} unconnected (balanced) image file(s)?
              </p>
              <p className="text-xs text-amber-800">
                Only images with zero active connections to Products, Coupons, Banners, or Order Proofs will be permanently deleted ({formatImageBytes(stats.balancedBytes)}).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmPurgeBalanced(false)}
              className="px-3 py-2 rounded-xl bg-white border border-amber-300 text-xs font-bold text-gray-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={purgingBalanced}
              onClick={() => void handlePurgeAllBalanced()}
              className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
            >
              {purgingBalanced ? 'Deleting...' : 'Confirm Delete Balanced'}
            </button>
          </div>
        </div>
      )}

      {/* Filters + Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: `All (${stats.totalImages})` },
                { id: 'connected', label: `Connected (${stats.connectedCount})` },
                { id: 'unconnected', label: `Not Connected / Balanced (${stats.unconnectedCount})` },
                { id: 'broken', label: `Missing (${stats.brokenCount})` },
                { id: 'product', label: 'Products' },
                { id: 'coupon', label: 'Coupons' },
                { id: 'banner', label: 'Banners' },
                { id: 'proof', label: 'Order Proofs' },
                { id: 'system', label: `App Icons (${stats.systemCount})` }
              ] as Array<{ id: FilterMode; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                  filterMode === tab.id
                    ? 'bg-gray-900 text-white shadow-xs'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72 shrink-0">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search filename, product, coupon, banner..."
              className="w-full pl-9 pr-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-green-500"
            />
          </div>
        </div>
      </div>

      {/* Images Grid */}
      {visibleImages.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-100 p-10 text-center space-y-2">
          <ImageIcon size={36} className="mx-auto text-gray-300" />
          <p className="font-bold text-gray-700 text-sm">No images match this filter</p>
          <p className="text-xs text-gray-400">
            {filterMode === 'unconnected'
              ? 'Great! Your storage is balanced with zero unconnected idle images.'
              : 'Try switching filters or clearing your search query.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleImages.map((item) => {
            const storageBadge =
              item.storageBackend === 'r2'
                ? { label: 'Cloudflare R2', icon: Cloud, cls: 'bg-orange-50 text-orange-700 border-orange-200' }
                : item.storageBackend === 'local'
                ? { label: 'Local /uploads', icon: HardDrive, cls: 'bg-blue-50 text-blue-700 border-blue-200' }
                : item.storageBackend === 'public'
                ? { label: 'App Icon Asset', icon: ShieldCheck, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
                : { label: 'External URL', icon: ExternalLink, cls: 'bg-purple-50 text-purple-700 border-purple-200' };
            const StorageIcon = storageBadge.icon;

            return (
              <div
                key={`${item.storageBackend}_${item.url}`}
                className={`bg-white rounded-2xl border shadow-xs overflow-hidden flex flex-col justify-between ${
                  item.status === 'broken'
                    ? 'border-red-300'
                    : item.status === 'unconnected'
                    ? 'border-amber-200'
                    : 'border-gray-100'
                }`}
              >
                <div>
                  {/* Image Preview Header */}
                  <div className="relative h-44 bg-gray-100 border-b border-gray-100 overflow-hidden">
                    <img
                      src={item.url}
                      alt={item.fileName}
                      referrerPolicy="no-referrer"
                      onError={(e) => handleImageFallback(e)}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
                      {item.status === 'connected' && (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-green-600 text-white shadow-xs flex items-center gap-1">
                          <CheckCircle2 size={11} /> Connected ({item.connections.length})
                        </span>
                      )}
                      {item.status === 'unconnected' && (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-amber-500 text-white shadow-xs flex items-center gap-1">
                          <Unlink size={11} /> Not Connected (Balanced)
                        </span>
                      )}
                      {item.status === 'broken' && (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-red-600 text-white shadow-xs flex items-center gap-1">
                          <AlertTriangle size={11} /> Missing File ({item.connections.length} link)
                        </span>
                      )}
                      {item.status === 'system' && (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-gray-900/85 text-white shadow-xs flex items-center gap-1">
                          <ShieldCheck size={11} /> App System Icon
                        </span>
                      )}
                    </div>

                    <div className="absolute bottom-2 right-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border inline-flex items-center gap-1 ${storageBadge.cls}`}
                      >
                        <StorageIcon size={11} /> {storageBadge.label}
                      </span>
                    </div>
                  </div>

                  {/* File Details & Connected Places */}
                  <div className="p-4 space-y-3">
                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-sm text-gray-900 truncate" title={item.fileName}>
                          {item.fileName}
                        </p>
                        <span className="text-[11px] font-bold text-gray-600 shrink-0">
                          {formatImageBytes(item.sizeBytes)}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-gray-400 truncate mt-0.5" title={item.url}>
                        {item.url}
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400">
                        Connected Where
                      </p>
                      {item.connections.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {item.connections.map((conn) => (
                            <span
                              key={conn.key}
                              className={`text-[11px] font-semibold px-2 py-1 rounded-lg border ${
                                conn.type === 'product'
                                  ? 'bg-green-50 text-green-800 border-green-200'
                                  : conn.type === 'coupon'
                                  ? 'bg-orange-50 text-orange-800 border-orange-200'
                                  : conn.type === 'banner'
                                  ? 'bg-purple-50 text-purple-800 border-purple-200'
                                  : 'bg-blue-50 text-blue-800 border-blue-200'
                              }`}
                            >
                              {conn.targetName} • {conn.detail}
                            </span>
                          ))}
                        </div>
                      ) : item.status === 'system' ? (
                        <p className="text-xs text-gray-500">
                          Built-in platform icon for Android, iOS &amp; Desktop PWA (Protected).
                        </p>
                      ) : (
                        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-2">
                          Not connected to any Product, Coupon, Banner, or Order — balanced in image storage.
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Action Footer */}
                {!item.isSystemProtected && (
                  <div className="px-4 py-3 bg-gray-50 border-t border-gray-100 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setChangingItem(item)}
                      className={`flex-1 min-w-[100px] py-2 px-3 rounded-xl text-white text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                        item.status === 'broken'
                          ? 'bg-red-600 hover:bg-red-700'
                          : 'bg-blue-600 hover:bg-blue-700'
                      }`}
                    >
                      <RefreshCw size={13} />
                      {item.status === 'broken' ? 'Fix / Re-upload' : 'Change Image'}
                    </button>

                    {item.status === 'unconnected' && (
                      <button
                        type="button"
                        onClick={() => setConnectingItem(item)}
                        className="py-2 px-3 rounded-xl bg-green-50 hover:bg-green-100 text-green-700 border border-green-200 text-xs font-bold flex items-center justify-center gap-1 transition"
                      >
                        <Link2 size={13} /> Connect
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setDeletingItem(item)}
                      className="py-2 px-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-xs font-bold flex items-center justify-center gap-1 transition"
                    >
                      <Trash2 size={13} /> Delete
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Action Modals */}
      <ChangeImageModal
        item={changingItem}
        balancedImages={balancedImages}
        onClose={() => setChangingItem(null)}
        onConfirmChange={handleConfirmChangeImage}
      />

      <ConnectBalancedImageModal
        item={connectingItem}
        products={products}
        coupons={coupons}
        banners={banners}
        onClose={() => setConnectingItem(null)}
        onConnect={handleConnectBalancedImage}
      />

      <DeleteImageModal
        item={deletingItem}
        onClose={() => setDeletingItem(null)}
        onConfirmDelete={handleConfirmDeleteImage}
      />
    </div>
  );
};
