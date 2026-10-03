// Context inspector (U04): follows the selection. Properties with inline quick edits (each one api.commit: one undo step with the toast),
// Why? trace, Notes, Agent (last proposal + composer), resource Loading. InspectorBody is the content (also the floating window
// U04Window); InspectorPanel is the docked panel with pin, detach, fold and the icon column.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { G } from './glyphs.jsx';
import { usePanels, selectedIds, criticalIds, overloadDays } from './adapter.js';
import { activityFacts, whyFacts } from './inspectorFeed.js';
import { problemCounts } from './problemsFeed.js';
import * as I from '../logic/inspector.js';
import * as H from '../logic/histogram.js';
import { INSP_TABS, INSP_W } from '../logic/panels.js';

const TAB_ICON = { props: 'rows', why: 'help', notes: 'plan', agent: 'automation', loading: 'resources' };
const TAB_KEY = { props: 'ws.insp.tab_props', why: 'ws.insp.tab_why', notes: 'ws.insp.tab_notes', agent: 'ws.insp.tab_agent', loading: 'ws.insp.tab_loading' };
const pad = (n) => String(n).padStart(2, '0');
export const stamp = (ms) => { const d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };

// One editable field: commits on blur / Enter, Esc puts the old value back; a refused value shows its reason and changes nothing.
function Edit({ app, id, field, value, label, type = 'text', suffix, testid, options }) {
  const [err, setErr] = useState('');
  const api = app.wsApi();
  const commit = (raw, el) => {
    const r = I.editActivity(app.project, id, field, raw);
    if (!r.ok) { setErr(tr('ws.insp.err_' + r.error)); return; }
    setErr('');
    if (r.same) return;
    const res = api.commit(r.project, r.label);
    if (!res.ok) { setErr(res.error || tr('ws.insp.err_commit')); if (el) el.value = value; }
  };
  return (
    <label className={'ws-ins-f' + (err ? ' bad' : '')}>
      <span className="k">{label}</span>
      <span className="v">
        {options ? (
          <select value={value} data-testid={testid} onChange={e => commit(e.target.value, e.target)}>{options.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}</select>
        ) : (
          <input key={id + ':' + value} type={type === 'number' ? 'text' : type} inputMode={type === 'number' ? 'numeric' : undefined} defaultValue={value} data-testid={testid} aria-invalid={err ? 'true' : undefined}
            onBlur={e => commit(e.target.value, e.target)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { e.currentTarget.value = value; setErr(''); e.currentTarget.blur(); } }} />
        )}
        {suffix ? <small>{suffix}</small> : null}
      </span>
      {err ? <em role="alert" className="err">{err}</em> : null}
    </label>
  );
}

function Props({ app, id }) {
  const f = activityFacts(app, id), p = app.project;
  if (!f) return <div className="ws-ins-empty">{tr('ws.insp.gone')}</div>;
  const a = f.a, unit = app.unit(), links = I.linkRows(p, id), calOpts = Object.values(p.calendars || {}).map(c => ({ v: c.id, l: c.name || c.id }));
  const used = Object.keys(a.req || {}), free = (p.resources || []).filter(r => !used.includes(r.id));
  const api = app.wsApi();
  return (
    <div className="ws-ins-props" data-testid="insp-props" data-source={f.source}>
      <div className="ws-ins-id"><b>{a.id}</b>{f.critical ? <span className="chip crit">{tr('ws.insp.critical')}</span> : null}{a.dur === 0 ? <span className="chip">{tr('ws.insp.milestone')}</span> : null}{a.wbs ? <span className="chip wbs" title={a.wbs}>{a.wbs}</span> : null}</div>
      <Edit app={app} id={id} field="name" value={a.name} label={tr('ws.insp.name')} testid="insp-name" />
      <Edit app={app} id={id} field="dur" value={String(a.dur)} label={tr('ws.insp.duration')} type="number" suffix={unit} testid="insp-dur" />
      {calOpts.length > 1 ? <Edit app={app} id={id} field="cal" value={a.cal || p.defaultCal} label={tr('ws.insp.calendar')} options={calOpts} testid="insp-cal" /> : <div className="ws-ins-f"><span className="k">{tr('ws.insp.calendar')}</span><span className="v ro">{(p.calendars[a.cal || p.defaultCal] || {}).name || ''}</span></div>}
      <div className="ws-ins-grid">
        <div><span className="k">{tr('ws.insp.start')}</span><span className="v ro" data-testid="insp-start">{f.start}</span></div>
        <div><span className="k">{tr('ws.insp.finish')}</span><span className="v ro" data-testid="insp-finish">{f.finish}</span></div>
        <div><span className="k">{tr('ws.insp.tf')}</span><span className={'v ro' + (f.critical ? ' crit' : '')} data-testid="insp-tf">{f.tf}</span></div>
        {f.rc ? <div><span className="k">{tr('ws.insp.rcf')}</span><span className="v ro">{f.rc}</span></div> : null}
      </div>
      <div className="ws-ins-h">{tr('ws.insp.resources')}</div>
      {used.map(rid => { const r = (p.resources || []).find(x => x.id === rid); return <Edit key={rid} app={app} id={id} field={'req:' + rid} value={String(a.req[rid])} label={(r ? r.name : rid) + ' (' + rid + ')'} type="number" suffix={r ? '/ ' + r.cap : ''} testid={'insp-req-' + rid} />; })}
      {free.length ? (
        <label className="ws-ins-f"><span className="k">{tr('ws.insp.add_resource')}</span>
          <span className="v"><select value="" data-testid="insp-add-res" onChange={e => { const r = I.editActivity(p, id, 'req:' + e.target.value, '1'); if (r.ok && !r.same) api.commit(r.project, r.label); }}><option value="">{'—'}</option>{free.map(r => <option key={r.id} value={r.id}>{r.name} ({r.id})</option>)}</select></span></label>
      ) : null}
      {!used.length ? <div className="ws-ins-note">{tr('ws.insp.no_resources')}</div> : null}
      <div className="ws-ins-h">{tr('ws.insp.links')}</div>
      <div className="ws-ins-links" data-testid="insp-links">
        {links.preds.map(l => (
          <div className="lk" key={'p' + l.idx}>
            <button type="button" className="aid" onClick={() => api.select([l.id])} title={l.name}>{l.id}</button><span className="ty">{l.type}</span><span className="nm">{l.name}</span>
            <Edit app={app} id={id} field={'lag:' + l.idx} value={String(l.lag)} label={tr('ws.insp.lag')} type="number" suffix={unit} testid={'insp-lag-' + l.idx} />
          </div>
        ))}
        {!links.preds.length ? <div className="ws-ins-note">{tr('ws.insp.no_preds')}</div> : null}
        {links.succs.length ? <div className="succ"><span className="k">{tr('ws.insp.successors')}</span> {links.succs.map(l => <button type="button" key={l.id} className="aid" title={l.name + ' (' + l.type + (l.lag ? (l.lag > 0 ? '+' : '') + l.lag : '') + ')'} onClick={() => api.select([l.id])}>{l.id}</button>)}</div> : null}
      </div>
      {app.wsFeature('F01') ? <button type="button" className="btn sm" data-testid="insp-open-f01" onClick={() => app.wsOpen('F01', { id })}>{tr('ws.insp.full_properties')}</button> : null}
    </div>
  );
}

function Why({ app, id }) {
  const f = activityFacts(app, id), w = whyFacts(app, id);
  const t = I.whyTrace({ project: app.project, id, driving: w.driving, wait: w.wait, critical: !!(f && f.critical) });
  const api = app.wsApi();
  if (!t) return <div className="ws-ins-empty">{tr('ws.insp.gone')}</div>;
  return (
    <div className="ws-ins-why" data-testid="insp-why">
      <div className="ws-ins-h">{tr('ws.insp.driving')}</div>
      {t.driving.length ? t.driving.map(d => <button type="button" key={d.id} className="row" onClick={() => api.select([d.id])}><b className="aid">{d.id}</b> {d.name}</button>) : <div className="ws-ins-note">{tr('ws.insp.no_driver')}</div>}
      <div className="ws-ins-h">{tr('ws.insp.constraint')}</div>
      {t.constraints.length ? t.constraints.map((c, i) => <div className="row" key={i}>{c.type}{c.day != null ? ' · ' + app.fmtDate(c.day) : ''}</div>) : <div className="ws-ins-note">{tr('ws.insp.no_constraint')}</div>}
      <div className="ws-ins-h">{tr('ws.insp.resource_wait')}</div>
      {t.wait ? <button type="button" className="row" onClick={() => api.select([t.wait.by])}>{tr('ws.insp.waited', { by: t.wait.by + (t.wait.byName ? ' ' + t.wait.byName : ''), res: t.wait.res, d: t.wait.days == null ? '?' : t.wait.days })}</button> : <div className="ws-ins-note">{tr('ws.insp.no_wait')}</div>}
      <div className="ws-ins-note">{w.source === 'grid-spider' ? tr('ws.insp.why_grid_spider') : tr('ws.insp.why_grid')}</div>
    </div>
  );
}

export function Chips({ text, project, onPick }) {
  return <>{I.mentions(text, project).map((m, i) => (m.t === 'text' ? <span key={i}>{m.v}</span> : m.id ? <button type="button" key={i} className="mention" onClick={() => onPick(m.id)}>#{m.v}</button> : <span key={i} className="mention off">#{m.v}</span>))}</>;
}

function Notes({ app, id }) {
  const api = app.wsApi(), ext = api.ext('U04'), list = I.notesOf(ext, id), [text, setText] = useState('');
  const add = () => { const next = I.addNote(ext, id, text); if (!next) return; api.setExt('U04', next, 'Note on ' + id); setText(''); };
  return (
    <div className="ws-ins-notes" data-testid="insp-notes">
      <textarea value={text} onChange={e => setText(e.target.value)} placeholder={tr('ws.insp.note_ph')} aria-label={tr('ws.insp.note_ph')} data-testid="insp-note-input" maxLength={I.MAX_NOTE}
        onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); } }} />
      <button type="button" className="btn sm primary" disabled={!text.trim()} data-testid="insp-note-add" onClick={add}>{tr('ws.insp.note_add')}</button>
      {list.map(n => (
        <div className="note" key={n.id} data-testid="insp-note"><div className="meta"><time>{stamp(n.at)}</time><button type="button" className="ib" aria-label={tr('ws.insp.note_del')} title={tr('ws.insp.note_del')} onClick={() => api.setExt('U04', I.removeNote(ext, id, n.id), 'Note removed')}><G n="close" s={12} /></button></div><div className="tx"><Chips text={n.text} project={app.project} onPick={(x) => api.select([x])} /></div></div>
      ))}
      {!list.length ? <div className="ws-ins-note">{tr('ws.insp.no_notes')}</div> : null}
    </div>
  );
}

function AgentMini({ app }) {
  const ag = app.state.agent || { msgs: [] }, [text, setText] = useState('');
  const last = [...ag.msgs].reverse().find(m => m.role === 'agent'), prop = last && last.proposal;
  const send = () => { const t = text.trim(); if (!t || ag.busy) return; setText(''); app.agentSend(t); };
  return (
    <div className="ws-ins-agent" data-testid="insp-agent">
      {last ? <div className="reply">{String(last.text || '').slice(0, 600)}</div> : <div className="ws-ins-note">{tr('ws.insp.agent_none')}</div>}
      {prop ? (
        <div className={'prop ' + prop.status} data-testid="insp-proposal">
          <b>{prop.summary}</b>
          {prop.impact ? <div className="imp">{typeof prop.impact === 'string' ? prop.impact : (prop.impact.text || '')}</div> : null}
          {prop.status === 'pending' ? (
            <div className="acts"><button type="button" className="btn sm primary" data-testid="insp-accept" onClick={() => app.agentDecide(last.t, true)}>{tr('ws.insp.accept')}</button><button type="button" className="btn sm" data-testid="insp-reject" onClick={() => app.agentDecide(last.t, false)}>{tr('ws.insp.reject')}</button></div>
          ) : <div className="st">{tr('ws.insp.' + prop.status)}</div>}
        </div>
      ) : null}
      <div className="comp"><input value={text} onChange={e => setText(e.target.value)} placeholder={tr('ws.insp.agent_ph')} aria-label={tr('ws.insp.agent_ph')} data-testid="insp-agent-input" onKeyDown={e => { if (e.key === 'Enter') send(); }} disabled={!!ag.busy} /><button type="button" className="btn sm primary" data-testid="insp-agent-send" onClick={send} disabled={!text.trim() || !!ag.busy}>{tr('ws.insp.send')}</button></div>
    </div>
  );
}

// Histogram of one resource: bars per day, the limit line, the days the selected activity is working outlined.
export function Histogram({ series, cap, color, mark, width = 280, height = 96, testid }) {
  const g = useMemo(() => H.histogramGeometry(series, cap, width, height), [series, cap, width, height]);
  return (
    <svg className="ws-hist" viewBox={'0 0 ' + width + ' ' + height} width="100%" height={height} role="img" data-testid={testid} aria-label={tr('ws.insp.hist_aria', { cap })}>
      {g.bars.map(b => <rect key={b.t} x={b.x} y={b.y} width={b.w} height={b.h} fill={b.over ? '#D9482B' : color || '#2F5347'} opacity={mark && !mark.has(b.t) ? 0.35 : 1}><title>{'day ' + b.t + ': ' + b.u}</title></rect>)}
      <line x1="0" x2={width} y1={g.capY} y2={g.capY} stroke="#16261F" strokeDasharray="4 3" strokeWidth="1.2" />
      <text x={width - 2} y={Math.max(9, g.capY - 3)} textAnchor="end" fontSize="9" fill="#16261F">{tr('ws.insp.limit', { cap })}</text>
    </svg>
  );
}

function Loading({ app, id }) {
  const a = app.project.activities.find(x => x.id === id), dd = app.displayData();
  const rids = Object.keys((a && a.req) || {}), [sel, setSel] = useState(null);
  const rid = rids.includes(sel) ? sel : rids[0];
  if (!a || !dd) return <div className="ws-ins-empty">{tr('ws.insp.gone')}</div>;
  if (!rid) return <div className="ws-ins-note" data-testid="insp-loading">{tr('ws.insp.no_resources')}</div>;
  const row = H.resourceLoad(app.project, dd.usage, dd.makespan).find(r => r.id === rid);
  const mark = new Set(app.occupied(a, dd.S[id] === undefined ? 0 : dd.S[id]));
  return (
    <div className="ws-ins-loading" data-testid="insp-loading">
      <div className="seg">{rids.map(r => <button type="button" key={r} className={'pill' + (r === rid ? ' on' : '')} data-testid={'insp-load-' + r} onClick={() => setSel(r)}>{r}</button>)}</div>
      <Histogram series={row.series} cap={row.cap} color={row.color} mark={mark} testid="insp-hist" />
      <div className="ws-ins-note" data-testid="insp-load-note">{tr('ws.insp.load_note', { name: row.name, peak: row.peak, cap: row.cap, over: row.over })}</div>
    </div>
  );
}

function Empty({ app }) {
  const P = usePanels(), p = app.project, over = overloadDays(app), pc = problemCounts(app), crit = criticalIds(app);
  const steps = I.nextSteps({ over, problems: pc.error + pc.warn, critical: crit.size, selected: 0 });
  const act = {
    select: () => P.patch('nav', { open: true, folded: false }),
    level: () => (app.spiderOn() ? app.spiderLevelRun({}) : app.runLevel(false)),
    problems: () => P.patch('bottom', { open: true, tab: 'problems' }),
    critical: () => app.showInGantt([...crit], tr('ws.insp.critical')),
  };
  return (
    <div className="ws-ins-emptyst" data-testid="insp-empty">
      <div className="sum"><b>{p ? p.name : ''}</b><span>{tr('ws.insp.sum', { n: p ? p.activities.length : 0, crit: crit.size })}</span></div>
      <div className="ws-ins-h">{tr('ws.insp.next')}</div>
      {steps.map(s => <button type="button" className="row" key={s.key} data-testid={'insp-step-' + s.key} onClick={act[s.key]}>{tr('ws.insp.step_' + s.key, { n: s.n })}</button>)}
    </div>
  );
}

// An edit, an Undo or an Accept clears the selection (the app starts afresh after a change); while the inspector is open the
// selection survives them, so you can keep editing the same activity. Deselecting by hand (no edit) still empties it.
function useKeepSelection(app) {
  const prev = useRef({ ids: [], rev: app.state.editRev });
  useEffect(() => {
    const ids = selectedIds(app), rev = app.state.editRev, p = prev.current;
    if (ids.length) prev.current = { ids, rev };
    else if (rev !== p.rev && p.ids.length) { prev.current = { ids: p.ids, rev }; if (p.ids.every(x => app.project.activities.some(a => a.id === x))) app.wsApi().select(p.ids); }
    else prev.current = { ids: [], rev };
  });
}

export function InspectorBody({ app, tab, shownId }) {
  useKeepSelection(app);
  if (tab === 'agent') return <AgentMini app={app} />; // the agent thread needs no selected activity
  const ids = selectedIds(app), id = shownId || ids[0] || null;
  if (ids.length > 1 && !shownId) return <div className="ws-ins-multi" data-testid="insp-multi"><b>{tr('ws.insp.many', { n: ids.length })}</b>{ids.slice(0, 40).map(x => { const a = app.project.activities.find(y => y.id === x); return <button type="button" className="row" key={x} onClick={() => app.wsApi().select([x])}><b className="aid">{x}</b> {a ? a.name : ''}</button>; })}</div>;
  if (!id || !app.project || !app.project.activities.some(a => a.id === id)) return <Empty app={app} />;
  if (tab === 'why') return <Why app={app} id={id} />;
  if (tab === 'notes') return <Notes app={app} id={id} />;
  if (tab === 'loading') return <Loading app={app} id={id} />;
  return <Props app={app} id={id} />;
}

export default function InspectorPanel({ app }) {
  const P = usePanels(), st = P.get('insp'), view = app.state.tab, mem = P.view('insp', view);
  const tab = INSP_TABS.includes(mem.tab) ? mem.tab : 'props', w = Math.max(INSP_W[0], Math.min(INSP_W[1], mem.w || st.w));
  const [live, setLive] = useState(null), startX = useRef(0);
  const ids = selectedIds(app), shown = st.pinned && st.pinId ? st.pinId : ids[0] || null;
  if (!st.open) return null;
  if (st.folded) {
    return (
      <button type="button" className="rail-stub ws-insp-strip" data-testid="insp-strip" title={tr('ws.insp.unfold')} aria-label={tr('ws.insp.unfold')} onClick={() => P.patch('insp', { folded: false })} style={{ width: 28 }}>
        <span>{'‹'}</span><span className="rail-stub-lbl">{tr('ws.insp.title').toUpperCase() + (shown ? ' · ' + shown : '')}</span>
      </button>
    );
  }
  const split = (e) => {
    e.preventDefault(); startX.current = e.clientX; const base = w; let cur = w;
    const mv = (ev) => { cur = Math.max(INSP_W[0], Math.min(INSP_W[1], base - (ev.clientX - startX.current))); setLive(cur); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setLive(null); P.patchView('insp', view, { tab, w: cur }); P.patch('insp', { w: cur }); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const detach = () => { P.patch('insp', { open: false }); app.wsOpen('U04'); };
  const pin = () => P.patch('insp', st.pinned ? { pinned: false, pinId: '' } : { pinned: true, pinId: shown || '' });
  return (
    <aside className="ws-insp" style={{ width: live || w }} data-testid="insp-panel" aria-label={tr('ws.insp.title')} data-tab={tab}>
      <div className="ws-insp-split" onPointerDown={split} role="separator" aria-orientation="vertical" aria-label={tr('ws.insp.resize')} data-testid="insp-split" />
      <div className="ws-insp-main">
        <div className="ws-pan-hd">
          <span className="ttl">{tr(TAB_KEY[tab])}{shown ? ' · ' + shown : ''}</span>
          <button type="button" className={'ib' + (st.pinned ? ' on' : '')} title={tr('ws.insp.pin')} aria-label={tr('ws.insp.pin')} aria-pressed={st.pinned ? 'true' : 'false'} data-testid="insp-pin" onClick={pin}><G n="pin" s={14} /></button>
          <button type="button" className="ib" title={tr('ws.insp.detach')} aria-label={tr('ws.insp.detach')} data-testid="insp-detach" onClick={detach}><G n="float" s={14} /></button>
          <button type="button" className="ib" title={tr('ws.insp.fold')} aria-label={tr('ws.insp.fold')} data-testid="insp-fold" onClick={() => P.patch('insp', { folded: true })}><G n="right" s={14} /></button>
          <button type="button" className="ib" title={tr('ws.nav.close')} aria-label={tr('ws.nav.close')} data-testid="insp-close" onClick={() => P.patch('insp', { open: false })}><G n="close" s={14} /></button>
        </div>
        <div className="ws-insp-body"><InspectorBody app={app} tab={tab} shownId={st.pinned && st.pinId ? st.pinId : null} /></div>
      </div>
      <div className="ws-insp-icons" role="tablist" aria-orientation="vertical">
        {INSP_TABS.map((k, i) => <button type="button" key={k} role="tab" className={'ib' + (tab === k ? ' on' : '')} aria-selected={tab === k ? 'true' : 'false'} title={tr(TAB_KEY[k])} aria-label={tr(TAB_KEY[k])} data-testid={'insp-tab-' + k} onClick={() => P.patchView('insp', view, { tab: k })}><G n={TAB_ICON[k]} s={15} /></button>)}
      </div>
    </aside>
  );
}
