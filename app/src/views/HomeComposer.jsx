// Home composer (docs/requirements/home-tab.prd.md HOM-010 to 014, HOM-062; canvas boards HM01, HM05): a plain text box, then Attach,
// the schedule chip, the read-only Skedy status chip, the hint and Send. Send is the Assist path itself (v.onAgentSend: one chat session,
// args through normalizeArgs then resolveEditIntent inside it), so a question sent here sits in the Assist thread with the same reply.
// Rules (send key, Send or Stop, turn outcome, the Retry rule, chip label, schedule list, accepted) live in workspace/logic/homeComposer.js; this view only renders.
import React from 'react';
import { ACCEPT } from '../workspace/logic/homeDrop.js'; // the upload guard's extensions, .sprj included (HOM-021)
import { tr, addStrings } from '../i18n/index.js';
import { replyOpens } from '../workspace/logic/homePane.js';
import hub from '../i18n/ws/hub.js';
import { G } from '../workspace/shell/glyphs.jsx';
import * as C from '../workspace/logic/homeComposer.js';
import { latestCutoff } from '../projects/store.js';
import { bestEffort } from '../util/safe.js';

addStrings(hub);
// MOD-007: typing "/" lists the built-in commands (Q4 presets) and the enabled mods' commands; the list loads on demand
const ModSlash = React.lazy(() => import('./mods/ModSlots.jsx').then(m => ({ default: m.ModSlash })));

// home-hub HUB-024: the features Skedy's latest reply names, as Open chips; on Home wsOpen puts them in the work pane
function OpenChips({ app, from }) {
  const known = new Set((app.wsFeatures ? app.wsFeatures() : []).map(f => f.id));
  const chips = replyOpens(app.state.agent && app.state.agent.msgs, from, known);
  if (!chips.length) return null;
  return (
    <span className="home-opens" role="group" aria-label={tr('ws.hub.opens_label')} data-testid="home-opens">
      {chips.map(c => (
        <button key={c.feature} type="button" className="home-chip" data-testid={'home-open-' + c.feature} onClick={() => app.wsOpen(c.feature, c.props)}>
          {tr('ws.hub.open_chip', { name: app.wsFeatureName ? app.wsFeatureName(c.feature) : c.feature })}
        </button>))}
    </span>
  );
}

function ScheduleChip({ app, name }) {
  const [open, setOpen] = React.useState(false);
  const btn = React.useRef(null), list = React.useRef(null);
  const all = app.state.projRows || [];
  const rows = C.scheduleList(all.map(p => { const last = latestCutoff(p); return { id: p.id, name: p.name, activities: last ? last.activity_count : null, opened: Date.parse(p.updated_at || '') || 0 }; }));
  React.useEffect(() => { if (open && list.current) { const f = list.current.querySelector('button'); if (f) f.focus(); } }, [open]);
  const close = () => { setOpen(false); if (btn.current) btn.current.focus(); }; // Esc closes and keeps the choice (HOM-013)
  const pick = (r) => {
    setOpen(false);
    if (r.all) { app.setState({ tab: 'projects', menu: null }); return; }
    if (r.blank) { if (app.projCreateFrom) app.projCreateFrom('blank'); return; } // stays on Home: the next file dropped or attached is what Skedy reads
    const p = all.find(x => x.id === r.id), go = app.projRequestOpen || app.projGo;
    if (p && go) go(p);
  };
  return (
    <span className="home-cmp-sc" onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); close(); } }}>
      <button type="button" ref={btn} className="home-cmp-ch" aria-haspopup="listbox" aria-expanded={open} data-testid="home-cmp-schedule" onClick={() => setOpen(o => !o)}>
        <G n="folder" s={14} /><span className="home-cmp-nm">{name || tr('ws.home.cmp_sched_none')}</span><G n="chevd" s={14} cls="home-cmp-cv" />
      </button>
      {open ? (
        <span className="home-cmp-list" role="listbox" aria-label={tr('ws.home.cmp_sched_list')} ref={list}>
          {rows.map(r => (
            <button key={r.id} type="button" role="option" aria-selected={!r.all && r.name === name} className={r.all ? 'home-cmp-all' : r.blank ? 'home-cmp-blank' : undefined}
              data-testid={'home-cmp-sched-' + r.id} onClick={() => pick(r)}>{r.all ? tr('ws.home.cmp_all') : r.blank ? tr('ws.home.cmp_blank') : r.name}</button>))}
        </span>) : null}
    </span>
  );
}

export default function HomeComposer({ app, v, top, onSent }) { // top: what Home shows above the text box (views/HomeImport.jsx, HOM-023, 060, 080); onSent: Home shows the thread
  const name = app.projActive && app.projActive() && app.project ? String(app.project.name || '') : ''; // the open schedule, as the context line reads it
  const [text, setText] = React.useState('');
  const [outcome, setOutcome] = React.useState(null); // null, a key of C.NOTE, or failed / fallback (C.retryPrompt): what the line under the box says
  const turn = React.useRef(null), last = React.useRef(''), why = React.useRef(null), lastFrom = React.useRef(-1); // the question on its way ({ text, from }); the last one sent, for Retry; why the model failed
  const fileRef = React.useRef(null), slash = React.useRef(null);
  const busy = !!v.agBusy, ctl = C.sendControl(text, busy);
  const chip = C.statusChip(v.agChat);
  const send = (typed = text) => {
    if (!C.canSend(typed, busy) || !v.onAgentSend) return;
    const t = typed.trim(), before = app.state.agent.msgs, from = before.length;
    Promise.resolve(v.onAgentSend(t)).catch(bestEffort('Home send: a turn that threw reads as failed once it ends, with Retry (HOM-062)'));
    app.setState(s => s, () => { // after React commits the user message agentSend pushed
      if (!C.accepted(before, app.state.agent.msgs, from, t)) { setOutcome('not_sent'); return; } // HOM-062: the typed text stays
      setText(''); setOutcome('sent'); turn.current = { text: t, from }; last.current = t; lastFrom.current = from;
      if (onSent) onSent();
      settle(); // a turn that already ended (it threw at once) never shows busy
    });
  };
  const settle = () => { // HOM-014 / HOM-062: once the turn ends, read its outcome; stopped or failed brings the text back
    if (app.state.agent.busy || !turn.current) return;
    const { text: t, from } = turn.current, msgs = app.state.agent.msgs, out = C.turnOutcome(msgs, from, t);
    turn.current = null; why.current = C.failReason(msgs, from, t);
    if (out === 'failed' || out === 'stopped') setText(x => (x.trim() ? x : t)); // a fallback keeps the rules answer and clears the box
    setOutcome(out);
  };
  React.useEffect(settle, [busy]); // eslint-disable-line react-hooks/exhaustive-deps
  const onKey = (e) => {
    if (slash.current && slash.current.key(e)) return; // the / list takes Up, Down, Enter and Tab while it shows
    if (C.sendKey({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent && e.nativeEvent.isComposing }) !== 'send') return;
    e.preventDefault(); send();
  };
  const toAssist = () => app.setState({ tab: 'agent', menu: null });
  const rp = outcome && !C.NOTE[outcome] ? C.retryPrompt(outcome, why.current) : null; // the Retry rule, the same line as Assist
  return (
    <div className="home-cmp-wrap">
      <div className="home-cmp" data-testid="home-composer">
        {top}
        {text.startsWith('/') ? <div className="smod-slash-host"><React.Suspense fallback={null}>
          <ModSlash app={app} text={text} ctl={slash} onBuiltin={(t) => send(t)} onRan={() => { setText(''); setOutcome('sent'); }} />
        </React.Suspense></div> : null}
        <textarea className="home-cmp-tx" aria-label={tr('ws.home.cmp_label')} placeholder={tr(name ? 'ws.home.cmp_ph' : 'ws.home.cmp_ph_none')}
          data-testid="home-cmp-text" value={text} onChange={e => { setText(e.target.value); if (!busy) setOutcome(null); }} onKeyDown={onKey} />
        <div className="home-cmp-f">
          <button type="button" className="home-cmp-ib" aria-label={tr('ws.home.cmp_attach')} title={tr('ws.home.cmp_attach')} data-testid="home-cmp-attach"
            onClick={() => fileRef.current && fileRef.current.click()}><G n="attach" s={14} /></button>
          <input ref={fileRef} type="file" hidden accept={ACCEPT.join(',')} onChange={v.onAgAttach} data-testid="home-cmp-file" />
          <ScheduleChip app={app} name={name} />
          <button type="button" className="home-cmp-ch home-cmp-st" title={tr('ws.home.cmp_status_tip')} data-testid="home-cmp-status"
            onClick={() => (v.onAgOpenModels ? v.onAgOpenModels() : app.setState({ tab: 'models' }))}>
            <i className="home-cmp-dot" aria-hidden="true" />{tr(chip.key, chip.vals)}
          </button>
          <span className="home-cmp-hint">{tr('ws.home.cmp_hint')}</span>
          <button type="button" className="home-cmp-send" disabled={ctl.disabled} data-testid={ctl.mode === 'stop' ? 'home-cmp-stop' : 'home-cmp-send'}
            onClick={() => (ctl.mode === 'stop' ? v.onAgentStop && v.onAgentStop() : send())}>{tr(ctl.mode === 'stop' ? 'ws.home.cmp_stop' : 'ws.home.cmp_send')}</button>
        </div>
      </div>
      <p className="home-cmp-note" aria-live="polite" data-testid="home-cmp-note">
        {busy ? tr('ws.home.cmp_working') : outcome ? <>
          {rp ? <span>{tr(rp.textKey, { ...rp.vals, reason: rp.reasonKey ? tr(rp.reasonKey) : '' })}</span> : <span>{tr(C.NOTE[outcome])}</span>}
          {rp && rp.action ? <button type="button" className="home-link" data-testid={rp.action === 'retry_model' ? 'home-cmp-retry-model' : 'home-cmp-retry'} onClick={() => send(last.current)}>{tr(rp.buttonKey)}</button> : null}
          <button type="button" className="home-link" data-testid="home-cmp-open-assist" onClick={toAssist}>{tr('ws.home.cmp_open_assist')}</button>
          {lastFrom.current >= 0 ? <OpenChips app={app} from={lastFrom.current} /> : null}
        </> : null}
      </p>
    </div>
  );
}
