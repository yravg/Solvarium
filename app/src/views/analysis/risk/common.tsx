import React from 'react';
import type { ChangeEvent, ReactElement, ReactNode } from 'react';
import { Input, KpiTile, Segmented, StatusPill } from '../../../design/ui';
import { branchProblems, runBlock } from '../../../analysis/risk/mc.js';
import { startSimulation, DEFAULT_ITERATIONS, LOW_ITERATIONS, SLOW_RUN_SECONDS, clampIterations, iterationAdvice, workersAvailable } from '../../../analysis/risk/mcPool.ts';
import { fnv1a } from '../../../analysis/risk/fingerprint.ts';
import { scenarioStoreKey, listScenarios, writeScenarios, uniqueName } from '../../../analysis/risk/scenarios.ts';
import { DEMO_RUN } from '../../../analysis/risk/demo.ts';
import { convergence, staleReason, resultsStore, percentiles } from '../../../analysis/risk/sensitivity.ts';
import { wxPerAct, weatherCfg } from '../../../analysis/risk/weather.ts';
import { logAudit } from '../../../projects/auditLog.ts';
import { tr, addStrings } from '../../../i18n/index.js';
import RISK_UI from '../../../i18n/ws/riskui.json' with { type: 'json' };
import { baseOf, records } from '../../../analysis/timecost/model.ts';
import { checkMatrix } from '../../../analysis/risk/correlate.ts';
import { SetInSetup } from '../timecost/SetupMoney.tsx';
import { downloadFile } from '../../../util/download.ts';
import { inputsKey, riskState, buildCfg, wxReadStore, scheduleSig, saveInputs } from '../../../analysis/risk/runState.ts';
import { siblingNames, loadSiblingInputs } from '../../../analysis/risk/scenarioSiblings.ts';
import { SPIDER_RSC_MAX } from '../../../analysis/risk/spiderSampler.ts';
import { DEMO_FOLDERS, demoFileUrl } from '../../../projects/demoFiles.ts';
import { parseIndustryFile } from '../../../demos/industry/catalog.js';
export { setupMoney, setupInputs, regStore, modelStore, inputsKey, savedInputs, saveInputs, saveRegister, saveRiskModel, riskState, templateInputs, generatedCost, pricedCost, terminalOf, trackedFor, buildCfg, wxReadStore, scheduleSig } from '../../../analysis/risk/runState.ts'; // the run state lives there (CODE-09)

addStrings(RISK_UI);

export type RiskContext = Record<string, any>;

export interface RiskStateData {
  mode: string;
  unit: string;
  distK?: number;
  topN?: number;
  register: Array<Record<string, any>>;
  inputs: Record<string, Record<string, any>>;
  groups: Array<Record<string, any>>;
  branches: Array<Record<string, any>>;
  contract: Record<string, any> | null;
  cost: Record<string, any> | null;
  weather: Record<string, any> | null;
  result: Record<string, any> | null;
  resultPost: Record<string, any> | null;
  [key: string]: any;
}

export interface RiskRunHandle {
  cancel: () => void;
  abort: () => void;
}

export interface RiskScenarioRecord {
  id: string;
  name: string;
  note: string;
  at: string;
  project: string;
  rev: string;
  cid: string | null;
  dataDate: string;
  seed: number;
  iterations: number;
  mode: string;
  parity: string | undefined;
  tracked: string;
  sched: string;
  p: Record<number, number>;
  cost: Record<number, number> | null;
  ldP80: number | null;
  weatherP80: number | null;
  curve: number[];
  costCurve: Array<number | null> | null;
  state: Record<string, any>;
}

export const num = (v: number | string | null | undefined): string => (+(v ?? 0)).toLocaleString('en-GB', { maximumFractionDigits: 1 });
/** One setup rate: its value, or the "set in project setup" link while it is unset. */
export function Rate({ ctx, v, field, label }: { ctx: Record<string, any>; v: number | null | undefined; field: string; label?: string }): ReactElement {
  return v != null ? <b className="mono" data-testid={'rate-' + field}>{num(v)}</b> : <SetInSetup ctx={ctx as any} field={field} label={label && label.replace(/[‹›]/g, '')} />;
}

// Artboard classes the shared .an block does not carry (Risk / Exposure / CostRisk boards), scoped to .rk.
const CSS = `
.rk{container-type:inline-size;font-size:12px;line-height:16px;background:var(--surface)}
.rk-page{display:flex;flex-direction:column;height:100%;min-width:0;min-height:0;overflow:auto;overflow-x:hidden;background:var(--surface)}
.rk-page>*{flex:none}
.rk-bar{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;min-height:38px;padding:4px 12px;border-bottom:1px solid var(--line);box-sizing:border-box}
.rk-bar.thin{min-height:30px}
.rk-grow{flex:1 1 0;min-width:0}
.rk-vr{flex:none;width:1px;align-self:stretch;margin:4px 2px;background:var(--line)}
.rk .lnk{padding:0;border:0;background:none;color:var(--accent-2);font:400 11px/14px var(--font-sans);cursor:pointer}
.rk-file{position:relative}.rk-file:focus-within{outline:2px solid var(--accent);outline-offset:1px}
.rk-page>.rk-main{display:flex;flex:1 1 0;min-height:0}
.rk-main>.ui-section{flex:1 1 0;min-width:0;display:flex;flex-direction:column}
.rk-main>.ui-section>.ui-section-body{flex:1 1 0;min-height:0;display:flex;flex-direction:column}
.rk-rule{border-top:1px solid var(--line)}
.rk-rail{flex:0 0 420px;min-width:0;overflow:auto;border-inline-start:1px solid var(--line-2)}
.rk-band{display:grid;border-bottom:1px solid var(--line-2)}
.rk-band>*{min-width:0}.rk-band>*+*{border-inline-start:1px solid var(--line-2)}
.rk-band>.ui-section+.ui-section{border-top:0}
.rk-band>.panel{border-top:0}
.rk-a{grid-template-columns:minmax(0,1fr) 500px}
.rk-reg{grid-template-columns:minmax(0,1fr) 360px;border-bottom:0}
.rk-cost{grid-template-columns:492px minmax(0,1fr) 356px;border-bottom:0}
.rk-ld{grid-template-columns:540px minmax(0,1fr);border-bottom:0}
.rk-ld>:nth-child(n+3){grid-column:1/-1;border-inline-start:0;border-top:1px solid var(--line)}
.rk-exp .ui-foldblock-body{padding:0}.rk-exp .ui-foldblock{border-bottom:1px solid var(--line)}
.rk .ui-foldblock-head .ui-section-actions{flex:none}
.rk .ui-section-head{flex-wrap:wrap;padding-block:3px}
.rk .ui-section-actions{flex-wrap:wrap}
.rk-prop{display:grid;grid-template-columns:44px 150px minmax(0,1fr) 110px auto;gap:8px;align-items:center;min-height:30px;border-bottom:1px solid var(--line)}
.rk .kpi{border:0;border-radius:0;background:none;box-shadow:none}
.rk-b{grid-template-columns:minmax(0,1fr) 306px 306px;border-bottom:0}
.rk-cont-band{grid-template-columns:minmax(0,1fr) 440px}
.rk .ui-table-wrap{min-width:0;max-width:100%}
.rk-register-table table{min-width:890px}
.rk-ci-scroll{max-height:220px;overflow:auto;min-width:0}
.rk-ci-cell{display:flex;align-items:center;gap:6px}
.rk-ci-pct{flex:none;width:32px;text-align:end}
.rk-paths-grid{display:grid;grid-template-columns:minmax(0,1fr) 420px;grid-template-rows:auto minmax(0,1fr);gap:10px;padding:0 0 12px;flex-grow:1}
.rk-paths-grid>*{min-width:0}
.rk-paths-gantt{grid-column:1/-1}
.rk-kpis{border-bottom:1px solid var(--line-2)}
.rk-kpis.seven .ui-kpis{grid-template-columns:1.4fr 1fr 1fr 1fr 1fr 1fr 2.2fr}
.rk-kpis .ui-kpi{box-shadow:1px 0 0 var(--line);min-height:68px;padding:8px 12px}
.rk-kpis .ui-kpi-v,.rk-kpis .ui-kpi.hero .ui-kpi-v{font-size:20px;line-height:24px}
.rk-kpis .ui-meter{margin-top:6px}
.rk-conv{display:flex;align-items:center;gap:8px;font:400 12px/16px var(--font-sans);color:var(--text);min-height:24px;flex-wrap:wrap}
.rk-table.ui-table td.t{padding:0 8px}
.rk .ui-table.sheet td{height:26px}
.rk-small.ui-table,.rk-small.ui-table td{font-size:11px;padding-inline:6px}
.rk-ci{display:block;width:100%;height:25px;padding:0 8px;border:0;background:none;color:var(--text);font:inherit;text-align:right;box-sizing:border-box}
.rk-ci.l{text-align:start}
.rk-ci:disabled{color:var(--muted)}
.rk-ci:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.rk-ci.err{background:var(--bad-soft);box-shadow:inset 0 0 0 1px var(--bad)}
.rk tr.focus>td{background:var(--accent-soft)}
.rk tr.rk-bad>td{background:var(--bad-soft)}
.rk tr.rk-p80>td{background:var(--card);font-weight:600}.rk tr.rk-p80>td:first-child{box-shadow:inset 2px 0 0 var(--accent)}
.rk tr.b>td{font-weight:600}
.rk tr.err>td{height:auto;padding:2px 8px 4px 66px;font-size:11px;color:var(--bad-ink);white-space:normal}
.rk-ico{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:0;border-radius:var(--radius-s);background:none;color:var(--muted);cursor:pointer}
.rk-ico:hover{background:rgba(0,0,0,.055)}
.rk-note{margin:0;padding:4px 12px 10px;color:var(--text-2)}
.rk-legend{display:flex;flex-wrap:wrap;gap:2px 14px;padding:2px 12px;font-size:11px;line-height:14px;color:var(--muted)}
.rk-legend span{display:inline-flex;align-items:center;gap:4px}
.rk-notes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0;padding:8px 0 10px}
.rk-notes>div{padding:0 12px;color:var(--text-2)}.rk-notes b{display:block;margin-bottom:2px;font-weight:600;color:var(--text)}
.rk-notes>.hot{box-shadow:inset 2px 0 0 var(--bad)}.rk-notes>.hot b{color:var(--bad-ink)}
.rk-tor-tools{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;padding:0 12px 4px;font-size:11px;color:var(--muted)}
.rk-tor-head{display:flex;gap:8px;padding:0 12px 3px;border-bottom:1px solid var(--line-2);font-size:11px;line-height:14px;color:var(--muted)}
.rk-tor-head>:first-child,.rk-tor-row>:first-child{flex:0 0 158px;min-width:0}
.rk-tor-row{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:8px;width:100%;height:35px;padding:0 12px;border-bottom:1px solid var(--line)}
button.rk-tor-row{cursor:pointer}button.rk-tor-row:hover{background:rgba(0,0,0,.03)}button.rk-tor-row:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.rk-tor-row b,.rk-tor-row small{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.rk-tor-row b{font-weight:600}.rk-tor-row small{font-size:11px;line-height:14px;color:var(--muted)}
.rk-tor-bar{flex:1 1 0;min-width:0}.rk-tor-bar i{display:block;height:8px}
.rk-tor-idx{flex:none;width:28px;text-align:end}
.rk-tor-foot{margin:6px 12px 8px;font-size:11px;line-height:14px;color:var(--muted)}
.rk .hd{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;min-height:32px;padding:0 12px;border:0}
.rk .panel{border:0;border-top:1px solid var(--line);border-radius:0;background:none}
.rk .lbl{font:500 11px/14px var(--font-sans);letter-spacing:0;text-transform:none;color:var(--muted)}
.rk .hd>.lbl:first-of-type{font:600 13px/18px var(--font-sans);color:var(--text)}
.rk .mono{font-family:inherit;font-variant-numeric:tabular-nums}
.rk .cap{font-size:11px;line-height:14px}
.rk .th{display:grid;align-items:center;height:24px;padding:0 12px;border-bottom:1px solid var(--line-2)}
.rk .tr{column-gap:0;padding-inline:12px;height:22px;font-size:12px;border-bottom:1px solid var(--line);font-variant-numeric:tabular-nums}
.rk .trk{position:relative;height:4px;border-radius:2px;background:var(--line)}
.rk .trk i{position:absolute;left:0;top:0;bottom:0;border-radius:2px}
.rk .tag,.rk .tag.sm{height:20px;padding:0 7px;border:0;border-radius:var(--radius-s);background:var(--card);color:var(--text-2);font:400 11px/14px var(--font-sans);letter-spacing:0}
.rk .tag .dot{width:6px;height:6px;background:currentColor}
.rk .tag.ok{background:color-mix(in srgb,var(--ok) 10%,var(--surface));color:var(--ok-ink)}
.rk .tag.warn{background:color-mix(in srgb,var(--warn) 12%,var(--surface));color:var(--warn-ink)}
.rk .tag.bad,.rk .tag.fl{background:color-mix(in srgb,var(--bad) 10%,var(--surface));color:var(--bad-ink)}
.rk .btn{display:inline-flex;align-items:center;gap:5px}
.rk .btn.cream{border-color:var(--line-2);background:var(--surface);color:var(--text);font-weight:400}
.rk .btn.cream.ghost{border-color:transparent;background:none;color:var(--text-2)}
.rk .btn.sm{height:24px;padding:0 8px;font-size:12px;border-radius:var(--radius-s)}
.rk .seg{flex-wrap:wrap;padding:2px;gap:1px;border-radius:var(--radius-m);background:var(--card)}
.rk .seg.ui-seg{--ui-seg-px:8px;--ui-seg-fs:12px;--ui-seg-r:var(--radius-s)}
.rk .seg.ui-seg .ui-seg__track{gap:1px}
.rk .seg:not(.ui-seg) button{height:22px;padding:0 8px;border:0;border-radius:var(--radius-s);background:transparent;color:var(--muted);font:400 12px/16px var(--font-sans);white-space:nowrap;cursor:pointer}
.rk .seg:not(.ui-seg) button.on{background:var(--surface);color:var(--text);font-weight:600;box-shadow:0 0 0 1px var(--line-2)}
.rk .phc{display:inline-flex;align-items:center;height:16px;padding:0 5px;border-radius:var(--radius-s);border:1px dashed var(--warn);font-size:11px;color:var(--warn-ink);white-space:nowrap}
.rk [data-testid="risk-runbar"]>*{flex:none;white-space:nowrap}.rk [data-testid="risk-runbar"]>.rk-grow{flex:1 1 0}.rk [data-testid="risk-runbar"]>.rk-fit{flex:1 1 90px;min-width:0;overflow:hidden;text-overflow:ellipsis}
.rk .click{cursor:pointer}.rk .click:hover{background:var(--card)}
.rk input.cell{width:100%;height:22px;padding:0 5px;border:1px solid var(--line-2);border-radius:var(--radius-s);background:var(--surface);font-size:12px;box-sizing:border-box}
.rk input.cell.err{border-color:var(--bad);background:var(--bad-soft)}
@container (max-width:1180px){.rk-cost,.rk-ld,.rk-cont-band{grid-template-columns:minmax(0,1fr)}.rk-cost>*+*,.rk-ld>*+*,.rk-cont-band>*+*{border-inline-start:0;border-top:1px solid var(--line-2)}.rk-a{grid-template-columns:minmax(0,1fr)}.rk-a>*+*{border-inline-start:0;border-top:1px solid var(--line-2)}.rk-b{grid-template-columns:repeat(2,minmax(0,1fr))}.rk-b>:first-child{grid-column:1/-1;border-bottom:1px solid var(--line-2)}.rk-b>:nth-child(2){border-inline-start:0}}
@container (max-width:1000px){.rk-reg,.rk-paths-grid{grid-template-columns:minmax(0,1fr)}.rk-reg>*+*{border-inline-start:0;border-top:1px solid var(--line-2)}.rk-kpis.seven .ui-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}.rk-kpis.seven .ui-kpi:first-child,.rk-kpis.seven .ui-kpi:last-child{grid-column:span 3}.rk-page>.rk-main{flex-direction:column;flex:none}.rk-main>.ui-section{flex:none}.rk-main>.ui-section>.ui-section-body{flex:none}.rk-main .ui-table-wrap{max-height:420px}.rk-rail{flex:none;border-inline-start:0;border-top:1px solid var(--line-2)}}
@container (max-width:640px){.rk-b{grid-template-columns:minmax(0,1fr)}.rk-b>:nth-child(3){border-inline-start:0}.rk-notes{grid-template-columns:minmax(0,1fr)}.rk-kpis.seven .ui-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.rk-kpis.seven .ui-kpi:first-child,.rk-kpis.seven .ui-kpi:last-child{grid-column:span 2}.rk-tor-head>:first-child,.rk-tor-row>:first-child{flex:0 1 128px}.rk-prop{grid-template-columns:44px minmax(0,1fr) auto}.rk-bar{padding:4px 8px;gap:4px 6px}}
`;
export const RiskStyle = (): ReactElement => <style>{CSS}</style>;

export const pctS = (x: number | null | undefined): string => (x == null || !isFinite(x) ? '—' : Math.round(x * 100) + '%');
export const fmt1 = (x: number | null | undefined): string => (x == null || !isFinite(x) ? '—' : (Math.round(x * 10) / 10).toFixed(1));

// Engine day index → date. `t` is an exclusive finish, so the finish day is t − 1 (end of day).
export function dayDate(startDate: string | undefined, t: number): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(startDate || '2024-07-15')!;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + t));
}
export function fmtFinish(startDate: string | undefined, t: number | null | undefined, unit = 'h:mm', year?: boolean): string {
  if (t == null || !isFinite(t)) return '—';
  const d = dayDate(startDate, Math.max(0, t - 1));
  const dd = String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + (year ? '/' + d.getUTCFullYear() : '');
  return unit === 'd' ? dd : unit === 'h:mm:ss' ? dd + ' 17:00:00' : dd + ' 17:00';
}
// 'YYYY-MM-DD' or 'DD/MM/YYYY' → engine day index (the LD date is an input, never computed).
export function dayIndex(startDate: string | undefined, s: string | null | undefined): number | null {
  if (!s) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s), y: number, mo: number, d: number;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; } else if ((m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s))) { y = +m[3]; mo = +m[2]; d = +m[1]; } else return null;
  return Math.round((Date.UTC(y, mo - 1, d) - dayDate(startDate, 0).getTime()) / 86400000);
}


// ---------------------------------------------------------------- iterations (US-MC01)
// Default 10,000, settable from 100 to 100,000; below LOW_ITERATIONS the run bar warns, and a schedule big enough to
// make a run slow gets an estimate beside it. The numbers and the estimate live in mcPool.js (pure, tested in node).
export { DEFAULT_ITERATIONS, MIN_ITERATIONS, MAX_ITERATIONS, LOW_ITERATIONS, SLOW_RUN_SECONDS, clampIterations, estimateSeconds, iterationAdvice, workersAvailable } from '../../../analysis/risk/mcPool.ts';

// ---------------------------------------------------------------- running (worker pool, or the page in slices)
let worker: RiskRunHandle | null = null; // the running simulation handle (mcPool.js startSimulation): { cancel(), abort() }
function portable(p: Record<string, any>): Record<string, any> {
  return { name: p.name, activities: p.activities, calendars: p.calendars, defaultCal: p.defaultCal, horizon: p.horizon, dataDate: p.dataDate, resources: p.resources || [], dayCost: p.dayCost, ...(p.spiderSource ? { spiderSource: p.spiderSource } : {}) }; // review F58 B: the Spider sampler levels from the source
}
const costSig = (cost: unknown): string | null => (cost ? fnv1a(JSON.stringify(cost)) : null);
const openCid = (ctx: Record<string, any>): string | null => (ctx.isDemo ? null : baseOf(ctx).cid);
// Last stored run of a mode on the open Projects-store version (confidence + criticality records, no iterations), or null.
export const storedRun = (ctx: Record<string, any>, mode = 'pre'): Record<string, any> | null => { const cid = openCid(ctx); return cid ? resultsStore(records(), cid).read(mode) : null; };
// A result is stale when the project version, the schedule, the revision or the cost inputs changed since its run.
export function isStale(ctx: Record<string, any>, res: Record<string, any> | null | undefined): boolean {
  const s = res && res.stamp;
  if (!s) return false;
  if (s.rev && ctx.meta && s.rev !== ctx.meta.rev) return true;
  return !!staleReason(s, { cid: openCid(ctx), sched: ctx.project ? scheduleSig(ctx.project) : null, cost: costSig(riskState(ctx).cost) });
}
// Plain reason the correlation groups cannot be simulated, or null (the run is blocked, never silently adjusted).
export function matrixProblem(groups: Array<Record<string, any>> | undefined): string | null {
  const m = checkMatrix((groups || []) as any);
  if (m.ok) return null;
  const c = m.conflicts[0];
  if (c) return tr('risk.corr_conflict', { a: c.a, b: c.b, g1: c.groups[0], v1: c.values[0], g2: c.groups[1], v2: c.values[1] });
  return tr('risk.corr_inconsistent', { v0: (m.suggestion?.changes || []).map(x => `${x.a}–${x.b} ${x.from.toFixed(2)} → ${x.to.toFixed(2)}`).join(', ') });
}
// Plain reason a conditional branch cannot be simulated (loop, bad tie-back, step range), or null.
export function branchProblem(project: Record<string, any> | null | undefined, branches: Array<Record<string, any>> | undefined): string | null {
  const ids = new Set<string>(project ? project.activities.map((a: { id: string }) => a.id) : []);
  const b = project && branchProblems(project, (branches || []).filter(x => ids.has(x.after) && +x.prob > 0))[0];
  return b ? tr('risk.branch_' + b.code.replace('-', '_'), { id: b.id, at: b.at }) : null;
}
function simulationInputs(ctx: Record<string, any>, st: Record<string, any>, mode: string): { cfg: Record<string, any>; opts: Record<string, any>; wxPer: Record<string, any> | null } {
  const cfg = buildCfg(st, mode, ctx.project, ctx.cpm);
  const month0 = dayDate(ctx.startDate, 0).getUTCMonth();
  // per-operation weather (US-WW01): each operation with its own Hs / Tp limits and alpha, month read at the iteration's own start
  let wxPer: Record<string, any> | null = null; try { wxPer = wxPerAct(wxReadStore(ctx)); } catch { wxPer = null; }
  cfg.weather = weatherCfg(cfg.weather, wxPer as any);
  if (cfg.weather) cfg.weather = { ...cfg.weather, day0Month: month0 };
  // T-45-07: every iteration also runs the hour-resolution CPM, on the P6 file's own calendars once parity passed
  const opts = { iterations: st.iterations, seed: st.seed, rc: st.rc, spiderRsc: st.rc && !!ctx.project.spiderSource, order: ctx.order, spiderLevel: ctx.spiderLevel, hours: true, startDate: ctx.startDate, xer: ctx.parity.state === 'passed' && ctx.source && ctx.source.xer ? ctx.source.xer : null };
  return { cfg, opts, wxPer };
}
export function sameRiskVersion(ctx: Record<string, any>, s: Record<string, any>): boolean {
  return !!ctx.project && (!s.cid || s.cid === openCid(ctx)) && (!s.rev || ctx.meta.rev === s.rev) && (!s.sched || s.sched === scheduleSig(ctx.project));
}
export function savedRiskInputs(ctx: Record<string, any>, s: Record<string, any>): Record<string, any> {
  const { cfg, opts } = simulationInputs(ctx, s.state, s.mode);
  return { kind: 'monteCarlo', cfg, opts, tracked: s.tracked, curve: s.curve, costCurve: s.costCurve || null };
}
function reportBasis(ctx: Record<string, any>, cfg: Record<string, any>, opts: Record<string, any>): string {
  const { mode: _mode, ...input } = cfg;
  const project = ctx.project;
  return fnv1a(JSON.stringify([input, opts.startDate, opts.seed, opts.iterations, opts.rc, opts.spiderRsc, opts.hours, opts.order, opts.spiderLevel,
    Boolean(opts.xer), project.dataDate, project.defaultCal,
    Object.entries(project.calendars || {}).map(([id, cal]: [string, any]) => [id, cal.week, cal.exceptions, cal.idxBefore, cal.hoursPerDay]),
    project.activities.map((a: any) => [a.id, a.req, a.actStart, a.actFinish, a.cstr, a.cstr2])]));
}

export function isReportRiskStale(ctx: Record<string, any>, res: Record<string, any>): boolean {
  if (isStale(ctx, res)) return true;
  if (!res.stamp?.reportBasis) return false;
  const { cfg, opts } = simulationInputs(ctx, riskState(ctx), res.stamp.mode);
  return res.stamp.reportBasis !== reportBasis(ctx, cfg, opts);
}

export function startRun(ctx: Record<string, any>, mode: string): void {
  const st = riskState(ctx);
  if (!ctx.project) { ctx.toast(tr('risk.open_a_project_to_run_the_simulation')); return; }
  const blk = runBlock(ctx.project);
  const why = (blk && blockText(blk)) || matrixProblem(st.groups) || branchProblem(ctx.project, st.branches);
  if (why) { ctx.toast(why); return; }
  const scen = !Object.keys(st.inputs).length && !(ctx.an.risk || {}).scenTried ? scenarioFiles(ctx) : null;
  if (scen) { loadScenarioInputs(ctx, scen).then(() => startRun(ctx, mode)); return; } // review F58: Spider's _opt / _exp / _pes files are the three-point inputs
  const { cfg, opts, wxPer } = simulationInputs(ctx, st, mode);
  const stamp: Record<string, any> = { iterations: st.iterations, seed: st.seed, mode, rc: st.rc, parity: ctx.parity.state, rev: ctx.meta.rev, cid: openCid(ctx), sched: scheduleSig(ctx.project), cost: costSig(st.cost), reportBasis: reportBasis(ctx, cfg, opts), at: new Date().toISOString(), weatherSource: wxPer && wxPer.source ? { ...wxPer.source, perOperation: Object.keys(wxPer.perAct).length } : null, weatherRefused: cfg.weather ? null : tr('risk.no_hindcast_dataset'), contract: st.contract, costDemo: !!(st.cost && st.cost.demoValue), sampled: { plan: st.rc ? 'levelled' : 'cpm', engine: 'AIRL day grid', dataDate: dayDate(ctx.startDate, ctx.project.dataDate | 0).toISOString().slice(0, 10), detail: sampledDetail(ctx, st) } };
  const key = mode === 'post' ? 'resultPost' : 'result';
  // keep the analyst data that produced the run, so demo defaults become explicit state
  const keep = { inputs: st.inputs, inputsKey: inputsKey(ctx), register: st.register, weather: st.weather, contract: st.contract, cost: st.cost };
  const finish = (result: Record<string, any>): void => {
    if (stamp.sampled && result.ok) { stamp.sampled = { ...stamp.sampled, engine: result.engine === 'spiderRsc' ? 'Spider RSC' : 'AIRL day grid', skipped: result.spiderRscSkipped || null }; if (stamp.sampled.skipped) ctx.toast(sampledText(stamp)); }
    ctx.setAn('risk', { ...keep, [key]: { ...result, stamp }, running: null, mode });
    if (result.cancelled) ctx.toast(tr('risk.cancelled_at', { at: result.cancelled.at.toLocaleString('en-GB'), of: result.cancelled.of.toLocaleString('en-GB') }));
    // keep the run's confidence and criticality records on the open Projects-store version
    if (stamp.cid && result.ok) try { resultsStore(records(), stamp.cid).save(result, stamp, { dataDate: ctx.project.dataDate ?? null }); } catch { /* read-only version: session only */ }
    // one audit row per finished run (T-12-05): who ran how many iterations and where the P80 landed
    if (result.ok) try {
      const n = result.iterations, p80 = (percentiles(result, 0) as Record<number, number>)[80];
      logAudit('montecarlo', { project: ctx.meta.name, version: ctx.meta.rev, subject: 'Monte Carlo', message: `${n.toLocaleString('en-GB')} iterations · P80 ${fmtFinish(ctx.startDate, p80, 'd', true)}${result.cancelled ? ' · cancelled' : ''}`, iterations: n, seed: result.seed, mode });
    } catch { /* the log never stops a run */ }
  };
  if (worker) worker.abort();
  runFor = { cid: stamp.cid, sched: stamp.sched };
  ctx.setAn('risk', { ...keep, running: { done: 0, total: st.iterations, mode } });
  // a pool of Web Workers (one per core, at most 8) merges its blocks in order, so the result does not depend on the
  // worker count; the single-file build has no worker file (file:// page), so the run goes on the page in slices
  const handle = startSimulation({ project: portable(ctx.project), cfg, opts }, {
    onProgress: (done: number, total: number) => {
      // another project or version opened while running: stop, never write this run into the new one
      if (projectChanged(runFor, { cid: openCid(ctx), sched: runFor && runFor.sched })) { cancelRun(ctx, tr('risk.run_cancelled_project_changed')); return; }
      ctx.setAn('risk', { running: { done, total, mode } });
    },
    onDone: (result: Record<string, any>) => {
      if (worker !== handle) return;
      worker = null;
      const moved = projectChanged(runFor, { cid: openCid(ctx), sched: runFor && runFor.sched });
      runFor = null;
      if (moved) { ctx.setAn('risk', { running: null }); ctx.toast(tr('risk.run_cancelled_project_changed')); return; }
      if (result.ok === false) { ctx.setAn('risk', { running: null }); if (!result.cancelled) ctx.toast(tr('risk.simulation_failed', { error: result.error })); return; }
      finish(result);
    },
    onError: (error: unknown) => { if (worker !== handle) return; worker = null; runFor = null; ctx.setAn('risk', { running: null }); ctx.toast(tr('risk.simulation_failed', { error })); },
  });
  worker = handle;
}
export function cancelRun(ctx: Record<string, any>, why?: string): void {
  // Cancel keeps the iterations done so far: the pool stops between slices and merges the finished blocks.
  // A changed project (why) drops the run instead, so it never lands on another version.
  if (worker && !why) { worker.cancel(); ctx.setAn('risk', (p: Record<string, any>) => ({ running: p.running ? { ...p.running, stopping: true } : null })); return; }
  if (worker) { worker.abort(); worker = null; }
  runFor = null;
  ctx.setAn('risk', { running: null });
  if (why) ctx.toast(why);
}
// The project version or schedule a run was started on is no longer the open one.
let runFor: { cid: string | null; sched: string | null } | null = null;
export const projectChanged = (from: { cid: string | null; sched: string | null } | null, now: { cid: string | null; sched: string | null }): boolean => !!from && (from.cid !== now.cid || from.sched !== now.sched);
export function currentResult(ctx: Record<string, any>, st: Record<string, any> = riskState(ctx)): Record<string, any> | null {
  return st.mode === 'post' ? st.resultPost : st.result;
}

// Strip tags used by every risk screen: unmodelled count (+ list ▸) and the parity warning when not passed.
export function unmodelledCount(ctx: Record<string, any>, st: Record<string, any> = riskState(ctx)): number {
  if (!ctx.project) return ctx.isDemo ? ctx.demo.risk.unmodelled : 0;
  const res = currentResult(ctx, st);
  if (res && res.unmodelled) return res.unmodelled.length;
  return ctx.project.activities.filter((a: { id: string; status?: string; kind?: string; dur: number }) => a.status !== 'Complete' && a.kind !== 'LOE' && a.dur > 0 && !st.inputs[a.id]).length;
}

// Strip caption and tags: the same note on every risk screen, in the strip or in the screen's own bar.
export const riskCaption = (ctx: Record<string, any>): ReactElement => <span className="mono" style={{ fontSize: 11, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{tr('risk.dd_dates', { rev: ctx.meta.rev, dataDate: ctx.meta.dataDate, v2: String(ctx.meta.dataDate).slice(6, 10) || '' })}</span>;
export function riskTags(ctx: Record<string, any>): ReactElement {
  const n = unmodelledCount(ctx);
  return <>
    <StatusPill tone={n ? 'warn' : 'ok'}>{tr('risk.unmodelled_deterministic_3', { n })}</StatusPill>
    <button className="lnk" type="button" onClick={() => ctx.go('risk', 'inputs')}>{tr('risk.list')}</button>
  </>;
}

// Convergence reading of a run: sparkline of P80 over the iterations, the last move, converged or not.
export function ConvReading({ ctx, res, line = true }: { ctx: Record<string, any>; res: Record<string, any> | null; line?: boolean }): ReactElement | null {
  const conv = res ? convergence(res) : null, demoView = !res && ctx.isDemo, pts = conv && conv.points.length > 1 ? conv.points : null;
  let poly = '0,3 6,15 12,6 18,12 24,8 30,11 36,9 42,10 48,9.5 54,10 64,9.8';
  if (pts) {
    const last = pts[pts.length - 1].p80, span = Math.max(1, ...pts.map((p: { p80: number }) => Math.abs(p.p80 - last)));
    poly = pts.map((p: { p80: number }, i: number) => `${(i * 64 / (pts.length - 1)).toFixed(1)},${(10 + (p.p80 - last) / span * 8).toFixed(1)}`).join(' ');
  }
  const tag = demoView || (conv && conv.converged) ? <StatusPill tone="ok">{tr('risk.converged')}</StatusPill> : conv ? <StatusPill tone="warn">{tr('risk.not_converged')}</StatusPill> : null;
  if (!line) return tag;
  return <>
    <svg width="64" height="20" viewBox="0 0 64 20" style={{ display: 'block', flex: 'none' }} aria-hidden="true"><polyline points={poly} fill="none" stroke="var(--ok)" strokeWidth="1.4" /><line x1="0" y1="10" x2="64" y2="10" stroke="var(--line-2)" strokeDasharray="2 2" /></svg>
    <span style={{ whiteSpace: 'nowrap' }}>{demoView ? tr('risk.p80_wd_last', { delta: DEMO_RUN.delta, v1: DEMO_RUN.window.toLocaleString('en-GB') }) : conv ? tr('risk.p80_wd_last', { delta: conv.delta, v1: (conv.window ?? 0).toLocaleString('en-GB') }) : tr('risk.no_run_yet')}</span>
    {tag}
  </>;
}
// The tile of Results: reading above, run stamp below.
export const ConvTile = ({ ctx, res }: { ctx: Record<string, any>; res: Record<string, any> | null }): ReactElement => <KpiTile label={tr('risk.convergence')} value={<span className="rk-conv"><ConvReading ctx={ctx} res={res} /></span>} note={<RunStamp ctx={ctx} res={res} />} />;

export interface RunBarProps {
  ctx: Record<string, any>;
  note?: string;
  children?: ReactNode;
  showConv?: boolean;
  convTag?: boolean;
  right?: ReactNode;
  runLabel?: string;
}

// Run strip: iterations · seed · note · Pre/Post · Run · Export. Results shows convergence as a tile (showConv false), Cost risk only the tag (convTag).
// right: items after the spacer. The caption and tags of the sub-strip live here, so a screen with this bar drops them from the strip.
export function RunBar({ ctx, note, children, showConv = true, convTag = false, right = null, runLabel = 'Re-run ▸' }: RunBarProps): ReactElement {
  const st = riskState(ctx), res = currentResult(ctx, st);
  const running = st.running;
  React.useEffect(() => { if (worker && projectChanged(runFor, { cid: openCid(ctx), sched: ctx.project ? scheduleSig(ctx.project) : null })) cancelRun(ctx, tr('risk.run_cancelled_project_changed')); });
  const set = (patch: Record<string, unknown>): void => ctx.setAn('risk', patch);
  const noParity = ctx.parity.state !== 'passed';
  const blk = runBlock(ctx.project);
  const nActs = ctx.project ? ctx.project.activities.length : 0, adv = iterationAdvice(nActs, st.iterations);
  return (
    <div className="rk-bar" data-testid="risk-runbar">
      <label className="cap" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>{tr('risk.iterations')}<Input aria-label={tr('risk.iterations')} value={st.iterations} onChange={(e: ChangeEvent<HTMLInputElement>) => set({ iterations: clampIterations(e.target.value) })} style={{ width: 64, height: 24, textAlign: 'right' }} /></label>
      <label className="cap" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>{tr('risk.seed')}<Input aria-label={tr('risk.seed')} value={st.seed} onChange={(e: ChangeEvent<HTMLInputElement>) => set({ seed: +e.target.value || 0 })} style={{ width: 44, height: 24, textAlign: 'right' }} /></label>
      <span className="cap rk-fit" title={note || undefined}>{note || tr('risk.cpm_on_native_calendars_whole_working')}</span>
      {adv.low ? <span className="tag warn sm" data-testid="risk-low-iterations-setting" title={tr('risk.iter_low_hint', { min: LOW_ITERATIONS.toLocaleString('en-GB') }) + (adv.seconds10k >= SLOW_RUN_SECONDS ? ' ' + tr('risk.iter_low_slow_hint', { min: LOW_ITERATIONS.toLocaleString('en-GB'), s: Math.round(adv.seconds10k), acts: nActs.toLocaleString('en-GB') }) : '')}><span className="dot" />{tr('risk.iter_low_tag', { min: LOW_ITERATIONS.toLocaleString('en-GB') })}</span> : null}
      {adv.slow ? <span className="tag warn sm" data-testid="risk-slow-run" title={tr('risk.iter_slow_hint', { acts: nActs.toLocaleString('en-GB'), n: st.iterations.toLocaleString('en-GB'), s: Math.round(adv.secondsNow), w: workersAvailable() })}><span className="dot" />{tr('risk.iter_slow_tag', { s: Math.round(adv.secondsNow) })}</span> : null}
      {showConv ? <><span className="rk-vr" /><span className="cap">{tr('risk.convergence')}</span><span className="rk-conv"><ConvReading ctx={ctx} res={res} /></span></> : convTag ? <ConvReading ctx={ctx} res={res} line={false} /> : null}
      <span className="rk-vr" />{riskCaption(ctx)}{riskTags(ctx)}
      {children}
      {isStale(ctx, res) ? <span className="tag warn sm" data-testid="risk-stale"><span className="dot" />{tr('risk.results_stale_rerun')}</span> : null}
      {blk ? <span className="tag warn sm" data-testid="risk-blocked" style={{ gap: 6 }}><span className="dot" />{blockText(blk)}{' '}{blk.ids.length
        ? <button type="button" className="lnk" onClick={() => ctx.showInGantt && ctx.showInGantt(blk.ids, blockText(blk))}>{tr('risk.blocked_show')}</button>
        : <button type="button" className="lnk" onClick={() => ctx.go('valid')}>{tr('risk.blocked_validation')}</button>}</span> : null}
      {noParity ? <span className="tag warn sm" data-testid="risk-parity-warn"><span className="dot" />{tr('risk.parity_not_passed')}</span> : null}
      <span className="rk-grow" />
      {right}
      <Segmented label={tr('ws.rk.mode')} value={st.mode} onChange={(mode: string) => set({ mode })} items={[{ value: 'pre', label: tr('risk.pre_mitigation') }, { value: 'post', label: tr('risk.post') }]} />
      {running ? <>
        <span className="trk" style={{ width: 80 }} data-testid="risk-progress-bar"><i style={{ width: (running.total ? running.done / running.total * 100 : 0) + '%', background: 'var(--ok)' }} /></span>
        <span className="mono" style={{ fontSize: 11, color: 'var(--text-2)' }} data-testid="risk-progress">{running.done.toLocaleString('en-GB')} / {running.total.toLocaleString('en-GB')}</span>
        <button className="btn cream sm" type="button" data-testid="risk-cancel" disabled={!!running.stopping} onClick={() => cancelRun(ctx)}>{tr('risk.cancel')}</button>
      </> : <button className="btn ink sm" type="button" data-testid="risk-run" disabled={!!blk} onClick={() => startRun(ctx, st.mode)} title={blk ? blockText(blk) : noParity ? tr('risk.runs_with_a_visible_parity_not_passed') : ''}>{runLabel}</button>}
      <button className="btn cream sm" type="button" onClick={() => exportResult(ctx, res)}>{tr('risk.export')}</button>
    </div>
  );
}

export const download = (name: string, text: string | Blob | Uint8Array, type = 'text/csv'): void => { downloadFile(name, text, type); }; // util/download.ts (CODE-17)
// PNG of an SVG string (T-48-09): draws it on a 2x canvas and downloads the bitmap. Browser only.
export function downloadPng(name: string, svg: string): void {
  if (typeof document === 'undefined') return;
  const img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  img.onload = () => {
    const cv = document.createElement('canvas'); cv.width = img.width * 2; cv.height = img.height * 2;
    const g = cv.getContext('2d');
    if (g) { g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.scale(2, 2); g.drawImage(img, 0, 0); }
    URL.revokeObjectURL(url);
    cv.toBlob(b => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }, 'image/png');
  };
  img.src = url;
}
function exportResult(ctx: Record<string, any>, res: Record<string, any> | null): void {
  if (!res) { ctx.toast(tr('risk.run_the_simulation_first')); return; }
  const st = res.stamp || {};
  const lines = [['iteration', ...res.tracked.map((id: string) => id + ' finish'), 'cost'].join(',')];
  for (let i = 0; i < res.iterations; i++) lines.push([i + 1, ...res.finish.map((a: number[]) => fmtFinish(ctx.startDate, a[i], 'd', true)), res.hasCost && Number.isFinite(res.cost[i]) ? res.cost[i].toFixed(2) : ''].join(','));
  download(`risk-${st.mode || 'pre'}-seed${res.seed}-${res.iterations}it.csv`, `# ${ctx.meta.name} · ${ctx.meta.rev} · seed ${res.seed} · ${res.iterations} iterations · parity ${st.parity}\n` + lines.join('\n'));
}

// Stamp every result shows (F24/F45 acceptance): iterations, seed, parity status, revision.
// Review F58: the sibling scenario files of the open Spider demo file, or null (other files: their siblings are not reachable from the page).
// shortcut: demo shelf files only, upgrade when the Projects store keeps an imported file's siblings
function scenarioFiles(ctx: Record<string, any>): { name: string; names: Record<string, string>; industry?: boolean } | null {
  const name = ctx.source && ctx.source.name, names = siblingNames(name);
  if (names && parseIndustryFile(name)) return { name, names: names as Record<string, string>, industry: true }; // an industry demo: its siblings are generated like it (demos/industry)
  const shelf = new Set(((DEMO_FOLDERS.find(f => f.id === 'spider') || { files: [] }).files || []).map(x => x[0]));
  return names && shelf.has(name) && Object.values(names).every(n => shelf.has(n)) ? { name, names: names as Record<string, string> } : null;
}
async function loadScenarioInputs(ctx: Record<string, any>, scen: { name: string; names: Record<string, string>; industry?: boolean }): Promise<void> {
  const files = Object.values(scen.names).join(', ');
  ctx.setAn('risk', { scenTried: true });
  ctx.toast(tr('ws.rk.scen_loading', { files }));
  try {
    const { readSchedule } = await import('../../../io/readSchedule.js');
    const bytesOf = scen.industry ? async (n: string) => (await import('../../../demos/industry/browser.js')).industryDemoBytes(n) : async (n: string) => { const r = await fetch(demoFileUrl('spider', n)); return r.ok ? r.arrayBuffer() : null; };
    const got = await loadSiblingInputs(scen.name, ctx.project, bytesOf as any, ((b: ArrayBuffer, n: string) => readSchedule(b, n, {})) as any);
    if (!got || !Object.keys(got.inputs).length) { ctx.toast(tr('ws.rk.scen_missing', { files })); return; }
    saveInputs(ctx, got.inputs);
    ctx.toast(tr('ws.rk.scen_loaded', { files, n: Object.keys(got.inputs).length }));
  } catch { ctx.toast(tr('ws.rk.scen_missing', { files })); }
}
// Review F58: which plan the run sampled, from which data date
// F151: which plan the samples re-level — the Spider levelling options, or the adopted AIRL order (English only; other locales fall back)
export const sampledDetail = (ctx: Record<string, any>, st: Record<string, any>): string => {
  if (!st.rc) return '';
  if (ctx.project.spiderSource && ctx.spiderLevel) {
    const l = ctx.spiderLevel;
    return l.variant === 'best' ? 'Best of variants' : l.variant === 'optimise' ? 'Optimisation' : (l.field || 'start') + ' · ' + (l.direction || 'asc');
  }
  return 'AIRL · ' + ((ctx.orderRule && ctx.orderRule !== 'LST') ? ctx.orderRule : 'LST') + ' order';
};
export const sampledText = (s: Record<string, any> | null | undefined): string => (s && s.sampled ? tr(s.sampled.plan === 'levelled' ? 'ws.rk.sampled_levelled' : 'ws.rk.sampled_cpm', { engine: s.sampled.engine, date: s.sampled.dataDate }) + (s.sampled.detail ? ' · ' + s.sampled.detail : '') + (s.sampled.skipped ? ' · ' + tr('ws.rk.spider_skipped_' + s.sampled.skipped, { n: SPIDER_RSC_MAX }) : '') : '');
export function RunStamp({ ctx, res }: { ctx: Record<string, any>; res: Record<string, any> | null }): ReactElement {
  if (!res) return <span className="mono rk-fit" style={{ fontSize: 11, color: 'var(--muted)' }}>{ctx.isDemo ? tr('risk.it_seed_parity_demo_value', { v0: DEMO_RUN.iterations.toLocaleString('en-GB'), seed: DEMO_RUN.seed, state: ctx.parity.state, rev: ctx.meta.rev }) : tr('risk.no_run_yet')}</span>;
  const s = res.stamp || {};
  return <span className="mono rk-fit" style={{ fontSize: 11, color: 'var(--muted)' }} data-testid="risk-stamp">{tr('risk.it_seed_parity_mitigation', { v0: res.iterations.toLocaleString('en-GB'), seed: res.seed, parity: s.parity, rev: s.rev, v4: s.mode === 'post' ? 'post' : 'pre' })}{res.fingerprint ? ` · #${res.fingerprint}` : ''}{s.sampled ? <span data-testid="risk-sampled">{' · ' + sampledText(s)}</span> : null}{res.cancelled ? <b style={{ color: 'var(--warn-ink)' }} data-testid="risk-cancelled">{' · ' + tr('risk.cancelled_at', { at: res.cancelled.at.toLocaleString('en-GB'), of: res.cancelled.of.toLocaleString('en-GB') })}</b> : null}</span>;
}

// Plain reason the schedule cannot be simulated (T-45-07): open ends, a logic loop or no calendar.
export function blockText(b: { code: string; ids: string[] }): string {
  const ids = b.ids.slice(0, 5).join(', ') + (b.ids.length > 5 ? ' …' : '');
  return b.code === 'open' ? tr('risk.blocked_open', { n: b.ids.length, ids }) : b.code === 'loop' ? tr('risk.blocked_loop') : tr('risk.blocked_nocal', { ids: ids || '—' });
}

// ---------------------------------------------------------------- scenarios (F32)
// Stored beside the plan scenarios, under the same airl.scenarios.v1 namespace, per project.
export const scenarioKey = (ctx: Record<string, any>): string => scenarioStoreKey((ctx.project && ctx.project.name) || ctx.meta.name);
export const loadScenarios = (ctx: Record<string, any>): RiskScenarioRecord[] => listScenarios(scenarioKey(ctx)) as unknown as RiskScenarioRecord[];
export const storeScenarios = (ctx: Record<string, any>, list: RiskScenarioRecord[]): boolean => writeScenarios(scenarioKey(ctx), list as any);
// Saved scenario record: { id, name, note, at, project (code), rev, dataDate, seed, iterations, mode, parity,
// tracked, p {10,50,80,90} (engine days), cost, ldP80, weatherP80, curve (21 finish days at 0..100%),
// costCurve (21 cost values at 0..100%, null without cost), state }.
export function scenarioOf(ctx: Record<string, any>, name: string, note = ''): RiskScenarioRecord | null {
  const st = riskState(ctx), res = currentResult(ctx, st);
  if (!res) return null;
  const sorted: number[] = res.finish[0].slice().sort((a: number, b: number) => a - b);
  const q = (x: number): number => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(x * sorted.length) - 1))];
  const c: number[] | null = res.hasCost ? res.cost.slice().sort((a: number, b: number) => a - b) : null;
  const cq = (x: number): number | null => (c ? c[Math.min(c.length - 1, Math.max(0, Math.ceil(x * c.length) - 1))] : null);
  const ld = st.contract && st.contract.ldDate ? dayIndex(ctx.startDate, st.contract.ldDate) : null;
  const wx: number[] | null = res.weather ? res.weather.claim.slice().sort((a: number, b: number) => a - b) : null;
  return {
    id: 'S' + Date.now().toString(36), name, note: String(note || '').trim(), at: new Date().toISOString(), project: (ctx.project && ctx.project.name) || ctx.meta.name, rev: ctx.meta.rev, cid: openCid(ctx), dataDate: ctx.meta.dataDate, seed: res.seed, iterations: res.iterations,
    mode: (res.stamp && res.stamp.mode) || st.mode, parity: res.stamp && res.stamp.parity, tracked: res.tracked[0], sched: res.stamp?.sched || scheduleSig(ctx.project),
    p: { 10: q(0.1), 50: q(0.5), 80: q(0.8), 90: q(0.9) }, cost: c ? { 50: cq(0.5)!, 80: cq(0.8)!, 90: cq(0.9)! } : null,
    ldP80: ld != null ? Math.max(0, q(0.8) - 1 - ld) : null, weatherP80: wx ? wx[Math.ceil(0.8 * wx.length) - 1] : null,
    curve: Array.from({ length: 21 }, (_, i) => q(Math.max(0.001, i / 20))),
    costCurve: c ? Array.from({ length: 21 }, (_, i) => cq(Math.max(0.001, i / 20))) : null, // cost at 0..100 % in 5 % steps, for the Scenarios overlay
    state: { inputs: st.inputs, register: st.register, groups: st.groups, branches: st.branches, weather: st.weather, contract: st.contract, cost: st.cost, iterations: res.iterations, seed: res.seed, mode: (res.stamp && res.stamp.mode) || st.mode, rc: !!res.rc },
  };
}
export function saveScenario(ctx: Record<string, any>, name?: string, note?: string): RiskScenarioRecord | null {
  const s = scenarioOf(ctx, uniqueName(loadScenarios(ctx) as any, name || `Scenario ${loadScenarios(ctx).length + 1}`), note);
  if (!s) { ctx.toast(tr('risk.run_the_simulation_first')); return null; }
  const ok = storeScenarios(ctx, [...loadScenarios(ctx), s]);
  ctx.toast(ok ? `Saved ${s.name} · ${s.rev} · seed ${s.seed}` : tr('risk.could_not_save_browser_storage'));
  ctx.setAn('risk', { scenariosRev: Date.now() });
  return s;
}
