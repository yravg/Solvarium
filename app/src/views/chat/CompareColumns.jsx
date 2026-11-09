// CH03 compare result columns (CHS-040..043) and the one-model server reply (CHS-013), inside the Home thread. A chat message
// { role: 'agent', mode: 'compare', compare: { turnId, mode, q, cols, chosen } } shows the live run of chat/runs.js while it streams and
// the copy saved in the message after it ends (a reload keeps it). Each column streams on its own; one that fails shows its error and
// Retry alone, the others carry on. Column menu: Copy answer, Continue with this model. Text only: these answers never edit the
// schedule (edits go through the Assist path, normalizeArgs then resolveEditIntent).
import React from 'react';
import { tr, getLocale, intlTag } from '../../i18n/index.js';
import { G } from '../../workspace/shell/glyphs.jsx';
import * as H from '../../chat/homeChat.js';
import * as R from '../../chat/runs.js';
import { streamTurn } from '../../chat/api.js';
import { setPick } from './useChatShell.js';
import { VendorMark } from './ModelPicker.jsx';
import { bestEffort } from '../../util/safe.js';

const num = (n) => { try { return Number(n).toLocaleString(intlTag(getLocale())); } catch { return String(n); } };
const hint = (h) => (h ? tr(h.key, { ...h.vals, n: num(h.vals.n) }) : '');
const STATUS = { streaming: ['ws.chat.col_streaming', ''], done: ['ws.chat.col_done', 'ok'], error: ['ws.chat.col_error', 'bad'], stopped: ['ws.chat.col_stopped', ''] };

// the settled run goes into the chat message (sessions keep it); a one-model reply also carries its text for Assist and the history
export function persistRun(app, msgT, turnId) {
  const st = R.getRun(turnId); if (!st) return;
  const one = st.cols.length === 1;
  const fix = (x) => (x.t === msgT ? { ...x, ...(one ? { text: st.cols[0].text } : {}), compare: { ...x.compare, cols: st.cols, chosen: st.chosen } } : x);
  if ((app.state.agent.msgs || []).some(x => x.t === msgT)) { app.setState(s => ({ agent: { ...s.agent, msgs: s.agent.msgs.map(fix) } })); return; }
  // another chat is open now: the run settles into the session it was asked in
  const s = app.sessions && app.sessions.list().find(x => (x.turns || []).some(t => t.t === msgT));
  if (s) { app.sessions.save(s.id, s.turns.map(fix)); app.setState(z => ({ agent: { ...z.agent, sessRev: z.agent.sessRev + 1 } })); }
}

function useRun(turnId) {
  return React.useSyncExternalStore(R.subscribe, () => R.getRun(turnId), () => null);
}

function Col({ c, mode, menu, setMenu, onRetry, onContinue, one }) {
  const [copied, setCopied] = React.useState(false);
  const st = STATUS[c.status] || STATUS.done;
  const copy = () => { setMenu(null); Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(c.text)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(bestEffort('clipboard blocked: nothing to copy to')); };
  const foot = c.status === 'error' ? tr('ws.chat.col_not_charged') : hint(H.costHint(c.usage, mode));
  const body = c.status === 'error' ? <>
    <div className="hc-line" role="alert"><G n="x" s={13} />{tr('ws.chat.col_fail', { name: c.name, message: (c.error && c.error.message) || '' })}</div>
    {mode === 'credits' ? <p className="hc-rel">{tr('ws.chat.col_released')}</p> : null}
    <div className="hc-ra"><button type="button" className="hc-bt" data-testid={'hc-col-retry-' + c.col} onClick={() => onRetry(c)}>{tr('ws.chat.col_retry')}</button></div>
  </> : c.status === 'streaming' && !c.text ? <>
    <span className="hc-tl" role="status">{tr('ws.chat.thinking')}</span><span className="hc-shm" style={{ width: '88%' }} /><span className="hc-shm" style={{ width: '64%' }} />
  </> : <p>{c.text}{c.status === 'streaming' ? <span className="hc-dots" aria-hidden="true">▌</span> : null}</p>;
  if (one) return ( // one model, not a compare: a plain reply with its cost under it
    <div className="hc-one" data-testid="hc-one">
      <div className="hc-clb" style={{ padding: 0 }} aria-busy={c.status === 'streaming'}>{body}</div>
      {foot || copied ? <span className="hc-cost">{copied ? tr('ws.chat.col_copied') : foot}</span> : null}
    </div>);
  return (
    <div className="hc-cl" role="region" aria-label={c.name} aria-busy={c.status === 'streaming'} data-testid={'hc-col-' + c.col}>
      <div className="hc-clh">
        <VendorMark row={{ name: c.model, vendor: '' }} /><b>{c.name}</b>
        <span className={'hc-s ' + st[1]} data-testid={'hc-col-status-' + c.col}>{tr(st[0])}</span>
        <button type="button" className="hc-mo" aria-haspopup="menu" aria-expanded={menu === c.col} aria-label={tr('ws.chat.col_menu', { name: c.name })} data-testid={'hc-col-menu-' + c.col}
          onClick={() => setMenu(menu === c.col ? null : c.col)}><G n="more" s={14} /></button>
        {menu === c.col ? (
          <div className="hc-menu" role="menu" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(null); } }}>
            <button type="button" role="menuitem" autoFocus onClick={copy} disabled={!c.text}>{tr('ws.chat.col_copy')}</button>
            <button type="button" role="menuitem" data-testid={'hc-col-continue-' + c.col} onClick={() => { setMenu(null); onContinue(c); }}>{tr('ws.chat.col_continue')}</button>
          </div>) : null}
      </div>
      <div className="hc-clb">{body}</div>
      <div className="hc-clf">{copied ? tr('ws.chat.col_copied') : foot}</div>
    </div>
  );
}

export default function CompareColumns({ app, m }) {
  const k = m.compare || {}, live = useRun(k.turnId);
  const [menu, setMenu] = React.useState(null);
  const st = live || { cols: k.cols || [], chosen: k.chosen == null ? null : k.chosen };
  const mode = k.mode === 'byok' ? 'byok' : 'credits';
  React.useEffect(() => { const sid = app.state.agent && app.state.agent.sessionId; if (live && sid) R.setSession(k.turnId, sid); }); // the side menu's running dot
  const msgsBefore = () => { const all = app.state.agent.msgs, i = all.findIndex(x => x.t === m.t); return all.slice(0, Math.max(0, i - 1)); };
  const onRetry = async (c) => {
    R.seed(k.turnId, st);
    const body = { turnId: k.turnId + ':r' + c.col + ':' + Date.now().toString(36), sessionId: (app.state.agent && app.state.agent.sessionId) || k.turnId, mode, models: [c.model], skill: null, webSearch: false, messages: H.turnMessages(msgsBefore(), k.q), attachments: [] };
    await R.retryRun({ turnId: k.turnId, col: c.col, body, stream: streamTurn });
    persistRun(app, m.t, k.turnId);
  };
  const onContinue = (c) => { R.seed(k.turnId, st); R.choose(k.turnId, c.col); persistRun(app, m.t, k.turnId); setPick({ compare: false, model: c.model, last: c.model }); };
  if (!st.cols.length) return null;
  if (st.cols.length === 1) return <Col c={st.cols[0]} mode={mode} one menu={menu} setMenu={setMenu} onRetry={onRetry} onContinue={onContinue} />;
  const chosen = st.chosen == null ? null : st.cols.find(c => c.col === st.chosen);
  const shown = chosen ? [chosen] : st.cols, total = H.costTotal(st.cols, mode);
  return (
    <div className="hc-cmp" data-testid="hc-compare">
      {chosen ? <p className="hc-fold-line" data-testid="hc-folded">{tr('ws.chat.folded', { n: st.cols.length - 1 })}</p> : null}
      <div className="hc-cols" role="group" aria-label={tr('ws.chat.cols_label', { n: st.cols.length })}>
        {shown.map(c => <Col key={c.col} c={c} mode={mode} menu={menu} setMenu={setMenu} onRetry={onRetry} onContinue={onContinue} />)}
      </div>
      {st.cols.some(c => c.usage) ? <div className="hc-tot" data-testid="hc-total">{hint(total)}</div> : null}
    </div>
  );
}
