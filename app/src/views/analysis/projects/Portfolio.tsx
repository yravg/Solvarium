import React, { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement, ReactNode } from 'react';
import { Th, Mark, Tag, Seg, Head, download } from '../reports/bits.tsx';
import { compareSubmittals, filterSubmittals, sortRows, sortBy, scoreScheme, deficiencyCsv, deficiencyMd, deficiencyText, DEFAULT_GATES, submittalStore, submittalRecords, submittalRecord, registerRow, setRouteStep, submittalCsv, APPROVAL_ROLES, ROUTE_DECISIONS, topRiskCount, daysToNext, TOP_RISK_SCORE, returnTemplateCsv, proposalsFromCsv, applyProposals, acceptNote, dmy, filterProposals, flagged, finishPreview } from '../../../analysis/reports/portfolio.js';
import { runScheme, presetScheme, PRESETS } from '../../../analysis/quality/metrics.js';
import { scheduleOf } from '../../../analysis/quality/schedule.ts';
import { loadSchemes, schemeOfSet } from '../../../analysis/quality/schemeStore.ts';
import { readSchedule } from '../../../io/readSchedule.js';
import { latestCutoff } from '../../../projects/store.ts';
import { tr } from '../../../i18n/index.js';
import GateEditor from './GateEditor.tsx';
import type { GateRules } from './GateEditor.tsx';
import Deficiencies from './Deficiencies.tsx';
import PortfolioDash from './PortfolioDash.tsx';
import ProgressRounds from './ProgressRounds.tsx';
import { listRounds, stageReturn, proposalsOf, rejectProposals, acceptProposals } from '../../../analysis/reports/progressStore.ts';
import { demoEntry } from '../../../projects/demo.ts';
import { keyActivate } from '../../../util/keyActivate.ts';
import { fileStem } from '../../../util/fileStem.ts';

type PortfolioViewMode = 'dashboard' | 'full';

interface PortfolioRow {
  key: string | number;
  name: string;
  sub: string;
  open?: boolean;
  score?: number | string;
  trend: Array<number | null>;
  slip?: string;
  rag?: string;
  ms?: string;
  msSub?: string;
  p80?: string | null;
  p80Sub?: string;
  exp?: ReactNode;
  rev?: string;
  at?: string;
  upd?: string | null;
  status: string;
  stale?: boolean | null;
  single?: boolean;
  error?: string;
  top?: { top: number; open: number } | null;
  dtn?: number | null;
  onScore?: () => void;
  onRun?: () => void;
  onRetry?: (() => void) | null;
  onOpen?: () => void;
  onProjects?: () => void;
  onAsk?: () => void;
}

const TagBadge = Tag as (props: { kind?: string; style?: CSSProperties; children?: ReactNode }) => ReactElement;
const HeadBar = Head as (props: { label?: string; cap?: string | null; children?: ReactNode }) => ReactElement;
const ThCell = Th as (props: { children?: ReactNode }) => ReactElement;
const MarkPill = Mark as (props: { children?: ReactNode }) => ReactElement;
const SegCtrl = Seg as (props: { items: Array<[string, string]>; value: string; onPick: (k: string) => void }) => ReactElement;
const DashView = PortfolioDash as (props: Record<string, any>) => ReactElement;
const RoundsView = ProgressRounds as (props: Record<string, any>) => ReactElement;
const PRESET_MAP = PRESETS as Record<string, { label: string }>;

// Projects · Portfolio (Portfolio.dc.html, F34–F36): portfolio assurance table, submittal gate, progress collection.
const RAGC: Record<string, string> = { red: '#C2410C', amber: '#C08A1E', green: '#2F6B4F' };
const COLS = 'minmax(0, 1fr) 96px 54px 62px 144px 88px 150px 118px 78px';
const Act = ({ label, onClick, children }: { label: string; onClick?: () => void; children: ReactNode }): ReactElement => <button type="button" title={label} aria-label={label} onClick={e => { e.stopPropagation(); onClick && onClick(); }} style={{ width: 20, height: 20, padding: 0, border: '1px solid var(--line-2)', borderRadius: 5, background: 'transparent', fontSize: 10.5, cursor: 'pointer', color: 'var(--ink)' }}>{children}</button>;
// No Monte Carlo run: say so and link to Risk › Results, never a blank or a zero.
const NoSim = ({ onRun }: { onRun?: () => void }): ReactElement => (
  <div><div className="mono" style={{ fontSize: 11, color: 'var(--muted)', fontStyle: 'italic' }}>{tr('projects.no_simulation')}</div>
    <button type="button" data-testid="run-simulation" onClick={e => { e.stopPropagation(); onRun && onRun(); }} style={{ padding: 0, border: 0, background: 'none', fontSize: 10, color: 'var(--ink)', textDecoration: 'underline', cursor: 'pointer' }}>{tr('projects.run_simulation')}</button></div>
);
const arrow = (t: Array<number | null> | undefined): string => { const v = (t || []).filter((x): x is number => x != null); if (v.length < 2) return ''; const d = v[v.length - 1] - v[v.length - 2]; return d > 0 ? '▲' : d < 0 ? '▼' : '▶'; };
const STALE_DAYS = 35; // a data date this far behind the newest one in the list is stale
const Spark = ({ pts, color }: { pts: Array<number | null>; color: string }): ReactElement => {
  const v = pts.filter((x): x is number => x != null); if (v.length < 2) return <svg width="46" height="16" />;
  const lo = Math.min(...v), hi = Math.max(...v), sp = hi - lo || 1;
  return <svg width="46" height="16" viewBox="0 0 46 16"><polyline points={v.map((y, i) => `${1 + i * 44 / (v.length - 1)},${14 - (y - lo) / sp * 12}`).join(' ')} fill="none" stroke={color} strokeWidth="1.5" /></svg>;
};
const Ld = ({ wd, rate }: { wd: string; rate?: string }): ReactElement => <><div className="mono" style={{ fontSize: 11 }}>{wd} × ‹{rate || tr('projects.ld_rate')}›</div><MarkPill>{tr('projects.placeholder_rate')}</MarkPill></>;

const DEMO_ROWS: Array<Omit<PortfolioRow, 'key'>> = [
  { name: 'Demo · Depot B', get sub() { return tr('projects.42_activities_subcontract'); }, score: 81, trend: [4, 7, 9, 6, 11], slip: '+11 wd', rag: 'red', ms: 'Section 1 handover', msSub: '30/10/2024 · TF −4 wd', rev: 'rev 04', at: '22/09/2024 14:10', status: 'active' },
  { name: 'Riverside · 30', open: true, get sub() { return tr('projects.30_activities_demo'); }, score: '78.0', trend: [12, 10, 11, 7, 5, 7, 8], slip: '+11 wd', rag: 'amber', ms: 'M040 Structure complete', msSub: '30/10/2024 17:00 · −3 wd', p80: '12/12/2024', p80Sub: 'LD 05/12/2024', exp: <Ld wd="5.0 wd" />, rev: 'rev 07', at: '15/10/2024 08:00', status: 'active' },
  { name: 'Demo · Jetty E', get sub() { return tr('projects.118_activities_marine'); }, score: 74, trend: [10, 9, 6, 7, 5], slip: '+4 wd', rag: 'amber', ms: 'Deck pour 1', msSub: '04/11/2024 · TF 1 wd', p80: '19/03/2025', exp: <Ld wd="7.1 d" rate={tr('projects.vessel_day_rate')} />, rev: 'rev 11', at: '20/09/2024 17:25', status: 'active' },
  { name: 'Demo · Pump station C', get sub() { return tr('projects.64_activities_main_contract'); }, score: 69, trend: [6, 8, 7, 4, 4], slip: '+3 wd', rag: 'amber', ms: 'Commissioning start', msSub: '18/11/2024 · TF 5 wd', p80: '28/01/2025', exp: <Ld wd="2.4 wd" />, rev: 'rev 09', at: '09/09/2024 11:20', status: 'active' },
  { name: 'Demo · Warehouse A', get sub() { return tr('projects.210_activities_main_contract'); }, score: 84, trend: [5, 7, 8, 10, 12], slip: '+0 wd', rag: 'green', ms: 'Practical completion', msSub: '06/12/2024 · TF 9 wd', p80: '20/12/2024', exp: <><div className="mono" style={{ fontSize: 11 }}>{tr('projects.0_0_wd_ld_rate')}</div><span className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>{tr('projects.p80_before_ld_date')}</span></>, rev: 'rev 12', at: '13/09/2024 16:05', status: 'active' },
  { name: 'Demo · Car park F', get sub() { return tr('projects.88_activities_design_build'); }, score: 79, trend: [7, 7, 8, 8, 9], slip: '+0 wd', rag: 'green', ms: 'Frame complete', msSub: '20/12/2024 · TF 12 wd', rev: 'rev 05', at: '18/09/2024 10:00', status: 'active' },
  { name: 'Demo · Bridge G', get sub() { return tr('projects.demo_sub_bridge'); }, score: 72, trend: [70, 73, 72], slip: '+6 wd', rag: 'amber', ms: 'Deck launch', msSub: '12/08/2024 · TF 0 wd', rev: 'rev 06', at: '05/07/2024 09:30', status: 'active', stale: true },
  { name: 'Demo · Office H', get sub() { return tr('projects.demo_sub_office'); }, score: 83, trend: [83], slip: '+0 wd', rag: 'green', ms: 'Topping out', msSub: '14/02/2025 · TF 8 wd', rev: 'rev 01', at: '27/09/2024 15:00', status: 'active', single: true },
  { name: 'Demo · Plant K', get sub() { return tr('projects.demo_sub_plant'); }, get error() { return tr('projects.demo_plant_error'); }, status: 'active', trend: [] },
  { name: 'Demo · School block D', get sub() { return tr('projects.156_activities_in_defects'); }, score: 88, trend: [8, 10, 10, 11, 12], slip: '−2 wd', rag: 'green', ms: 'End of defects', msSub: '15/08/2025 · fixed date', rev: 'rev 03', at: '02/09/2024 08:55', status: 'defects' },
];
const DEMO_TOP = [3, 2, 1, 1, 0, 0, 1, 0, 0, 0], DEMO_DTN = [15, 14, 20, 34, 52, 66, -3, 118, null, 320]; // demo values: top risks and days to the next milestone
const DEMO_SUB = {
  get label() { return tr('projects.depot_b_set_a'); },
  current: { rev: 'rev 04', received: '22/09/2024 14:10', score: 81, disposition: 'Return', party: 'Subcontractor B', receivedBy: 'P. Nguyen',
    route: [{ role: 'Submitter', name: 'A. Lee', decision: 'approved', at: '2024-09-22T14:10' }, { role: 'Planner', name: 'P. Nguyen', decision: 'approved', at: '2024-09-23T09:30' }, { role: 'Reviewer', name: 'M. Ortiz', decision: 'returned', at: '2024-09-24T16:05' }, { role: 'Approver', name: '', decision: null, at: null }],
    res: { categories: { logic: 82, float: 58, durations: 71, resources: 90 }, deficiencies: [
      { check: 'Negative float', status: 'fail', threshold: 0, value: 3, ids: ['B2040', 'B2060', 'B2110'], more: 0, hardStop: true },
      { check: 'High float', status: 'fail', threshold: '5%', value: '11%', ids: ['B1010', 'B1150', 'B3020', 'B3050'], more: 7, hardStop: false },
      { check: 'Leads', status: 'warn', threshold: 0, value: 1, ids: ['B2200'], more: 0, hardStop: false },
    ] }, text: <>{tr('projects.failed_hard_stop')}{' '}<b>{tr('projects.negative_float')}</b>{tr('projects.3_activities_b2040_b2060_b2110_at_4_wd')}</> },
  history: [['rev 04', '22/09/2024', 81, 'Return', 'hard-stop · negative float'], ['rev 03', '25/08/2024', 74, 'Conditional', 'durations 55 < 60'], ['rev 02', '28/07/2024', 77, 'Pass', 'all gates met'], ['rev 01', '30/06/2024', 68, 'Return', 'minimum score 68 < 70']] as Array<[string, string, number, string, string]>,
};
const DEMO_PROG = {
  get label() { return tr('projects.riverside_to_31_10_2024_for_rev_08'); },
  rows: [
    { id: 'A1210', name: 'Roof sheeting', now: 70, prop: 100, var: 30, from: 'Envelope', sel: true },
    { id: 'A1200', name: 'Cladding', now: 40, prop: 60, var: 20, from: 'Envelope', sel: true },
    { id: 'A1160', name: 'MEP first fix', now: 45, prop: 70, var: 25, from: 'MEP', sel: true },
    { id: 'A1240', name: 'External works', now: 0, prop: 15, var: 15, from: 'Civils', notDue: true },
  ],
};
// Mock revisions for the register and its Compare with previous strip.
const DEMO_DEF: Record<string, string[]> = { 'rev 04': ['negative float', 'high float', 'leads'], 'rev 03': ['short durations', 'high float', 'leads', 'missing logic'], 'rev 02': ['high float'], 'rev 01': ['missing logic', 'high float', 'long durations', 'leads'] };
const DEMO_REG = DEMO_SUB.history.map(([rev, received, score, disposition, deciding]) => ({ rev, received, score, disposition, deciding, party: 'Subcontractor B', res: { deficiencies: DEMO_DEF[rev].map(check => ({ check })) } }));
const DEMO_GATES: GateRules = { ...DEFAULT_GATES, name: 'Contract A · set A' }; // mock contract scheme
const DISP: Record<string, string> = { Pass: '#2F6B4F', Conditional: '#C08A1E', Return: '#C2410C' };
// Portfolio view: dashboard = PortfolioBoard (summary tiles + one row per project), full = also the submittal gate and progress collection
const VIEW_KEY = 'airl.portfolio.view.v1';
const readView = (): PortfolioViewMode => { try { return localStorage.getItem(VIEW_KEY) === 'full' ? 'full' : 'dashboard'; } catch { return 'dashboard'; } };
const readSubs = (): Record<string, Array<Record<string, any>>> => { try { return submittalStore().all(); } catch { return {}; } }; // storage off: history lives for the session

// Real rows: store.portfolio() snapshots (cached in localStorage, rebuilt when a version changes), with a
// progress count while it reads, per-project failures and Retry for one row.
function useRealRows(ctx: Record<string, any>) {
  const st = ctx.store; const rows: Array<Record<string, any>> = (st && st.rows) || [];
  const sig = rows.map(r => r.id + ':' + r.updated_at + ':' + (r.archived_at || '')).join('|');
  const cache = (ctx.an.reports || {}).portfolio;
  const [prog, setProg] = useState<{ done: number; total: number } | null>(null); // { done, total } while reading
  const sim = (row: Record<string, any>) => simFor(ctx, row);
  const run = async (force: boolean): Promise<void> => {
    if (ctx.isDemo || !st || !st.api.portfolio) return;
    setProg({ done: 0, total: rows.length });
    try {
      const res = await st.api.portfolio({ sim, force, onProgress: (done: number, total: number) => setProg({ done, total }) });
      ctx.setAn('reports', { portfolio: { sig, ...res } });
    } catch (e) { ctx.toast((e as Error).message); }
    setProg(null);
  };
  const retry = async (id: string): Promise<void> => {
    try {
      const snap = await st.api.refreshPortfolio(id, { sim });
      const snaps = (cache.snapshots as Array<Record<string, any>>).map(x => (x.projectId === id ? snap : x));
      ctx.setAn('reports', { portfolio: { ...cache, snapshots: snaps, failures: snaps.filter(x => x.error).map(x => ({ projectId: x.projectId, name: x.name, error: x.error })) } });
      ctx.toast(snap.error ? tr('projects.still_cannot_read', { name: snap.name, error: snap.error }) : tr('projects.read_again', { name: snap.name }));
    } catch (e) { ctx.toast((e as Error).message); }
  };
  useEffect(() => { if (!(cache && cache.sig === sig) && !prog) run(false); }, [sig, ctx.isDemo]);
  return { snaps: cache && cache.sig === sig ? (cache.snapshots as Array<Record<string, any>>) : null, prog, refresh: () => run(true), retry };
}
// Simulation results for the open project (risk builder publishes into an.risk); anything else is "not run".
function simFor(ctx: Record<string, any>, row: Record<string, any>) {
  if (row.id !== (ctx.store && ctx.store.openId)) return null;
  const r = ctx.an.risk || {}; const res = r.result || r.results || null;
  const p80 = res && (res.p80 || (res.pDates && res.pDates.p80));
  return p80 ? { p80, exposure: res.exposure || null } : null;
}

// last update time of a project row, local dd/mm/yyyy hh:mm
const stamp = (iso: string): string => { const d = new Date(iso), p = (n: number) => String(n).padStart(2, '0'); return isNaN(d.getTime()) ? '—' : p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); };
export default function Portfolio({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const [view, setViewState] = useState<PortfolioViewMode>(readView);
  const setView = (k: PortfolioViewMode): void => { setViewState(k); try { localStorage.setItem(VIEW_KEY, k); } catch { /* blocked store: lasts for this visit */ } };
  const [status, setStatus] = useState('all');
  const [ragF, setRagF] = useState('all');
  const [text, setText] = useState('');
  const [sort, setSort] = useState({ key: 'rag', dir: 1 }); // rag ↑ = the default RAG-then-slip order
  const fileRef = useRef<HTMLInputElement | null>(null), retRef = useRef<HTMLInputElement | null>(null);
  const bag = ctx.an.reports || {};
  const real = !ctx.isDemo && !!ctx.store;
  const { snaps: realRows, prog: busy, refresh, retry } = useRealRows(ctx);
  const rowOf = (id: string | null) => (ctx.store.rows || []).find((x: { id: string }) => x.id === id);

  // ---- rows (demo or real)
  // Row click → that project at its latest version on the Gantt; the actions open it on the Projects tab or ask the agent about it.
  const openAt = async (id: string, where: string, snap?: Record<string, any>): Promise<void> => {
    const row = rowOf(id); if (!row) return;
    const ok = await ctx.store.open(row); // opens the latest version
    if (ok === false) return;
    if (where === 'gantt') ctx.go('gantt');
    else if (where === 'scorecard') ctx.go('assurance', 'scorecard');
    else if (where === 'projects') ctx.go('projects', 'home');
    else if (snap) { ctx.setAn('reports', { draft: tr('projects.ask_about_project', { name: snap.name, rev: snap.version.label, score: snap.score, slip: snap.slipWd }) }); ctx.go('reports', 'agent'); }
  };
  const newest = real && realRows ? realRows.filter(x => !x.error).map(x => x.version.dataDate as string).sort().pop() : null;
  const runSim = (id: string | null): void => { const row = real && rowOf(id); if (!real) { ctx.toast(tr('projects.demo_run_simulation')); return; } Promise.resolve(row && row.id !== ctx.store.openId ? ctx.store.open(row) : true).then(() => ctx.go('risk', 'results')); };
  const rows: PortfolioRow[] = real ? (sortRows(realRows || []) as Array<Record<string, any>>).map(r => r.error ? { key: r.projectId, name: r.name, sub: r.code, error: r.error, status: r.status, trend: [], onRetry: () => retry(r.projectId) } : {
    key: r.projectId, name: r.name, open: r.projectId === ctx.store.openId, sub: r.code + ' · ' + r.sub, score: r.score, trend: r.trend, rag: r.rag, status: r.status,
    slip: (r.slipWd > 0 ? '+' : r.slipWd < 0 ? '−' : '+') + Math.abs(r.slipWd) + ' wd',
    top: (() => { try { return topRiskCount(ctx.store.api.loadRecords(r.version.id, 'risk')); } catch { return null; } })(), dtn: daysToNext(r), onScore: () => openAt(r.projectId, 'scorecard'),
    ms: r.next ? r.next.id + ' ' + r.next.name : '—', msSub: r.next ? dmy(r.next.date) + (r.next.tf != null ? ' · TF ' + r.next.tf + ' d' : '') : '',
    stale: newest ? (Date.parse(newest) - Date.parse(r.version.dataDate)) / 864e5 > STALE_DAYS : false, single: r.trend.length === 1,
    p80: r.p80 ? dmy(r.p80) : null, exp: r.p80 ? <Ld wd={r.exposure != null ? r.exposure + ' wd' : '—'} /> : null, rev: r.version.label, at: dmy(r.version.dataDate), upd: r.updatedAt ? stamp(r.updatedAt) : null, onRun: () => runSim(r.projectId), onOpen: () => openAt(r.projectId, 'gantt'), onProjects: () => openAt(r.projectId, 'projects'), onAsk: () => openAt(r.projectId, 'agent', r),
  }) : DEMO_ROWS.map((r, i) => ({ ...r, key: i, top: { top: DEMO_TOP[i], open: DEMO_TOP[i] + 2 }, dtn: DEMO_DTN[i], onScore: () => ctx.toast(tr('projects.demo_open_scorecard')), onRun: () => runSim(null), onRetry: r.error ? () => ctx.toast(tr('projects.demo_retry')) : null, onProjects: () => ctx.go('projects', 'home'), onAsk: () => ctx.toast(tr('projects.demo_ask_agent')), onOpen: () => (r.open ? ctx.go('dashboard') : ctx.toast(tr('projects.is_a_demo_row_open_your_own_projects', { name: r.name }))) }));
  const q = text.trim().toLowerCase();
  const shown = sortBy(rows.filter(r => (status === 'all' || r.status === status) && (ragF === 'all' || r.rag === ragF) && (!q || [r.name, r.sub, r.ms].some(x => String(x || '').toLowerCase().includes(q)))), sort.key, sort.dir) as PortfolioRow[];
  const SortTh = ({ k, children }: { k: string; children: ReactNode }): ReactElement => <button type="button" data-testid={'sort-' + k} onClick={() => setSort(sort.key === k ? { key: k, dir: -sort.dir } : { key: k, dir: 1 })} title={tr('projects.tip_sort')} style={{ padding: 0, border: 0, background: 'none', cursor: 'pointer', textAlign: 'left' }}><ThCell>{children}{sort.key === k ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}</ThCell></button>;
  const count = (k: string): number => rows.filter(r => r.rag === k).length;
  const sims = rows.filter(r => r.p80).length;

  // ---- submittal gate
  const projKey = real && ctx.store.openId != null ? 'p' + ctx.store.openId : null;
  const [subs, setSubs] = useState(readSubs);
  const [editGates, setEditGates] = useState(false);
  // T-57-07: the contract scheme a submittal is scored against: the Validation-tab set (default, same score as the
  // Validation tab), a preset, or a set saved in Assurance › Metrics. An empty or vanished pick is refused.
  const [schemeKey, setSchemeKey] = useState('preset:VALIDATION');
  const [subErr, setSubErr] = useState<string | null>(null);
  const [subWho, setSubWho] = useState({ party: '', receivedBy: '' }); // US-TS01: who submitted and who received it, stamped on the next scored submission
  const savedSets = (() => { try { return loadSchemes(typeof window !== 'undefined' ? window.localStorage : null).sets; } catch { return []; } })();
  const schemeOpts: Array<[string, string]> = [...Object.entries(PRESET_MAP).sort(([a], [b]) => (a === 'VALIDATION' ? -1 : b === 'VALIDATION' ? 1 : 0)).map(([k, p]) => ['preset:' + k, p.label] as [string, string]), ...savedSets.map(s => ['set:' + s.id, s.name] as [string, string])];
  const schemePicked = () => {
    const [kind, id] = String(schemeKey || '').split(/:(.*)/);
    if (kind === 'preset' && PRESET_MAP[id]) return { name: PRESET_MAP[id].label, scheme: presetScheme(id) };
    const set = kind === 'set' && savedSets.find(s => String(s.id) === id);
    return set ? { name: set.name, scheme: schemeOfSet(set) } : null;
  };
  const refuse = (msg: string): null => { setSubErr(msg); ctx.toast(msg); return null; };
  const [regQ, setRegQ] = useState(''), [regD, setRegD] = useState('all');
  const [rsel, setRsel] = useState<{ roundId: string; leadId?: string } | null>(null); // progress round + lead picked in the rounds panel
  const [pf, setPf] = useState({ from: 'all', flag: false, text: '' }); // review table filters
  const [gatesRev, setGatesRev] = useState(0); // re-read the rule set after a save
  // T-57-08: register and rule set live in the Projects store (records on the latest version); localStorage only without a store
  const subApi = (() => { if (!real || !ctx.store || !ctx.store.api) return null; const r = (ctx.store.rows || []).find((x: { id: string }) => x.id === ctx.store.openId); const c = r && latestCutoff(r); return c ? submittalRecords(ctx.store.api, c.id) : null; })();
  const gates: GateRules = (() => { if (!real || !projKey) return DEMO_GATES; try { return subApi ? subApi.gates() : submittalStore().gates(projKey); } catch { return DEFAULT_GATES; } })();
  const saveGates = (g: GateRules): string | null => {
    if (!real || !projKey) { setEditGates(false); ctx.toast(tr('projects.demo_gates_saved')); return null; }
    let res: { error?: string }; try { res = subApi ? subApi.saveGates(g) : submittalStore().saveGates(projKey, g); } catch (e) { res = { error: (e as Error).message }; }
    if (res.error) return res.error;
    setEditGates(false); setGatesRev(gatesRev + 1); ctx.toast(tr('projects.gates_saved', { name: g.name })); return null;
  };
  const history: Array<Record<string, any>> = real ? (subApi ? subApi.list() : (projKey && subs[projKey]) || []) : [];
  const scoreProject = (project: Record<string, any>, label: string, file: string | null = null): null | void => {
    const sch = schemePicked(); if (!sch) return refuse(tr('projects.receive_no_scheme'));
    const cpm = ctx.E.solveCPM(project); if (!cpm.ok) return refuse(tr('projects.cannot_score', { error: cpm.error }));
    let res: Record<string, any> | null; try { res = scoreScheme(runScheme(sch.scheme, scheduleOf(project, cpm)), gates as any); } catch (err) { return refuse(tr('projects.cannot_score', { error: (err as Error).message })); }
    if (!res) return refuse(tr('projects.receive_nothing_scored', { scheme: sch.name }));
    setSubErr(null);
    const at = new Date(); const pad = (n: number) => String(n).padStart(2, '0');
    const row = submittalRecord({ rev: label, file: file as any, scheme: sch.name + ' · ' + gates.name, received: pad(at.getDate()) + '/' + pad(at.getMonth() + 1) + '/' + at.getFullYear() + ' ' + pad(at.getHours()) + ':' + pad(at.getMinutes()), res, party: subWho.party, receivedBy: subWho.receivedBy });
    if (subApi) { const next = subApi.add(row); if (next.error) { ctx.toast(next.error); return; } setSubs({ ...subs }); } // re-render re-reads the store
    else if (projKey) { let next: Record<string, Array<Record<string, any>>> | null = null; try { next = submittalStore().add(projKey, row); } catch { /* storage off */ } setSubs(next || { ...subs, [projKey]: [row, ...(subs[projKey] || [])] }); }
    ctx.toast(tr('projects.score', { label, score: res.score, disposition: res.disposition }));
  };
  const onScoreFile = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    let read: { kind: string; project?: Record<string, any> }; try { read = readSchedule(await f.arrayBuffer(), f.name); } catch (err) { refuse(f.name + ': ' + (err as Error).message); return; }
    if (read.kind === 'SM' || !read.project) { refuse(f.name + ': ' + tr('projects.receive_unsupported')); return; }
    scoreProject(read.project, f.name.replace(/\.[^.]+$/, ''), f.name);
  };
  const scoreClick = (): void => {
    if (!real) { ctx.toast(tr('projects.demo_open_your_own_project_to_score_a')); return; }
    if (!projKey) { ctx.toast(tr('projects.open_a_saved_project_first_projects_home')); return; }
    fileRef.current && fileRef.current.click();
  };
  // US-TS01: party, received-by and the approval route are edited on the stored record (same id, replaced in place)
  const saveSub = (rec: Record<string, any>): null => {
    if (subApi) { const next = subApi.add(rec); if (next.error) { ctx.toast(next.error); return null; } setSubs({ ...subs }); return null; } // re-render re-reads the store
    if (projKey) { let next: Record<string, Array<Record<string, any>>> | null = null; try { next = submittalStore().update(projKey, rec); } catch { /* storage off */ } setSubs(next || { ...subs, [projKey]: (subs[projKey] || []).map(x => (x.id === rec.id ? rec : x)) }); }
    return null;
  };
  const routeStep = (c: Record<string, any>, role: string, patch: Record<string, unknown>): null => { const r = setRouteStep(c, role, patch); if (r.error) { ctx.toast(r.error); return null; } return saveSub(r); };
  const cur = real ? history[0] : null;
  const reg: Array<Record<string, any>> = real ? history : DEMO_REG;
  const regShown: Array<Record<string, any>> = filterSubmittals(reg, regQ, regD);
  const cmp = compareSubmittals(reg[0], reg[1]);
  const copyDef = async (c: Record<string, any>): Promise<void> => {
    const text = deficiencyText(c.res, { name: ctx.meta.name, rev: c.rev });
    try { await navigator.clipboard.writeText(text); ctx.toast(tr('projects.copied_deficiencies', { n: text.length })); }
    catch (err) { ctx.toast(tr('projects.copy_blocked', { error: (err as Error).message })); }
  };

  // ---- progress collection
  const prog0 = real ? (bag.progress && bag.progress.pid === ctx.store.openId ? bag.progress : { pid: ctx.store.openId, rows: [], sel: [] }) : null;
  // A round picked in the rounds panel: returns are staged into the Projects store under the picked lead and the
  // review table reads that round's staged proposals; with no round the return is staged in this session only.
  const [, setPv] = useState(0);
  const openRow = real ? (ctx.store.rows || []).find((r: { id: string }) => r.id === ctx.store.openId) : null;
  const rCid = openRow && latestCutoff(openRow) ? latestCutoff(openRow).id : null;
  const rnd = real && rCid && rsel ? (listRounds(ctx.store.api, rCid).find((r: { id: string; status: string }) => r.id === rsel.roundId && r.status === 'open') || null) : null;
  const staged = rnd ? proposalsOf(ctx.store.api, rCid, rnd.id, 'staged' as any).map((p: Record<string, any>) => ({ id: p.actId, recId: p.id, name: p.name, now: p.now, prop: p.prop, var: p.var, from: (rnd.leads.find((l: { id: string }) => l.id === p.leadId) || {}).discipline || '', notDue: false })) : null;
  const prog = staged && rnd ? { ...prog0, rows: staged, sel: (prog0.sel as string[]).filter(id => staged.some((r: { id: string }) => r.id === id)), file: rnd.leads.map((l: { file?: string }) => l.file).filter(Boolean).join(', ') } : prog0;
  const pRows: Array<Record<string, any>> = real ? (prog.rows as Array<Record<string, any>>).map(r => ({ ...r, sel: prog.sel.includes(r.id) })) : DEMO_PROG.rows;
  const nSel = pRows.filter(r => r.sel).length;
  const shownRows: Array<Record<string, any>> = filterProposals(pRows, pf);
  const fromOpts = [...new Set(pRows.map(r => r.from as string).filter(Boolean))];
  // Finish preview: CPM finish now and with the ticked rows accepted (reads only; rows not in this project are ignored).
  const known = ctx.project ? new Set<string>(ctx.project.activities.map((a: { id: string }) => a.id)) : new Set<string>();
  const pick = pRows.filter(r => r.sel && known.has(r.id));
  const fin = pick.length && ctx.E ? finishPreview(ctx.E, ctx.project, pick, ctx.startDate) : null;
  const setProg = (patch: Record<string, unknown>): void => ctx.setAn('reports', (b: Record<string, any>) => ({ progress: { ...(b.progress && b.progress.pid === ctx.store.openId ? b.progress : prog0), ...patch } }));
  const toggle = (id: string): void => { if (real) setProg({ sel: prog.sel.includes(id) ? prog.sel.filter((x: string) => x !== id) : [...prog.sel, id] }); };
  // Return sheets carry the project code and round (the open version's data date); a mismatching return is refused.
  const retTag = () => { const row = (ctx.store.rows || []).find((r: { id: string }) => r.id === ctx.store.openId); const c = row && latestCutoff(row); return { projectCode: (row && row.code) || '', round: rnd ? rnd.dataDate : (c && c.cutoff_date) || '' }; };
  const onReturn = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f || !ctx.project) return;
    if (rnd && !(rsel && rsel.leadId)) { ctx.toast(tr('projects.pick_lead_for_return')); return; }
    try {
      const ps = proposalsFromCsv(await f.text(), ctx.project, retTag()) as Array<{ id: string }> & { skipped?: unknown[] };
      if (rnd) { stageReturn(ctx.store.api, rCid, rnd.id, rsel!.leadId, ps, { file: f.name as any }); setPv(n => n + 1); setProg({ sel: ps.map(p => p.id) }); }
      else setProg({ rows: ps, sel: ps.map(p => p.id), file: f.name }); ctx.toast(tr('projects.proposals_from_nothing_written_yet', { length: ps.length, name: f.name }) + (ps.skipped && ps.skipped.length ? ' · ' + tr('projects.return_rows_skipped', { n: ps.skipped.length }) : '')); }
    catch (err) { const er = err as Error & { code?: string; args?: Record<string, unknown> }; ctx.toast(f.name + ': ' + (er.code ? tr('projects.return_err_' + er.code.replace('-', '_'), er.args) : er.message)); }
  };
  const accept = async (): Promise<void> => {
    if (!real) { ctx.toast(tr('projects.demo_accepting_writes_a_new_revision_on')); return; }
    const chosen = (prog.rows as Array<Record<string, any>>).filter(r => prog.sel.includes(r.id)); if (!chosen.length) return;
    const row = (ctx.store.rows || []).find((r: { id: string }) => r.id === ctx.store.openId); const c = row && latestCutoff(row);
    if (!c) { ctx.toast(tr('projects.open_a_saved_project_first')); return; }
    const at = new Date().toISOString().slice(0, 16).replace('T', ' ');
    try {
      const nv = rnd
        ? await acceptProposals(ctx.store.api, rCid, rnd.id, chosen.map(r => r.recId), applyProposals, { feed: ctx.pushUpdate || null })
        : await ctx.store.api.saveVersion(c.id, { project: applyProposals(ctx.project, chosen), startDate: ctx.startDate, notes: acceptNote(chosen, at) });
      await ctx.store.reload();
      setProg({ rows: rnd ? prog0.rows : (prog.rows as Array<{ id: string }>).filter(r => !prog.sel.includes(r.id)), sel: [] });
      if (rnd) setRsel(null);
      const fresh = (ctx.store.rows || []).find((r: { id: string }) => r.id === row.id) || row;
      if (nv) {
        ctx.store.open({ ...fresh, cutoffs: [...fresh.cutoffs.filter((x: { id: string }) => x.id !== nv.id), nv] }, nv.id);
        ctx.toast(tr('projects.proposals_accepted_into', { length: chosen.length, label: nv.label }));
      }
    } catch (err) { ctx.toast((err as Error).message); }
  };
  const progLabel = real ? (ctx.meta.name + (prog.file ? ' · ' + prog.file : tr('projects.no_return_imported'))) : DEMO_PROG.label;

  const loadDemo = async (): Promise<void> => {
    try { const p = await ctx.store.api.createProject({ from_template: demoEntry()?.key }); await ctx.store.reload(); ctx.toast(tr('projects.demo_loaded', { name: p.name })); }
    catch (err) { ctx.toast((err as Error).message); }
  };
  if (real && realRows && !realRows.length) return (
    <div style={{ display: 'grid', placeItems: 'center', padding: '48px 14px', minHeight: '100%', boxSizing: 'border-box' }} data-testid="portfolio-empty">
      <div className="panel" style={{ maxWidth: 420, padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
        <b style={{ fontSize: 15 }}>{tr('projects.no_projects_yet')}</b>
        <span style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>{tr('projects.portfolio_empty_help')}</span>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn ink sm" type="button" onClick={() => ctx.go('projects', 'home')}>{tr('projects.open_projects_tab')}</button>
          <button className="btn sm" type="button" onClick={loadDemo}>{tr('projects.load_demo')}</button>
        </div>
      </div>
    </div>
  );
  const viewOpts: Array<[PortfolioViewMode, string]> = [['dashboard', 'projects.pd_view_dash'], ['full', 'projects.pd_view_full']];
  const viewToggle = <div className="seg" data-testid="pf-view" title={tr('projects.pd_view_title')}>{viewOpts.map(([k, key]) => <button key={k} type="button" className={'pill' + (view === k ? ' on' : '')} aria-pressed={view === k} data-testid={'pf-view-' + k} onClick={() => setView(k)}>{tr(key)}</button>)}</div>;
  if (view === 'dashboard') return <DashView rows={rows} shown={shown} real={real} busy={busy} onRefresh={refresh} onFull={() => setView('full')} toggle={viewToggle} />;
  const clearFilters = (): void => { setStatus('all'); setRagF('all'); setText(''); };
  const focus = (id: string): void => { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 450px', gap: 10, padding: '10px 14px 12px', minHeight: '100%', boxSizing: 'border-box' }} data-testid="portfolio">
      <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 10 }}>
        {viewToggle}
        <SegCtrl items={[['portfolio', tr('projects.portfolio')], ['submittals', tr('projects.submittals')], ['progress', tr('projects.progress')]]} value="portfolio" onPick={k => focus('pf-' + k)} />
        <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('projects.every_project_on_one_screen_click_a_row')}</span>
        <TagBadge kind="warn" style={{ height: 20, fontSize: 9.5 }}>{tr('projects.more_than_2_projects_needs_a_paid_plan')}</TagBadge>
        {busy ? <span className="cap" data-testid="portfolio-progress">{tr('projects.refreshing_n_of_m', { done: busy.done, total: busy.total })}</span> : null}
        {real ? <button className="btn sm" type="button" disabled={!!busy} onClick={refresh}>{tr('projects.refresh')}</button> : null}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }} id="pf-portfolio">
        <div style={{ display: 'flex', alignItems: 'stretch', gap: 10 }}>
          <div className="kpi"><span className="lbl">{tr('projects.projects')}</span><span className="v">{rows.length}</span><span className="d">{real ? tr('projects.active_archived', { length: rows.filter(r => r.status === 'active').length, length_: rows.filter(r => r.status === 'archived').length }) : tr('projects.n_active_n_defects', { a: rows.filter(r => r.status === 'active').length, d: rows.filter(r => r.status === 'defects').length })}</span></div>
          <div className="kpi"><span className="lbl">RAG</span><span className="v" style={{ display: 'flex', gap: 10 }}><span style={{ color: RAGC.red }}>{count('red')}</span><span style={{ color: RAGC.amber }}>{count('amber')}</span><span style={{ color: RAGC.green }}>{count('green')}</span></span><span className="d">{tr('projects.red_amber_green')}</span></div>
          <div className="kpi"><span className="lbl">{tr('projects.simulations')}</span><span className="v">{sims}<small>{tr('projects.of_2', { length: rows.length })}</small></span><span className="d">{tr('projects.projects_show_not_run', { v0: rows.length - sims })}</span></div>
          <div className="kpi"><span className="lbl">{tr('projects.submittals')}</span>{real
            ? <><span className="v" style={{ color: history.filter(h => h.disposition === 'Return').length ? RAGC.red : undefined }}>{history.filter(h => h.disposition === 'Return').length}<small>{tr('projects.returned')}</small></span><span className="d">{cur ? cur.rev + ' · ' + cur.deciding : tr('projects.none_scored_yet')}</span></>
            : <><span className="v" style={{ color: RAGC.red }}>1<small>{tr('projects.returned')}</small></span><span className="d">{tr('projects.depot_b_rev_04_hard_stop')}</span></>}</div>
          <div className="kpi"><span className="lbl">{tr('projects.progress_returns')}</span>{real
            ? <><span className="v" style={{ color: pRows.length ? RAGC.amber : undefined }}>{pRows.length}<small>{tr('projects.proposals')}</small></span><span className="d">{prog.file || tr('projects.no_return_imported_2')}</span></>
            : <><span className="v" style={{ color: RAGC.amber }}>2<small>{tr('projects.outstanding')}</small></span><span className="d">{tr('projects.riverside_period_to_31_10')}</span></>}</div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }}>
          <HeadBar label={tr('projects.portfolio_assurance')} cap={sort.key === 'rag' && sort.dir === 1 ? tr('projects.sorted_by_rag_then_slip') : null}>
            <input type="search" value={text} onChange={e => setText(e.target.value)} placeholder={tr('projects.filter_projects')} aria-label={tr('projects.filter_projects')} data-testid="portfolio-filter" style={{ height: 24, width: 150, fontSize: 11.5, padding: '0 8px', border: '1px solid var(--line-2)', borderRadius: 6, background: 'var(--paper, #fff)' }} />
            <span className="lbl">{tr('projects.status')}</span><SegCtrl items={[['all', tr('projects.all')], ['active', tr('projects.active_2')], [real ? 'archived' : 'defects', real ? tr('projects.archived_2') : tr('projects.defects')]]} value={status} onPick={setStatus} />
            <span className="lbl" style={{ marginLeft: 6 }}>RAG</span><SegCtrl items={[['all', tr('projects.all')], ['red', tr('projects.red')], ['amber', tr('projects.amber')], ['green', tr('projects.green')]]} value={ragF} onPick={setRagF} />
          </HeadBar>
          <div style={{ padding: '2px 14px 0', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'grid', gridTemplateColumns: COLS, gap: 10, alignItems: 'center', height: 26, borderBottom: '1px solid var(--line)' }}><SortTh k="name">{tr('projects.project')}</SortTh><SortTh k="score">{tr('projects.score_trend')}</SortTh><SortTh k="slip">{tr('projects.slip')}</SortTh><ThCell>{tr('projects.top_risks')}</ThCell><ThCell>{tr('projects.next_milestone')}</ThCell><SortTh k="p80">{tr('projects.p80_finish')}</SortTh><ThCell>{tr('projects.exposure_p80')}</ThCell><SortTh k="at">{tr('projects.numbers_from')}</SortTh><SortTh k="rag">RAG</SortTh></div>
            {shown.map((r, i) => r.error ? (
              <div key={r.key} data-testid="portfolio-row-failed" style={{ display: 'flex', alignItems: 'center', gap: 10, height: 54, borderBottom: i < shown.length - 1 ? '1px solid var(--line)' : 0 }}>
                <div style={{ minWidth: 0, flexGrow: 1 }}><div style={{ fontSize: 12.5, fontWeight: 700 }}>{r.name}</div><div className="mono" style={{ fontSize: 9.5, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.sub} · {r.error}</div></div>
                <TagBadge kind="bad">{tr('projects.could_not_read_project')}</TagBadge>
                {r.onRetry ? <button className="btn sm" type="button" onClick={r.onRetry}>{tr('projects.retry')}</button> : null}
              </div>
            ) : (
              <div key={r.key} onClick={r.onOpen} data-testid="portfolio-row" style={{ display: 'grid', gridTemplateColumns: COLS, gap: 10, alignItems: 'center', height: 54, borderBottom: i < shown.length - 1 ? '1px solid #F0E8D8' : 0, background: r.rag === 'red' ? '#FFF8EE' : undefined, cursor: 'pointer' }} tabIndex={0} onKeyDown={keyActivate(r.onOpen)}>
                <div style={{ minWidth: 0 }}><div style={{ fontSize: 12.5, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name} {r.open ? <span className="tag" style={{ height: 16, padding: '0 6px', fontSize: 9 }}>{tr('projects.open')}</span> : null}</div><div className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{r.sub}</div></div>
                <div role="button" tabIndex={0} data-testid="portfolio-score" title={tr('projects.tip_score', { score: r.score ?? '—', trend: (r.trend || []).filter(x => x != null).join(' → ') }) + ' · ' + tr('projects.open_scorecard')} onClick={e => { e.stopPropagation(); r.onScore && r.onScore(); }} onKeyDown={e => { if (e.key === 'Enter') { e.stopPropagation(); r.onScore && r.onScore(); } }} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}><b className="mono" style={{ fontSize: 13 }}>{r.score ?? '—'}</b><span style={{ fontSize: 9, color: r.rag ? RAGC[r.rag] : undefined }}>{arrow(r.trend)}</span>{r.single ? <span className="mono" style={{ fontSize: 9, color: 'var(--muted)' }}>{tr('projects.single_version')}</span> : <Spark pts={r.trend} color={r.rag ? RAGC[r.rag] : 'var(--ink)'} />}</div>
                <b className="mono" title={tr('projects.tip_slip')} style={{ fontSize: 12, color: r.rag ? RAGC[r.rag] : undefined }}>{r.slip}</b>
                <div data-testid="portfolio-top-risks" title={tr('projects.tip_top_risks', { score: TOP_RISK_SCORE })} className="mono" style={{ fontSize: 12 }}>{r.top ? <><b style={{ color: r.top.top ? RAGC.red : undefined }}>{r.top.top}</b><span style={{ fontSize: 9.5, color: 'var(--muted)' }}>{' / ' + r.top.open}</span></> : '—'}</div>
                <div style={{ minWidth: 0 }}><div style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.ms}</div><div className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{r.msSub}</div>{r.dtn != null ? <div className="mono" data-testid="portfolio-days-to-next" style={{ fontSize: 9.5, fontWeight: 700, color: r.dtn < 0 ? RAGC.red : 'var(--text-2)' }}>{r.dtn < 0 ? tr('projects.days_past', { n: -r.dtn }) : tr('projects.in_days', { n: r.dtn })}</div> : null}</div>
                {r.p80 ? <div><div className="mono" style={{ fontSize: 11.5, fontWeight: 600 }}>{r.p80}</div>{r.p80Sub ? <div className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{r.p80Sub}</div> : null}</div> : <NoSim onRun={r.onRun} />}
                {r.p80 && r.exp ? <div>{r.exp}</div> : <NoSim onRun={r.onRun} />}
                <div className="mono" title={tr('projects.tip_from', { rev: r.rev, at: r.at })} style={{ fontSize: 10, color: 'var(--muted)', lineHeight: 1.4 }}>{r.rev}<br />{r.at}{r.upd ? <><br /><span data-testid="portfolio-updated">{tr('projects.updated_at', { at: r.upd })}</span></> : null}{r.stale ? <> <TagBadge kind="warn" style={{ height: 15, fontSize: 8.5, padding: '0 5px' }}>{tr('projects.stale')}</TagBadge></> : null}</div>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span title={tr('projects.tip_rag')} style={{ width: 12, height: 12, borderRadius: '50%', background: r.rag ? RAGC[r.rag] : undefined }} /><Act label={tr('projects.open_in_projects_tab')} onClick={r.onProjects}>▦</Act><Act label={tr('projects.ask_the_agent')} onClick={r.onAsk}>?</Act></span>
              </div>
            ))}
            {rows.length && !shown.length ? <div data-testid="portfolio-nomatch" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 0' }}><span className="cap">{tr('projects.no_project_matches')}</span><button className="btn sm" type="button" onClick={clearFilters}>{tr('projects.clear_filters')}</button></div> : null}
            {real && !realRows ? <div className="cap" style={{ padding: '12px 0' }}>{tr('projects.scoring_every_project_s_latest_revisions')}</div> : null}
          </div>
          <div style={{ flexGrow: 1 }} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 14, padding: '10px 14px 12px', borderTop: '1px solid var(--line)', fontSize: 11, lineHeight: 1.5, color: 'var(--muted)' }}>
            <span><b style={{ color: 'var(--ink)' }}>{tr('projects.numbers_from_2')}</b>{' '}{tr('projects.every_figure_on_a_row_comes_from_the')}</span>
            <span><b style={{ color: 'var(--ink)' }}>{tr('projects.not_run_2')}</b>{' '}{tr('projects.no_simulation_exists_for_that_revision')}</span>
            <span><b style={{ color: 'var(--ink)' }}>{tr('projects.exposure')}</b>{' '}{tr('projects.days_past_the_ld_date_from_the_contract')}</span>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column' }} id="pf-submittals">
          <HeadBar label={tr('projects.submittal_gate')} cap={real ? ctx.meta.name + ' · ' + gates.name : DEMO_SUB.label}>
            <button className="btn sm" type="button" data-testid="edit-gates" onClick={() => setEditGates(!editGates)}>{tr('projects.edit_gates')}</button>
            {real && projKey ? <button className="btn sm" type="button" onClick={() => scoreProject(ctx.project, ctx.meta.rev)}>{tr('projects.score_current')}</button> : null}
            <button className="btn ink sm" type="button" onClick={scoreClick}>{tr('projects.score_file')}</button>
            <input ref={fileRef} type="file" accept=".xer,.json,.xlsx,.xlsm,.xml,.p6xml" style={{ display: 'none' }} onChange={onScoreFile} />
          </HeadBar>
          <div style={{ padding: '8px 14px 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5 }}><span className="lbl">{tr('projects.contract_scheme')}</span>
              <select data-testid="sub-scheme" value={schemeKey} onChange={e => { setSchemeKey(e.target.value); setSubErr(null); }} style={{ fontSize: 11.5 }}>
                <option value="">{tr('projects.pick_a_scheme')}</option>
                {schemeOpts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{tr('projects.receive_formats')}</span></label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5 }}>
              <input data-testid="sub-party" value={subWho.party} onChange={e => setSubWho({ ...subWho, party: e.target.value })} placeholder={tr('projects.party')} aria-label={tr('projects.party')} style={{ height: 24, fontSize: 11.5, padding: '0 6px', border: '1px solid var(--line-2)', borderRadius: 5, minWidth: 0, flexGrow: 1 }} />
              <input data-testid="sub-received-by" value={subWho.receivedBy} onChange={e => setSubWho({ ...subWho, receivedBy: e.target.value })} placeholder={tr('projects.received_by')} aria-label={tr('projects.received_by')} style={{ height: 24, fontSize: 11.5, padding: '0 6px', border: '1px solid var(--line-2)', borderRadius: 5, minWidth: 0, flexGrow: 1 }} />
            </div>
            {subErr ? <div role="alert" data-testid="sub-error" style={{ fontSize: 11.5, color: 'var(--bad-ink)', background: '#FBE9E2', border: '1px solid #EDB9A9', borderRadius: 6, padding: '5px 8px' }}>{subErr}</div> : null}
            <div style={{ display: 'grid', gridTemplateColumns: '96px minmax(0, 1fr)', gap: '4px 10px', fontSize: 11.5, alignItems: 'baseline' }}>
              <span className="lbl">{tr('projects.minimum_score')}</span><span className="mono" style={{ fontSize: 11 }}>≥ {gates.minScore}</span>
              <span className="lbl">{tr('projects.hard_stop')}</span><span className="mono" style={{ fontSize: 11 }}>{gates.hardStops.map(h => h.label + ' = fail').join(' · ') || '—'}</span>
              <span className="lbl">{tr('projects.category_min')}</span><span className="mono" style={{ fontSize: 11 }}>{Object.entries(gates.categoryMin).map(([k, v]) => k + ' ≥ ' + v).join(' · ') || '—'}</span>
            </div>
            {editGates ? <GateEditor key={gates.name + gatesRev} gates={gates} onSave={saveGates} onCancel={() => setEditGates(false)} /> : null}
            {(real ? cur : DEMO_SUB.current) ? (() => {
              const c: Record<string, any> = real ? cur! : DEMO_SUB.current;
              const bad = c.disposition === 'Return', cond = c.disposition === 'Conditional';
              const text = real ? <>{c.res.hard.length ? <>{tr('projects.failed_hard_stop')}{' '}<b>{c.res.hard.map((h: { label: string }) => h.label).join(', ')}</b>{tr('projects.returned_whatever_the_overall_score', { v0: c.res.hard.map((h: { f: { ids?: string[] } }) => (h.f.ids || []).slice(0, 6).join(', ')).join('; '), score: c.score })}</> : c.deciding}{!c.res.lowCats.length ? tr('projects.all_category_minimums_met') : ''}</> : c.text;
              const routeList: Array<{ role: string; name?: string; decision?: string | null; at?: string | null }> = c.route && c.route.length ? c.route : (APPROVAL_ROLES as string[]).map(role => ({ role }));
              return (
                <div style={{ border: '1px solid ' + (bad ? '#EDB9A9' : cond ? '#E4CD98' : '#CFCFCF'), borderRadius: 8, background: bad ? '#FBE9E2' : cond ? 'var(--card)' : '#EEF5F0', padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><b style={{ fontSize: 12.5 }}>{c.rev}</b><span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{tr('projects.received_score', { received: c.received, score: c.score })}</span><div style={{ flexGrow: 1 }} /><TagBadge kind={bad ? 'bad' : cond ? 'warn' : 'ok'}>{c.disposition}</TagBadge></div>
                  <div style={{ fontSize: 11.5, lineHeight: 1.5, color: 'var(--text-2)' }}>{text}</div>
                  <Deficiencies res={c.res} />
                  <div data-testid="sub-route" style={{ display: 'grid', gridTemplateColumns: '70px minmax(0, 1fr) 92px 92px', gap: '4px 6px', alignItems: 'center', fontSize: 11 }}>
                    <span className="lbl" style={{ gridColumn: '1 / 3' }}>{tr('projects.approval_route')}</span><span className="mono" style={{ gridColumn: '3 / 5', fontSize: 10, color: 'var(--muted)', textAlign: 'right' }}>{tr('projects.party_line', { party: c.party || '—', by: c.receivedBy || '—' })}</span>
                    {routeList.map(st => (
                      <React.Fragment key={st.role}>
                        <span className="mono" style={{ fontSize: 10.5 }}>{st.role}</span>
                        <input aria-label={st.role} data-testid={'route-name-' + st.role} defaultValue={st.name || ''} disabled={!real} onBlur={e => { if (real && e.target.value.trim() !== (st.name || '')) routeStep(c, st.role, { name: e.target.value }); }} style={{ height: 22, fontSize: 11, padding: '0 6px', border: '1px solid #D8CCB4', borderRadius: 5, minWidth: 0 }} />
                        <select aria-label={st.role + ' ' + tr('projects.decision')} data-testid={'route-decision-' + st.role} value={st.decision || ''} disabled={!real} onChange={e => routeStep(c, st.role, { decision: e.target.value })} style={{ height: 22, fontSize: 11, border: '1px solid var(--line-2)', borderRadius: 5 }}>
                          <option value="">{tr('projects.route_open')}</option>{(ROUTE_DECISIONS as string[]).map(d => <option key={d} value={d}>{tr('projects.route_' + d)}</option>)}
                        </select>
                        <span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{st.at ? String(st.at).slice(0, 16).replace('T', ' ') : '—'}</span>
                      </React.Fragment>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn sm" type="button" onClick={() => (real ? download('deficiencies-' + c.rev + '.csv', deficiencyCsv(c.res, { name: ctx.meta.name, rev: c.rev }), 'text/csv') : ctx.toast(tr('projects.demo_the_deficiency_list_exports_on')))}>{tr('projects.deficiency_list')}</button>
                    <button className="btn sm" type="button" onClick={() => (real ? download('deficiencies-' + c.rev + '.md', deficiencyMd(c.res, { name: ctx.meta.name, rev: c.rev }), 'text/markdown') : ctx.toast(tr('projects.demo_the_deficiency_list_exports_on')))}>{tr('projects.deficiency_md')}</button>
                    <button className="btn sm" type="button" onClick={() => (real ? copyDef(c) : ctx.toast(tr('projects.demo_the_deficiency_list_exports_on')))}>{tr('projects.copy_deficiencies')}</button>
                    <button className="btn ghost sm" type="button" onClick={() => real && download('submittals.csv', submittalCsv(history), 'text/csv')}>{tr('projects.export_2')}</button>
                  </div>
                </div>
              );
            })() : <div className="cap">{tr('projects.no_submission_scored_yet_score_the')}</div>}
          </div>
          <div style={{ padding: '6px 14px 10px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span className="lbl">{tr('projects.submission_history')}</span><div style={{ flexGrow: 1 }} />
              <input type="search" value={regQ} onChange={e => setRegQ(e.target.value)} placeholder={tr('projects.search_submittals')} aria-label={tr('projects.search_submittals')} data-testid="submittal-search" style={{ height: 22, width: 110, fontSize: 11, padding: '0 6px', border: '1px solid var(--line-2)', borderRadius: 5 }} />
              <SegCtrl items={[['all', tr('projects.all')], ['Pass', 'Pass'], ['Conditional', tr('projects.conditional_short')], ['Return', 'Return']]} value={regD} onPick={setRegD} />
            </div>
            {cmp ? (
              <div data-testid="submittal-compare" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '2px 10px', padding: '5px 8px', marginBottom: 4, borderRadius: 6, background: 'var(--card)', fontSize: 11 }}>
                <b>{tr('projects.compare_with_previous')}</b>
                <span className="mono">{cmp.from} → {cmp.to}</span>
                <span className="mono" style={{ color: cmp.scoreDelta >= 0 ? 'var(--ok-ink)' : '#B4451F' }}>{tr('projects.cmp_score', { d: (cmp.scoreDelta > 0 ? '+' : '') + cmp.scoreDelta })}</span>
                <span><span style={{ color: DISP[cmp.was] }}>{cmp.was}</span> → <span style={{ color: DISP[cmp.now], fontWeight: 600 }}>{cmp.now}</span></span>
                <span style={{ color: 'var(--ok-ink)' }}>{tr('projects.cmp_fixed', { n: cmp.fixed.length })}</span>
                <span style={{ color: 'var(--bad-ink)' }}>{tr('projects.cmp_new', { n: cmp.added.length })}</span>
                <span style={{ color: 'var(--muted)' }}>{tr('projects.cmp_still', { n: cmp.still.length })}</span>
                {cmp.added.length || cmp.fixed.length ? <span className="mono" style={{ flexBasis: '100%', fontSize: 10, color: 'var(--muted)' }}>{[...cmp.fixed.map((x: string) => '✓ ' + x), ...cmp.added.map((x: string) => '＋ ' + x)].join(' · ')}</span> : null}
              </div>
            ) : null}
            <div style={{ display: 'grid', gridTemplateColumns: '46px 74px minmax(0, 0.7fr) 36px 84px minmax(0, 1fr)', gap: 8, alignItems: 'center', height: 22, borderBottom: '1px solid var(--line)' }}><ThCell>Rev</ThCell><ThCell>{tr('projects.received')}</ThCell><ThCell>{tr('projects.party')}</ThCell><ThCell>{tr('projects.score_2')}</ThCell><ThCell>{tr('projects.disposition')}</ThCell><ThCell>{tr('projects.deciding_gate')}</ThCell></div>
            {regShown.map(h => { const r = registerRow(h); return [h.rev, String(h.received).slice(0, 10), r.party, h.score, h.disposition, h.deciding + (r.route ? ' · ' + r.route : ''), r.failedGates] as [string, string, string, number, string, string, number]; }).map((h, i, a) => (
              <div key={i} data-testid="submittal-row" style={{ display: 'grid', gridTemplateColumns: '46px 74px minmax(0, 0.7fr) 36px 84px minmax(0, 1fr)', gap: 8, alignItems: 'center', height: 26, borderBottom: i < a.length - 1 ? '1px solid var(--line)' : 0, fontSize: 11.5 }}>
                <span className="mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h[0]}</span><span className="mono" style={{ fontSize: 10.5 }}>{h[1]}</span><span style={{ fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h[2] || '—'}</span><span className="mono" title={tr('projects.failed_gates', { n: h[6] })}>{h[3]}</span><span style={{ color: DISP[h[4]], fontWeight: 600 }}>{h[4]}</span><span className="mono" style={{ fontSize: 10, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h[5]}</span>
              </div>
            ))}
            {reg.length && !regShown.length ? <div className="cap" data-testid="submittal-nomatch" style={{ padding: '8px 0' }}>{tr('projects.no_submittal_matches')}</div> : null}
          </div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 }} id="pf-progress">
          <HeadBar label={tr('projects.progress_collection')} cap={progLabel}><TagBadge kind="warn">{tr('projects.proposals_not_written')}</TagBadge></HeadBar>
          <RoundsView ctx={ctx} real={real} sel={rsel} setSel={setRsel} onChange={() => setPv(n => n + 1)} />
          <div style={{ padding: '4px 14px 0', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '14px minmax(0, 1fr) 44px 50px 36px 76px', gap: 8, alignItems: 'center', height: 22, borderBottom: '1px solid var(--line)' }}><span /><ThCell>{tr('projects.activity')}</ThCell><ThCell>{tr('projects.now')}</ThCell><ThCell>{tr('projects.prop')}</ThCell><ThCell>{tr('projects.var')}</ThCell><ThCell>{tr('projects.from')}</ThCell></div>
            <div data-testid="review-filters" style={{ display: 'flex', alignItems: 'center', gap: 8, height: 30, fontSize: 11.5 }}>
              <select value={pf.from} onChange={e => setPf({ ...pf, from: e.target.value })} aria-label={tr('projects.filter_by_lead')} style={{ height: 24, fontSize: 11.5, border: '1px solid var(--line-2)', borderRadius: 5 }}>
                <option value="all">{tr('projects.all_leads')}</option>{fromOpts.map(f => <option key={f} value={f}>{f}</option>)}
              </select>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}><input type="checkbox" checked={pf.flag} onChange={e => setPf({ ...pf, flag: e.target.checked })} />{tr('projects.flagged_only')}</label>
              <input value={pf.text} onChange={e => setPf({ ...pf, text: e.target.value })} placeholder={tr('projects.find_activity')} aria-label={tr('projects.find_activity')} style={{ height: 24, fontSize: 11.5, padding: '0 6px', border: '1px solid var(--line-2)', borderRadius: 5, minWidth: 0, flexGrow: 1 }} />
              {shownRows.length < pRows.length ? <span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{tr('projects.shown_of', { n: shownRows.length, total: pRows.length })}</span> : null}
            </div>
            {shownRows.map(r => (
              <div key={r.id} data-flagged={flagged(r) ? 'yes' : undefined} title={flagged(r) ? tr('projects.variance_flagged') : undefined} onClick={() => toggle(r.id)} style={{ background: flagged(r) ? '#FBEFE6' : undefined, display: 'grid', gridTemplateColumns: '14px minmax(0, 1fr) 44px 50px 36px 76px', gap: 8, alignItems: 'center', height: 25, borderBottom: '1px solid var(--line)', fontSize: 11.5, cursor: real ? 'pointer' : 'default' }} role="button" tabIndex={0} onKeyDown={keyActivate(() => toggle(r.id))}>
                {r.sel ? <span style={{ width: 12, height: 12, borderRadius: 3, background: 'var(--ink)', color: 'var(--on-ink-2)', fontSize: 9, display: 'grid', placeItems: 'center' }}>✓</span> : <span style={{ width: 12, height: 12, borderRadius: 3, border: '1px solid #C9BCA3', boxSizing: 'border-box' }} />}
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{r.id}</span> {r.name} {r.notDue ? <span className="mono" style={{ fontSize: 9, color: 'var(--warn-ink)' }}>{tr('projects.start_not_due')}</span> : null}</span>
                <span className="mono">{r.now}%</span><b className="mono">{r.prop}%</b><span className="mono" style={{ color: r.notDue ? 'var(--warn-ink)' : r.var >= 0 ? '#2F6B4F' : '#B4451F' }}>{r.var > 0 ? '+' : ''}{r.var}</span><span style={{ fontSize: 10.5, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.from}</span>
              </div>
            ))}
            {fin ? <div data-testid="finish-preview" className="mono" style={{ fontSize: 10.5, padding: '4px 0', color: fin.delta < 0 ? 'var(--ok-ink)' : fin.delta > 0 ? '#B4451F' : 'var(--muted)' }}>{tr('projects.finish_preview', { now: dmy(fin.now), next: dmy(fin.next), delta: (fin.delta > 0 ? '+' : '') + fin.delta, n: pick.length })}</div> : null}
            {real ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 32, fontSize: 11.5 }}>
                <button className="btn sm" type="button" disabled={!ctx.project} onClick={() => download(fileStem(ctx.meta.name) + '-return.csv', returnTemplateCsv(ctx.project, retTag()), 'text/csv')}>{tr('projects.return_template')}</button>
                <button className="btn sm" type="button" disabled={!ctx.project} onClick={() => retRef.current && retRef.current.click()}>{tr('projects.import_return')}</button>
                <input ref={retRef} type="file" accept=".csv,.txt" style={{ display: 'none' }} onChange={onReturn} />
              </div>
            ) : null}
          </div>
          <div style={{ flexGrow: 1 }} />
          <div style={{ fontSize: 10.5, color: 'var(--muted)', padding: '4px 14px 0' }}>{tr('projects.nothing_writes_until_accepted_logs_what', { v0: real ? tr('projects.the_new_revision') : 'rev 08' })}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 14px 10px' }}>
            <div style={{ flexGrow: 1 }} />
            <button className="btn ghost sm" type="button" onClick={() => (!real ? ctx.toast(tr('projects.demo_nothing_to_reject')) : rnd ? (rejectProposals(ctx.store.api, rCid, rnd.id, (prog.rows as Array<Record<string, any>>).filter(r => prog.sel.includes(r.id)).map(r => r.recId)), setPv(n => n + 1), setProg({ sel: [] })) : setProg({ rows: (prog.rows as Array<{ id: string }>).filter(r => !prog.sel.includes(r.id)), sel: [] }))}>{tr('projects.reject')}</button>
            <button className="btn sm" type="button" onClick={() => ctx.toast(real ? tr('projects.send_the_return_template_to_the_leads') : tr('projects.chased_fit_out_lead_and_commissioning'))}>{real ? tr('projects.chase') : tr('projects.chase_2')}</button>
            <button className="btn primary sm" type="button" disabled={real && !nSel} onClick={accept}>{tr('projects.accept_batch', { nSel })}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
