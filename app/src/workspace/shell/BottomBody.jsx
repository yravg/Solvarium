// The bottom panel's content (U05): Predecessors, Successors, Assignments of the selected activity, Calculation report, Problems, Undo and logbook, Resources, EVA, Console, Notes. A lazy chunk: the dock
// (BottomPanel.jsx) loads it when first opened, the floating window U05Window imports it directly.
import React, { useEffect, useRef, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { G } from './glyphs.jsx';
import { selectedIds, criticalIds, overloadDays, usePanels } from './adapter.js';
import { useBus } from '../components/useBus.js';
import { problemsOf } from './problemsFeed.js';
import { activityFacts } from './inspectorFeed.js';
import { planFacts } from './runs.js';
import { Histogram, Chips, stamp } from './bits.jsx';

const hhmm = (ms) => (ms ? stamp(ms).slice(11) : '');
import * as RP from '../logic/runReport.js';
import * as PB from '../logic/problems.js';
import * as H from '../logic/histogram.js';
import * as I from '../logic/inspector.js';
import { evaCompute } from '../logic/eva.js';
import { runCommand, COMMANDS } from '../logic/console.js';

function Report({ app, runs }) {
  const pf = planFacts(app), pc = PB.counts(problemsOf(app));
  const m = RP.reportModel({ plan: pf && pf.plan, cpmSpan: pf && pf.cpmSpan, runs: RP.withDeltas(runs), problems: pc, stamp: app.calcStamp ? app.calcStamp() : '' });
  const hist = m.runs.slice(0, 8), dd = app.displayData(), P = usePanels();
  const over = dd ? H.overloaded(H.resourceLoad(app.project, dd.usage, dd.makespan)) : [];
  const goTab = (t) => { P.patchView('bottom', app.state.tab, { tab: t }); P.patch('bottom', { open: true }); };
  return (
    <div className="ws-bp-report" data-testid="bp-report">
      <div className="tiles">
        {m.rows.map(r => <div key={r.key} className={'tile' + (r.tone ? ' ' + r.tone : '')} data-testid={'bp-rep-' + r.key}><span className="k">{tr('ws.bp.r_' + r.key)}</span><span className="v">{r.none ? tr('ws.bp.none') : r.value}</span></div>)}
      </div>
      <div className="ws-bp-stamp" data-testid="bp-stamp">{m.stamp}{app.wsFeature('F10') ? <button type="button" className="btn sm ghost" data-testid="bp-full-report" onClick={() => app.wsOpen('F10')}>{tr('ws.bp.full_report')}</button> : null}</div>
      {over.length ? (
        <div className="over-list" data-testid="bp-over-list">
          <div className="ws-bp-h">{tr('ws.bp.over_by_res')}</div>
          {over.map(r => (
            <div className="r" key={r.id} data-testid={'bp-over-' + r.id}><b>{r.name}</b><span>{tr('ws.bp.peak_vs_limit', { peak: r.peak, cap: r.cap })}</span><span className="muted">{tr('ws.bp.over_days_n', { n: r.over })}</span>
              <button type="button" className="btn sm ghost" data-testid={'bp-over-pb-' + r.id} onClick={() => goTab('problems')}>{tr('ws.bp.tab_problems')}</button>
              <button type="button" className="btn sm ghost" data-testid={'bp-over-rs-' + r.id} onClick={() => goTab('resources')}>{tr('ws.bp.tab_resources')}</button></div>
          ))}
        </div>
      ) : null}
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
  const rows = problemsOf(app), [f, setF] = useState('all'), [q, setQ] = useState(''), [cur, setCur] = useState(null), api = app.wsApi();
  const needle = q.trim().toLowerCase();
  const show = rows.filter(r => (f === 'all' || r.sev === f) && (!needle || (r.title + ' ' + r.message + ' ' + r.ids.join(' ')).toLowerCase().includes(needle)));
  const c = PB.counts(rows);
  // F8: the next problem (wraps), selected in the Gantt like a click on its title
  const next = () => { if (!show.length) return; const i = show.findIndex(r => r.id === cur), r = show[(i + 1) % show.length]; setCur(r.id); jump(app, r); };
  const copy = () => { const text = show.map(r => r.sev + '\t' + r.title + '\t' + r.message + '\t' + r.ids.join(' ')).join('\n'); try { navigator.clipboard.writeText(text); } catch { /* clipboard blocked: nothing copied */ } };
  return (
    <div className="ws-bp-problems" data-testid="bp-problems" tabIndex={-1} onKeyDown={e => { if (e.key === 'F8' && !e.ctrlKey && !e.altKey) { e.preventDefault(); e.stopPropagation(); next(); } }}>
      <div className="tools">
        <div className="seg">{[['all', rows.length], ['error', c.error], ['warn', c.warn]].map(([k, n]) => <button type="button" key={k} className={'pill' + (f === k ? ' on' : '')} data-testid={'bp-pf-' + k} onClick={() => setF(k)}>{tr('ws.bp.pf_' + k)} {n}</button>)}</div>
        <input type="search" value={q} placeholder={tr('ws.bp.filter_ph')} aria-label={tr('ws.bp.filter_ph')} data-testid="bp-pfilter" onChange={e => setQ(e.target.value)} />
        <button type="button" className="btn sm ghost" data-testid="bp-pnext" title="F8" onClick={next}>{tr('ws.bp.next_problem')}</button>
        <button type="button" className="btn sm ghost" data-testid="bp-pcopy" onClick={copy}>{tr('ws.bp.copy')}</button>
      </div>
      {!show.length ? <div className="ws-bp-empty">{tr('ws.bp.no_problems')}</div> : null}
      {show.map(r => (
        <div className={'prow ' + r.sev + (r.id === cur ? ' cur' : '')} key={r.id} data-testid={'bp-prob-' + r.id} data-sev={r.sev}>
          <span className="sev">{r.sev === 'error' ? tr('ws.bp.sev_error') : tr('ws.bp.sev_warn')}</span>
          <button type="button" className="ttl" onClick={() => { setCur(r.id); jump(app, r); }} title={tr('ws.bp.jump')}>{r.title}{r.count > 1 && r.source === 'dcma' ? ' (' + r.count + ')' : ''}</button>
          <span className="msg">{r.message}</span>
          <span className="ids">{r.ids.slice(0, 8).map(id => <button type="button" className="aid" key={id} onClick={() => { api.select([id]); api.goTab('gantt'); }}>{id}</button>)}{r.ids.length > 8 ? <span className="more">+{r.ids.length - 8}</span> : null}</span>
        </div>
      ))}
    </div>
  );
}

// Undo and logbook: the undo / redo timeline (state/history.js, F31) and the logbook of field changes (the project's audit trail).
function Log({ app }) {
  const info = app.histInfo(), rows = app.histRows(), book = app.histLogbook(30);
  return (
    <div className="ws-bp-log" data-testid="bp-log">
      <div className="undo">
        <button type="button" className="btn sm" disabled={!info.canUndo} data-testid="bp-undo" onClick={() => app.undo()}>{tr('ws.bp.undo')}{info.label ? ': ' + info.label : ''}</button>
        <button type="button" className="btn sm" disabled={!info.canRedo} data-testid="bp-redo" onClick={() => app.redo()}>{tr('ws.bp.redo')}{info.redoLabel ? ': ' + info.redoLabel : ''}</button>
        <span className="muted">{tr('ws.bp.steps', { n: info.count, u: info.unsaved })}</span>
      </div>
      {!rows.length ? <div className="ws-bp-empty">{tr('ws.bp.log_empty')}</div> : null}
      {rows.slice(0, 40).map(r => (
        <div className={'lrow' + (r.applied ? '' : ' undone')} key={r.id} data-testid="bp-log-row" data-applied={r.applied ? '1' : '0'}>
          <time>{hhmm(r.at)}</time><b className="kind">{r.kind}</b><span className="ttl">{r.label}</span>
          <button type="button" className="btn sm ghost" onClick={() => app.undoTo(r.applied ? r.index : r.index + 1)}>{r.applied ? tr('ws.bp.back_to') : tr('ws.bp.forward_to')}</button>
        </div>
      ))}
      {book.length ? <div className="ws-bp-h">{tr('ws.bp.logbook')}</div> : null}
      {book.length ? (
        <table className="ws-bp-table" data-testid="bp-logbook"><thead><tr><th>{tr('ws.bp.h_when')}</th><th>{tr('ws.bp.lb_user')}</th><th>{tr('ws.bp.lb_object')}</th><th>{tr('ws.bp.lb_field')}</th><th>{tr('ws.bp.lb_change')}</th></tr></thead>
          <tbody>{book.map((r, i) => <tr key={i}><td>{hhmm(+new Date(r.at))}</td><td>{r.user}</td><td>{r.obj}</td><td>{r.field}</td><td>{String(r.before)} {'\u2192'} {String(r.after)}</td></tr>)}</tbody></table>
      ) : null}
    </div>
  );
}

function Resources({ app }) {
  const dd = app.displayData(), [sel, setSel] = useState(null), P = usePanels(), follow = P.get('bottom').follow, [cursor] = useBus('ganttCursor', null);
  const ids = selectedIds(app), a = ids.length === 1 ? app.project.activities.find(x => x.id === ids[0]) : null;
  if (!dd) return <div className="ws-bp-empty">{tr('ws.bp.no_plan')}</div>;
  const rows = H.resourceLoad(app.project, dd.usage, dd.makespan);
  if (!rows.length) return <div className="ws-bp-empty">{tr('ws.insp.no_resources')}</div>;
  const rid = rows.some(r => r.id === sel) ? sel : (a && Object.keys(a.req || {}).find(k => rows.some(r => r.id === k))) || (rows.find(r => r.over > 0) || rows[0]).id;
  const cur = rows.find(r => r.id === rid);
  const cDay = follow.cursor && cursor != null && cursor >= 0 && cursor < cur.series.length ? cursor : null, atDay = cDay != null ? H.usageAtDay(rows, cDay) : [];
  const mark = follow.row && a && (a.req || {})[rid] ? new Set(app.occupied(a, dd.S[a.id] === undefined ? 0 : dd.S[a.id])) : null;
  return (
    <div className="ws-bp-res" data-testid="bp-resources">
      <table className="ws-bp-table list"><thead><tr><th>{tr('ws.bp.res')}</th><th>{tr('ws.bp.limit')}</th><th>{tr('ws.bp.peak')}</th><th>{tr('ws.bp.over_days')}</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.id} className={r.id === rid ? 'sel' : ''} data-testid={'bp-res-' + r.id} onClick={() => setSel(r.id)}><td><i style={{ background: r.color }} />{r.name}</td><td>{r.cap}</td><td className={r.peak > r.cap ? 'bad' : ''}>{r.peak}</td><td className={r.over ? 'bad' : ''}>{r.over}</td></tr>)}</tbody></table>
      <div className="chart">
        <div className="cap"><b>{cur.name}</b> {tr('ws.bp.peak_vs_limit', { peak: cur.peak, cap: cur.cap })}{mark ? <span className="muted"> {tr('ws.bp.follows', { id: a.id })}</span> : null}{app.wsFeature('F14') ? <button type="button" className="btn sm ghost" data-testid="bp-res-full" onClick={() => app.wsOpen('F14')}>{tr('ws.bp.res_full')}</button> : null}</div>
        {cDay != null ? (
          <div className="cursor-read" data-testid="bp-cursor-read">
            <span>{tr('ws.bp.cursor_day', { date: app.fmtDate ? app.fmtDate(cDay) : 'day ' + cDay })}</span>
            {atDay.map(r => <span key={r.id} className={r.over ? 'bad' : ''} data-testid={'bp-cursor-' + r.id}><b>{r.name}</b> {r.use}/{r.cap}</span>)}
          </div>
        ) : null}
        <Histogram series={cur.series} cap={cur.cap} color={cur.color} mark={mark} cursor={cDay} width={640} height={120} testid="bp-hist" />
      </div>
    </div>
  );
}

function Eva({ app }) {
  const dd = app.displayData();
  if (!dd) return <div className="ws-bp-empty">{tr('ws.bp.no_plan')}</div>;
  const r = evaCompute({ project: app.project, startDate: app.state.startDate }), cur = app.project.currency || '';
  if (!r.ok) return <div className="ws-bp-empty" data-testid="bp-eva">{tr('ws.bp.eva_none')}</div>;
  const m = r.project, has = m.bcwp > 0, money = (x) => cur + Math.round(x).toLocaleString('en-GB'), pc = (x) => (x == null ? '' : ' (' + Math.round(x * 1000) / 10 + '%)');
  const tiles = [['bac', money(m.bac)], ['pv', money(m.bcws) + pc(m.psp)], ['ev', has ? money(m.bcwp) + pc(m.psc) : tr('ws.bp.none')], ['spi', has && m.spi != null ? m.spi.toFixed(2) : tr('ws.bp.none')], ['cpi', m.noActual || m.cpi == null ? tr('ws.bp.none') : m.cpi.toFixed(2)]];
  return (
    <div className="ws-bp-eva" data-testid="bp-eva">
      <div className="tiles">
        {tiles.map(([k, v]) => <div key={k} className={'tile' + ((k === 'spi' || k === 'cpi') && v !== tr('ws.bp.none') ? (parseFloat(v) >= 1 ? ' good' : ' bad') : '')} data-testid={'bp-eva-' + k}><span className="k">{tr('ws.bp.eva_' + k)}</span><span className="v">{v}</span></div>)}
      </div>
      <div className="ws-bp-stamp">{has ? tr('ws.bp.eva_basis') : tr('ws.bp.eva_noprogress')}{app.wsFeature('F46') ? <button type="button" className="btn sm ghost" data-testid="bp-eva-full" onClick={() => app.wsOpen('F46')}>{tr('ws.bp.eva_full')}</button> : null}</div>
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

// Predecessors / Successors / Assignments of the one selected activity (the P6 bottom "Activity Details"). Read-only here: a click selects the
// linked activity; lag and demand are edited in the inspector (U04), which holds the same data.
function Selected({ app, children }) {
  const ids = selectedIds(app), id = ids.length === 1 && app.project.activities.some(a => a.id === ids[0]) ? ids[0] : null;
  if (!id) return <div className="ws-bp-empty" data-testid="bp-no-sel">{ids.length > 1 ? tr('ws.bp.sel_many', { n: ids.length }) : tr('ws.bp.sel_none')}</div>;
  return children(id);
}

function Links({ app, kind }) {
  return (
    <Selected app={app}>{(id) => {
      const rows = I.linkRows(app.project, id)[kind], api = app.wsApi(), unit = app.unit();
      if (!rows.length) return <div className="ws-bp-empty" data-testid={'bp-' + kind + '-none'}>{tr(kind === 'preds' ? 'ws.insp.no_preds' : 'ws.insp.no_succs')}</div>;
      return (
        <table className="ws-bp-table list" data-testid={'bp-' + kind}>
          <thead><tr><th>ID</th><th>{tr('ws.bp.h_act')}</th><th>{tr('ws.bp.h_type')}</th><th>{tr('ws.bp.h_lag')}</th><th>{tr('ws.bp.h_start')}</th><th>{tr('ws.bp.h_finish')}</th><th>{tr('ws.bp.h_float')}</th></tr></thead>
          <tbody>{rows.map(l => {
            const f = activityFacts(app, l.id);
            return (
              <tr key={kind + l.idx + l.id} data-testid={'bp-' + kind + '-' + l.id} onClick={() => api.select([l.id])}>
                <td><b className="aid">{l.id}</b></td><td>{l.name}</td><td>{l.type}</td><td>{l.lag ? (l.lag > 0 ? '+' : '') + l.lag + ' ' + unit : '0'}</td>
                <td>{f ? f.start : '\u2014'}</td><td>{f ? f.finish : '\u2014'}</td><td className={f && f.critical ? 'bad' : ''}>{f ? f.tf : '\u2014'}</td>
              </tr>
            );
          })}</tbody>
        </table>
      );
    }}</Selected>
  );
}

function Assignments({ app }) {
  return (
    <Selected app={app}>{(id) => {
      const a = app.project.activities.find(x => x.id === id), res = app.project.resources || [], used = Object.keys(a.req || {});
      if (!used.length) return <div className="ws-bp-empty" data-testid="bp-assign-none">{tr('ws.insp.no_resources')}</div>;
      return (
        <table className="ws-bp-table" data-testid="bp-assign">
          <thead><tr><th>{tr('ws.bp.res')}</th><th>{tr('ws.bp.h_demand')}</th><th>{tr('ws.bp.limit')}</th></tr></thead>
          <tbody>{used.map(rid => { const r = res.find(x => x.id === rid); return <tr key={rid} data-testid={'bp-assign-' + rid}><td>{r ? r.name : rid} <span className="muted">({rid})</span></td><td className={r && a.req[rid] > r.cap ? 'bad' : ''}>{a.req[rid]}</td><td>{r ? r.cap : '\u2014'}</td></tr>; })}</tbody>
        </table>
      );
    }}</Selected>
  );
}

export default function BottomBody({ app, tab, runs }) {
  const r = runs || [];
  if (tab === 'pred') return <Links app={app} kind="preds" />;
  if (tab === 'succ') return <Links app={app} kind="succs" />;
  if (tab === 'assign') return <Assignments app={app} />;
  if (tab === 'problems') return <Problems app={app} />;
  if (tab === 'log') return <Log app={app} />;
  if (tab === 'resources') return <Resources app={app} />;
  if (tab === 'eva') return <Eva app={app} />;
  if (tab === 'console') return <Console app={app} />;
  if (tab === 'notes') return <Notes app={app} />;
  return <Report app={app} runs={r} />;
}
