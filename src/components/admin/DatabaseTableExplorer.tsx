import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp
} from 'firebase/firestore';
import {
  Cloud,
  Database,
  Edit2,
  HardDrive,
  Plus,
  RefreshCw,
  Search,
  Table2,
  Trash2
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { adminApiFetch, invalidateCatalogCache } from '../../lib/apiClient';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  DatabaseDeleteConfirmModal,
  DatabaseRecordModal,
  type ExplorerColumnDef,
  type ExplorerDbSource
} from './DatabaseRecordModal';

interface TableOverviewMeta {
  source: 'sqlite' | 'supabase';
  name: string;
  label: string;
  description: string;
  rowCount: number | null;
  primaryKeys: string[];
  columns: ExplorerColumnDef[];
}

interface FirestoreCollectionConfig {
  name: string;
  label: string;
  description: string;
  idField: 'id' | 'code' | 'uid' | 'orderId';
  hasCreatedAt: boolean;
  hasUpdatedAt: boolean;
  allowCreate?: boolean;
  allowUpdate?: boolean;
  catalogSynced?: boolean;
  starterTemplate: () => Record<string, unknown>;
}

const FIRESTORE_COLLECTIONS: FirestoreCollectionConfig[] = [
  {
    name: 'products',
    label: 'products',
    description: 'Produce catalog items, pricing per kg, availability & gallery URLs.',
    idField: 'id',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    allowCreate: true,
    allowUpdate: true,
    catalogSynced: true,
    starterTemplate: () => {
      const id = `prod_${Date.now()}`;
      return {
        id,
        name: 'Fresh Produce Item',
        category: 'Leafy Greens',
        pricePerKg: 60,
        image: '/app-logo.png',
        images: ['/app-logo.png'],
        available: true,
        description: 'Farm fresh produce.',
        rating: 4.8,
        reviews: 0
      };
    }
  },
  {
    name: 'coupons',
    label: 'coupons',
    description: 'Discount coupons, min order rules & promo images.',
    idField: 'code',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    allowCreate: true,
    allowUpdate: true,
    catalogSynced: true,
    starterTemplate: () => ({
      code: `SAVE${String(Date.now()).slice(-4)}`,
      description: 'Special harvest discount',
      discountType: 'percent',
      discountValue: 10,
      minOrder: 199,
      isActive: true,
      expiry: '2026-12-31'
    })
  },
  {
    name: 'banners',
    label: 'banners',
    description: 'Storefront designed & uploaded promotional banners.',
    idField: 'id',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    allowCreate: true,
    allowUpdate: true,
    catalogSynced: true,
    starterTemplate: () => ({
      id: `bnr_${Date.now()}`,
      title: 'Fresh Harvest Offers',
      subtitle: 'Farm-to-door produce in 2 hours',
      badgeText: 'FRESH DEAL',
      ctaLabel: 'Shop Now',
      ctaLink: '/browse',
      layoutMode: 'designed',
      gradientPreset: 'emerald',
      bgStartColor: '#047857',
      bgEndColor: '#10b981',
      accentColor: '#fde047',
      textColor: '#ffffff',
      patternStyle: 'botanical',
      placement: 'home_hero',
      showTextOverlay: true,
      isActive: true,
      sortOrder: 10
    })
  },
  {
    name: 'orders',
    label: 'orders',
    description: 'Live & completed customer orders, payment status & delivery details.',
    idField: 'id',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    allowCreate: false,
    allowUpdate: true,
    starterTemplate: () => ({})
  },
  {
    name: 'dispatchFeed',
    label: 'dispatchFeed',
    description: 'PII-free delivery partner dispatch queue mirrored with orders.',
    idField: 'orderId',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    allowCreate: false,
    allowUpdate: true,
    starterTemplate: () => ({})
  },
  {
    name: 'users',
    label: 'users',
    description: 'Customer profiles, saved addresses & account block flags.',
    idField: 'id',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    allowCreate: false,
    allowUpdate: true,
    starterTemplate: () => ({})
  },
  {
    name: 'deliveryPartners',
    label: 'deliveryPartners',
    description: 'Delivery partner profiles, approval status, rating & cash settlement.',
    idField: 'id',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    allowCreate: true,
    allowUpdate: true,
    starterTemplate: () => {
      const id = `partner_${Date.now()}`;
      return {
        id,
        uid: id,
        partnerCode: `DP${String(Date.now()).slice(-4)}`,
        name: 'Delivery Partner',
        email: 'partner@freshveggie.local',
        phone: '9876543210',
        area: 'Gwalior',
        vehicle: 'Bike',
        isOnline: false,
        isApproved: true,
        completedDeliveries: 0,
        rating: 5,
        settledCash: 0
      };
    }
  },
  {
    name: 'serviceAreas',
    label: 'serviceAreas',
    description: 'Serviceable local areas, pincodes, fee overrides & delivery ETAs.',
    idField: 'id',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    allowCreate: true,
    allowUpdate: true,
    catalogSynced: true,
    starterTemplate: () => ({
      id: `area_${Date.now()}`,
      name: 'New Locality',
      city: 'Gwalior',
      pincode: '474011',
      isActive: true,
      etaMinutes: 45,
      notes: ''
    })
  },
  {
    name: 'deliverySlots',
    label: 'deliverySlots',
    description: 'Daily recurring and date-specific delivery window capacities.',
    idField: 'id',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    allowCreate: true,
    allowUpdate: true,
    catalogSynced: true,
    starterTemplate: () => ({
      id: `slot_${Date.now()}`,
      scheduleType: 'daily',
      slotDate: '',
      startTime: '08:00',
      endTime: '10:00',
      label: 'Morning Fresh Slot',
      isActive: true,
      maxOrders: 50,
      cutoffMinutes: 30,
      sortOrder: 10
    })
  },
  {
    name: 'complaints',
    label: 'complaints',
    description: 'Customer support tickets & resolution notes.',
    idField: 'id',
    hasCreatedAt: true,
    hasUpdatedAt: true,
    allowCreate: false,
    allowUpdate: true,
    starterTemplate: () => ({})
  },
  {
    name: 'walletLedger',
    label: 'walletLedger',
    description: 'Immutable rider trip credits & COD settlements (Add & Delete only).',
    idField: 'id',
    hasCreatedAt: true,
    hasUpdatedAt: false,
    allowCreate: true,
    allowUpdate: false,
    starterTemplate: () => ({
      id: `led_${Date.now()}`,
      partnerUid: '',
      partnerName: 'Delivery Partner',
      orderId: '',
      type: 'trip_credit',
      amount: 45,
      note: 'Manual admin adjustment'
    })
  },
  {
    name: 'settings',
    label: 'settings',
    description: 'Global store configuration (settings/store), taxes, fees & payment toggles.',
    idField: 'id',
    hasCreatedAt: false,
    hasUpdatedAt: true,
    allowCreate: true,
    allowUpdate: true,
    catalogSynced: true,
    starterTemplate: () => ({
      taxRate: 5,
      baseDeliveryFee: 25,
      freeDeliveryThreshold: 299,
      storeOpen: true,
      notificationsEnabled: true,
      restrictToServiceAreas: false
    })
  },
  {
    name: 'admins',
    label: 'admins',
    description: 'Verified admin UID allowlist.',
    idField: 'uid',
    hasCreatedAt: true,
    hasUpdatedAt: false,
    allowCreate: true,
    allowUpdate: true,
    starterTemplate: () => ({
      uid: '',
      email: '',
      role: 'admin'
    })
  },
  {
    name: 'active_deliveries',
    label: 'active_deliveries',
    description: 'Ephemeral live delivery rider GPS telemetry documents.',
    idField: 'orderId',
    hasCreatedAt: false,
    hasUpdatedAt: true,
    allowCreate: false,
    allowUpdate: true,
    starterTemplate: () => ({})
  }
];

function serializeFirestoreValue(val: unknown): unknown {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (Array.isArray(val)) {
    return val.map(serializeFirestoreValue);
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = serializeFirestoreValue(v);
    }
    return out;
  }
  return val;
}

function summarizeCell(val: unknown): string {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'number') return String(val);
  if (typeof val === 'string') {
    return val.length > 48 ? `${val.slice(0, 45)}...` : val || '""';
  }
  try {
    const str = JSON.stringify(val);
    return str.length > 48 ? `${str.slice(0, 45)}...` : str;
  } catch {
    return '[Object]';
  }
}

interface DatabaseTableExplorerProps {
  onDataMutated?: () => void;
}

export const DatabaseTableExplorer: React.FC<DatabaseTableExplorerProps> = ({ onDataMutated }) => {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();

  const [source, setSource] = useState<ExplorerDbSource>('firestore');
  const [selectedTable, setSelectedTable] = useState<string>('products');
  const [searchTerm, setSearchTerm] = useState('');

  const [sqliteTables, setSqliteTables] = useState<TableOverviewMeta[]>([]);
  const [supabaseTables, setSupabaseTables] = useState<TableOverviewMeta[]>([]);
  const [supabaseConnected, setSupabaseConnected] = useState(false);

  const [rows, setRows] = useState<Array<{ docId?: string; data: Record<string, unknown>; rawCreatedAt?: unknown }>>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loadingTables, setLoadingTables] = useState(false);
  const [loadingRows, setLoadingRows] = useState(false);
  const [tableError, setTableError] = useState('');

  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [modalState, setModalState] = useState<{
    mode: 'create' | 'edit';
    docId?: string;
    rawCreatedAt?: unknown;
    record: Record<string, unknown>;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    keys: Array<{ rowKey: string; docId?: string; pkObj?: Record<string, string | number> }>;
  } | null>(null);

  const loadBackendTablesOverview = useCallback(async () => {
    if (!firebaseUser) return;
    setLoadingTables(true);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await adminApiFetch('/api/admin/databases/tables', token);
      const data = await res.json();
      if (res.ok) {
        setSqliteTables(Array.isArray(data.sqliteTables) ? data.sqliteTables : []);
        setSupabaseTables(Array.isArray(data.supabaseTables) ? data.supabaseTables : []);
        setSupabaseConnected(Boolean(data.supabaseConnected));
      }
    } catch {
      // ignore transient overview failure
    } finally {
      setLoadingTables(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    void loadBackendTablesOverview();
  }, [loadBackendTablesOverview]);

  const currentFirestoreConfig = useMemo(
    () => FIRESTORE_COLLECTIONS.find((c) => c.name === selectedTable) || FIRESTORE_COLLECTIONS[0],
    [selectedTable]
  );

  const currentSqlMeta = useMemo(() => {
    const list = source === 'supabase' ? supabaseTables : sqliteTables;
    return list.find((t) => t.name === selectedTable) || list[0] || null;
  }, [source, sqliteTables, supabaseTables, selectedTable]);

  const loadRows = useCallback(async () => {
    if (!firebaseUser) return;
    setLoadingRows(true);
    setTableError('');
    setSelectedRowKeys([]);

    try {
      if (source === 'firestore') {
        const colCfg =
          FIRESTORE_COLLECTIONS.find((c) => c.name === selectedTable) || FIRESTORE_COLLECTIONS[0];
        const snap = await getDocs(query(collection(db, colCfg.name), limit(200)));
        const mapped = snap.docs.map((d) => {
          const raw = d.data() as Record<string, unknown>;
          return {
            docId: d.id,
            rawCreatedAt: raw.createdAt,
            data: serializeFirestoreValue(raw) as Record<string, unknown>
          };
        });
        setRows(mapped);
        setTotalCount(mapped.length);
      } else {
        const list = source === 'supabase' ? supabaseTables : sqliteTables;
        const targetTable = list.some((t) => t.name === selectedTable)
          ? selectedTable
          : list[0]?.name || 'order_archive';

        const token = await firebaseUser.getIdToken();
        const qs = new URLSearchParams({
          source,
          table: targetTable,
          limit: '100',
          offset: '0'
        });
        if (searchTerm.trim()) qs.set('search', searchTerm.trim());
        const res = await adminApiFetch(`/api/admin/databases/tables/rows?${qs.toString()}`, token);
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || `Unable to load ${targetTable} rows.`);
        }
        const rawRows = Array.isArray(data.rows) ? (data.rows as Array<Record<string, unknown>>) : [];
        setRows(rawRows.map((r) => ({ data: r })));
        setTotalCount(Number(data.totalCount ?? rawRows.length));
      }
    } catch (err) {
      setRows([]);
      setTotalCount(0);
      setTableError(err instanceof Error ? err.message : 'Unable to query table data.');
    } finally {
      setLoadingRows(false);
    }
  }, [firebaseUser, source, selectedTable, searchTerm, sqliteTables, supabaseTables]);

  useEffect(() => {
    void loadRows();
  }, [loadRows]);

  const handleSwitchSource = (nextSource: ExplorerDbSource) => {
    setSource(nextSource);
    setSearchTerm('');
    setSelectedRowKeys([]);
    if (nextSource === 'firestore') {
      setSelectedTable('products');
    } else if (nextSource === 'sqlite') {
      setSelectedTable(sqliteTables[0]?.name || 'order_archive');
    } else {
      setSelectedTable(supabaseTables[0]?.name || 'order_archive');
    }
  };

  const getRowUniqueKey = useCallback(
    (entry: { docId?: string; data: Record<string, unknown> }, index: number): string => {
      if (source === 'firestore') return entry.docId || String(index);
      const pks = currentSqlMeta?.primaryKeys || ['id'];
      return pks.map((pk) => String(entry.data[pk] ?? index)).join('::');
    },
    [source, currentSqlMeta]
  );

  const getPrimaryKeyObject = useCallback(
    (entry: { docId?: string; data: Record<string, unknown> }): Record<string, string | number> => {
      if (source === 'firestore') {
        return { id: entry.docId || '' };
      }
      const pks = currentSqlMeta?.primaryKeys || ['id'];
      const out: Record<string, string | number> = {};
      pks.forEach((pk) => {
        const val = entry.data[pk];
        out[pk] = typeof val === 'number' ? val : String(val ?? '');
      });
      return out;
    },
    [source, currentSqlMeta]
  );

  const visibleRows = useMemo(() => {
    if (source !== 'firestore') return rows;
    const q = searchTerm.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((entry) => {
      if (entry.docId?.toLowerCase().includes(q)) return true;
      return JSON.stringify(entry.data).toLowerCase().includes(q);
    });
  }, [rows, source, searchTerm]);

  const displayColumns = useMemo(() => {
    if (source !== 'firestore' && currentSqlMeta) {
      return currentSqlMeta.columns.slice(0, 5).map((c) => c.name);
    }
    const keysSet = new Set<string>();
    visibleRows.slice(0, 20).forEach((r) => {
      Object.keys(r.data).forEach((k) => {
        if (k !== 'createdAt' && k !== 'updatedAt' && keysSet.size < 5) {
          keysSet.add(k);
        }
      });
    });
    return Array.from(keysSet);
  }, [source, currentSqlMeta, visibleRows]);

  const handleOpenCreate = () => {
    if (source === 'firestore') {
      if (currentFirestoreConfig.allowCreate === false) {
        showToast(
          `Direct creation in ${currentFirestoreConfig.name} requires checkout/client security constraints. You can still edit or delete existing documents.`,
          'info'
        );
        return;
      }
      setModalState({
        mode: 'create',
        record: currentFirestoreConfig.starterTemplate()
      });
      return;
    }

    const blank: Record<string, unknown> = {};
    (currentSqlMeta?.columns || []).forEach((col) => {
      if (col.enumValues && col.enumValues.length > 0) {
        blank[col.name] = col.enumValues[0];
      } else if (col.type === 'integer') {
        blank[col.name] = col.name === 'updated_at' || col.name === 'created_at' ? Date.now() : 0;
      } else if (col.type === 'json') {
        blank[col.name] = '{}';
      } else {
        blank[col.name] = '';
      }
    });
    setModalState({ mode: 'create', record: blank });
  };

  const handleSaveRecord = async (payload: Record<string, unknown>) => {
    if (!firebaseUser || !modalState) return;

    if (source === 'firestore') {
      const cfg = currentFirestoreConfig;
      const docData: Record<string, unknown> = { ...payload };

      let targetDocId = modalState.docId || '';
      if (modalState.mode === 'create') {
        const candidateId =
          (typeof docData[cfg.idField] === 'string' && String(docData[cfg.idField]).trim()) ||
          (cfg.name === 'settings' ? 'store' : `${cfg.name.slice(0, 4)}_${Date.now()}`);
        targetDocId = candidateId;
        if (cfg.name !== 'settings') {
          docData[cfg.idField] = candidateId;
        }
        if (cfg.hasCreatedAt) docData.createdAt = serverTimestamp();
        else delete docData.createdAt;
        if (cfg.hasUpdatedAt) docData.updatedAt = serverTimestamp();
        else delete docData.updatedAt;
      } else {
        if (!targetDocId) throw new Error('Missing Firestore document ID.');
        if (cfg.hasCreatedAt && modalState.rawCreatedAt !== undefined) {
          docData.createdAt = modalState.rawCreatedAt;
        } else {
          delete docData.createdAt;
        }
        if (cfg.hasUpdatedAt) {
          docData.updatedAt = serverTimestamp();
        } else {
          delete docData.updatedAt;
        }
      }

      // Strip any undefined fields cleanly (Firestore SDK rejects undefined values)
      Object.keys(docData).forEach((k) => {
        if (docData[k] === undefined) {
          delete docData[k];
        }
      });

      // Enforce Firestore rule invariant for products: images[0] == image
      if (cfg.name === 'products') {
        const currentMain = typeof docData.image === 'string' ? docData.image.trim() : '';
        const currentGallery = Array.isArray(docData.images)
          ? docData.images.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
          : [];
        const modalGallery = Array.isArray(modalState.record.images) ? modalState.record.images : [];
        const modalMain = typeof modalState.record.image === 'string' ? modalState.record.image : '';
        const syncedMain =
          currentMain && currentMain !== modalMain
            ? currentMain
            : currentGallery[0] || currentMain || '/app-logo.png';
        const mergedGallery = Array.from(
          new Set([syncedMain, ...currentGallery.filter((u) => u !== modalMain || modalMain === syncedMain)])
        ).slice(0, 8);
        docData.image = syncedMain;
        docData.images = mergedGallery.length > 0 ? mergedGallery : [syncedMain];
        if (modalGallery.length === 0 && !Array.isArray(payload.images)) {
          docData.images = [syncedMain];
        }
      }

      await setDoc(doc(db, cfg.name, targetDocId), docData);
      if (cfg.catalogSynced) {
        await invalidateCatalogCache();
      }
      showToast(
        modalState.mode === 'create'
          ? `Added document "${targetDocId}" to ${cfg.name}`
          : `Updated document "${targetDocId}" in ${cfg.name}`,
        'success'
      );
      await loadRows();
      onDataMutated?.();
      return;
    }

    const token = await firebaseUser.getIdToken();
    const pkObj =
      modalState.mode === 'edit' && currentSqlMeta
        ? Object.fromEntries(
            currentSqlMeta.primaryKeys.map((pk) => [
              pk,
              typeof modalState.record[pk] === 'number'
                ? (modalState.record[pk] as number)
                : String(modalState.record[pk] ?? '')
            ])
          )
        : undefined;

    const res = await adminApiFetch('/api/admin/databases/tables/upsert', token, {
      method: 'POST',
      body: JSON.stringify({
        source,
        table: selectedTable,
        mode: modalState.mode === 'create' ? 'create' : 'update',
        primaryKeyValues: pkObj,
        row: payload
      })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Failed to save database row.');
    }
    showToast(data.message || 'Database record saved!', 'success');
    await Promise.all([loadRows(), loadBackendTablesOverview()]);
    onDataMutated?.();
  };

  const handleConfirmDelete = async () => {
    if (!firebaseUser || !deleteTarget) return;
    if (source === 'firestore') {
      const cfg = currentFirestoreConfig;
      let removed = 0;
      try {
        for (const item of deleteTarget.keys) {
          if (!item.docId) continue;
          await deleteDoc(doc(db, cfg.name, item.docId));
          removed += 1;
        }
        if (cfg.catalogSynced) {
          await invalidateCatalogCache();
        }
        showToast(`Deleted ${removed} document(s) from ${cfg.name}.`, 'success');
        await loadRows();
        onDataMutated?.();
      } catch (err) {
        const msg = err instanceof Error ? err.message : `Failed to delete from ${cfg.name}.`;
        showToast(msg, 'error');
        throw err instanceof Error ? err : new Error(msg);
      }
      return;
    }

    const token = await firebaseUser.getIdToken();
    const res = await adminApiFetch('/api/admin/databases/tables/delete', token, {
      method: 'POST',
      body: JSON.stringify({
        source,
        table: selectedTable,
        keys: deleteTarget.keys.map((k) => k.pkObj || {})
      })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      const msg = data.error || 'Failed to delete row(s).';
      showToast(msg, 'error');
      throw new Error(msg);
    }
    showToast(data.message || 'Deleted row(s) cleanly.', 'success');
    await Promise.all([loadRows(), loadBackendTablesOverview()]);
    onDataMutated?.();
  };

  const toggleSelectRow = (rowKey: string) => {
    setSelectedRowKeys((prev) =>
      prev.includes(rowKey) ? prev.filter((k) => k !== rowKey) : [...prev, rowKey]
    );
  };

  const activeTableDescription =
    source === 'firestore'
      ? currentFirestoreConfig.description
      : currentSqlMeta?.description || '';

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-xs p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <Table2 size={18} />
          </div>
          <div>
            <h3 className="font-bold text-gray-800 text-base">
              Database Tables &amp; Records Manager (Add, Edit &amp; Delete)
            </h3>
            <p className="text-xs text-gray-500">
              Directly inspect, add, modify, or delete records across Cloud Firestore collections, SQLite WAL tables, and Supabase Postgres. Stored images stay protected until deleted in Images Control Center.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              void loadRows();
              void loadBackendTablesOverview();
            }}
            disabled={loadingRows || loadingTables}
            className="px-3.5 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-bold text-gray-700 inline-flex items-center gap-1.5"
          >
            <RefreshCw size={13} className={loadingRows ? 'animate-spin' : ''} />
            Refresh Data
          </button>
          {!(source === 'sqlite' && selectedTable === 'media_blobs') && (
            <button
              type="button"
              onClick={handleOpenCreate}
              disabled={source === 'supabase' && !supabaseConnected}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
            >
              <Plus size={14} />
              Add New Record
            </button>
          )}
        </div>
      </div>

      {/* Database Source Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => handleSwitchSource('firestore')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition ${
            source === 'firestore'
              ? 'bg-amber-50 border-amber-300 text-amber-900 shadow-xs'
              : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
          }`}
        >
          <Cloud size={14} />
          Cloud Firestore ({FIRESTORE_COLLECTIONS.length} Collections)
        </button>

        <button
          type="button"
          onClick={() => handleSwitchSource('sqlite')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition ${
            source === 'sqlite'
              ? 'bg-blue-50 border-blue-300 text-blue-900 shadow-xs'
              : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
          }`}
        >
          <HardDrive size={14} />
          SQLite WAL Replica ({sqliteTables.length || 8} Tables)
        </button>

        <button
          type="button"
          onClick={() => handleSwitchSource('supabase')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition ${
            source === 'supabase'
              ? 'bg-indigo-50 border-indigo-300 text-indigo-900 shadow-xs'
              : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
          }`}
        >
          <Database size={14} />
          Supabase Postgres ({supabaseConnected ? `${supabaseTables.length} Tables` : 'Optional Standby'})
        </button>
      </div>

      {/* Table / Collection Selector Pills */}
      <div className="flex flex-wrap gap-1.5">
        {source === 'firestore'
          ? FIRESTORE_COLLECTIONS.map((col) => (
              <button
                key={col.name}
                type="button"
                onClick={() => setSelectedTable(col.name)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                  selectedTable === col.name
                    ? 'bg-gray-900 text-white border-gray-900'
                    : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                }`}
              >
                {col.label}
              </button>
            ))
          : (source === 'supabase' ? supabaseTables : sqliteTables).map((tbl) => (
              <button
                key={tbl.name}
                type="button"
                onClick={() => setSelectedTable(tbl.name)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition inline-flex items-center gap-1.5 ${
                  selectedTable === tbl.name
                    ? 'bg-gray-900 text-white border-gray-900'
                    : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                }`}
              >
                <span>{tbl.name}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] ${
                    selectedTable === tbl.name
                      ? 'bg-white/20 text-white'
                      : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {tbl.rowCount ?? '—'}
                </span>
              </button>
            ))}
      </div>

      {/* Selected Table Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gray-50 rounded-xl p-3 border border-gray-100">
        <div className="min-w-0">
          <p className="text-xs font-bold text-gray-800 flex items-center gap-2">
            <span className="font-mono">{selectedTable}</span>
            <span className="px-2 py-0.5 rounded-full bg-white border border-gray-200 text-[10px] text-gray-600">
              {totalCount} record{totalCount === 1 ? '' : 's'}
            </span>
          </p>
          <p className="text-[11px] text-gray-500 mt-0.5">{activeTableDescription}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-2.5 text-gray-400" />
            <input
              type="text"
              placeholder="Search rows..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-8 pr-3 py-2 bg-white border border-gray-200 rounded-xl text-xs w-48 outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {selectedRowKeys.length > 0 && !(source === 'sqlite' && selectedTable === 'media_blobs') && (
            <button
              type="button"
              onClick={() => {
                const picked = visibleRows
                  .map((entry, idx) => ({ entry, key: getRowUniqueKey(entry, idx) }))
                  .filter((item) => selectedRowKeys.includes(item.key))
                  .map((item) => ({
                    rowKey: item.key,
                    docId: item.entry.docId,
                    pkObj: getPrimaryKeyObject(item.entry)
                  }));
                if (picked.length > 0) setDeleteTarget({ keys: picked });
              }}
              className="px-3 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Trash2 size={13} />
              Delete Selected ({selectedRowKeys.length})
            </button>
          )}
        </div>
      </div>

      {tableError && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
          {tableError}
        </div>
      )}

      {/* Records Table */}
      <div className="overflow-x-auto border border-gray-200 rounded-xl">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200 text-[11px] font-bold uppercase text-gray-500">
              <th className="p-3 w-10">
                <input
                  type="checkbox"
                  aria-label="Select all visible rows"
                  checked={
                    visibleRows.length > 0 &&
                    visibleRows.every((r, idx) => selectedRowKeys.includes(getRowUniqueKey(r, idx)))
                  }
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedRowKeys(visibleRows.map((r, idx) => getRowUniqueKey(r, idx)));
                    } else {
                      setSelectedRowKeys([]);
                    }
                  }}
                  className="rounded border-gray-300"
                />
              </th>
              {source === 'firestore' && <th className="p-3">Doc ID</th>}
              {displayColumns.map((col) => (
                <th key={col} className="p-3 whitespace-nowrap">
                  {col}
                </th>
              ))}
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loadingRows ? (
              <tr>
                <td colSpan={displayColumns.length + 3} className="p-6 text-center text-gray-500">
                  Loading records from {selectedTable}...
                </td>
              </tr>
            ) : visibleRows.length === 0 ? (
              <tr>
                <td colSpan={displayColumns.length + 3} className="p-6 text-center text-gray-500">
                  No records found in <span className="font-mono">{selectedTable}</span>.
                </td>
              </tr>
            ) : (
              visibleRows.map((entry, idx) => {
                const rowKey = getRowUniqueKey(entry, idx);
                const isSelected = selectedRowKeys.includes(rowKey);
                const isProtectedMedia = source === 'sqlite' && selectedTable === 'media_blobs';
                const canEdit =
                  !isProtectedMedia &&
                  (source !== 'firestore' || currentFirestoreConfig.allowUpdate !== false);

                return (
                  <tr
                    key={rowKey}
                    className={`hover:bg-gray-50 transition ${isSelected ? 'bg-blue-50/40' : ''}`}
                  >
                    <td className="p-3">
                      <input
                        type="checkbox"
                        disabled={isProtectedMedia}
                        aria-label={`Select row ${rowKey}`}
                        checked={isSelected}
                        onChange={() => toggleSelectRow(rowKey)}
                        className="rounded border-gray-300 disabled:opacity-40"
                      />
                    </td>
                    {source === 'firestore' && (
                      <td className="p-3 font-mono font-bold text-gray-800 whitespace-nowrap max-w-[160px] truncate">
                        {entry.docId}
                      </td>
                    )}
                    {displayColumns.map((col) => (
                      <td
                        key={col}
                        className="p-3 text-gray-700 whitespace-nowrap max-w-[200px] truncate"
                        title={String(entry.data[col] ?? '')}
                      >
                        {summarizeCell(entry.data[col])}
                      </td>
                    ))}
                    <td className="p-3 text-right whitespace-nowrap">
                      {isProtectedMedia ? (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                          Managed in Images Control Center
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() =>
                                setModalState({
                                  mode: 'edit',
                                  docId: entry.docId,
                                  rawCreatedAt: entry.rawCreatedAt,
                                  record: { ...entry.data }
                                })
                              }
                              className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <Edit2 size={12} /> Change
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                keys: [
                                  {
                                    rowKey,
                                    docId: entry.docId,
                                    pkObj: getPrimaryKeyObject(entry)
                                  }
                                ]
                              })
                            }
                            className="px-2.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-lg text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <Trash2 size={12} /> Delete
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Record Modal */}
      {modalState && (
        <DatabaseRecordModal
          source={source}
          tableName={selectedTable}
          mode={modalState.mode}
          columns={source === 'firestore' ? undefined : currentSqlMeta?.columns}
          initialRecord={modalState.record}
          onClose={() => setModalState(null)}
          onSave={handleSaveRecord}
        />
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <DatabaseDeleteConfirmModal
          source={source}
          tableName={selectedTable}
          count={deleteTarget.keys.length}
          previewLabels={deleteTarget.keys.map((k) => k.docId || k.rowKey)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      )}
    </div>
  );
};
