import React from 'react'; // F204 Feedback button (the Solvarium port of Clausarium F307): a note about the screen, with up to 5 pinned elements. Pinning is our own small picker (no dependency): the hovered element gets an outline, a click pins it, Esc cancels. The note goes to POST /api/feedback; with no server (single file, dev server, offline) it is saved on this device for the local owner, who reads it in F204. Pure part: logic/feedbackCapture.js. Mounted in the status bar by the shell.
import { createPortal } from 'react-dom';
import { tr, addStrings, getLocale } from '../../i18n/index.js';
import strings from '../../i18n/ws/feedback.json' with { type: 'json' };
import { APP_VERSION } from '../../version.js';
import { savedOrg, readAccount, pickOrg } from '../../projects/account.js';
import { getUiMode } from '../logic/uiMode.js';
import {
  INTENTS, LIMITS, LOCAL_KEY, buildSelector, screenOf, labelOf, themeOf, buildPayload, toMarkdown, addLocal,
} from '../logic/feedbackCapture.js';
import { copyText } from '../../views/homeDesk.js';
addStrings(strings);

const SKIP = '[data-fb-skip]';
const field = { width: '100%', boxSizing: 'border-box', border: '1px solid var(--line)', borderRadius: 'var(--radius-m)', background: 'var(--surface)', color: 'var(--text)', fontFamily: 'var(--font-sans)', fontSize: 'inherit', padding: 6 };

export function readLocal() {
  try { const v = JSON.parse(globalThis.localStorage.getItem(LOCAL_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function writeLocal(list) {
  try { globalThis.localStorage.setItem(LOCAL_KEY, JSON.stringify(list)); return true; } catch { return false; }
}

async function post(value) { // POST the note: { id } from the server, { local: true } when no server answers JSON here, or throws with the server's message.
  let r;
  try {
    r = await fetch('/api/feedback', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) });
  } catch { return { local: true }; }
  if (!/json/i.test(r.headers.get('content-type') || '')) return { local: true };
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
  return { id: j.id };
}

function frontScreen(app) { // the front screen: the focused window of the workspace state, else the focused window frame, else the first F screen on the page
  const ws = app && app.state && app.state.ws, w = ws && ws.wins && ws.focus && ws.wins[ws.focus];
  if (w && /^F\d{1,4}$/.test(w.id)) return w.id;
  const front = document.querySelector('.ws-win.focused') || document.querySelector('[data-help^="F"]');
  return front ? screenOf(front) : '';
}
function context(app) {
  return {
    screen: frontScreen(app),
    url: location.pathname + location.search + location.hash,
    viewport: { w: window.innerWidth, h: window.innerHeight },
    theme: themeOf(document.documentElement.getAttribute('data-theme')),
    appVersion: String(APP_VERSION).replace(/[^\w.+-]/g, '').slice(0, 40),
    lang: getLocale(),
  };
}

function Picker({ onPick, onCancel }) { // the picker: an outline over the hovered element, click pins, Esc cancels; clicks never reach the app while it runs
  const [box, setBox] = React.useState(null);
  React.useEffect(() => {
    const target = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY); return el && !el.closest(SKIP) ? el : null; };
    const move = (e) => { const el = target(e); setBox(el ? el.getBoundingClientRect() : null); };
    const click = (e) => { const el = target(e); if (!el) return; e.preventDefault(); e.stopPropagation(); onPick(el); };
    const stop = (e) => { if (target(e)) { e.preventDefault(); e.stopPropagation(); } };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); } };
    window.addEventListener('mousemove', move, true);
    window.addEventListener('click', click, true);
    window.addEventListener('pointerdown', stop, true);
    window.addEventListener('mousedown', stop, true);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('mousemove', move, true);
      window.removeEventListener('click', click, true);
      window.removeEventListener('pointerdown', stop, true);
      window.removeEventListener('mousedown', stop, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [onPick, onCancel]);
  return createPortal(<>
    {box ? <div aria-hidden="true" data-fb-skip="" data-testid="fb-outline" style={{ position: 'fixed', left: box.left - 2, top: box.top - 2, width: box.width + 4, height: box.height + 4, border: '2px solid var(--accent)', borderRadius: 'var(--radius-s)', background: 'var(--accent-soft)', opacity: 0.6, pointerEvents: 'none', zIndex: 2147483000 }} /> : null}
    <div role="status" data-fb-skip="" data-testid="fb-picking" style={{ position: 'fixed', top: 8, left: '50%', transform: 'translateX(-50%)', padding: '6px 12px', borderRadius: 'var(--radius-m)', background: 'var(--ink)', color: 'var(--on-ink)', boxShadow: 'var(--shadow-pop)', zIndex: 2147483001 }}>{tr('ws.fb.picking')}</div>
  </>, document.body);
}

function Glyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" style={{ fill: 'var(--accent-soft)', stroke: 'var(--accent)' }} strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M5.5 6.5h5M5.5 8.5h3" style={{ stroke: 'var(--accent)' }} strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

export default function FeedbackButton({ app }) {
  const [open, setOpen] = React.useState(false);
  const [picking, setPicking] = React.useState(false);
  const [text, setText] = React.useState('');
  const [pins, setPins] = React.useState([]);
  const [st, setSt] = React.useState(null); // null | { sending } | { sent: id } | { local, md } | { error } | { invalid: code } | { copied: bool }
  const opener = React.useRef(null), area = React.useRef(null), seq = React.useRef(0);
  const ctx = open ? context(app) : null;

  const close = React.useCallback(() => { setOpen(false); setPicking(false); if (opener.current) opener.current.focus(); }, []);
  const onPick = React.useCallback((el) => {
    setPicking(false);
    setPins(ps => (ps.length >= LIMITS.pins ? ps : [...ps, { key: ++seq.current, selector: buildSelector(el), intent: 'wrong', note: '', label: labelOf(el).slice(0, LIMITS.label), screen: screenOf(el) }]));
  }, []);
  const onCancel = React.useCallback(() => setPicking(false), []);
  React.useEffect(() => { if (open && !picking && area.current) area.current.focus(); }, [open, picking]);
  React.useEffect(() => {
    if (!open || picking) return undefined;
    const key = (e) => { if (e.key === 'Escape' && e.target && e.target.closest && e.target.closest(SKIP)) { e.stopPropagation(); close(); } }; // Esc closes the panel only while focus is in it, before the window host sees the key (it closes windows on Esc)
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [open, picking, close]);

  const fresh = () => { setText(''); setPins([]); setSt(null); };
  const send = async () => {
    const uiTag = '[UI mode: ' + (getUiMode() === 'new' ? 'New UI' : 'Old UI') + ']';
    const p = buildPayload({ ...context(app), text: uiTag + ' ' + text, pins });
    if (!p.ok) { setSt({ invalid: p.error }); return; }
    setSt({ sending: true });
    try {
      const saved = savedOrg(globalThis.localStorage), acc = saved ? null : await readAccount(); // the organisation the app works in (the inbox F204 reads the same one): the switcher's pick, else the first
      const org = saved || (acc && acc.me && (pickOrg(acc.me, null) || {}).id);
      if (org != null && org !== '') p.value.orgId = String(org);
      const r = await post(p.value);
      if (r.local) {
        writeLocal(addLocal(readLocal(), p.value, { id: 'L-' + Date.now().toString(36), at: new Date().toISOString() }));
        setSt({ local: true, md: toMarkdown(p.value) });
      } else setSt({ sent: r.id });
      setText(''); setPins([]);
    } catch (e) { setSt({ error: String((e && e.message) || e) }); }
  };
  const copy = (md) => copyText(md).then(ok => setSt(s => ({ ...s, copied: ok })));
  const setPin = (i, k, v) => setPins(ps => ps.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
  const sending = !!(st && st.sending), done = !!(st && (st.sent || st.local));

  return (
    <span data-fb-skip="" style={{ position: 'relative', display: 'inline-flex' }}>
      <button type="button" ref={opener} className={'btn sm ghost' + (open ? ' on' : '')} data-testid="fb-button" aria-haspopup="dialog" aria-expanded={open ? 'true' : 'false'}
        title={tr('ws.fb.button_tip')} onClick={() => { if (open) return close(); setSt(s => (s && (s.sent || s.local) ? null : s)); setOpen(true); }} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        <Glyph />{tr('ws.fb.button')}
      </button>
      {picking ? <Picker onPick={onPick} onCancel={onCancel} /> : null}
      {open && !picking ? createPortal(
        <div role="dialog" aria-modal="false" aria-labelledby="fb-title" data-fb-skip="" data-testid="fb-panel"
          style={{ position: 'fixed', right: 12, bottom: 'calc(var(--h-status) + 8px)', width: 'min(380px, calc(100vw - 24px))', maxHeight: 'calc(100dvh - 96px)', overflowY: 'auto', boxSizing: 'border-box', padding: 12, display: 'grid', gap: 8, background: 'var(--panel)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 'var(--radius-l)', boxShadow: 'var(--shadow-pop)', zIndex: 2147482000 }}>
          <b id="fb-title">{tr('ws.fb.title')}</b>
          {done ? <>
            <div role="status" data-testid={st.sent ? 'fb-sent' : 'fb-local'}>{st.sent ? tr('ws.fb.sent', { id: st.sent }) : tr('ws.fb.saved_local')}</div>
            {st.local ? <textarea readOnly value={st.md} rows={6} aria-label={tr('ws.fb.copy')} data-testid="fb-md" style={field} /> : null}
            {st.copied === true ? <div role="status">{tr('ws.fb.copied')}</div> : st.copied === false ? <div role="alert">{tr('ws.fb.copy_failed')}</div> : null}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'flex-end' }}>
              {st.local ? <button type="button" className="btn sm" data-testid="fb-copy" onClick={() => copy(st.md)}>{tr('ws.fb.copy')}</button> : null}
              {app && app.wsOpen ? <button type="button" className="btn sm" data-testid="fb-open-inbox" onClick={() => { app.wsOpen('F204'); close(); }}>{tr('ws.fb.inbox')}</button> : null}
              <button type="button" className="btn sm" data-testid="fb-new" onClick={fresh}>{tr('ws.fb.new')}</button>
              <button type="button" className="btn sm primary" data-testid="fb-close" onClick={close}>{tr('ws.fb.close')}</button>
            </div>
          </> : <>
            <div style={{ color: 'var(--muted)' }}>{tr('ws.fb.lead')}</div>
            <label style={{ display: 'grid', gap: 4 }}>{tr('ws.fb.text')}
              <textarea ref={area} value={text} rows={4} maxLength={LIMITS.text} placeholder={tr('ws.fb.text_ph')} data-testid="fb-text" disabled={sending}
                onChange={e => setText(e.target.value)} style={field} />
            </label>
            {pins.map((p, i) => (
              <div key={p.key} data-testid={'fb-pin-' + (i + 1)} style={{ display: 'grid', gap: 4, padding: 6, border: '1px solid var(--line)', borderRadius: 'var(--radius-m)' }}>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <b>{tr('ws.fb.pin_n', { n: i + 1 })}</b>
                  <code title={p.selector} style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--muted)' }}>{p.label || p.selector}</code>
                  <select className="ui-select" aria-label={tr('ws.fb.intent')} value={p.intent} disabled={sending} style={{ width: 'auto' }} data-testid={'fb-pin-intent-' + (i + 1)} onChange={e => setPin(i, 'intent', e.target.value)}>
                    {INTENTS.map(k => <option key={k} value={k}>{tr('ws.fb.intent_' + k)}</option>)}
                  </select>
                  <button type="button" className="btn sm ghost" aria-label={tr('ws.fb.pin_remove', { n: i + 1 })} title={tr('ws.fb.pin_remove', { n: i + 1 })} disabled={sending}
                    data-testid={'fb-pin-remove-' + (i + 1)} onClick={() => setPins(ps => ps.filter((_, j) => j !== i))}>
                    <svg width="10" height="10" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
                  </button>
                </div>
                <input className="ui-input" value={p.note} maxLength={LIMITS.note} placeholder={tr('ws.fb.pin_note')} aria-label={tr('ws.fb.pin_note')} disabled={sending}
                  data-testid={'fb-pin-note-' + (i + 1)} onChange={e => setPin(i, 'note', e.target.value)} />
              </div>
            ))}
            <div>
              <button type="button" className="btn sm" data-testid="fb-pin" title={pins.length >= LIMITS.pins ? tr('ws.fb.pins_full') : tr('ws.fb.pin_tip')}
                disabled={sending || pins.length >= LIMITS.pins} onClick={() => setPicking(true)}>{tr('ws.fb.pin')}</button>
            </div>
            <div style={{ color: 'var(--muted)' }} data-testid="fb-context">{tr('ws.fb.context', { screen: ctx.screen || tr('ws.fb.no_screen'), w: ctx.viewport.w, h: ctx.viewport.h, theme: ctx.theme, version: ctx.appVersion })}</div>
            {st && st.invalid ? <div role="alert" data-testid="fb-invalid">{tr('ws.fb.err_' + st.invalid)}</div> : null}
            {st && st.error ? <div role="alert" data-testid="fb-error">{tr('ws.fb.failed', { error: st.error })}</div> : null}
            {sending ? <div role="status">{tr('ws.fb.sending')}</div> : null}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'flex-end' }}>
              <button type="button" className="btn sm" data-testid="fb-cancel" onClick={close} disabled={sending}>{tr('ws.fb.close')}</button>
              <button type="button" className="btn sm primary" data-testid="fb-send" onClick={send} disabled={sending || !text.trim()}>{st && st.error ? tr('ws.fb.retry') : tr('ws.fb.send')}</button>
            </div>
          </>}
        </div>, document.body) : null}
    </span>
  );
}
