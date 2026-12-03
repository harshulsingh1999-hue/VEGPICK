import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  DocumentData,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  UpdateData,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  adminApiFetch,
  apiFetch,
  invalidateCatalogCache,
  refreshRuntimeServerNodes
} from '../lib/apiClient';
import {
  Product,
  CartItem,
  Coupon,
  StoreBanner,
  BannerPatternStyle,
  BannerPlacement,
  BannerLayoutMode,
  Complaint,
  ServiceArea,
  DeliverySlot,
  AppSettings,
  DEFAULT_APP_SETTINGS
} from '../lib/data';
import { STARTER_COUPONS, STARTER_PRODUCTS } from '../lib/catalogDefaults';
import { getProductFrontImage, sanitizeProductImages } from '../lib/utils';
import { useAuth } from './AuthContext';

interface StoreContextType {
  products: Product[];
  productsLoading: boolean;
  refreshCatalog: () => Promise<void>;
  addProduct: (product: Omit<Product, 'id'>) => Promise<Product>;
  updateProduct: (id: string, updates: Partial<Product>) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;
  toggleStock: (id: string) => Promise<void>;
  seedStarterCatalog: () => Promise<void>;

  cart: CartItem[];
  addToCart: (product: Product, weight: number, quantity?: number) => void;
  addItemsToCart: (entries: Array<{ product: Product; weight: number; quantity?: number }>) => void;
  removeFromCart: (productId: string, weight: number) => void;
  updateQuantity: (productId: string, weight: number, count: number) => void;
  clearCart: () => void;
  cartTotal: number;

  searchQuery: string;
  setSearchQuery: (query: string) => void;
  selectedCategory: string;
  setSelectedCategory: (category: string) => void;
  filteredProducts: Product[];

  coupons: Coupon[];
  addCoupon: (coupon: Coupon) => Promise<void>;
  updateCoupon: (code: string, updates: Partial<Coupon>) => Promise<void>;
  deleteCoupon: (code: string) => Promise<void>;
  toggleCoupon: (code: string) => Promise<void>;

  banners: StoreBanner[];
  addBanner: (banner: Omit<StoreBanner, 'id'>) => Promise<StoreBanner>;
  updateBanner: (id: string, updates: Partial<StoreBanner>) => Promise<void>;
  deleteBanner: (id: string) => Promise<void>;
  toggleBanner: (id: string) => Promise<void>;

  complaints: Complaint[];
  addComplaint: (complaint: Omit<Complaint, 'id' | 'date' | 'userId'>) => Promise<void>;
  updateComplaintStatus: (
    id: string,
    status: Complaint['status'],
    resolutionNotes?: string
  ) => Promise<void>;

  serviceAreas: ServiceArea[];
  addServiceArea: (area: Omit<ServiceArea, 'id'>) => Promise<ServiceArea>;
  updateServiceArea: (id: string, updates: Partial<ServiceArea>) => Promise<void>;
  deleteServiceArea: (id: string) => Promise<void>;
  toggleServiceArea: (id: string) => Promise<void>;
  selectedPincode: string;
  setSelectedPincode: (pincode: string) => void;
  checkPincodeServiceability: (pincode: string) => {
    serviceable: boolean;
    restricted: boolean;
    matchedArea: ServiceArea | null;
    reason?: string;
  };

  deliverySlots: DeliverySlot[];
  addDeliverySlot: (slot: Omit<DeliverySlot, 'id'>) => Promise<DeliverySlot>;
  updateDeliverySlot: (id: string, updates: Partial<DeliverySlot>) => Promise<void>;
  deleteDeliverySlot: (id: string) => Promise<void>;
  toggleDeliverySlot: (id: string) => Promise<void>;
  bulkCreateDeliverySlots: (slots: Array<Omit<DeliverySlot, 'id'>>) => Promise<DeliverySlot[]>;
  deleteDeliverySlotsByDate: (slotDate: string) => Promise<number>;

  appSettings: AppSettings;
  updateAppSettings: (settings: Partial<AppSettings>) => Promise<void>;
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

const GUEST_CART_KEY = 'freshveggie_guest_cart';
const CATALOG_SWR_KEY = 'freshveggie_catalog_swr_v2';
const SELECTED_PINCODE_KEY = 'freshveggie_selected_pincode';

interface CatalogCachePayload {
  products: Product[];
  coupons: Coupon[];
  banners: StoreBanner[];
  serviceAreas: ServiceArea[];
  deliverySlots: DeliverySlot[];
  settings: AppSettings;
}

const sortDeliverySlotsList = (list: DeliverySlot[]): DeliverySlot[] =>
  [...list].sort((a, b) => {
    if (a.scheduleType !== b.scheduleType) {
      return a.scheduleType === 'date' ? -1 : 1;
    }
    if (a.scheduleType === 'date' && a.slotDate !== b.slotDate) {
      return a.slotDate.localeCompare(b.slotDate);
    }
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.startTime.localeCompare(b.startTime);
  });

const normalizeDeliverySlotInput = (
  input: Omit<DeliverySlot, 'id'>
): Omit<DeliverySlot, 'id'> => {
  const scheduleType: 'date' | 'daily' = input.scheduleType === 'date' ? 'date' : 'daily';
  const rawDate = (input.slotDate || '').trim().slice(0, 10);
  if (scheduleType === 'date' && !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(rawDate)) {
    throw new Error('Please choose a valid slot date (YYYY-MM-DD).');
  }
  const slotDate = scheduleType === 'daily' ? '' : rawDate;

  const timeRegex = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
  const startTime = (input.startTime || '').trim();
  const endTime = (input.endTime || '').trim();
  if (!timeRegex.test(startTime) || !timeRegex.test(endTime)) {
    throw new Error('Start time and end time must use valid HH:MM format.');
  }
  if (endTime <= startTime) {
    throw new Error('Slot end time must be after start time.');
  }

  const label = (input.label || '').trim().slice(0, 80);
  if (!label) {
    throw new Error('Delivery slot label cannot be empty.');
  }

  return {
    scheduleType,
    slotDate,
    startTime,
    endTime,
    label,
    isActive: Boolean(input.isActive),
    maxOrders: Math.max(0, Math.min(100000, Math.round(Number(input.maxOrders) || 0))),
    cutoffMinutes: Math.max(0, Math.min(1440, Math.round(Number(input.cutoffMinutes) || 0))),
    sortOrder: Math.max(0, Math.min(10000, Math.round(Number(input.sortOrder) || 0))),
    notes: (input.notes || '').trim().slice(0, 240)
  };
};

const sortBannersList = (list: StoreBanner[]): StoreBanner[] =>
  [...list].sort((a, b) => {
    const orderDiff = (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0);
    if (orderDiff !== 0) return orderDiff;
    return (a.title || '').localeCompare(b.title || '');
  });

const normalizeHexColor = (val: unknown, fallback: string): string => {
  const cleaned = typeof val === 'string' ? val.trim() : '';
  return /^#[0-9A-Fa-f]{6}$/.test(cleaned) ? cleaned : fallback;
};

const normalizeBannerInput = (input: Omit<StoreBanner, 'id'>): Omit<StoreBanner, 'id'> => {
  const title = (input.title || '').trim().slice(0, 120);
  if (!title) {
    throw new Error('Banner headline cannot be empty.');
  }
  const layoutMode: BannerLayoutMode = input.layoutMode === 'uploaded' ? 'uploaded' : 'designed';
  const imageUrl = (input.imageUrl || '').trim().slice(0, 500);
  if (layoutMode === 'uploaded' && !imageUrl) {
    throw new Error('Please upload or paste a banner image for Upload Banner mode.');
  }

  const allowedPatterns: BannerPatternStyle[] = ['none', 'botanical', 'dots', 'waves', 'diagonal'];
  const patternStyle: BannerPatternStyle = allowedPatterns.includes(input.patternStyle)
    ? input.patternStyle
    : 'botanical';

  const allowedPlacements: BannerPlacement[] = ['home_hero', 'browse_top', 'all'];
  const placement: BannerPlacement = allowedPlacements.includes(input.placement)
    ? input.placement
    : 'home_hero';

  return {
    title,
    subtitle: (input.subtitle || '').trim().slice(0, 240),
    badgeText: (input.badgeText || '').trim().slice(0, 40),
    ctaLabel: (input.ctaLabel || '').trim().slice(0, 40),
    ctaLink: (input.ctaLink || '/browse').trim().slice(0, 200) || '/browse',
    ...(input.couponCode && input.couponCode.trim()
      ? { couponCode: input.couponCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32) }
      : {}),
    ...(imageUrl ? { imageUrl } : {}),
    layoutMode,
    gradientPreset: (input.gradientPreset || 'emerald-harvest').trim().slice(0, 64),
    bgStartColor: normalizeHexColor(input.bgStartColor, '#059669'),
    bgEndColor: normalizeHexColor(input.bgEndColor, '#10b981'),
    accentColor: normalizeHexColor(input.accentColor, '#f59e0b'),
    textColor: normalizeHexColor(input.textColor, '#ffffff'),
    patternStyle,
    placement,
    showTextOverlay: Boolean(input.showTextOverlay),
    isActive: Boolean(input.isActive),
    sortOrder: Math.max(0, Math.min(10000, Math.round(Number(input.sortOrder) || 0)))
  };
};

const readCatalogSwr = (): CatalogCachePayload | null => {
  try {
    const raw = localStorage.getItem(CATALOG_SWR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CatalogCachePayload>;
    if (!Array.isArray(parsed.products)) return null;
    return {
      products: parsed.products,
      coupons: Array.isArray(parsed.coupons) ? parsed.coupons : [],
      banners: Array.isArray(parsed.banners) ? sortBannersList(parsed.banners) : [],
      serviceAreas: Array.isArray(parsed.serviceAreas) ? parsed.serviceAreas : [],
      deliverySlots: Array.isArray(parsed.deliverySlots) ? parsed.deliverySlots : [],
      settings: parsed.settings
        ? { ...DEFAULT_APP_SETTINGS, ...parsed.settings }
        : DEFAULT_APP_SETTINGS
    };
  } catch {
    return null;
  }
};

const writeCatalogSwr = (payload: CatalogCachePayload) => {
  try {
    localStorage.setItem(CATALOG_SWR_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
};

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { firebaseUser, authReady, isBootstrappedAdmin } = useAuth();
  const initialSwr = readCatalogSwr();

  const [products, setProducts] = useState<Product[]>(initialSwr?.products || []);
  const [productsLoading, setProductsLoading] = useState(!initialSwr);
  const [coupons, setCoupons] = useState<Coupon[]>(initialSwr?.coupons || []);
  const [banners, setBanners] = useState<StoreBanner[]>(sortBannersList(initialSwr?.banners || []));
  const [serviceAreas, setServiceAreas] = useState<ServiceArea[]>(initialSwr?.serviceAreas || []);
  const [deliverySlots, setDeliverySlots] = useState<DeliverySlot[]>(
    sortDeliverySlotsList(initialSwr?.deliverySlots || [])
  );
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [appSettings, setAppSettings] = useState<AppSettings>(
    initialSwr?.settings || DEFAULT_APP_SETTINGS
  );
  const [selectedPincode, setSelectedPincodeState] = useState<string>(() => {
    try {
      return localStorage.getItem(SELECTED_PINCODE_KEY) || '';
    } catch {
      return '';
    }
  });

  const setSelectedPincode = useCallback((pincode: string) => {
    const cleaned = pincode.replace(/\D/g, '').slice(0, 10);
    setSelectedPincodeState(cleaned);
    try {
      if (cleaned) localStorage.setItem(SELECTED_PINCODE_KEY, cleaned);
      else localStorage.removeItem(SELECTED_PINCODE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(GUEST_CART_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const cartRef = useRef<CartItem[]>(cart);
  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  const fetchEdgeCatalogAndFallback = useCallback(async () => {
    try {
      void refreshRuntimeServerNodes();
      const res = await apiFetch('/api/catalog/bootstrap', {}, 4500);
      if (res.ok) {
        const data = (await res.json()) as {
          products?: Product[];
          coupons?: Coupon[];
          banners?: StoreBanner[];
          serviceAreas?: ServiceArea[];
          deliverySlots?: DeliverySlot[];
          settings?: Partial<AppSettings> | null;
        };
        if (Array.isArray(data.products) && (data.products.length > 0 || Array.isArray(data.serviceAreas))) {
          const nextSettings = data.settings
            ? { ...DEFAULT_APP_SETTINGS, ...data.settings }
            : DEFAULT_APP_SETTINGS;
          const nextCoupons = Array.isArray(data.coupons) ? data.coupons : [];
          const nextBanners = sortBannersList(Array.isArray(data.banners) ? data.banners : []);
          const nextAreas = Array.isArray(data.serviceAreas) ? data.serviceAreas : [];
          const nextSlots = sortDeliverySlotsList(
            Array.isArray(data.deliverySlots) ? data.deliverySlots : []
          );
          setProducts(data.products);
          setCoupons(nextCoupons);
          setBanners(nextBanners);
          setServiceAreas(nextAreas);
          setDeliverySlots(nextSlots);
          setAppSettings(nextSettings);
          setProductsLoading(false);
          writeCatalogSwr({
            products: data.products,
            coupons: nextCoupons,
            banners: nextBanners,
            serviceAreas: nextAreas,
            deliverySlots: nextSlots,
            settings: nextSettings
          });
          return;
        }
      }
    } catch {
      // Fall back cleanly to one-shot Firestore query below
    }

    // One-shot Firestore fallback (no persistent WebSocket listener for public shoppers)
    try {
      const [prodSnap, couponSnap, bannerSnap, areaSnap, slotSnap, settingsSnap] = await Promise.all([
        getDocs(query(collection(db, 'products'), where('pricePerKg', '>=', 0), limit(200))),
        getDocs(query(collection(db, 'coupons'), where('isActive', '==', true), limit(50))),
        getDocs(query(collection(db, 'banners'), where('sortOrder', '>=', 0), limit(50))),
        getDocs(query(collection(db, 'serviceAreas'), where('isActive', '==', true), limit(200))),
        getDocs(query(collection(db, 'deliverySlots'), where('sortOrder', '>=', 0), limit(500))),
        getDoc(doc(db, 'settings', 'store'))
      ]);

      const nextProducts: Product[] = prodSnap.docs.map((d) => ({
        ...(d.data() as Product),
        id: d.id
      }));
      const nextCoupons: Coupon[] = couponSnap.docs.map((d) => ({
        ...(d.data() as Coupon),
        code: d.id
      }));
      const nextBanners: StoreBanner[] = sortBannersList(
        bannerSnap.docs.map((d) => ({
          ...(d.data() as StoreBanner),
          id: d.id
        }))
      );
      const nextAreas: ServiceArea[] = areaSnap.docs.map((d) => ({
        ...(d.data() as ServiceArea),
        id: d.id
      }));
      const nextSlots: DeliverySlot[] = sortDeliverySlotsList(
        slotSnap.docs.map((d) => ({
          ...(d.data() as DeliverySlot),
          id: d.id
        }))
      );
      const nextSettings: AppSettings = settingsSnap.exists()
        ? { ...DEFAULT_APP_SETTINGS, ...(settingsSnap.data() as Partial<AppSettings>) }
        : DEFAULT_APP_SETTINGS;

      setProducts(nextProducts);
      setCoupons(nextCoupons);
      setBanners(nextBanners);
      setServiceAreas(nextAreas);
      setDeliverySlots(nextSlots);
      setAppSettings(nextSettings);
      setProductsLoading(false);
      writeCatalogSwr({
        products: nextProducts,
        coupons: nextCoupons,
        banners: nextBanners,
        serviceAreas: nextAreas,
        deliverySlots: nextSlots,
        settings: nextSettings
      });
    } catch (error) {
      setProductsLoading(false);
      handleFirestoreError(error, OperationType.LIST, 'products');
    }
  }, []);

  // 1. Storefront Catalog, Settings & Service Areas:
  //    - Bootstrapped Admin receives live Firestore onSnapshot sync
  //    - 1M daily customers/guests hydrate from Edge-Cached /api/catalog/bootstrap + SWR (near-zero Firestore reads)
  useEffect(() => {
    if (!authReady) return undefined;

    if (!isBootstrappedAdmin) {
      void fetchEdgeCatalogAndFallback();
      return undefined;
    }

    const q = query(collection(db, 'products'), where('pricePerKg', '>=', 0), limit(200));
    const unsubProducts = onSnapshot(
      q,
      (snapshot) => {
        const list: Product[] = snapshot.docs.map((d) => ({
          ...(d.data() as Product),
          id: d.id
        }));
        setProducts(list);
        setProductsLoading(false);
      },
      (error) => {
        setProductsLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'products');
      }
    );

    const unsubSettings = onSnapshot(
      doc(db, 'settings', 'store'),
      (snap) => {
        if (snap.exists()) {
          setAppSettings({
            ...DEFAULT_APP_SETTINGS,
            ...(snap.data() as Partial<AppSettings>)
          });
        } else {
          setAppSettings(DEFAULT_APP_SETTINGS);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'settings/store');
      }
    );

    const unsubCoupons = onSnapshot(
      query(collection(db, 'coupons'), limit(100)),
      (snapshot) => {
        const list: Coupon[] = snapshot.docs.map((d) => ({
          ...(d.data() as Coupon),
          code: d.id
        }));
        setCoupons(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'coupons');
      }
    );

    const unsubBanners = onSnapshot(
      query(collection(db, 'banners'), limit(100)),
      (snapshot) => {
        const list: StoreBanner[] = snapshot.docs.map((d) => ({
          ...(d.data() as StoreBanner),
          id: d.id
        }));
        setBanners(sortBannersList(list));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'banners');
      }
    );

    const unsubAreas = onSnapshot(
      query(collection(db, 'serviceAreas'), limit(200)),
      (snapshot) => {
        const list: ServiceArea[] = snapshot.docs.map((d) => ({
          ...(d.data() as ServiceArea),
          id: d.id
        }));
        list.sort((a, b) => a.pincode.localeCompare(b.pincode));
        setServiceAreas(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'serviceAreas');
      }
    );

    const unsubSlots = onSnapshot(
      query(collection(db, 'deliverySlots'), limit(500)),
      (snapshot) => {
        const list: DeliverySlot[] = snapshot.docs.map((d) => ({
          ...(d.data() as DeliverySlot),
          id: d.id
        }));
        setDeliverySlots(sortDeliverySlotsList(list));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'deliverySlots');
      }
    );

    return () => {
      unsubProducts();
      unsubSettings();
      unsubCoupons();
      unsubBanners();
      unsubAreas();
      unsubSlots();
    };
  }, [authReady, isBootstrappedAdmin, fetchEdgeCatalogAndFallback]);

  // 2. Live Complaints from Firestore (Authenticated only)
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setComplaints([]);
      return undefined;
    }

    const complaintsQuery = isBootstrappedAdmin
      ? query(collection(db, 'complaints'), limit(150))
      : query(collection(db, 'complaints'), where('userId', '==', firebaseUser.uid), limit(30));

    const unsub = onSnapshot(
      complaintsQuery,
      (snapshot) => {
        const list: Complaint[] = snapshot.docs.map((d) => ({
          ...(d.data() as Complaint),
          id: d.id
        }));
        list.sort((a, b) => b.date.localeCompare(a.date));
        setComplaints(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'complaints');
      }
    );
    return () => unsub();
  }, [authReady, firebaseUser, isBootstrappedAdmin]);

  // 5. Cross-device persistent Cart (synced to carts/{uid} when logged in)
  useEffect(() => {
    if (!authReady) return undefined;

    if (!firebaseUser) {
      localStorage.setItem(GUEST_CART_KEY, JSON.stringify(cart));
      return undefined;
    }

    const cartRef = doc(db, 'carts', firebaseUser.uid);
    const unsub = onSnapshot(
      cartRef,
      (snap) => {
        let guestItems: CartItem[] = [];
        try {
          const guestRaw = localStorage.getItem(GUEST_CART_KEY);
          const parsed = guestRaw ? JSON.parse(guestRaw) : [];
          if (Array.isArray(parsed)) {
            guestItems = parsed;
          }
        } catch {
          guestItems = [];
        }

        if (snap.exists()) {
          const data = snap.data() as { items?: CartItem[] };
          const remoteItems = Array.isArray(data.items) ? data.items : [];
          if (guestItems.length > 0) {
            const merged = [...remoteItems];
            for (const gItem of guestItems) {
              const idx = merged.findIndex(
                (r) => r.id === gItem.id && r.selectedWeight === gItem.selectedWeight
              );
              if (idx >= 0) {
                merged[idx] = {
                  ...merged[idx],
                  quantity: merged[idx].quantity + (gItem.quantity || 1)
                };
              } else {
                merged.push(gItem);
              }
            }
            const bounded = merged.slice(0, 50);
            setCart(bounded);
            setDoc(cartRef, {
              uid: firebaseUser.uid,
              items: bounded,
              updatedAt: serverTimestamp()
            }).catch((err) => handleFirestoreError(err, OperationType.WRITE, `carts/${firebaseUser.uid}`));
            localStorage.removeItem(GUEST_CART_KEY);
          } else {
            setCart(remoteItems);
          }
        } else if (guestItems.length > 0) {
          const bounded = guestItems.slice(0, 50);
          setCart(bounded);
          setDoc(cartRef, {
            uid: firebaseUser.uid,
            items: bounded,
            updatedAt: serverTimestamp()
          }).catch((err) => handleFirestoreError(err, OperationType.WRITE, `carts/${firebaseUser.uid}`));
          localStorage.removeItem(GUEST_CART_KEY);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `carts/${firebaseUser.uid}`);
      }
    );

    return () => unsub();
  }, [authReady, firebaseUser]);

  const persistCart = useCallback(
    (nextCart: CartItem[]) => {
      const bounded = nextCart.slice(0, 50);
      cartRef.current = bounded;
      setCart(bounded);
      if (!firebaseUser) {
        localStorage.setItem(GUEST_CART_KEY, JSON.stringify(bounded));
        return;
      }
      const cartRefDoc = doc(db, 'carts', firebaseUser.uid);
      setDoc(cartRefDoc, {
        uid: firebaseUser.uid,
        items: bounded,
        updatedAt: serverTimestamp()
      }).catch((err) => handleFirestoreError(err, OperationType.WRITE, `carts/${firebaseUser.uid}`));
    },
    [firebaseUser]
  );

  // Admin Product CRUD
  const addProduct = async (productData: Omit<Product, 'id'>): Promise<Product> => {
    const id = 'prod_' + Math.random().toString(36).slice(2, 9);
    const normalizedImages = sanitizeProductImages(productData.images, productData.image);
    const frontImage = normalizedImages[0] || productData.image.trim().slice(0, 500);
    const newProduct: Product = {
      id,
      name: productData.name.trim().slice(0, 120),
      category: productData.category,
      pricePerKg: Math.max(0, Number(productData.pricePerKg) || 0),
      image: frontImage,
      images: normalizedImages.length > 0 ? normalizedImages : [frontImage],
      available: Boolean(productData.available),
      description: productData.description.trim().slice(0, 1000),
      rating: Number(productData.rating) || 4.5,
      reviews: Number(productData.reviews) || 0
    };
    try {
      await setDoc(doc(db, 'products', id), {
        ...newProduct,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      if (!isBootstrappedAdmin) {
        setProducts((prev) => [...prev, newProduct]);
      }
      invalidateCatalogCache();
      return newProduct;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `products/${id}`);
    }
  };

  const cleanupRemovedUploadUrls = useCallback((candidateUrls: string[]) => {
    const uploadUrls = Array.from(
      new Set(
        candidateUrls
          .map((u) => (typeof u === 'string' ? u.trim() : ''))
          .filter((u) => u.includes('/uploads/'))
      )
    );
    if (uploadUrls.length === 0) return;
    const currentUser = auth.currentUser;
    if (!currentUser) return;
    void currentUser
      .getIdToken()
      .then((idToken) =>
        adminApiFetch('/api/admin/media/delete', idToken, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ urls: uploadUrls })
        })
      )
      .catch(() => {});
  }, []);

  const updateProduct = async (id: string, updates: Partial<Product>): Promise<void> => {
    const existing = products.find((p) => p.id === id);
    if (!existing) return;
    const oldImages = sanitizeProductImages(existing.images, existing.image);
    const rawGallery =
      updates.images !== undefined
        ? sanitizeProductImages(updates.images, updates.image ?? existing.image)
        : updates.image !== undefined
        ? sanitizeProductImages([updates.image, ...(existing.images || []).filter((u) => u !== updates.image)], updates.image)
        : sanitizeProductImages(existing.images, existing.image);
    const frontImage = rawGallery[0] || (updates.image ?? existing.image).trim().slice(0, 500);
    const normalizedImages = rawGallery.length > 0 ? rawGallery : [frontImage];

    const updatedProduct: Product = {
      ...existing,
      name: (updates.name ?? existing.name).trim().slice(0, 120),
      category: updates.category ?? existing.category,
      pricePerKg: Math.max(0, Number(updates.pricePerKg ?? existing.pricePerKg)),
      image: frontImage,
      images: normalizedImages,
      available: updates.available ?? existing.available,
      description: (updates.description ?? existing.description).trim().slice(0, 1000),
      rating: updates.rating ?? existing.rating,
      reviews: updates.reviews ?? existing.reviews
    };
    try {
      await updateDoc(doc(db, 'products', id), {
        name: updatedProduct.name,
        category: updatedProduct.category,
        pricePerKg: updatedProduct.pricePerKg,
        image: updatedProduct.image,
        images: normalizedImages,
        available: updatedProduct.available,
        description: updatedProduct.description,
        rating: updatedProduct.rating,
        reviews: updatedProduct.reviews,
        updatedAt: serverTimestamp()
      });
      if (!isBootstrappedAdmin) {
        setProducts((prev) => prev.map((p) => (p.id === id ? updatedProduct : p)));
      }
      const otherUsed = new Set(
        products
          .filter((p) => p.id !== id)
          .flatMap((p) => sanitizeProductImages(p.images, p.image))
      );
      const removedImages = oldImages.filter(
        (u) => !normalizedImages.includes(u) && !otherUsed.has(u)
      );
      cleanupRemovedUploadUrls(removedImages);
      invalidateCatalogCache();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `products/${id}`);
    }
  };

  const deleteProduct = async (id: string): Promise<void> => {
    const target = products.find((p) => p.id === id);
    try {
      await deleteDoc(doc(db, 'products', id));
      if (!isBootstrappedAdmin) {
        setProducts((prev) => prev.filter((p) => p.id !== id));
      }
      if (target) {
        const otherUsed = new Set(
          products
            .filter((p) => p.id !== id)
            .flatMap((p) => sanitizeProductImages(p.images, p.image))
        );
        const targetUrls = sanitizeProductImages(target.images, target.image).filter(
          (u) => !otherUsed.has(u)
        );
        cleanupRemovedUploadUrls(targetUrls);
      }
      invalidateCatalogCache();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `products/${id}`);
    }
  };

  const toggleStock = async (id: string): Promise<void> => {
    const target = products.find((p) => p.id === id);
    if (!target) return;
    await updateProduct(id, { available: !target.available });
  };

  // Admin Starter Catalog Initialization
  const seedStarterCatalog = async (): Promise<void> => {
    try {
      const batch = writeBatch(db);
      STARTER_PRODUCTS.forEach((item, index) => {
        const id = `prod_${index + 1}`;
        batch.set(doc(db, 'products', id), {
          ...item,
          id,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      });

      STARTER_COUPONS.forEach((coupon) => {
        batch.set(doc(db, 'coupons', coupon.code), {
          ...coupon,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      });

      batch.set(doc(db, 'settings', 'store'), {
        ...appSettings,
        catalogInitialized: true,
        updatedAt: serverTimestamp()
      });

      await batch.commit();
      if (!isBootstrappedAdmin) {
        setProducts(
          STARTER_PRODUCTS.map((item, index) => ({
            ...item,
            id: `prod_${index + 1}`
          }))
        );
        setCoupons(STARTER_COUPONS);
        setAppSettings((prev) => ({ ...prev, catalogInitialized: true }));
      }
      invalidateCatalogCache();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'products/starter-catalog');
    }
  };

  // Admin Coupons CRUD
  const addCoupon = async (coupon: Coupon): Promise<void> => {
    const cleanCode = coupon.code.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
    if (cleanCode.length < 2) {
      throw new Error('Coupon code must contain at least 2 letters or numbers.');
    }
    const cleanDesc = coupon.description.trim().slice(0, 240);
    if (!cleanDesc) {
      throw new Error('Coupon description cannot be empty.');
    }
    const cleanExpiry = (coupon.expiry || '').trim().slice(0, 32);
    if (cleanExpiry.length < 4) {
      throw new Error('Please choose a valid coupon expiry date.');
    }
    const rawDiscount = Number(coupon.discountValue);
    const rawMinOrder = Number(coupon.minOrder);
    const cleanImage = (coupon.image || '').trim().slice(0, 500);

    const savedCoupon: Coupon = {
      code: cleanCode,
      description: cleanDesc,
      discountType: coupon.discountType,
      discountValue: Math.max(
        0,
        Math.min(10000, Number.isFinite(rawDiscount) ? rawDiscount : 0)
      ),
      minOrder: Math.max(
        0,
        Math.min(100000, Number.isFinite(rawMinOrder) ? rawMinOrder : 0)
      ),
      isActive: Boolean(coupon.isActive),
      expiry: cleanExpiry,
      ...(cleanImage ? { image: cleanImage } : {})
    };
    try {
      await setDoc(doc(db, 'coupons', cleanCode), {
        ...savedCoupon,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      if (!isBootstrappedAdmin) {
        setCoupons((prev) => [
          ...prev.filter((c) => c.code !== cleanCode),
          savedCoupon
        ]);
      }
      invalidateCatalogCache();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `coupons/${cleanCode}`);
    }
  };

  const updateCoupon = async (code: string, updates: Partial<Coupon>): Promise<void> => {
    const existing = coupons.find((c) => c.code === code);
    if (!existing) return;

    const cleanDesc = (updates.description ?? existing.description).trim().slice(0, 240);
    if (!cleanDesc) {
      throw new Error('Coupon description cannot be empty.');
    }
    const cleanExpiry = (updates.expiry ?? existing.expiry).trim().slice(0, 32);
    if (cleanExpiry.length < 4) {
      throw new Error('Please choose a valid coupon expiry date.');
    }
    const discountType = updates.discountType ?? existing.discountType;
    const rawDiscount = Number(updates.discountValue ?? existing.discountValue);
    const rawMinOrder = Number(updates.minOrder ?? existing.minOrder);
    const nextIsActive = updates.isActive ?? existing.isActive;
    const rawImage = updates.image !== undefined ? updates.image : existing.image;
    const cleanImage = (rawImage || '').trim().slice(0, 500);

    const payload: UpdateData<DocumentData> = {
      description: cleanDesc,
      discountType,
      discountValue: Math.max(0, Math.min(10000, Number.isFinite(rawDiscount) ? rawDiscount : 0)),
      minOrder: Math.max(0, Math.min(100000, Number.isFinite(rawMinOrder) ? rawMinOrder : 0)),
      isActive: Boolean(nextIsActive),
      expiry: cleanExpiry,
      image: cleanImage ? cleanImage : deleteField(),
      updatedAt: serverTimestamp()
    };

    try {
      await updateDoc(doc(db, 'coupons', code), payload);
      const merged: Coupon = {
        code,
        description: cleanDesc,
        discountType,
        discountValue: Number(payload.discountValue),
        minOrder: Number(payload.minOrder),
        isActive: Boolean(nextIsActive),
        expiry: cleanExpiry,
        ...(cleanImage ? { image: cleanImage } : {})
      };
      if (!isBootstrappedAdmin) {
        setCoupons((prev) => prev.map((c) => (c.code === code ? merged : c)));
      }
      if (existing.image && existing.image !== cleanImage) {
        const stillUsed = coupons.some((c) => c.code !== code && c.image === existing.image);
        if (!stillUsed) cleanupRemovedUploadUrls([existing.image]);
      }
      invalidateCatalogCache();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `coupons/${code}`);
    }
  };

  const deleteCoupon = async (code: string): Promise<void> => {
    const target = coupons.find((c) => c.code === code);
    try {
      await deleteDoc(doc(db, 'coupons', code));
      if (!isBootstrappedAdmin) {
        setCoupons((prev) => prev.filter((c) => c.code !== code));
      }
      if (target?.image) {
        const stillUsed = coupons.some((c) => c.code !== code && c.image === target.image);
        if (!stillUsed) cleanupRemovedUploadUrls([target.image]);
      }
      invalidateCatalogCache();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `coupons/${code}`);
    }
  };

  const toggleCoupon = async (code: string): Promise<void> => {
    const target = coupons.find((c) => c.code === code);
    if (!target) return;
    try {
      await updateDoc(doc(db, 'coupons', code), {
        isActive: !target.isActive,
        updatedAt: serverTimestamp()
      });
      if (!isBootstrappedAdmin) {
        setCoupons((prev) =>
          prev.map((c) => (c.code === code ? { ...c, isActive: !target.isActive } : c))
        );
      }
      invalidateCatalogCache();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `coupons/${code}`);
    }
  };

  // Admin Storefront Banners CRUD
  const addBanner = async (banner: Omit<StoreBanner, 'id'>): Promise<StoreBanner> => {
    const clean = normalizeBannerInput(banner);
    const id = `bnr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const payload: Record<string, unknown> = {
      id,
      title: clean.title,
      subtitle: clean.subtitle,
      badgeText: clean.badgeText,
      ctaLabel: clean.ctaLabel,
      ctaLink: clean.ctaLink,
      ...(clean.couponCode ? { couponCode: clean.couponCode } : {}),
      ...(clean.imageUrl ? { imageUrl: clean.imageUrl } : {}),
      layoutMode: clean.layoutMode,
      gradientPreset: clean.gradientPreset,
      bgStartColor: clean.bgStartColor,
      bgEndColor: clean.bgEndColor,
      accentColor: clean.accentColor,
      textColor: clean.textColor,
      patternStyle: clean.patternStyle,
      placement: clean.placement,
      showTextOverlay: clean.showTextOverlay,
      isActive: clean.isActive,
      sortOrder: clean.sortOrder,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    try {
      await setDoc(doc(db, 'banners', id), payload);
      const created: StoreBanner = { ...clean, id };
      if (!isBootstrappedAdmin) {
        setBanners((prev) => sortBannersList([...prev, created]));
      }
      invalidateCatalogCache();
      return created;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `banners/${id}`);
    }
  };

  const updateBanner = async (id: string, updates: Partial<StoreBanner>): Promise<void> => {
    const existing = banners.find((b) => b.id === id);
    if (!existing) return;

    const clean = normalizeBannerInput({
      title: updates.title ?? existing.title,
      subtitle: updates.subtitle !== undefined ? updates.subtitle : existing.subtitle,
      badgeText: updates.badgeText !== undefined ? updates.badgeText : existing.badgeText,
      ctaLabel: updates.ctaLabel !== undefined ? updates.ctaLabel : existing.ctaLabel,
      ctaLink: updates.ctaLink !== undefined ? updates.ctaLink : existing.ctaLink,
      couponCode: updates.couponCode !== undefined ? updates.couponCode : existing.couponCode,
      imageUrl: updates.imageUrl !== undefined ? updates.imageUrl : existing.imageUrl,
      layoutMode: updates.layoutMode ?? existing.layoutMode,
      gradientPreset: updates.gradientPreset ?? existing.gradientPreset,
      bgStartColor: updates.bgStartColor ?? existing.bgStartColor,
      bgEndColor: updates.bgEndColor ?? existing.bgEndColor,
      accentColor: updates.accentColor ?? existing.accentColor,
      textColor: updates.textColor ?? existing.textColor,
      patternStyle: updates.patternStyle ?? existing.patternStyle,
      placement: updates.placement ?? existing.placement,
      showTextOverlay:
        updates.showTextOverlay !== undefined ? updates.showTextOverlay : existing.showTextOverlay,
      isActive: updates.isActive !== undefined ? updates.isActive : existing.isActive,
      sortOrder: updates.sortOrder !== undefined ? updates.sortOrder : existing.sortOrder
    });

    const payload: UpdateData<DocumentData> = {
      title: clean.title,
      subtitle: clean.subtitle,
      badgeText: clean.badgeText,
      ctaLabel: clean.ctaLabel,
      ctaLink: clean.ctaLink,
      couponCode: clean.couponCode ? clean.couponCode : deleteField(),
      imageUrl: clean.imageUrl ? clean.imageUrl : deleteField(),
      layoutMode: clean.layoutMode,
      gradientPreset: clean.gradientPreset,
      bgStartColor: clean.bgStartColor,
      bgEndColor: clean.bgEndColor,
      accentColor: clean.accentColor,
      textColor: clean.textColor,
      patternStyle: clean.patternStyle,
      placement: clean.placement,
      showTextOverlay: clean.showTextOverlay,
      isActive: clean.isActive,
      sortOrder: clean.sortOrder,
      updatedAt: serverTimestamp()
    };

    try {
      await updateDoc(doc(db, 'banners', id), payload);
      if (!isBootstrappedAdmin) {
        const merged: StoreBanner = { ...clean, id };
        setBanners((prev) => sortBannersList(prev.map((b) => (b.id === id ? merged : b))));
      }
      if (existing.imageUrl && existing.imageUrl !== clean.imageUrl) {
        const stillUsed = banners.some((b) => b.id !== id && b.imageUrl === existing.imageUrl);
        if (!stillUsed) cleanupRemovedUploadUrls([existing.imageUrl]);
      }
      invalidateCatalogCache();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `banners/${id}`);
    }
  };

  const deleteBanner = async (id: string): Promise<void> => {
    const target = banners.find((b) => b.id === id);
    try {
      await deleteDoc(doc(db, 'banners', id));
      if (!isBootstrappedAdmin) {
        setBanners((prev) => prev.filter((b) => b.id !== id));
      }
      if (target?.imageUrl) {
        const stillUsed = banners.some((b) => b.id !== id && b.imageUrl === target.imageUrl);
        if (!stillUsed) cleanupRemovedUploadUrls([target.imageUrl]);
      }
      invalidateCatalogCache();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `banners/${id}`);
    }
  };

  const toggleBanner = async (id: string): Promise<void> => {
    const target = banners.find((b) => b.id === id);
    if (!target) return;
    await updateBanner(id, { isActive: !target.isActive });
  };

  // Complaints CRUD
  const addComplaint = async (
    data: Omit<Complaint, 'id' | 'date' | 'userId'>
  ): Promise<void> => {
    if (!firebaseUser) {
      throw new Error('Please sign in to submit a support ticket.');
    }
    const id = 'TKT-' + Math.floor(1000 + Math.random() * 9000);
    const cleanPhone = data.customerPhone.replace(/\D/g, '').slice(0, 15);
    const ticket: Complaint = {
      id,
      userId: firebaseUser.uid,
      orderId: (data.orderId || 'GENERAL').trim().slice(0, 128),
      customerName: data.customerName.trim().slice(0, 120),
      customerPhone: cleanPhone,
      category: data.category,
      subject: data.subject.trim().slice(0, 160),
      description: data.description.trim().slice(0, 2000),
      status: 'open',
      date: new Date().toISOString().split('T')[0]
    };

    try {
      await setDoc(doc(db, 'complaints', id), {
        ...ticket,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `complaints/${id}`);
    }
  };

  const updateComplaintStatus = async (
    id: string,
    status: Complaint['status'],
    resolutionNotes?: string
  ): Promise<void> => {
    try {
      const payload: UpdateData<DocumentData> = {
        status,
        updatedAt: serverTimestamp()
      };
      if (typeof resolutionNotes === 'string') {
        payload.resolutionNotes = resolutionNotes.trim().slice(0, 1000);
      }
      await updateDoc(doc(db, 'complaints', id), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `complaints/${id}`);
    }
  };

  // Service Areas & Pincode CRUD
  const addServiceArea = async (areaData: Omit<ServiceArea, 'id'>): Promise<ServiceArea> => {
    const cleanPin = areaData.pincode.replace(/\D/g, '').slice(0, 10);
    if (cleanPin.length < 4) {
      throw new Error('Pincode must be between 4 and 10 digits.');
    }
    const id = `area_${cleanPin}_${Math.random().toString(36).slice(2, 6)}`;
    const payload: Record<string, unknown> = {
      id,
      name: areaData.name.trim().slice(0, 100),
      city: areaData.city.trim().slice(0, 80),
      pincode: cleanPin,
      isActive: Boolean(areaData.isActive),
      etaMinutes: Math.max(5, Math.min(1440, Number(areaData.etaMinutes) || 30)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    if (typeof areaData.deliveryFeeOverride === 'number' && Number.isFinite(areaData.deliveryFeeOverride)) {
      payload.deliveryFeeOverride = Math.max(0, Math.min(5000, areaData.deliveryFeeOverride));
    }
    if (typeof areaData.minOrderOverride === 'number' && Number.isFinite(areaData.minOrderOverride)) {
      payload.minOrderOverride = Math.max(0, Math.min(50000, areaData.minOrderOverride));
    }
    if (areaData.notes && areaData.notes.trim()) {
      payload.notes = areaData.notes.trim().slice(0, 240);
    }

    try {
      await setDoc(doc(db, 'serviceAreas', id), payload);
      const createdArea: ServiceArea = {
        id,
        name: String(payload.name),
        city: String(payload.city),
        pincode: cleanPin,
        isActive: Boolean(payload.isActive),
        etaMinutes: Number(payload.etaMinutes),
        deliveryFeeOverride:
          typeof payload.deliveryFeeOverride === 'number' ? payload.deliveryFeeOverride : null,
        minOrderOverride:
          typeof payload.minOrderOverride === 'number' ? payload.minOrderOverride : null,
        notes: typeof payload.notes === 'string' ? payload.notes : ''
      };
      if (!isBootstrappedAdmin) {
        setServiceAreas((prev) =>
          [...prev, createdArea].sort((a, b) => a.pincode.localeCompare(b.pincode))
        );
      }
      invalidateCatalogCache();
      return createdArea;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `serviceAreas/${id}`);
    }
  };

  const updateServiceArea = async (id: string, updates: Partial<ServiceArea>): Promise<void> => {
    const existing = serviceAreas.find((a) => a.id === id);
    if (!existing) return;
    const cleanPin = (updates.pincode ?? existing.pincode).replace(/\D/g, '').slice(0, 10);
    if (cleanPin.length < 4) {
      throw new Error('Pincode must be between 4 and 10 digits.');
    }

    const updatedName = (updates.name ?? existing.name).trim().slice(0, 100);
    const updatedCity = (updates.city ?? existing.city).trim().slice(0, 80);
    const updatedIsActive = updates.isActive ?? existing.isActive;
    const updatedEta = Math.max(5, Math.min(1440, Number(updates.etaMinutes ?? existing.etaMinutes) || 30));

    const payload: UpdateData<DocumentData> = {
      name: updatedName,
      city: updatedCity,
      pincode: cleanPin,
      isActive: updatedIsActive,
      etaMinutes: updatedEta,
      updatedAt: serverTimestamp()
    };

    let resolvedFee: number | null =
      typeof existing.deliveryFeeOverride === 'number' ? existing.deliveryFeeOverride : null;
    if (updates.deliveryFeeOverride === null) {
      payload.deliveryFeeOverride = deleteField();
      resolvedFee = null;
    } else if (
      typeof updates.deliveryFeeOverride === 'number' &&
      Number.isFinite(updates.deliveryFeeOverride)
    ) {
      const clampedFee = Math.max(0, Math.min(5000, updates.deliveryFeeOverride));
      payload.deliveryFeeOverride = clampedFee;
      resolvedFee = clampedFee;
    } else if (
      typeof existing.deliveryFeeOverride === 'number' &&
      Number.isFinite(existing.deliveryFeeOverride)
    ) {
      payload.deliveryFeeOverride = Math.max(0, Math.min(5000, existing.deliveryFeeOverride));
    }

    let resolvedMin: number | null =
      typeof existing.minOrderOverride === 'number' ? existing.minOrderOverride : null;
    if (updates.minOrderOverride === null) {
      payload.minOrderOverride = deleteField();
      resolvedMin = null;
    } else if (
      typeof updates.minOrderOverride === 'number' &&
      Number.isFinite(updates.minOrderOverride)
    ) {
      const clampedMin = Math.max(0, Math.min(50000, updates.minOrderOverride));
      payload.minOrderOverride = clampedMin;
      resolvedMin = clampedMin;
    } else if (
      typeof existing.minOrderOverride === 'number' &&
      Number.isFinite(existing.minOrderOverride)
    ) {
      payload.minOrderOverride = Math.max(0, Math.min(50000, existing.minOrderOverride));
    }

    let resolvedNotes = existing.notes || '';
    if (updates.notes !== undefined) {
      const trimmedNotes = updates.notes.trim().slice(0, 240);
      if (trimmedNotes) {
        payload.notes = trimmedNotes;
        resolvedNotes = trimmedNotes;
      } else {
        payload.notes = deleteField();
        resolvedNotes = '';
      }
    } else if (existing.notes && existing.notes.trim()) {
      payload.notes = existing.notes.trim().slice(0, 240);
    }

    try {
      await updateDoc(doc(db, 'serviceAreas', id), payload);
      if (!isBootstrappedAdmin) {
        const mergedArea: ServiceArea = {
          id,
          name: updatedName,
          city: updatedCity,
          pincode: cleanPin,
          isActive: updatedIsActive,
          etaMinutes: updatedEta,
          deliveryFeeOverride: resolvedFee,
          minOrderOverride: resolvedMin,
          notes: resolvedNotes
        };
        setServiceAreas((prev) =>
          prev
            .map((a) => (a.id === id ? mergedArea : a))
            .sort((a, b) => a.pincode.localeCompare(b.pincode))
        );
      }
      invalidateCatalogCache();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `serviceAreas/${id}`);
    }
  };

  const deleteServiceArea = async (id: string): Promise<void> => {
    try {
      await deleteDoc(doc(db, 'serviceAreas', id));
      if (!isBootstrappedAdmin) {
        setServiceAreas((prev) => prev.filter((a) => a.id !== id));
      }
      invalidateCatalogCache();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `serviceAreas/${id}`);
    }
  };

  const toggleServiceArea = async (id: string): Promise<void> => {
    const target = serviceAreas.find((a) => a.id === id);
    if (!target) return;
    await updateServiceArea(id, { isActive: !target.isActive });
  };

  const checkPincodeServiceability = useCallback(
    (pincode: string) => {
      const cleanPin = pincode.replace(/\D/g, '').trim();
      const restricted = Boolean(appSettings.restrictToServiceAreas);
      const activeAreas = serviceAreas.filter((a) => a.isActive);
      const matchedArea = cleanPin
        ? activeAreas.find((a) => a.pincode.replace(/\D/g, '') === cleanPin) || null
        : null;

      if (!restricted) {
        return {
          serviceable: true,
          restricted: false,
          matchedArea
        };
      }

      if (!cleanPin) {
        return {
          serviceable: false,
          restricted: true,
          matchedArea: null,
          reason: 'Please enter or select a valid delivery pincode.'
        };
      }

      if (!matchedArea) {
        return {
          serviceable: false,
          restricted: true,
          matchedArea: null,
          reason: `Delivery is currently unavailable for pincode ${cleanPin}.`
        };
      }

      return {
        serviceable: true,
        restricted: true,
        matchedArea
      };
    },
    [appSettings.restrictToServiceAreas, serviceAreas]
  );

  // Delivery Slot Schedule Management (Admin)
  const addDeliverySlot = async (slot: Omit<DeliverySlot, 'id'>): Promise<DeliverySlot> => {
    const clean = normalizeDeliverySlotInput(slot);
    const id = `slot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const payload: Record<string, unknown> = {
      id,
      scheduleType: clean.scheduleType,
      slotDate: clean.slotDate,
      startTime: clean.startTime,
      endTime: clean.endTime,
      label: clean.label,
      isActive: clean.isActive,
      maxOrders: clean.maxOrders,
      cutoffMinutes: clean.cutoffMinutes,
      sortOrder: clean.sortOrder,
      ...(clean.notes ? { notes: clean.notes } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    try {
      await setDoc(doc(db, 'deliverySlots', id), payload);
      const created: DeliverySlot = { ...clean, id };
      if (!isBootstrappedAdmin) {
        setDeliverySlots((prev) => sortDeliverySlotsList([...prev, created]));
      }
      invalidateCatalogCache();
      return created;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `deliverySlots/${id}`);
    }
  };

  const updateDeliverySlot = async (id: string, updates: Partial<DeliverySlot>): Promise<void> => {
    const existing = deliverySlots.find((s) => s.id === id);
    if (!existing) return;

    const clean = normalizeDeliverySlotInput({
      scheduleType: updates.scheduleType ?? existing.scheduleType,
      slotDate: updates.slotDate !== undefined ? updates.slotDate : existing.slotDate,
      startTime: updates.startTime ?? existing.startTime,
      endTime: updates.endTime ?? existing.endTime,
      label: updates.label ?? existing.label,
      isActive: updates.isActive ?? existing.isActive,
      maxOrders: updates.maxOrders !== undefined ? updates.maxOrders : existing.maxOrders,
      cutoffMinutes: updates.cutoffMinutes !== undefined ? updates.cutoffMinutes : existing.cutoffMinutes,
      sortOrder: updates.sortOrder !== undefined ? updates.sortOrder : existing.sortOrder,
      notes: updates.notes !== undefined ? updates.notes : existing.notes
    });

    const payload: UpdateData<DocumentData> = {
      scheduleType: clean.scheduleType,
      slotDate: clean.slotDate,
      startTime: clean.startTime,
      endTime: clean.endTime,
      label: clean.label,
      isActive: clean.isActive,
      maxOrders: clean.maxOrders,
      cutoffMinutes: clean.cutoffMinutes,
      sortOrder: clean.sortOrder,
      notes: clean.notes ? clean.notes : deleteField(),
      updatedAt: serverTimestamp()
    };

    try {
      await updateDoc(doc(db, 'deliverySlots', id), payload);
      if (!isBootstrappedAdmin) {
        const merged: DeliverySlot = { ...clean, id };
        setDeliverySlots((prev) =>
          sortDeliverySlotsList(prev.map((s) => (s.id === id ? merged : s)))
        );
      }
      invalidateCatalogCache();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `deliverySlots/${id}`);
    }
  };

  const deleteDeliverySlot = async (id: string): Promise<void> => {
    try {
      await deleteDoc(doc(db, 'deliverySlots', id));
      if (!isBootstrappedAdmin) {
        setDeliverySlots((prev) => prev.filter((s) => s.id !== id));
      }
      invalidateCatalogCache();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `deliverySlots/${id}`);
    }
  };

  const toggleDeliverySlot = async (id: string): Promise<void> => {
    const target = deliverySlots.find((s) => s.id === id);
    if (!target) return;
    await updateDeliverySlot(id, { isActive: !target.isActive });
  };

  const bulkCreateDeliverySlots = async (
    slots: Array<Omit<DeliverySlot, 'id'>>
  ): Promise<DeliverySlot[]> => {
    if (slots.length === 0) return [];
    const createdList: DeliverySlot[] = [];
    const cleanedItems = slots.map((s, idx) => {
      const clean = normalizeDeliverySlotInput(s);
      const id = `slot_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`;
      createdList.push({ ...clean, id });
      return { id, clean };
    });

    try {
      for (let i = 0; i < cleanedItems.length; i += 400) {
        const batch = writeBatch(db);
        const chunk = cleanedItems.slice(i, i + 400);
        for (const item of chunk) {
          batch.set(doc(db, 'deliverySlots', item.id), {
            id: item.id,
            scheduleType: item.clean.scheduleType,
            slotDate: item.clean.slotDate,
            startTime: item.clean.startTime,
            endTime: item.clean.endTime,
            label: item.clean.label,
            isActive: item.clean.isActive,
            maxOrders: item.clean.maxOrders,
            cutoffMinutes: item.clean.cutoffMinutes,
            sortOrder: item.clean.sortOrder,
            ...(item.clean.notes ? { notes: item.clean.notes } : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
        }
        await batch.commit();
      }
      if (!isBootstrappedAdmin) {
        setDeliverySlots((prev) => sortDeliverySlotsList([...prev, ...createdList]));
      }
      invalidateCatalogCache();
      return createdList;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'deliverySlots');
    }
  };

  const deleteDeliverySlotsByDate = async (slotDate: string): Promise<number> => {
    const cleanDate = slotDate.trim().slice(0, 10);
    const matching = deliverySlots.filter(
      (s) => s.scheduleType === 'date' && s.slotDate === cleanDate
    );
    if (matching.length === 0) return 0;

    try {
      for (let i = 0; i < matching.length; i += 400) {
        const batch = writeBatch(db);
        matching.slice(i, i + 400).forEach((slot) => {
          batch.delete(doc(db, 'deliverySlots', slot.id));
        });
        await batch.commit();
      }
      if (!isBootstrappedAdmin) {
        const removedIds = new Set(matching.map((m) => m.id));
        setDeliverySlots((prev) => prev.filter((s) => !removedIds.has(s.id)));
      }
      invalidateCatalogCache();
      return matching.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `deliverySlots/${cleanDate}`);
    }
  };

  // App Settings
  const updateAppSettings = async (settings: Partial<AppSettings>): Promise<void> => {
    const cleanUpi = String(settings.upiId ?? appSettings.upiId ?? '').trim().slice(0, 100);
    const cleanPayee = String(settings.upiPayeeName ?? appSettings.upiPayeeName ?? 'FreshVeggie Delivery')
      .trim()
      .slice(0, 100);
    const cleanAccHolder = String(settings.bankAccountHolder ?? appSettings.bankAccountHolder ?? '')
      .trim()
      .slice(0, 120);
    const cleanBankName = String(settings.bankName ?? appSettings.bankName ?? '')
      .trim()
      .slice(0, 120);
    const cleanAccNumber = String(settings.bankAccountNumber ?? appSettings.bankAccountNumber ?? '')
      .replace(/[^a-zA-Z0-9-]/g, '')
      .slice(0, 34);
    const cleanBranch = String(settings.bankBranch ?? appSettings.bankBranch ?? '')
      .trim()
      .slice(0, 120);
    const cleanIfsc = String(settings.bankIfscCode ?? appSettings.bankIfscCode ?? '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(0, 20);

    const rawTax = Number(settings.taxRate ?? appSettings.taxRate);
    const rawFee = Number(settings.baseDeliveryFee ?? appSettings.baseDeliveryFee);
    const rawThreshold = Number(settings.freeDeliveryThreshold ?? appSettings.freeDeliveryThreshold);

    const nextSettings: AppSettings = {
      taxRate: Math.max(0, Math.min(50, Number.isFinite(rawTax) ? rawTax : 0)),
      baseDeliveryFee: Math.max(0, Math.min(5000, Number.isFinite(rawFee) ? rawFee : 0)),
      freeDeliveryThreshold: Math.max(
        0,
        Math.min(50000, Number.isFinite(rawThreshold) ? rawThreshold : 0)
      ),
      storeOpen: settings.storeOpen ?? appSettings.storeOpen,
      notificationsEnabled: settings.notificationsEnabled ?? appSettings.notificationsEnabled,
      catalogInitialized: settings.catalogInitialized ?? appSettings.catalogInitialized ?? false,
      restrictToServiceAreas:
        settings.restrictToServiceAreas ?? appSettings.restrictToServiceAreas ?? false,
      upiId: cleanUpi,
      upiPayeeName: cleanPayee,
      bankAccountHolder: cleanAccHolder,
      bankName: cleanBankName,
      bankAccountNumber: cleanAccNumber,
      bankBranch: cleanBranch,
      bankIfscCode: cleanIfsc,
      acceptUpi: settings.acceptUpi ?? appSettings.acceptUpi ?? true,
      acceptDebitCard: settings.acceptDebitCard ?? appSettings.acceptDebitCard ?? true,
      acceptCreditCard: settings.acceptCreditCard ?? appSettings.acceptCreditCard ?? true,
      acceptBankTransfer: settings.acceptBankTransfer ?? appSettings.acceptBankTransfer ?? true,
      acceptCod: settings.acceptCod ?? appSettings.acceptCod ?? true
    };

    try {
      await setDoc(doc(db, 'settings', 'store'), {
        ...nextSettings,
        updatedAt: serverTimestamp()
      });
      if (!isBootstrappedAdmin) {
        setAppSettings(nextSettings);
      }
      invalidateCatalogCache();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/store');
    }
  };

  // Cart Actions
  const addItemsToCart = useCallback(
    (entries: Array<{ product: Product; weight: number; quantity?: number }>) => {
      const next = [...cartRef.current];
      for (const entry of entries) {
        const qty = Math.max(1, entry.quantity || 1);
        const idx = next.findIndex(
          (item) => item.id === entry.product.id && item.selectedWeight === entry.weight
        );
        if (idx >= 0) {
          next[idx] = { ...next[idx], quantity: next[idx].quantity + qty };
        } else {
          next.push({
            ...entry.product,
            image: getProductFrontImage(entry.product),
            selectedWeight: entry.weight,
            quantity: qty
          });
        }
      }
      persistCart(next);
    },
    [persistCart]
  );

  const addToCart = (product: Product, weight: number, quantity = 1) => {
    addItemsToCart([{ product, weight, quantity }]);
  };

  const removeFromCart = (productId: string, weight: number) => {
    persistCart(cartRef.current.filter((item) => !(item.id === productId && item.selectedWeight === weight)));
  };

  const updateQuantity = (productId: string, weight: number, newCount: number) => {
    if (newCount < 1) {
      removeFromCart(productId, weight);
      return;
    }
    persistCart(
      cartRef.current.map((item) =>
        item.id === productId && item.selectedWeight === weight
          ? { ...item, quantity: newCount }
          : item
      )
    );
  };

  const clearCart = () => persistCart([]);

  const cartTotal = cart.reduce((total, item) => {
    const pricePerGram = item.pricePerKg / 1000;
    const itemPrice = pricePerGram * item.selectedWeight;
    return total + itemPrice * item.quantity;
  }, 0);

  const filteredProducts = products.filter((p) => {
    const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = selectedCategory === 'All' || p.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  return (
    <StoreContext.Provider
      value={{
        products,
        productsLoading,
        refreshCatalog: fetchEdgeCatalogAndFallback,
        addProduct,
        updateProduct,
        deleteProduct,
        toggleStock,
        seedStarterCatalog,
        cart,
        addToCart,
        addItemsToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        cartTotal,
        searchQuery,
        setSearchQuery,
        selectedCategory,
        setSelectedCategory,
        filteredProducts,
        coupons,
        addCoupon,
        updateCoupon,
        deleteCoupon,
        toggleCoupon,
        banners,
        addBanner,
        updateBanner,
        deleteBanner,
        toggleBanner,
        complaints,
        addComplaint,
        updateComplaintStatus,
        serviceAreas,
        addServiceArea,
        updateServiceArea,
        deleteServiceArea,
        toggleServiceArea,
        selectedPincode,
        setSelectedPincode,
        checkPincodeServiceability,
        deliverySlots,
        addDeliverySlot,
        updateDeliverySlot,
        deleteDeliverySlot,
        toggleDeliverySlot,
        bulkCreateDeliverySlots,
        deleteDeliverySlotsByDate,
        appSettings,
        updateAppSettings
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => {
  const context = useContext(StoreContext);
  if (!context) throw new Error('useStore must be used within StoreProvider');
  return context;
};
