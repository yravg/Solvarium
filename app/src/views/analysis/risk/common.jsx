import React from 'react';
import { branchProblems, runBlock } from '../../../analysis/risk/mc.js';
import { startSimulation, DEFAULT_ITERATIONS, LOW_ITERATIONS, SLOW_RUN_SECONDS, clampIterations, iterationAdvice, workersAvailable } from '../../../analysis/risk/mcPool.js';
import { fnv1a } from '../../../analysis/risk/fingerprint.js';
import { scenarioStoreKey, listScenarios, writeScenarios, uniqueName } from '../../../analysis/risk/scenarios.js';
import { DEMO_RUN } from '../../../analysis/risk/demo.js';
import { convergence, staleReason, resultsStore, percentiles } from '../../../analysis/risk/sensitivity.js';
import { wxPerAct, weatherCfg } from '../../../analysis/risk/weather.js';
import { logAudit } from '../../../projects/auditLog.js';
import { tr } from '../../../i18n/index.js';
import { baseOf, records } from '../../../analysis/timecost/model.js';
import { checkMatrix } from '../../../analysis/risk/correlate.js';
import { SetInSetup } from '../timecost/SetupMoney.jsx';
import { downloadFile } from '../../../util/download.js';
import { inputsKey, riskState, buildCfg, wxReadStore, scheduleSig } from '../../../analysis/risk/runState.js';
export { setupMoney, setupInputs, regStore, modelStore, inputsKey, savedInputs, saveInputs, riskState, templateInputs, generatedCost, pricedCost, terminalOf, trackedFor, buildCfg, wxReadStore, scheduleSig } from '../../../analysis/risk/runState.js'; // the run state lives there (CODE-09)

export const num = v => (+v).toLocaleString('en-GB', { maximumFractionDigits: 1 });
/** One setup rate: its value, or the "set in project setup" link while it is unset. */
export function Rate({ ctx, v, field, label }) {
  return v != null ? <b className="mono" data-testid={'rate-' + field}>{num(v)}</b> : <SetInSetup ctx={ctx} field={field} label={label && label.replace(/[‹›]/g, '')} />;
}

// Artboard classes the shared .an block does not carry (Risk / Exposure / CostRisk boards), scoped to .rk.
const CSS = `
.rk .hd{display:flex;align-items:center;gap:10px;padding:9px 14px 7px 14px;border-bottom:1px solid var(--line)}
.rk .th{display:grid;align-items:center;height:22px;padding:0 14px;border-bottom:1px solid var(--line)}
.rk .tr{column-gap:0;height:18px;font-size:11px;border-bottom:1px solid var(--line);font-variant-numeric:tabular-nums}
.rk .trk{position:relative;height:10px;border-radius:2px;background:var(--card-2)}
.rk .trk i{position:absolute;left:0;top:0;bottom:0;border-radius:2px}
.rk .tag.sm{height:18px;padding:0 7px;font-size:9.5px;letter-spacing:.04em}
.rk .tag.fl{border-color:var(--bad-line);background:var(--bad-soft);color:var(--bad-ink)}.rk .tag.fl .dot{background:var(--bad)}
.rk .btn{display:inline-flex;align-items:center;gap:7px}
.rk .btn.cream{border-color:var(--line-2);color:var(--text)}
.rk .btn.cream.ghost{border-color:transparent;color:var(--muted)}
.rk .btn.sm{height:26px;padding:0 10px;font-size:11.5px;border-radius:7px}
.rk .seg button{height:24px;padding:0 10px;border:0;border-radius:6px;background:transparent;color:var(--muted);font:inherit;font-size:11.5px;font-weight:600;cursor:pointer}
.rk .seg button.on{background:var(--ink);color:var(--on-ink)}
.rk .phc{display:inline-flex;align-items:center;height:16px;padding:0 5px;border-radius:4px;border:1px dashed var(--warn);font-family:var(--font-mono);font-size:9px;color:var(--warn-ink);white-space:nowrap}
.rk [data-testid="risk-runbar"]>*{flex:none;white-space:nowrap}.rk [data-testid="risk-runbar"]>.rk-fit{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
.rk .click{cursor:pointer}.rk .click:hover{background:var(--card)}
.rk input.cell{width:100%;height:20px;padding:0 5px;border:1px solid var(--line-2);border-radius:4px;background:var(--surface);font-size:11px;box-sizing:border-box}
.rk input.cell.err{border-color:var(--bad);background:var(--bad-soft)}
`;
export const RiskStyle = () => <style>{CSS}</style>;

export const pctS = x => (x == null || !isFinite(x) ? '—' : Math.round(x * 100) + '%');
export const fmt1 = x => (x == null || !isFinite(x) ? '—' : (Math.round(x * 10) / 10).toFixed(1));

// Engine day index → date. `t` is an exclusive finish, so the finish day is t − 1 (end of day).
export function dayDate(startDate, t) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(startDate || '2024-07-15');
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + t));
}
export function fmtFinish(startDate, t, unit = 'h:mm', year) {
  if (t == null || !isFinite(t)) return '—';
  const d = dayDate(startDate, Math.max(0, t - 1));
  const dd = String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + (year ? '/' + d.getUTCFullYear() : '');
  return unit === 'd' ? dd : unit === 'h:mm:ss' ? dd + ' 17:00:00' : dd + ' 17:00';
}
// 'YYYY-MM-DD' or 'DD/MM/YYYY' → engine day index (the LD date is an input, never computed).
export function dayIndex(startDate, s) {
  if (!s) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s), y, mo, d;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; } else if ((m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s))) { y = +m[3]; mo = +m[2]; d = +m[1]; } else return null;
  return Math.round((Date.UTC(y, mo - 1, d) - dayDate(startDate, 0).getTime()) / 86400000);
}


// ---------------------------------------------------------------- iterations (US-MC01)
// Default 10,000, settable from 100 to 100,000; below LOW_ITERATIONS the run bar warns, and a schedule big enough to
// make a run slow gets an estimate beside it. The numbers and the estimate live in mcPool.js (pure, tested in node).
export { DEFAULT_ITERATIONS, MIN_ITERATIONS, MAX_ITERATIONS, LOW_ITERATIONS, SLOW_RUN_SECONDS, clampIterations, estimateSeconds, iterationAdvice, workersAvailable } from '../../../analysis/risk/mcPool.js';

// ---------------------------------------------------------------- running (worker pool, or the page in slices)
let worker = null; // the running simulation handle (mcPool.js startSimulation): { cancel(), abort() }
function portable(p) {
  return { name: p.name, activities: p.activities, calendars: p.calendars, defaultCal: p.defaultCal, horizon: p.horizon, dataDate: p.dataDate, resources: p.resources || [], dayCost: p.dayCost };
}
const costSig = cost => (cost ? fnv1a(JSON.stringify(cost)) : null);
const openCid = ctx => (ctx.isDemo ? null : baseOf(ctx).cid);
// Last stored run of a mode on the open Projects-store version (confidence + criticality records, no iterations), or null.
export const storedRun = (ctx, mode = 'pre') => { const cid = openCid(ctx); return cid ? resultsStore(records(), cid).read(mode) : null; };
// A result is stale when the project version, the schedule, the revision or the cost inputs changed since its run.
export function isStale(ctx, res) {
  const s = res && res.stamp;
  if (!s) return false;
  if (s.rev && ctx.meta && s.rev !== ctx.meta.rev) return true;
  return !!staleReason(s, { cid: openCid(ctx), sched: ctx.project ? scheduleSig(ctx.project) : null, cost: costSig(riskState(ctx).cost) });
}
// Plain reason the correlation groups cannot be simulated, or null (the run is blocked, never silently adjusted).
export function matrixProblem(groups) {
  const m = checkMatrix(groups);
  if (m.ok) return null;
  const c = m.conflicts[0];
  if (c) return tr('risk.corr_conflict', { a: c.a, b: c.b, g1: c.groups[0], v1: c.values[0], g2: c.groups[1], v2: c.values[1] });
  return tr('risk.corr_inconsistent', { v0: m.suggestion.changes.map(x => `${x.a}–${x.b} ${x.from.toFixed(2)} → ${x.to.toFixed(2)}`).join(', ') });
}
// Plain reason a conditional branch cannot be simulated (loop, bad tie-back, step range), or null.
export function branchProblem(project, branches) {
  const ids = new Set(project ? project.activities.map(a => a.id) : []);
  const b = project && branchProblems(project, (branches || []).filter(x => ids.has(x.after) && +x.prob > 0))[0];
  return b ? tr('risk.branch_' + b.code.replace('-', '_'), { id: b.id, at: b.at }) : null;
}
export function startRun(ctx, mode) {
  const st = riskState(ctx);
  if (!ctx.project) { ctx.toast(tr('risk.open_a_project_to_run_the_simulation')); return; }
  const blk = runBlock(ctx.project);
  const why = (blk && blockText(blk)) || matrixProblem(st.groups) || branchProblem(ctx.project, st.branches);
  if (why) { ctx.toast(why); return; }
  const cfg = buildCfg(st, mode, ctx.project, ctx.cpm);
  const month0 = dayDate(ctx.startDate, 0).getUTCMonth();
  // per-operation weather (US-WW01): each operation with its own Hs / Tp limits and alpha, month read at the iteration's own start
  let wxPer = null; try { wxPer = wxPerAct(wxReadStore(ctx)); } catch { wxPer = null; }
  cfg.weather = weatherCfg(cfg.weather, wxPer);
  if (cfg.weather) cfg.weather = { ...cfg.weather, day0Month: month0 };
  // T-45-07: every iteration also runs the hour-resolution CPM, on the P6 file's own calendars once parity passed
  const opts = { iterations: st.iterations, seed: st.seed, rc: st.rc, hours: true, startDate: ctx.startDate, xer: ctx.parity.state === 'passed' && ctx.source && ctx.source.xer ? ctx.source.xer : null };
  const stamp = { iterations: st.iterations, seed: st.seed, mode, rc: st.rc, parity: ctx.parity.state, rev: ctx.meta.rev, cid: openCid(ctx), sched: scheduleSig(ctx.project), cost: costSig(st.cost), at: new Date().toISOString(), weatherSource: wxPer && wxPer.source ? { ...wxPer.source, perOperation: Object.keys(wxPer.perAct).length } : null, weatherRefused: cfg.weather ? null : tr('risk.no_hindcast_dataset'), contract: st.contract, costDemo: !!(st.cost && st.cost.demoValue) };
  const key = mode === 'post' ? 'resultPost' : 'result';
  // keep the analyst data that produced the run, so demo defaults become explicit state
  const keep = { inputs: st.inputs, inputsKey: inputsKey(ctx), register: st.register, weather: st.weather, contract: st.contract, cost: st.cost };
  const finish = (result) => {
    ctx.setAn('risk', { ...keep, [key]: { ...result, stamp }, running: null, mode });
    if (result.cancelled) ctx.toast(tr('risk.cancelled_at', { at: result.cancelled.at.toLocaleString('en-GB'), of: result.cancelled.of.toLocaleString('en-GB') }));
    // keep the run's confidence and criticality records on the open Projects-store version
    if (stamp.cid && result.ok) try { resultsStore(records(), stamp.cid).save(result, stamp, { dataDate: ctx.project.dataDate ?? null }); } catch { /* read-only version: session only */ }
    // one audit row per finished run (T-12-05): who ran how many iterations and where the P80 landed
    if (result.ok) try {
      const n = result.iterations, p80 = percentiles(result, 0)[80];
      logAudit('montecarlo', { project: ctx.meta.name, version: ctx.meta.rev, subject: 'Monte Carlo', message: `${n.toLocaleString('en-GB')} iterations · P80 ${fmtFinish(ctx.startDate, p80, 'd', true)}${result.cancelled ? ' · cancelled' : ''}`, iterations: n, seed: result.seed, mode });
    } catch { /* the log never stops a run */ }
  };
  if (worker) worker.abort();
  runFor = { cid: stamp.cid, sched: stamp.sched };
  ctx.setAn('risk', { ...keep, running: { done: 0, total: st.iterations, mode } });
  // a pool of Web Workers (one per core, at most 8) merges its blocks in order, so the result does not depend on the
  // worker count; the single-file build has no worker file (file:// page), so the run goes on the page in slices
  const handle = startSimulation({ project: portable(ctx.project), cfg, opts }, {
    onProgress: (done, total) => {
      // another project or version opened while running: stop, never write this run into the new one
      if (projectChanged(runFor, { cid: openCid(ctx), sched: runFor && runFor.sched })) { cancelRun(ctx, tr('risk.run_cancelled_project_changed')); return; }
      ctx.setAn('risk', { running: { done, total, mode } });
    },
    onDone: (result) => {
      if (worker !== handle) return;
      worker = null;
      const moved = projectChanged(runFor, { cid: openCid(ctx), sched: runFor && runFor.sched });
      runFor = null;
      if (moved) { ctx.setAn('risk', { running: null }); ctx.toast(tr('risk.run_cancelled_project_changed')); return; }
      if (result.ok === false) { ctx.setAn('risk', { running: null }); if (!result.cancelled) ctx.toast(tr('risk.simulation_failed', { error: result.error })); return; }
      finish(result);
    },
    onError: (error) => { if (worker !== handle) return; worker = null; runFor = null; ctx.setAn('risk', { running: null }); ctx.toast(tr('risk.simulation_failed', { error })); },
  });
  worker = handle;
}
export function cancelRun(ctx, why) {
  // Cancel keeps the iterations done so far: the pool stops between slices and merges the finished blocks.
  // A changed project (why) drops the run instead, so it never lands on another version.
  if (worker && !why) { worker.cancel(); ctx.setAn('risk', p => ({ running: p.running ? { ...p.running, stopping: true } : null })); return; }
  if (worker) { worker.abort(); worker = null; }
  runFor = null;
  ctx.setAn('risk', { running: null });
  if (why) ctx.toast(why);
}
// The project version or schedule a run was started on is no longer the open one.
let runFor = null;
export const projectChanged = (from, now) => !!from && (from.cid !== now.cid || from.sched !== now.sched);
export function currentResult(ctx, st = riskState(ctx)) {
  return st.mode === 'post' ? st.resultPost : st.result;
}

// Strip tags used by every risk screen: unmodelled count (+ list ▸) and the parity warning when not passed.
export function unmodelledCount(ctx, st = riskState(ctx)) {
  if (!ctx.project) return ctx.isDemo ? ctx.demo.risk.unmodelled : 0;
  const res = currentResult(ctx, st);
  if (res && res.unmodelled) return res.unmodelled.length;
  return ctx.project.activities.filter(a => a.status !== 'Complete' && a.kind !== 'LOE' && a.dur > 0 && !st.inputs[a.id]).length;
}

// Run strip (Risk / CostRisk boards): Run · iterations · seed · note · convergence · Pre/Post · Re-run · Export.
// convTag: the converged tag without the sparkline (Cost risk); right: items after the spacer.
export function RunBar({ ctx, note, children, showConv = true, convTag = false, right = null, runLabel = 'Re-run ▸' }) {
  const st = riskState(ctx), res = currentResult(ctx, st);
  const demoView = !res && ctx.isDemo;
  const conv = res ? convergence(res) : null;
  const running = st.running;
  React.useEffect(() => { if (worker && projectChanged(runFor, { cid: openCid(ctx), sched: ctx.project ? scheduleSig(ctx.project) : null })) cancelRun(ctx, tr('risk.run_cancelled_project_changed')); });
  const set = (patch) => ctx.setAn('risk', patch);
  const pts = conv && conv.points.length > 1 ? conv.points : null;
  let poly = '0,3 6,15 12,6 18,12 24,8 30,11 36,9 42,10 48,9.5 54,10 64,9.8';
  if (pts) {
    const last = pts[pts.length - 1].p80, span = Math.max(1, ...pts.map(p => Math.abs(p.p80 - last)));
    poly = pts.map((p, i) => `${(i * 64 / (pts.length - 1)).toFixed(1)},${(10 + (p.p80 - last) / span * 8).toFixed(1)}`).join(' ');
  }
  const noParity = ctx.parity.state !== 'passed';
  const blk = runBlock(ctx.project);
  const nActs = ctx.project ? ctx.project.activities.length : 0, adv = iterationAdvice(nActs, st.iterations);
  const tag = demoView || (conv && conv.converged) ? <span className="tag ok sm"><span className="dot" />{tr('risk.converged')}</span> : conv ? <span className="tag warn sm"><span className="dot" />{tr('risk.not_converged')}</span> : null;
  return (
    <div style={{ padding: '10px 14px 0px 14px' }}>
      <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 14, height: 44, padding: '0px 10px 0px 14px' }} data-testid="risk-runbar">
        <span className="lbl">{tr('risk.run')}</span>
        <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-2)' }}>{tr('risk.iterations')}{' '}<input className="mono" aria-label={tr('risk.iterations')} value={st.iterations} onChange={e => set({ iterations: clampIterations(e.target.value) })} style={{ width: 58, border: 0, background: 'transparent', fontWeight: 700, fontSize: 11.5, color: 'var(--text)', padding: 0 }} /></span>
        <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-2)' }}>{tr('risk.seed')}{' '}<input className="mono" aria-label={tr('risk.seed')} value={st.seed} onChange={e => set({ seed: +e.target.value || 0 })} style={{ width: 34, border: 0, background: 'transparent', fontWeight: 700, fontSize: 11.5, color: 'var(--text)', padding: 0 }} /></span>
        <div style={{ width: 1, height: 22, background: 'var(--track)' }} />
        <span className="mono rk-fit" title={note || undefined} style={{ fontSize: 10.5, color: 'var(--muted)' }}>{note || tr('risk.cpm_on_native_calendars_whole_working')}</span>
        {adv.low ? <span className="tag warn sm" data-testid="risk-low-iterations-setting" title={tr('risk.iter_low_hint', { min: LOW_ITERATIONS.toLocaleString('en-GB') }) + (adv.seconds10k >= SLOW_RUN_SECONDS ? ' ' + tr('risk.iter_low_slow_hint', { min: LOW_ITERATIONS.toLocaleString('en-GB'), s: Math.round(adv.seconds10k), acts: nActs.toLocaleString('en-GB') }) : '')}><span className="dot" />{tr('risk.iter_low_tag', { min: LOW_ITERATIONS.toLocaleString('en-GB') })}</span> : null}
        {adv.slow ? <span className="tag warn sm" data-testid="risk-slow-run" title={tr('risk.iter_slow_hint', { acts: nActs.toLocaleString('en-GB'), n: st.iterations.toLocaleString('en-GB'), s: Math.round(adv.secondsNow), w: workersAvailable() })}><span className="dot" />{tr('risk.iter_slow_tag', { s: Math.round(adv.secondsNow) })}</span> : null}
        {showConv ? <>
          <div style={{ width: 1, height: 22, background: 'var(--track)' }} />
          <span className="lbl">{tr('risk.convergence')}</span>
          <svg width="64" height="20" viewBox="0 0 64 20" style={{ display: 'block' }}><polyline points={poly} fill="none" stroke="var(--ok)" strokeWidth="1.4" /><line x1="0" y1="10" x2="64" y2="10" stroke="var(--line-2)" strokeDasharray="2 2" /></svg>
          <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-2)' }}>{demoView ? tr('risk.p80_wd_last', { delta: DEMO_RUN.delta, v1: DEMO_RUN.window.toLocaleString('en-GB') }) : conv ? tr('risk.p80_wd_last', { delta: conv.delta, v1: conv.window.toLocaleString('en-GB') }) : tr('risk.no_run_yet')}</span>
          {tag}
        </> : convTag ? tag : null}
        {children}
        {isStale(ctx, res) ? <span className="tag warn sm" data-testid="risk-stale"><span className="dot" />{tr('risk.results_stale_rerun')}</span> : null}
        {blk ? <span className="tag warn sm" data-testid="risk-blocked" style={{ gap: 6 }}><span className="dot" />{blockText(blk)}{' '}{blk.ids.length
          ? <button type="button" className="btn cream ghost sm" style={{ height: 18, padding: '0 4px' }} onClick={() => ctx.showInGantt && ctx.showInGantt(blk.ids, blockText(blk))}>{tr('risk.blocked_show')}</button>
          : <button type="button" className="btn cream ghost sm" style={{ height: 18, padding: '0 4px' }} onClick={() => ctx.go('valid')}>{tr('risk.blocked_validation')}</button>}</span> : null}
        {noParity ? <span className="tag warn sm" data-testid="risk-parity-warn"><span className="dot" />{tr('risk.parity_not_passed')}</span> : null}
        <div style={{ flexGrow: 1 }} />
        {right}
        <div className="seg cream"><button type="button" className={st.mode === 'pre' ? 'on' : ''} onClick={() => set({ mode: 'pre' })}>{tr('risk.pre_mitigation')}</button><button type="button" className={st.mode === 'post' ? 'on' : ''} onClick={() => set({ mode: 'post' })}>{tr('risk.post')}</button></div>
        {running ? <>
          <span className="trk" style={{ width: 80 }} data-testid="risk-progress-bar"><i style={{ width: (running.total ? running.done / running.total * 100 : 0) + '%', background: 'var(--ok)' }} /></span>
          <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-2)' }} data-testid="risk-progress">{running.done.toLocaleString('en-GB')} / {running.total.toLocaleString('en-GB')}</span>
          <button className="btn cream sm" type="button" data-testid="risk-cancel" disabled={!!running.stopping} onClick={() => cancelRun(ctx)}>{tr('risk.cancel')}</button>
        </> : <button className="btn ink sm" type="button" data-testid="risk-run" disabled={!!blk} onClick={() => startRun(ctx, st.mode)} title={blk ? blockText(blk) : noParity ? tr('risk.runs_with_a_visible_parity_not_passed') : ''}>{runLabel}</button>}
        <button className="btn cream ghost sm" type="button" onClick={() => exportResult(ctx, res)}>{tr('risk.export')}</button>
      </div>
    </div>
  );
}

export const download = (name, text, type = 'text/csv') => downloadFile(name, text, type); // util/download.js (CODE-17)
// PNG of an SVG string (T-48-09): draws it on a 2x canvas and downloads the bitmap. Browser only.
export function downloadPng(name, svg) {
  if (typeof document === 'undefined') return;
  const img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  img.onload = () => {
    const cv = document.createElement('canvas'); cv.width = img.width * 2; cv.height = img.height * 2;
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.scale(2, 2); g.drawImage(img, 0, 0);
    URL.revokeObjectURL(url);
    cv.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }, 'image/png');
  };
  img.src = url;
}
function exportResult(ctx, res) {
  if (!res) { ctx.toast(tr('risk.run_the_simulation_first')); return; }
  const st = res.stamp || {};
  const lines = [['iteration', ...res.tracked.map(id => id + ' finish'), 'cost'].join(',')];
  for (let i = 0; i < res.iterations; i++) lines.push([i + 1, ...res.finish.map(a => fmtFinish(ctx.startDate, a[i], 'd', true)), res.hasCost ? res.cost[i].toFixed(2) : ''].join(','));
  download(`risk-${st.mode || 'pre'}-seed${res.seed}-${res.iterations}it.csv`, `# ${ctx.meta.name} · ${ctx.meta.rev} · seed ${res.seed} · ${res.iterations} iterations · parity ${st.parity}\n` + lines.join('\n'));
}

// Stamp every result shows (F24/F45 acceptance): iterations, seed, parity status, revision.
export function RunStamp({ ctx, res }) {
  if (!res) return <span className="mono rk-fit" style={{ fontSize: 9.5, color: 'var(--muted)' }}>{ctx.isDemo ? tr('risk.it_seed_parity_demo_value', { v0: DEMO_RUN.iterations.toLocaleString('en-GB'), seed: DEMO_RUN.seed, state: ctx.parity.state, rev: ctx.meta.rev }) : tr('risk.no_run_yet')}</span>;
  const s = res.stamp || {};
  return <span className="mono rk-fit" style={{ fontSize: 9.5, color: '#8A8264' }} data-testid="risk-stamp">{tr('risk.it_seed_parity_mitigation', { v0: res.iterations.toLocaleString('en-GB'), seed: res.seed, parity: s.parity, rev: s.rev, v4: s.mode === 'post' ? 'post' : 'pre' })}{res.fingerprint ? ` · #${res.fingerprint}` : ''}{res.cancelled ? <b style={{ color: '#9A6E12' }} data-testid="risk-cancelled">{' · ' + tr('risk.cancelled_at', { at: res.cancelled.at.toLocaleString('en-GB'), of: res.cancelled.of.toLocaleString('en-GB') })}</b> : null}</span>;
}

// Plain reason the schedule cannot be simulated (T-45-07): open ends, a logic loop or no calendar.
export function blockText(b) {
  const ids = b.ids.slice(0, 5).join(', ') + (b.ids.length > 5 ? ' …' : '');
  return b.code === 'open' ? tr('risk.blocked_open', { n: b.ids.length, ids }) : b.code === 'loop' ? tr('risk.blocked_loop') : tr('risk.blocked_nocal', { ids: ids || '—' });
}

// ---------------------------------------------------------------- scenarios (F32)
// Stored beside the plan scenarios, under the same airl.scenarios.v1 namespace, per project.
export const scenarioKey = ctx => scenarioStoreKey((ctx.project && ctx.project.name) || ctx.meta.name);
export const loadScenarios = ctx => listScenarios(scenarioKey(ctx));
export const storeScenarios = (ctx, list) => writeScenarios(scenarioKey(ctx), list);
// Saved scenario record: { id, name, note, at, project (code), rev, dataDate, seed, iterations, mode, parity,
// tracked, p {10,50,80,90} (engine days), cost, ldP80, weatherP80, curve (21 finish days at 0..100%),
// costCurve (21 cost values at 0..100%, null without cost), state }.
export function scenarioOf(ctx, name, note = '') {
  const st = riskState(ctx), res = currentResult(ctx, st);
  if (!res) return null;
  const sorted = res.finish[0].slice().sort((a, b) => a - b);
  const q = x => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(x * sorted.length) - 1))];
  const c = res.hasCost ? res.cost.slice().sort((a, b) => a - b) : null;
  const cq = x => (c ? c[Math.min(c.length - 1, Math.max(0, Math.ceil(x * c.length) - 1))] : null);
  const ld = st.contract && st.contract.ldDate ? dayIndex(ctx.startDate, st.contract.ldDate) : null;
  const wx = res.weather ? res.weather.claim.slice().sort((a, b) => a - b) : null;
  return {
    id: 'S' + Date.now().toString(36), name, note: String(note || '').trim(), at: new Date().toISOString(), project: (ctx.project && ctx.project.name) || ctx.meta.name, rev: ctx.meta.rev, cid: openCid(ctx), dataDate: ctx.meta.dataDate, seed: res.seed, iterations: res.iterations,
    mode: (res.stamp && res.stamp.mode) || st.mode, parity: res.stamp && res.stamp.parity, tracked: res.tracked[0],
    p: { 10: q(0.1), 50: q(0.5), 80: q(0.8), 90: q(0.9) }, cost: c ? { 50: cq(0.5), 80: cq(0.8), 90: cq(0.9) } : null,
    ldP80: ld != null ? Math.max(0, q(0.8) - 1 - ld) : null, weatherP80: wx ? wx[Math.ceil(0.8 * wx.length) - 1] : null,
    curve: Array.from({ length: 21 }, (_, i) => q(Math.max(0.001, i / 20))),
    costCurve: c ? Array.from({ length: 21 }, (_, i) => cq(Math.max(0.001, i / 20))) : null, // cost at 0..100 % in 5 % steps, for the Scenarios overlay
    state: { inputs: st.inputs, register: st.register, groups: st.groups, branches: st.branches, weather: st.weather, contract: st.contract, cost: st.cost, iterations: res.iterations, seed: res.seed, mode: (res.stamp && res.stamp.mode) || st.mode, rc: !!res.rc },
  };
}
export function saveScenario(ctx, name, note) {
  const s = scenarioOf(ctx, uniqueName(loadScenarios(ctx), name || `Scenario ${loadScenarios(ctx).length + 1}`), note);
  if (!s) { ctx.toast(tr('risk.run_the_simulation_first')); return null; }
  const ok = storeScenarios(ctx, [...loadScenarios(ctx), s]);
  ctx.toast(ok ? `Saved ${s.name} · ${s.rev} · seed ${s.seed}` : tr('risk.could_not_save_browser_storage'));
  ctx.setAn('risk', { scenariosRev: Date.now() });
  return s;
}
