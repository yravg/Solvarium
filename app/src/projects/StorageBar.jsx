// Projects and documents window: the user's storages (Spider help: Storage, Storage properties). The tree of storages as buttons under the three built-in ones, the
// toolbar (properties, add, hide, restore, move, delete for good, show hidden) and the properties form. The model is projects/storages.js; this file only draws it.
import React, { useState } from 'react';
import { tr } from '../i18n/index.js';
import * as S from './storages.js';

const t = (k, p) => tr('ws.e4.' + k, p);
const KEY = (id) => 'u:' + id;
export const userStorageId = (key) => (String(key).startsWith('u:') ? String(key).slice(2) : null);

/** the tree buttons; hidden ones are red when Show hidden storage is on */
export function StorageTree({ rec, storage, setStorage, showHidden }) {
  return (
    <>
      {S.rows(rec, { showHidden }).map(s => (
        <button key={s.id} className={storage === KEY(s.id) ? 'active' : ''} style={{ paddingLeft: 10 + s.depth * 14, ...(s.hidden ? { color: '#B3261E' } : {}) }}
          data-testid={'storage-' + s.id} title={s.path || ''} onClick={() => setStorage(KEY(s.id))}>
          {s.name}{s.isDefault ? ' *' : ''}
        </button>
      ))}
    </>
  );
}

export function StorageTools({ rec, setRec, storage, setStorage, showHidden, setShowHidden }) {
  const id = userStorageId(storage), cur = id ? S.rows(rec, { showHidden: true }).find(s => s.id === id) : null;
  const [form, setForm] = useState(null); // { mode: 'new' | 'edit', name, path, lazy, makeDefault, lower }
  const [msg, setMsg] = useState('');
  const apply = (res, ok) => { if (res.error) { setMsg(t('st_err_' + res.error)); return false; } setMsg(''); setRec(res.rec); if (ok) ok(res); return true; };
  const open = (mode) => {
    if (mode === 'edit' && !cur) return;
    setForm(mode === 'edit' ? { mode, name: cur.name, path: cur.path, lazy: cur.lazy, makeDefault: cur.isDefault, lower: false } : { mode, name: '', path: '', lazy: false, makeDefault: false, lower: false });
  };
  const submit = () => {
    const r = form.mode === 'edit' ? S.editStorage(rec, id, form) : S.addStorage(rec, { ...form, under: id || '' });
    if (apply(r, (x) => { if (x.id) setStorage(KEY(x.id)); })) setForm(null);
  };
  const btn = (key, label, fn, disabled) => <button className="dc-btn ghost" style={{ padding: '2px 6px', fontSize: 12 }} disabled={disabled} onClick={fn} title={label} aria-label={label} data-testid={'storage-' + key}>{label}</button>;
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
      {showHidden ? btn('delete', t('st_delete'), () => {
        if (!cur || typeof window === 'undefined' || (window.confirm && !window.confirm(t('st_delete_ask', { name: cur.name })))) return;
        apply(S.deleteStorage(rec, id), () => setStorage('my'));
      }, !cur || !cur.hidden) : null}
      <label className="c4-muted" style={{ fontSize: 12 }}><input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} data-testid="storage-show-hidden" /> {t('st_show_hidden')}</label>
      <label className="c4-muted" style={{ fontSize: 12 }}><input type="checkbox" checked={rec.closeAuto} onChange={(e) => setRec({ ...rec, closeAuto: e.target.checked })} data-testid="storage-close-auto" /> {t('st_close_auto')}</label>
      {msg ? <span role="alert" style={{ color: '#B3261E', fontSize: 12 }} data-testid="storage-msg">{msg}</span> : null}
      {form ? (
        <div className="storage-form" role="group" aria-label={t('st_form')} data-testid="storage-form" style={{ flexBasis: '100%', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: 8, border: '1px solid #D8CFBC', borderRadius: 6 }}>
          <label>{t('st_name')} <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} data-testid="storage-name" autoFocus /></label>
          <label>{t('st_path')} <input value={form.path} onChange={(e) => setForm({ ...form, path: e.target.value })} style={{ width: 260 }} data-testid="storage-path" /></label>
          <label><input type="checkbox" checked={form.makeDefault} disabled={form.mode === 'edit' && cur && cur.isDefault} onChange={(e) => setForm({ ...form, makeDefault: e.target.checked })} data-testid="storage-default" /> {t('st_default')}</label>
          <label><input type="checkbox" checked={form.lazy} onChange={(e) => setForm({ ...form, lazy: e.target.checked })} data-testid="storage-lazy" /> {t('st_lazy')}</label>
          {form.mode === 'new' && cur ? (
            <>
              <label><input type="radio" name="st-add" checked={!form.lower} onChange={() => setForm({ ...form, lower: false })} /> {t('st_same_level')}</label>
              <label><input type="radio" name="st-add" checked={form.lower} onChange={() => setForm({ ...form, lower: true })} data-testid="storage-lower" /> {t('st_lower')}</label>
            </>
          ) : null}
          <button className="dc-btn primary" onClick={submit} data-testid="storage-ok">{t('st_ok')}</button>
          <button className="dc-btn ghost" onClick={() => { setForm(null); setMsg(''); }}>{t('st_cancel')}</button>
          <div className="c4-muted" style={{ flexBasis: '100%', fontSize: 11.5 }}>{t('st_note')}</div>
        </div>
      ) : null}
    </div>
  );
}
