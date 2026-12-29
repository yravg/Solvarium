import Delivery from '../views/whatif/Delivery.jsx';
import { solutionSpec } from '../views/whatif/deliverySources.js';
// Explore scenarios in the Development run panel (C6), laid out like ALICE's Explore Scenarios page: a scatter of solutions per scenario (calendar days
// against cost, Plot / Hide chips, a Pareto line each) on the left; on the right the editor of the selected scenario (Name, Describe, Reset, Find
// Solutions, Saturate, tabs LABOR / EQUIPMENT / MATERIALS / RATES, Set Workforce Limit, # Available and $/Crew/Hr per crew). Compare Solutions puts two
// points side by side. Solutions are drawn as they are found. Logic: agent/workflow/explore.js + scenarioEditor.ts (pure); devFolder.ts loads and applies.
import React, { useEffect, useRef, useState } from 'react';
import type { ReactNode, ChangeEvent } from 'react';
import { Btn } from './a1.jsx';
import { getLocale, tr } from '../i18n/index.js';
import { exploreRun, exploreApply } from './devFolder.ts';
import { solutionStream, compareSolutions, solutionDetail, solutionProject, otFactor } from '../agent/workflow/explore.js';
import { openFeature } from '../workspace/open.js';
import './g46Strings.ts';
import { diffReport } from '../analysis/forensics/diffReport.ts';
import { DiffReportPanel } from '../views/analysis/forensics/DiffReportPanel.jsx';
import { editorFor, editorFromLevers, editorReduce, leversOf, rowsOf, lockedNames, scenarioTitle } from '../agent/workflow/scenarioEditor.ts';
import type { EditorAction, EditorCrewRow, EditorRows, ScenarioEditorState, ScenarioLevers } from '../agent/workflow/scenarioEditor.ts';

const BtnComp = Btn as (props: Record<string, any>) => React.ReactElement;
const DeliveryComp = Delivery as (props: Record<string, any>) => React.ReactElement;

export interface ExploreSolution {
  finish: number;
  calendarDays: number;
  cost: number;
  peak: number;
  [key: string]: any;
}

export interface ExploreSeriesItem {
  id: string;
  name: string;
  describe: string;
  levers: ScenarioLevers;
  ed: ScenarioEditorState;
  solutions: ExploreSolution[];
  hidden: boolean;
  found?: string;
  working?: boolean;
  i?: number;
}

export interface ExplorePointRef {
  sid: string;
  i: number;
}

export interface ExploreRunData {
  project: Record<string, any>;
  startDate?: string;
  presets: Array<{ id: string; name: string; describe: string; levers: ScenarioLevers }>;
  own?: boolean;
  [key: string]: any;
}

export interface ExploreProps {
  row: Record<string, any>;
  pv: Record<string, any>;
  onSaved?: () => void;
}

type EditorTab = 'labor' | 'equipment' | 'materials' | 'rates';

const COLORS = ['#1f77b4', '#d95f02', '#2ca02c', '#9467bd', '#c9a100', '#17becf']; // one per what-if; the base plan is the hollow ring
const MAX_SCEN = 8, N_SOL = 24;
const money = (v: number): string => Math.round(v).toLocaleString('en-GB');
const kmoney = (v: number): string => (Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(v % 1e6 ? 1 : 0) + 'M' : Math.round(v / 1e3) + 'k');
const sg = (n: number): string => (n > 0 ? '+' : '') + n;
const reduced = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const tick = (): Promise<void> => new Promise(r => setTimeout(r, reduced() ? 0 : 16));
const colorOf = (i: number): string => (i ? COLORS[(i - 1) % COLORS.length] : 'currentColor');

function exportP6(ex: ExploreRunData, levers: ScenarioLevers, sol: ExploreSolution): void {
  openFeature('F12', { format: 'xer', project: solutionProject(ex.project, levers, sol), startISO: ex.startDate || ex.project.startDate, token: Date.now() });
}

/** non-dominated points (sooner and cheaper), left to right. */
const front = (sols: ExploreSolution[]): ExploreSolution[] => { const out: ExploreSolution[] = []; let best = Infinity; for (const x of [...sols].sort((a, b) => a.calendarDays - b.calendarDays || a.cost - b.cost)) if (x.cost < best) { best = x.cost; out.push(x); } return out; };
const ticks = (lo: number, hi: number, n = 5): number[] => Array.from({ length: n }, (_, i) => lo + ((hi - lo) * i) / (n - 1));

interface ScatterProps {
  series: ExploreSeriesItem[];
  hot: ExplorePointRef | null;
  pick: ExplorePointRef | null;
  picks: ExplorePointRef[];
  onPick: (p: ExplorePointRef) => void;
  onHot: (p: ExplorePointRef | null) => void;
}

function Scatter({ series, hot, pick, picks, onPick, onHot }: ScatterProps) {
  const pts = series.flatMap((s, si) => (s.hidden ? [] : s.solutions.map((x, i) => ({ x, si, i, sid: s.id, name: s.name }))));
  if (!pts.length) return <div className="project-meta ex-empty" data-testid="ex-scatter-empty">{tr('ws.dv.ex_scatter_empty')}</div>;
  const W = 560, H = 300, L = 58, B = 40, T = 12, R = 14, xs = pts.map(p => p.x.calendarDays), ys = pts.map(p => p.x.cost);
  const pad = (a: number, b: number): [number, number] => [a - (b - a || a * 0.1 || 1) * 0.06, b + (b - a || a * 0.1 || 1) * 0.06];
  const [x0, x1] = pad(Math.min(...xs), Math.max(...xs)), [y0, y1] = pad(Math.min(...ys), Math.max(...ys));
  const sx = (v: number): number => L + ((v - x0) / (x1 - x0)) * (W - L - R), sy = (v: number): number => H - B - ((v - y0) / (y1 - y0)) * (H - B - T);
  const is = (q: ExplorePointRef | null, p: ExplorePointRef): boolean => !!q && q.sid === p.sid && q.i === p.i;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={tr('ws.dv.ex_scatter')} data-testid="ex-scatter" className="ex-svg">
      {ticks(x0, x1).map(v => <g key={'x' + v}><line x1={sx(v)} x2={sx(v)} y1={T} y2={H - B} stroke="currentColor" opacity=".1" /><text x={sx(v)} y={H - B + 14} fontSize="10" textAnchor="middle" fill="currentColor">{Math.round(v)}</text></g>)}
      {ticks(y0, y1).map(v => <g key={'y' + v}><line x1={L} x2={W - R} y1={sy(v)} y2={sy(v)} stroke="currentColor" opacity=".1" /><text x={L - 5} y={sy(v) + 3} fontSize="10" textAnchor="end" fill="currentColor">{kmoney(v)}</text></g>)}
      <text x={(L + W - R) / 2} y={H - 6} fontSize="11" textAnchor="middle" fill="currentColor">{tr('ws.dv.ex_axis_days')}</text>
      <text x={12} y={(T + H - B) / 2} fontSize="11" textAnchor="middle" fill="currentColor" transform={`rotate(-90 12 ${(T + H - B) / 2})`}>{tr('ws.dv.ex_axis_cost')}</text>
      {series.map((s, si) => (s.hidden || s.solutions.length < 2 ? null : <polyline key={'f' + s.id} data-testid={'ex-front-' + s.id} fill="none" stroke={colorOf(si)} strokeWidth="1.5" opacity=".55" strokeDasharray={si ? undefined : '4 3'} points={front(s.solutions).map(x => `${sx(x.calendarDays)},${sy(x.cost)}`).join(' ')} />))}
      {pts.map(p => {
        const c = colorOf(p.si), on = is(pick, p) || picks.some(q => is(q, p)), h = is(hot, p);
        return <circle key={p.sid + p.i} className="ex-pt" cx={sx(p.x.calendarDays)} cy={sy(p.x.cost)} r={on ? 8 : h ? 7 : 5.5} tabIndex={0} role="button" data-testid={`ex-pt-${p.sid}-${p.i}`}
          aria-label={`${p.name}: ${p.x.calendarDays} ${tr('ws.dv.ex_days')}, ${money(p.x.cost)}, ${tr('ws.dv.ex_peak', { n: p.x.peak })}`} aria-pressed={!!on}
          onClick={() => onPick({ sid: p.sid, i: p.i })} onMouseEnter={() => onHot({ sid: p.sid, i: p.i })} onMouseLeave={() => onHot(null)} onFocus={() => onHot({ sid: p.sid, i: p.i })} onBlur={() => onHot(null)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick({ sid: p.sid, i: p.i }); } }}
          fill={p.si ? c : 'none'} fillOpacity=".65" stroke={on ? 'currentColor' : c} strokeWidth={p.si && !on ? 1 : 2} style={{ cursor: 'pointer' }} />;
      })}
    </svg>
  );
}

const ICON: Record<EditorTab, ReactNode> = { // coloured tab icons (the app's toolbar rule: never monochrome)
  labor: <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="8" cy="8" r="3.2" fill="#1f77b4" /><circle cx="16.5" cy="9" r="2.6" fill="#2ca02c" /><path d="M2.5 20c0-3.6 2.5-6 5.5-6s5.5 2.4 5.5 6z" fill="#1f77b4" /><path d="M13.5 20c0-2.8 1.5-5 3.5-5s4.5 2.2 4.5 5z" fill="#2ca02c" /></svg>,
  equipment: <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 20h16v-2H4z" fill="#d95f02" /><path d="M6 17V8l9-5v5l-4 2v7z" fill="#c9a100" /><circle cx="17" cy="17" r="2.2" fill="#d95f02" /></svg>,
  materials: <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 9l9-5 9 5v9l-9 4-9-4z" fill="#9467bd" /><path d="M3 9l9 4 9-4M12 13v9" stroke="#fff" strokeWidth="1.2" fill="none" /></svg>,
  rates: <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="13" r="8" fill="#17becf" /><path d="M12 13V7M12 13l4 3" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" /><rect x="9" y="2" width="6" height="2.4" rx="1" fill="#17becf" /></svg>,
};
const TABS: readonly EditorTab[] = ['labor', 'equipment', 'materials', 'rates'];

function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="ex-field"><span>{label}</span>{children}</label>; }

interface EditorProps {
  project: Record<string, any>;
  scen: ExploreSeriesItem;
  rows: EditorRows;
  onEdit: (action: EditorAction) => void;
  onFind: () => void;
  onReset: () => void;
  busy: boolean;
  stale: boolean;
  rk: number;
}

function Editor({ project, scen, rows, onEdit, onFind, onReset, busy, stale, rk }: EditorProps) {
  const [tab, setTab] = useState<EditorTab>('labor'), ed = scen.ed, k = (id: string) => `${scen.id}-${rk}-${id}`;
  const num = (type: EditorAction['type'], id: string) => (e: ChangeEvent<HTMLInputElement>) => onEdit({ type, id, value: e.target.value });
  const lockable = rows.labor.filter(r => !r.pool).concat(rows.equipment);
  const kept = lockedNames(project.resources, ed.locked);
  const except = ed.saturate && kept.length ? tr('ws.dv.ex_sat_except', { names: kept.join(', ') }) : '';
  const crew = (r: EditorCrewRow) => (
    <div className="ex-crew" key={r.id} data-testid={'ex-crew-' + r.id}>
      <Field label={tr('ws.dv.ex_crew')}><input readOnly value={r.name} aria-label={tr('ws.dv.ex_crew')} /></Field>
      <Field label={tr('ws.dv.ex_avail')}>{r.pool ? <input readOnly disabled value={ed.limit ?? '-'} data-testid={'ex-avail-' + r.id} aria-label={tr('ws.dv.ex_avail')} title={tr('ws.dv.ex_pool_hint')} />
        : <input key={k('a' + r.id)} type="number" min="1" step="1" defaultValue={ed.avail[r.id] ?? r.avail ?? ''} data-testid={'ex-avail-' + r.id} onChange={num('avail', r.id)} />}</Field>
      <Field label={tr('ws.dv.ex_rate')}><input key={k('r' + r.id)} type="number" min="0" step="any" defaultValue={ed.rate[r.id] ?? r.rate} data-testid={'ex-rate-' + r.id} onChange={num('rate', r.id)} /></Field>
    </div>
  );
  return (
    <div className="ex-editor" data-testid="ex-editor">
      <div className="ex-head">
        <Field label={tr('ws.dv.ex_name')}><input key={k('name')} defaultValue={ed.name} data-testid="ex-name" onChange={(e) => onEdit({ type: 'name', value: e.target.value })} /></Field>
        <BtnComp data-testid="ex-reset" onClick={onReset}>{tr('ws.dv.ex_reset')}</BtnComp>
        <BtnComp primary data-testid="ex-editor-find" disabled={busy} onClick={onFind}>{tr('ws.dv.ex_find_sol')}</BtnComp>
      </div>
      <div className="project-meta" data-testid="ex-describe">{except || ed.describe || tr('ws.dv.ex_base_desc')}{stale ? <b className="ex-stale"> · {tr('ws.dv.ex_stale')}</b> : null}</div>
      <BtnComp data-testid="ex-describe-from" onClick={() => onEdit({ type: 'from-settings', lang: getLocale() || undefined })}>{tr('ws.dv.ex_describe_from')}</BtnComp>
      <BtnComp data-testid="ex-saturate" aria-pressed={ed.saturate} className="ex-chip" onClick={() => onEdit({ type: 'saturate', value: !ed.saturate })}>{tr('ws.dv.ex_saturate')}</BtnComp>
      {lockable.length ? <div role="group" aria-label={tr('ws.dv.ex_keep')} data-testid="ex-locks">{lockable.map(r => (
        <label key={r.id} className="ex-lock"><input type="checkbox" data-testid={'ex-lock-' + r.id} checked={(ed.locked || []).includes(r.id)} disabled={!ed.saturate} onChange={() => onEdit({ type: 'lock', id: r.id })} /><span>{r.name}</span><span>{tr('ws.dv.ex_keep')}</span></label>
      ))}</div> : null}
      {ed.saturate && lockable.length > 0 && lockable.every(r => (ed.locked || []).includes(r.id)) ? <p role="status" data-testid="ex-sat-noop">{tr('ws.dv.ex_sat_noop')}</p> : null}
      <div role="tablist" aria-label={tr('ws.dv.ex_tabs')} className="ex-tabs">
        {TABS.map(t => <button key={t} type="button" role="tab" id={'ex-tab-' + t} aria-selected={tab === t} aria-controls="ex-tabpanel" data-testid={'ex-tab-' + t} onClick={() => setTab(t)}>{ICON[t]}<span>{tr('ws.dv.ex_tab_' + t)}</span></button>)}
      </div>
      <div role="tabpanel" id="ex-tabpanel" aria-labelledby={'ex-tab-' + tab} className="ex-tabpanel">
        {tab === 'labor' ? <>
          <Field label={tr('ws.dv.ex_limit')}><input key={k('limit')} type="number" min="1" step="1" placeholder="∞" defaultValue={ed.limit ?? ''} data-testid="ex-limit" onChange={(e) => onEdit({ type: 'limit', value: e.target.value })} /></Field>
          {rows.labor.map(crew)}
          <Field label={tr('ws.dv.ex_ot')}>
            <select data-testid="ex-ot" value={ed.overtime || ''} disabled={!otFactor(project)} title={otFactor(project) ? undefined : tr('ws.dv.ex_ot_none')} onChange={(e) => onEdit({ type: 'overtime', value: e.target.value || null })}>
              <option value="">{tr('ws.dv.ex_ot_off')}</option><option value="*">{tr('ws.dv.ex_ot_all')}</option>
              {rows.labor.concat(rows.equipment).filter(r => !r.pool).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Field>
        </> : null}
        {tab === 'equipment' ? (rows.equipment.length ? rows.equipment.map(crew) : <div className="project-meta">{tr('ws.dv.ex_none')}</div>) : null}
        {tab === 'materials' ? (rows.materials.length ? rows.materials.map(m => (
          <div className="ex-crew" key={m.id}>
            <Field label={tr('ws.dv.ex_material')}><input readOnly value={m.name} aria-label={tr('ws.dv.ex_material')} /></Field>
            <Field label={tr('ws.dv.ex_stock')}><input key={k('m' + m.id)} type="number" min="0" defaultValue={ed.mat[m.id] ?? m.qty ?? ''} data-testid={'ex-mat-' + m.id} onChange={num('mat', m.id)} /></Field>
            <Field label={tr('ws.dv.ex_lead')}><input key={k('l' + m.id)} type="number" min="0" step="1" defaultValue={ed.lead[m.id] ?? 0} data-testid={'ex-lead-' + m.id} onChange={num('lead', m.id)} /></Field>
          </div>)) : <div className="project-meta">{tr('ws.dv.ex_no_materials')}</div>) : null}
        {tab === 'rates' ? (rows.rates.length ? rows.rates.map(r => (
          <div className="ex-crew" key={r.id}>
            <Field label={tr('ws.dv.ex_prodrate')}><input readOnly value={r.name} aria-label={tr('ws.dv.ex_prodrate')} /></Field>
            <Field label={tr('ws.dv.ex_value')}><input key={k('p' + r.id)} type="number" min="0" step="any" defaultValue={ed.prod[r.id] ?? r.value} data-testid={'ex-prod-' + r.id} onChange={num('prod', r.id)} /></Field>
          </div>)) : <div className="project-meta">{tr('ws.dv.ex_no_rates')}</div>) : null}
      </div>
      {ed.error ? <div className="error" role="alert" data-testid="ex-ed-err">{tr('ws.dv.ex_refused', { reason: ed.error })}</div> : null}
    </div>
  );
}

const Hist = ({ hist, max, label }: { hist: number[]; max: number; label: string }) => (
  <div className="ex-hist" role="img" aria-label={label} data-testid="ex-hist">{hist.map((v, i) => <i key={i} style={{ height: (max ? (v / max) * 100 : 0) + '%' }} title={String(v)} />)}</div>
);

interface CompareProps {
  ex: ExploreRunData;
  series: ExploreSeriesItem[];
  picks: ExplorePointRef[];
  onApply: (p: ExplorePointRef) => void;
  busy: boolean;
}

/** two solutions side by side: finish, cost, peak crews, the crew histogram and the activities whose starts differ most. */
function Compare({ ex, series, picks, onApply, busy }: CompareProps) {
  const [report, setReport] = useState<Record<string, any> | null>(null);
  const pickKey = picks.map(p => p.sid + ':' + p.i).join('|');
  useEffect(() => { setReport(null); }, [pickKey]);
  const [A, B] = picks.map(p => { const s = series.find(x => x.id === p.sid)!; return { s, sol: s.solutions[p.i], name: s.name }; });
  const span = Math.max(A.sol.calendarDays, B.sol.calendarDays), da = solutionDetail(ex.project, A.s.levers, A.sol, 12, span), db = solutionDetail(ex.project, B.s.levers, B.sol, 12, span);
  const hmax = Math.max(1, ...da.hist, ...db.hist), d = compareSolutions(A.sol, B.sol), nm = new Map<string, string>(ex.project.activities.map((a: Record<string, any>) => [a.id, a.name || a.id]));
  const diffs = ex.project.activities.map((a: Record<string, any>) => ({ id: a.id as string, d: (db.S[a.id] ?? 0) - (da.S[a.id] ?? 0) })).filter((x: { id: string; d: number }) => x.d).sort((x: { d: number }, y: { d: number }) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 5);
  const openReport = () => {
    const start = ex.startDate || ex.project.startDate || '2024-07-15';
    try {
      const ra = { label: A.name, project: solutionProject(ex.project, A.s.levers, A.sol), startDate: start };
      const rb = { label: B.name, project: solutionProject(ex.project, B.s.levers, B.sol), startDate: start };
      setReport(diffReport(ra, rb, { locale: getLocale() || undefined, finishDays: d.days, costA: A.sol.cost, costB: B.sol.cost, peakA: da.peak, peakB: db.peak }));
    } catch (err) {
      setReport({ summary: { error: (err as Error).message, identical: false, missing: null }, metrics: [], changes: {}, markdown: tr('diffreport.failed', { error: (err as Error).message }) });
    }
  };
  const card = (X: typeof A, det: { peak: number; hist: number[] }, tid: string, p: ExplorePointRef) => (
    <div className="ex-cmp-card" data-testid={tid}>
      <b>{X.name}</b>
      <dl><dt>{tr('ws.dv.ex_cmp_finish')}</dt><dd>{X.sol.finish} {tr('ws.dv.ex_wd')} · {X.sol.calendarDays} {tr('ws.dv.ex_days')}</dd>
        <dt>{tr('ws.dv.ex_cmp_cost')}</dt><dd>{money(X.sol.cost)}</dd><dt>{tr('ws.dv.ex_cmp_peak')}</dt><dd>{det.peak}</dd></dl>
      <Hist hist={det.hist} max={hmax} label={tr('ws.dv.ex_cmp_hist') + ': ' + X.name} />
      <BtnComp data-testid={'ex-apply-' + tid.slice(-1)} disabled={busy} onClick={() => onApply(p)}>{tr('ws.dv.ex_apply')}</BtnComp>
      <DeliveryComp test={'ex-present-' + tid.slice(-1)} make={() => solutionSpec(ex.project, ex.startDate || ex.project.startDate, [{ name: X.name, levers: X.s.levers, sol: X.sol }], { name: X === B ? A.name : B.name, levers: (X === B ? A : B).s.levers, sol: (X === B ? A : B).sol })} />
      <BtnComp data-testid={'ex-export-' + tid.slice(-1)} onClick={() => exportP6(ex, X.s.levers, X.sol)}>{tr('ws.dv.ex_export_p6')}</BtnComp>
    </div>
  );
  return (
    <section className="ex-cmp" data-testid="ex-cmp" aria-label={tr('ws.dv.ex_compare')}>
      <div className="ex-cmp-grid">{card(A, da, 'ex-cmp-a', picks[0])}{card(B, db, 'ex-cmp-b', picks[1])}</div>
      <div className="project-meta" data-testid="ex-cmp-delta">{tr('ws.dv.ex_cmp_delta', { cd: sg(d.calendarDays), cost: sg(Math.round(d.cost)), peak: sg(db.peak - da.peak) })}</div>
      <h4 className="pj-detail-h">{tr('ws.dv.ex_cmp_diff')}</h4>
      {diffs.length ? <ul className="dv-lines" data-testid="ex-cmp-diff">{diffs.map((x: { id: string; d: number }) => <li key={x.id}>{nm.get(x.id)}: {tr('ws.dv.ex_cmp_starts', { d: sg(x.d) })}</li>)}</ul> : <div className="project-meta">{tr('ws.dv.ex_cmp_same')}</div>}
      <div className="ex-top"><BtnComp data-testid="ex-cmp-report" onClick={openReport}>{tr('diffreport.report')}</BtnComp></div>
      {report ? <DiffReportPanel report={report} onClose={() => setReport(null)} /> : null}
    </section>
  );
}

/** "Explore scenarios": the principal planner's what-ifs, a cloud of crew-allocation solutions each; edit a scenario, find its solutions, compare two points. */
export function Explore({ row, pv, onSaved }: ExploreProps) {
  const [ex, setEx] = useState<ExploreRunData | null>(null), [series, setSeries] = useState<ExploreSeriesItem[]>([]), [sel, setSel] = useState('base'), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [msg, setMsg] = useState('');
  const [hot, setHot] = useState<ExplorePointRef | null>(null), [pick, setPick] = useState<ExplorePointRef | null>(null), [cmp, setCmp] = useState(false), [picks, setPicks] = useState<ExplorePointRef[]>([]), [text, setText] = useState(''), [rk, setRk] = useState(0);
  const tok = useRef(0), seq = useRef(0), top = useRef<HTMLElement | null>(null);
  useEffect(() => () => { tok.current++; }, []); // leaving the panel stops a run in progress
  const patch = (id: string, f: Partial<ExploreSeriesItem> | ((s: ExploreSeriesItem) => Partial<ExploreSeriesItem>)) => setSeries(ss => ss.map(s => (s.id === id ? { ...s, ...(typeof f === 'function' ? f(s) : f) } : s)));
  const guard = async <T,>(fn: () => Promise<T>): Promise<T | null> => { setErr(''); setBusy(true); try { return await fn(); } catch (e) { setErr(tr('ws.dv.failed', { error: (e as Error).message })); return null; } finally { setBusy(false); } };

  /** stream the solutions of one scenario into the scatter, one at a time. */
  const solve = async (project: Record<string, any>, s: ExploreSeriesItem, my: number): Promise<boolean> => {
    const lv = s.levers || {};
    patch(s.id, { solutions: [], found: JSON.stringify(lv), working: true });
    let n = 0;
    for (const sol of solutionStream(project, lv, { seed: 1, budget: 60 })) {
      if (my !== tok.current) return false;
      patch(s.id, (c) => ({ solutions: [...c.solutions, sol] }));
      if (++n >= N_SOL) break;
      await tick();
    }
    patch(s.id, { working: false });
    return true;
  };
  const newScen = (project: Record<string, any>, name: string, describe: string, levers: ScenarioLevers, i: number): ExploreSeriesItem => ({ id: levers._id || `s${++seq.current}`, name, describe, levers, ed: editorFromLevers(project, levers, name, describe), solutions: [], hidden: false, i });
  const find = async () => {
    const my = ++tok.current;
    setMsg(''); setPick(null); setPicks([]); setCmp(false);
    await guard(async () => {
      const e = (await exploreRun(pv, row as any)) as ExploreRunData, project = e.project;
      const base: ExploreSeriesItem = { id: 'base', name: tr('ws.dv.ex_base'), describe: '', levers: {}, ed: editorFor(project, { name: tr('ws.dv.ex_base') }), solutions: [], hidden: false };
      const scens: ExploreSeriesItem[] = e.presets.map((w) => ({ id: w.id, name: w.name, describe: w.describe, levers: w.levers, ed: editorFromLevers(project, w.levers, w.name, w.describe), solutions: [], hidden: false }));
      setEx(e); setSeries([base, ...scens]); requestAnimationFrame(() => top.current && top.current.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' })); setSel(scens[0] ? scens[0].id : 'base'); setRk(r => r + 1);
      for (const s of [base, ...scens]) if (!(await solve(project, s, my))) return;
    });
  };
  const edit = (id: string, action: EditorAction) => patch(id, (s) => ({ ed: editorReduce(ex!.project, s.ed, action) }));
  const cur = series.find(s => s.id === sel) || series[0];
  const stale = !!ex && !!cur && cur.id !== 'base' && cur.found !== JSON.stringify(leversOf(ex.project, cur.ed));
  const findOne = () => guard(async () => {
    if (!ex || !cur) return;
    const lv = leversOf(ex.project, cur.ed), title = scenarioTitle(ex.project, cur.ed), s = { ...cur, levers: lv };
    patch(cur.id, { levers: lv, describe: cur.ed.describe || title || cur.describe, name: cur.ed.name || cur.name });
    await solve(ex.project, s, ++tok.current);
  });
  const labelOf = (s: ExploreSeriesItem): string => {
    const names = ex && s.ed && s.ed.saturate ? lockedNames(ex.project.resources, s.ed.locked) : [];
    return names.length ? tr('ws.dv.ex_sat_except', { names: names.join(', ') }) : s.name;
  };
  const addScen = async (levers: ScenarioLevers, name: string, describe: string) => {
    if (!ex) return;
    const s = newScen(ex.project, name, describe, levers, series.length);
    setSeries(ss => [...ss, s]); setSel(s.id);
    await guard(() => solve(ex.project, s, ++tok.current));
  };
  const addBlank = () => addScen({}, tr('ws.dv.ex_whatif_n', { n: series.length }), '');
  const readText = () => { // the sentence fills the selected scenario's editor
    if (!ex || !cur) return;
    const next = editorReduce(ex.project, cur.ed, { type: 'text', value: text });
    patch(cur.id, { ed: next }); if (!next.error) { setText(''); setRk(r => r + 1); }
  };
  const addText = async () => {
    if (!ex) return;
    const next = editorReduce(ex.project, editorFor(ex.project), { type: 'text', value: text });
    if (next.error) { setErr(tr('ws.dv.ex_refused', { reason: next.error })); return; }
    setErr(''); setText('');
    await addScen(leversOf(ex.project, next), next.name, next.describe);
  };
  const onPick = (p: ExplorePointRef) => {
    if (!cmp) { setPick(p); return; }
    setPicks(ps => (ps.some(q => q.sid === p.sid && q.i === p.i) ? ps : [...ps, p].slice(-2)));
  };
  const apply = (p: ExplorePointRef) => guard(async () => {
    const s = series.find(x => x.id === p.sid)!;
    const r = await exploreApply(pv, row as any, ex as any, s, s.solutions[p.i]);
    setMsg(tr('ws.dv.ex_applied', { label: r.label, code: r.code })); if (onSaved) onSaved();
  });

  const sels = pick ? series.find(s => s.id === pick.sid) : undefined, sol = sels && pick ? sels.solutions[pick.i] : undefined, base = series[0] && series[0].solutions.length ? series[0].solutions.reduce((b, s) => (s.finish < b.finish ? s : b)) : null;
  const d = sol && base ? compareSolutions(base, sol) : null, hs = hot ? series.find(s => s.id === hot.sid) : undefined, hsol = hs && hot ? hs.solutions[hot.i] : undefined;
  const rows = ex && cur ? rowsOf(ex.project) : null, shown = series.filter(s => s.solutions.length);
  return (
    <section ref={top} aria-label={tr('ws.dv.explore_hd')} data-testid="dev-explore" data-wide={ex ? '1' : undefined} className="ex-wrap">
      <h3 className="pj-detail-h">{tr('ws.dv.explore_hd')}</h3>
      <div className="ex-top">
        <BtnComp data-testid="ex-find" disabled={busy} onClick={find}>{tr(busy && !ex ? 'ws.dv.running' : ex ? 'ws.dv.ex_again' : 'ws.dv.ex_find')}</BtnComp>
        {ex ? <BtnComp data-testid="ex-compare" aria-pressed={cmp} disabled={shown.length < 1} onClick={() => { setCmp(c => !c); setPicks([]); }}>{tr('ws.dv.ex_compare')}</BtnComp> : null}
        {ex ? <BtnComp primary data-testid="ex-newwhatif" disabled={busy || series.length > MAX_SCEN} onClick={addBlank}>{tr('ws.dv.ex_whatif')}</BtnComp> : null}
      </div>
      {err ? <div className="error" role="alert" data-testid="ex-err">{err}</div> : null}
      {msg ? <div className="project-meta" role="status" data-testid="ex-applied">{msg}</div> : null}
      {ex ? <>
        <div className="ex-grid">
          <div className="ex-left">
            <div className="ex-legend" role="group" aria-label={tr('ws.dv.ex_legend')}>{series.map((s, si) => (
              <button key={s.id} type="button" className="ex-chip-plot" data-testid={'ex-legend-' + s.id} aria-pressed={!s.hidden} title={`${labelOf(s)}: ${s.hidden ? tr('ws.dv.ex_plot') : tr('ws.dv.ex_hide')}`} onClick={() => patch(s.id, { hidden: !s.hidden })}>
                <span className="dv-swatch" aria-hidden="true" style={{ background: !s.hidden && si ? colorOf(si) : 'transparent', borderColor: colorOf(si) }} /> {labelOf(s)}</button>))}</div>
            <Scatter series={series.map(s => ({ ...s, name: labelOf(s) }))} hot={hot} pick={cmp ? null : pick} picks={picks} onPick={onPick} onHot={setHot} />
            <div className="project-meta" role="status" aria-live="polite" data-testid="ex-hot">{hsol && hs ? `${labelOf(hs)}: ${tr('ws.dv.ex_finish', { wd: hsol.finish, cd: hsol.calendarDays })} · ${tr('ws.dv.ex_cost', { cost: money(hsol.cost) })} · ${tr('ws.dv.ex_peak', { n: hsol.peak })}` : cmp ? tr('ws.dv.ex_cmp_hint') : ''}</div>
            {sol && sels && d && pick && !cmp ? <div className="ex-pick"><div className="project-meta" role="status" data-testid="ex-pick">{labelOf(sels)}: {tr('ws.dv.ex_finish', { wd: sol.finish, cd: sol.calendarDays })} · {tr('ws.dv.ex_cost', { cost: money(sol.cost) })} · {tr('ws.dv.ex_peak', { n: sol.peak })} · {tr('ws.dv.ex_delta', { cd: sg(d.calendarDays), cost: sg(Math.round(d.cost)) })}</div><BtnComp data-testid="ex-apply" disabled={busy} onClick={() => apply(pick)}>{tr('ws.dv.ex_apply')}</BtnComp><DeliveryComp test="ex-present" make={() => solutionSpec(ex.project, ex.startDate || ex.project.startDate, [{ name: labelOf(sels), levers: sels.levers, sol }], { name: labelOf(series[0]), levers: series[0].levers, sol: base })} /><BtnComp data-testid="ex-export-p6" onClick={() => exportP6(ex, sels.levers, sol)}>{tr('ws.dv.ex_export_p6')}</BtnComp></div>
              : !cmp ? <div className="project-meta">{tr('ws.dv.ex_pickhint')}</div> : null}
          </div>
          <div className="ex-right">
            <h4 className="pj-detail-h" data-testid="ex-count">{tr('ws.dv.ex_scen_n', { n: series.length - 1 })}</h4>
            <div role="radiogroup" aria-label={tr('ws.dv.ex_scen_pick')} className="ex-scen">{series.slice(1).map((s, si) => (
              <button key={s.id} type="button" role="radio" aria-checked={sel === s.id} data-testid={'ex-sel-' + s.id} onClick={() => setSel(s.id)}><span className="dv-swatch" aria-hidden="true" style={{ background: colorOf(si + 1), borderColor: colorOf(si + 1) }} /> {labelOf(s)}</button>))}</div>
            {cur && cur.id !== 'base' && rows ? <Editor project={ex.project} scen={cur} rows={rows} rk={rk} busy={busy} stale={stale} onEdit={(a) => edit(cur.id, a)} onFind={findOne} onReset={() => { edit(cur.id, { type: 'reset' }); setRk(r => r + 1); }} /> : null}
            <Field label={tr('ws.dv.ex_text')}>
              <input data-testid="ex-text" value={text} placeholder={tr('ws.dv.ex_text_ph')} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && text.trim() && cur && cur.id !== 'base') readText(); }} />
            </Field>
            <div className="ex-top">
              <BtnComp data-testid="ex-read" disabled={!text.trim() || !cur || cur.id === 'base'} onClick={readText}>{tr('ws.dv.ex_read')}</BtnComp>
              <BtnComp data-testid="ex-add" disabled={busy || !text.trim() || series.length > MAX_SCEN} onClick={addText}>{tr('ws.dv.ex_add')}</BtnComp>
            </div>
          </div>
        </div>
        {cmp && picks.length === 2 ? <Compare ex={ex} series={series.map(s => ({ ...s, name: labelOf(s) }))} picks={picks} onApply={apply} busy={busy} /> : null}
        <table className="dv-table" aria-label={tr('ws.dv.ex_table')} data-testid="ex-table">
          <thead><tr><th>{tr('ws.dv.ex_what')}</th><th>{tr('ws.dv.ex_n')}</th><th>{tr('ws.dv.ex_range')}</th><th>{tr('ws.dv.ex_best')}</th></tr></thead>
          <tbody>{shown.map(s => {
            const dd = s.solutions.map(x => x.calendarDays), best = s.solutions.reduce((b, x) => (x.finish < b.finish || (x.finish === b.finish && x.cost < b.cost) ? x : b));
            return <tr key={s.id} data-testid={'ex-row-' + s.id}><td>{labelOf(s)}</td><td>{s.solutions.length}</td><td>{Math.min(...dd)}-{Math.max(...dd)} {tr('ws.dv.ex_days')}</td><td>{best.calendarDays} {tr('ws.dv.ex_days')} · {money(best.cost)}</td></tr>;
          })}</tbody>
        </table>
        {ex.own ? null : <div className="project-meta" data-testid="ex-synthetic">{tr('ws.dv.ex_synthetic')}</div>}
      </> : null}
    </section>
  );
}
