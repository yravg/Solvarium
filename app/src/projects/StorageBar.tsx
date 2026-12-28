// Projects and documents window: the user's storages (Spider help: Storage, Storage properties). The tree of storages as buttons under the three built-in ones, the
// toolbar (properties, add, hide, restore, move, delete for good, show hidden) and the properties form. The model is projects/storages.js; this file only draws it.
import React, { useState, type Dispatch, type KeyboardEvent, type ReactElement, type ReactNode, type SetStateAction } from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../i18n/index.js';
import { confirmDialog } from '../util/appDialog.ts';
import * as S from './storages.ts';

export interface StorageFormState {
  mode: 'new' | 'edit';
  name: string;
  path: string;
  lazy: boolean;
  makeDefault: boolean;
  lower: boolean;
  named: boolean;
}

export interface StorageTreeProps {
  rec: Record<string, any>;
  storage: string;
  setStorage: (key: string) => void;
  showHidden: boolean;
}

export interface StorageToolsProps extends StorageTreeProps {
  setRec: (rec: Record<string, any>) => void;
  setShowHidden: (show: boolean) => void;
  onFolder?: () => void;
}

interface StorageDialogProps {
  form: StorageFormState;
  setForm: Dispatch<SetStateAction<StorageFormState | null>>;
  cur: Record<string, any> | null;
  onOk: () => void;
  onCancel: () => void;
  msg: string;
}

const t = (k: string, p?: Record<string, unknown>): string => tr('ws.e4.' + k, p);
const KEY = (id: string): string => 'u:' + id;
export const userStorageId = (key: unknown): string | null => (String(key).startsWith('u:') ? String(key).slice(2) : null);

/** the tree buttons; hidden ones are red when Show hidden storage is on */
export function StorageTree({ rec, storage, setStorage, showHidden }: StorageTreeProps): ReactElement {
  return (
    <>
      {S.rows(rec, { showHidden }).map((s: any) => (
        <button key={s.id} className={storage === KEY(s.id) ? 'active' : ''} style={{ paddingLeft: 10 + s.depth * 14, ...(s.hidden ? { color: '#B3261E' } : {}) }}
          data-testid={'storage-' + s.id} title={s.path || ''} onClick={() => setStorage(KEY(s.id))}>
          {s.name}{s.isDefault ? ' *' : ''}
        </button>
      ))}
    </>
  );
}

// The dev / preview server (library.mjs) opens the Windows folder dialog and adds a folder to the Project folders list.
const post = (url: string, body: Record<string, unknown>): Promise<Record<string, any>> =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => (r.ok ? r.json() : { error: r.status === 404 ? 'unsupported' : 'failed' }), () => ({ error: 'unsupported' }));
export const pickPath = (kind: string, at: string): Promise<Record<string, any>> => post('/api/library/pick', { kind, at });
export const addFolder = (dir: string): Promise<Record<string, any>> => post('/api/library/folders', { dir });

/** Spider's "Add a new storage" / Storage properties window: Name, Path to files with Select (the folder dialog of this computer), the default flag, where to add it, lazy names */
function StorageDialog({ form, setForm, cur, onOk, onCancel, msg }: StorageDialogProps): ReactElement {
  const [busy, setBusy] = useState(false), [note, setNote] = useState(''), [help, setHelp] = useState(false);
  const select = async (): Promise<void> => {
    setBusy(true); setNote('');
    const r = await pickPath('folder', form.path);
    setBusy(false);
    if (r.path) setForm(f => f ? ({ ...f, path: r.path, name: f.named ? f.name : String(r.path).split(/[\\/]/).filter(Boolean).pop() || f.name }) : f);
    else if (r.error) setNote(t(r.error === 'unsupported' ? 'st_pick_web' : 'st_err_' + r.error));
  };
  const key = (e: KeyboardEvent<HTMLDivElement>): void => {
    const el = e.target as HTMLInputElement;
    if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } else if (e.key === 'Enter' && el.tagName === 'INPUT' && el.type === 'text') onOk();
  };
  // on document.body: the navigator's own overlay animates with a transform, which would trap a fixed window inside it
  return createPortal(
    <div className="ydcs"><div className="overlay storage-overlay" onMouseDown={(e) => e.target === e.currentTarget && onCancel()} onKeyDown={key}>
      <div className="dialog storage-dialog" role="dialog" aria-modal="true" aria-label={t(form.mode === 'new' ? 'st_add_title' : 'st_form')} data-testid="storage-form">
        <h3>{t(form.mode === 'new' ? 'st_add_title' : 'st_form')}</h3>
        <div className="sd-grid">
          <label htmlFor="sd-name">{t('st_name')}</label>
          <input id="sd-name" type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value, named: true })} onFocus={(e) => e.target.select()} data-testid="storage-name" autoFocus />
          <span />
          <label htmlFor="sd-path">{t('st_path')}</label>
          <input id="sd-path" type="text" value={form.path} onChange={(e) => setForm({ ...form, path: e.target.value })} placeholder="C:\..." data-testid="storage-path" />
          <button className="dc-btn" type="button" onClick={select} disabled={busy} data-testid="storage-select">{busy ? t('st_selecting') : t('st_select')}</button>
        </div>
        {note ? <div className="c4-muted" role="status" style={{ fontSize: 12 }} data-testid="storage-pick-note">{note}</div> : null}
        <div className="sd-row">
          <div className="sd-checks">
            <label><input type="checkbox" checked={form.makeDefault} disabled={form.mode === 'edit' && !!cur && !!cur.isDefault} onChange={(e) => setForm({ ...form, makeDefault: e.target.checked })} data-testid="storage-default" /> {t('st_default')}</label>
            <label><input type="checkbox" checked={form.lazy} onChange={(e) => setForm({ ...form, lazy: e.target.checked })} data-testid="storage-lazy" /> {t('st_lazy')}</label>
          </div>
          {form.mode === 'new' ? (
            <fieldset className="sd-on" disabled={!cur}>
              <legend>{t('st_add_on')}</legend>
              <label><input type="radio" name="st-add" checked={!form.lower} onChange={() => setForm({ ...form, lower: false })} /> {t('st_same_level')}</label>
              <label><input type="radio" name="st-add" checked={form.lower} onChange={() => setForm({ ...form, lower: true })} data-testid="storage-lower" /> {t('st_lower')}</label>
            </fieldset>
          ) : null}
        </div>
        {msg ? <div role="alert" style={{ color: 'var(--bad-ink)', fontSize: 12 }} data-testid="storage-msg">{msg}</div> : null}
        {help ? <div className="c4-muted" style={{ fontSize: 11.5 }}>{t('st_note')}</div> : null}
        <div className="actions">
          <button className="dc-btn primary" type="button" onClick={onOk} data-testid="storage-ok">{t('st_ok')}</button>
          <button className="dc-btn ghost" type="button" onClick={onCancel}>{t('st_cancel')}</button>
          <span style={{ flex: 1 }} />
          <button className="dc-btn ghost" type="button" onClick={() => setHelp(h => !h)} aria-pressed={help}>{t('st_help')}</button>
        </div>
      </div>
    </div></div>,
    document.body,
  ) as unknown as ReactElement;
}

export function StorageTools({ rec, setRec, storage, setStorage, showHidden, setShowHidden, onFolder }: StorageToolsProps): ReactElement {
  const id = userStorageId(storage), cur = id ? (S.rows(rec, { showHidden: true }).find((s: any) => s.id === id) || null) : null;
  const [form, setForm] = useState<StorageFormState | null>(null); // { mode: 'new' | 'edit', name, path, lazy, makeDefault, lower }
  const [msg, setMsg] = useState('');
  const apply = (res: Record<string, any>, ok?: (r: Record<string, any>) => void): boolean => { if (res.error) { setMsg(t('st_err_' + res.error)); return false; } setMsg(''); setRec(res.rec); if (ok) ok(res); return true; };
  const open = (mode: 'new' | 'edit'): void => {
    if (mode === 'edit') {
      if (!cur) return;
      setMsg('');
      setForm({ mode, name: cur.name, path: cur.path, lazy: cur.lazy, makeDefault: cur.isDefault, lower: false, named: true });
      return;
    }
    setMsg('');
    setForm({ mode, name: t('st_default_name', { n: rec.list.length + 1 }), path: '', lazy: false, makeDefault: false, lower: false, named: false });
  };
  // a path is added to the Project folders list first (the server checks it is a folder); without the server (static build, deploy) it stays text
  const submit = async (): Promise<void> => {
    if (!form) return;
    if (!form.name.trim()) { setMsg(t('st_err_name')); return; }
    let body = form;
    if (form.path.trim() && (form.mode === 'new' || form.path.trim() !== cur?.path)) {
      const f = await addFolder(form.path.trim());
      if (f.error && f.error !== 'fixed' && f.error !== 'unsupported') { setMsg(t('st_err_' + f.error)); return; }
      if (f.dir) { body = { ...form, path: f.dir }; if (onFolder) onFolder(); }
    }
    const r = form.mode === 'edit' ? S.editStorage(rec, id, body) : S.addStorage(rec, { ...body, under: id || '' });
    if (apply(r, (x) => { if (x.id) setStorage(KEY(x.id)); })) setForm(null);
  };
  const btn = (key: string, label: string, fn: () => void, disabled?: boolean): ReactElement =>
    <button className="dc-btn ghost" style={{ padding: '2px 6px', fontSize: 12 }} disabled={disabled} onClick={fn} title={label} aria-label={label} data-testid={'storage-' + key}>{label}</button>;
  return (
    <div className="storage-tools" data-testid="storage-tools" style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center', margin: '6px 0' }}>
      {btn('props', t('st_props'), () => open('edit'), !cur)}
      {btn('add', t('st_add'), () => open('new'))}
      {btn('hide', t('st_hide'), () => cur && apply(S.hideStorage(rec, id)), !cur || cur.hidden)}
      {btn('restore', t('st_restore'), () => cur && apply(S.restoreStorage(rec, id)), !cur || !cur.hidden)}
      {btn('up', t('st_up'), () => cur && apply(S.moveStorage(rec, id, 'up')), !cur)}
      {btn('down', t('st_down'), () => cur && apply(S.moveStorage(rec, id, 'down')), !cur)}
      {btn('right', t('st_right'), () => cur && apply(S.moveStorage(rec, id, 'right')), !cur)}
      {btn('left', t('st_left'), () => cur && apply(S.moveStorage(rec, id, 'left')), !cur)}
      {showHidden ? btn('delete', t('st_delete'), async () => {
        if (!cur || !(await confirmDialog({ title: t('st_delete'), message: t('st_delete_ask', { name: cur.name }), confirmLabel: t('st_delete'), tone: 'danger', testid: 'storage-delete' }))) return;
        apply(S.deleteStorage(rec, id), () => setStorage('my'));
      }, !cur || !cur.hidden) : null}
      <label className="c4-muted" style={{ fontSize: 12 }}><input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} data-testid="storage-show-hidden" /> {t('st_show_hidden')}</label>
      <label className="c4-muted" style={{ fontSize: 12 }}><input type="checkbox" checked={rec.closeAuto} onChange={(e) => setRec({ ...rec, closeAuto: e.target.checked })} data-testid="storage-close-auto" /> {t('st_close_auto')}</label>
      {msg && !form ? <span role="alert" style={{ color: 'var(--bad-ink)', fontSize: 12 }} data-testid="storage-msg">{msg}</span> : null}
      {form ? <StorageDialog form={form} setForm={setForm} cur={cur} onOk={submit} onCancel={() => { setForm(null); setMsg(''); }} msg={msg} /> : null}
    </div>
  );
}
