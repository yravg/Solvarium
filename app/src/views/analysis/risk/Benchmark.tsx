import React, { useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement, ReactNode } from 'react';
import { RiskStyle, riskState, currentResult, download, fmtFinish, dayIndex, LOW_ITERATIONS } from './common.tsx';
import { startSimulation } from '../../../analysis/risk/mcPool.ts';
import BenchmarkCurve from './BenchmarkCurve.tsx';
import type { BenchmarkDateMarker } from './BenchmarkCurve.tsx';
import { riskCaption } from './Results.tsx';
import { TOOLS, TOLERANCE, parseReference, compare, benchmarkMd, syntheticReference, referenceCsv, stressProject, triInputs } from '../../../analysis/risk/benchmark.ts';
import type { BenchmarkCheck, BenchmarkCompareResult, BenchmarkTolerance, BenchmarkToolKey, BenchmarkVerdict, ParsedReferenceOk } from '../../../analysis/risk/benchmark.ts';
import { Tag } from '../reports/bits.tsx';
import { tr } from '../../../i18n/index.js';
import { Input } from '../../../design/ui';

type ToleranceKey = 'finishWd' | 'probPts' | 'ciPts' | 'rank' | 'curvePts';
type NamedRefEntry = ParsedReferenceOk & { name?: string };

interface BenchmarkTiming {
  ok: boolean;
  iterations: number;
  budgetS: number;
  activities: number;
  links: number;
  seconds: number;
  perSecond: number;
  share: number;
  pass: boolean;
  workers: number | null;
  mode: string | null;
  memoryMb: number | null;
}

interface BenchmarkBag {
  tool?: BenchmarkToolKey;
  refs?: Partial<Record<BenchmarkToolKey, NamedRefEntry>>;
  tol?: Partial<BenchmarkTolerance>;
  timing?: BenchmarkTiming | null;
  timingRun?: { done: number; total: number } | null;
}

interface SimHandle {
  cancel?: () => void;
  abort: () => void;
}

interface SimResult {
  ok?: boolean;
  cancelled?: boolean;
  error?: string;
  runInfo?: { workers?: number; mode?: string };
}

interface RiskBenchmarkCtx {
  an: { risk?: { bench?: BenchmarkBag; [key: string]: unknown } };
  setAn: (area: string, updater: (prev: Record<string, unknown>) => Record<string, unknown>) => void;
  project: {
    name?: string;
    activities: Array<{ preds: unknown[]; [key: string]: unknown }>;
    calendars?: unknown;
    defaultCal?: unknown;
    horizon?: unknown;
    dataDate?: unknown;
    resources?: unknown[];
    dayCost?: unknown;
    [key: string]: unknown;
  } | null;
  startDate: string;
  toast: (msg: string) => void;
  [key: string]: unknown;
}

interface PerfWithMemory extends Performance {
  memory?: { usedJSHeapSize: number };
}

const TagBadge = Tag as (props: { kind?: string; children?: ReactNode; style?: CSSProperties }) => ReactElement;

// Risk · Benchmark (RiskBenchmark.dc.html, F45): SchedMate's open run against a reference tool's export.
// The reference and the last timing live in the analysis bag for the session; the run itself is never re-run here.
const bag = (ctx: RiskBenchmarkCtx): BenchmarkBag => (ctx.an.risk || {}).bench || {};
const patch = (ctx: RiskBenchmarkCtx, p: Partial<BenchmarkBag>): void =>
  ctx.setAn('risk', (r) => ({ bench: { ...((r.bench as BenchmarkBag) || {}), ...p } }));
const sign = (n: number): string => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(Math.round(n * 10) / 10);
const KIND: Record<BenchmarkVerdict, string> = { pass: 'ok', warn: 'warn', fail: 'bad' };

// Timing (US-MC01: 5,000 activities in under 60 s at the 10,000-iteration floor): the open project repeated to 5,000 activities and run through
// startSimulation, the same worker pool the Risk screens use, so the figure is what a real run costs, not one worker's.
const BENCH_ITERATIONS = LOW_ITERATIONS;
let handle: SimHandle | null = null; // the running timing simulation: { cancel(), abort() }
function startTiming(ctx: RiskBenchmarkCtx, iterations: number, budgetS: number): void {
  const p = ctx.project;
  if (!p) return;
  const P = stressProject(p, 5000) as { activities: Array<{ preds: unknown[] }> };
  const t0 = Date.now();
  const done = (ok: boolean, extra?: Omit<BenchmarkTiming, 'ok' | 'iterations' | 'budgetS'>): void =>
    patch(ctx, { timing: ok && extra ? { ok, iterations, budgetS, ...extra } : null, timingRun: null });
  if (handle) handle.abort();
  patch(ctx, { timingRun: { done: 0, total: iterations } });
  const payload = { project: { name: p.name, activities: P.activities, calendars: p.calendars, defaultCal: p.defaultCal, horizon: p.horizon, dataDate: p.dataDate, resources: p.resources || [], dayCost: p.dayCost }, cfg: { inputs: triInputs(P) }, opts: { iterations, seed: 1 } };
  const h: SimHandle = startSimulation(payload, {
    onProgress: (d: number, total: number) => patch(ctx, { timingRun: { done: d, total } }),
    onDone: (r: SimResult) => {
      if (handle !== h) return;
      handle = null;
      if (!r || r.ok === false || r.cancelled) { done(false); if (r && r.ok === false && !r.cancelled) ctx.toast(tr('risk.simulation_failed', { error: r.error })); return; }
      const seconds = (Date.now() - t0) / 1000;
      const perf = typeof performance !== 'undefined' ? (performance as PerfWithMemory) : undefined;
      done(true, {
        activities: P.activities.length,
        links: P.activities.reduce((n, a) => n + a.preds.length, 0),
        seconds,
        perSecond: Math.round(iterations / seconds),
        share: seconds / budgetS,
        pass: seconds <= budgetS,
        workers: r.runInfo ? (r.runInfo.workers ?? null) : null,
        mode: r.runInfo ? (r.runInfo.mode ?? null) : null,
        memoryMb: perf && perf.memory ? Math.round(perf.memory.usedJSHeapSize / 1048576) : null,
      });
    },
    onError: (error: unknown) => { if (handle !== h) return; handle = null; done(false); ctx.toast(tr('risk.simulation_failed', { error })); },
  });
  handle = h;
}
function stopTiming(ctx: RiskBenchmarkCtx): void { if (handle) { handle.abort(); handle = null; } patch(ctx, { timingRun: null }); }

export default function Benchmark({ ctx }: { ctx: RiskBenchmarkCtx }): ReactElement {
  const st = riskState(ctx), res = currentResult(ctx, st), b = bag(ctx);
  const tool: BenchmarkToolKey = b.tool || 'spider';
  const refs = b.refs || {};
  const ref = refs[tool] || null;
  const tol: BenchmarkTolerance = { ...TOLERANCE, ...(b.tol || {}) };
  const file = useRef<HTMLInputElement | null>(null);
  const [err, setErr] = useState('');
  const real = !!ctx.project && !!res && !!res.ok;
  const c0 = (st.contract || {}) as { contractDate?: string; ldDate?: string };
  const short = (v: string | undefined): string | null => { const q = dayIndex(ctx.startDate, v); return q == null ? null : fmtFinish(ctx.startDate, q + 1, 'd'); };
  const dateSpecs: Array<[string, string | undefined, string]> = [['contract', c0.contractDate, 'risk.bench_contract'], ['ld', c0.ldDate, 'risk.bench_ld']];
  const dates: BenchmarkDateMarker[] = dateSpecs
    .filter((entry): entry is [string, string, string] => Boolean(short(entry[1])))
    .map(([key, iso, lbl]) => ({ key, iso, label: tr(lbl) + ' ' + short(iso), t: (dayIndex(ctx.startDate, iso) as number) + 1 }));
  const cmp: BenchmarkCompareResult | null = real && ref ? compare(res, ctx.project, ref, { startDate: ctx.startDate, tol, dates }) : null;
  const onFile = (e: ChangeEvent<HTMLInputElement>): void => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      const p = parseReference(String(r.result));
      if (!p.ok) { setErr(tr('risk.bench_bad_file', { name: f.name, error: p.error })); return; }
      setErr(''); patch(ctx, { refs: { ...refs, [tool]: { ...p, name: f.name } } });
    };
    r.readAsText(f);
  };
  const demoRef = (): void => { if (real) patch(ctx, { refs: { ...refs, [tool]: { ...syntheticReference(res, ctx.project, ctx.startDate, { tool }), name: tr('risk.bench_synthetic_name') } } }); };
  const exportMd = (): void => { if (cmp) download('mc-benchmark-' + tool + '.md', benchmarkMd(cmp, { title: tr('risk.bench_title') }), 'text/markdown'); };
  const setTol = (k: ToleranceKey) => (e: ChangeEvent<HTMLInputElement>): void => patch(ctx, { tol: { ...(b.tol || {}), [k]: Math.max(0, +e.target.value || 0) } });
  const T = b.timing, run = b.timingRun;
  const FIN = ['finish', 'prob', 'curve'], live = !!(cmp && !cmp.blocked);
  const fin = live && cmp ? cmp.checks.filter(c => FIN.includes(c.kind)) : [];
  const rest = live && cmp ? cmp.checks.filter(c => !FIN.includes(c.kind)) : [];
  const cell = (c: BenchmarkCheck, v: number | null): string | number => (c.kind === 'finish' ? fmtFinish(ctx.startDate, v, 'd', true) : c.kind === 'prob' ? (Math.round((v ?? 0) * 10) / 10) + '%' : c.kind === 'ci' || c.kind === 'curve' ? (Math.round((v ?? 0) * 10) / 10).toFixed(1) : v == null ? '—' : v);
  const label = (c: BenchmarkCheck): string => (c.kind === 'curve' ? tr('risk.bench_tol_curve') : c.measure);
  const basisNote = live && cmp ? tr('risk.bench_rank_' + cmp.rank.state, { basis: String(cmp.rank.ref || '').toUpperCase() }) : '';
  const G = { gridTemplateColumns: 'minmax(0, 1fr) 76px 76px 70px 44px 72px' };
  const tolFields: Array<[ToleranceKey, string, string]> = [
    ['finishWd', 'risk.bench_tol_finish', 'wd'],
    ['probPts', 'risk.bench_tol_prob', 'pts'],
    ['ciPts', 'risk.bench_tol_ci', 'pts'],
    ['rank', 'risk.bench_tol_rank', 'places'],
    ['curvePts', 'risk.bench_tol_curve', 'pts'],
  ];
  const toolEntries = Object.entries(TOOLS) as Array<[BenchmarkToolKey, string]>;
  return (
    <div className="rk rk-page" data-testid="risk-benchmark">
      <RiskStyle />
      <div style={{ padding: '10px 14px 0', display: 'flex', alignItems: 'center', gap: 10 }}><div style={{ flexGrow: 1 }} />
        {cmp && !cmp.blocked ? <TagBadge kind={cmp.ok ? 'ok' : 'bad'}>{tr('risk.bench_counts', { pass: cmp.counts.pass, warn: cmp.counts.warn, fail: cmp.counts.fail })}</TagBadge> : null}
        <button className="btn cream sm" type="button" data-testid="bench-export" disabled={!cmp} onClick={exportMd}>{tr('risk.bench_export')}</button></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 400px) minmax(0, 1fr) minmax(0, 420px)', gap: 10, padding: 10 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="panel"><div className="hd"><span className="lbl">{tr('risk.bench_source')}</span></div>
            <div style={{ padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {toolEntries.map(([k, name]) => (
                <label key={k} data-testid={'bench-tool-' + k} style={{ display: 'flex', gap: 8, alignItems: 'center', border: '1px solid var(--line)', borderRadius: 4, padding: '6px 10px', background: tool === k ? 'var(--card)' : 'var(--surface)', cursor: 'pointer' }}>
                  <input type="radio" name="bench-tool" checked={tool === k} onChange={() => patch(ctx, { tool: k })} />
                  <b style={{ fontSize: 12 }}>{name}</b><span className="cap">{tr(k === 'spider' ? 'risk.bench_main' : 'risk.bench_additional')}</span>
                  <div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{refs[k] ? refs[k]?.name : ''}</span>
                </label>
              ))}
              <span className="cap">{tr('risk.bench_columns')}</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button className="btn sm" type="button" data-testid="bench-choose" onClick={() => file.current && file.current.click()}>{tr('risk.bench_choose')}</button>
                <button className="btn ghost sm" type="button" data-testid="bench-synthetic" disabled={!real} title={real ? undefined : tr('risk.bench_needs_run')} onClick={demoRef}>{tr('risk.bench_use_synthetic')}</button>
                <button className="btn ghost sm" type="button" data-testid="bench-synthetic-csv" disabled={!ref || !ref.synthetic} onClick={() => { if (ref) download('synthetic-' + tool + '-mc.csv', referenceCsv(ref)); }}>{tr('risk.bench_save_synthetic')}</button>
              </div>
              <input ref={file} type="file" accept=".csv,.json,text/csv,application/json" style={{ display: 'none' }} onChange={onFile} />
              {err ? <span role="alert" data-testid="bench-error" style={{ fontSize: 11, color: 'var(--bad-ink)' }}>{err}</span> : null}
              {ref && ref.synthetic ? <span data-testid="bench-synthetic-tag" style={{ fontSize: 11, lineHeight: 1.4, color: 'var(--warn-ink)', border: '1px dashed var(--warn)', borderRadius: 4, padding: '3px 7px' }}>{tr('risk.bench_synthetic_note')}</span> : null}
            </div></div>
          <div className="panel" data-testid="bench-compat"><div className="hd"><span className="lbl">{tr('risk.bench_same_model')}</span></div>
            {cmp ? <>
              <div className="tr h" style={{ gridTemplateColumns: 'minmax(0, 1fr) 62px 70px 88px' }}><span>{tr('risk.bench_check')}</span><span>Solvarium</span><span>{tr('risk.bench_reference')}</span><span>{tr('risk.bench_match')}</span></div>
              {cmp.compat.rows.map(r => <div key={r.key} className="tr" style={{ gridTemplateColumns: 'minmax(0, 1fr) 62px 70px 88px' }}><span>{tr('risk.bench_c_' + r.key)}</span><span className="m">{r.ours}</span><span className="m">{r.ref == null ? '—' : r.ref}</span>
                <span data-testid={'bench-compat-' + r.key}><TagBadge kind={r.state === 'same' ? 'ok' : r.state === 'differs' ? 'bad' : r.state === 'warn' ? 'warn' : undefined}>{tr('risk.bench_s_' + r.state.replace('/', ''))}</TagBadge></span></div>)}
              <div className="cap" style={{ padding: '6px 14px 8px' }}>{cmp.blocked ? <b style={{ color: 'var(--bad-ink)' }} data-testid="bench-blocked">{tr('risk.bench_blocked')}</b> : tr('risk.bench_seed_note')}</div>
            </> : <div className="cap" style={{ padding: '8px 14px' }} data-testid="bench-empty">{!real ? tr('risk.bench_needs_run') : tr('risk.bench_needs_ref')}</div>}
          </div>
          <div className="panel"><div className="hd"><span className="lbl">{tr('risk.bench_tolerance')}</span><span className="cap">{tr('risk.bench_tolerance_cap')}</span></div>
            <div style={{ padding: '8px 12px', display: 'grid', gridTemplateColumns: '1fr 70px', gap: 6, alignItems: 'center' }}>
              {tolFields.map(([k, key, u]) => (
                <React.Fragment key={k}><span style={{ fontSize: 12 }}>{tr(key)} <span className="cap">± {u}</span></span>
                  <Input data-testid={'bench-tol-' + k} type="number" min={0} step={k === 'ciPts' || k === 'probPts' || k === 'curvePts' ? 0.5 : 1} value={tol[k]} onChange={setTol(k)} style={{ textAlign: 'right' }} /></React.Fragment>
              ))}
            </div></div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          {cmp && !cmp.blocked ? <>
            <div className="panel" data-testid="bench-finish"><div className="hd"><span className="lbl">{tr('risk.bench_finish')}</span><span className="cap">{TOOLS[tool]}</span></div>
              <div className="tr h" style={G}><span>{tr('risk.bench_measure')}</span><span>Solvarium</span><span>{tr('risk.bench_reference')}</span><span>Δ</span><span>{tr('risk.bench_tol')}</span><span>{tr('risk.bench_result')}</span></div>
              {fin.length ? fin.map((c, i) => <div key={i} className="tr" style={G}><span>{c.id} · {label(c)}</span><span className="m">{cell(c, c.ours)}</span><span className="m">{cell(c, c.ref)}</span><span className="m">{sign(c.delta)} {c.unit}</span><span className="m">± {c.tol}</span><span><TagBadge kind={KIND[c.result]}>{c.result}</TagBadge></span></div>) : <div className="cap" style={{ padding: '8px 14px' }}>{tr('risk.bench_no_rows')}</div>}
            </div>
            <div className="panel" data-testid="bench-ci"><div className="hd"><span className="lbl">{tr('risk.bench_ci_rank')}</span></div>
              <div className="tr h" style={G}><span>{tr('risk.bench_activity')}</span><span>Solvarium</span><span>{tr('risk.bench_reference')}</span><span>Δ</span><span>{tr('risk.bench_tol')}</span><span>{tr('risk.bench_result')}</span></div>
              <div className="cap" data-testid="bench-rank-basis" data-state={cmp.rank.state} style={{ padding: '6px 14px' }}>{basisNote}</div>
              {rest.length ? rest.map((c, i) => <div key={i} className="tr" style={G} title={c.name}><span>{c.id} · {c.name} · {c.measure}</span><span className="m">{cell(c, c.ours)}</span><span className="m">{cell(c, c.ref)}</span><span className="m">{Number.isFinite(c.delta) ? sign(c.delta) + ' ' + c.unit : tr('risk.bench_absent')}</span><span className="m">± {c.tol}</span><span><TagBadge kind={KIND[c.result]}>{c.result}</TagBadge></span></div>) : <div className="cap" style={{ padding: '8px 14px' }}>{tr('risk.bench_no_rows')}</div>}
              {cmp.unmatched.length ? <div className="cap" style={{ padding: '6px 14px 8px' }} data-testid="bench-unmatched">{tr('risk.bench_unmatched', { ids: cmp.unmatched.join(', ') })}</div> : null}
            </div>
          </> : null}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          {cmp && !cmp.blocked && res ? cmp.curves.map(cv => <BenchmarkCurve key={cv.id} curve={cv} res={res as any} dates={dates} startDate={ctx.startDate} toolName={TOOLS[tool]} />) : null}
          <div className="panel" data-testid="bench-timing"><div className="hd"><span className="lbl">{tr('risk.bench_runtime')}</span><TagBadge kind="warn">{tr('risk.bench_measured')}</TagBadge></div>
            <div style={{ padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {T ? <>
                <div><span className="lbl">{tr('risk.bench_seconds')}</span> <b className="mono" style={{ fontSize: 18 }} data-testid="bench-seconds">{T.seconds.toFixed(1)} s</b>
                  <span className="cap" style={{ marginLeft: 8 }}>{tr('risk.bench_net', { n: T.activities, l: T.links, it: T.iterations })}</span></div>
                <div style={{ height: 8, borderRadius: 4, background: 'var(--track)' }}><div style={{ height: 8, borderRadius: 4, width: Math.min(100, Math.round(T.share * 100)) + '%', background: T.pass ? 'var(--ok)' : 'var(--bad)' }} /></div>
                <span className="cap">{tr('risk.bench_budget_line', { s: T.seconds.toFixed(1), pct: Math.round(T.share * 100), budget: T.budgetS })} · {T.perSecond} {tr('risk.bench_per_s')}{T.workers ? ' · ' + tr('risk.bench_workers', { n: T.workers }) : ''}{T.memoryMb != null ? ' · ' + T.memoryMb + ' MB' : ''}</span>
              </> : <span className="cap">{tr('risk.bench_no_timing')}</span>}
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button className="btn sm" type="button" data-testid="bench-time" disabled={!ctx.project || !!run} onClick={() => startTiming(ctx, BENCH_ITERATIONS, 60)}>{tr('risk.bench_run_timing')}</button>
                {run ? <><button className="btn ghost sm" type="button" onClick={() => stopTiming(ctx)}>{tr('risk.bench_cancel')}</button><span className="mono cap">{run.done.toLocaleString('en-GB')} / {run.total.toLocaleString('en-GB')}</span></> : null}
              </div>
              <span className="cap">{tr('risk.bench_runtime_note')}</span>
            </div></div>
        </div>
      </div>
    </div>
  );
}
Benchmark.caption = riskCaption;
