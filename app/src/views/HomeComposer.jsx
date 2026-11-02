// Home composer (docs/requirements/home-tab.prd.md HOM-010 to 014, HOM-062; canvas boards HM01, HM05): a plain text box, then Attach,
// the schedule chip, the read-only Skedy status chip, the hint and Send. Send is the Assist path itself (v.onAgentSend: one chat session,
// args through normalizeArgs then resolveEditIntent inside it), so a question sent here sits in the Assist thread with the same reply.
// Rules (send key, Send state, chip label, schedule list, accepted) live in workspace/logic/homeComposer.js; this view only renders.
import React from 'react';
import { ACCEPT } from '../workspace/logic/homeDrop.js'; // the upload guard's extensions, .sprj included (HOM-021)
import { tr } from '../i18n/index.js';
import { G } from '../workspace/shell/glyphs.jsx';
import * as C from '../workspace/logic/homeComposer.js';
import { latestCutoff } from '../projects/store.js';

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
            <button key={r.id} type="button" role="option" aria-selected={!r.all && r.name === name} className={r.all ? 'home-cmp-all' : undefined}
              data-testid={'home-cmp-sched-' + r.id} onClick={() => pick(r)}>{r.all ? tr('ws.home.cmp_all') : r.name}</button>))}
        </span>) : null}
    </span>
  );
}

export default function HomeComposer({ app, v, top }) { // top: what Home shows above the text box (views/HomeImport.jsx, HOM-023, 060, 080)
  const name = app.projActive && app.projActive() && app.project ? String(app.project.name || '') : ''; // the open schedule, as the context line reads it
  const [text, setText] = React.useState('');
  const [sent, setSent] = React.useState(null); // null: nothing to say; true: sent; false: not taken, the text stays
  const fileRef = React.useRef(null);
  const busy = !!v.agBusy, live = C.canSend(text, busy);
  const chip = C.statusChip(v.agChat);
  const send = () => {
    if (!C.canSend(text, busy) || !v.onAgentSend) return;
    const t = text.trim(), before = app.state.agent.msgs, from = before.length;
    const fail = () => setSent(false); // HOM-062: the typed text stays
    Promise.resolve(v.onAgentSend(t)).catch(fail);
    app.setState(s => s, () => { // after React commits the user message agentSend pushed
      if (C.accepted(before, app.state.agent.msgs, from, t)) { setText(''); setSent(true); } else fail();
    });
  };
  const onKey = (e) => {
    if (C.sendKey({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent && e.nativeEvent.isComposing }) !== 'send') return;
    e.preventDefault(); send();
  };
  const toAssist = () => app.setState({ tab: 'agent', menu: null });
  return (
    <div className="home-cmp-wrap">
      <div className="home-cmp" data-testid="home-composer">
        {top}
        <textarea className="home-cmp-tx" aria-label={tr('ws.home.cmp_label')} placeholder={tr(name ? 'ws.home.cmp_ph' : 'ws.home.cmp_ph_none')}
          data-testid="home-cmp-text" value={text} onChange={e => { setText(e.target.value); setSent(null); }} onKeyDown={onKey} />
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
          <button type="button" className="home-cmp-send" disabled={!live} data-testid="home-cmp-send" onClick={send}>{tr('ws.home.cmp_send')}</button>
        </div>
      </div>
      <p className="home-cmp-note" aria-live="polite" data-testid="home-cmp-note">
        {busy ? tr('ws.home.cmp_working') : sent !== null ? <>
          <span>{tr(sent ? 'ws.home.cmp_sent' : 'ws.home.cmp_not_sent')}</span>
          <button type="button" className="home-link" data-testid="home-cmp-open-assist" onClick={toAssist}>{tr('ws.home.cmp_open_assist')}</button>
        </> : null}
      </p>
    </div>
  );
}
