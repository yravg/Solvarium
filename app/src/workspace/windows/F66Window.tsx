// F66 Monte Carlo risk analysis: the setup (mode, base values, distribution, correlation, iterations, seed, field table, activity selection), the
// results (criticality, histogram + cumulative, finish-cost scatter, P10-P90, data table), tornados, the risk Gantt, risk events with the trigger
// chart, periods and areas, common risks, the Risk menu edits and the determinism check. The simulation is the seeded src/analysis/risk/mc.js.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { scheduleSig } from '../../analysis/risk/runState.ts';
import { plannerRiskKey } from '../../bim/plannerFlow.ts';
import type { PlannerRiskRun } from '../../bim/plannerFlow.ts';
import { setupOf, inputsOf, payloadOf, runPrePost, critText, summary, runStats, subjectsOf, metricsOf, readout, histogramWd, scatter, dataTable, dataCsv, dataFileName, tornado, riskGantt, triggerChart, riskPeriods, areas, commonRisks, setProjectValues, exportToScenarios, deleteResults, runRecord, snapshotOf, publishedRisk, withoutF66Run, compareRuns, verifyWorkers, determinismLine, viewStatus, MODES, DIST_LABELS, FIELDS, FIELD_SUPPORT, DEFAULTS_PATCH } from '../logic/mcSetup.ts';
import { finishTriples } from '../logic/riskScenarios.ts';
import { detectBuffers, zeroBuffers } from '../../analysis/risk/qsra.ts';
import F66Qsra from './F66Qsra.tsx';
import F66Dist from './F66Dist.tsx';
import F66Spider from './F66Spider.tsx';
import { useAppRev, showInGantt, Chip, Btn, Sec, Kpi, Check, Radio, Tabs, Bar, money } from './c09kit.tsx';
import './c08.css';   // the blue .c8-banner.info box of the empty Distribution state
import { Num, Sel, Txt, saveText, HBars } from './c09kit.tsx';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/pl3k.json' with { type: 'json' };
import RISK_UI from '../../i18n/ws/riskui.json' with { type: 'json' };
import { SPIDER_RSC_MAX } from '../../analysis/risk/spiderSampler.ts';
import { SourceBadge } from './F48RuleBookPanels.tsx';
import type { WinWindowProps } from './winApi.ts';

addStrings(strings);
addStrings(RISK_UI); // review F58: the "Sampled: ..." line
const levelDetail: any = (l: any) => (l.variant === 'best' ? 'Best of variants' : l.variant === 'optimise' ? 'Optimisation' : (l.field || 'start') + ' · ' + (l.direction || 'asc')); // F151: which Spider plan the samples re-level
const sampledLine: any = (res: any, startIso: any, dd: any, detail: any) => { const date = Number.isFinite(Date.parse(startIso)) ? new Date(Date.parse(String(startIso).slice(0, 10)) + (dd | 0) * 86400000).toISOString().slice(0, 10) : '—'; return res.engine === 'spiderRsc' || res.rc ? tr('ws.rk.sampled_levelled', { engine: res.engine === 'spiderRsc' ? 'Spider RSC' : 'AIRL day grid', date }) + (detail ? ' · ' + detail : '') + (res.spiderRscSkipped ? ' · ' + tr('ws.rk.spider_skipped_' + res.spiderRscSkipped, { n: SPIDER_RSC_MAX }) : '') : tr('ws.rk.sampled_cpm', { date }); };

const snake: any = (s: any) => String(s).replace(/[A-Z]/g, (c: any) => '_' + c.toLowerCase());
const f1: any = (x: any) => (x == null ? '—' : (Math.round(x * 10) / 10).toString());
const PLEVELS: any = [10, 50, 80, 90];

function Hist({ bins, p }: any) {
  const w: any = 520, h: any = 150, mx: any = Math.max(1, ...bins.map((b: any) => b.n)), bw: any = (w - 40) / bins.length;
  const pos: any = (wd: any) => { const i = bins.findIndex((b: any) => wd >= b.from && wd <= b.to); return 30 + (i < 0 ? 0 : i + 0.5) * bw; };
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ maxWidth: w }} data-testid="f66-hist">
      {bins.map((b: any, i: any) => <rect key={i} x={30 + i * bw + 1} y={10 + (1 - b.n / mx) * (h - 34)} width={Math.max(1, bw - 2)} height={(b.n / mx) * (h - 34)} fill="var(--ink)" opacity=".75"><title>{b.from}-{b.to} wd: {b.n}</title></rect>)}
      <polyline fill="none" stroke="var(--bad)" strokeWidth="2" points={bins.map((b: any, i: any) => (30 + (i + 0.5) * bw) + ',' + (10 + (1 - b.cum) * (h - 34))).join(' ')} data-testid="f66-cum" />
      {PLEVELS.map((q: any) => <g key={q}><line x1={pos(p[q])} x2={pos(p[q])} y1="10" y2={h - 24} stroke="var(--bad)" strokeDasharray="3 3" /><text x={pos(p[q])} y={h - 12} fontSize="9" textAnchor="middle" fill="var(--bad)">P{q}</text></g>)}
      <text x="2" y="14" fontSize="9" fill="var(--dim)">{bins.length ? '100%' : ''}</text>
    </svg>
  );
}
function Scatter({ pts }: any) {
  if (!pts.length) return null;
  const w: any = 520, h: any = 170, xs: any = pts.map((p: any) => p[0]), ys: any = pts.map((p: any) => p[1]), x0: any = Math.min(...xs), x1: any = Math.max(...xs), y0: any = Math.min(...ys), y1: any = Math.max(...ys);
  const X: any = (x: any) => 40 + (x1 === x0 ? 0.5 : (x - x0) / (x1 - x0)) * (w - 50), Y: any = (y: any) => 10 + (1 - (y1 === y0 ? 0.5 : (y - y0) / (y1 - y0))) * (h - 30);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ maxWidth: w }} data-testid="f66-scatter">
      {pts.map((p: any, i: any) => <circle key={i} cx={X(p[0])} cy={Y(p[1])} r="2.2" fill="var(--ink)" opacity=".5" />)}
      <text x="40" y={h - 4} fontSize="9" fill="var(--dim)">{x0} wd</text><text x={w - 10} y={h - 4} fontSize="9" textAnchor="end" fill="var(--dim)">{x1} wd</text>
      <text x="2" y="14" fontSize="9" fill="var(--dim)">{Math.round(y1)}</text><text x="2" y={h - 22} fontSize="9" fill="var(--dim)">{Math.round(y0)}</text>
    </svg>
  );
}
function RiskGantt({ rows, periods = [], onPick }: any) {
  if (!rows.length) return null;
  const max: any = Math.max(1, ...rows.map((r: any) => r.finish)), w: any = 520, rh: any = 16, label: any = 120, top: any = 16, X: any = (v: any) => label + (v / max) * (w - label - 10);
  const step: any = max <= 12 ? 1 : max <= 30 ? 5 : max <= 80 ? 10 : 20, ticks: any = []; for (let v = 0; v <= max; v += step) ticks.push(v);
  return (
    <svg viewBox={`0 0 ${w} ${rows.length * rh + top + 6}`} width="100%" style={{ maxWidth: w }} data-testid="f66-rgantt">
      <defs><pattern id="f66-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#7B5CC4" strokeWidth="2" opacity=".5" /></pattern></defs>
      {ticks.map((v: any) => <g key={v}><line x1={X(v)} x2={X(v)} y1={top - 3} y2={rows.length * rh + top} stroke="var(--track)" /><text x={X(v)} y="10" fontSize="9" textAnchor="middle" fill="var(--dim)">{v}</text></g>)}
      {periods.map((p: any) => <rect key={p.id} x={X(p.from)} y={top - 3} width={Math.max(3, X(p.to) - X(p.from))} height={rows.length * rh + 3} fill="url(#f66-hatch)" data-testid={'f66-rp-' + p.id}><title>{p.id}</title></rect>)}
      {rows.map((r: any, i: any) => (
        <g key={r.id} data-testid={'f66-rg-' + r.id} onClick={() => onPick(r.id)} style={{ cursor: 'pointer' }}>
          <text x="2" y={top + i * rh + 12} fontSize="10">{r.id} {r.name.slice(0, 14)}</text>
          <rect x={X(r.start)} y={top + i * rh + 3} width={Math.max(2, X(r.finish) - X(r.start))} height={rh - 5} fill="var(--bad)" opacity={0.12 + 0.88 * r.crit} />
          <text x={X(r.finish) + 3} y={top + i * rh + 12} fontSize="9" fill="var(--dim)">{r.crit.toFixed(2)}</text>
        </g>
      ))}
    </svg>
  );
}
export default function F66Window({ api, props }: WinWindowProps) {
  const t: any = api.t, app: any = api.app;
  useAppRev(api);
  const project: any = app.project, s: any = setupOf(project);
  const [tab, setTab] = React.useState(props && props.tab && ['setup', 'results', 'distribution', 'tornado', 'gantt', 'risks', 'spider', 'data'].includes(props.tab) ? props.tab : 'setup'), [view, setView] = React.useState<any>(null), [busy, setBusy] = React.useState<any>(null), [err, setErr] = React.useState('');
  const [menu, setMenu] = React.useState(!!(props && props.menu)), [pv, setPv] = React.useState(50), [report, setReport] = React.useState(''), [confirmDel, setConfirmDel] = React.useState(!!(props && props.menu === 'delete'));
  const [subj, setSubj] = React.useState(''), [metric, setMetric] = React.useState('finish');
  const [det, setDet] = React.useState<any>(null), [torn, setTorn] = React.useState('ssi'), [area, setArea] = React.useState('');
  const [ev, setEv] = React.useState({ id: '', type: '', acts: '', prob: 30, postProb: null, o: 1, ml: 3, p: 8, cost: 0 }), [gr, setGr] = React.useState({ id: '', acts: '', rho: 0.5 });
  const upd: any = (patch: any, label: any) => api.setExt('F66', { ...setupOf(app.project), ...patch }, label || t('ws.mc.edit'));
  const live: any = inputsOf(project, s), all: any = inputsOf(project, { ...s, select: null }).inputs, ro: any = api.role() === 'viewer';
  const tri: any = React.useMemo(() => finishTriples(project), [project]);

  React.useEffect(() => {              // F8: Spider's Setup key
    const onKey: any = (ev: any) => { if (ev.key === 'F8' && !ev.ctrlKey && !ev.altKey && !ev.shiftKey && !ev.metaKey) { ev.preventDefault(); setTab('setup'); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const run: any = async (patch: any) => {       // patch: a setup change that needs a new run (the subject), stored with the run
    const source = app.project, inputKey = plannerRiskKey(source);
    const st: any = { ...setupOf(source), ...patch }, pl0: any = payloadOf(source, st, app.state && app.state.startDate, app.order, source.spiderSource ? app.calcState().level : null);
    if (!pl0.ok) { setErr(t('ws.mc.err_' + pl0.error) || pl0.error); return; }
    // QSR-009: time buffers are zeroed for the run (their inputs dropped) and recorded, so the result shows risk against the plan without its padding
    const found: any = detectBuffers(pl0.project), zb: any = found.length ? zeroBuffers(pl0.project, found) : null, drop: any = new Set(found.map((b: any) => b.id));
    const pl: any = zb ? { ...pl0, project: zb.project, cfg: { ...pl0.cfg, inputs: Object.fromEntries(Object.entries(pl0.cfg.inputs).filter(([id]: any) => !drop.has(id))) } } : pl0;
    // F09 reads the run from an.risk: "running" shows its Loading card, the finished run fills the Monte Carlo columns
    const setRisk: any = (f: any) => app.setState && app.setState((s: any) => ({ an: { ...s.an, risk: f(s.an.risk || {}) } }));
    setErr(''); setBusy(0); setRisk((r: any) => ({ ...r, running: { done: 0, total: pl.opts.iterations, mode: 'pre' } }));
    try {
      const { res, post } = await runPrePost(pl, { onProgress: (d: any, n: any) => setBusy(Math.round(d / n * 100)) });
      if (!app.project || inputKey !== plannerRiskKey(app.project) || source.name !== app.project.name) {
        setErr('The project or risk inputs changed during the simulation. Run it again for the current schedule.');
      } else {
        const at = new Date().toISOString();
        if (res && res.ok !== false) setRisk((r: any) => publishedRisk(r, res, post, scheduleSig(source), at));
        setView({ res, post, project: source, setup: st, pl, buffers: zb ? zb.record : null });
        const saved = { ...st, runs: [...st.runs, runRecord(res, st, { at, inputs: snapshotOf(pl, st) })].slice(-20) };
        const plannerCriticality: PlannerRiskRun | null = res && res.ok !== false && res.iterations > 0 && res.crit && st.mode !== 'none'
          ? { key: plannerRiskKey({ ...source, ext: { ...source.ext, F66: saved } }), iterations: res.iterations, crit: res.crit }
          : null;
        api.setExt('F66', { ...saved, plannerCriticality }, t('ws.mc.run'));
        setTab('results');
      }
    } catch (e: any) { setErr(String(e && e.message || e)); }
    setBusy(null); setRisk((r: any) => (r.running ? { ...r, running: null } : r));
  };
  // "Show this window before risk analysis" (F43): the Run button opens the Analyze risks window first, which opens this one again with { run: true }
  const runClick: any = () => { if (api.ext('F43') && api.ext('F43').showBefore && !(props && props.run)) api.open('F43', { tab: 'analyze', before: true }); else run(); };
  React.useEffect(() => { if (props && props.run) run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const setValues: any = (three: any) => {       // three = 'o' | 'ml' | 'p': the Spider window's Set Optimistic / Most Likely / Pessimistic Values
    const r: any = setProjectValues(app.project, s, three || pv);
    if (!r.changed.length) { setReport(t('ws.mc.sv_none')); return; }
    const c: any = api.commit(r.project, three ? t('ws.mc.sv_label3', { v: t('ws.mc.sv_' + three) }) : t('ws.mc.sv_label', { p: pv }));
    if (c && c.ok === false) { setErr(String(c.error)); return; }
    const e: any = r.changed[0];
    setReport(t('ws.mc.sv_report', { n: r.changed.length, id: e.id, from: e.from, to: e.to }));
  };
  const exportScen: any = () => { const r = exportToScenarios(app.project, s); api.commit(r.project, t('ws.mc.to_scen')); setReport(t('ws.mc.to_scen_report', { n: r.n })); };
  const importScen: any = () => { upd({ base: 'scenarios', select: null }, t('ws.mc.from_scen')); setReport(t('ws.mc.from_scen_report', { n: Object.keys(inputsOf(app.project, { ...s, base: 'scenarios', select: null }).inputs).length })); };
  const del: any = () => { const d = deleteResults(s); upd({ runs: [], trends: [], plannerCriticality: null }, t('ws.mc.delete')); setView(null); setConfirmDel(false); if (app.setState) app.setState((st: any) => ({ an: { ...st.an, risk: withoutF66Run(st.an.risk) } })); setReport(t('ws.mc.deleted', { runs: d.runs, trends: d.trends })); };
  const verify: any = async () => {
    const pl: any = payloadOf(app.project, s, app.state && app.state.startDate, app.order, app.project.spiderSource ? app.calcState().level : null); if (!pl.ok) { setErr(pl.error); return; }
    setBusy(0);
    try { setDet(await verifyWorkers(pl, [1, 4, 8])); } catch (e: any) { setErr(String(e && e.message || e)); }
    setBusy(null);
  };
  const toggleSel: any = (id: any) => {
    const ids: any = Object.keys(all), cur: any = new Set(s.select || ids);
    cur.has(id) ? cur.delete(id) : cur.add(id);
    upd({ select: cur.size === ids.length ? null : [...cur] }, t('ws.mc.select'));
  };
  const setManual: any = (id: any, k: any, v: any) => upd({ inputs: { ...s.inputs, [id]: { ...(s.inputs[id] || all[id] || { o: 0, ml: 0, p: 0 }), [k]: v } } });
  const addEvent: any = () => {
    const acts: any = ev.acts.split(/[\s,;]+/).filter((x: any) => project.activities.some((a: any) => a.id === x));
    if (!ev.id || !acts.length || s.events.some((e: any) => e.id === ev.id)) { setErr(t('ws.mc.err_event')); return; }
    setErr(''); upd({ events: [...s.events, { id: ev.id, name: ev.id, type: ev.type.trim(), acts, prob: +ev.prob, postProb: ev.postProb, o: +ev.o, ml: +ev.ml, p: +ev.p, cost: +ev.cost }] }, t('ws.mc.add_event')); setEv({ ...ev, id: '', acts: '', postProb: null });
  };
  const addGroup: any = () => {
    const acts: any = gr.acts.split(/[\s,;]+/).filter((x: any) => project.activities.some((a: any) => a.id === x));
    if (!gr.id || acts.length < 2) { setErr(t('ws.mc.err_group')); return; }
    setErr(''); upd({ groups: [...s.groups, { id: gr.id, acts, rho: +gr.rho }] }, t('ws.mc.add_group')); setGr({ ...gr, id: '', acts: '' });
  };
  // QSR-003: the subject (whole project or a milestone) and the metric every read-out of the Results tab is about
  const subs: any = view ? subjectsOf(view.res, view.project) : [], k: any = view ? Math.max(0, view.res.tracked.indexOf(subj)) : 0;
  const mets: any = view ? metricsOf(view.res, k) : [], sum: any = view ? summary(view.res, k) : null, rd: any = view ? readout(view.res, { k, metric }) : null;
  const pickSubject: any = (id: any) => { setSubj(id); if (subs.find((x: any) => x.id === id).k < 0) run({ subject: id }); };
  const cur: any = project.currency || '';
  const tabs: any = [{ v: 'setup', label: t('ws.mc.tab_setup') }, { v: 'results', label: t('ws.mc.tab_results') }, { v: 'distribution', label: t('ws.imx.dd_tab') }, { v: 'tornado', label: t('ws.mc.tab_tornado') }, { v: 'gantt', label: t('ws.mc.tab_gantt') }, { v: 'risks', label: t('ws.mc.tab_risks') }, { v: 'spider', label: t('ws.wc.sr_title') }, { v: 'data', label: t('ws.mc.tab_data') }, { v: 'views', label: t('ws.mc.tab_views') }];
  const NoRun: any = () => <div className="c4-note" data-testid="f66-norun">{t('ws.mc.norun')}</div>;
  const names: any = new Map(project.activities.map((a: any) => [a.id, a.name]));

  return (
    <div className="c4" data-testid="f66">
      <div className="c4-head">
        <span className="c4-title">{t('ws.mc.title')}</span>
        <Chip kind="good" testid="f66-mode-chip">{t('ws.mc.mode_' + s.mode)}</Chip>
        <span className="c4-sub">{t('ws.mc.sub', { n: Object.keys(live.inputs).length })}</span>
        <span className="c4-grow" />
        <span className="c4-muted" data-testid="f66-plan" style={{ fontSize: 11 }}>{t('ws.rvux.mc_plan_' + s.mode)}</span>
        <Btn kind="primary" onClick={runClick} disabled={busy != null || (!Object.keys(live.inputs).length && !s.events.length)} title={!Object.keys(live.inputs).length && !s.events.length ? t('ws.rvux.mc_empty') : undefined} data-testid="f66-run">{t('ws.mc.run_n', { n: s.iterations.toLocaleString('en-US') })}</Btn>
        <Btn onClick={() => { upd(DEFAULTS_PATCH(), t('ws.mc.defaults')); setTab('setup'); }} disabled={ro} data-testid="f66-defaults">{t('ws.mc.defaults')}</Btn>
        <Btn onClick={() => setMenu((m: any) => !m)} data-testid="f66-menu">{t('ws.mc.menu')}</Btn>
      </div>
      {busy != null ? <div style={{ padding: '4px 14px' }} data-testid="f66-progress"><Bar pct={busy} /></div> : null}
      {menu ? (
        <div className="c4-sec" style={{ margin: '6px 14px 0' }} data-testid="f66-menu-list">
          <div className="c4-row"><b>{t('ws.mc.m_values')}</b>
            <Sel value={String(pv)} onChange={(v: any) => setPv(+v)} testid="f66-pv" options={PLEVELS.map((q: any) => ({ v: String(q), label: 'P' + q + (q === 50 ? ' (' + t('ws.mc.default') + ')' : '') }))} />
            <Btn onClick={() => setValues()} disabled={ro} data-testid="f66-setvalues">{t('ws.mc.apply')}</Btn>
            {['o', 'ml', 'p'].map((k: any) => <Btn key={k} onClick={() => setValues(k)} disabled={ro} data-testid={'f66-setvalues-' + k}>{t('ws.mc.sv_' + k)}</Btn>)}</div>
          <div className="c4-row"><b>{t('ws.mc.m_import')}</b><span className="c4-grow" /><Btn onClick={importScen} disabled={ro} data-testid="f66-import">{t('ws.mc.apply')}</Btn></div>
          <div className="c4-row"><b>{t('ws.mc.m_export')}</b><span className="c4-grow" /><Btn onClick={exportScen} disabled={ro} data-testid="f66-export">{t('ws.mc.apply')}</Btn></div>
          <div className="c4-row"><b>{t('ws.mc.m_trends')}</b><span className="c4-grow" /><Btn onClick={() => api.open('F63', { recreate: true })} data-testid="f66-trends">{t('ws.mc.open')}</Btn></div>
          <div className="c4-row"><b>{t('ws.mc.m_delete')}</b><span className="c4-grow" /><Btn onClick={() => setConfirmDel(true)} disabled={ro} data-testid="f66-delete">{t('ws.mc.apply')}</Btn></div>
          {confirmDel ? (
            <div className="c4-sec bad" data-testid="f66-confirm"><div>{t('ws.mc.confirm', { v: (app._custom && app._custom.proj && app._custom.proj.label) || project.name || '', runs: s.runs.length, trends: s.trends.length })}</div>
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}><Btn kind="primary" onClick={del} data-testid="f66-confirm-yes">{t('ws.mc.delete_yes')}</Btn><Btn onClick={() => setConfirmDel(false)}>{t('ws.mc.cancel')}</Btn></div></div>
          ) : null}
        </div>
      ) : null}
      {report ? <div className="c4-note" style={{ padding: '6px 14px 0' }} data-testid="f66-report">{report}</div> : null}
      {err ? <div className="c4-note c4-bad" style={{ padding: '4px 14px' }} data-testid="f66-err">{err}</div> : null}
      {s.rulebookRiskTemplate ? (
        <div className="f48-f66-strip" data-testid="f66-rulebook-strip">
          <b>Rule Book Risk Template</b>
          <SourceBadge sourceKind={s.rulebookRiskTemplate.sourceKind} sourceNote={s.rulebookRiskTemplate.sourceNote} />
          <span>{(s.rulebookRiskTemplate.durationRanges || []).length} phase ranges · {(s.rulebookRiskTemplate.riskEvents || []).length} risk events</span>
          <span className="c4-grow" />
          <Btn kind="link" onClick={() => api.open('F48', { tab: 'books' })} data-testid="f66-open-f48">Open F48</Btn>
        </div>
      ) : null}
      {/* UX-06: nothing to sample yet -> say so and offer the two one-click ways to get ranges */}
      {!Object.keys(live.inputs).length && !s.events.length ? (
        <div className="c4-sec warn" style={{ margin: '6px 14px 0' }} data-testid="f66-empty">
          <div className="c4-note">{t('ws.rvux.mc_empty')}</div>
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            <Btn kind="primary" disabled={ro} onClick={() => upd({ base: 'template', tpl: { ...s.tpl, lo: 0.9, hi: 1.25 }, select: null }, t('ws.rvux.mc_template'))} data-testid="f66-empty-template">{t('ws.rvux.mc_template')}</Btn>
            <Btn onClick={() => api.open('F60')} data-testid="f66-empty-scen">{t('ws.rvux.mc_scen')}</Btn>
          </div>
        </div>
      ) : null}
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      <div className="c4-body">
        {tab === 'setup' ? (<>
          <Sec title={t('ws.mc.s_mode')} testid="f66-setup">
            <Radio value={s.mode} onChange={(v: any) => upd({ mode: v }, t('ws.mc.s_mode'))} testid="f66-mode" options={MODES.map((m: any) => ({ v: m, label: t('ws.mc.mode_' + m), title: t('ws.mc.mode_' + m + '_sub') }))} />
            <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center', fontSize: 12 }}>{t('ws.mc.s_basic')}<Radio value={s.basic} onChange={(v: any) => upd({ basic: v }, t('ws.mc.s_basic'))} testid="f66-basic" options={['o', 'ml', 'p'].map((k: any) => ({ v: k, label: t('ws.mc.sv_' + k) }))} /></div>
            <div className="c4-note" style={{ marginTop: 4 }}>{t('ws.mc.mode_' + s.mode + '_sub')}</div>
          </Sec>
          <div className="c4-grid">
            <Sec title={t('ws.mc.s_base')}>
              <Radio value={s.base} onChange={(v: any) => upd({ base: v }, t('ws.mc.s_base'))} testid="f66-base" options={['scenarios', 'template', 'manual'].map((b: any) => ({ v: b, label: t('ws.mc.base_' + b) }))} />
              {s.base === 'template' ? <div style={{ display: 'flex', gap: 6, marginTop: 6, alignItems: 'center', fontSize: 12 }}>
                O x<Num value={s.tpl.lo} step={0.05} width={60} onChange={(v: any) => upd({ tpl: { ...s.tpl, lo: v } })} testid="f66-tpl-lo" /> P x<Num value={s.tpl.hi} step={0.05} width={60} onChange={(v: any) => upd({ tpl: { ...s.tpl, hi: v } })} testid="f66-tpl-hi" /></div> : null}
              <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center', fontSize: 12 }}>{t('ws.mc.s_dist')}<Sel label={t('ws.mc.s_dist')} value={s.dist} onChange={(v: any) => upd({ dist: v })} testid="f66-dist" options={['tri', 'pert', 'logn'].map((d: any) => ({ v: d, label: (DIST_LABELS as any)[d] }))} /></div>
            </Sec>
            <Sec title={t('ws.mc.s_run')}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, flexWrap: 'wrap' }}>
                {t('ws.mc.s_iter')}<Num label={t('ws.mc.s_iter')} value={s.iterations} min={100} max={100000} width={80} onChange={(v: any) => upd({ iterations: v })} testid="f66-iter" />
                {t('ws.mc.s_seed')}<Num label={t('ws.mc.s_seed')} value={s.seed} width={80} onChange={(v: any) => upd({ seed: v })} testid="f66-seed" /></div>
              <Check checked={s.stop.on} onChange={(v: any) => upd({ stop: { ...s.stop, on: v } }, t('ws.k3.stop'))} label={t('ws.k3.stop')} sub={t('ws.k3.stop_sub')} testid="f66-stop" />
              {s.stop.on ? <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}>{t('ws.k3.stop_tol')}<Num value={s.stop.tolWd} min={0} max={100} width={60} onChange={(v: any) => upd({ stop: { ...s.stop, tolWd: v } }, t('ws.k3.stop'))} testid="f66-stop-tol" /></div> : null}
              <Check checked={s.corr.groups} onChange={(v: any) => upd({ corr: { ...s.corr, groups: v } })} label={t('ws.mc.c_groups')} testid="f66-c-groups" />
              <Check checked={s.corr.fields} onChange={(v: any) => upd({ corr: { ...s.corr, fields: v } })} label={t('ws.mc.c_fields')} sub={t('ws.mc.c_fields_sub')} testid="f66-c-fields" />
              <Check checked={false} off label={t('ws.mc.c_res')} sub={t('ws.mc.c_res_sub')} />
            </Sec>
          </div>
          <Sec title={t('ws.mc.s_fields')} testid="f66-fields">
            <table className="c4-tbl"><thead><tr><th>{t('ws.mc.f_field')}</th><th className="n">{t('ws.mc.f_opt')}</th><th className="n">{t('ws.mc.f_ml')}</th><th className="n">{t('ws.mc.f_pes')}</th><th>{t('ws.mc.f_dist')}</th><th>{t('ws.mc.f_state')}</th></tr></thead>
              <tbody>{FIELDS.map((f: any) => {
                const tp: any = f === 'duration' ? tri.project.finish : f === 'cost' ? tri.project.cost : null;
                return <tr key={f} data-testid={'f66-field-' + f}><td><b>{t('ws.mc.field_' + f)}</b></td>
                  {['o', 'ml', 'p'].map((k: any) => <td key={k} className="n">{tp ? (f === 'cost' ? money(cur, tp[k]) : tp[k] + ' wd') : '—'}</td>)}
                  <td>{f === 'cost' ? <span className="c4-muted">{t('ws.mc.sup_derived')}</span> : f === 'duration'
                    ? <Sel label={t('ws.mc.f_dist') + ' ' + f} value={s.dist} onChange={(v: any) => upd({ dist: v })} testid={'f66-fd-' + f} options={['tri', 'pert', 'logn'].map((d: any) => ({ v: d, label: (DIST_LABELS as any)[d] }))} />
                    : <Sel label={t('ws.mc.f_dist') + ' ' + f} value={s.fieldDist[f] || s.dist} onChange={(v: any) => upd({ fieldDist: { ...s.fieldDist, [f]: v } }, t('ws.mc.f_dist'))} testid={'f66-fd-' + f} options={['tri', 'pert', 'logn'].map((d: any) => ({ v: d, label: (DIST_LABELS as any)[d] }))} />}</td>
                  <td><Chip kind={(FIELD_SUPPORT as any)[f] === 'none' ? 'na' : 'good'}>{t('ws.mc.sup_' + (FIELD_SUPPORT as any)[f])}</Chip>{(FIELD_SUPPORT as any)[f] === 'none' ? <> <Chip kind="warn">{t('ws.mc.f_stored')}</Chip></> : null}</td></tr>;
              })}</tbody></table>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.mc.f_note')}</div>
          </Sec>
          <Sec title={t('ws.mc.s_acts') + ' · ' + Object.keys(live.inputs).length + '/' + Object.keys(all).length} testid="f66-acts"
            right={<Btn kind="link" onClick={() => upd({ select: null }, t('ws.mc.select'))} data-testid="f66-select-all">{t('ws.mc.all')}</Btn>}>
            <table className="c4-tbl"><thead><tr><th aria-label={tr('ws.au.col_actions')} /><th>ID</th><th className="n">O</th><th className="n">ML</th><th className="n">P</th></tr></thead>
              <tbody>{Object.keys(s.base === 'manual' ? { ...all, ...s.inputs } : all).map((id: any) => {
                const r: any = s.base === 'manual' ? (s.inputs[id] || all[id]) : all[id], on: any = !!live.inputs[id];
                return <tr key={id} data-testid={'f66-in-' + id}><td><input type="checkbox" checked={on} onChange={() => toggleSel(id)} data-testid={'f66-sel-' + id} /></td><td><b>{id}</b> <span className="c4-muted">{names.get(id)}</span></td>
                  {['o', 'ml', 'p'].map((k: any) => <td key={k} className="n">{s.base === 'manual' ? <Num width={56} value={r[k]} min={0} onChange={(v: any) => setManual(id, k, v)} testid={'f66-in-' + id + '-' + k} /> : r[k]}</td>)}</tr>;
              })}</tbody></table>
            {live.skipped.length ? <div className="c4-note c4-warn" data-testid="f66-skipped">{t('ws.mc.skipped', { ids: live.skipped.map((x: any) => x.id).join(', ') })}</div> : null}
          </Sec>
        </>) : null}

        {tab === 'results' ? (!view ? <NoRun /> : (<>
          <Sec title={t('ws.mc.r_finish')} testid="f66-results" right={<>
            <Sel value={subs[k].id} onChange={pickSubject} disabled={busy != null} testid="f66-subject" options={subs.map((x: any) => ({ v: x.id, label: (x.project ? t('ws.k3.whole') : x.id + ' ' + x.name) + (x.k < 0 ? ' ' + t('ws.k3.rerun') : '') }))} />
            {' '}<Sel value={rd.metric} onChange={setMetric} testid="f66-metric" options={mets.map((m: any) => ({ v: m, label: t('ws.k3.m_' + m) }))} /></>}>
            <div className="c4-kpis">
              {PLEVELS.map((q: any) => <Kpi key={q} label={'P' + q} value={rd.unit === 'cost' ? money(cur, rd.p[q]) : rd.p[q] + ' wd'} testid={'f66-p' + q} />)}
              {rd.det != null ? <Kpi label={t('ws.mc.r_det')} value={rd.det + ' wd'} sub={t('ws.mc.r_detrank', { x: Math.round(rd.detRank * 100) })} testid="f66-det" /> : null}
              {sum.cost && rd.unit !== 'cost' ? <Kpi label={t('ws.mc.r_cost80')} value={money(cur, sum.cost[80])} sub={'P50 ' + money(cur, sum.cost[50])} testid="f66-cost" /> : null}
            </div>
            <div className="c4-stamp" style={{ marginTop: 6 }} data-testid="f66-stamp">{t('ws.mc.stamp', { seed: view.res.seed, n: view.res.iterations, fp: view.res.fingerprint || '—', mode: t('ws.mc.mode_' + view.setup.mode) })}<span data-testid="f66-sampled">{' · ' + sampledLine(view.res, app.state && app.state.startDate, view.project.dataDate, view.pl && view.pl.opts && view.pl.opts.spiderLevel ? levelDetail(view.pl.opts.spiderLevel) : '')}</span></div>
            {(() => { const rs = runStats(view.res); return <div className="c4-stamp" data-testid="f66-runstats">{t('ws.k3.stats', { n: rs.iterations.toLocaleString('en-US'), of: rs.of.toLocaleString('en-US'), how: t(rs.converged ? 'ws.k3.how_conv' : 'ws.k3.how_cap'), s: rs.ms == null ? '—' : (rs.ms / 1000).toFixed(1), d: f1(rs.precisionWd) })}</div>; })()}
            {rd.unit === 'wd' ? <div style={{ marginTop: 8 }}><Hist bins={histogramWd(view.res, 24, k)} p={sum.p} /></div> : null}
          </Sec>
          <div className="c4-grid">
            <Sec title={t('ws.mc.r_crit')} testid="f66-crit">
              {Object.keys(view.res.crit).sort((a: any, b: any) => view.res.crit[b] - view.res.crit[a]).slice(0, 8).map((id: any) => <div key={id} className="c4-row" data-testid={'f66-crit-' + id}><b>{id}</b><span className="c4-muted">{names.get(id)}</span><span className="c4-grow" /><span className="c4-mono">{critText(view.res, id)}</span></div>)}
            </Sec>
            {view.res.hasCost ? <Sec title={t('ws.mc.r_scatter')}><Scatter pts={scatter(view.res)} /></Sec> : null}
          </div>
          <F66Qsra t={t} view={view} k={k} />
        </>)) : null}

        {tab === 'distribution' ? (!view ? <Sec title={t('ws.imx.dd_title')} testid="f66-dist"><div className="c8-banner info" data-testid="f66-dist-empty"><Chip kind="na">{'– ' + t('ws.imx.dd_empty_chip')}</Chip> <span>{t('ws.imx.dd_empty')}</span></div><Btn onClick={() => setTab('setup')} data-testid="f66-dist-open-setup">{t('ws.imx.dd_open_setup')}</Btn></Sec> : <F66Dist api={api} res={view.res} label={(app._custom && app._custom.proj && app._custom.proj.label) || project.name || ''} initial={props} day0={Math.round((app.startUTC ? app.startUTC() : Date.UTC(2024, 6, 15)) / 86400000)} onRerun={runClick} busy={busy != null} />) : null}

        {tab === 'tornado' ? (!view ? <NoRun /> : (
          <Sec title={t('ws.mc.tab_tornado')} testid="f66-tornado">
            <Radio value={torn} onChange={setTorn} testid="f66-torn" options={[{ v: 'ssi', label: t('ws.mc.t_ssi') }, { v: 'cru', label: t('ws.mc.t_cru') }, { v: 'rho', label: t('ws.mc.t_rho') }]} />
            <div style={{ marginTop: 8 }}>{(() => { const rows = tornado(view.res, torn); return rows.length ? <HBars testid="f66-torn-bars" rows={rows.map((r: any) => ({ label: r.id + (r.name && r.name !== r.id ? ' ' + r.name : ''), value: r.value }))} /> : <div className="c4-note">{t('ws.mc.t_none')}</div>; })()}</div>
          </Sec>
        )) : null}

        {tab === 'gantt' ? (!view ? <NoRun /> : (
          <Sec title={t('ws.mc.tab_gantt')} testid="f66-gantt"><div className="c4-note">{t('ws.mc.g_note')}</div><div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, margin: '6px 0' }}>{t('ws.mc.g_area')}
              <Sel value={area} onChange={setArea} testid="f66-area" options={[{ v: '', label: t('ws.mc.g_all') }, ...areas(view.res, view.project).map((a: any) => ({ v: a.area, label: a.area + ' (' + a.n + ')' }))]} /></div>
            <RiskGantt rows={riskGantt(view.res, view.project).filter((r: any) => !area || String(((view.project.activities.find((a: any) => a.id === r.id) || {}).wbs || '')).split(' / ')[0] === area)} periods={riskPeriods(view.res, view.project)} onPick={(id: any) => showInGantt(api, [id])} />
            <div className="c4-note">{t('ws.mc.g_periods')}</div></Sec>
        )) : null}

        {tab === 'spider' ? <F66Spider api={api} project={project} setup={s} upd={upd} view={view} ro={ro} /> : null}
        {tab === 'risks' ? (<>
          <Sec title={t('ws.mc.e_events')} testid="f66-events">
            <table className="c4-tbl"><thead><tr><th>ID</th><th>{t('ws.qs.e_type')}</th><th>{t('ws.mc.e_acts')}</th><th className="n">%</th><th className="n">{t('ws.qs.e_post')}</th><th className="n">O</th><th className="n">ML</th><th className="n">P</th><th className="n">{t('ws.mc.e_cost')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
              <tbody>{s.events.map((e: any) => <tr key={e.id} data-testid={'f66-ev-' + e.id}><td><b>{e.id}</b></td><td>{e.type}</td><td>{e.acts.join(', ')}</td><td className="n">{e.prob}</td><td className="n"><Num value={e.postProb} width={50} min={0} max={100} nullable disabled={ro} onChange={(v: any) => upd({ events: s.events.map((x: any) => (x.id === e.id ? { ...x, postProb: v } : x)) }, t('ws.qs.e_post'))} testid={'f66-ev-post-' + e.id} /></td><td className="n">{e.o}</td><td className="n">{e.ml}</td><td className="n">{e.p}</td><td className="n">{e.cost}</td>
                <td><Btn kind="link" onClick={() => upd({ events: s.events.filter((x: any) => x.id !== e.id) }, t('ws.mc.rm_event'))}>{t('ws.mc.remove')}</Btn></td></tr>)}</tbody></table>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 8, fontSize: 12 }}>
              <Txt value={ev.id} onChange={(v: any) => setEv({ ...ev, id: v })} width={60} placeholder="ID" testid="f66-ev-id" /><Txt value={ev.type} onChange={(v: any) => setEv({ ...ev, type: v })} width={80} placeholder={t('ws.qs.e_type')} testid="f66-ev-type" /><Txt value={ev.acts} onChange={(v: any) => setEv({ ...ev, acts: v })} width={110} placeholder={t('ws.mc.e_acts')} testid="f66-ev-acts" />
              %<Num value={ev.prob} width={50} onChange={(v: any) => setEv({ ...ev, prob: v })} testid="f66-ev-prob" />{t('ws.qs.e_post')}<Num value={ev.postProb} width={50} min={0} max={100} nullable onChange={(v: any) => setEv({ ...ev, postProb: v })} testid="f66-ev-post" />O<Num value={ev.o} width={46} onChange={(v: any) => setEv({ ...ev, o: v })} />ML<Num value={ev.ml} width={46} onChange={(v: any) => setEv({ ...ev, ml: v })} testid="f66-ev-ml" />P<Num value={ev.p} width={46} onChange={(v: any) => setEv({ ...ev, p: v })} />
              <Btn onClick={addEvent} disabled={ro} data-testid="f66-ev-add">{t('ws.mc.add')}</Btn></div>
          </Sec>
          <Sec title={t('ws.mc.g_groups')} testid="f66-groups">
            {s.groups.map((g: any) => <div key={g.id} className="c4-row" data-testid={'f66-gr-' + g.id}><b>{g.id}</b><span>{g.acts.join(', ')}</span><span className="c4-mono">rho {g.rho}</span><span className="c4-grow" /><Btn kind="link" onClick={() => upd({ groups: s.groups.filter((x: any) => x.id !== g.id) })}>{t('ws.mc.remove')}</Btn></div>)}
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 6, fontSize: 12 }}><Txt value={gr.id} onChange={(v: any) => setGr({ ...gr, id: v })} width={60} placeholder="ID" testid="f66-gr-id" /><Txt value={gr.acts} onChange={(v: any) => setGr({ ...gr, acts: v })} width={120} placeholder={t('ws.mc.e_acts')} testid="f66-gr-acts" />rho<Num value={gr.rho} step={0.1} min={0} max={1} width={56} onChange={(v: any) => setGr({ ...gr, rho: v })} /><Btn onClick={addGroup} disabled={ro} data-testid="f66-gr-add">{t('ws.mc.add')}</Btn></div>
          </Sec>
          <Sec title={t('ws.mc.cr_title')} testid="f66-common">
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', fontSize: 12 }}>
              {t('ws.mc.cr_upper')}<Num value={s.limits.upper} width={52} onChange={(v: any) => upd({ limits: { ...s.limits, upper: v } })} testid="f66-lim-upper" />
              {t('ws.mc.cr_avg')}<Num value={s.limits.average} width={52} onChange={(v: any) => upd({ limits: { ...s.limits, average: v } })} testid="f66-lim-avg" />
              {t('ws.mc.cr_classes')}{s.classes.map((c: any, i: any) => <Num key={i} value={c} width={46} min={0} max={100} onChange={(v: any) => upd({ classes: s.classes.map((x: any, j: any) => (j === i ? v : x)) })} testid={'f66-cls-' + i} />)}</div>
            <table className="c4-tbl" style={{ marginTop: 6 }}><thead><tr><th>ID</th><th className="n">%</th><th>{t('ws.mc.cr_class')}</th><th className="n">{t('ws.mc.cr_impact')}</th><th className="n">{t('ws.mc.cr_score')}</th><th>{t('ws.mc.cr_level')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
              <tbody>{commonRisks(s).map((r: any) => <tr key={r.id} data-testid={'f66-cr-' + r.id}><td><b>{r.id}</b></td><td className="n">{r.prob}</td><td>{r.cls}</td><td className="n">{r.impact}</td><td className="n">{r.score}</td><td><Chip kind={r.level === 'upper' ? 'bad' : r.level === 'average' ? 'warn' : 'good'}>{t('ws.mc.lv_' + r.level)}</Chip></td><td>{r.common ? <Chip>{t('ws.mc.cr_common')}</Chip> : null}</td></tr>)}</tbody></table>
          </Sec>
          {view ? (<>
            <Sec title={t('ws.mc.trig_title')} testid="f66-trigger">
              {triggerChart(view.res).length ? <HBars fmt={(v: any) => Math.round(v * 100) + ' %'} max={1} rows={triggerChart(view.res).map((x: any) => ({ label: x.id, value: x.share, sub: x.fired + ' / ' + x.n }))} /> : <div className="c4-note">{t('ws.mc.trig_none')}</div>}
            </Sec>
            <Sec title={t('ws.mc.per_title')} testid="f66-periods">
              {riskPeriods(view.res, view.project).map((p: any) => <div key={p.id} className="c4-row"><b>{p.id}</b><span className="c4-mono">{p.from} - {p.to} wd</span></div>)}
              <div className="c4-note" style={{ marginTop: 4 }}>{t('ws.mc.per_note')}</div>
            </Sec>
            <Sec title={t('ws.mc.area_title')} testid="f66-areas">
              <table className="c4-tbl"><thead><tr><th>{t('ws.mc.area')}</th><th className="n">#</th><th className="n">{t('ws.mc.area_crit')}</th><th>{t('ws.mc.e_events')}</th></tr></thead>
                <tbody>{areas(view.res, view.project).map((a: any) => <tr key={a.area}><td><b>{a.area}</b></td><td className="n">{a.n}</td><td className="n">{a.maxCrit.toFixed(2)}</td><td>{a.events.join(', ')}</td></tr>)}</tbody></table>
            </Sec>
          </>) : null}
        </>) : null}

        {tab === 'data' ? (!view ? <NoRun /> : (
          <Sec title={t('ws.mc.d_title')} testid="f66-data" right={<Btn onClick={() => saveText(api, dataFileName(view.res), dataCsv(view.res))} data-testid="f66-csv">{t('ws.mc.d_csv')}</Btn>}>
            <div className="c4-stamp" data-testid="f66-csvname">{dataFileName(view.res)}</div>
            <table className="c4-tbl"><tbody>{dataTable(view.res).slice(0, 13).map((r: any, i: any) => i === 0 ? <tr key={i}>{r.map((c: any) => <th key={c} className="n">{c}</th>)}</tr> : <tr key={i}>{r.map((c: any, j: any) => <td key={j} className="n">{c}</td>)}</tr>)}</tbody></table>
            <div className="c4-note">{t('ws.mc.d_note', { n: view.res.iterations })}</div>
          </Sec>
        )) : null}

        {tab === 'views' ? (<>
          <Sec title={t('ws.mc.v_title')} testid="f66-views">
            {viewStatus().map((v: any) => <div key={v.id} className="c4-row" data-testid={'f66-view-' + v.id}><b>{t('ws.mc.view_' + snake(v.id))}</b><Chip kind={v.status === 'built' ? 'good' : v.status === 'partial' ? 'warn' : 'na'}>{t('ws.mc.st_' + v.status)}</Chip><span className="c4-muted">{v.why}</span></div>)}
          </Sec>
          <Sec title={t('ws.mc.det_title')} testid="f66-determinism" right={<Btn onClick={verify} disabled={busy != null} data-testid="f66-verify">{t('ws.mc.det_run')}</Btn>}>
            {det ? <div className={'c4-stamp ' + (det.identical ? 'c4-good' : 'c4-bad')} data-testid="f66-detline">{determinismLine(det)}</div> : <div className="c4-note">{t('ws.mc.det_note')}</div>}
          </Sec>
          <Sec title={t('ws.mc.hist_title')} testid="f66-runs">
            {s.runs.length > 1 ? (() => {   // QSR-014: the latest run against the previous assessment
              const c: any = compareRuns(s.runs[s.runs.length - 2], s.runs[s.runs.length - 1]), sg: any = (x: any) => (x == null ? '—' : (x > 0 ? '+' : '') + f1(x)), ch: any = c.changed, n: any = (l: any) => (l ? l.length : '?');
              return <div className="c4-note" data-testid="f66-run-cmp">{t('ws.k3.cmp', { p50: sg(c.p[50]), p80: sg(c.p[80]) })} {!ch ? '' : c.sameInputs ? t('ws.k3.cmp_same') : t('ws.k3.cmp_diff', { s: ch.settings.join(', ') || '0', i: n(ch.inputs), e: n(ch.events), g: n(ch.groups), sch: t(ch.schedule ? 'ws.k3.sch_changed' : 'ws.k3.sch_same') })}</div>;
            })() : null}
            {s.runs.length ? s.runs.slice().reverse().map((r: any, i: any) => <div key={i} className="c4-row c4-mono">{r.inputs ? <Btn kind="link" onClick={() => saveText(api, 'mc-run-' + (r.fingerprint || i) + '.json', JSON.stringify(r, null, 1), 'application/json')} data-testid={'f66-run-json-' + i}>{t('ws.k3.run_json')}</Btn> : null}{r.at ? r.at.slice(0, 16).replace('T', ' ') + ' · ' : ''}seed {r.seed} · {r.iterations} · {t('ws.mc.mode_' + r.mode)} · P50 {f1(r.p[50])} · P80 {f1(r.p[80])} · {r.fingerprint}</div>) : <div className="c4-note">{t('ws.mc.hist_none')}</div>}
          </Sec>
        </>) : null}
      </div>
    </div>
  );
}
