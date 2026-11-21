// F74 viewer mode, app-wide: the read-only banner under the header and the hook the header controls use to disable themselves (logic/viewerMode.js).
import React from 'react';
import { tr } from '../../i18n/index.js';
import { useRole, trialExpired } from '../../projects/role.js';
import { createPortal } from 'react-dom';
import { readEffective, bannerText, refusalText, capState, lockedTools } from '../logic/editions.js';
import { G } from './glyphs.jsx';
import { viewerWho, getSession, subscribe as subSession } from '../logic/loginGate.js';
import { isViewOnly, viewerBanner, leaveViewer, subscribe } from '../logic/viewerMode.js';
import { nextTrialBannerSnooze, trialBannerSnoozed, readTrialBannerSnooze, writeTrialBannerSnooze } from '../logic/trial.js';

/** true while the app is read-only; re-renders on a role change and on View as / Back */
export function useViewOnly() {
  const role = useRole(), [, tick] = React.useReducer(n => n + 1, 0);
  React.useEffect(() => { const a = subscribe(tick), b = subSession(tick); return () => { a(); b(); }; }, []); // E-05: a sign-in changes the banner's wording
  return isViewOnly(role);
}
/** the title a disabled control carries, '' when the app is editable; T-15-03: the expired trial names itself */
export const viewOnlyTitle = (off, key) => (off ? tr(trialExpired() ? 'trial.reason_expired' : 'ws.viewer.reason_' + key.replace(/-/g, '_')) : undefined);

export default function ViewerBanner() {
  const off = useViewOnly(); const b = off ? viewerBanner() : null;
  const expired = trialExpired();
  const [hiddenUntil, setHiddenUntil] = React.useState(readTrialBannerSnooze);
  React.useEffect(() => {
    if (!trialBannerSnoozed(hiddenUntil)) { if (hiddenUntil) { setHiddenUntil(0); writeTrialBannerSnooze(0); } return undefined; }
    const t = setTimeout(() => { setHiddenUntil(0); writeTrialBannerSnooze(0); }, Math.max(0, hiddenUntil - Date.now()));
    return () => clearTimeout(t);
  }, [hiddenUntil]);
  if (!b) return null;
  if (expired && trialBannerSnoozed(hiddenUntil)) return null;
  const sess = getSession(), signed = !b.who && viewerWho(sess); // E-05: a viewer signed in at the login gate is named, with the lock
  const text = expired ? tr('trial.banner') : b.who ? tr('ws.viewer.banner', { who: b.who }) : signed ? tr('ws.login.banner', { name: signed, role: tr('ws.login.role_viewer') }) : tr('ws.viewer.banner_anon');
  const dismiss = () => { const until = nextTrialBannerSnooze(); writeTrialBannerSnooze(until); setHiddenUntil(until); };
  return (
    <div role="status" data-testid="viewer-banner" style={{ margin: '8px 0 0', padding: '7px 14px', borderRadius: 12, background: 'var(--card-2)', color: '#3B2E0B', border: '1px solid #D9BC6E', fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 10 }}>
      {signed ? <G n="lock" s={14} /> : null}
      <span style={{ flex: 1 }}>{text}</span>
      {b.who ? <button type="button" className="btn ghost" onClick={leaveViewer} data-testid="viewer-leave">{tr('ws.viewer.leave')}</button> : null}
      {expired ? <button type="button" className="btn ghost" onClick={dismiss} aria-label={tr('ws.act.dismiss')} data-testid="viewer-banner-dismiss" style={{ padding: '2px 6px', lineHeight: 1 }}><G n="x" s={14} /></button> : null}
    </div>
  );
}

/** W-58: the edition's read-only note (Free Viewer, or a project over the Free cap); nothing under the default edition. E-03: over the cap it offers Delete to fit and Change edition,
 *  and lists the edit tools it locks: they stay focusable (aria-disabled) and the cap refusal is read on focus and hover */
const CapFitDialog = React.lazy(() => import('./CapFitDialog.jsx'));
export function EditionBanner({ app }) { return <><EditionBar app={app} /><CapNote app={app} /></>; }

/** E-03 state "exactly at the cap": adding one more is refused with this dialog (full bar, the refusal text, Change edition) */
function CapNote({ app }) {
  const why = app && app.state && app.state.capNote, ok = React.useRef(null);
  const close = () => app.setState({ capNote: null });
  React.useEffect(() => {
    if (!why) return undefined;
    if (ok.current) ok.current.focus();
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); app.setState({ capNote: null }); } };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [why]);
  if (!why) return null;
  const st = capState(readEffective(globalThis.localStorage), app.project);
  return createPortal(
    <div className="ws-modal-scrim" data-testid="cap-at-scrim">
      <div className="ws-modal ws-cap-at" role="alertdialog" aria-modal="true" aria-labelledby="cap-at-title" aria-describedby="cap-at-why" data-testid="cap-at">
        <h3 id="cap-at-title">{tr('ws.cap.at_title')}</h3>
        <div className="ws-cap-bar ok" role="progressbar" aria-label={tr('ws.cap.at_bar')} aria-valuemin="0" aria-valuemax={st.cap} aria-valuenow={st.count}><i style={{ width: '100%' }} /></div>
        <p className="note" data-testid="cap-at-count">{tr('ws.cap.sb', { n: st.count, cap: st.cap })}</p>
        <p id="cap-at-why" data-testid="cap-at-why">{why}</p>
        <div className="acts">
          <button type="button" className="btn" data-testid="cap-at-edition" onClick={() => { close(); app.wsOpen && app.wsOpen('F37'); }}>{tr('ws.cap.edition')}</button>
          <button type="button" className="btn primary" ref={ok} data-testid="cap-at-ok" onClick={close}>{tr('ws.cap.at_ok')}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
function EditionBar({ app }) {
  const [fit, setFit] = React.useState(false), [why, setWhy] = React.useState('');
  let text = null, over = false, tools = [], reason = '';
  try {
    const rec = readEffective(globalThis.localStorage), st = capState(rec, app && app.project);
    text = bannerText(rec, app && app.project); over = !!text && !rec.lapsed && rec.edition !== 'viewer';
    tools = over ? lockedTools(st) : []; reason = tools.length ? refusalText({ ok: false, code: 'cap', cap: st.cap, count: st.count }) : '';
  } catch { text = null; }
  if (!text) return null;
  const lead = /^([^:.]{1,24}):\s+/.exec(text);
  return (
    <div role="status" data-testid="edition-banner" className="ws-eb">
      <G n="lock" s={14} />
      <span className="ws-eb-t">{lead ? <><b>{lead[1]}:</b> {text.slice(lead[0].length)}</> : text}</span>
      {over && app.wsOpen ? (
        <React.Fragment>
          <button type="button" className="btn sm primary" data-testid="edition-banner-fit" onClick={() => setFit(true)}>{tr('ws.cap.fit_btn')}</button>
          <button type="button" className="btn sm" data-testid="edition-banner-change" onClick={() => app.wsOpen('F37')}>{tr('ws.cap.edition')}</button>
        </React.Fragment>
      ) : null}
      {tools.length ? (
        <div role="group" aria-label={tr('ws.cap.tools')} data-testid="edition-locked-tools" className="ws-eb-tools">
          {tools.map(k => (
            <button key={k} type="button" className="btn sm ws-eb-lock" aria-disabled="true" aria-describedby="edition-lock-why" title={reason} data-testid={'edition-lock-' + k}
              onFocus={() => setWhy(reason)} onMouseEnter={() => setWhy(reason)} onBlur={() => setWhy('')} onMouseLeave={() => setWhy('')} onClick={(e) => { e.preventDefault(); setWhy(reason); }}>
              <G n="lock" s={11} />{k === 'save' ? tr('ws.bar.save') : tr('ws.cap.t_' + k)}
            </button>
          ))}
          <button type="button" className="btn sm" data-testid="edition-tool-delete" onClick={() => setFit(true)}><G n="trash" s={11} />{tr('ws.cap.t_delete')}</button>
          <button type="button" className="btn sm" data-testid="edition-tool-print" onClick={() => app.wsOpen('F47', { tab: 'print' })}>{tr('ws.cap.t_print')}</button>
          <button type="button" className="btn sm" data-testid="edition-tool-report" onClick={() => app.wsOpen('F47')}>{tr('ws.cap.t_report')}</button>
          <span className="ws-eb-hint" data-testid="edition-lock-hint">{tr('ws.cap.lock_hint')}</span>
          <span id="edition-lock-why" role="status" data-testid="edition-lock-why" className="ws-eb-why">{why}</span>
        </div>
      ) : null}
      {fit ? <React.Suspense fallback={null}><CapFitDialog app={app} onClose={() => setFit(false)} /></React.Suspense> : null}
    </div>
  );
}
