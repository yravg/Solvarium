// "Use my API key" sheet (CH05, CHS-061). The key goes only through the app's existing model store (agent/models.js openModelStore:
// /api/ai/setup when hosted and signed in, the local model-setup server, or this browser), exactly as the Models tab. Write-only:
// after saving only the masked hint shows. Save stays off until Test connection passes.
import React from 'react';
import { openModelStore, providerFor, providerHealth } from '../../../agent/models.js';
import { tickChecklist } from '../../../onboarding/checklist.js';
import { tr, useLocale, Ic, Sheet, refreshMe } from './base.jsx';
import { KEY_PROVIDERS, providerName } from './logic.js';
import { bestEffort } from '../../../util/safe.js';

let shared = null;
let lastCfg = null; // the newest setup this page saw (a store's `initial` is only its first read)
const keep = (c) => { if (c) lastCfg = c; return c; };
const sharedStore = () => {
  if (!shared) {
    let ls = null, ss = null;
    try { ls = localStorage; ss = sessionStorage; } catch (e) { bestEffort('storage blocked: the browser store keeps the key in memory')(e); }
    shared = openModelStore(ls || { getItem: () => null, setItem: () => {} }, ss);
  }
  return shared;
};
const rejected = (d) => /reject|401|403|invalid/i.test(String(d || ''));

/**
 * store: the app's model store (App.modelStore) when the host has it; else the sheet opens the same store itself.
 * byok: { status, provider, hint } from GET me. provider: the row to preselect. onSaved({ provider, hint, models }), onRemoved(provider).
 */
export function KeySheet({ api, store, byok, provider, user, onClose, onSaved, onRemoved }) {
  useLocale();
  const [st, setSt] = React.useState(store || null);
  const [cfg, setCfgRaw] = React.useState(lastCfg || (store ? store.initial : null));
  const setCfg = (c) => setCfgRaw(keep(c));
  const [pid, setPid] = React.useState(provider || (byok && byok.provider) || 'openrouter');
  const [key, setKey] = React.useState('');
  const [base, setBase] = React.useState('');
  const [test, setTest] = React.useState(null); // { busy } | { ok: true, models } | { ok: false, msg }
  const [replace, setReplace] = React.useState(false);
  const [confirm, setConfirm] = React.useState(false);
  const [err, setErr] = React.useState('');
  const keyRef = React.useRef(null);
  React.useEffect(() => {
    if (store) return undefined;
    let live = true;
    sharedStore().then(s => { if (live) { setSt(s); setCfgRaw(c => c || keep(s.initial)); } }, () => {});
    return () => { live = false; };
  }, [store]);

  const name = providerName(pid);
  const custom = pid === 'custom';
  const saved = (() => {
    if (byok && byok.provider === pid && byok.status && byok.status !== 'unset') return { hint: byok.hint || '', status: byok.status };
    const p = cfg && providerFor(cfg, pid);
    return p && p.keySet ? { hint: p.keyHint, status: p.connected ? 'connected' : null } : null;
  })();
  const showField = !saved || replace;
  const choose = (id) => { setPid(id); setKey(''); setBase(''); setTest(null); setReplace(false); setConfirm(false); setErr(''); };
  const onGroupKey = (e) => {
    const i = KEY_PROVIDERS.findIndex(p => p.id === pid);
    const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = KEY_PROVIDERS[(i + d + KEY_PROVIDERS.length) % KEY_PROVIDERS.length];
    choose(n.id);
    const el = e.currentTarget.querySelector('[data-pid="' + n.id + '"]');
    if (el) el.focus();
  };
  const patch = () => ({ apiKey: key.trim(), ...(custom && base.trim() ? { baseUrl: base.trim() } : {}) });

  async function runTest() {
    if (!st || !key.trim() || (test && test.busy)) return;
    setTest({ busy: true }); setErr('');
    let h;
    try {
      if (st.mode === 'browser') h = await providerHealth({ ...providerFor(cfg || st.initial, pid), ...patch() });
      else {
        h = await st.test(pid, { ...patch(), keepOld: true }); // a failing replacement key never overwrites the saved one (CHS-061)
        if (h && h.cfg) setCfg(h.cfg);
        if (!h.ok && !saved && st.save) setCfg(await st.save({ provider: { id: pid, forget: true } })); // nothing stays stored after a failed first test
      }
    } catch (e) { h = { ok: false, detail: e.message }; }
    setTest(h && h.ok ? { ok: true, models: h.models || [] } : { ok: false, msg: rejected(h && h.detail) ? tr('ws.cbill.test_bad', { name }) : tr('ws.cbill.test_bad_detail', { name, detail: (h && h.detail) || '' }) });
  }
  async function save() {
    if (!st || !test || !test.ok) return;
    setErr('');
    try {
      const next = st.mode === 'browser'
        ? await st.save({ provider: { id: pid, ...patch(), connected: true, models: test.models }, providerId: pid, on: true })
        : await st.save({ providerId: pid, on: true });
      setCfg(next);
      const hint = providerFor(next, pid).keyHint;
      setKey(''); setReplace(false); setTest(null);
      tickChecklist('model', { user });
      refreshMe();
      if (onSaved) onSaved({ provider: pid, hint, models: test.models.length });
    } catch (e) { setErr(tr('ws.cbill.save_failed', { detail: e.message })); }
  }
  async function remove() {
    if (!st) return;
    try {
      setCfg(await st.save({ provider: { id: pid, forget: true } }));
      setConfirm(false); setReplace(false); setTest(null);
      refreshMe();
      if (onRemoved) onRemoved(pid);
    } catch (e) { setErr(tr('ws.cbill.save_failed', { detail: e.message })); }
  }
  const paste = () => { try { navigator.clipboard.readText().then(t => setKey(String(t || '').trim()), () => keyRef.current && keyRef.current.focus()); } catch { if (keyRef.current) keyRef.current.focus(); } };

  const row = (p) => (
    <button key={p.id} type="button" className={'c-pr' + (p.id === pid ? ' on' : '')} role="radio" aria-checked={p.id === pid} tabIndex={p.id === pid ? 0 : -1}
      data-pid={p.id} data-testid={'cbill-prov-' + p.id} onClick={() => choose(p.id)}>
      <span className={'c-rad' + (p.id === pid ? ' on' : '')} aria-hidden="true" /><span className="c-mk" aria-hidden="true">{p.mark}</span>{p.name}<small>{tr('ws.cbill.s_' + p.sub)}</small>
    </button>
  );
  const savedCard = saved ? (
    <div className="c-saved" data-testid="cbill-saved">
      <div className="r"><span className="c-mk" aria-hidden="true">{(KEY_PROVIDERS.find(p => p.id === pid) || {}).mark}</span><b>{name}</b>
        {saved.status ? <span className={'c-chip ' + (saved.status === 'invalid' ? 'bad' : 'ok')} style={{ marginLeft: 'auto', cursor: 'default' }}><i />{tr(saved.status === 'invalid' ? 'ws.cbill.key_invalid' : 'ws.cbill.key_connected')}</span> : null}</div>
      <span className="c-mono" data-testid="cbill-hint">{saved.hint}</span>
      {confirm ? null : <div style={{ display: 'flex', gap: 14 }}>
        <button type="button" className="lnk" onClick={() => { setReplace(true); setTest(null); }} data-testid="cbill-replace">{tr('ws.cbill.replace_key')}</button>
        <button type="button" className="lnk dg" onClick={() => setConfirm(true)} data-testid="cbill-remove">{tr('ws.cbill.remove_key')}</button>
      </div>}
    </div>
  ) : null;

  return (
    <Sheet title={tr('ws.cbill.key_title')} onClose={onClose} testid="cbill-keysheet"
      foot={confirm ? null : <><button type="button" className="bg" onClick={onClose}>{tr('ws.cbill.cancel')}</button><span className="sp" />
        <button type="button" className="bt" disabled={!test || !test.ok} onClick={save} data-testid="cbill-save-key">{tr('ws.cbill.save_key')}</button></>}>
      {confirm ? <>
        {savedCard}
        <div className="c-conf" role="alertdialog" aria-label={tr('ws.cbill.remove_q')} data-testid="cbill-remove-confirm">
          <b>{tr('ws.cbill.remove_q')}</b><span>{tr('ws.cbill.remove_body')}</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="bt dg" onClick={remove} data-testid="cbill-remove-yes">{tr('ws.cbill.remove_key')}</button>
            <button type="button" className="bg" onClick={() => setConfirm(false)}>{tr('ws.cbill.keep_key')}</button>
          </div>
        </div>
      </> : <>
        <div className="c-fld"><span className="lb" id="cbill-prov-lb">{tr('ws.cbill.provider')}</span></div>
        <div className="c-prov" role="radiogroup" aria-labelledby="cbill-prov-lb" onKeyDown={onGroupKey}>
          <div className="c-gl">{tr('ws.cbill.popular')}</div>
          {KEY_PROVIDERS.filter(p => p.group === 'popular').map(row)}
          <div className="c-gl">{tr('ws.cbill.more_prov')}</div>
          {KEY_PROVIDERS.filter(p => p.group === 'more').map(row)}
          <p className="c-small" style={{ marginTop: 4 }}>{tr('ws.cbill.local_line')}</p>
        </div>
        {showField ? <>
          {custom ? <div className="c-fld"><label htmlFor="cbill-base">{tr('ws.cbill.base_url')}</label>
            <div className="c-in"><input id="cbill-base" value={base} onChange={e => setBase(e.target.value)} autoComplete="off" spellCheck={false} data-testid="cbill-base" /></div></div> : null}
          <div className="c-fld"><label htmlFor="cbill-key">{tr('ws.cbill.api_key')}</label>
            <div className={'c-in' + (test && test.ok === false ? ' er' : '')}>
              <input id="cbill-key" ref={keyRef} type="password" value={key} autoComplete="off" spellCheck={false} data-testid="cbill-key"
                onChange={e => { setKey(e.target.value); setTest(null); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); runTest(); } }} />
              <button type="button" className="ps" onClick={paste}>{tr('ws.cbill.key_ph')}</button>
            </div>
            <span>{tr(st && st.mode === 'browser' ? 'ws.cbill.key_stored_local' : 'ws.cbill.key_stored')}</span></div>
          {test && test.ok ? <div className="c-line ok" role="status" data-testid="cbill-test-ok"><Ic n="check" s={13} />{tr('ws.cbill.test_ok', { n: test.models.length })}</div> : null}
          {test && test.ok === false ? <div className="c-line bad" role="alert" data-testid="cbill-test-bad"><Ic n="x" s={13} />{test.msg}</div> : null}
          {test && test.ok ? null : <button type="button" className="bg" style={{ alignSelf: 'flex-start' }} disabled={!key.trim() || !st || (test && test.busy)} onClick={runTest} data-testid="cbill-test">
            {tr(test && test.busy ? 'ws.cbill.testing' : 'ws.cbill.test')}</button>}
        </> : null}
        {savedCard}
        {err ? <div className="c-line bad" role="alert">{err}</div> : null}
      </>}
    </Sheet>
  );
}
