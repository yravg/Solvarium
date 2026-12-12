import React from 'react'; // F207 Pipeline (option E): how the schedule's inputs flow through the engine runs, checks and views into one report, as cards on a canvas. Simple mode (default, like Home's simple density) is a full-screen overlay with a slim top bar and no app chrome; Full mode is this window in the shell with its own side panes. Data: the open project and its CPM (api.project / api.cpm), else the Riverside Depot demo sample labelled "Sample data". Math: engine.js, agent/dcma.js, analysis/risk/mc.js (trusted, called only). Rules: logic/pipeline.js (node-tested by scripts/test-ws-pipeline.mjs). Saved per user and project in api.prefs('F207').
import { createPortal } from 'react-dom';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/pipeline.js';
import * as P from '../logic/pipeline.js';
import * as Engine from '../../engine/engine.js';
import { runHealth } from '../../agent/dcma.js';
import { simulate } from '../../analysis/risk/mc.js';
import { readHomeDensity } from '../logic/homeSide.js';
import { downloadFile } from '../../util/download.js';
import { copyText } from '../../views/homeDesk.js';
import Canvas, { Icon, Legend } from './F207Canvas.jsx';
import { RightPane, Pinned, Details, Badge, kindName } from './F207Side.jsx';
import { ChartView, chartTitle } from './F207Chart.jsx';
import './f207.css';
addStrings(strings);

const hashKey = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const nowAt = () => { const d = new Date(); return d.toISOString().slice(0, 16); };
const hhmm = () => new Date().toTimeString().slice(0, 5);
const KBD = { search: 'Ctrl+K', del: 'Delete' }; // key names, the same in every language
const isField = (el) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

function useData(api) { // the schedule the screen reads: the open project and its CPM, or the demo sample
  const app = api.app || {};
  const project0 = api.project();
  const demo = !!(app.state && app.state.datasetKey === 'construction');
  const startISO = (app.state && app.state.startDate) || '2024-07-15';
  const pk = typeof app.wsProjectKey === 'function' ? app.wsProjectKey() : ''; // the open project's own id: an edit (more activities, a new name) keeps its layout, marks and comments
  const D = React.useMemo(() => {
    const E = (api.engine && api.engine()) || Engine;
    let project = project0, sample = demo;
    if (!project || !(project.activities || []).length) { project = E.buildConstruction(); sample = true; }
    const c0 = project === project0 ? api.cpm() : null;
    const cpm = c0 && c0.ok && c0.S && c0.TF && c0.usage && c0.makespanWd != null ? c0 : E.solveCPM(project); // the day grid (a Spider profile CPM has another shape)
    let health = [];
    try { health = runHealth(project, cpm) || []; } catch { health = []; }
    const facts = P.factsOf(project, cpm, { startISO, health, sample });
    const charts = P.chartsOf(project, cpm, facts, health);
    return { E, project, cpm, health, facts, charts, sample };
  }, [project0, demo, startISO]);
  return { ...D, key: D.sample ? 'sample' : pk ? 'p.' + pk : hashKey((D.project.name || '') + ':' + (D.project.activities || []).length) };
}

function Rows({ r, t }) { // what the card holds, as rows
  if (!r.head.length) return null;
  return (
    <section className="f207-rows" data-testid="f207-rows">
      <h3>{t('ws.pl.rows_h', { n: r.total })}</h3>
      {r.rows.length ? (
        <table className="f207-table">
          <thead><tr>{r.head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{r.rows.map((row, i) => <tr key={i}>{row.map((v, j) => <td key={j}>{v}</td>)}</tr>)}</tbody>
        </table>
      ) : <div className="f207-muted">{t('ws.pl.rows_none')}</div>}
      {r.total > r.rows.length ? <div className="f207-muted">{t('ws.pl.rows_more', { n: r.rows.length, of: r.total })}</div> : null}
    </section>
  );
}

export default function F207Window({ api, close, embed = false }) { // another project opened while the screen is open: start again with that project's own saved layout
  const D = useData(api);
  return <Pipeline key={D.key} api={api} close={close} D={D} embed={embed} />; // embed: the app's Simple mode tab (views/simple), in place with no own Simple | Full
}

function Pipeline({ api, close, D, embed }) {
  const t = api.t;
  const pf = React.useMemo(() => api.prefs('F207'), []);
  const { project, cpm, facts, charts, key } = D;
  const user = api.app && api.app.wsUser ? api.app.wsUser() : 'local';
  const [mode, setModeS] = React.useState(() => embed ? 'full' : P.cleanMode(pf.get('mode', readHomeDensity(typeof localStorage === 'undefined' ? null : localStorage, user) === 'desk' ? 'full' : 'simple')));
  const setMode = (m) => { if (embed) return; setModeS(m); pf.set('mode', m); };

  const saved0 = React.useMemo(() => pf.get('st.' + key, {}), [key]); // what this project keeps: layout, zoom, Free / Lanes, snap, review marks, comments, added cards
  const [added, setAdded] = React.useState(() => P.cleanSaved(saved0, []).added || { n: [], e: [], t: [] });
  const g0 = P.buildGraph(facts, t, added, charts);
  const ids = [...g0.nodes.map((n) => n.id), ...g0.notes.map((x) => x.id)];
  const init = React.useMemo(() => P.cleanSaved(saved0, ids), [key]);
  const [pos, setPos] = React.useState(() => init.pos || P.tidy(g0));
  const [view, setViewS] = React.useState(() => init.view || { x: 10, y: 10, z: 0.8 });
  const [layout, setLayoutS] = React.useState(init.mode || 'free');
  const [snap, setSnap] = React.useState(init.snap !== false);
  const [revd, setRevd] = React.useState(init.revd || []);
  const [cmt, setCmt] = React.useState(init.cmt || {});
  const [pinOn, setPinOn] = React.useState(() => pf.get('pin', true) !== false);
  const [paneOn, setPaneOn] = React.useState(false); // off by default (spec)
  const [paneTab, setPaneTab] = React.useState('det');
  const [focus, setFocus] = React.useState(false);
  const [vf, setVf] = React.useState('all');
  const [sel, setSelS] = React.useState([]);
  const [hist, setHist] = React.useState(P.newHist());
  const [tabs, setTabs] = React.useState(['pipe']);
  const [nav, setNav] = React.useState(P.newNav());
  const [pop, setPop] = React.useState(null);
  const [q, setQ] = React.useState('');
  const [quick, setQuick] = React.useState(null);
  const [ctx, setCtx] = React.useState(null);
  const [tpl, setTpl] = React.useState(null); // the templates gallery: null | category
  const [legendOpen, setLegendOpen] = React.useState(false);
  const [running, setRunning] = React.useState(false);
  const [runSum, setRunSum] = React.useState(null);
  const [toast, setToast] = React.useState('');
  const [cmtFocus, setCmtFocus] = React.useState(null);
  const sizeRef = React.useRef({ w: 800, h: 500 });
  const root = React.useRef(null);
  const toastT = React.useRef(0);
  const say = (msg) => { setToast(msg); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(''), 3200); };

  const [rs, setRs] = React.useState(() => { // the run state: what changed since the last run (fingerprints of the sources), what is not built, failed, bypassed
    const prev = pf.get('fp.' + key, null);
    const cur = P.fpParts(project);
    if (!prev) pf.set('fp.' + key, cur);
    const userCharts = (added.n || []).filter((n) => n.k === 'chart').map((n) => n.id);
    return P.markChanged(P.newRunState(g0), [...P.changedParts(prev, cur), ...userCharts]);
  });
  React.useEffect(() => { // an edit in the schedule while the screen is open marks its source card edited
    const parts = P.changedParts(pf.get('fp.' + key, null), P.fpParts(project));
    if (parts.length) setRs((r) => P.markChanged(r, parts));
  }, [project]);
  React.useEffect(() => { // keep the layout for the next visit
    const h = setTimeout(() => pf.set('st.' + key, { pos, view, mode: layout, snap, revd, cmt, added }), 250);
    return () => clearTimeout(h);
  }, [pos, view, layout, snap, revd, cmt, added]);

  const g = rs.issued ? { ...g0, nodes: g0.nodes.map((n) => (n.id === 'SNAP' ? { ...n, s: t('ws.pl.snap_locked', { id: rs.issued }) } : n)) } : g0; // an issued run locks the snapshot
  const N = (id) => g.nodes.find((n) => n.id === id);
  const cur = nav.cur;
  const focusId = sel.length ? sel[sel.length - 1] : null;
  const fn = focusId ? N(focusId) : null;
  const toRun = P.rerunSet(g, rs);
  const gate = P.issueGate(g, rs, revd);
  const flaggedN = gate.flagged, reviewedN = gate.flagged - gate.left;

  const setView = (v) => setViewS((old) => (typeof v === 'function' ? v(old) : v)); // view and canvas actions
  const fit = () => { if (layout !== 'free') return; setView(P.fitView(pos, sizeRef.current.w, sizeRef.current.h)); };
  const zoomBy = (k) => setView((v) => P.zoomAt(v, k, sizeRef.current.w / 2, sizeRef.current.h / 2));
  const snapState = () => ({ pos, added });
  const commitPos = (p) => { setHist((h) => P.pushUndo(h, snapState())); setPos(p); };
  const setSel = (ids2) => { setSelS(ids2); setQuick(null); };
  const go = (tab) => { setNav((h) => P.navPush(h, tab)); setPop(null); };
  const pick = (id, centre) => {
    if (!N(id)) return;
    setSel([id]);
    if (cur !== 'pipe') go('pipe');
    if (centre) {
      if (layout === 'free') setView((v) => P.centreOn(pos, v, sizeRef.current.w, sizeRef.current.h, id));
      else setTimeout(() => { const el = root.current && root.current.querySelector('[data-testid="f207-card-' + id + '"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, 0);
    }
  };
  const openTab = (id) => { setTabs((ts) => (ts.includes(id) ? ts : [...ts, id])); go(id); setQuick(null); setCtx(null); };
  const closeTab = (id) => {
    setTabs((ts) => ts.filter((x) => x !== id));
    if (cur === id) setNav((h) => P.navGo(h, -1, (x) => x !== id && (x === 'pipe' || tabs.includes(x))) || P.navPush(h, 'pipe'));
  };
  const showPane = (id, tab) => { if (id) setSel([id]); setPaneTab(tab || 'det'); setPaneOn(true); setFocus(false); setQuick(null); setCtx(null); if (cur !== 'pipe') go('pipe'); };
  const toggleRev = (id) => { const on = revd.includes(id); setRevd(on ? revd.filter((x) => x !== id) : [...revd, id]); say(t(on ? 'ws.pl.rev_undone' : 'ws.pl.rev_done', { name: (N(id) || {}).l })); };
  const addCmt = (id, text) => { setCmt((c) => ({ ...c, [id]: [...(c[id] || []), { text: text.slice(0, 500), at: nowAt() }].slice(-20) })); say(t('ws.pl.comment_added', { name: (N(id) || {}).l })); setCmtFocus(null); };
  const delCmt = (id, i) => setCmt((c) => { const l = (c[id] || []).filter((_, j) => j !== i); const o = { ...c }; if (l.length) o[id] = l; else delete o[id]; return o; });
  const copy = (text) => { copyText(text); say(t('ws.pl.copied')); };
  const doUndo = () => { const r = P.undo(hist, snapState()); if (!r) return; setHist(r.h); setPos(r.snap.pos); setAdded(r.snap.added); say(t('ws.pl.undone')); };
  const doRedo = () => { const r = P.redo(hist, snapState()); if (!r) return; setHist(r.h); setPos(r.snap.pos); setAdded(r.snap.added); say(t('ws.pl.redone')); };
  const tidyUp = () => { const p = P.tidy(g, pos); commitPos(p); setView(P.fitView(p, sizeRef.current.w, sizeRef.current.h)); };
  const alignSel = (kind) => { commitPos(P.align(pos, sel, kind)); say(t(kind === 'dist' ? 'ws.pl.spaced' : 'ws.pl.aligned')); };
  const removeSel = (id0) => {
    const id = id0 || focusId;
    if (!P.removable(added, id)) { say(t('ws.pl.remove_no')); return; }
    const name = (N(id) || {}).l;
    setHist((h) => P.pushUndo(h, snapState()));
    setAdded(P.removeCard(added, id));
    setPos((p) => { const o = { ...p }; delete o[id]; return o; });
    setSel([]); setTabs((ts) => ts.filter((x) => x !== id)); setCtx(null);
    say(t('ws.pl.removed', { name }));
  };
  const addChart = (type, key2, label) => {
    const src = fn || N('CPM');
    const r = P.addChart(added, src, type, null, pos, t('ws.pl.chart_label', { type: t('ws.pl.' + label), name: src.l }), t('ws.pl.chart_why', { name: src.l, type: t('ws.pl.' + label).toLowerCase() }));
    r.added.n = r.added.n.map((n) => (n.id === r.id ? { ...n, chartKey: key2 || undefined, chartType: type } : n));
    setHist((h) => P.pushUndo(h, snapState()));
    setAdded(r.added); setPos(r.pos); setRs((x) => P.markChanged(x, [r.id])); setSelS([r.id]); setPop(null);
    if (layout === 'free') setView((v) => P.centreOn(r.pos, v, sizeRef.current.w, sizeRef.current.h, r.id));
    say(t('ws.pl.chart_added', { type: t('ws.pl.' + label), name: src.l }));
  };
  const useTemplate = (tp) => {
    const name = t('ws.pl.tp_' + tp.id);
    const r = P.addTemplate(added, P.tplSteps(tp, t), pos, () => null, { why: (i) => t('ws.pl.tpl_why', { n: i, name, d: t('ws.pl.td_' + tp.id) }), head: t('ws.pl.tpl_note_h', { name }), text: t('ws.pl.tpl_note') });
    r.added.n = r.added.n.map((n) => (r.ids.includes(n.id) && n.chartType ? { ...n, chartKey: P.TYPE_KEY[n.chartType] || undefined } : n));
    setHist((h) => P.pushUndo(h, snapState()));
    setAdded(r.added); setPos(r.pos); setRs((x) => P.markChanged(x, r.ids)); setTpl(null); setSelS([r.ids[0]]);
    if (layout === 'free') setView((v) => P.centreOn(r.pos, v, sizeRef.current.w, sizeRef.current.h, r.ids[0]));
    say(t('ws.pl.tpl_added', { name, n: r.ids.length }));
  };
  const resetLayout = () => {
    setHist(P.newHist()); setAdded({ n: [], e: [], t: [] }); setRevd([]); setCmt({}); setLayoutS('free'); setSnap(true); setSel([]); setTabs(['pipe']); setNav(P.newNav());
    const g0 = P.buildGraph(facts, t, { n: [], e: [], t: [] }, charts), p0 = P.tidy(g0);
    setPos(p0); setView(P.fitView(p0, sizeRef.current.w, sizeRef.current.h)); setPop(null);
    say(t('ws.pl.reset_done'));
  };
  const setLayout = (l) => { setLayoutS(l); setSel([]); if (l === 'free') setView(P.fitView(pos, sizeRef.current.w, sizeRef.current.h)); };

  const run = (kind, upTo) => { // runs
    if (running) return;
    setRunning(true); setPop(null); setCtx(null);
    setTimeout(() => { // let "Running…" paint first; Monte Carlo takes a moment
      const exec = P.makeExec(project, cpm, facts, t, { E: D.E, simulate, charts });
      const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
      let r;
      try {
        r = kind === 'all' ? P.runAll(g, rs, exec, clock, hhmm()) : kind === 'upto' ? P.runBranch(g, rs, upTo, exec, clock, hhmm()) : P.doRun(g, rs, exec, clock, hhmm());
      } finally { setRunning(false); }
      setRs(r.rs); setRunSum(r.sum); pf.set('fp.' + key, P.fpParts(project));
    }, 30);
  };
  const toggleBypass = (id) => { if (id === 'REP') return; setRs((r) => P.toggleBypass(r, id)); setCtx(null); };
  const rep = P.reportOf(g, rs, facts, t, rs.runs[0]);
  const repSt = N('REP') ? P.status(g, rs, 'REP') : 'done';
  const issueWhy = !gate.ok ? t('ws.pl.issue_locked', { n: gate.left }) : toRun.length || repSt !== 'done' ? t('ws.pl.issue_run_first', { n: toRun.length }) : '';
  const exportReport = () => { const name = 'pipeline-report-' + (rs.runs[0] ? rs.runs[0].id : 'current') + '.html'; downloadFile(name, P.reportHtml(rep, g, t('ws.pl.sample')), 'text/html'); setPop(null); say(t('ws.pl.saved', { name })); };
  const exportTrace = () => { const name = 'pipeline-trace.csv'; downloadFile(name, P.traceCsv(g, rs, t('ws.pl.trace_head').split(',')), 'text/csv'); setPop(null); say(t('ws.pl.saved', { name })); };
  const issue = () => {
    if (issueWhy) return;
    const id = rs.runs[0] ? rs.runs[0].id : 'R-0000';
    downloadFile('progress-report-' + id + '.html', P.reportHtml(rep, g, t('ws.pl.sample')), 'text/html');
    setRs((r) => ({ ...r, issued: id, runs: r.runs.map((x, i) => (i === 0 ? { ...x, issued: true } : x)) }));
    const msg = t('ws.pl.issued', { id });
    if (api.log) api.log('info', msg, rep.title);
    setPop(null); say(msg);
  };

  const found = P.findCards(g, q, (k) => kindName(t, k)); // search, back / forward, focus, What changed
  const jump = (id) => { setPop(null); setQ(''); pick(id, true); };
  const valid = (x) => x === 'pipe' || tabs.includes(x);
  const canBack = !!P.navGo(nav, -1, valid), canFwd = !!P.navGo(nav, 1, valid);
  const flash = (k) => { const el = root.current && root.current.querySelector('[data-f207="' + k + '"]'); if (!el) return; el.classList.add('f207-flash'); setTimeout(() => el.classList.remove('f207-flash'), 1600); };
  const showMe = (n, k) => {
    setPop(null);
    const later = (f) => setTimeout(f, 30);
    if (['chip', 'run', 'export', 'hist', 'search', 'filter'].includes(k)) { later(() => setPop(k === 'search' ? 'search' : k)); if (k === 'export') later(() => flash('issue')); return; }
    if (k === 'issue') { later(() => { setPop('export'); setTimeout(() => flash('issue'), 30); }); return; }
    if (k === 'legend') { if (cur !== 'pipe') go('pipe'); setLegendOpen(true); return; }
    if (k === 'comment') { const a = g.nodes.find((x) => P.inAtt(g, rs, x)) || g.nodes[0]; showPane(a.id, 'det'); setCmtFocus(a.id); return; }
    if (k === 'remove' || k === 'addchart') { later(() => setPop('chart')); say(t('ws.pl.fx' + n)); return; }
    if (k === 'faded') { setVf('charts'); say(t('ws.pl.fx23')); return; }
    if (k === 'kept') { say(t('ws.pl.fx_kept')); return; }
    if (k === 'minimap' && layout !== 'free') setLayout('free');
    if (k === 'runsum' && runSum) { later(() => flash('runsum')); return; }
    if (['multi', 'arrows', 'runsum'].includes(k)) { if (cur !== 'pipe') go('pipe'); say(t('ws.pl.fx' + n)); later(() => flash('canvas')); return; }
    if (cur !== 'pipe' && ['controls', 'minimap', 'undo'].includes(k)) go('pipe');
    later(() => flash(k));
  };

  const onKey = (e) => { // keys: the screen's own, so the app behind it does not act on them
    const k = e.key, mod = e.ctrlKey || e.metaKey;
    const own = () => { e.preventDefault(); e.stopPropagation(); if (e.nativeEvent) e.nativeEvent.stopPropagation(); };
    if (mode === 'simple' && e.nativeEvent) e.nativeEvent.stopPropagation(); // the overlay owns the keyboard
    if (k === 'Escape') {
      if (ctx || quick || pop || tpl || legendOpen) { own(); setCtx(null); setQuick(null); setPop(null); setTpl(null); setLegendOpen(false); return; }
      if (focus) { own(); setFocus(false); return; }
      if (sel.length && !isField(e.target)) { own(); setSel([]); }
      return;
    }
    if (isField(e.target)) return;
    if ((mod && k.toLowerCase() === 'k') || (!mod && k === '/')) { own(); setPop('search'); return; }
    if (mod && k === 'Enter') { own(); run('changed'); return; }
    if (mod && !e.shiftKey && k.toLowerCase() === 'z') { own(); doUndo(); return; }
    if (mod && (k.toLowerCase() === 'y' || (e.shiftKey && k.toLowerCase() === 'z'))) { own(); doRedo(); return; }
    if (!mod && k === '?') { own(); setLegendOpen((x) => !x); return; }
    if (cur !== 'pipe') return;
    if ((k === 'Delete' || k === 'Backspace') && focusId) { own(); removeSel(focusId); return; }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
    if (d && sel.length && layout === 'free') { own(); commitPos(P.nudge(pos, sel, d, snap)); }
  };
  const keyRef = React.useRef(onKey); keyRef.current = onKey;
  const onRootDown = (e) => {
    if (!e.target.closest('[data-pop]')) setPop(null);
    if (!e.target.closest('.f207-ctx')) setCtx(null);
    if (!e.target.closest('.f207-quick') && !e.target.closest('.f207-qbtn')) setQuick(null);
  };
  const ctxMenu = (e, id) => {
    const r = root.current.getBoundingClientRect();
    setSelS(sel.includes(id) ? sel : [id]); setQuick(null); setPop(null);
    setCtx({ id, x: Math.min(e.clientX - r.left, r.width - 250), y: Math.min(e.clientY - r.top, r.height - 380) });
  };
  const quickAt = (id) => {
    const r = root.current.getBoundingClientRect();
    const el = root.current.querySelector('[data-testid="f207-card-' + id + '"]');
    const b = el ? el.getBoundingClientRect() : { right: r.left + r.width / 2, top: r.top + 120 };
    setSelS([id]); setCtx(null);
    setQuick({ id, x: Math.max(8, Math.min(b.right - r.left + 8, r.width - 300)), y: Math.max(56, Math.min(b.top - r.top, r.height - 300)) });
  };

  const c = { // the context handed to the canvas and the panes
    g, rs, t, pos, view, layout, sel, vf, snap, revd, cmt, cmtFocus, hereId: toRun.length ? [...toRun].sort((a, b) => a.st - b.st)[0].id : null,
    setSel: (x) => setSel(x), setView, setVf, commitPos, alignSel, zoomBy, fit, undo: doUndo, redo: doRedo, canUndo: hist.u.length > 0, canRedo: hist.r.length > 0,
    quick: quickAt, ctxMenu, legendOpen, closeLegend: () => setLegendOpen(false), setSizeRef: (s) => { sizeRef.current = s; },
    running, lastRun: rs.runs[0] || null,
    pick, openTab, showPane, toggleRev, addCmt, delCmt, copy, paneTab, setPaneTab, closePane: () => setPaneOn(false), closePin: () => { setPinOn(false); pf.set('pin', false); },
  };

  const projName = facts.sample ? t('ws.pl.sample_name') : (facts.name || t('ws.pl.title'));
  const tabLabel = (id) => (id === 'pipe' ? t('ws.pl.tab_pipe', { name: projName }) : (N(id) || {}).l || id);

  const simpleFull = (testid) => ( // pieces
    <div className="f207-seg" role="group" aria-label={t('ws.pl.mode_group')} data-f207="mode">
      <button type="button" className={mode === 'simple' ? 'on' : ''} aria-pressed={mode === 'simple'} onClick={() => setMode('simple')} data-testid={testid + '-simple'}>{t('ws.pl.simple')}</button>
      <button type="button" className={mode === 'full' ? 'on' : ''} aria-pressed={mode === 'full'} onClick={() => setMode('full')} data-testid={testid + '-full'}>{t('ws.pl.full')}</button>
    </div>
  );
  const popBtn = (k, label, extra = {}) => ({ type: 'button', 'data-pop': k, 'aria-expanded': pop === k, 'aria-haspopup': 'true', onClick: () => setPop(pop === k ? null : k), ...extra });

  const chip = (
    <span className="f207-popwrap" data-pop="chip">
      <button {...popBtn('chip')} className="f207-chip" title={t('ws.pl.chip_tip')} data-testid="f207-chip" data-f207="chip">
        <b>{projName}</b><span>{facts.ok ? t('ws.pl.chip', { date: P.fmtDay(facts.dataISO), finish: P.fmtDay(facts.finishISO) }) : facts.error}</span>
        {facts.sample ? <span className="f207-sample" title={t('ws.pl.sample_tip')}>{t('ws.pl.sample')}</span> : null}
      </button>
      {pop === 'chip' ? (
        <div className="f207-pop" data-pop="chip" data-testid="f207-chip-pop">
          <b>{projName}</b>
          <div>{t('ws.pl.proj_acts', { n: facts.acts, wd: facts.makespanWd, finish: P.fmtDay(facts.finishISO) })}</div>
          {facts.sample ? <p className="f207-muted">{t('ws.pl.sample_tip')}</p> : null}
          <div className="f207-muted">{t('ws.pl.cpm_note')}</div>
          {embed ? null : <button type="button" className="f207-mi" onClick={() => { setMode(mode === 'simple' ? 'full' : 'simple'); setPop(null); }} data-testid="f207-chip-mode">
            <b>{mode === 'simple' ? t('ws.pl.open_full') : t('ws.pl.simple')}</b>{mode === 'simple' ? <span>{t('ws.pl.open_full_sub')}</span> : null}
          </button>}
          <button type="button" className="f207-mi" onClick={resetLayout} data-testid="f207-reset"><b>{t('ws.pl.reset')}</b><span>{t('ws.pl.reset_sub')}</span></button>
        </div>
      ) : null}
    </span>
  );
  const backFwd = (
    <span className="f207-row" data-f207="back">
      <button type="button" className="f207-ib" disabled={!canBack} aria-label={t('ws.pl.back')} title={canBack ? t('ws.pl.back') : t('ws.pl.no_back')} onClick={() => { const r = P.navGo(nav, -1, valid); if (r) setNav(r); }} data-testid="f207-back"><Icon d="M10 3L5 8l5 5" /></button>
      <button type="button" className="f207-ib" disabled={!canFwd} aria-label={t('ws.pl.forward')} title={canFwd ? t('ws.pl.forward') : t('ws.pl.no_fwd')} onClick={() => { const r = P.navGo(nav, 1, valid); if (r) setNav(r); }} data-testid="f207-fwd"><Icon d="M6 3l5 5-5 5" /></button>
      <span className="f207-popwrap" data-pop="hist">
        <button {...popBtn('hist')} className="f207-ib" aria-label={t('ws.pl.history')} title={t('ws.pl.history')} data-testid="f207-history-btn" data-f207="history"><Icon d="M8 4v4l2.5 1.5M2.5 8a5.5 5.5 0 105.5-5.5A5.5 5.5 0 003.4 5M2.5 2.5V5H5" /></button>
        {pop === 'hist' ? (
          <div className="f207-pop" data-pop="hist" data-testid="f207-history">
            <b>{t('ws.pl.history_h')}</b>
            {rs.runs.length ? rs.runs.map((r) => (
              <div key={r.id} className="f207-hrow">
                <b>{r.id}</b><span className="f207-muted">{r.at}</span>
                <span>{t('ws.pl.history_row', { n: r.n, c: r.cached })}</span>
                {r.f ? <span className="f207-bad">{t('ws.pl.history_f', { n: r.f })}</span> : null}
                {r.issued ? <span className="f207-sample">{t('ws.pl.issued', { id: r.id }).split(':')[0]}</span> : null}
              </div>
            )) : <div className="f207-muted">{t('ws.pl.history_none')}</div>}
          </div>
        ) : null}
      </span>
    </span>
  );
  const search = (
    <span className="f207-popwrap" data-pop="search">
      <button {...popBtn('search')} className="f207-search" title={t('ws.pl.search_tip')} data-testid="f207-search-btn" data-f207="search">
        <Icon d="M7 12A5 5 0 107 2a5 5 0 000 10zM14 14l-3.5-3.5" /><span>{t('ws.pl.search')}</span><kbd>{KBD.search}</kbd>
      </button>
      {pop === 'search' ? (
        <div className="f207-pop f207-searchpop" data-pop="search" data-testid="f207-search">
          <input autoFocus type="search" value={q} placeholder={t('ws.pl.search_ph')} aria-label={t('ws.pl.search_ph')} data-testid="f207-search-input"
            onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && found[0]) { e.preventDefault(); jump(found[0].id); } }} />
          {found.length ? found.map((n) => (
            <button key={n.id} type="button" className="f207-mi" onClick={() => jump(n.id)} data-testid={'f207-found-' + n.id}>
              <b>{n.l}</b><span>{kindName(t, n.k)} · {g.stages[n.st]}</span>
            </button>
          )) : <div className="f207-muted">{t('ws.pl.search_none', { q })}</div>}
          <div className="f207-muted">{t('ws.pl.search_hint')}</div>
        </div>
      ) : null}
    </span>
  );
  const reviewed = (
    <button type="button" className={'f207-reviewed' + (gate.ok ? ' ok' : '')} title={t('ws.pl.reviewed_tip')} onClick={() => showPane(null, 'att')} data-testid="f207-reviewed" data-f207="reviewed">
      {t('ws.pl.reviewed', { n: reviewedN, of: flaggedN })}
    </button>
  );
  const runBtns = (
    <span className="f207-runwrap f207-popwrap" data-pop="run" data-f207="run">
      <button type="button" className="btn primary f207-run" disabled={running} title={t('ws.pl.run_tip', { n: toRun.length })} onClick={() => run('changed')} data-testid="f207-run">
        {running ? t('ws.pl.running') : t('ws.pl.run')}{!running && toRun.length ? <span className="f207-count" data-testid="f207-run-count">{toRun.length}</span> : null}
      </button>
      <button {...popBtn('run')} className="btn primary f207-runcaret" aria-label={t('ws.pl.run_menu')} title={t('ws.pl.run_menu')} disabled={running} data-testid="f207-run-menu"><Icon d="M4 6l4 4 4-4" /></button>
      {pop === 'run' ? (
        <div className="f207-pop right" data-pop="run" role="menu" data-testid="f207-run-pop">
          <button type="button" role="menuitem" className="f207-mi" onClick={() => run('changed')} data-testid="f207-run-changed"><b>{t('ws.pl.run_changed')}</b><span>{t('ws.pl.run_changed_sub', { n: toRun.length })}</span></button>
          <button type="button" role="menuitem" className="f207-mi" onClick={() => run('all')} data-testid="f207-run-all"><b>{t('ws.pl.run_all')}</b><span>{t('ws.pl.run_all_sub')}</span></button>
          <button type="button" role="menuitem" className="f207-mi" disabled={!fn} title={fn ? '' : t('ws.pl.quick_none')} onClick={() => fn && run('upto', fn.id)} data-testid="f207-run-upto">
            <b>{t('ws.pl.run_upto', { name: fn ? fn.l : '…' })}</b>
          </button>
        </div>
      ) : null}
    </span>
  );
  const exportMenu = (
    <span className="f207-popwrap" data-pop="export">
      <button {...popBtn('export')} className="btn" data-testid="f207-export-btn" data-f207="export">{t('ws.pl.export')}<Icon d="M4 6l4 4 4-4" /></button>
      {pop === 'export' ? (
        <div className="f207-pop right" data-pop="export" role="menu" data-testid="f207-export">
          <button type="button" role="menuitem" className="f207-mi" onClick={exportReport} data-testid="f207-exp-report"><b>{t('ws.pl.exp_report')}</b><span>{t('ws.pl.exp_report_sub')}</span></button>
          <button type="button" role="menuitem" className="f207-mi" onClick={exportTrace} data-testid="f207-exp-trace"><b>{t('ws.pl.exp_trace')}</b><span>{t('ws.pl.exp_trace_sub')}</span></button>
          <button type="button" role="menuitem" className="f207-mi" disabled={!!issueWhy} title={issueWhy || t('ws.pl.issue_ok')} onClick={issue} data-testid="f207-issue" data-f207="issue">
            <b>{t('ws.pl.issue')}</b><span>{issueWhy || t('ws.pl.issue_ok')}</span>
          </button>
          {!gate.ok ? <button type="button" className="f207-link" onClick={() => showPane(null, 'att')} data-testid="f207-issue-review">{t('ws.pl.issue_review')}</button> : null}
        </div>
      ) : null}
    </span>
  );
  const news = (
    <span className="f207-popwrap" data-pop="news">
      <button {...popBtn('news')} className="f207-ib" aria-label={t('ws.pl.whatsnew')} title={t('ws.pl.whatsnew')} data-testid="f207-news-btn"><Icon d="M3 8h.01M8 8h.01M13 8h.01" /></button>
      {pop === 'news' ? (
        <div className="f207-pop right f207-news" data-pop="news" data-testid="f207-news">
          <b>{t('ws.pl.whatsnew_h', { n: P.FIXES.length })}</b>
          <ol>
            {P.FIXES.map(([n, k]) => (
              <li key={n}><span>{t('ws.pl.fx' + n)}</span><button type="button" className="f207-link" onClick={() => showMe(n, k)} data-testid={'f207-showme-' + n}>{t('ws.pl.show_me')}</button></li>
            ))}
          </ol>
        </div>
      ) : null}
    </span>
  );
  const focusBtn = (
    <button type="button" className={'f207-ib' + (focus ? ' on' : '')} aria-pressed={focus} aria-label={t('ws.pl.focus')} title={t('ws.pl.focus_tip')} onClick={() => setFocus(!focus)} data-testid="f207-focus" data-f207="focus">
      <Icon d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" dot />
    </button>
  );

  const tools = ( // the second row: layout, right pane, tidy, snap, show filter, templates, + Chart, pinned
    <div className="f207-tools" role="toolbar" aria-label={t('ws.pl.layout')}>
      <div className="f207-seg" role="group" aria-label={t('ws.pl.layout')}>
        <button type="button" className={layout === 'free' ? 'on' : ''} aria-pressed={layout === 'free'} onClick={() => setLayout('free')} data-testid="f207-free">{t('ws.pl.free')}</button>
        <button type="button" className={layout === 'lanes' ? 'on' : ''} aria-pressed={layout === 'lanes'} onClick={() => setLayout('lanes')} data-testid="f207-lanes">{t('ws.pl.lanes')}</button>
      </div>
      <button type="button" className={'f207-ib' + (paneOn && !focus ? ' on' : '')} aria-pressed={paneOn && !focus} aria-label={t('ws.pl.right_pane')} title={t('ws.pl.right_pane')} onClick={() => { setPaneOn(!(paneOn && !focus)); setFocus(false); }} data-testid="f207-pane-btn">
        <Icon d="M2.5 3h11v10h-11zM10 3v10" />
      </button>
      <button type="button" className="btn sm" disabled={layout !== 'free'} title={layout === 'free' ? t('ws.pl.tidy_tip') : t('ws.pl.lanes_tip')} onClick={tidyUp} data-testid="f207-tidy">{t('ws.pl.tidy')}</button>
      <label className="f207-check" title={layout === 'free' ? t('ws.pl.snap') : t('ws.pl.lanes_tip')}>
        <input type="checkbox" checked={snap} disabled={layout !== 'free'} onChange={(e) => setSnap(e.target.checked)} data-testid="f207-snap" />{t('ws.pl.snap')}
      </label>
      <span className="f207-popwrap" data-pop="filter">
        <button {...popBtn('filter')} className={'btn sm' + (vf !== 'all' ? ' on' : '')} data-testid="f207-filter-btn" data-f207="filter">{t('ws.pl.show', { f: t('ws.pl.f_' + vf) })}</button>
        {pop === 'filter' ? (
          <div className="f207-pop" data-pop="filter" role="menu" data-testid="f207-filter">
            {P.FILTERS.map((f) => (
              <button key={f} type="button" role="menuitemradio" aria-checked={vf === f} className={'f207-mi' + (vf === f ? ' on' : '')} onClick={() => { setVf(f); setPop(null); }} data-testid={'f207-f-' + f}><b>{t('ws.pl.f_' + f)}</b></button>
            ))}
          </div>
        ) : null}
      </span>
      <span className="f207-grow" />
      <button type="button" className="btn sm" onClick={() => setTpl('all')} data-testid="f207-templates">{t('ws.pl.templates')}</button>
      <span className="f207-popwrap" data-pop="chart">
        <button {...popBtn('chart')} className="btn sm" data-testid="f207-addchart-btn" data-f207="addchart">{t('ws.pl.add_chart')}</button>
        {pop === 'chart' ? (
          <div className="f207-pop right" data-pop="chart" role="menu" data-testid="f207-addchart">
            <b>{t('ws.pl.chart_h')}</b>
            <div className="f207-muted">{t('ws.pl.chart_reads', { name: (fn || N('CPM')).l })}</div>
            {P.CHART_MENU.map(([type, k2, label]) => {
              const ok = k2 ? !!charts[k2] : true;
              return (
                <button key={type} type="button" role="menuitem" className="f207-mi" disabled={!ok} title={ok ? '' : t('ws.pl.ct_none')} onClick={() => addChart(type, k2, label)} data-testid={'f207-add-' + type}>
                  <b>{t('ws.pl.' + label)}</b>
                </button>
              );
            })}
            <div className="f207-muted">{t('ws.pl.key_delete')}: <kbd>{KBD.del}</kbd></div>
          </div>
        ) : null}
      </span>
      <button type="button" className={'f207-ib' + (pinOn && !focus ? ' on' : '')} aria-pressed={pinOn && !focus} aria-label={t('ws.pl.pin')} title={t('ws.pl.pin')} onClick={() => { const v = !(pinOn && !focus); setPinOn(v); pf.set('pin', v); setFocus(false); }} data-testid="f207-pin-btn">
        <Icon d="M2.5 4h2M2.5 8h2M2.5 12h2M7 4h6.5M7 8h6.5M7 12h6.5" />
      </button>
    </div>
  );

  const tabsRow = (
    <div className="f207-tabs" role="tablist" aria-label={t('ws.pl.tabs')} data-f207="tabs">
      {tabs.map((id) => {
        const full = tabLabel(id);
        return (
          <div key={id} className={'f207-tab' + (cur === id ? ' on' : '')} title={full}>
            <button type="button" role="tab" aria-selected={cur === id} onClick={() => go(id)} data-testid={'f207-tab-' + id}>{P.truncate(full, id === 'pipe' ? 34 : 22)}</button>
            {id !== 'pipe' ? <button type="button" className="f207-tabx" aria-label={t('ws.pl.close_tab', { name: full })} title={t('ws.pl.close_tab', { name: full })} onClick={() => closeTab(id)} data-testid={'f207-tabx-' + id}>×</button> : null}
          </div>
        );
      })}
    </div>
  );

  const itemView = (id) => {
    const n = N(id);
    if (!n) return <div className="f207-empty">{t('ws.pl.quick_none')}</div>;
    if (id === 'REP') {
      return (
        <div className="f207-report" data-testid="f207-report">
          <h2>{rep.title}</h2>
          <div className="f207-muted">{rep.run}{rep.sample ? <span className="f207-sample">{t('ws.pl.sample')}</span> : null}</div>
          {rep.gap ? <div className="f207-note-bad" role="alert" data-testid="f207-rep-gap">{rep.gap}</div> : null}
          {rep.bypassed ? <div className="f207-note-warn" data-testid="f207-rep-byp">{rep.bypassed}</div> : null}
          {rep.secs.map(([h, txt, src]) => (
            <section key={h}>
              <h3>{h}</h3><p>{txt}</p>
              <div className="f207-src">{src.map((s) => <button key={s} type="button" className="f207-link" onClick={() => pick(s, true)}>{(N(s) || {}).l}</button>)}</div>
            </section>
          ))}
          <div className="f207-row f207-gap">
            <button type="button" className="btn" onClick={exportReport} data-testid="f207-rep-export">{t('ws.pl.exp_report')}</button>
            <button type="button" className="btn primary" disabled={!!issueWhy} title={issueWhy || t('ws.pl.issue_ok')} onClick={issue} data-testid="f207-rep-issue">{t('ws.pl.issue')}</button>
            {issueWhy ? <span className="f207-muted">{issueWhy}</span> : null}
          </div>
        </div>
      );
    }
    const ch = P.chartOf(rs, n);
    const isChart = n.k === 'chart' || !!n.ch;
    const st = P.status(g, rs, n.id);
    return (
      <div className="f207-item" data-testid={'f207-item-' + id}>
        <div className="f207-row"><h2>{n.l}</h2><Badge st={P.badge(g, rs, n)} t={t} /><span className="f207-grow" />
          <button type="button" className="btn sm" onClick={() => pick(n.id, true)} data-testid="f207-item-canvas">{t('ws.pl.show_canvas')}</button>
        </div>
        {id === 'MC' ? (
          <div className="f207-risk" data-testid="f207-risk">
            <h3>{t('ws.pl.risk_h')}</h3>
            <div className="f207-fields">
              <span>{t('ws.pl.risk_iter')}</span><b>{ch ? ch.n : P.riskIterations(project)}</b>
              <span>{t('ws.pl.risk_plan')}</span><b>{ch ? t('ws.pl.risk_plan_v', { date: P.fmtDay(facts.finishISO), pct: ch.onPlan }) : t('ws.pl.risk_none')}</b>
            </div>
            <p className="f207-muted">{t('ws.pl.risk_note')}</p>
            <button type="button" className="btn primary sm" disabled={running} title={running ? t('ws.pl.running') : ''} onClick={() => run('upto', 'MC')} data-testid="f207-risk-run">{t('ws.pl.risk_run', { n: P.riskIterations(project) })}</button>
          </div>
        ) : null}
        {isChart ? (
          <ChartView node={n} ch={ch} t={t} faded={['changed', 'stale', 'todo', 'skip'].includes(st)}
            sources={g.edges.filter((e) => e[1] === n.id).map((e) => (N(e[0]) || {}).l).join(', ')}
            onSvg={(svg) => { if (!svg) return; const name = (chartTitle(ch, t) || 'chart').toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.svg'; downloadFile(name, svg, 'image/svg+xml', { stamp: false }); say(t('ws.pl.saved', { name })); }} />
        ) : <Details c={{ ...c, cmtFocus: null }} n={n} />}
        <Rows r={P.rowsOf(id, project, cpm, facts, D.health, t)} t={t} />
      </div>
    );
  };

  const ctxNode = ctx ? N(ctx.id) : null;
  const qn = quick ? N(quick.id) : null;
  const showPin = pinOn && !focus && cur === 'pipe';
  const showPane2 = paneOn && !focus;

  const body = (
    <div className={'f207-root ' + mode} ref={root} onKeyDown={onKey} onPointerDownCapture={onRootDown} tabIndex={-1} data-testid="f207" data-mode={mode}>
      {mode === 'simple' ? (
        <header className="f207-bar" data-testid="f207-bar" data-f207="bar">
          <span className="f207-mark" aria-hidden="true"><Icon d="M2 4h4v3H2zM10 9h4v3h-4zM6 5.5h2v5h2" /></span>
          {chip}
          {simpleFull('f207-mode')}
          {backFwd}
          {search}
          <span className="f207-grow" />
          {reviewed}
          {runBtns}
          {exportMenu}
          {news}
          {focusBtn}
          <button type="button" className="f207-ib" aria-label={t('ws.pl.close_win')} title={t('ws.pl.close_win')} onClick={close} data-testid="f207-close"><Icon d="M4 4l8 8M12 4l-8 8" /></button>
        </header>
      ) : (
        <header className="f207-bar full" data-testid="f207-bar" data-f207="bar">
          {chip}
          {embed ? null : simpleFull('f207-mode')}
          {backFwd}
          {search}
          <span className="f207-grow" />
          {reviewed}
          {runBtns}
          {exportMenu}
          {news}
          {focusBtn}
        </header>
      )}
      {mode === 'full' ? (
        <nav className="f207-addr" aria-label={t('ws.pl.tabs')} data-testid="f207-addr">
          <span>{t('ws.pl.title')}</span><span aria-hidden="true">›</span><span>{projName}</span>
          {cur !== 'pipe' ? <><span aria-hidden="true">›</span><span>{tabLabel(cur)}</span></> : null}
        </nav>
      ) : null}
      {tools}
      {tabsRow}
      <div className="f207-main">
        {showPin ? <Pinned c={{ ...c, closePin: c.closePin }} /> : null}
        <div className="f207-center">
          {cur === 'pipe' ? <Canvas c={c} /> : <div className="f207-itemwrap">{itemView(cur)}</div>}
          {runSum && cur === 'pipe' ? (
            <div className="f207-runsum" role="status" data-testid="f207-runsum" data-f207="runsum">
              <Badge st={runSum.f ? 'failed' : 'done'} t={t} small />
              <b>{runSum.n ? t('ws.pl.runsum', { n: runSum.n, id: runSum.id }) : t('ws.pl.runsum_none', { id: runSum.id })}</b>
              <span className="f207-muted">{t('ws.pl.runsum_cache', { n: runSum.cached })}</span>
              {runSum.f ? <span className="f207-bad">{t('ws.pl.runsum_f', { n: runSum.f })}</span> : null}
              {runSum.s ? <span className="f207-warn">{t('ws.pl.runsum_s', { n: runSum.s })}</span> : null}
              <span className="f207-grow" />
              {N('REP') ? <button type="button" className="btn sm" onClick={() => openTab('REP')} data-testid="f207-runsum-report">{t('ws.pl.open_report')}</button> : null}
              <button type="button" className="f207-ib" aria-label={t('ws.pl.dismiss')} title={t('ws.pl.dismiss')} onClick={() => setRunSum(null)} data-testid="f207-runsum-x"><Icon d="M4 4l8 8M12 4l-8 8" /></button>
            </div>
          ) : null}
        </div>
        {showPane2 ? <RightPane c={c} n={fn} /> : null}
      </div>

      {qn ? (
        <div className="f207-quick f207-pop" style={{ left: quick.x, top: quick.y }} role="dialog" aria-label={t('ws.pl.quick')} data-testid="f207-quick">
          <div className="f207-row"><span className={'f207-kind k-' + qn.k}>{kindName(t, qn.k)}</span><Badge st={P.badge(g, rs, qn)} t={t} /><span className="f207-grow" />
            <button type="button" className="f207-ib" aria-label={t('ws.pl.close')} title={t('ws.pl.close')} onClick={() => setQuick(null)}><Icon d="M4 4l8 8M12 4l-8 8" /></button>
          </div>
          <b>{qn.l}</b>
          {qn.s ? <div className="f207-muted">{qn.s}</div> : null}
          <p>{qn.why}</p>
          <div className="f207-muted">{t('ws.pl.comes_from', { n: g.edges.filter((e) => e[1] === qn.id).length })} · {t('ws.pl.feeds', { n: g.edges.filter((e) => e[0] === qn.id).length })} · {t('ws.pl.upstream', { n: P.ups(g, qn.id).size })}</div>
          <div className="f207-muted">{t('ws.pl.st_' + P.badge(g, rs, qn))}</div>
          <div className="f207-row f207-gap">
            <button type="button" className="btn sm primary" onClick={() => openTab(qn.id)} data-testid="f207-quick-open">{t('ws.pl.open_tab')}</button>
            <button type="button" className="btn sm" onClick={() => showPane(qn.id, 'det')} data-testid="f207-quick-pane">{t('ws.pl.in_pane')}</button>
            <button type="button" className="btn sm" onClick={() => showPane(qn.id, 'trace')} data-testid="f207-quick-trace">{t('ws.pl.trace')}</button>
          </div>
        </div>
      ) : null}

      {ctxNode ? (
        <div className="f207-ctx f207-pop" style={{ left: ctx.x, top: ctx.y }} role="menu" aria-label={ctxNode.l} data-testid="f207-ctx">
          {[
            ['in_pane', () => showPane(ctxNode.id, 'det')],
            ['trace_pane', () => showPane(ctxNode.id, 'trace')],
            ['quick', () => { setCtx(null); quickAt(ctxNode.id); }],
            ['open_tab', () => openTab(ctxNode.id)],
            ['run_here', () => run('upto', ctxNode.id), running ? t('ws.pl.running') : ''],
            [rs.bypass.includes(ctxNode.id) ? 'unbypass' : 'bypass', () => toggleBypass(ctxNode.id), ctxNode.id === 'REP' ? t('ws.pl.bypass_no') : ''],
            [revd.includes(ctxNode.id) ? 'rev_unmark' : 'rev_mark', () => { toggleRev(ctxNode.id); setCtx(null); }],
            ['comment', () => { showPane(ctxNode.id, 'det'); setCmtFocus(ctxNode.id); }],
            ['remove', () => removeSel(ctxNode.id), P.removable(added, ctxNode.id) ? '' : t('ws.pl.remove_no')],
            ['copy_ref', () => { copy(P.tracePath(g, ctxNode.id).map((x) => x.l).join(' <- ')); setCtx(null); }, '', t('ws.pl.copy_ref_tip')],
          ].map(([k, f, why, tip]) => (
            <button key={k} type="button" role="menuitem" className={'f207-mi' + (k === 'remove' ? ' danger' : '')} disabled={!!why} title={why || tip || ''} onClick={f} data-testid={'f207-ctx-' + k}>
              <b>{t('ws.pl.' + k)}</b>{k === 'remove' ? <kbd>{KBD.del}</kbd> : null}
            </button>
          ))}
        </div>
      ) : null}

      {legendOpen && cur !== 'pipe' ? <Legend t={t} close={() => setLegendOpen(false)} /> : null}

      {tpl ? (
        <div className="f207-modal" role="dialog" aria-modal="true" aria-label={t('ws.pl.tpl_h')} data-testid="f207-tpl" onPointerDown={(e) => { if (e.target === e.currentTarget) setTpl(null); }}>
          <div className="f207-modal-box">
            <div className="f207-row"><h2>{t('ws.pl.tpl_h')}</h2><span className="f207-grow" />
              <button type="button" className="f207-ib" aria-label={t('ws.pl.tpl_close')} title={t('ws.pl.tpl_close')} onClick={() => setTpl(null)} data-testid="f207-tpl-close"><Icon d="M4 4l8 8M12 4l-8 8" /></button>
            </div>
            <div className="f207-row f207-gap" role="tablist">
              {['all', 'featured', ...P.TEMPLATE_CATS].map((k) => (
                <button key={k} type="button" role="tab" aria-selected={tpl === k} className={'btn sm' + (tpl === k ? ' on' : '')} onClick={() => setTpl(k)} data-testid={'f207-tplcat-' + k}>
                  {k === 'all' ? t('ws.pl.tpl_all', { n: P.TEMPLATES.length }) : k === 'featured' ? t('ws.pl.tpl_featured') : t('ws.pl.tc_' + k)}
                </button>
              ))}
            </div>
            <div className="f207-tplgrid">
              {P.TEMPLATES.filter((x) => tpl === 'all' || (tpl === 'featured' ? x.featured : x.cat === tpl)).map((x) => (
                <div key={x.id} className="f207-tplcard" data-testid={'f207-tplcard-' + x.id}>
                  <b>{t('ws.pl.tp_' + x.id)}</b>
                  <div className="f207-muted">{t('ws.pl.tc_' + x.cat)} · {t('ws.pl.tpl_steps', { n: x.steps.length })}{x.steps.some((s) => s[2]) ? ' · ' + t('ws.pl.tpl_chart') : ''}</div>
                  <p>{t('ws.pl.td_' + x.id)}</p>
                  <ol className="f207-tplsteps">{x.steps.map((s, i) => <li key={i}>{t('ws.pl.' + s[1])}</li>)}</ol>
                  <button type="button" className="btn sm primary" onClick={() => useTemplate(x)} data-testid={'f207-tpluse-' + x.id}>{t('ws.pl.tpl_use')}</button>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      <div className="f207-toast" role="status" aria-live="polite" data-testid="f207-toast">{toast}</div>
    </div>
  );

  const host = React.useMemo(() => (typeof document === 'undefined' ? null : document.createElement('div')), []); // Simple: a full-viewport overlay above the ribbon and rails; Full: inside this window
  React.useLayoutEffect(() => {
    if (!host || mode !== 'simple') return undefined;
    host.className = 'f207-overlay';
    document.body.appendChild(host);
    const prev = document.activeElement;
    setTimeout(() => { if (root.current) root.current.focus(); }, 0);
    const stray = (e) => { if (root.current && (!e.target || e.target === document.body)) { e.stopPropagation(); root.current.focus(); keyRef.current(e); } }; // focus fell to the page (a menu item closed): the key is still the overlay's
    window.addEventListener('keydown', stray, true);
    return () => { window.removeEventListener('keydown', stray, true); if (host.parentNode) host.parentNode.removeChild(host); if (prev && prev.focus && document.contains(prev)) prev.focus(); };
  }, [mode, host]);
  if (mode === 'simple' && host) {
    return (
      <div className="f207-placeholder" data-testid="f207-placeholder">
        <p>{t('ws.pl.simple_here')}</p>
        <button type="button" className="btn" onClick={() => setMode('full')} data-testid="f207-show-full">{t('ws.pl.show_full')}</button>
        {createPortal(body, host)}
      </div>
    );
  }
  return body;
}
