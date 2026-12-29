// "Use my API key" sheet (CH05, CHS-061). The key goes only through the app's existing model store (agent/models.js openModelStore:
// /api/ai/setup when hosted and signed in, the local model-setup server, or this browser), exactly as the Models tab. Write-only:
// after saving only the masked hint shows. Save stays off until Test connection passes.
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactElement } from 'react';
import { openModelStore, providerFor, providerHealth } from '../../../agent/models.js';
import { tickChecklist } from '../../../onboarding/checklist.js';
import { tr, useLocale, Ic, Sheet, refreshMe } from './base.tsx';
import { KEY_PROVIDERS, providerName } from './logic.ts';
import type { ByokInfo, KeyProviderMeta } from './logic.ts';
import { bestEffort } from '../../../util/safe.ts';

export interface ModelStoreLike {
  mode: 'browser' | 'server' | string;
  initial: Record<string, unknown> | null;
  test: (pid: string, patch: Record<string, unknown>) => Promise<{ ok: boolean; detail?: string; models?: string[]; cfg?: Record<string, unknown> }>;
  save: (patch: Record<string, unknown>) => Promise<Record<string, unknown>>;
}

type TestState = null | { busy: true } | { busy?: false; ok: true; models: string[] } | { busy?: false; ok: false; msg: string };

let shared: Promise<ModelStoreLike> | null = null;
let lastCfg: Record<string, unknown> | null = null;
const keep = (c: Record<string, unknown> | null | undefined): Record<string, unknown> | null => { if (c) lastCfg = c; return c || null; };
const sharedStore = (): Promise<ModelStoreLike> => {
  if (!shared) {
    let ls: Storage | null = null;
    let ss: Storage | null = null;
    try { ls = localStorage; ss = sessionStorage; } catch (e) { bestEffort('storage blocked: the browser store keeps the key in memory')(e); }
    const openStore = openModelStore as (ls: unknown, ss: unknown) => Promise<ModelStoreLike>;
    shared = openStore(ls || { getItem: () => null, setItem: () => {} }, ss);
  }
  return shared;
};
const rejected = (d: unknown): boolean => /reject|401|403|invalid/i.test(String(d || ''));

export interface KeySheetProps {
  api?: unknown;
  store?: ModelStoreLike | null;
  byok?: ByokInfo | null;
  provider?: string;
  user?: string;
  onClose?: () => void;
  onSaved?: (info: { provider: string; hint: string; models: number }) => void;
  onRemoved?: (provider: string) => void;
}

export function KeySheet({ store, byok, provider, user, onClose, onSaved, onRemoved }: KeySheetProps): ReactElement {
  useLocale();
  const [st, setSt] = useState<ModelStoreLike | null>(store || null);
  const [cfg, setCfgRaw] = useState<Record<string, unknown> | null>(lastCfg || (store ? store.initial : null));
  const setCfg = (c: Record<string, unknown> | null | undefined): void => setCfgRaw(keep(c));
  const [pid, setPid] = useState<string>(provider || (byok && byok.provider) || 'openrouter');
  const [key, setKey] = useState('');
  const [base, setBase] = useState('');
  const [test, setTest] = useState<TestState>(null);
  const [replace, setReplace] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState('');
  const keyRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (store) return undefined;
    let live = true;
    sharedStore().then(s => { if (live) { setSt(s); setCfgRaw(c => c || keep(s.initial)); } }, () => {});
    return () => { live = false; };
  }, [store]);

  const name = providerName(pid);
  const custom = pid === 'custom';
  const saved = (() => {
    if (byok && byok.provider === pid && byok.status && byok.status !== 'unset') return { hint: byok.hint || '', status: byok.status };
    const p = cfg ? (providerFor(cfg, pid) as { keySet?: boolean; keyHint?: string; connected?: boolean }) : null;
    return p && p.keySet ? { hint: p.keyHint || '', status: p.connected ? 'connected' : null } : null;
  })();
  const showField = !saved || replace;
  const choose = (id: string): void => { setPid(id); setKey(''); setBase(''); setTest(null); setReplace(false); setConfirm(false); setErr(''); };
  const onGroupKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    const i = KEY_PROVIDERS.findIndex(p => p.id === pid);
    const d = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = KEY_PROVIDERS[(i + d + KEY_PROVIDERS.length) % KEY_PROVIDERS.length];
    choose(n.id);
    const el = e.currentTarget.querySelector<HTMLElement>('[data-pid="' + n.id + '"]');
    if (el) el.focus();
  };
  const patch = (): Record<string, string> => ({ apiKey: key.trim(), ...(custom && base.trim() ? { baseUrl: base.trim() } : {}) });

  async function runTest(): Promise<void> {
    if (!st || !key.trim() || (test && 'busy' in test && test.busy)) return;
    setTest({ busy: true });
    setErr('');
    let h: { ok?: boolean; detail?: string; models?: string[]; cfg?: Record<string, unknown> };
    try {
      if (st.mode === 'browser') h = await providerHealth({ ...(providerFor(cfg || st.initial, pid) as Record<string, unknown>), ...patch() }) as typeof h;
      else {
        h = await st.test(pid, { ...patch(), keepOld: true });
        if (h && h.cfg) setCfg(h.cfg);
        if (!h.ok && !saved && st.save) setCfg(await st.save({ provider: { id: pid, forget: true } }));
      }
    } catch (e: unknown) { h = { ok: false, detail: e instanceof Error ? e.message : String(e) }; }
    setTest(h && h.ok
      ? { ok: true, models: h.models || [] }
      : { ok: false, msg: rejected(h && h.detail) ? tr('ws.cbill.test_bad', { name }) : tr('ws.cbill.test_bad_detail', { name, detail: (h && h.detail) || '' }) });
  }

  async function save(): Promise<void> {
    if (!st || !test || !('ok' in test) || !test.ok) return;
    setErr('');
    try {
      const next = st.mode === 'browser'
        ? await st.save({ provider: { id: pid, ...patch(), connected: true, models: test.models }, providerId: pid, on: true })
        : await st.save({ providerId: pid, on: true });
      setCfg(next);
      const hint = (providerFor(next, pid) as { keyHint?: string }).keyHint || '';
      setKey('');
      setReplace(false);
      setTest(null);
      (tickChecklist as (k: string, o?: { user?: string }) => unknown)('model', { user });
      refreshMe();
      if (onSaved) onSaved({ provider: pid, hint, models: test.models.length });
    } catch (e: unknown) { setErr(tr('ws.cbill.save_failed', { detail: e instanceof Error ? e.message : String(e) })); }
  }

  async function remove(): Promise<void> {
    if (!st) return;
    try {
      setCfg(await st.save({ provider: { id: pid, forget: true } }));
      setConfirm(false);
      setReplace(false);
      setTest(null);
      refreshMe();
      if (onRemoved) onRemoved(pid);
    } catch (e: unknown) { setErr(tr('ws.cbill.save_failed', { detail: e instanceof Error ? e.message : String(e) })); }
  }

  const paste = (): void => {
    try { navigator.clipboard.readText().then(t => setKey(String(t || '').trim()), () => keyRef.current && keyRef.current.focus()); }
    catch { if (keyRef.current) keyRef.current.focus(); }
  };

  const row = (p: KeyProviderMeta): ReactElement => (
    <button key={p.id} type="button" className={'c-pr' + (p.id === pid ? ' on' : '')} role="radio" aria-checked={p.id === pid} tabIndex={p.id === pid ? 0 : -1}
      data-pid={p.id} data-testid={'cbill-prov-' + p.id} onClick={() => choose(p.id)}>
      <span className={'c-rad' + (p.id === pid ? ' on' : '')} aria-hidden="true" /><span className="c-mk" aria-hidden="true">{p.mark}</span>{p.name}<small>{tr('ws.cbill.s_' + p.sub)}</small>
    </button>
  );
  const provMeta = KEY_PROVIDERS.find(p => p.id === pid);
  const savedCard = saved ? (
    <div className="c-saved" data-testid="cbill-saved">
      <div className="r"><span className="c-mk" aria-hidden="true">{provMeta ? provMeta.mark : ''}</span><b>{name}</b>
        {saved.status ? <span className={'c-chip ' + (saved.status === 'invalid' ? 'bad' : 'ok')} style={{ marginLeft: 'auto', cursor: 'default' }}><i />{tr(saved.status === 'invalid' ? 'ws.cbill.key_invalid' : 'ws.cbill.key_connected')}</span> : null}</div>
      <span className="c-mono" data-testid="cbill-hint">{saved.hint}</span>
      {confirm ? null : <div style={{ display: 'flex', gap: 14 }}>
        <button type="button" className="lnk" onClick={() => { setReplace(true); setTest(null); }} data-testid="cbill-replace">{tr('ws.cbill.replace_key')}</button>
        <button type="button" className="lnk dg" onClick={() => setConfirm(true)} data-testid="cbill-remove">{tr('ws.cbill.remove_key')}</button>
      </div>}
    </div>
  ) : null;

  const testOk = test && 'ok' in test && test.ok;
  const testFail = test && 'ok' in test && test.ok === false;
  const testBusy = !!(test && 'busy' in test && test.busy);

  return (
    <Sheet title={tr('ws.cbill.key_title')} onClose={onClose} testid="cbill-keysheet"
      foot={confirm ? null : <><button type="button" className="bg" onClick={onClose}>{tr('ws.cbill.cancel')}</button><span className="sp" />
        <button type="button" className="bt" disabled={!testOk} onClick={save} data-testid="cbill-save-key">{tr('ws.cbill.save_key')}</button></>}>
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
            <div className={'c-in' + (testFail ? ' er' : '')}>
              <input id="cbill-key" ref={keyRef} type="password" value={key} autoComplete="off" spellCheck={false} data-testid="cbill-key"
                onChange={e => { setKey(e.target.value); setTest(null); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); runTest(); } }} />
              <button type="button" className="ps" onClick={paste}>{tr('ws.cbill.key_ph')}</button>
            </div>
            <span>{tr(st && st.mode === 'browser' ? 'ws.cbill.key_stored_local' : 'ws.cbill.key_stored')}</span></div>
          {testOk ? <div className="c-line ok" role="status" data-testid="cbill-test-ok"><Ic n="check" s={13} />{tr('ws.cbill.test_ok', { n: test.models.length })}</div> : null}
          {testFail ? <div className="c-line bad" role="alert" data-testid="cbill-test-bad"><Ic n="x" s={13} />{test.msg}</div> : null}
          {testOk ? null : <button type="button" className="bg" style={{ alignSelf: 'flex-start' }} disabled={!key.trim() || !st || testBusy} onClick={runTest} data-testid="cbill-test">
            {tr(testBusy ? 'ws.cbill.testing' : 'ws.cbill.test')}</button>}
        </> : null}
        {savedCard}
        {err ? <div className="c-line bad" role="alert">{err}</div> : null}
      </>}
    </Sheet>
  );
}
