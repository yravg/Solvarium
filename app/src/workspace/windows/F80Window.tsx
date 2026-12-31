import DeliveryMod from '../../views/whatif/Delivery.tsx';
const Delivery: any = DeliveryMod;
import { savedPlans } from '../../views/whatif/deliverySources.ts';
import WhatIfButtonMod from '../../views/whatif/WhatIfButton.tsx';
const WhatIfButton: any = WhatIfButtonMod;
// F80 Scenarios, derived schedules and bookmarks (PlanLab parity: SCN-001..005, WS-008, WS-009, GNT-022 chip, UI-002 link).
// Scenarios are the app's own named forks (state/scenarios.js): a scenario keeps its edited project and `base`, the activities it was forked
// from. Review edits = changeSet(base, scenario) grouped by activity with a per-item accept (merge into the parent) and undo (inside the scenario).
// Pure logic: workspace/logic/scenarioOps.js, derived.js, viewState.js, finishShift.js. The schedule is written only through api.commit.
import React from 'react';
import PairTimeline from './PairTimeline.tsx';
import { tr } from '../../i18n/index.js';
import { moneyText } from '../../util/money.ts';
import { useAppRev, showInGantt, Btn, Chip, Sec, Tabs } from './c04kit.tsx';
import { scenarioMeta, changeSet, groupByActivity, applyItems, compareRows, planEngine, keyDates, scenarioBook } from '../logic/scenarioOps.ts';
import { scenariosToGanttWorkbook, addDays } from '../../io/xlsxGantt.js';
import { planFor, PLAN_NAME as planName } from '../logic/scenarioPlan.ts';
import { loadRegister } from '../../analysis/forensics/eot.ts';
import { projectKey } from '../../views/analysis/forensics/useRevisions.ts';
import { derivedOf } from '../logic/derived.ts';
import { finishShift } from '../logic/finishShift.ts';
import { addBookmark, removeBookmark, loadBookmarks, saveBookmarks } from '../logic/viewState.ts';
import { projectHash } from '../logic/refBooks.ts';
import { markSoftXer, compareTwo } from '../logic/optRun.ts';
import { optimiseAsync } from '../logic/optAsync.ts';
import { BIG } from '../logic/offPage.ts';
import { normalizeLevers, normalizeExclusion, LEVER_KINDS } from '../logic/optSoft.ts';
import F80Methods from './F80Methods.tsx';
import { evalTotal, critRows, resultGuards, measures } from '../logic/boardsOpt.ts';
import { runHealth, dcmaHealthScore } from '../../agent/dcma.js';
import { evaluateProjectValue, evaluateValueDistribution, diffProjectValue, attributeValueDelta } from '../../analysis/value/valueFunction.ts';
import { addStrings } from '../../i18n/index.js';
import boards from '../../i18n/ws/boards.json' with { type: 'json' };
import plsStrings from '../../i18n/ws/pls.json' with { type: 'json' };
import type { WinWindowProps } from './winApi.ts';

addStrings(boards);
addStrings(plsStrings);
// MONEY-01: F80 amounts render through the canonical money notation (util/money.ts) via the
// component-scoped helpers below, keyed on the live project's currency code.
const BUDGET_S: any = 1.5; // the run time before S13, wall clock: the result can differ between machines

const when: any = (ms: any) => (ms ? new Date(ms).toISOString().slice(0, 16).replace('T', ' ') : '');

export default function F80Window({ api }: WinWindowProps) {
  const t: any = api.t, app: any = api.app, E: any = app.E;
  useAppRev(api);
  const [, bump] = React.useReducer((n: any) => n + 1, 0);
  const [tab, setTab] = React.useState('scn');
  const [budget, setBudget] = React.useState(BUDGET_S);
  const [name, setName] = React.useState('');
  const [variantOf, setVariantOf] = React.useState(''); // SCN-001: fork as the weather (monsoon) variant of a scenario; '' = a plain scenario
  const [selId, setSelId] = React.useState<any>(null);
  const [chk, setChk] = React.useState<any>({});
  const [msg, setMsg] = React.useState('');
  const [bmName, setBmName] = React.useState('');
  const [bms, setBms] = React.useState(() => loadBookmarks());
  const [lev, setLev] = React.useState<any>(null);
  const [busy, setBusy] = React.useState(false);
  const [wfOpen, setWfOpen] = React.useState(true);
  const [whyPair, setWhyPair] = React.useState({ base: '', alt: '' });
  const list: any = app.scenarios || [], sel: any = list.find((s: any) => s.id === selId) || null;
  const live: any = app.project;
  // MONEY-01: the one on-screen money notation - the project's currency code labels the amount.
  const cur: string = String((live && live.currency) || '');
  const fmtMoney: any = (n: any) => moneyText(n == null ? 0 : +n, cur);
  const fmtSignedMoney: any = (n: any) => { const v = Number(n) || 0; return (v > 0 ? '+' : '') + fmtMoney(v); };
  const nameOf: any = (id: any) => (list.find((s: any) => s.id === id) || {}).name || t('ws.pls.open_schedule');
  // Scenario dates are a levelled plan: AIRL by default, CPM or Spider RSC (schedules with a Spider source) when the planner chooses it.
  // The plan of each project object is computed once per engine. The critical set stays the CPM one.
  const P: any = api.prefs('F80'), P40: any = api.prefs('F40'), hasSpider: any = !!live.spiderSource;
  const engine: any = planEngine(P.get('engine', 'airl'), hasSpider), cap: any = Math.max(1, Math.min(50, P40.get('backups', 10) | 0)), keepAll: any = P40.get('scenarioKeepAll', true) !== false;
  const memo: any = React.useRef({ cals: new WeakMap(), plans: new WeakMap(), later: new WeakMap(), pending: new Set(), gone: false }).current;
  React.useEffect(() => { memo.gone = false; return () => { memo.gone = true; }; }, [memo]);
  const withCal: any = (p: any) => { if (p.calendars) return p; let c = memo.cals.get(p); if (!c || c.calendars !== live.calendars) memo.cals.set(p, c = { ...p, calendars: live.calendars }); return c; };
  const orderOf: any = (raw: any) => (raw === live ? app.order : (list.find((s: any) => s.project === raw) || {}).order);
  // NFR-003: from 2,000 activities the AIRL / Spider RSC plan of a scenario is made in a worker. Until it lands the scenario shows its CPM dates (the
  // engine warning already says so) and a wait note; the plan is kept per project object and engine, dropped when another schedule is on screen.
  const laterPlan: any = (raw: any, p: any, engine: any, start: any) => {
    const hit: any = memo.later.get(raw);
    if (hit && hit.engine === engine && hit.live === live && hit.lev === app.leveled) return hit.res;
    const mine: any = { engine, live, lev: app.leveled, res: null, failed: false }; memo.later.set(raw, mine); memo.pending.add(mine);
    const land: any = (res: any) => { memo.pending.delete(mine); if (memo.gone || memo.later.get(raw) !== mine) return; if (res) { mine.res = res; memo.plans.delete(raw); memo.plans.delete(p); } else mine.failed = true; bump(); };
    start().then(land, () => land(null));
    return null;
  };
  const planOf: any = (raw: any) => {
    const hit: any = memo.plans.get(raw); if (hit && hit.engine === engine && hit.live === live && hit.lev === app.leveled) return hit;
    const p: any = withCal(raw), pl: any = planFor(app, raw, { engine, order: orderOf(raw), p, later: laterPlan }); // workspace/logic/scenarioPlan.js: the same plan the chat what-if table scores on (NFR-003 worker from BIG inside it)
    const out: any = { engine, live, lev: app.leveled, used: pl.used, res: pl.res };
    memo.plans.set(raw, out); memo.plans.set(p, out); return out;
  };
  const solveRow: any = (p: any) => { const r = planOf(p).res; return { makespan: app.span(r), res: r }; };
  const save: any = (next: any) => { app.scenarios = next; app.saveScenarios(); app.setState((s: any) => ({ scenRev: (s.scenRev || 0) + 1 })); bump(); };

  const create: any = () => {
    const vo: any = list.find((s: any) => s.id === variantOf), nm: any = name || (vo ? vo.name + ' ' + t('ws.pls.variant_suffix') : '');
    const meta: any = scenarioMeta(list, ({ name: nm, creator: 'user', dataDate: app.state.startDate || null, parent: app.activeScenarioId || null } as any));
    const entry: any = { ...meta, ...(vo ? { variantOf: vo.id, variant: 'weather' } : {}), project: app.cloneProject(live), base: app.cloneProject(live).activities, order: (app.order || []).slice(), orderRule: app.orderRule, changeBaseline: app.changeBaseline || null, wasLeveled: !!app.leveled };
    save([...list, entry]); setName(''); setVariantOf(''); setSelId(entry.id); setMsg('');
  };
  // OPT-007 / RPL-001: Optimize the schedule on screen (a scenario too, once switched to); the result is a new scenario for review and Accept.
  // NFR-003: from 2,000 activities the run is made in a worker (optAsync.js); under it, on the UI thread for its 1.5 s budget.
  // A second click while one runs starts none; the answer for a schedule that changed meanwhile is dropped, and the note says so.
  // During a worker run the note says the search is running in the background (the button alone is held and aria-busy).
  const optimise: any = async () => {
    if (busy) return;
    setBusy(true); setMsg(live.activities.length >= BIG ? t('ws.pls.opt_wait', { n: live.activities.length }) : '');
    try { await optimiseRun(); } catch (err: any) { setMsg(String((err && err.message) || err)); }
    setBusy(false);
  };
  const optimiseRun: any = async () => {
    const meta: any = scenarioMeta(list, ({ name: name || t('ws.pls.opt_name'), creator: 'agent', dataDate: app.state.startDate || null, parent: app.activeScenarioId || null } as any));
    const x: any = await optimiseAsync(withCal(live), { run: meta.id, budgetMs: Math.round(Math.min(60, Math.max(0.5, +budget || BUDGET_S)) * 1000), seed: 12, levers, exclusion: excl, cfg: opt.cfg, ...(levers.softLinks.length || opt.cfg ? { engine: 'anneal' } : {}) });
    if (app.project !== live) { setMsg(t('ws.pls.opt_dropped')); return; }
    const entry: any = { ...meta, run: meta.id, project: x.scenario.project, base: app.cloneProject(live).activities, order: x.order, orderRule: app.orderRule, changeBaseline: app.changeBaseline || null, wasLeveled: true, evaluation: x.evaluation.rows, caveats: x.caveats };
    save([...(app.scenarios || []), entry]); setName(''); setSelId(entry.id); setMsg('');
  };
  // FEAT-15: the method assignments of the Methods tab as a scenario for review (the open schedule is never edited here)
  const methodScenario: any = (p: any, nm: any, notes: any) => {
    const meta: any = scenarioMeta(list, ({ name: name || nm, creator: 'user', dataDate: app.state.startDate || null, parent: app.activeScenarioId || null } as any));
    const entry: any = { ...meta, note: notes.join(' '), caveats: notes, project: app.cloneProject(p), base: app.cloneProject(live).activities, order: (app.order || []).slice(), orderRule: app.orderRule, changeBaseline: app.changeBaseline || null, wasLeveled: false };
    save([...list, entry]); setName(''); setSelId(entry.id); setTab('scn'); setMsg(t('ws.pls.mth_scn_done', { name: entry.name }));
  };
  // OPT-009: the optimised scenario as XER; the soft links are ordinary relationships marked SOFT <run>
  const softXer: any = (s: any) => { const p = withCal(s.project); app.downloadText(s.name + '.xer', markSoftXer(E.toXER(p, E.solveCPM(p), { start: new Date(app.startUTC()) }), p), 'application/octet-stream'); };
  // OPT-005: the levers of this schedule (project.ext.OPT, saved with the version). An empty list leaves that kind unrestricted (optSoft.leverAllows).
  const opt: any = (live.ext || {}).OPT || {}, levers: any = normalizeLevers(opt.levers, live);
  const levText: any = (k: any) => (lev && lev[k] != null ? lev[k] : levers[k].join(', '));
  const excl: any = normalizeExclusion(opt.exclusion, live), exText: any = lev && lev.exclusion != null ? lev.exclusion : excl.map((g: any) => g.ids.join(', ')).join('; '); // OPT-006
  const saveLevers: any = () => {
    const next: any = normalizeLevers(Object.fromEntries(LEVER_KINDS.map((k: any) => [k, levText(k).split(',').map((x: any) => x.trim().replace(/\s*>\s*/, '>')).filter(Boolean)])), live);
    api.setExt('OPT', { ...opt, levers: next, exclusion: normalizeExclusion(exText, live) }, t('ws.pls.lev_label')); setLev(null);
    setMsg(t('ws.pls.lev_saved', { n: LEVER_KINDS.reduce((n: any, k: any) => n + next[k].length, 0) }));
  };
  // Excel scenario book: the schedule on screen first, then the ticked scenarios (all of them when none is ticked), one Gantt sheet each in the
  // format of the imported workbook (or the daily grid), with Impact summary (key dates against their contract dates, LD exposure), Scope and key dates,
  // Summary and Changes. Dates are the plan of the chosen engine (planOf).
  const bookList: any = () => { const act = list.find((s: any) => s.id === app.activeScenarioId), tick = list.filter((s: any) => chk['c:' + s.id]); return { act, rest: (tick.length ? tick : list).filter((s: any) => s !== act) }; };
  const toPresent: any = list.filter((s: any) => chk['c:' + s.id]);
  const present: any = toPresent.length ? toPresent : list;
  const exportBook: any = () => {
    const { act, rest } = bookList();
    const carry: any = (s: any) => ({ id: s.id, variantOf: s.variantOf, variant: s.variant, simop: s.simop || '', note: s.note || s.prompt || '' }); // the book fields any creator may set (state/scenarios.js)
    const entries: any = [{ ...(act ? carry(act) : { id: 'open' }), name: act ? act.name : t('ws.pls.open_schedule'), parentName: act && act.parent ? nameOf(act.parent) : '', creator: act ? act.creator : '', dataDate: (act && act.dataDate) || app.state.startDate || '', project: live, base: act && act.base, res: planOf(live).res },
      ...rest.map((s: any) => { const p = withCal(s.project); return { ...carry(s), name: s.name, parentName: nameOf(s.parent), creator: s.creator, dataDate: s.dataDate || '', project: p, base: s.base, res: planOf(s.project).res }; })];
    const resOf: any = new Map(entries.map((e: any) => [e.project, e.res]));
    const solve: any = (p: any) => { const r = resOf.get(p); let cost = null; try { cost = E.computeCosts(p, r).total; } catch { /* no cost model */ } return { makespan: app.span(r), finish: app.fmtDate(E.finishDayOf(r.makespan)), critical: r.critical ? r.critical.size : '', cost }; };
    const c: any = app._custom && live.key === 'custom' ? app._custom : null, warnings: any = [];
    const notLev: any = entries.filter((e: any) => planOf(e.project).used !== engine).length; if (notLev) warnings.push(t('ws.pls.plan_cpm', { n: notLev, engine: (planName as any)[engine] }));
    const day0: any = app.day0ISO();
    let reg: any = null; try { reg = loadRegister(projectKey({ E, isDemo: app.state.datasetKey === 'construction', meta: { name: live.name } }), live, app.state.startDate); } catch { /* no register: the finish constraints are the key dates */ }
    const tables: any = scenarioBook(entries, { keys: keyDates(live, reg, day0, addDays), solve, unit, day0, addDays, rate: live.penaltyPerDay, standbyRate: live.dayCost, currency: live.currency, title: live.name, plan: (planName as any)[engine], summaryNotes: ['Dates: ' + (planName as any)[engine] + ' plan', app.calcStamp()] });
    try {
      const out: any = scenariosToGanttWorkbook(entries, { day0: app.day0ISO(), meta: c ? c.meta : {}, template: c && c.kind === 'XLSX' && c.raw ? c.raw : null, title: live.name, tables, warnings });
      app.downloadBlob(app.exportBase() + '-scenarios.' + (out.template ? 'xlsm' : 'xlsx'), new Blob([out.buf], { type: out.template ? 'application/vnd.ms-excel.sheet.macroEnabled.12' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      setMsg(t('ws.pls.book_done', { n: entries.length }) + (warnings.length ? ' ' + warnings.join('; ') : ''));
    } catch (err: any) { setMsg(t('ws.pls.book_fail') + ' ' + err.message); }
  };
  const setField: any = (s: any, k: any, v: any) => save(list.map((x: any) => (x.id === s.id ? { ...x, [k]: v } : x))); // SCN-001 book fields: simop, note
  const saveOpenInto: any = (s: any) => { // the open schedule becomes this scenario's edited project
    if (app.activeScenarioId !== s.id) { setMsg(t('ws.pls.switch_first')); return; }
    save(list.map((x: any) => (x.id === s.id ? { ...x, project: app.cloneProject(live), order: (app.order || []).slice() } : x))); setMsg('');
  };

  // ---- review edits of the selected scenario against its base
  const selBase: any = sel && sel.base, baseProj: any = React.useMemo(() => (selBase ? { ...live, activities: selBase } : null), [selBase, live]);
  const items: any = sel && baseProj ? changeSet(baseProj, sel.project) : [];
  const groups: any = groupByActivity(items);
  const picked: any = items.filter((i: any) => chk[i.key]).map((i: any) => i.key);
  const parentSc: any = sel && sel.parent ? list.find((s: any) => s.id === sel.parent) : null;
  const target: any = parentSc ? parentSc.project : (sel && app.activeScenarioId !== sel.id ? live : null);
  const merge: any = (keys: any) => {
    if (!sel || !target || !keys.length) return;
    const merged: any = applyItems(target, sel.project, keys);
    if (parentSc) save(list.map((x: any) => (x.id === parentSc.id ? { ...x, project: { ...merged, calendars: x.project.calendars } } : x)));
    else { const r = api.commit({ ...live, activities: merged.activities }, t('ws.pls.merge_label', { name: sel.name })); if (!r || !r.ok) { setMsg((r && r.error) || 'error'); return; } }
    setMsg(t('ws.pls.merged', { n: keys.length, parent: parentSc ? parentSc.name : t('ws.pls.open_schedule') })); setChk({});
  };
  const undoItem: any = (key: any) => { if (sel) { save(list.map((x: any) => (x.id === sel.id ? { ...x, project: { ...x.project, activities: applyItems(x.project, baseProj, [key]).activities } } : x))); } };

  // ---- comparison: the parent (or open schedule) first, then every scenario ticked
  const cmpList: any = [{ name: t('ws.pls.open_schedule'), project: baseProj || live }, ...list.filter((s: any) => chk['c:' + s.id]).map((s: any) => ({ name: s.name, project: s.project }))];
  const rows: any = compareRows(cmpList, solveRow, ((p: any) => { try { return E.computeCosts(withCal(p), planOf(p).res).total; } catch { return null; } }) as any);
  const unit: any = app.unit ? app.unit() : 'd';
  const vbpBranches: any = list.length ? [{ id: 'open', name: t('ws.pls.open_schedule'), project: withCal(baseProj || live) }, ...list.map((s: any) => ({ id: s.id, name: s.name, project: withCal(s.project) }))] : [];
  const vbpAnchor: any = (() => {
    if (!vbpBranches.length) return null;
    const b0: any = vbpBranches[0], r0: any = planOf(b0.project).res, sp0: any = app.span(r0);
    const f222: any = (live && live.ext && live.ext.F222) || {};
    const d0: any = evaluateValueDistribution(b0.project, { ...r0, ok: true, makespan: sp0, makespanWd: sp0 }, f222, { iterations: 80 });
    return { ...f222, baselineFinishWd: d0.baselineWd, targetFinishWd: d0.targetWd };
  })();
  const scoreVbp: any = (proj: any, id: any) => {
    const p: any = withCal(proj), r: any = planOf(p).res, sp: any = app.span(r);
    const cpm: any = r && r.TF ? r : E.solveCPM(p);
    const tf: any = r && r.TF ? r.TF : (id !== 'open' && cpm && cpm.TF ? cpm.TF : Object.fromEntries((p.activities || []).map((a: any) => [a.id, Math.max(0, sp - (r && r.F && r.F[a.id] != null ? r.F[a.id] : sp))])));
    const pl: any = { ...r, ok: true, makespan: sp, makespanWd: sp, TF: tf };
    return { finish: sp, plan: pl, eval: evaluateProjectValue(p, pl, vbpAnchor || {}), dist: evaluateValueDistribution(p, pl, vbpAnchor || {}, { iterations: 80 }) };
  };
  const vbpRows: any = vbpBranches.map((b: any) => ({ ...b, ...scoreVbp(b.project, b.id) }));
  // finish of every scenario on one axis, against the schedule on screen
  const openRow: any = solveRow(live), viz: any = [{ id: null, name: t('ws.pls.open_schedule'), ...openRow }, ...list.map((s: any) => ({ id: s.id, name: s.name, ...solveRow(s.project) }))];
  const vizMax: any = Math.max(1, ...viz.map((v: any) => v.makespan)), tone: any = (d: any) => (d > 0 ? '#A83F1C' : d < 0 ? '#2F6B4F' : '#6B6650');
  // CMP-001: any two schedules. Two ticked scenarios are compared with each other; otherwise the selected scenario with its parent.
  const ticked: any = list.filter((s: any) => chk['c:' + s.id]);
  const pair: any = ticked.length === 2 ? ticked : sel ? [{ name: t('ws.pls.open_schedule'), project: baseProj || live }, sel] : null;
  const two: any = pair ? compareTwo(withCal(pair[0].project), withCal(pair[1].project), (p: any) => { const r = planOf(p).res; return { ...r, makespanWd: app.span(r) }; }) : null;
  const sgn: any = (d: any) => (d == null ? '—' : (d > 0 ? '+' : '') + d);
  const health: any = (p: any, r: any) => { try { return dcmaHealthScore(runHealth(p, r, undefined, app.healthOpts ? app.healthOpts() : {})); } catch { return null; } };
  const crShow: any = (v: any) => (v === 'critical' ? t('ws.opt.critical') : v == null ? '—' : t('ws.opt.float', { n: v }));
  const res2: any = pair ? [withCal(pair[0].project), withCal(pair[1].project)] : null, r2: any = res2 ? res2.map((p: any) => planOf(p).res) : null;
  const guards: any = res2 ? resultGuards(res2[0], r2[0], res2[1], r2[1]) : null, crows: any = res2 ? critRows(res2[0], r2[0], res2[1], r2[1]) : [], more: any = res2 ? measures(res2[0], r2[0], res2[1], r2[1], health) : [];
  const shift: any = sel ? finishShift({ makespan: solveRow(baseProj || live).makespan, critical: solveRow(baseProj || live).res.critical }, { makespan: solveRow(sel.project).makespan, critical: solveRow(sel.project).res.critical }, unit) : null;

  // ---- derived schedules of the selected source: scenarios forked from it, Outdated when the source moved on
  const srcOf: any = (s: any) => ({ id: s.id, sourceId: s.parent || 'open', sourceHash: s.base ? projectHash({ activities: s.base }) : null, producedAt: s.createdAt, name: s.name });
  const srcKey: any = sel ? (sel.parent || 'open') : 'open';
  const srcProj: any = srcKey === 'open' ? (app.activeScenarioId ? null : live) : (list.find((s: any) => s.id === srcKey) || {}).project;
  const derived: any = srcProj ? derivedOf(list.map(srcOf).filter((r: any) => r.sourceHash), srcKey, srcProj) : [];

  const view: any = app.currentView ? app.currentView() : {};
  const addBm: any = () => { const next = addBookmark(bms, bmName, view); setBms(next); saveBookmarks(next); setBmName(''); };
  const copyLink: any = (v: any) => { try { navigator.clipboard.writeText(app.viewShareUrl(v)); api.toast(t('ws.pls.copied')); } catch { api.toast(app.viewShareUrl(v)); } };

  return (
    <div className="c4" data-testid="f80" data-help="F80">
      <div className="c4-head">
        <span className="c4-title">{t('ws.pls.title')}</span>
        <span className="c4-sub">{t('ws.pls.sub')}</span>
        <span className="c4-grow" />
        <WhatIfButton app={app}/>{shift ? <Chip kind={shift.tone === 'late' ? 'bad' : shift.tone === 'early' ? 'good' : ''} testid="f80-shift" title={t('ws.pls.shift_tip')}>{t('ws.pls.finish_shift')} {shift.label}</Chip> : null}
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ v: 'scn', label: t('ws.pls.tab_scn') }, { v: 'lev', label: t('ws.pls.tab_lev') }, { v: 'mth', label: t('ws.pls.tab_mth') }, { v: 'derived', label: t('ws.pls.tab_derived') }, { v: 'bm', label: t('ws.pls.tab_bm') }]} />
      <div className="c4-body">
        {memo.pending.size ? <div className="c4-note" data-testid="f80-plan-wait" role="status" aria-busy="true">{t('ws.pls.plan_wait', { n: memo.pending.size })}</div> : null}
        {msg ? <div className="c4-note" data-testid="f80-msg" role="status">{msg}</div> : null}
        {tab === 'scn' ? (
          <>
            <Sec title={t('ws.pls.scn_title', { n: list.length })}>
              <div className="c4-row" style={{ flexWrap: 'wrap' }}>
                <input type="text" value={name} placeholder={t('ws.pls.new_name')} aria-label={t('ws.pls.new_name')} onChange={(e: any) => setName(e.target.value)} onKeyDown={(e: any) => { if (e.key === 'Enter') create(); }} data-testid="f80-name" />
                {list.length ? <select value={variantOf} onChange={(e: any) => setVariantOf(e.target.value)} aria-label={t('ws.pls.variant_of')} data-testid="f80-variant" {...api.tip(t('ws.pls.variant_tip'))}><option value="">{t('ws.pls.variant_none')}</option>{list.filter((s: any) => !s.variantOf).map((s: any) => <option key={s.id} value={s.id}>{t('ws.pls.variant_of_name', { name: s.name })}</option>)}</select> : null}
                <Btn kind="primary" onClick={create} data-testid="f80-new" {...api.tip(t('ws.pls.new_tip'))}>{t('ws.pls.new_btn')}</Btn>
                <label className="c4-field" {...api.tip(t('ws.opt.runtime_tip'))}>{t('ws.opt.runtime')} <input type="number" min="0.5" max="60" step="0.5" value={budget} onChange={(e: any) => setBudget(e.target.value)} style={{ width: 64 }} data-testid="f80-runtime" /></label>
                <Btn onClick={optimise} disabled={busy} aria-busy={busy} data-testid="f80-optimise" {...api.tip(t('ws.pls.opt_tip'))}>{t('ws.pls.opt_btn')}</Btn>
                {app.activeScenarioId && app._scenarioBase ? <Btn onClick={() => { app.restoreBase(); bump(); }} data-testid="f80-base" {...api.tip(t('ws.pls.base_tip'))}>{t('ws.pls.base_btn')}</Btn> : null}
                <Delivery primary test="f80-present" count={present.length} disabled={!present.length || !!memo.pending.size} make={()=>savedPlans(app,present,planOf)}/>
                <Btn disabled={!list.length} onClick={exportBook} data-testid="f80-book" {...api.tip(t('ws.pls.book_tip'))}>{t('ws.pls.book_btn', { n: bookList().rest.length + 1 })}</Btn>
              </div>
              <div className="c4-row">
                <label className="c4-field" {...api.tip(t('ws.pls.engine_tip'))}>{t('ws.pls.engine')} <select value={engine} onChange={(e: any) => { P.set('engine', e.target.value); bump(); }} data-testid="f80-engine">
                  <option value="airl">{t('ws.pls.engine_airl')}</option><option value="cpm">{t('ws.pls.engine_cpm')}</option>{hasSpider ? <option value="spider">{t('ws.pls.engine_spider')}</option> : null}
                </select></label>
                <label className="c4-field" {...api.tip(t('ws.pls.keepall_tip'))}><input type="checkbox" checked={keepAll} onChange={(e: any) => { P40.set('scenarioKeepAll', e.target.checked); bump(); }} data-testid="f80-keepall" /> {t('ws.pls.keepall')}</label>
                <label className="c4-field" {...api.tip(t('ws.pls.cap_tip'))}>{t('ws.pls.cap')} <input type="number" min={1} max={50} step={1} value={cap} disabled={keepAll} style={{ width: 56 }} onChange={(e: any) => { P40.set('backups', Math.max(1, Math.min(50, e.target.value | 0))); bump(); }} data-testid="f80-cap" /></label>
                {!keepAll && list.length >= cap ? <Chip kind="warn" testid="f80-cap-full">{t('ws.pls.cap_full', { n: cap })}</Chip> : null}
                {app.scenariosDropped > 0 ? <Chip kind="warn" testid="f80-dropped">{t('ws.pls.dropped', { n: app.scenariosDropped })}</Chip> : null}
              </div>
              {list.length ? (
                <table className="c4-tbl" data-testid="f80-list">
                  <thead><tr><th>{t('ws.pls.col_name')}</th><th>{t('ws.pls.col_parent')}</th><th>{t('ws.pls.col_creator')}</th><th>{t('ws.pls.col_date')}</th><th>{t('ws.pls.col_finish')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
                  <tbody>
                    {list.map((s: any) => (
                      <tr key={s.id} aria-selected={s.id === selId} data-testid={'f80-row-' + s.id}>
                        <td><button type="button" className="c4-btn" onClick={() => { setSelId(s.id); setChk({}); setMsg(''); }}>{s.name}</button>{app.activeScenarioId === s.id ? <Chip kind="good">{t('ws.pls.active')}</Chip> : null}{s.variant === 'weather' ? <Chip testid={'f80-wv-' + s.id}>{t('ws.pls.variant_chip', { name: nameOf(s.variantOf) })}</Chip> : null}</td>
                        <td>{s.parent ? nameOf(s.parent) : t('ws.pls.open_schedule')}</td>
                        <td>{s.creator === 'agent' ? t('ws.pls.creator_agent') : t('ws.pls.creator_user')}</td>
                        <td>{s.dataDate || when(s.createdAt)}</td>
                        <td>{solveRow(s.project).makespan} {unit}</td>
                        <td>
                          <Delivery test={'f80-present-'+s.id} disabled={!!memo.pending.size} make={()=>savedPlans(app,[s],planOf)}/>
                          <Btn onClick={() => app.restoreScenario(s.id)} data-testid={'f80-switch-' + s.id} {...api.tip(t('ws.pls.switch_tip'))}>{t('ws.pls.switch')}</Btn>
                          <label className="c4-check" {...api.tip(t('ws.pls.pin_tip'))}><input type="checkbox" checked={!!s.pinned} onChange={(e: any) => setField(s, 'pinned', e.target.checked)} data-testid={'f80-pin-' + s.id} />{t('ws.pls.pin')}</label>
                          <label className="c4-check"><input type="checkbox" checked={!!chk['c:' + s.id]} onChange={(e: any) => setChk((c: any) => ({ ...c, ['c:' + s.id]: e.target.checked }))} data-testid={'f80-cmp-' + s.id} />{t('ws.pls.compare')}</label>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <div className="c4-muted" data-testid="f80-none">{t('ws.pls.none')}</div>}
            </Sec>
            {list.length ? (
              <Sec title={t('ws.pls.viz_title', { unit })}>
                <div data-testid="f80-viz" role="list">
                  {viz.map((v: any) => {
                    const d: any = v.makespan - openRow.makespan, on: any = v.id === selId;
                    return (
                      <div role="listitem" key={v.id || 'open'}>
                        <button type="button" disabled={!v.id} aria-pressed={on} onClick={() => { setSelId(v.id); setChk({}); setMsg(''); }} data-testid={'f80-viz-' + (v.id || 'open')}
                          title={v.name + ' · ' + app.fmtDate(E.finishDayOf(v.res.makespan))} style={{ display: 'grid', gridTemplateColumns: '150px 1fr 200px', gap: 8, alignItems: 'center', width: '100%', padding: '3px 4px', border: 0, borderRadius: 4, background: on ? 'var(--card)' : 'transparent', color: 'inherit', font: 'inherit', textAlign: 'left', cursor: v.id ? 'pointer' : 'default' }}>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: v.id ? 400 : 700 }}>{v.name}</span>
                          <span style={{ height: 14, borderRadius: 3, background: 'var(--track)' }}><i style={{ display: 'block', height: '100%', borderRadius: 3, width: (100 * v.makespan / vizMax).toFixed(1) + '%', background: v.id ? tone(d) : '#4A4636' }} /></span>
                          <span className="c4-mono">{v.makespan} {unit} · {app.fmtDate(E.finishDayOf(v.res.makespan))}{v.id ? <b style={{ color: tone(d) }}> {d > 0 ? '+' : d < 0 ? '−' : '±'}{Math.abs(d)}</b> : null}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div className="c4-muted">{t('ws.pls.viz_note')}</div>
              </Sec>
            ) : null}
            {sel ? (
              <Sec title={t('ws.pls.review_title', { name: sel.name })} right={<Btn onClick={() => saveOpenInto(sel)} data-testid="f80-saveopen" {...api.tip(t('ws.pls.save_open_tip'))}>{t('ws.pls.save_open')}</Btn>}>
                <div className="c4-row" data-testid="f80-book-fields">
                  <label className="c4-field" {...api.tip(t('ws.pls.simop_tip'))}>{t('ws.pls.simop')} <input type="text" value={sel.simop || ''} onChange={(e: any) => setField(sel, 'simop', e.target.value)} placeholder={t('ws.pls.simop_ph')} data-testid="f80-simop" /></label>
                  <label className="c4-field" style={{ flex: 1 }} {...api.tip(t('ws.pls.note_tip'))}>{t('ws.pls.note')} <input type="text" style={{ width: '60%' }} value={sel.note || ''} onChange={(e: any) => setField(sel, 'note', e.target.value)} placeholder={sel.prompt || t('ws.pls.note_ph')} data-testid="f80-note" /></label>
                </div>
                {!sel.base ? <div className="c4-muted">{t('ws.pls.no_base')}</div> : !items.length ? <div className="c4-muted" data-testid="f80-noedits">{t('ws.pls.no_edits')}</div> : (
                  <>
                    <div className="c4-row">
                      <Btn kind="primary" disabled={!target || !picked.length} onClick={() => merge(picked)} data-testid="f80-accept" {...api.tip(t('ws.pls.accept_tip'))}>{t('ws.pls.accept_sel', { n: picked.length })}</Btn>
                      <Btn disabled={!target} onClick={() => merge(items.map((i: any) => i.key))} data-testid="f80-merge" {...api.tip(t('ws.pls.merge_tip'))}>{t('ws.pls.merge_all', { n: items.length })}</Btn>
                      {!target ? <span className="c4-muted" data-testid="f80-blocked">{t('ws.pls.merge_blocked')}</span> : null}
                    </div>
                    <table className="c4-tbl" data-testid="f80-review">
                      <tbody>
                        {groups.map((g: any) => (
                          <React.Fragment key={g.id}>
                            <tr><th colSpan={4}>{g.id} {g.name}</th></tr>
                            {g.items.map((i: any) => (
                              <tr key={i.key} data-testid={'f80-item-' + i.key}>
                                <td><input type="checkbox" aria-label={t('ws.pls.pick')} checked={!!chk[i.key]} onChange={(e: any) => setChk((c: any) => ({ ...c, [i.key]: e.target.checked }))} /></td>
                                <td>{t('ws.pls.k_' + i.kind)} {i.field}</td>
                                <td className="c4-mono">{i.before == null ? '' : String(i.before)} {'→'} {i.after == null ? '' : String(i.after)}</td>
                                <td><Btn onClick={() => undoItem(i.key)} data-testid={'f80-undo-' + i.key}>{t('ws.pls.undo_item')}</Btn></td>
                              </tr>
                            ))}
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
              </Sec>
            ) : null}
            {sel && sel.evaluation ? (
              <Sec title={t('ws.pls.eval_title', { run: sel.run })} right={<Btn onClick={() => softXer(sel)} data-testid="f80-xer" {...api.tip(t('ws.pls.xer_tip'))}>{t('ws.pls.xer_btn')}</Btn>}>
                <table className="c4-tbl" data-testid="f80-eval">
                  <thead><tr><th>{t('ws.pls.eval_item')}</th><th>{t('ws.pls.eval_before')}</th><th>{t('ws.pls.eval_after')}</th><th>{t('ws.pls.eval_change')}</th></tr></thead>
                  <tbody>{sel.evaluation.map((r: any) => <tr key={r.key}><td>{r.label}</td><td>{r.before}</td><td>{r.after}</td><td>{r.delta > 0 ? '+' : ''}{r.delta}</td></tr>)}</tbody>
                  {(() => { const x = evalTotal(sel.evaluation); return <tfoot><tr data-testid="f80-eval-total"><th>{t('ws.opt.total')}</th><th>{x.before}</th><th>{x.after}</th><th>{sgn(x.delta)}</th></tr></tfoot>; })()}
                </table>
                <ul data-testid="f80-caveats">{(sel.caveats || []).map((c: any, i: any) => <li key={i}>{c}</li>)}</ul>
              </Sec>
            ) : null}
            {rows.length > 1 ? (
              <Sec title={t('ws.pls.compare_title')}>
                <table className="c4-tbl" data-testid="f80-compare">
                  <thead><tr><th>{t('ws.pls.col_name')}</th><th>{t('ws.pls.col_finish')}</th><th>{t('ws.pls.col_delta')}</th><th>{t('ws.pls.col_cost')}</th><th>{t('ws.pls.col_ev')}</th><th>{t('ws.pls.col_dv')}</th><th>{t('ws.pls.col_ptarget')}</th><th>{t('ws.pls.col_buffer')}</th></tr></thead>
                  <tbody>{rows.map((r: any, i: any) => {
                    const sv: any = scoreVbp(cmpList[i].project, i ? 'sc' : 'open'), sv0: any = scoreVbp(cmpList[0].project, 'open');
                    return <tr key={i}><td>{r.name}</td><td>{r.finish} {unit}</td><td>{i ? (r.delta > 0 ? '+' : r.delta < 0 ? '−' : '') + Math.abs(r.delta) : ''}</td><td>{r.cost == null ? '—' : fmtMoney(r.cost)}</td><td>{fmtMoney(sv.dist.expectedV)}</td><td>{i ? fmtSignedMoney(sv.dist.expectedV - sv0.dist.expectedV) : '—'}</td><td>{sv.dist.pTarget + '%'}</td><td>{sv.dist.bufferConsumedPct + '%'}</td></tr>;
                  })}</tbody>
                </table>
              </Sec>
            ) : null}
            {vbpRows.length >= 2 ? (() => {
              const defBase: any = ticked.length === 2 ? ticked[0].id : 'open';
              const defAlt: any = ticked.length === 2 ? ticked[1].id : (sel ? sel.id : vbpRows[1].id);
              const baseRow: any = vbpRows.find((x: any) => x.id === whyPair.base) || vbpRows.find((x: any) => x.id === defBase) || vbpRows[0];
              const altRow: any = vbpRows.find((x: any) => x.id === whyPair.alt && x.id !== baseRow.id) || vbpRows.find((x: any) => x.id === defAlt && x.id !== baseRow.id) || vbpRows.find((x: any) => x.id !== baseRow.id) || vbpRows[1];
              const wf: any = diffProjectValue(baseRow.eval, altRow.eval);
              const wfMax: any = Math.max(1, ...wf.bars.map((b: any) => Math.abs(b.delta)));
              const drivers: any = attributeValueDelta(baseRow.project, baseRow.plan, altRow.plan, vbpAnchor || {});
              return (
                <Sec title={t('ws.pls.vbp_title', { n: vbpRows.length })} right={<Btn onClick={() => setWfOpen((o: any) => !o)} aria-expanded={wfOpen} data-testid="f80-waterfall-toggle">{t(wfOpen ? 'ws.pls.wf_hide' : 'ws.pls.wf_show')}</Btn>}>
                  <div data-testid="f80-value-studio" data-screen="S02" data-feature="SDV15">
                    <table className="c4-tbl" data-testid="f80-value-table">
                      <thead><tr><th>{t('ws.pls.col_name')}</th><th>{t('ws.pls.col_finish')}</th><th>{t('ws.pls.col_ev')}</th><th>{t('ws.pls.col_dv')}</th><th>{t('ws.pls.col_ptarget')}</th><th>{t('ws.pls.col_buffer')}</th></tr></thead>
                      <tbody>{vbpRows.map((vr: any, idx: any) => (
                        <tr key={vr.id} data-testid={'f80-vbp-row-' + vr.id}>
                          <td>{vr.name}</td>
                          <td>{vr.finish} {unit}</td>
                          <td className="c4-mono">{fmtMoney(vr.dist.expectedV)}</td>
                          <td className="c4-mono">{idx === 0 ? '—' : fmtSignedMoney(vr.dist.expectedV - vbpRows[0].dist.expectedV)}</td>
                          <td className="c4-mono">{vr.dist.pTarget + '%'}</td>
                          <td className="c4-mono">{vr.dist.bufferConsumedPct + '%'}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                    <div className="c4-row" style={{ flexWrap: 'wrap', marginTop: 8 }}>
                      <label className="c4-field">{t('ws.pls.why_base')} <select value={baseRow.id} onChange={(e: any) => setWhyPair((p: any) => ({ ...p, base: e.target.value }))} data-testid="f80-why-base">{vbpRows.map((vr: any) => <option key={vr.id} value={vr.id}>{vr.name}</option>)}</select></label>
                      <label className="c4-field">{t('ws.pls.why_alt')} <select value={altRow.id} onChange={(e: any) => setWhyPair((p: any) => ({ ...p, alt: e.target.value }))} data-testid="f80-why-alt">{vbpRows.filter((vr: any) => vr.id !== baseRow.id).map((vr: any) => <option key={vr.id} value={vr.id}>{vr.name}</option>)}</select></label>
                    </div>
                    {wfOpen ? (
                      <div data-testid="f80-value-waterfall" style={{ marginTop: 8 }}>
                        <div className="c4-note">{t('ws.pls.wf_head', { a: baseRow.name, b: altRow.name, dv: fmtSignedMoney(wf.deltaV) })}</div>
                        {wf.bars.map((bar: any) => (
                          <div key={bar.key} data-testid={'f80-wf-bar-' + bar.key} style={{ display: 'grid', gridTemplateColumns: '180px 1fr 96px', gap: 8, alignItems: 'center', padding: '2px 0' }}>
                            <span>{t('ws.pls.wf_' + bar.key)}</span>
                            <span style={{ height: 10, borderRadius: 3, background: 'var(--track)', overflow: 'hidden' }}>
                              <i style={{ display: 'block', height: '100%', width: (100 * Math.abs(bar.delta) / wfMax).toFixed(1) + '%', background: bar.delta > 0 ? 'var(--good-ink)' : bar.delta < 0 ? 'var(--bad-ink)' : 'var(--muted)' }} />
                            </span>
                            <span className="c4-mono" style={{ textAlign: 'right' }}>{fmtSignedMoney(bar.delta)}</span>
                          </div>
                        ))}
                        <div className="c4-muted">{t('ws.pls.wf_reconciled', { base: fmtMoney(wf.baseV), sum: fmtSignedMoney(wf.sumBars), alt: fmtMoney(wf.altV) })}</div>
                      </div>
                    ) : null}
                    <div data-testid="f80-why-dv" data-feature="SDV17" style={{ marginTop: 10 }}>
                      <b>{t('ws.pls.why_title')}</b>
                      {drivers.length ? (
                        <table className="c4-tbl" data-testid="f80-why-table">
                          <thead><tr><th>{t('ws.pls.why_col_act')}</th><th>{t('ws.pls.why_col_ddrag')}</th><th>{t('ws.pls.why_col_dci')}</th><th>{t('ws.pls.why_col_dpdrag')}</th><th>{t('ws.pls.why_col_dv')}</th></tr></thead>
                          <tbody>{drivers.map((dr: any) => (
                            <tr key={dr.id} data-testid={'f80-why-row-' + dr.id}>
                              <td>{dr.id} {dr.name}</td>
                              <td className="c4-mono">{sgn(dr.deltaDragWd)}</td>
                              <td className="c4-mono">{sgn(dr.deltaCi)}</td>
                              <td className="c4-mono">{sgn(dr.deltaPDragWd)}</td>
                              <td className="c4-mono">{fmtSignedMoney(dr.deltaV)}</td>
                            </tr>
                          ))}</tbody>
                        </table>
                      ) : <div className="c4-muted">{t('ws.pls.why_empty')}</div>}
                    </div>
                  </div>
                </Sec>
              );
            })() : null}
            {two ? (
              <Sec title={t('ws.pls.two_title', { a: pair[0].name, b: pair[1].name })}>
                <PairTimeline key={JSON.stringify(pair.map((s: any) =>s.id))} pair={pair} plans={r2} start={app.state.startDate}/>
                <table className="c4-tbl" data-testid="f80-two-kpi">
                  <thead><tr><th>{t('ws.pls.eval_item')}</th><th>{pair[0].name}</th><th>{pair[1].name}</th><th>{t('ws.pls.eval_change')}</th></tr></thead>
                  <tbody>{two.kpi.map((k: any) => <tr key={k.key} data-testid={'f80-two-' + k.key}><td>{t('ws.pls.kpi_' + k.key)}</td><td>{k.a == null ? '—' : Math.round(k.a * 100) / 100}</td><td>{k.b == null ? '—' : Math.round(k.b * 100) / 100}</td><td>{sgn(k.delta)}</td></tr>)}</tbody>
                </table>
                <div className="c4-row" style={{ flexWrap: 'wrap' }} data-testid="f80-guards"><Chip kind={guards.pass ? 'good' : 'bad'}>{t(guards.pass ? 'ws.opt.guards_pass' : 'ws.opt.guards_fail')}</Chip>{sel && sel.run ? <span className="c4-muted">{sel.run}</span> : null}
                  <span>{t('ws.opt.g_finish', { n: sgn(guards.finish) })}</span><span>{t('ws.opt.g_edits', { n: guards.edits })}</span><span>{t('ws.opt.g_links', { n: guards.linksAdded })}</span></div>
                <table className="c4-tbl" data-testid="f80-measures"><tbody>{more.map((m: any) => <tr key={m.key} data-testid={'f80-m-' + m.key}><td>{t('ws.opt.m_' + m.key)}</td><td>{m.a == null ? '—' : m.a}</td><td>{m.b == null ? '—' : m.b}</td><td>{sgn(m.delta)}</td></tr>)}</tbody></table>
                {crows.length ? <table className="c4-tbl" data-testid="f80-crit-rows"><thead><tr><th>{t('ws.opt.crit_title', { n: crows.length })}</th><th>{pair[0].name}</th><th>{pair[1].name}</th></tr></thead>
                  <tbody>{crows.slice(0, 40).map((r: any) => <tr key={r.id}><td>{r.id} {r.name}</td><td>{crShow(r.a)}</td><td>{crShow(r.b)}</td></tr>)}</tbody></table> : null}
                <div className="c4-note" data-testid="f80-two-crit">{t('ws.pls.crit_diff', { gained: two.critical.gained.join(', ') || '—', lost: two.critical.lost.join(', ') || '—', kept: two.critical.kept.length })}</div>
                {two.shifts.length ? (() => { // the largest finish movers as bars either side of zero; a bar opens the activity in the Gantt
                  const top: any = [...two.shifts].sort((x: any, y: any) => Math.abs(y.finish) - Math.abs(x.finish)).slice(0, 12), m: any = Math.max(1, ...top.map((x: any) => Math.abs(x.finish)));
                  return (
                    <div data-testid="f80-two-chart" role="list" style={{ margin: '6px 0' }}>
                      {top.map((x: any) => (
                        <div role="listitem" key={x.id}>
                          <button type="button" onClick={() => showInGantt(api, [x.id])} title={t('ws.pls.viz_open', { id: x.id })} data-testid={'f80-mv-' + x.id}
                            style={{ display: 'grid', gridTemplateColumns: '210px 1fr 48px', gap: 8, alignItems: 'center', width: '100%', padding: '2px 4px', border: 0, background: 'transparent', color: 'inherit', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.id} {x.name}</span>
                            <span style={{ position: 'relative', height: 12, borderLeft: '1px solid var(--line)', borderRight: '1px solid var(--line)' }}>
                              <i style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: 'var(--dim)' }} />
                              <i style={{ position: 'absolute', top: 1, bottom: 1, borderRadius: 2, background: tone(x.finish), width: (50 * Math.abs(x.finish) / m).toFixed(1) + '%', ...(x.finish < 0 ? { right: '50%' } : { left: '50%' }) }} />
                            </span>
                            <span className="c4-mono" style={{ color: tone(x.finish), textAlign: 'right' }}>{sgn(x.finish)}</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  );
                })() : null}
                {two.shifts.length ? (
                  <table className="c4-tbl" data-testid="f80-two-shifts">
                    <thead><tr><th>{t('ws.pls.shift_act', { n: two.shifts.length })}</th><th>{t('ws.pls.shift_start')}</th><th>{t('ws.pls.shift_finish')}</th></tr></thead>
                    <tbody>{two.shifts.slice(0, 200).map((x: any) => <tr key={x.id}><td>{x.id} {x.name}</td><td>{sgn(x.start)}</td><td>{sgn(x.finish)}</td></tr>)}</tbody>
                  </table>
                ) : <div className="c4-muted" data-testid="f80-two-none">{t('ws.pls.shift_none')}</div>}
              </Sec>
            ) : null}
          </>
        ) : null}
        {tab === 'lev' ? (
          <Sec title={t('ws.pls.lev_title')} right={<Btn kind="primary" onClick={saveLevers} data-testid="f80-lev-save">{t('ws.pls.lev_save')}</Btn>}>
            <div className="c4-muted">{t('ws.pls.lev_note')}</div>
            {LEVER_KINDS.map((k: any) => (
              <label key={k} className="c4-field" style={{ display: 'block', marginTop: 8 }}>{t('ws.pls.lev_' + k)} <Chip testid={'f80-lev-n-' + k}>{levers[k].length ? levers[k].length : t('ws.pls.lev_any')}</Chip>
                <input type="text" style={{ display: 'block', width: '100%' }} value={levText(k)} placeholder={t('ws.pls.lev_ph_' + k)} onChange={(e: any) => setLev({ ...(lev || {}), [k]: e.target.value })} data-testid={'f80-lev-' + k} />
              </label>
            ))}
            <label className="c4-field" style={{ display: 'block', marginTop: 8 }}>{t('ws.pls.lev_exclusion')} <Chip testid="f80-lev-n-exclusion">{excl.length}</Chip>
              <input type="text" style={{ display: 'block', width: '100%' }} value={exText} placeholder="A14, A15; A20, A21" onChange={(e: any) => setLev({ ...(lev || {}), exclusion: e.target.value })} data-testid="f80-lev-exclusion" />
            </label>
          </Sec>
        ) : null}
        {tab === 'mth' ? <F80Methods api={api} live={live} setMsg={setMsg} onScenario={methodScenario} /> : null}
        {tab === 'derived' ? (
          <Sec title={t('ws.pls.derived_title', { src: nameOf(srcKey === 'open' ? null : srcKey) })}>
            {!srcProj ? <div className="c4-muted">{t('ws.pls.derived_src_gone')}</div> : !derived.length ? <div className="c4-muted" data-testid="f80-dnone">{t('ws.pls.derived_none')}</div> : (
              <table className="c4-tbl" data-testid="f80-derived">
                <thead><tr><th>{t('ws.pls.col_name')}</th><th>{t('ws.pls.col_date')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
                <tbody>{derived.map((d: any) => <tr key={d.id}><td>{d.name}</td><td>{when(d.producedAt)}</td><td><Chip kind={d.outdated ? 'warn' : 'good'} testid={'f80-dv-' + d.id}>{d.outdated ? t('ws.pls.outdated') : t('ws.pls.current')}</Chip></td></tr>)}</tbody>
              </table>
            )}
            <div className="c4-muted">{t('ws.pls.derived_note')}</div>
          </Sec>
        ) : null}
        {tab === 'bm' ? (
          <Sec title={t('ws.pls.bm_title', { n: bms.length })}>
            <div className="c4-row">
              <input type="text" value={bmName} placeholder={t('ws.pls.bm_name')} aria-label={t('ws.pls.bm_name')} onChange={(e: any) => setBmName(e.target.value)} onKeyDown={(e: any) => { if (e.key === 'Enter') addBm(); }} data-testid="f80-bmname" />
              <Btn kind="primary" onClick={addBm} data-testid="f80-bmadd" {...api.tip(t('ws.pls.bm_tip'))}>{t('ws.pls.bm_save')}</Btn>
            </div>
            {bms.length ? (
              <table className="c4-tbl" data-testid="f80-bms">
                <tbody>{bms.map((b: any) => (
                  <tr key={b.id}><td>{b.name}</td><td className="c4-mono">{b.view.tab || ''}{b.view.scenario ? ' · ' + nameOf(b.view.scenario) : ''}</td>
                    <td><Btn onClick={() => app.viewUrlApply(b.view)} data-testid={'f80-bmopen-' + b.id}>{t('ws.pls.bm_open')}</Btn><Btn onClick={() => copyLink(b.view)}>{t('ws.pls.bm_copy')}</Btn><Btn onClick={() => { const n = removeBookmark(bms, b.id); setBms(n); saveBookmarks(n); }}>{t('ws.pls.bm_delete')}</Btn></td></tr>
                ))}</tbody>
              </table>
            ) : <div className="c4-muted" data-testid="f80-bmnone">{t('ws.pls.bm_none')}</div>}
          </Sec>
        ) : null}
      </div>
    </div>
  );
}
