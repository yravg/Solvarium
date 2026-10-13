// E-05 Login gate (GRP-001): opening a project whose organisation lists users asks who you are (a passphrase for a user that has one), then the rights of that user
// apply: the app role follows the user's role (viewer, approver, planner, admin) and the summary row shows the four field-group levels. A gate on this device, not
// access control: see logic/loginGate.js. A hosted account (server session) is signed in already and the gate stays out of its way.
import React from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../../i18n/index.js';
import { getRole, setRole } from '../../projects/role.js';
import { bestEffort } from '../../util/safe.js';
import { makeApi } from '../api.js';
import * as LG from '../logic/loginGate.js';

const keyOf = (app) => String((app.gtProjectKey && app.gtProjectKey()) || (app.project && app.project.name) || '');
const orgOf = (app) => { const x = app.project && app.project.ext && app.project.ext.F74; return (x && x.org) || null; };
const nameOf = (app) => String((app.project && app.project.name) || keyOf(app) || '');
const roleName = (r) => tr('ws.login.role_' + r);

// the app role is the user's while signed in, and goes back to what it was when the session ends
let base = null;
function applyRole(sess) {
  if (sess) { if (base == null) base = getRole(); setRole(LG.APP_ROLE[sess.role] || 'viewer'); } else if (base != null) { setRole(base); base = null; }
}
// a hosted account is signed in on the server, which checks every request: no local gate for it
let serverSigned = null;
function checkServer(done) {
  if (serverSigned != null || typeof fetch !== 'function') return;
  serverSigned = false;
  fetch('/api/auth/me', { credentials: 'same-origin' }).then(r => (r.ok ? r.json() : null)).then(me => { if (me && me.user) { serverSigned = true; done(); } }).catch(bestEffort('hosted session check failed: the local gate applies'));
}
const useSession = () => { const [, tick] = React.useReducer(n => n + 1, 0); React.useEffect(() => LG.subscribe(tick), []); return tick; };

const KeyIc = () => <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><circle cx="5.5" cy="10.5" r="2.7" /><path d="M7.6 8.4 13 3m-2 2 1.8 1.8" /></svg>;
const CrossIc = () => <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" style={{ flex: 'none', marginTop: 2 }}><path d="m4 4 8 8m0-8-8 8" /></svg>;

function Dialog({ app, org, nodes, onCancel }) {
  const list = React.useMemo(() => LG.choices(org, nodes), [org, nodes]);
  const [uid, setUid] = React.useState(() => { const was = makeApi(app).prefs('F74').get('by', ''); return (list.find(u => u.id === was && u.access) || list.find(u => u.access) || list[0]).id; });
  const [pass, setPass] = React.useState(''), [err, setErr] = React.useState(null), [busy, setBusy] = React.useState(false);
  const passRef = React.useRef(null);
  const me = list.find(u => u.id === uid) || list[0], blocked = !me.access;
  React.useEffect(() => { setErr(null); setPass(''); }, [uid]);
  React.useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); onCancel(); } };
    window.addEventListener('keydown', esc, true); return () => window.removeEventListener('keydown', esc, true);
  }, [onCancel]);
  const go = async (e) => {
    e.preventDefault(); if (busy || blocked) return;
    setBusy(true); setErr(null);
    let r; try { r = await LG.signIn(org, uid, pass, nodes); } catch { r = { ok: false, code: 'pass', name: me.name }; }
    setBusy(false);
    if (!r.ok) { setErr(r); if (passRef.current) passRef.current.focus(); return; }
    makeApi(app).prefs('F74').set('by', r.user.id); // the approval screens ask the same person (logic/approve.js)
    LG.startSession(keyOf(app), r.user);
  };
  const msg = blocked ? tr('ws.login.e_noaccess', { name: me.name, proj: nameOf(app) }) : err ? tr('ws.login.e_' + err.code, { name: err.name }) : '';
  return createPortal(
    <div className="ws-modal-scrim" data-testid="login-scrim">
      <form className="ws-modal ws-login" role="dialog" aria-modal="true" aria-labelledby="login-title" data-testid="login-gate" onSubmit={go} noValidate>
        <h3 id="login-title">{tr('ws.login.title', { name: nameOf(app) })}</h3>
        <div className="ws-login-note info" data-testid="login-note">{tr('ws.login.note')}</div>
        <label className="ws-login-fld"><span>{tr('ws.login.user')}</span>
          <select value={uid} onChange={e => setUid(e.target.value)} autoFocus data-testid="login-user">
            {list.map(u => <option key={u.id} value={u.id}>{u.name} ({roleName(u.role)})</option>)}
          </select></label>
        {me.secret ? (
          <label className={'ws-login-fld' + (err ? ' err' : '')}><span>{tr('ws.login.pass')}</span>
            <input type="password" ref={passRef} value={pass} onChange={e => setPass(e.target.value)} autoComplete="current-password" aria-invalid={err ? 'true' : undefined} aria-describedby={err ? 'login-err' : undefined} data-testid="login-pass" /></label>
        ) : <p className="ws-login-hint" data-testid="login-nopass">{tr('ws.login.nopass')}</p>}
        {msg ? <div className="ws-login-err" id="login-err" role="alert" data-testid="login-err"><CrossIc />{msg}</div> : null}
        <p className="ws-login-hint">{tr('ws.login.local')}</p>
        <div className="acts ws-login-acts">
          <button type="button" className="btn link" onClick={() => LG.startSession(keyOf(app), null)} data-testid="login-viewer">{tr('ws.login.viewer')}</button>
          <span className="ws-login-sp" />
          <button type="button" className="btn" onClick={onCancel} data-testid="login-cancel">{tr('ws.login.cancel')}</button>
          <button type="submit" className="btn primary" disabled={busy || blocked} aria-disabled={busy || blocked} data-testid="login-submit"><KeyIc /> {busy ? tr('ws.login.signing') : tr('ws.login.signin')}</button>
        </div>
      </form>
    </div>, document.body);
}

const LV_CLASS = { write: 'good', read: 'info', none: 'bad' };
function Row({ app, org, nodes, sess }) {
  const lv = sess.userId ? LG.levels(org, sess.userId, nodes) : null;
  return (
    <div className="ws-login-row" role="region" aria-label={tr('ws.login.row')} data-testid="login-row">
      <span className="ws-login-chip ink" data-testid="login-who">{sess.userId ? tr('ws.login.chip', { name: sess.name, role: roleName(sess.role) }) : tr('ws.login.chip_viewer')}</span>
      {lv ? Object.keys(lv).map(g => <span key={g} className={'ws-login-chip ' + LV_CLASS[lv[g]]} title={tr('ws.login.g_tip')} data-testid={'login-lv-' + g}>{tr('ws.login.g_lv', { g: tr('ws.login.g_' + g), lv: tr('ws.login.lv_' + lv[g]) })}</span>) : null}
      <span className="ws-login-sp" />
      <button type="button" className="btn sm" onClick={() => LG.endSession()} data-testid="login-switch">{tr('ws.login.switch')}</button>
      <button type="button" className="btn sm" onClick={() => { LG.endSession(); app.setState({ tab: 'projects', tour: -1 }); }} data-testid="login-out">{tr('ws.login.out')}</button>
    </div>
  );
}

export default function LoginGate({ app }) {
  const tick = useSession();
  React.useEffect(() => { checkServer(tick); }, [tick]);
  const org = orgOf(app), key = keyOf(app), sess = LG.getSession(), users = LG.gateNeeded(org);
  // a session of another project, or of a user the organisation no longer lists, ends here and the role goes back
  const stale = !!sess && (sess.key !== key || !users || (sess.userId != null && !org.users.some(u => u.id === sess.userId)));
  React.useEffect(() => { if (stale) LG.endSession(); }, [stale]);
  React.useEffect(() => { applyRole(sess && !stale ? sess : null); }, [sess, stale]);
  const nodes = React.useMemo(() => LG.nodesOf(app.project), [app.project]);
  if (!users || serverSigned) return null;
  if (sess && !stale) return <Row app={app} org={org} nodes={nodes} sess={sess} />;
  if (!app.state.ready || app.state.tab === 'projects') return null; // Projects home is not the project: the gate asks when it opens
  return <Dialog app={app} org={org} nodes={nodes} onCancel={() => app.setState({ tab: 'projects', tour: -1 })} />;
}

/** the status-bar item: who is signed in to this project (nothing for a project without users) */
export function LoginItem({ app }) {
  useSession();
  const org = orgOf(app), sess = LG.getSession();
  if (!LG.gateNeeded(org) || serverSigned) return null;
  const ok = sess && sess.key === keyOf(app), text = !ok ? tr('ws.login.sb_out') : sess.userId ? tr('ws.login.sb_in', { name: sess.name, role: roleName(sess.role) }) : tr('ws.login.sb_viewer');
  return <span className="it" data-testid="ws-sb-login" title={tr('ws.login.sb_t')}>{text}</span>;
}
