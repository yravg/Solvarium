// Session rail on Home (docs/requirements/home-hub.prd.md SES-001 to SES-010, canvas board HM17): the Claude Code session panel for the
// current Skedy session, at the far right of Home after the work pane. HomeTab loads it with React.lazy; it renders itself into the shell's
// right edge slot (WindowHost's last column, after the pane) and inline when that slot is missing. Every number comes from
// workspace/logic/sessionRail.js; Accept and Reject call agentDecide, the proposal card's own path (one undo step). The rail never edits.
import React from 'react';
import { createPortal } from 'react-dom';
import { tr, addStrings, useLocale } from '../i18n/index.js';
import rail from '../i18n/ws/rail.json' with { type: 'json' };
import { G } from '../workspace/shell/glyphs.jsx';
import * as R from '../workspace/logic/sessionRail.js';
import { runningOf, cancelJob } from '../workspace/shell/activityFeed.js';
import { jobs } from '../workspace/shell/jobStore.js';
import { UNDOABLE } from '../workspace/logic/activity.js';
import { buildGrounding, chatHistory, activeProvider, providerFor, providerReady, PROVIDER_PRESETS } from '../agent/models.js';
import { bestEffort } from '../util/safe.js';
import './session-rail.css';

addStrings(rail);

const KEY = 'solvarium.home.rail.v1:'; // open or closed and the folded sections, per user (SES-001)
const WINDOW = { anthropic: 200000, 'claude-cli': 200000, openai: 128000, ollama: 8192 }; // ASSUMED context windows (tokens) by provider kind
const FOLD0 = { conn: true }; // as HM17: Connectors starts folded to its count
const lsRead = (k) => { try { return localStorage.getItem(k); } catch (e) { bestEffort('no storage: the rail takes its defaults')(e); return null; } };
const lsWrite = (k, val) => { try { localStorage.setItem(k, val); } catch (e) { bestEffort('no storage: the rail state lasts this visit only')(e); } };
const ageText = (a) => tr('ws.rail.age_' + a.unit, { n: a.n });
const jobLabel = (j) => { const k = 'ws.act.job_' + j.kind, l = tr(k); return (l === k ? j.kind : l) + (j.detail ? ' · ' + j.detail : ''); };

function Sec({ id, title, n, fold, onFold, children }) {
  const shut = fold[id] != null ? fold[id] : !!FOLD0[id];
  return (
    <section className="srl-s" data-testid={'srail-sec-' + id}>
      <h3 className="srl-sh">
        <button type="button" className="srl-sb" aria-expanded={!shut} data-testid={'srail-fold-' + id} onClick={() => onFold(id, !shut)}><G n={shut ? 'chevr' : 'chevd'} s={12} />{title}</button>
        {n != null ? <span className="srl-sn" data-testid={'srail-n-' + id}>{n}</span> : null}
      </h3>
      {shut ? null : children}
    </section>
  );
}

function Switcher({ app, title, close, back }) {
  const [q, setQ] = React.useState(''), [all, setAll] = React.useState(false); // SES-010: this schedule, or every schedule's sessions
  const ag = app.state.agent, box = React.useRef(null), rows = app.state.projRows;
  const list = React.useMemo(() => (app.sessions ? app.sessions.list() : []), [app.sessions, ag.sessRev]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = React.useMemo(() => Object.fromEntries((rows || []).filter(r => r && r.code).map(r => [r.code, r.name || r.code])), [rows]);
  const project = app.agentProjectTag ? app.agentProjectTag().project : '';
  const day = new Date(); day.setHours(0, 0, 0, 0);
  const opts = { project, current: ag.sessionId, query: q, dayStart: day.getTime() };
  const scheds = all ? R.switcherAll(list, { ...opts, names: title.project ? { ...names, [project]: title.project } : names }) : [{ project, groups: R.switcher(list, opts) }];
  const first = scheds[0] && scheds[0].groups[0] ? scheds[0].groups[0].items[0] : null;
  const pin = (r) => { if (!app.sessions || !app.sessions.patch(r.id, { pinned: !r.pinned })) return; app.setState(s => ({ agent: { ...s.agent, sessRev: s.agent.sessRev + 1 } })); }; // stored on the record: survives a reload, syncs with the sessions (SES-009)
  React.useEffect(() => { const i = box.current && box.current.querySelector('input'); if (i) i.focus(); }, []);
  const resume = (id) => {
    close();
    if (ag.busy || id === ag.sessionId || !app.sessions) return;
    const s = R.migrate(app.sessions.get(id)); if (!s) return;
    app.agentSessionOpen(id); // the thread on Home and in Assist
    const plan = R.resumePlan(app.state.ws, s.paneTabs); // and its pane tabs (the `home` dock group)
    plan.close.forEach(k => app.wsClose(k));
    plan.open.forEach(t => app.wsOpen(t.id, t.props == null ? undefined : t.props, 'dock-home'));
  };
  const meta = (r) => [r.paneTabs ? tr('ws.rail.row_tabs', { n: r.paneTabs }) : '', r.pending ? tr('ws.rail.row_pending', { n: r.pending }) : '', r.outputs ? tr('ws.rail.row_outputs', { n: r.outputs }) : '', !r.pending ? tr('ws.rail.s_' + r.status) : ''].filter(Boolean).join(' · ');
  return (
    <div className="srl-dd" ref={box} data-testid="srail-dd" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); close(); back(); } }}>
      <input type="search" aria-label={tr('ws.rail.search')} placeholder={tr('ws.rail.search')} value={q} data-testid="srail-search" onChange={e => setQ(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && first) resume(first.id); }} />
      <div className="srl-scope" role="group" aria-label={tr('ws.rail.sessions')}>
        <button type="button" aria-pressed={!all} data-testid="srail-scope-this" onClick={() => setAll(false)}>{tr('ws.rail.scope_this')}</button>
        <button type="button" aria-pressed={all} data-testid="srail-scope-all" onClick={() => setAll(true)}>{tr('ws.rail.scope_all')}</button>
      </div>
      <ul aria-label={tr('ws.rail.sessions')} className="srl-lb" data-testid="srail-list">
        {first ? scheds.map(sc => (
          <React.Fragment key={'p:' + sc.project}>
            {all ? <li className="srl-ph" data-testid={'srail-sched-' + (sc.project || 'none')} data-open={sc.open ? '1' : '0'}>{sc.project ? sc.name : tr('ws.rail.no_project')}{sc.open ? <small>{tr('ws.rail.open_sched')}</small> : null}</li> : null}
            {sc.groups.map(g => (
              <React.Fragment key={g.group}>
                <li className="srl-gh">{!all && g.group === 'today' ? title.project + ' · ' + tr('ws.rail.g_today') : tr('ws.rail.g_' + g.group)}</li>
                {g.items.map(r => {
                  const name = r.title || tr('ws.rail.untitled');
                  return (
                    <li key={r.id} className="srl-row">
                      <button type="button" aria-current={r.current ? 'true' : undefined} className="srl-dr" data-testid={'srail-s-' + r.id} onClick={() => resume(r.id)}>
                        <b>{name}</b><small>{meta(r)}</small>
                      </button>
                      <button type="button" className="srl-pin" aria-pressed={r.pinned} aria-label={tr(r.pinned ? 'ws.rail.unpin' : 'ws.rail.pin', { title: name })} title={tr(r.pinned ? 'ws.rail.unpin' : 'ws.rail.pin', { title: name })} data-testid={'srail-pin-' + r.id} onClick={() => pin(r)}><G n="pin" s={12} /></button>
                    </li>);
                })}
              </React.Fragment>))}
          </React.Fragment>)) : <li className="srl-mu">{tr(all ? 'ws.rail.none_all' : 'ws.rail.none')}</li>}
      </ul>
    </div>
  );
}

export default function SessionRail({ app, v, width, inline }) { // inline: drawn where it is mounted (the top of the right panel on Home), not in the edge slot
  useLocale();
  const user = app.wsUser ? app.wsUser() : 'local';
  const [pref, setPref] = React.useState(() => { const p = R.readPref(lsRead(KEY + user)); return { open: R.startOpen(p.open, width), fold: p.fold, stored: p.open }; });
  const [dd, setDd] = React.useState(false), [more, setMore] = React.useState(false), [slot, setSlot] = React.useState(null), [, tick] = React.useReducer(x => x + 1, 0);
  const toggleRef = React.useRef(null), switchRef = React.useRef(null), seen = React.useRef({}), last = React.useRef({ id: undefined }), refocus = React.useRef(false);
  const mode = R.railMode(pref.open, width);
  const save = (next) => { setPref(next); lsWrite(KEY + user, JSON.stringify({ open: next.stored, fold: next.fold })); };
  const setOpen = (open) => save({ ...pref, open, stored: width < R.NARROW ? pref.stored : open }); // the overlay of a narrow window is not remembered
  const close = () => { setOpen(false); setDd(false); refocus.current = true; }; // the focus goes to the list icon once it is drawn (below)
  const onFold = (id, shut) => save({ ...pref, fold: { ...pref.fold, [id]: shut } });
  React.useLayoutEffect(() => { if (!inline) setSlot(document.querySelector('.ws-host > .ws-edge-slot[data-edge="right"]')); }, [inline]);
  React.useEffect(() => jobs.subscribe(tick), []);
  React.useEffect(() => { if (refocus.current && toggleRef.current) { refocus.current = false; toggleRef.current.focus(); } }, [mode]);
  React.useEffect(() => { // Esc closes the overlay (SES-001), as it does the pane's
    if (mode !== 'overlay') return undefined;
    const on = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) close(); };
    document.addEventListener('keydown', on); return () => document.removeEventListener('keydown', on);
  });

  const ag = app.state.agent, sid = ag.sessionId, msgs = ag.msgs || [];
  const sess = React.useMemo(() => (sid && app.sessions ? R.migrate(app.sessions.get(sid)) : null), [sid, ag.sessRev]); // eslint-disable-line react-hooks/exhaustive-deps
  // SES-008: the session keeps its pane tabs and its state; a resumed session brings its own (Switcher), so a switch only takes the baseline
  const tabs = R.paneTabs(app.state.ws), sig = JSON.stringify(tabs), status = R.statusOf({ turns: msgs }, ag.busy);
  React.useEffect(() => {
    const was = last.current;
    last.current = { id: sid, sig, status };
    if (!sid || !app.sessions) return;
    if (was.id !== undefined && was.id !== null && was.id !== sid) return;
    if (was.sig !== sig || was.status !== status) app.sessions.patch(sid, { paneTabs: tabs, status });
  }, [sid, sig, status]); // eslint-disable-line react-hooks/exhaustive-deps

  const running = runningOf(app), now = Date.now();
  running.forEach(j => { if (seen.current[j.id] == null) seen.current[j.id] = now; });
  React.useEffect(() => { if (!running.length) return undefined; const t = setInterval(tick, 1000); return () => clearInterval(t); }, [running.length]);

  if (mode === 'closed') {
    const shut = <aside className="srl srl-c" aria-label={tr('ws.rail.label')} data-testid="srail" data-open="0">
      <button type="button" ref={toggleRef} className="srl-ib" aria-expanded="false" aria-controls="srail-body" aria-label={tr('ws.rail.show')} title={tr('ws.rail.show')} data-testid="srail-toggle" onClick={() => setOpen(true)}><G n="menu" s={14} /></button>
    </aside>;
    const top = inline && document.querySelector('.ws-insp-icons > .srl-slot'); // Home: the closed rail is one icon on top of the pane strip (owner 2026-11-03)
    return top ? createPortal(shut, top) : slot ? createPortal(shut, slot) : shut;
  }

  // ---- section models
  let info = null; try { info = app.wsShellInfo ? app.wsShellInfo() : null; } catch { info = null; }
  const open = !!(app.projActive && app.projActive());
  const env = open ? R.environment({ info, spider: !!(app.spiderOn && app.spiderOn()) }) : null;
  const cfg = ag.model || null, prov = cfg ? activeProvider(cfg) : null, online = !!(cfg && cfg.on && prov && providerReady(prov));
  const presets = app.modelPresets ? app.modelPresets() : PROVIDER_PRESETS;
  const conn = R.connectors({ providers: presets.map(p => ({ id: p.id, name: p.name, ready: !!cfg && providerReady(providerFor(cfg, p.id)) })), extensions: app._xTools ? [...app._xTools.values()].map(r => ({ id: r.manifest.id || r.manifest.name, name: r.manifest.name })) : [] });
  let ctx = null;
  if (app.project) {
    try {
      const tag = app.agentProjectTag ? app.agentProjectTag() : { project: '' };
      const g = buildGrounding({ project: app.project, message: '', projectCode: tag.project, brain: app._brain || null, cpm: app.agentCpm ? app.agentCpm() : null, xTools: app._xTools || null });
      ctx = R.contextModel({ system: g.system, history: chatHistory(msgs), window: (online && WINDOW[prov.kind]) || 200000, model: online });
    } catch (e) { bestEffort('the context section shows nothing when the grounding cannot be built')(e); ctx = null; }
  }
  const out = R.outputs({ turns: msgs, stored: sess && sess.outputs, max: more ? 1e6 : 5 });
  const ups = app.state.updates || [];
  const lastEdit = ups.find(u => UNDOABLE.includes(u.kind)); // a DCMA re-run after Accept is not an edit (activity.js UNDOABLE)
  const chg = R.changes({ turns: msgs, undoTop: !!app._undo && !!lastEdit && lastEdit.kind === 'accepted' }), cc = R.counts(chg);
  const since = sess ? sess.created : msgs.length ? Math.floor(msgs[0].t) : now;
  const tk = R.tasks({ running, seen: seen.current, now, updates: ups, since, session: sid });
  const firstQ = msgs.find(m => m.role === 'user');
  const title = (sess && sess.title) || (firstQ ? String(firstQ.text).slice(0, 60) : tr('ws.rail.untitled'));

  const compact = () => {
    const t = Date.now(), r = R.compact(msgs, { keep: 2, t });
    if (!r.ok) { if (app.wsToast) app.wsToast(tr('ws.rail.compact_none')); return; }
    const s = r.summary, text = s.asked.length ? tr('ws.rail.compact_text', { n: s.n, asked: s.asked.join('; '), acc: s.accepted, rej: s.rejected }) : tr('ws.rail.compact_text_plain', { n: s.n, acc: s.accepted, rej: s.rejected });
    app.setState(st => { const c = R.compact(st.agent.msgs, { keep: 2, t }); return c.ok ? { agent: { ...st.agent, msgs: R.withSummaryText(c.turns, text) } } : null; });
  };
  const stop = (j) => { if (j.id === 'opt') { if (app.finishSearch) app.finishSearch(); } else cancelJob(app, v, j); };
  const delta = (c) => (c.finishDelta == null ? null : (c.finishDelta > 0 ? '+' : c.finishDelta < 0 ? '−' : '±') + Math.abs(c.finishDelta) + ' ' + c.unit);

  const body = (
    <aside className={'srl' + (mode === 'overlay' ? ' srl-ov' : '')} aria-label={tr('ws.rail.label')} data-testid="srail" data-open="1" data-overlay={mode === 'overlay' ? '1' : '0'}>
      <div className="srl-h">
        <button type="button" ref={toggleRef} className="srl-ib on" aria-expanded="true" aria-controls="srail-body" aria-label={tr('ws.rail.hide')} title={tr('ws.rail.hide')} data-testid="srail-toggle" onClick={close}><G n="menu" s={14} /></button>
        <button type="button" ref={switchRef} className="srl-sw" aria-haspopup="listbox" aria-expanded={dd} data-testid="srail-switch" title={title} onClick={() => setDd(o => !o)}><b>{title}</b><G n="chevd" s={12} /></button>
        <button type="button" className="srl-ib" aria-label={tr('ws.rail.new')} title={tr('ws.rail.new')} data-testid="srail-new" disabled={ag.busy} onClick={() => { setDd(false); app.agentSessionNew(); }}><G n="plus" s={14} /></button>
      </div>
      {dd ? <Switcher app={app} title={{ project: env ? env.name : '' }} close={() => setDd(false)} back={() => switchRef.current && switchRef.current.focus()} /> : null}
      <div className="srl-b" id="srail-body">
        <Sec id="env" title={tr('ws.rail.sec_env')} fold={pref.fold} onFold={onFold}>
          {env ? <>
            <button type="button" className="srl-l srl-lk" data-testid="srail-env" title={tr('ws.rail.env_pick')} onClick={() => app.setState({ tab: 'projects', menu: null })}><G n="folder" s={14} /><span>{env.name}</span><small>{env.version}</small></button>
            <div className="srl-l srl-mu" data-testid="srail-env-line"><span>{tr('ws.rail.env_line', { date: env.dataDate || '—', engine: tr('ws.rail.engine_' + env.engine) })}</span></div>
          </> : <>
            <div className="srl-l srl-mu"><span>{tr('ws.rail.no_schedule')}</span></div>
            <button type="button" className="srl-bt" data-testid="srail-env-open" onClick={() => app.setState({ tab: 'projects', menu: null })}>{tr('ws.rail.env_pick')}</button>
          </>}
        </Sec>
        <Sec id="ctx" title={tr('ws.rail.sec_ctx')} n={ctx ? (ctx.mode === 'model' ? tr('ws.rail.ctx_used', { n: ctx.used }) : tr('ws.rail.ctx_rules')) : null} fold={pref.fold} onFold={onFold}>
          {ctx ? <>
            {ctx.mode === 'rules' ? <div className="srl-l srl-mu"><span>{tr('ws.rail.ctx_rules_note')}</span></div> : null}
            <div className="srl-bar" role="img" aria-label={tr('ws.rail.ctx_bar')} data-testid="srail-ctx-bar">{ctx.kinds.map(k => <i key={k.kind} className={'srl-k-' + k.kind} style={{ width: Math.min(100, k.pct) + '%' }} />)}</div>
            <div className="srl-lg" data-testid="srail-ctx-legend">{ctx.kinds.filter(k => ctx.mode === 'model' || k.chars).map(k => (
              <span key={k.kind} data-testid={'srail-ctx-' + k.kind}><i className={'srl-k-' + k.kind} />{ctx.mode === 'model' ? tr('ws.rail.ctx_pct', { name: tr('ws.rail.k_' + k.kind), n: k.pct }) : tr('ws.rail.ctx_kb', { name: tr('ws.rail.k_' + k.kind), n: k.kb })}</span>))}</div>
          </> : <div className="srl-l srl-mu"><span>{tr('ws.rail.no_schedule')}</span></div>}
          <button type="button" className="srl-bt" data-testid="srail-compact" title={tr('ws.rail.compact_tip')} disabled={ag.busy} onClick={compact}>{tr('ws.rail.compact')}</button>
        </Sec>
        <Sec id="conn" title={tr('ws.rail.sec_conn')} n={tr('ws.rail.conn_n', { n: conn.count })} fold={pref.fold} onFold={onFold}>
          {conn.count ? conn.rows.map(r => (
            <div key={r.kind + r.id} className="srl-l" data-testid={'srail-conn-' + r.id}><G n="check" s={14} /><span>{r.name}</span><small>{tr('ws.rail.conn_' + r.kind)}</small></div>
          )) : <div className="srl-l srl-mu"><span>{tr('ws.rail.conn_none')}</span></div>}
          {!conn.rows.some(r => r.kind === 'model') ? <button type="button" className="srl-bt" data-testid="srail-connect" onClick={() => app.setState({ tab: 'models', menu: null })}>{tr('ws.rail.conn_connect')}</button> : null}
        </Sec>
        <Sec id="out" title={tr('ws.rail.sec_out')} n={out.total} fold={pref.fold} onFold={onFold}>
          {out.total ? out.shown.map((o, i) => (
            <button key={i} type="button" className="srl-l srl-lk" data-testid={'srail-out-' + i} onClick={() => app.agentOpenOutput(o.open)}><G n={o.kind === 'views' ? 'views' : 'doc'} s={14} /><span>{o.title}</span>{o.at ? <small>{new Date(o.at).toTimeString().slice(0, 5)}</small> : null}</button>
          )) : <div className="srl-l srl-mu"><span>{tr('ws.rail.out_none')}</span></div>}
          {out.more || more ? <button type="button" className="srl-lnk" data-testid="srail-out-more" onClick={() => setMore(m => !m)}>{more ? tr('ws.rail.out_less') : tr('ws.rail.out_more', { n: out.more })}</button> : null}
        </Sec>
        <Sec id="chg" title={tr('ws.rail.sec_chg')} n={chg.length} fold={pref.fold} onFold={onFold}>
          {chg.length ? chg.map(c => (
            <div key={c.id + c.t} className="srl-chg" data-testid={'srail-chg-' + c.id} data-state={c.state}>
              <b>{c.title}</b>
              <div className="srl-meta"><span>{tr('ws.rail.chg_edits', { n: c.edits })}</span>{delta(c) ? <span className={c.finishDelta > 0 ? 'dn' : 'up'}>{tr('ws.rail.chg_finish', { d: delta(c) })}</span> : null}<span className={c.warnings ? 'wn' : 'ok'}>{c.warnings ? tr('ws.rail.chg_warn', { n: c.warnings }) : tr('ws.rail.chg_ok')}</span></div>
              <div className="srl-act">
                <span className={'srl-st ' + c.state}>{tr('ws.rail.c_' + c.state)}</span><span className="srl-sp" />
                {c.state === 'pending' || c.state === 'plan' ? <button type="button" className="srl-bt" data-testid={'srail-review-' + c.id} onClick={() => app.setState({ tab: 'agent', menu: null })}>{tr('ws.rail.review')}</button> : null}
                {c.state === 'pending' ? <>
                  <button type="button" className="srl-bt" data-testid={'srail-reject-' + c.id} onClick={() => app.agentDecide(c.t, false)}>{tr('ws.rail.reject')}</button>
                  <button type="button" className="srl-bt p" data-testid={'srail-accept-' + c.id} onClick={() => app.agentDecide(c.t, true)}>{tr('ws.rail.accept')}</button>
                </> : null}
                {c.undo ? <button type="button" className="srl-bt" data-testid={'srail-undo-' + c.id} onClick={() => app.undo()}>{tr('ws.rail.undo')}</button> : null}
              </div>
            </div>
          )) : <div className="srl-l srl-mu"><span>{tr('ws.rail.chg_none')}</span></div>}
        </Sec>
        <Sec id="tasks" title={tr('ws.rail.sec_tasks')} n={tr('ws.rail.tasks_n', { run: tk.rows.length, fin: tk.finished })} fold={pref.fold} onFold={onFold}>
          {tk.rows.length ? tk.rows.map(j => (
            <div key={j.id} className="srl-bg" data-testid={'srail-task-' + j.id}><i className="srl-spin" aria-hidden="true" /><span>{jobLabel(j)}</span><small>{ageText(j.age)}</small>
              {j.stop ? <button type="button" className="srl-bt" data-testid={'srail-stop-' + j.id} disabled={j.stopping} onClick={() => stop(j)}>{j.stopping ? tr('ws.rail.stopping') : tr('ws.rail.stop')}</button> : null}</div>
          )) : <div className="srl-l srl-mu"><span>{tr('ws.rail.tasks_none')}</span></div>}
          {tk.scope === 'all' ? <div className="srl-l srl-mu" data-testid="srail-tasks-all"><span>{tr('ws.rail.tasks_all')}</span></div> : null}
          {tk.finished ? <button type="button" className="srl-lnk" data-testid="srail-finished" onClick={() => app.wsOpen('U11')}>{tr('ws.rail.finished', { n: tk.finished })}</button> : null}
        </Sec>
      </div>
      {cc.pending ? <span className="srl-sr" role="status">{tr('ws.rail.row_pending', { n: cc.pending })}</span> : null}
    </aside>
  );
  const all = mode === 'overlay' ? <><div className="srl-scrim" data-testid="srail-scrim" title={tr('ws.rail.close_scrim')} onClick={close} />{body}</> : body;
  return slot ? createPortal(all, slot) : all;
}
