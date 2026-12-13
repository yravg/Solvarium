import React, { useEffect, useMemo, useRef, useState } from 'react'; // Simple mode stage 2 (owner 13-Dec-2026): board E on the open project. Cards from the schedule (workspace/logic/simpleData.js), the chat is Skedy's thread, Run recalculates on copies and the project changes only on Apply (realRun.js)
import { useSimpleKey } from '../../../workspace/shell/SimpleSwitch.jsx';
import { Board, RealView } from './SimpleSample.jsx';
import { StatusBar } from '../../../workspace/ShellChrome.jsx';
import { boardData } from '../../../workspace/logic/simpleData.js';
import { runHealth } from '../../../agent/dcma.js';
import { realRun } from './realRun.js';
import { tr, addStrings } from '../../../i18n/index.js';
import simpleStrings from '../../../i18n/ws/simple.js';
import plStrings from '../../../i18n/ws/pipeline.js';

addStrings(simpleStrings); addStrings(plStrings);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nameOf = (app, v) => { const c = app._custom, st = app.state; if (c && c.proj) return c.proj.name || c.proj.code; if (st.datasetKey === 'custom' && st.customName) return String(st.customName).replace(/\.[^.]*$/, ''); return v.switchLabel; }; // the project's own name, without the switcher's glyph and file kind
const chatOf = (msgs, busy) => [...(msgs || []).map(m => [m.role === 'user' ? 'u' : 'a', esc(m.text).replace(/\n/g, '<br>')]), ...(busy ? [['a', esc(tr('ws.simple.thinking'))]] : [])];

function useBoardData(app, v) {
  const p = app.project, c0 = app.baseline, lev = app.leveled;
  return useMemo(() => {
    if (!p || !(p.activities || []).length) return null;
    const cpm = c0 && c0.ok && c0.S && c0.TF && c0.makespanWd != null ? c0 : app.E.solveCPM(p); // the day grid (a Spider profile CPM has another shape)
    let health = [];
    try { health = runHealth(p, cpm, app.activeScheme ? app.activeScheme() : undefined, app.healthOpts ? app.healthOpts() : undefined) || []; } catch { health = []; }
    const meta = app._custom && app._custom.meta;
    return boardData({ project: p, cpm, health, startISO: app.state.startDate, name: nameOf(app, v), meta, levelled: !!(lev && lev.ok) }, tr);
  }, [p, c0, lev, app.state.startDate, nameOf(app, v)]);
}

export default function SimpleReal({ app, v }) {
  useSimpleKey(app);
  const [slot, setSlotRaw] = useState(null);
  const setSlot = (s) => setSlotRaw(q => (q && s && q.kind === s.kind && Math.abs(q.x - s.x) < 1 && Math.abs(q.y - s.y) < 1 && Math.abs(q.w - s.w) < 1 && Math.abs(q.h - s.h) < 1) || (!q && !s) ? q : s);
  const api = useRef(null), data = useBoardData(app, v), dref = useRef(data);
  dref.current = data;
  const run = useMemo(() => realRun(app, tr, (st) => { if (api.current) api.current.setRun(st); }), [app]);
  const key = typeof app.wsProjectKey === 'function' ? app.wsProjectKey() : '';
  const real = useMemo(() => ({
    storeKey: 'solvarium.simple.real.v1:' + (key || 'open'),
    data: () => dref.current,
    ask: (q) => app.agentSend(q),
    note: (text) => app.agentPush({ role: 'agent', text, chips: [], refs: [], mode: 'rules' }),
    ...run,
    run: () => run.run(),
    openSample: () => app.simpleSampleOpen(),
    leave: () => app.simpleProjects(),
    rename: () => {},
  }), [app, run, key]);
  useEffect(() => { if (api.current && data) api.current.setData(data); }, [data]);
  useEffect(() => { if (api.current) api.current.setChat(chatOf(v.agMsgs, v.agBusy)); }, [v.agMsgs, v.agBusy]);
  const cmp = app.state.simple && app.state.simple.compare;
  useEffect(() => { if (cmp && app._simpleLevel) run.fromChat(cmp); }, [cmp]);
  if (!data) return <div className="sme-shell" data-testid="simple-real-empty"><div className="sme-main" /><div className="sme-status"><StatusBar app={app} v={v} /></div></div>;
  return (
    <div className="sme-shell" data-testid="simple-real">
      <div className="sme-main">
        <Board key={key} app={app} onSlot={setSlot} real={real} onApi={(x) => { api.current = x; if (x) { x.setChat(chatOf(v.agMsgs, v.agBusy)); const st = run.state(); if (st) x.setRun(st); } }} />
        {slot ? <RealView app={app} v={v} slot={slot} /> : null}
      </div>
      <div className="sme-status"><StatusBar app={app} v={v} /></div>
    </div>
  );
}
