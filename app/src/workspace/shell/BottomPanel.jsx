// Bottom panel (U05): Calculation report, Problems, Undo and logbook, Resources, EVA, Console and Notes in one tabbed dock under the
// main view. Ctrl+J toggles it, the top edge drags (snapping to 25 / 50 / 75 percent), tabs carry error and warning badges, the open
// tab and the height are remembered per main view. BottomBody is the content (also the floating window U05Window).
import React, { useEffect, useRef, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { G } from './glyphs.jsx';
import { usePanels, selectedIds, criticalIds, overloadDays, projectKey } from './adapter.js';
import { problemsOf } from './problemsFeed.js';
import { activityFacts } from './inspectorFeed.js';
import { Histogram, Chips, stamp } from './InspectorPanel.jsx';
import { BOTTOM_KEYS } from './keys.js';
import { BOTTOM_TABS, BOTTOM_MIN, SNAPS, snapBottom } from '../logic/panels.js';
import * as RP from '../logic/runReport.js';
import * as PB from '../logic/problems.js';
import * as H from '../logic/histogram.js';
import * as I from '../logic/inspector.js';
import { evaModel } from '../logic/eva.js';
import { runCommand, COMMANDS } from '../logic/console.js';

const TAB_KEY = { report: 'ws.bp.tab_report', problems: 'ws.bp.tab_problems', log: 'ws.bp.tab_log', resources: 'ws.bp.tab_resources', eva: 'ws.bp.tab_eva', console: 'ws.bp.tab_console', notes: 'ws.bp.tab_notes' };
const KEY_OF = Object.fromEntries(Object.entries(BOTTOM_KEYS).map(([k, t]) => [t, 'Alt+Shift+' + k]));

// The plan on screen as the Gantt and the KPI strip state it (Spider view when it is on screen, the day grid otherwise); null while it is moving.
export function planFacts(app) {
  try {
    if (!app.state.ready || !app.project) return null;
    const dd = app.displayData();
    if (!dd || dd.kind === 'search' || dd.kind === 'placing') return null;
    const sv = app.agentSpider(), crit = app.critSet(dd).size, over = app.overloadCount(dd), n = app.project.activities.length;
    if (sv) {
      const h = sv.view.headline(), c = sv.view.cpmHeadline();
      return { plan: { kind: sv.view.rsc ? 'rsc' : 'cpm', label: sv.view.label, finish: h.finishText, span: h.dur, unit: 'wd', over, critical: crit, activities: n }, cpmSpan: c.dur };
    }
    const unit = app.unit(), span = app.span(dd.res || app.baseline);
    return { plan: { kind: dd.kind, label: dd.kind === 'cpm' ? 'CPM' : 'AIRL levelled', finish: app.fmtDate(dd.makespan), span, unit, over, critical: crit, activities: n }, cpmSpan: app.span(app.baseline) };
  } catch { return null; }
}

// Records every distinct plan state as a run (persisted per project), newest first.
export function useRuns(app) {
  const pref = app.wsApi().prefs('U05'), key = 'runs:' + projectKey(app);
  const [runs, setRuns] = useState(() => pref.get(key, []));
  const keyRef = useRef(key);
  useEffect(() => {
    if (keyRef.current !== key) { keyRef.current = key; setRuns(pref.get(key, [])); return; }
    const pf = planFacts(app);
    if (!pf) return;
    const { kind, label, span, finish, over } = pf.plan;
    setRuns(cur => { const next = RP.pushRun(cur, { at: Date.now(), kind, label, span, finish, over, unit: pf.plan.unit }); if (next !== cur) pref.set(key, next); return next; });
  });
  return runs;
}

const Badge = ({ n, tone, t }) => (n > 0 ? <b className={'bd ' + tone} data-testid={t}>{n}</b> : null);

function Report({ app, runs }) {
  const pf = planFacts(app), pc = PB.counts(problemsOf(app));
  const m = RP.reportModel({ plan: pf && pf.plan, cpmSpan: pf && pf.cpmSpan, runs: RP.withDeltas(runs), problems: pc, stamp: app.calcStamp ? app.calcStamp() : '' });
  const hist = m.runs.slice(0, 8);
  return (
    <div className="ws-bp-report" data-testid="bp-report">
      <div className="tiles">
        {m.rows.map(r => <div key={r.key} className={'tile' + (r.tone ? ' ' + r.tone : '')} data-testid={'bp-rep-' + r.key}><span className="k">{tr('ws.bp.r_' + r.key)}</span><span className="v">{r.none ? tr('ws.bp.none') : r.value}</span></div>)}
      </div>
      <div className="ws-bp-stamp" data-testid="bp-stamp">{m.stamp}{app.wsFeature('F10') ? <button type="button" className="btn sm ghost" data-testid="bp-full-report" onClick={() => app.wsOpen('F10')}>{tr('ws.bp.full_report')}</button> : null}</div>
      <div className="ws-bp-h">{tr('ws.bp.history')}</div>
      <table className="ws-bp-table" data-testid="bp-runs"><thead><tr><th>{tr('ws.bp.h_when')}</th><th>{tr('ws.bp.h_plan')}</th><th>{tr('ws.bp.h_duration')}</th><th>{tr('ws.bp.h_change')}</th><th>{tr('ws.bp.h_over')}</th><th>{tr('ws.bp.h_finish')}</th></tr></thead>
        <tbody>{hist.map((r, i) => <tr key={i}><td>{stamp(r.at).slice(11)}</td><td>{r.label}</td><td>{r.span} {r.unit}</td><td className={r.spanDelta > 0 ? 'bad' : r.spanDelta < 0 ? 'good' : ''}>{r.spanDelta == null ? '—' : RP.signed(r.spanDelta)}</td><td>{r.over}</td><td>{r.finish}</td></tr>)}</tbody></table>
    </div>
  );
}

function jump(app, row) {
  const api = app.wsApi();
  if (row.goto && row.goto.kind === 'resource') { app.setState(s => ({ tab: 'gantt', gantt: { ...(s.gantt || {}), view: 'res' } })); return; }
  if (row.ids.length === 1) { api.select([row.ids[0]]); api.goTab('gantt'); return; }
  if (row.ids.length) app.showInGantt(row.ids, row.title);
}

function Problems({ app }) {
  const rows = problemsOf(app), [f, setF] = useState('all'), api = app.wsApi();
  const show = rows.filter(r => f === 'all' || r.sev === f);
  const c = PB.counts(rows);
  return (
    <div className="ws-bp-problems" data-testid="bp-problems">
      <div className="seg">{[['all', rows.length], ['error', c.error], ['warn', c.warn]].map(([k, n]) => <button type="button" key={k} className={'pill' + (f === k ? ' on' : '')} data-testid={'bp-pf-' + k} onClick={() => setF(k)}>{tr('ws.bp.pf_' + k)} {n}</button>)}</div>
      {!show.length ? <div className="ws-bp-empty">{tr('ws.bp.no_problems')}</div> : null}
      {show.map(r => (
        <div className={'prow ' + r.sev} key={r.id} data-testid={'bp-prob-' + r.id} data-sev={r.sev}>
          <span className="sev">{r.sev === 'error' ? tr('ws.bp.sev_error') : tr('ws.bp.sev_warn')}</span>
          <button type="button" className="ttl" onClick={() => jump(app, r)} title={tr('ws.bp.jump')}>{r.title}{r.count > 1 && r.source === 'dcma' ? ' (' + r.count + ')' : ''}</button>
          <span className="msg">{r.message}</span>
          <span className="ids">{r.ids.slice(0, 8).map(id => <button type="button" className="aid" key={id} onClick={() => { api.select([id]); api.goTab('gantt'); }}>{id}</button>)}{r.ids.length > 8 ? <span className="more">+{r.ids.length - 8}</span> : null}</span>
        </div>
      ))}
    </div>
  );
}

function Log({ app }) {
  const u = app._undo, feed = app.state.updates || [];
  return (
    <div className="ws-bp-log" data-testid="bp-log">
      <div className="undo">
        {u ? <><span>{tr('ws.bp.undo_avail', { label: u.label, before: u.before, unit: app.unit() })}</span><button type="button" className="btn sm" data-testid="bp-undo" onClick={() => app.undo()}>{tr('ws.bp.undo')}</button></> : <span className="muted">{tr('ws.bp.undo_none')}</span>}
      </div>
      {!feed.length ? <div className="ws-bp-empty">{tr('ws.bp.log_empty')}</div> : null}
      {feed.map(x => <div className="lrow" key={x.t} data-testid="bp-log-row"><time>{x.when ? stamp(+new Date(x.when)).slice(11) : ''}</time><b className="kind">{x.kind}</b><span className="ttl">{x.title}</span><span className="muted">{x.detail}</span></div>)}
    </div>
  );
}

function Resources({ app }) {
  const dd = app.displayData(), [sel, setSel] = useState(null);
  const ids = selectedIds(app), a = ids.length === 1 ? app.project.activities.find(x => x.id === ids[0]) : null;
  if (!dd) return <div className="ws-bp-empty">{tr('ws.bp.no_plan')}</div>;
  const rows = H.resourceLoad(app.project, dd.usage, dd.makespan);
  if (!rows.length) return <div className="ws-bp-empty">{tr('ws.insp.no_resources')}</div>;
  const rid = rows.some(r => r.id === sel) ? sel : (a && Object.keys(a.req || {}).find(k => rows.some(r => r.id === k))) || (rows.find(r => r.over > 0) || rows[0]).id;
  const cur = rows.find(r => r.id === rid);
  const mark = a && (a.req || {})[rid] ? new Set(app.occupied(a, dd.S[a.id] === undefined ? 0 : dd.S[a.id])) : null;
  return (
    <div className="ws-bp-res" data-testid="bp-resources">
      <table className="ws-bp-table list"><thead><tr><th>{tr('ws.bp.res')}</th><th>{tr('ws.bp.limit')}</th><th>{tr('ws.bp.peak')}</th><th>{tr('ws.bp.over_days')}</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.id} className={r.id === rid ? 'sel' : ''} data-testid={'bp-res-' + r.id} onClick={() => setSel(r.id)}><td><i style={{ background: r.color }} />{r.name}</td><td>{r.cap}</td><td className={r.peak > r.cap ? 'bad' : ''}>{r.peak}</td><td className={r.over ? 'bad' : ''}>{r.over}</td></tr>)}</tbody></table>
      <div className="chart">
        <div className="cap"><b>{cur.name}</b> {tr('ws.bp.peak_vs_limit', { peak: cur.peak, cap: cur.cap })}{mark ? <span className="muted"> {tr('ws.bp.follows', { id: a.id })}</span> : null}</div>
        <Histogram series={cur.series} cap={cur.cap} color={cur.color} mark={mark} width={640} height={120} testid="bp-hist" />
      </div>
    </div>
  );
}

function Eva({ app }) {
  const dd = app.displayData();
  if (!dd) return <div className="ws-bp-empty">{tr('ws.bp.no_plan')}</div>;
  const m = evaModel(app.project, app.baseline.S, app.baseline.F), cur = (app.project.currency || '');
  if (!m.available) return <div className="ws-bp-empty" data-testid="bp-eva">{tr('ws.bp.eva_none')}</div>;
  const money = (x) => cur + Math.round(x).toLocaleString('en-GB');
  return (
    <div className="ws-bp-eva" data-testid="bp-eva">
      <div className="tiles">
        {[['bac', money(m.bac)], ['pv', money(m.pv) + ' (' + m.pctPlanned + '%)'], ['ev', m.hasProgress ? money(m.ev) + ' (' + m.pctEarned + '%)' : tr('ws.bp.none')], ['spi', m.spi == null ? tr('ws.bp.none') : m.spi.toFixed(2)]].map(([k, v]) => <div key={k} className={'tile' + (k === 'spi' && m.spi != null ? (m.spi >= 1 ? ' good' : ' bad') : '')} data-testid={'bp-eva-' + k}><span className="k">{tr('ws.bp.eva_' + k)}</span><span className="v">{v}</span></div>)}
      </div>
      <div className="ws-bp-stamp">{m.hasProgress ? tr('ws.bp.eva_basis', { n: m.withProgress }) : tr('ws.bp.eva_noprogress')}</div>
    </div>
  );
}

function Console({ app }) {
  const [lines, setLines] = useState([{ k: 'out', t: tr('ws.bp.console_hello') }]), [val, setVal] = useState(''), hist = useRef([]), at = useRef(-1), box = useRef(null);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [lines]);
  const ctx = () => {
    const p = app.project, dd = app.displayData();
    return { project: p, finish: () => { const pf = planFacts(app); return pf ? tr('ws.bp.c_finish', { finish: pf.plan.finish, span: pf.plan.span, unit: pf.plan.unit, label: pf.plan.label }) : '—'; },
      critical: () => [...criticalIds(app)], facts: (id) => activityFacts(app, id), problems: () => PB.counts(problemsOf(app)), over: () => overloadDays(app), canUndo: () => !!app._undo,
      views: ['projects', 'dash', 'gantt', 'data', 'agent', 'models', 'assurance', 'forensics', 'risk', 'timecost', 'reports', 'sim', 'how', 'drag', 'valid'], dd };
  };
  const run = () => {
    const line = val.trim(); if (!line) return;
    hist.current.unshift(line); at.current = -1; setVal('');
    const r = runCommand(line, ctx());
    if (r.effect && r.effect.do === 'clear') { setLines([]); return; }
    setLines(l => [...l, { k: 'in', t: line }, ...(r.text ? [{ k: r.ok ? 'out' : 'err', t: r.text }] : [])]);
    const e = r.effect;
    if (e) { if (e.do === 'select') app.wsApi().select(e.ids); else if (e.do === 'goto') app.wsApi().goTab(e.tab); else if (e.do === 'undo') app.undo(); }
  };
  return (
    <div className="ws-bp-console" data-testid="bp-console">
      <div className="out" ref={box} role="log" aria-live="polite">{lines.map((l, i) => <div key={i} className={l.k} data-testid={'bp-con-' + l.k}>{l.k === 'in' ? '> ' : ''}{l.t}</div>)}</div>
      <input value={val} onChange={e => setVal(e.target.value)} placeholder={tr('ws.bp.console_ph', { cmds: COMMANDS.slice(0, 5).map(c => c[0]).join(', ') })} aria-label={tr('ws.bp.tab_console')} data-testid="bp-con-input" spellCheck={false}
        onKeyDown={e => {
          if (e.key === 'Enter') run();
          else if (e.key === 'ArrowUp') { e.preventDefault(); at.current = Math.min(hist.current.length - 1, at.current + 1); if (hist.current[at.current] != null) setVal(hist.current[at.current]); }
          else if (e.key === 'ArrowDown') { e.preventDefault(); at.current = Math.max(-1, at.current - 1); setVal(at.current < 0 ? '' : hist.current[at.current]); }
        }} />
    </div>
  );
}

function Notes({ app }) {
  const api = app.wsApi(), ext = api.ext('U05'), list = I.notesOf(ext, '_project'), [text, setText] = useState('');
  const add = () => { const next = I.addNote(ext, '_project', text); if (!next) return; api.setExt('U05', next, 'Project note'); setText(''); };
  return (
    <div className="ws-bp-notes" data-testid="bp-notes">
      <div className="comp"><textarea value={text} onChange={e => setText(e.target.value)} placeholder={tr('ws.bp.note_ph')} aria-label={tr('ws.bp.note_ph')} data-testid="bp-note-input" onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); } }} /><button type="button" className="btn sm primary" disabled={!text.trim()} data-testid="bp-note-add" onClick={add}>{tr('ws.insp.note_add')}</button></div>
      {list.map(n => <div className="note" key={n.id} data-testid="bp-note"><time>{stamp(n.at)}</time><span className="tx"><Chips text={n.text} project={app.project} onPick={(x) => api.select([x])} /></span><button type="button" className="ib" aria-label={tr('ws.insp.note_del')} title={tr('ws.insp.note_del')} onClick={() => api.setExt('U05', I.removeNote(ext, '_project', n.id), 'Note removed')}><G n="close" s={12} /></button></div>)}
      {!list.length ? <div className="ws-bp-empty">{tr('ws.bp.no_notes')}</div> : null}
    </div>
  );
}

export function BottomBody({ app, tab, runs }) {
  const r = runs || [];
  if (tab === 'problems') return <Problems app={app} />;
  if (tab === 'log') return <Log app={app} />;
  if (tab === 'resources') return <Resources app={app} />;
  if (tab === 'eva') return <Eva app={app} />;
  if (tab === 'console') return <Console app={app} />;
  if (tab === 'notes') return <Notes app={app} />;
  return <Report app={app} runs={r} />;
}

function TabBadges({ id, pc, over }) {
  if (id === 'problems') return <><Badge n={pc.error} tone="bad" t="bp-badge-errors" /><Badge n={pc.warn} tone="warn" t="bp-badge-warnings" /></>;
  if (id === 'resources') return <Badge n={over} tone="warn" t="bp-badge-overload" />;
  return null;
}

export default function BottomPanel({ app }) {
  const P = usePanels(), st = P.get('bottom'), view = app.state.tab, mem = P.view('bottom', view);
  const runs = useRuns(app);   // records runs even while the dock is closed
  const [live, setLive] = useState(null), [menu, setMenu] = useState(false), host = useRef(null);
  if (!st.open) return null;
  const shown = BOTTOM_TABS.filter(t => !st.hidden.includes(t));
  const tab = shown.includes(mem.tab) ? mem.tab : shown[0], h = Math.max(BOTTOM_MIN, mem.h || st.h);
  const pc = PB.counts(problemsOf(app)), over = overloadDays(app);
  const hostH = () => { const el = host.current && host.current.parentElement; return el ? el.clientHeight : 800; };
  const setH = (px) => { const s = snapBottom(px, hostH()); P.patchView('bottom', view, { tab, h: s.h }); P.patch('bottom', { h: s.h, max: false }); };
  const drag = (e) => {
    if (e.button !== 0) return; e.preventDefault();
    const y0 = e.clientY, h0 = h; let cur = h0;
    const mv = (ev) => { const s = snapBottom(h0 + (y0 - ev.clientY), hostH()); cur = s.h; setLive({ h: s.h, snap: s.snap }); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setLive(null); P.patchView('bottom', view, { tab, h: cur }); P.patch('bottom', { h: cur }); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  return (
    <section className={'ws-bottom' + (st.max ? ' max' : '')} ref={host} style={st.max ? undefined : { height: live ? live.h : h }} data-testid="bp-panel" data-tab={tab} data-h={Math.round(live ? live.h : h)} aria-label={tr('ws.bp.title')}>
      <div className="ws-bp-grip" onPointerDown={drag} role="separator" aria-orientation="horizontal" aria-label={tr('ws.bp.resize')} data-testid="bp-grip">{live && live.snap ? <span className="snap" data-testid="bp-snap">{live.snap}%</span> : null}</div>
      <div className="ws-bp-hd">
        <div className="ws-bp-tabs" role="tablist">
          {shown.map(k => <button type="button" key={k} role="tab" aria-selected={tab === k ? 'true' : 'false'} data-testid={'bp-tab-' + k} title={tr(TAB_KEY[k]) + ' · ' + KEY_OF[k]} onClick={() => P.patchView('bottom', view, { tab: k })}>{tr(TAB_KEY[k])}<TabBadges id={k} pc={pc} over={over} /></button>)}
        </div>
        <div className="ws-bp-tools">
          <div style={{ position: 'relative' }}>
            <button type="button" className={'ib' + (menu ? ' on' : '')} title={tr('ws.bp.menu')} aria-label={tr('ws.bp.menu')} aria-haspopup="menu" aria-expanded={menu ? 'true' : 'false'} data-testid="bp-menu" onClick={() => setMenu(m => !m)}><G n="down" s={14} /></button>
            {menu ? (
              <div className="ws-ctx ws-bp-menu" role="menu" data-testid="bp-menu-list" onPointerDown={e => e.stopPropagation()}>
                {BOTTOM_TABS.map(k => <button type="button" role="menuitemcheckbox" aria-checked={!st.hidden.includes(k) ? 'true' : 'false'} key={k} data-testid={'bp-menu-' + k}
                  onClick={() => { const hid = st.hidden.includes(k) ? st.hidden.filter(x => x !== k) : [...st.hidden, k]; P.patch('bottom', { hidden: hid }); }}>
                  <span><i className="ck">{!st.hidden.includes(k) ? <G n="check" s={12} /> : null}</i>{tr(TAB_KEY[k])}</span><span className="kb">{KEY_OF[k]}</span></button>)}
                <div className="sep" /><button type="button" role="menuitem" data-testid="bp-menu-toggle" onClick={() => { setMenu(false); P.patch('bottom', { open: false }); }}><span>{tr('ws.bp.hide_dock')}</span><span className="kb">Ctrl+J</span></button>
              </div>
            ) : null}
          </div>
          {SNAPS.map(s => <button type="button" key={s} className="ib txt" title={tr('ws.bp.snap', { n: s })} aria-label={tr('ws.bp.snap', { n: s })} data-testid={'bp-snap-' + s} onClick={() => setH(Math.round(hostH() * s / 100))}>{s}</button>)}
          <button type="button" className={'ib' + (st.max ? ' on' : '')} title={st.max ? tr('ws.win.restore') : tr('ws.win.maximise')} aria-label={st.max ? tr('ws.win.restore') : tr('ws.win.maximise')} data-testid="bp-max" onClick={() => P.patch('bottom', { max: !st.max })}><G n={st.max ? 'restore' : 'max'} s={14} /></button>
          <button type="button" className="ib" title={tr('ws.nav.close')} aria-label={tr('ws.nav.close')} data-testid="bp-close" onClick={() => P.patch('bottom', { open: false })}><G n="close" s={14} /></button>
        </div>
      </div>
      <div className="ws-bp-body"><BottomBody app={app} tab={tab} runs={runs} /></div>
    </section>
  );
}
