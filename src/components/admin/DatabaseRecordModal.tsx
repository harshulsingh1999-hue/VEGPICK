import React, { useEffect, useState } from 'react';
import { AlertTriangle, Code2, FileText, Plus, Save, Trash2, X } from 'lucide-react';

export type ExplorerDbSource = 'firestore' | 'sqlite' | 'supabase';
export type ExplorerColumnType = 'text' | 'integer' | 'boolean' | 'json';

export interface ExplorerColumnDef {
  name: string;
  type: ExplorerColumnType;
  required?: boolean;
  readOnlyOnEdit?: boolean;
  enumValues?: string[];
  description?: string;
}

interface DatabaseRecordModalProps {
  source: ExplorerDbSource;
  tableName: string;
  mode: 'create' | 'edit';
  columns?: ExplorerColumnDef[];
  initialRecord: Record<string, unknown>;
  onClose: () => void;
  onSave: (record: Record<string, unknown>) => Promise<void>;
}

export const DatabaseRecordModal: React.FC<DatabaseRecordModalProps> = ({
  source,
  tableName,
  mode,
  columns,
  initialRecord,
  onClose,
  onSave
}) => {
  const resolvedColumns: ExplorerColumnDef[] = columns ?? [];
  const [editorMode, setEditorMode] = useState<'form' | 'json'>(
    resolvedColumns.length > 0 ? 'form' : 'json'
  );
  const [formState, setFormState] = useState<Record<string, unknown>>({});
  const [jsonText, setJsonText] = useState('');
  const [newFieldKey, setNewFieldKey] = useState('');
  const [newFieldValue, setNewFieldValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setFormState({ ...initialRecord });
    setJsonText(JSON.stringify(initialRecord, null, 2));
    setErrorMsg('');
    setEditorMode(resolvedColumns.length > 0 ? 'form' : 'json');
  }, [initialRecord, resolvedColumns.length]);

  const handleSwitchMode = (next: 'form' | 'json') => {
    setErrorMsg('');
    if (next === 'json') {
      setJsonText(JSON.stringify(formState, null, 2));
      setEditorMode('json');
      return;
    }
    try {
      const parsed = JSON.parse(jsonText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setErrorMsg('JSON root must be an object { ... }.');
        return;
      }
      setFormState(parsed as Record<string, unknown>);
      setEditorMode('form');
    } catch (err) {
      setErrorMsg(err instanceof Error ? `Invalid JSON: ${err.message}` : 'Invalid JSON format.');
    }
  };

  const updateFormValue = (key: string, val: unknown) => {
    setFormState((prev) => {
      const next = { ...prev, [key]: val };
      setJsonText(JSON.stringify(next, null, 2));
      return next;
    });
  };

  const handleAddDynamicField = () => {
    const cleanKey = newFieldKey.trim();
    if (!cleanKey) return;
    let parsedVal: unknown = newFieldValue;
    const trimmed = newFieldValue.trim();
    if (trimmed === 'true') parsedVal = true;
    else if (trimmed === 'false') parsedVal = false;
    else if (trimmed !== '' && !Number.isNaN(Number(trimmed))) parsedVal = Number(trimmed);
    else if (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
      try {
        parsedVal = JSON.parse(trimmed);
      } catch {
        parsedVal = newFieldValue;
      }
    }
    updateFormValue(cleanKey, parsedVal);
    setNewFieldKey('');
    setNewFieldValue('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    let payload: Record<string, unknown>;
    if (editorMode === 'json') {
      try {
        const parsed = JSON.parse(jsonText);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          setErrorMsg('JSON payload must be an object.');
          return;
        }
        payload = parsed as Record<string, unknown>;
      } catch (err) {
        setErrorMsg(err instanceof Error ? `Invalid JSON: ${err.message}` : 'Invalid JSON syntax.');
        return;
      }
    } else {
      payload = { ...formState };
    }

    setSaving(true);
    try {
      await onSave(payload);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save database record.');
    } finally {
      setSaving(false);
    }
  };

  const fieldKeys =
    resolvedColumns.length > 0
      ? resolvedColumns.map((c) => c.name)
      : Array.from(new Set([...Object.keys(formState)]));

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-gray-900">
              {mode === 'create' ? 'Add Record' : 'Edit Record'} — {tableName}
            </h3>
            <p className="text-[11px] text-gray-500 uppercase font-bold">
              Source: {source === 'firestore' ? 'Cloud Firestore' : source === 'supabase' ? 'Supabase Postgres' : 'SQLite Edge Replica'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl bg-gray-100 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => handleSwitchMode('form')}
                className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 transition ${
                  editorMode === 'form' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-600'
                }`}
              >
                <FileText size={12} /> Form
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('json')}
                className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 transition ${
                  editorMode === 'json' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-600'
                }`}
              >
                <Code2 size={12} /> JSON
              </button>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              aria-label="Close record modal"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-600 hover:bg-gray-100"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col flex-1 min-h-0">
          <div className="p-5 overflow-y-auto space-y-3 flex-1">
            {errorMsg && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-start gap-2">
                <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {editorMode === 'json' ? (
              <div className="space-y-2">
                <label className="block text-xs font-bold text-gray-700">
                  Raw Document / Row JSON
                </label>
                <textarea
                  rows={16}
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                  className="w-full p-3 bg-slate-950 text-emerald-300 font-mono text-xs rounded-xl border border-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                  spellCheck={false}
                />
                {source === 'firestore' && (
                  <p className="text-[11px] text-gray-500">
                    Timestamps like createdAt and updatedAt are managed automatically to match Firestore security rules.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {fieldKeys.map((key) => {
                  const colDef = resolvedColumns.find((c) => c.name === key);
                  const currentVal = formState[key];
                  const isLocked =
                    (mode === 'edit' && colDef?.readOnlyOnEdit) ||
                    (source === 'firestore' &&
                      (key === 'createdAt' || key === 'updatedAt' || (mode === 'edit' && (key === 'id' || key === 'uid' || key === 'code'))));

                  if (colDef?.enumValues && colDef.enumValues.length > 0) {
                    return (
                      <div key={key}>
                        <label className="block text-xs font-bold text-gray-700 mb-1">
                          {key} {colDef.required && <span className="text-red-500">*</span>}
                        </label>
                        <select
                          disabled={isLocked}
                          value={String(currentVal ?? colDef.enumValues[0])}
                          onChange={(e) => updateFormValue(key, e.target.value)}
                          className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold text-gray-800 disabled:opacity-60"
                        >
                          {colDef.enumValues.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  }

                  if (typeof currentVal === 'boolean' || colDef?.type === 'boolean') {
                    return (
                      <label
                        key={key}
                        className="flex items-center justify-between p-3 bg-gray-50 rounded-xl border border-gray-200 cursor-pointer"
                      >
                        <span className="text-xs font-bold text-gray-800">{key}</span>
                        <input
                          type="checkbox"
                          disabled={isLocked}
                          checked={Boolean(currentVal)}
                          onChange={(e) => updateFormValue(key, e.target.checked)}
                          className="w-4 h-4 accent-blue-600 rounded"
                        />
                      </label>
                    );
                  }

                  if (
                    colDef?.type === 'json' ||
                    (typeof currentVal === 'object' && currentVal !== null)
                  ) {
                    const serialized =
                      typeof currentVal === 'string'
                        ? currentVal
                        : JSON.stringify(currentVal ?? {}, null, 2);
                    return (
                      <div key={key}>
                        <label className="block text-xs font-bold text-gray-700 mb-1">
                          {key} <span className="text-[10px] text-gray-400 font-normal">(JSON)</span>
                        </label>
                        <textarea
                          rows={4}
                          disabled={isLocked}
                          value={serialized}
                          onChange={(e) => {
                            if (colDef?.type === 'json') {
                              updateFormValue(key, e.target.value);
                              return;
                            }
                            try {
                              updateFormValue(key, JSON.parse(e.target.value));
                            } catch {
                              updateFormValue(key, e.target.value);
                            }
                          }}
                          className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl font-mono text-[11px] text-gray-800 disabled:opacity-60"
                          spellCheck={false}
                        />
                      </div>
                    );
                  }

                  const isNumber = colDef?.type === 'integer' || typeof currentVal === 'number';
                  return (
                    <div key={key}>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        {key} {colDef?.required && <span className="text-red-500">*</span>}
                        {isLocked && (
                          <span className="ml-1.5 text-[10px] font-normal text-gray-400">(locked)</span>
                        )}
                      </label>
                      <input
                        type={isNumber ? 'number' : 'text'}
                        disabled={isLocked}
                        value={currentVal === undefined || currentVal === null ? '' : String(currentVal)}
                        onChange={(e) =>
                          updateFormValue(
                            key,
                            isNumber
                              ? e.target.value === ''
                                ? 0
                                : Number(e.target.value)
                              : e.target.value
                          )
                        }
                        className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium text-gray-800 disabled:opacity-60 outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  );
                })}

                {source === 'firestore' && (
                  <div className="pt-3 border-t border-gray-100 space-y-2">
                    <p className="text-[11px] font-bold text-gray-600 uppercase">
                      Add Custom Field to Document
                    </p>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        placeholder="Field key (e.g. notes)"
                        value={newFieldKey}
                        onChange={(e) => setNewFieldKey(e.target.value)}
                        className="flex-1 p-2 bg-gray-50 border border-gray-200 rounded-xl text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Value (string, number, true/false, JSON)"
                        value={newFieldValue}
                        onChange={(e) => setNewFieldValue(e.target.value)}
                        className="flex-1 p-2 bg-gray-50 border border-gray-200 rounded-xl text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleAddDynamicField}
                        className="px-3 py-2 bg-gray-900 hover:bg-gray-800 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1"
                      >
                        <Plus size={13} /> Add Field
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="px-5 py-3.5 border-t border-gray-100 bg-gray-50 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2.5 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-700 hover:bg-gray-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Save size={14} />
              {saving ? 'Saving...' : mode === 'create' ? 'Add Record' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface DatabaseDeleteConfirmModalProps {
  source: ExplorerDbSource;
  tableName: string;
  count: number;
  previewLabels: string[];
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export const DatabaseDeleteConfirmModal: React.FC<DatabaseDeleteConfirmModalProps> = ({
  source,
  tableName,
  count,
  previewLabels,
  onClose,
  onConfirm
}) => {
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleConfirm = async () => {
    setDeleting(true);
    setErrorMsg('');
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete selected record(s).');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-gray-900">
              Delete {count} Record{count === 1 ? '' : 's'} from {tableName}?
            </h3>
            <p className="text-xs text-gray-500 mt-1">
              Source: {source === 'firestore' ? 'Cloud Firestore' : source === 'supabase' ? 'Supabase Postgres' : 'SQLite Edge Replica'}. This permanently removes the selected database row(s).
            </p>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            aria-label="Close delete confirmation"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-600"
          >
            <X size={18} />
          </button>
        </div>

        {previewLabels.length > 0 && (
          <div className="max-h-32 overflow-y-auto bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs space-y-1">
            {previewLabels.slice(0, 20).map((lbl, idx) => (
              <div key={`${lbl}_${idx}`} className="font-mono text-gray-700 truncate">
                {lbl}
              </div>
            ))}
            {previewLabels.length > 20 && (
              <p className="text-[11px] text-gray-500">+ {previewLabels.length - 20} more</p>
            )}
          </div>
        )}

        <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
          Saved images stay protected on storage and are only deleted from <strong>Images Control Center</strong>.
        </p>

        {errorMsg && (
          <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium">
            {errorMsg}
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="flex-1 py-2.5 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-700 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => void handleConfirm()}
            className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
          >
            <Trash2 size={14} />
            {deleting ? 'Deleting...' : `Delete ${count}`}
          </button>
        </div>
      </div>
    </div>
  );
};
