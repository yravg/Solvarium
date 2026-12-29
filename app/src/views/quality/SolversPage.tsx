// Settings › Quality › Solvers (board CH23, rows CHS-420..431): the five solvers that exist in code, with status, repeatability and the last
// result on the open project; benchmark numbers from bench/*.json; a solver's inputs, outputs, settings with defaults, agent tools with
// tiers, algorithms and limits; a run on the open project with timings, the after-run checks and a run history. Running changes nothing in
// the schedule. Owner 2026-11-09: only algorithms in code are listed. Logic: analysis/quality/pages.js.
import React, { useMemo, useState } from 'react';
import { Page, Card, Pill, Btn, Table, Banner, Empty, fmtTime, lsStore } from '../skilllab/kit.tsx';
import type { LabApi, LabProject } from '../skilllab/state.ts';
import { useT, demoProject } from '../skilllab/state.ts';
import { SOLVERS, solverTools, OPT_SETTINGS, ALGORITHMS, ITERS_MIN, ITERS_MAX, DEFAULT_SEED, solverBenchRows, runSolvers, SOLVER_RUNS_KEY, readRuns, writeRuns, appendRun } from '../../analysis/quality/pages.ts';
import type { SolverCheckResult } from './checks.ts';
import { solverCheck, readSolverCheck, writeSolverCheck } from './checks.ts';
import { Kpi } from './BenchmarkPage.tsx';
import * as E from '../../engine/engine.js';
import engines from '../../../bench/engines-summary.json';
import parity from '../../../bench/spider-parity.json';
import './quality.css';

interface StoredSolverRun {
  id: string;
  at: number;
  project: string;
  n: number;
  cpm: number;
  level: number;
  opt: number;
  iters: number;
  seed: number;
  ms: number;
}

interface SolverRunResult {
  ok: boolean;
  error?: string;
  n: number;
  cpm: number;
  level: number;
  opt: number;
  iters: number;
  seed: number;
  timings: Array<{ id: string; ms: number }>;
  checks: Array<{ id: string; ok: boolean; a?: number; b?: number }>;
}

interface SolverBenchRow {
  id: string;
  devPct?: number;
  atBest?: number;
  instances?: number;
  optimal?: boolean;
  checks?: number;
  failed?: number;
  exports?: number;
  matched?: number;
  reached?: number;
  runs?: number;
  seed?: number;
  iters?: number;
  maxDevH?: number;
}

type SolversView = { v: 'list' } | { v: 'detail'; id: string } | { v: 'run' };

const ITERS = 1500;
const projectOf = (api?: LabApi | null): LabProject | null => {
  try {
    const p = api && api.project ? api.project() : null;
    return p && p.activities && p.activities.length ? p : null;
  } catch { return null; }
};

export interface SolversPageProps {
  api?: LabApi | null;
  solver?: string | null;
}

export function SolversPage({ api, solver = null }: SolversPageProps) {
  const t = useT(api, 'quality');
  const [view, setView] = useState<SolversView>(solver ? { v: 'detail', id: solver } : { v: 'list' });
  const [check, setCheck] = useState<SolverCheckResult | null>(() => readSolverCheck(lsStore()));
  const [busy, setBusy] = useState(false);
  const [runs, setRuns] = useState<StoredSolverRun[]>(() => readRuns(lsStore(), SOLVER_RUNS_KEY) as StoredSolverRun[]);
  const [result, setResult] = useState<SolverRunResult | null>(null);
  const open = projectOf(api), proj = open || demoProject(), pname = open ? (open.name || t('open_project')) : t('demo_project');
  const bench = useMemo(() => solverBenchRows(engines, parity) as unknown as SolverBenchRow[], []);
  const mine = runs.filter(r => r.project === pname);
  const lastMine = mine[mine.length - 1] || null;
  const runAll = async () => { setBusy(true); const c = await solverCheck(); writeSolverCheck(lsStore(), c); setCheck(c); setBusy(false); };
  const runHere = () => {
    setBusy(true);
    setTimeout(() => {
      const r = runSolvers(E as unknown as Parameters<typeof runSolvers>[0], { ...proj, activities: proj.activities || [] }, { seed: DEFAULT_SEED, iters: ITERS }) as SolverRunResult;
      setResult(r);
      if (r.ok) {
        const rec: StoredSolverRun = {
          id: 's' + Date.now().toString(36),
          at: Date.now(),
          project: pname,
          n: r.n,
          cpm: r.cpm,
          level: r.level,
          opt: r.opt,
          iters: ITERS,
          seed: DEFAULT_SEED,
          ms: r.timings.reduce((s, x) => s + x.ms, 0),
        };
        const next = appendRun(runs, rec);
        setRuns(next);
        const st = lsStore();
        if (st) writeRuns(st, next, SOLVER_RUNS_KEY);
      }
      setBusy(false); setView({ v: 'run' });
    }, 0);
  };
  const lastRes = (id: string) => (!lastMine ? null : id === 'cpm' ? t('d_val', { n: lastMine.cpm }) : id === 'level' ? t('d_val', { n: lastMine.level }) : id === 'opt' ? t('d_val', { n: lastMine.opt }) : null);
  const statusPill = (s: { status: string }) => <Pill k={s.status === 'built' ? 'ok' : 'warn'}>{t('st_' + s.status)}</Pill>;
  const spider = bench.find(b => b.id === 'spider_cpm');
  let body;
  if (view.v === 'detail') {
    const s = SOLVERS.find(x => x.id === view.id) || SOLVERS[0];
    body = (
      <>
        <div className="lq-bar">{statusPill(s)}<span className="lq-mu">{t('rep_' + s.repeat)}</span><span className="lq-sp" /><Btn k="sm" onClick={() => setView({ v: 'list' })}>{t('all_solvers')}</Btn>
          {['cpm', 'level', 'opt'].includes(s.id) ? <Btn k="pri" onClick={runHere} disabled={busy} testid="solvers-run-here">{t(busy ? 'running' : 'run_here')}</Btn> : null}</div>
        <div className="q-io"><div><h5>{t('inputs')}</h5><p style={{ margin: 0 }}>{t('in_' + s.id)}</p></div><div><h5>{t('outputs')}</h5><p style={{ margin: 0 }}>{t('out_' + s.id)}</p></div></div>
        <Card title={t('settings')} desc={t(s.id === 'opt' ? 'settings_d' : 'settings_none_' + s.id)} testid="solvers-settings">
          {s.id === 'opt' ? OPT_SETTINGS.map(o => <div className="q-cfg" key={o.id}><b>{t('cfg_' + o.id)}</b><span>{t('cfg_' + o.id + '_d', { min: ITERS_MIN, max: ITERS_MAX })}</span><code>{String(o.def ?? '')}</code></div>) : null}
        </Card>
        <Card title={t('tools')} desc={t('tools_d')}>
          {solverTools(s.id).length ? <Table label={t('tools')} heads={[t('h_tool'), t('h_tier'), t('h_does')]} widths={[170, 70, 480]}
            rows={solverTools(s.id).map(x => ({ key: x.id, cells: [<code key="c">{x.id}</code>, <Pill key="p" k={x.tier === 'T0' ? 'ok' : x.tier === 'T1' ? 'acc' : 'warn'}>{String(x.tier)}</Pill>, t('tool_' + x.id.replace(':', '_'))] }))} /> : <Empty>{t('no_tools')}</Empty>}
        </Card>
        {s.id === 'opt' ? <Card title={t('algorithms')} desc={t('algorithms_d')} testid="solvers-algorithms">
          <Table label={t('algorithms')} heads={[t('h_algo'), t('h_status'), t('h_where')]} widths={[320, 120, 340]}
            rows={ALGORITHMS.map(a => ({ key: a.id, cells: [t('algo_' + a.id), <Pill key="p" k="ok">{t('st_built')}</Pill>, <code key="c">{'engine.js ' + a.code}</code>] }))} /></Card> : null}
        <Card title={t('limits')}><div className="lq-res">{t('limit_' + s.id, { min: ITERS_MIN, max: ITERS_MAX })}</div></Card>
      </>
    );
  } else if (view.v === 'run' && result) {
    const tot = Math.max(1, ...result.timings.map((_, i) => result.timings.slice(0, i + 1).reduce((s, y) => s + y.ms, 0)));
    let acc = 0;
    body = !result.ok ? <Banner k="bad">{t('run_failed', { e: result.error })}</Banner> : (
      <>
        <Banner k={result.opt < result.level ? 'ok' : 'info'}>{t(result.opt < result.level ? 'run_better' : 'run_same', { a: result.level, b: result.opt })}</Banner>
        <div className="lq-bar"><span className="lq-mu">{t('run_meta', { p: pname, n: result.n, seed: result.seed, it: result.iters })}</span><span className="lq-sp" /><Btn k="sm" onClick={() => setView({ v: 'list' })}>{t('all_solvers')}</Btn></div>
        <div className="q-kpis">
          <Kpi lab={t('name_cpm')} num={result.cpm} small={t('d_unit')} sub={t('kpi_cpm_d')} chip={t('lower_bound')} k="ok" />
          <Kpi lab={t('name_level')} num={result.level} small={t('d_unit')} sub={t('kpi_level_d')} chip={t('baseline')} />
          <Kpi lab={t('name_opt')} num={result.opt} small={t('d_unit')} sub={t('kpi_opt_d', { n: result.iters })} chip={(result.opt - result.level) + ' ' + t('d_unit')} k="ok" />
          <Kpi lab={t('gap')} num={result.opt - result.cpm} small={t('d_unit')} sub={t('gap_d', { a: result.opt, b: result.cpm })} chip={result.opt > result.cpm ? t('resource_bound') : t('at_cpm')} k="warn" />
        </div>
        <Card title={t('where_time')} desc={t('where_time_d')} testid="solvers-waterfall">
          <div className="q-wf"><div className="ax"><span /><div><span>0</span><span>{Math.round(tot / 2)} ms</span><span>{Math.round(tot)} ms</span></div><span /></div>
            {result.timings.map(x => { const a = acc; acc += x.ms; return <div className="r" key={x.id}><span className="nm">{t('step_' + x.id)}</span><span className="tr"><i className={x.id === 'opt' ? '' : 'k'} style={{ left: (100 * a / tot) + '%', width: Math.max(1.2, 100 * x.ms / tot) + '%' }} /></span><span className="du">{Math.round(x.ms)} ms</span></div>; })}
          </div>
        </Card>
        <Card title={t('after_checks')} desc={t('after_checks_d')} testid="solvers-checks">
          <Table label={t('after_checks')} heads={[t('h_check'), t('h_result'), '']} widths={[330, 250, 200]}
            rows={result.checks.map(c => ({ key: c.id, cells: [t('chk_' + c.id), c.id === 'same' ? t(c.ok ? 'identical' : 'differs') : c.a + ' ' + (c.id === 'lower' ? '≥ ' : '= ') + c.b, <Pill key="p" k={c.ok ? 'ok' : 'bad'}>{t(c.ok ? 'pass' : 'fail')}</Pill>] }))} />
        </Card>
        <Card title={t('history')} desc={t('history_d')}>
          <Table label={t('history')} heads={[t('h_when'), t('h_project'), t('h_result'), t('h_budget')]} widths={[170, 220, 200, 200]}
            rows={[...mine].reverse().slice(0, 10).map(r => ({ key: r.id, cells: [fmtTime(r.at), r.project, t('run_line', { c: r.cpm, l: r.level, o: r.opt }), t('budget', { n: r.iters, s: r.seed })] }))} />
        </Card>
      </>
    );
  } else {
    body = (
      <>
        <div className="q-kpis">
          <Kpi lab={t('kpi_solvers')} num={SOLVERS.length} small="" sub={t('kpi_solvers_d')} chip={t('n_partial', { n: SOLVERS.filter(s => s.status === 'partial').length })} k="warn" />
          <Kpi lab={t('kpi_j30')} num={check ? check.j30 : '-'} small={t('d_unit')} sub={check ? t('checked_at', { at: fmtTime(check.at) }) : t('press_checks')} chip={check ? t(check.j30 === 43 ? 'optimum' : 'not_optimum') : null} k={check && check.j30 === 43 ? 'ok' : 'bad'} />
          <Kpi lab={t('kpi_replay')} num={check && check.replay != null ? check.replay : '-'} small={t('d_unit')} sub={t('kpi_replay_d')} chip={check ? t(check.replay === 227 ? 'eq_planlab' : 'not_reached') : null} k={check && check.replay === 227 ? 'ok' : 'bad'} />
          {spider ? <Kpi lab={t('kpi_spider')} num={(spider.checks || 0) - (spider.failed || 0)} small={'/ ' + spider.checks} sub={t('kpi_spider_d', { n: spider.exports, f: spider.failed })} chip={t('h_off', { h: spider.maxDevH })} k="ok" /> : null}
        </div>
        <Card title={t('solvers')} desc={t('solvers_d', { p: pname })} right={<Btn k="sm" onClick={runAll} disabled={busy} testid="solvers-run-checks">{t(busy ? 'running' : 'run_checks')}</Btn>} testid="solvers-list">
          {SOLVERS.map(s => (
            <button type="button" key={s.id} className="q-sv" onClick={() => setView({ v: 'detail', id: s.id })} data-testid={'solver-' + s.id}>
              <span className="nm"><b>{t('name_' + s.id)}</b><span>{t('rep_' + s.repeat)}</span></span>
              <p>{t('role_' + s.id)}<br /><span className="lq-mu">{t('when_' + s.id)}</span></p>
              <span className="ft">{statusPill(s)}{lastRes(s.id) ? <span className="q-num lq-mu">{lastRes(s.id)}</span> : null}<span className="q-num lq-mu">{lastMine && lastRes(s.id) ? t('last_run_at', { at: fmtTime(lastMine.at) }) : t('not_run')}</span></span>
            </button>))}
        </Card>
        <Card title={t('benchmarks')} desc={t('benchmarks_d')} testid="solvers-bench">
          <Table label={t('benchmarks')} heads={[t('h_bench'), t('h_result'), t('h_ref'), '']} widths={[180, 290, 250, 90]}
            rows={bench.map(b => ({ key: b.id, cells: [<b key="b">{t('b_' + b.id)}</b>,
              b.id.startsWith('j') ? t('b_psplib', { d: (b.devPct || 0).toFixed((b.devPct || 0) < 1 ? 3 : 2), n: b.atBest, of: b.instances, k: t(b.optimal ? 'over_opt' : 'over_best') }) : b.id === 'spider_cpm' ? t('b_cpm_r', { n: b.checks, f: b.failed, e: b.exports })
                : b.id === 'spider_rsc' ? t('b_rsc_r', { n: b.matched, of: b.exports }) : t('b_opt_r', { n: b.reached, of: b.runs }),
              b.id.startsWith('j') ? t('b_budget', { s: b.seed, n: b.iters }) : b.id === 'spider_cpm' ? t('b_maxdev', { h: b.maxDevH }) : t('b_spider_ref'),
              <span key="m" className="q-real">{t('measured')}</span>] }))} />
        </Card>
      </>
    );
  }
  return <div data-testid="models-solvers"><Page title={view.v === 'detail' ? t('name_' + view.id) : t('solvers_title')} desc={view.v === 'detail' ? t('role_' + view.id) : t('solvers_desc')} wide testid="quality-solvers">{body}</Page></div>;
}
