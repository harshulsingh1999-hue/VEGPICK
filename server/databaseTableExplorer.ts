import type Database from 'better-sqlite3';
import type { SupabaseClient } from '@supabase/supabase-js';

export type ExplorerDbSource = 'sqlite' | 'supabase';
export type ExplorerColumnType = 'text' | 'integer' | 'boolean' | 'json';

export interface ExplorerColumnDef {
  name: string;
  type: ExplorerColumnType;
  required?: boolean;
  readOnlyOnEdit?: boolean;
  enumValues?: string[];
  description?: string;
}

export interface ExplorerTableSchema {
  name: string;
  label: string;
  description: string;
  primaryKeys: string[];
  defaultOrderBy: string;
  searchColumns: string[];
  columns: ExplorerColumnDef[];
}

export interface TableOverviewItem {
  source: ExplorerDbSource;
  name: string;
  label: string;
  description: string;
  rowCount: number | null;
  primaryKeys: string[];
  columns: ExplorerColumnDef[];
}

const SQLITE_TABLE_SCHEMAS: ExplorerTableSchema[] = [
  {
    name: 'order_archive',
    label: 'Order History Archive',
    description: 'Relational SQL order snapshot mirror used for fast analytics & history queries.',
    primaryKeys: ['id'],
    defaultOrderBy: 'updated_at DESC',
    searchColumns: ['id', 'user_id', 'city', 'status', 'payment_method', 'order_date'],
    columns: [
      { name: 'id', type: 'text', required: true, readOnlyOnEdit: true },
      { name: 'user_id', type: 'text', required: true },
      { name: 'city', type: 'text' },
      { name: 'total', type: 'integer', required: true },
      {
        name: 'status',
        type: 'text',
        required: true,
        enumValues: ['placed', 'packed', 'out_for_delivery', 'delivered', 'cancelled']
      },
      {
        name: 'payment_method',
        type: 'text',
        required: true,
        enumValues: ['cod', 'upi', 'debit_card', 'credit_card', 'bank_transfer']
      },
      {
        name: 'payment_status',
        type: 'text',
        required: true,
        enumValues: ['pending', 'collected', 'paid']
      },
      { name: 'assigned_to_uid', type: 'text' },
      { name: 'item_count', type: 'integer' },
      { name: 'order_date', type: 'text', required: true },
      { name: 'updated_at', type: 'integer' }
    ]
  },
  {
    name: 'wallet_ledger_archive',
    label: 'Wallet Ledger Archive',
    description: 'Archived rider trip credits and COD settlement ledger rows.',
    primaryKeys: ['id'],
    defaultOrderBy: 'created_at DESC',
    searchColumns: ['id', 'partner_uid', 'order_id', 'type'],
    columns: [
      { name: 'id', type: 'text', required: true, readOnlyOnEdit: true },
      { name: 'partner_uid', type: 'text', required: true },
      { name: 'order_id', type: 'text' },
      { name: 'type', type: 'text', required: true, enumValues: ['trip_credit', 'cod_settlement'] },
      { name: 'amount', type: 'integer', required: true },
      { name: 'created_at', type: 'integer' }
    ]
  },
  {
    name: 'catalog_snapshot',
    label: 'Catalog Snapshot Cache',
    description: 'Edge storefront JSON snapshot persisted in SQLite WAL for instant failover.',
    primaryKeys: ['id'],
    defaultOrderBy: 'updated_at DESC',
    searchColumns: ['id', 'payload'],
    columns: [
      { name: 'id', type: 'text', required: true, readOnlyOnEdit: true },
      { name: 'payload', type: 'json', required: true },
      { name: 'updated_at', type: 'integer' }
    ]
  },
  {
    name: 'cloud_control_config',
    label: 'Cloud Control Configs',
    description: 'Persisted routing, server failover, cleanup & diagnostic policies.',
    primaryKeys: ['key'],
    defaultOrderBy: 'updated_at DESC',
    searchColumns: ['key', 'value'],
    columns: [
      { name: 'key', type: 'text', required: true, readOnlyOnEdit: true },
      { name: 'value', type: 'json', required: true },
      { name: 'updated_at', type: 'integer' }
    ]
  },
  {
    name: 'api_quota_usage',
    label: 'API Quota Telemetry',
    description: 'Daily call counts, rate-limit hits, cache hits & error latency metrics.',
    primaryKeys: ['endpoint_id', 'day_key'],
    defaultOrderBy: 'day_key DESC, calls_total DESC',
    searchColumns: ['endpoint_id', 'day_key'],
    columns: [
      { name: 'endpoint_id', type: 'text', required: true, readOnlyOnEdit: true },
      { name: 'day_key', type: 'text', required: true, readOnlyOnEdit: true },
      { name: 'calls_total', type: 'integer' },
      { name: 'rate_limited', type: 'integer' },
      { name: 'cache_hits', type: 'integer' },
      { name: 'error_count', type: 'integer' },
      { name: 'latency_sum_ms', type: 'integer' },
      { name: 'last_called_at', type: 'text' }
    ]
  },
  {
    name: 'app_diagnostic_events',
    label: 'App Diagnostic Events',
    description: 'Android, iOS, Web & server runtime error and self-heal event logs.',
    primaryKeys: ['id'],
    defaultOrderBy: 'created_at DESC',
    searchColumns: ['id', 'platform', 'severity', 'category', 'message', 'route'],
    columns: [
      { name: 'id', type: 'text', required: true, readOnlyOnEdit: true },
      { name: 'platform', type: 'text', required: true, enumValues: ['android', 'ios', 'web', 'server'] },
      { name: 'severity', type: 'text', required: true, enumValues: ['info', 'warning', 'error'] },
      { name: 'category', type: 'text', required: true },
      { name: 'message', type: 'text', required: true },
      { name: 'route', type: 'text' },
      { name: 'user_agent', type: 'text' },
      { name: 'resolved', type: 'integer' },
      { name: 'auto_healed', type: 'integer' },
      { name: 'created_at', type: 'integer' }
    ]
  },
  {
    name: 'push_subscriptions',
    label: 'Web Push Subscriptions',
    description: 'Registered customer & delivery partner push notification endpoints.',
    primaryKeys: ['endpoint'],
    defaultOrderBy: 'updated_at DESC',
    searchColumns: ['endpoint', 'uid', 'device_id', 'role', 'platform'],
    columns: [
      { name: 'endpoint', type: 'text', required: true, readOnlyOnEdit: true },
      { name: 'uid', type: 'text', required: true },
      { name: 'device_id', type: 'text' },
      { name: 'role', type: 'text', enumValues: ['customer', 'delivery', 'admin'] },
      { name: 'platform', type: 'text', enumValues: ['android', 'ios', 'web'] },
      { name: 'subscription_json', type: 'json', required: true },
      { name: 'user_agent', type: 'text' },
      { name: 'updated_at', type: 'integer' }
    ]
  },
  {
    name: 'push_events',
    label: 'Push Notification Events',
    description: 'Queued & delivered notification payloads across Android, iOS & Web.',
    primaryKeys: ['id'],
    defaultOrderBy: 'created_at DESC',
    searchColumns: ['id', 'target_uid', 'target_role', 'title', 'body', 'order_id'],
    columns: [
      { name: 'id', type: 'text', required: true, readOnlyOnEdit: true },
      { name: 'target_uid', type: 'text' },
      { name: 'target_role', type: 'text' },
      { name: 'target_device_id', type: 'text' },
      { name: 'title', type: 'text', required: true },
      { name: 'body', type: 'text', required: true },
      { name: 'url', type: 'text' },
      { name: 'tag', type: 'text' },
      { name: 'action', type: 'text' },
      { name: 'order_id', type: 'text' },
      { name: 'require_interaction', type: 'integer' },
      { name: 'actions_json', type: 'json' },
      { name: 'created_at', type: 'integer' }
    ]
  },
  {
    name: 'media_blobs',
    label: 'Durable Uploaded Media Blobs',
    description: 'Compressed WebP/JPEG/PNG binary backups in SQLite WAL that auto-rehydrate /uploads/ after restarts.',
    primaryKeys: ['file_name'],
    defaultOrderBy: 'updated_at DESC',
    searchColumns: ['file_name', 'mime_type', 'prefix'],
    columns: [
      { name: 'file_name', type: 'text', required: true, readOnlyOnEdit: true },
      { name: 'mime_type', type: 'text', required: true },
      { name: 'size_bytes', type: 'integer' },
      { name: 'prefix', type: 'text', enumValues: ['product', 'coupon', 'banner', 'proof', 'other'] },
      { name: 'data_base64', type: 'text', required: true },
      { name: 'updated_at', type: 'integer' }
    ]
  }
];

const SUPABASE_TABLE_SCHEMAS: ExplorerTableSchema[] = [
  {
    name: 'order_archive',
    label: 'Supabase Order Archive',
    description: 'Remote PostgreSQL order archive warehouse synced with SQLite WAL.',
    primaryKeys: ['id'],
    defaultOrderBy: 'updated_at',
    searchColumns: ['id', 'user_id', 'city', 'status', 'payment_method', 'order_date'],
    columns: [
      { name: 'id', type: 'text', required: true, readOnlyOnEdit: true },
      { name: 'user_id', type: 'text', required: true },
      { name: 'city', type: 'text' },
      { name: 'total', type: 'integer', required: true },
      {
        name: 'status',
        type: 'text',
        required: true,
        enumValues: ['placed', 'packed', 'out_for_delivery', 'delivered', 'cancelled']
      },
      {
        name: 'payment_method',
        type: 'text',
        required: true,
        enumValues: ['cod', 'upi', 'debit_card', 'credit_card', 'bank_transfer']
      },
      {
        name: 'payment_status',
        type: 'text',
        required: true,
        enumValues: ['pending', 'collected', 'paid']
      },
      { name: 'assigned_to_uid', type: 'text' },
      { name: 'item_count', type: 'integer' },
      { name: 'order_date', type: 'text', required: true },
      { name: 'updated_at', type: 'integer' }
    ]
  },
  {
    name: 'wallet_ledger_archive',
    label: 'Supabase Wallet Ledger Archive',
    description: 'Remote PostgreSQL rider wallet & COD settlement mirror.',
    primaryKeys: ['id'],
    defaultOrderBy: 'created_at',
    searchColumns: ['id', 'partner_uid', 'order_id', 'type'],
    columns: [
      { name: 'id', type: 'text', required: true, readOnlyOnEdit: true },
      { name: 'partner_uid', type: 'text', required: true },
      { name: 'order_id', type: 'text' },
      { name: 'type', type: 'text', required: true, enumValues: ['trip_credit', 'cod_settlement'] },
      { name: 'amount', type: 'integer', required: true },
      { name: 'created_at', type: 'integer' }
    ]
  }
];

function getSchema(source: ExplorerDbSource, table: string): ExplorerTableSchema | null {
  const list = source === 'supabase' ? SUPABASE_TABLE_SCHEMAS : SQLITE_TABLE_SCHEMAS;
  return list.find((s) => s.name === table) || null;
}

function coerceColumnValue(col: ExplorerColumnDef, rawVal: unknown): string | number {
  if (col.type === 'integer') {
    if (rawVal === null || rawVal === undefined || rawVal === '') return 0;
    const n = Number(rawVal);
    return Number.isFinite(n) ? Math.round(n) : 0;
  }
  if (col.type === 'boolean') {
    if (typeof rawVal === 'boolean') return rawVal ? 1 : 0;
    if (typeof rawVal === 'number') return rawVal ? 1 : 0;
    const s = String(rawVal ?? '').trim().toLowerCase();
    return s === '1' || s === 'true' || s === 'yes' ? 1 : 0;
  }
  if (col.type === 'json') {
    if (typeof rawVal === 'string') {
      const trimmed = rawVal.trim();
      const candidate = trimmed || '{}';
      try {
        JSON.parse(candidate);
      } catch {
        throw new Error(`Column "${col.name}" must contain valid JSON.`);
      }
      return candidate;
    }
    try {
      return JSON.stringify(rawVal ?? {});
    } catch {
      throw new Error(`Column "${col.name}" could not be serialized to JSON.`);
    }
  }
  return typeof rawVal === 'string' ? rawVal : rawVal === null || rawVal === undefined ? '' : String(rawVal);
}

export interface ExplorerDeps {
  sqlite: Database.Database;
  getSupabaseClient: () => SupabaseClient | null;
  invalidateCatalogCache: () => Promise<void>;
}

export function createDatabaseTableExplorer(deps: ExplorerDeps) {
  const { sqlite, getSupabaseClient, invalidateCatalogCache } = deps;

  const listTablesOverview = async (): Promise<{
    ok: boolean;
    sqliteTables: TableOverviewItem[];
    supabaseTables: TableOverviewItem[];
    supabaseConnected: boolean;
  }> => {
    const sqliteTables: TableOverviewItem[] = SQLITE_TABLE_SCHEMAS.map((schema) => {
      let rowCount: number | null = 0;
      try {
        const res = sqlite.prepare(`SELECT COUNT(*) AS c FROM ${schema.name}`).get() as { c?: number } | undefined;
        rowCount = Number(res?.c || 0);
      } catch {
        rowCount = null;
      }
      return {
        source: 'sqlite',
        name: schema.name,
        label: schema.label,
        description: schema.description,
        rowCount,
        primaryKeys: schema.primaryKeys,
        columns: schema.columns
      };
    });

    const supabase = getSupabaseClient();
    const supabaseTables: TableOverviewItem[] = await Promise.all(
      SUPABASE_TABLE_SCHEMAS.map(async (schema) => {
        let rowCount: number | null = null;
        if (supabase) {
          try {
            const { count, error } = await supabase
              .from(schema.name)
              .select('*', { count: 'exact', head: true });
            if (!error && typeof count === 'number') {
              rowCount = count;
            }
          } catch {
            rowCount = null;
          }
        }
        return {
          source: 'supabase' as const,
          name: schema.name,
          label: schema.label,
          description: schema.description,
          rowCount,
          primaryKeys: schema.primaryKeys,
          columns: schema.columns
        };
      })
    );

    return {
      ok: true,
      sqliteTables,
      supabaseTables,
      supabaseConnected: Boolean(supabase)
    };
  };

  const listTableRows = async (params: {
    source: ExplorerDbSource;
    table: string;
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<{
    ok: boolean;
    source: ExplorerDbSource;
    schema?: ExplorerTableSchema;
    rows: Array<Record<string, unknown>>;
    totalCount: number;
    error?: string;
  }> => {
    const schema = getSchema(params.source, params.table);
    if (!schema) {
      return {
        ok: false,
        source: params.source,
        rows: [],
        totalCount: 0,
        error: `Unknown or protected table: ${params.table}`
      };
    }

    const limitVal = Math.max(1, Math.min(200, Math.round(params.limit || 50)));
    const offsetVal = Math.max(0, Math.round(params.offset || 0));
    const search = (params.search || '').trim();

    if (params.source === 'sqlite') {
      try {
        let whereClause = '';
        const queryArgs: Array<string | number> = [];
        if (search && schema.searchColumns.length > 0) {
          const like = `%${search}%`;
          whereClause = `WHERE ${schema.searchColumns.map((col) => `CAST(${col} AS TEXT) LIKE ?`).join(' OR ')}`;
          schema.searchColumns.forEach(() => queryArgs.push(like));
        }

        const countRow = sqlite
          .prepare(`SELECT COUNT(*) AS c FROM ${schema.name} ${whereClause}`)
          .get(...queryArgs) as { c?: number } | undefined;
        const totalCount = Number(countRow?.c || 0);

        const selectExpr =
          schema.name === 'media_blobs'
            ? "file_name, mime_type, size_bytes, prefix, updated_at, '[binary image backup — manage in Images Control Center]' AS data_base64"
            : '*';
        const rows = sqlite
          .prepare(
            `SELECT ${selectExpr} FROM ${schema.name} ${whereClause} ORDER BY ${schema.defaultOrderBy} LIMIT ? OFFSET ?`
          )
          .all(...queryArgs, limitVal, offsetVal) as Array<Record<string, unknown>>;

        return { ok: true, source: 'sqlite', schema, rows, totalCount };
      } catch (err) {
        return {
          ok: false,
          source: 'sqlite',
          schema,
          rows: [],
          totalCount: 0,
          error: err instanceof Error ? err.message : 'Unable to query SQLite table.'
        };
      }
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      return {
        ok: false,
        source: 'supabase',
        schema,
        rows: [],
        totalCount: 0,
        error: 'Supabase Postgres is not configured on this server.'
      };
    }

    try {
      let queryBuilder = supabase
        .from(schema.name)
        .select('*', { count: 'exact' })
        .order(schema.defaultOrderBy, { ascending: false })
        .range(offsetVal, offsetVal + limitVal - 1);

      if (search && schema.searchColumns.length > 0) {
        const sanitized = search.replace(/[,()*%]/g, '').trim();
        if (sanitized) {
          const orExpr = schema.searchColumns
            .map((col) => `${col}.ilike.%${sanitized}%`)
            .join(',');
          queryBuilder = queryBuilder.or(orExpr);
        }
      }

      const { data, count, error } = await queryBuilder;
      if (error) {
        return {
          ok: false,
          source: 'supabase',
          schema,
          rows: [],
          totalCount: 0,
          error: error.message
        };
      }

      const rows = (data as Array<Record<string, unknown>>) || [];
      return {
        ok: true,
        source: 'supabase',
        schema,
        rows,
        totalCount: typeof count === 'number' ? count : rows.length
      };
    } catch (err) {
      return {
        ok: false,
        source: 'supabase',
        schema,
        rows: [],
        totalCount: 0,
        error: err instanceof Error ? err.message : 'Unable to query Supabase table.'
      };
    }
  };

  const upsertTableRow = async (params: {
    source: ExplorerDbSource;
    table: string;
    mode: 'create' | 'update';
    primaryKeyValues?: Record<string, string | number>;
    row: Record<string, unknown>;
  }): Promise<{ ok: boolean; row?: Record<string, unknown>; message?: string; error?: string }> => {
    const schema = getSchema(params.source, params.table);
    if (!schema) {
      return { ok: false, error: `Unknown or protected table: ${params.table}` };
    }
    if (schema.name === 'media_blobs') {
      return {
        ok: false,
        error: 'Saved images in media_blobs are protected — use Images Control Center to upload, change, or delete images.'
      };
    }

    const nowMs = Date.now();
    const prepared: Record<string, string | number> = {};

    for (const col of schema.columns) {
      const hasExplicit = Object.prototype.hasOwnProperty.call(params.row, col.name);
      let rawVal = hasExplicit ? params.row[col.name] : undefined;

      if (params.mode === 'create' && (rawVal === undefined || rawVal === '')) {
        if (col.name === 'id' && schema.primaryKeys.includes('id')) {
          rawVal = `row_${nowMs}_${Math.random().toString(36).slice(2, 6)}`;
        } else if (col.name === 'updated_at' || col.name === 'created_at') {
          rawVal = nowMs;
        } else if (col.name === 'order_date') {
          rawVal = new Date(nowMs).toISOString().split('T')[0];
        } else if (col.name === 'day_key') {
          rawVal = new Date(nowMs).toISOString().split('T')[0];
        } else if (col.name === 'last_called_at') {
          rawVal = new Date(nowMs).toISOString();
        }
      }

      if (params.mode === 'update' && (col.name === 'updated_at')) {
        rawVal = rawVal !== undefined && rawVal !== '' ? rawVal : nowMs;
      }

      if (col.required && (rawVal === undefined || rawVal === null || String(rawVal).trim() === '')) {
        if (params.mode === 'create' || hasExplicit) {
          return { ok: false, error: `Column "${col.name}" is required.` };
        }
      }

      if (hasExplicit || params.mode === 'create' || col.name === 'updated_at') {
        prepared[col.name] = coerceColumnValue(col, rawVal);
      }
    }

    if (params.source === 'sqlite') {
      try {
        if (params.mode === 'create') {
          const cols = Object.keys(prepared);
          const placeholders = cols.map(() => '?').join(', ');
          sqlite
            .prepare(`INSERT INTO ${schema.name} (${cols.join(', ')}) VALUES (${placeholders})`)
            .run(...cols.map((c) => prepared[c]));
        } else {
          const pkValues = params.primaryKeyValues || {};
          for (const pk of schema.primaryKeys) {
            if (pkValues[pk] === undefined || pkValues[pk] === null || pkValues[pk] === '') {
              return { ok: false, error: `Missing primary key "${pk}" for update.` };
            }
          }
          const updateCols = Object.keys(prepared).filter((c) => !schema.primaryKeys.includes(c));
          if (updateCols.length === 0) {
            return { ok: false, error: 'No editable columns provided for update.' };
          }
          const setSql = updateCols.map((c) => `${c} = ?`).join(', ');
          const whereSql = schema.primaryKeys.map((pk) => `${pk} = ?`).join(' AND ');
          const args = [
            ...updateCols.map((c) => prepared[c]),
            ...schema.primaryKeys.map((pk) => pkValues[pk])
          ];
          const info = sqlite.prepare(`UPDATE ${schema.name} SET ${setSql} WHERE ${whereSql}`).run(...args);
          if (info.changes === 0) {
            return { ok: false, error: 'Target row not found in SQLite table.' };
          }
        }

        if (schema.name === 'catalog_snapshot') {
          await invalidateCatalogCache();
        }

        return {
          ok: true,
          row: prepared,
          message:
            params.mode === 'create'
              ? `Added new record to ${schema.name} (SQLite)`
              : `Updated record in ${schema.name} (SQLite)`
        };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'SQLite write failed.'
        };
      }
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      return { ok: false, error: 'Supabase Postgres is not configured on this server.' };
    }

    try {
      if (params.mode === 'create') {
        const { data, error } = await supabase
          .from(schema.name)
          .insert(prepared)
          .select('*')
          .maybeSingle();
        if (error) return { ok: false, error: error.message };
        return {
          ok: true,
          row: (data as Record<string, unknown>) || prepared,
          message: `Added new record to ${schema.name} (Supabase Postgres)`
        };
      }

      const pkValues = params.primaryKeyValues || {};
      let queryBuilder = supabase.from(schema.name).update(
        Object.fromEntries(
          Object.entries(prepared).filter(([k]) => !schema.primaryKeys.includes(k))
        )
      );
      for (const pk of schema.primaryKeys) {
        if (pkValues[pk] === undefined || pkValues[pk] === null || pkValues[pk] === '') {
          return { ok: false, error: `Missing primary key "${pk}" for Supabase update.` };
        }
        queryBuilder = queryBuilder.eq(pk, pkValues[pk]);
      }
      const { data, error } = await queryBuilder.select('*').maybeSingle();
      if (error) return { ok: false, error: error.message };
      return {
        ok: true,
        row: (data as Record<string, unknown>) || prepared,
        message: `Updated record in ${schema.name} (Supabase Postgres)`
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Supabase write failed.'
      };
    }
  };

  const deleteTableRows = async (params: {
    source: ExplorerDbSource;
    table: string;
    keys: Array<Record<string, string | number>>;
  }): Promise<{ ok: boolean; deletedCount: number; message?: string; error?: string }> => {
    const schema = getSchema(params.source, params.table);
    if (!schema) {
      return { ok: false, deletedCount: 0, error: `Unknown or protected table: ${params.table}` };
    }
    if (schema.name === 'media_blobs') {
      return {
        ok: false,
        deletedCount: 0,
        error: 'Saved images in media_blobs are protected — use Images Control Center to delete images.'
      };
    }

    const keyItems = Array.isArray(params.keys) ? params.keys.slice(0, 200) : [];
    if (keyItems.length === 0) {
      return { ok: true, deletedCount: 0, message: 'No rows selected for deletion.' };
    }

    if (params.source === 'sqlite') {
      try {
        const whereSql = schema.primaryKeys.map((pk) => `${pk} = ?`).join(' AND ');
        const stmt = sqlite.prepare(`DELETE FROM ${schema.name} WHERE ${whereSql}`);
        let deletedCount = 0;
        const tx = sqlite.transaction((items: Array<Record<string, string | number>>) => {
          for (const item of items) {
            const pkArgs = schema.primaryKeys.map((pk) => item[pk]);
            if (pkArgs.some((v) => v === undefined || v === null || v === '')) continue;
            const res = stmt.run(...pkArgs);
            deletedCount += res.changes;
          }
        });
        tx(keyItems);

        if (schema.name === 'catalog_snapshot') {
          await invalidateCatalogCache();
        }

        return {
          ok: true,
          deletedCount,
          message: `Deleted ${deletedCount} record(s) from ${schema.name} (SQLite).`
        };
      } catch (err) {
        return {
          ok: false,
          deletedCount: 0,
          error: err instanceof Error ? err.message : 'SQLite delete failed.'
        };
      }
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      return {
        ok: false,
        deletedCount: 0,
        error: 'Supabase Postgres is not configured on this server.'
      };
    }

    try {
      let deletedCount = 0;
      if (schema.primaryKeys.length === 1) {
        const pk = schema.primaryKeys[0];
        const ids = keyItems
          .map((item) => item[pk])
          .filter((v): v is string | number => v !== undefined && v !== null && v !== '');
        if (ids.length > 0) {
          const { count, error } = await supabase
            .from(schema.name)
            .delete({ count: 'exact' })
            .in(pk, ids);
          if (error) return { ok: false, deletedCount: 0, error: error.message };
          deletedCount = count || ids.length;
        }
      } else {
        for (const item of keyItems) {
          let delQ = supabase.from(schema.name).delete({ count: 'exact' });
          for (const pk of schema.primaryKeys) {
            delQ = delQ.eq(pk, item[pk]);
          }
          const { count, error } = await delQ;
          if (error) return { ok: false, deletedCount, error: error.message };
          deletedCount += count || 0;
        }
      }

      return {
        ok: true,
        deletedCount,
        message: `Deleted ${deletedCount} record(s) from ${schema.name} (Supabase Postgres).`
      };
    } catch (err) {
      return {
        ok: false,
        deletedCount: 0,
        error: err instanceof Error ? err.message : 'Supabase delete failed.'
      };
    }
  };

  return {
    listTablesOverview,
    listTableRows,
    upsertTableRow,
    deleteTableRows
  };
}
