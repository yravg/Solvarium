// Scenario optimisation around the trusted engine (OPT-005..010, ENG-021, ENG-023, RPL-001, SCN-003, CMP-001). engine.js / arcl.js are not
// changed: this module decides what a run may touch (levers), searches, and turns the result into a scenario the planner accepts. Pure, no DOM.
//
//   applyLevers(project, state, cfg)       one point of the lever space as a project: activity modes, scaled resources, relaxed soft links
//   leverAnnealer(project, cfg, hooks)     simulated annealing over lever moves, each priced by the sequence annealer over topological orders;
//                                          anytime (hooks.report), stops at hooks.deadline (wall clock), cfg.maxEvals or hooks.cancelled()
//   levelledLinks(project, res, run)       the levelled sequence as soft FS links: the CPM of the result is the levelled plan
//   optimiseScenario(project, o, hooks)    one run -> { run, scenario, changes, shifts, evaluation, caveats, stats, report }
//   markSoftXer(xer, project)              the XER relationships of soft links carry `comments` = "SOFT <run>" (ordinary P6 relationships)
//   restart(project, o) / parallelRestarts(project, o, spawn)   seeded restarts on workers; the pick does not depend on the worker count
//   promptScenarios(project, message, solve, cost, intentOpts?)  several what-ifs from one prompt ("A vs B; C") with the comparison rows and table
//   compareTwo(a, b, solve)                activity date shifts, critical path difference, KPI difference (finish, cost, effort)
//
// cfg (never project facts in code): modes { actId: [{ dur, req?, cost? }] }, scale { resId: { max, perUnitDay } }, levers (optSoft.normalizeLevers),
// plus the skillEngines.priceSchedule money terms. A mode / a resource is a lever only when the levers allow it; a link only when listed.
import * as E from '../../engine/engine.js';
import { airlOptimize, sequenceAnnealer, priceSchedule, caveatsFor } from './skillEngines.ts';
import { leverAllows, addLinks, writeSoftLogic, resolveExclusion } from './optSoft.ts';
import { changeSet } from './scenarioOps.ts';
import { loeHold, reserveLOE, loeLoading } from './loeLoading.ts';
import { resolveEditIntent, applyEdits, compareCriticalPath, resolveGenerativeIntent } from '../../agent/agent.ts';
import { applyIntent, enforceSpace, whatIfRows, whatIfTable } from './generative.ts';
import { WANTS_GENERATIVE } from './generativeGate.ts';
import { markSoftLinks } from '../../io/xer.js';

const r2 = (x: number) => Math.round(x * 100) / 100;
export const noLevers = (): { mode: Record<string, any>; scale: Record<string, any>; relaxed: any[] } => ({ mode: {}, scale: {}, relaxed: [] });

export function applyLevers(project: any, st: any, cfg: any = {}) {
  const relaxed = new Set(st.relaxed || []);
  return {
    ...project,
    resources: project.resources.map((r: any) => (st.scale[r.id] ? { ...r, cap: r.cap + st.scale[r.id] } : r)),
    activities: project.activities.map((a: any) => {
      const m = st.mode[a.id] ? cfg.modes[a.id][st.mode[a.id] - 1] : null;
      const preds = relaxed.size ? a.preds.filter((l: any) => !relaxed.has(l.id + '>' + a.id)) : a.preds;
      return m || preds.length !== a.preds.length ? { ...a, ...(m ? { dur: m.dur, req: m.req || a.req } : {}), preds } : a;
    }),
  };
}

// What the levers cost on top of the priced schedule: the chosen modes and the added resource units over the whole plan.
const leverCost = (st: any, cfg: any, makespanWd: number) =>
  Object.entries<any>(st.mode).reduce((s, [id, k]) => s + (k ? cfg.modes[id][k - 1].cost || 0 : 0), 0)
  + Object.entries<any>(st.scale).reduce((s, [id, n]) => s + n * (cfg.scale[id].perUnitDay || 0) * makespanWd, 0);

export function leverAnnealer(project: any, cfg: any = {}, hooks: any = {}) {
  const seed = cfg.seed ?? 12, rnd = E.mulberry32(seed), levers = cfg.levers || null;
  const acts = new Set(project.activities.map((a: any) => a.id)), ress = new Set(project.resources.map((r: any) => r.id));
  const moves = [
    ...Object.keys(cfg.modes || {}).filter(id => acts.has(id) && leverAllows(levers, 'modeChange', id)).map(id => ({ kind: 'mode', id, n: cfg.modes[id].length + 1 })),
    ...Object.keys(cfg.scale || {}).filter(id => ress.has(id) && leverAllows(levers, 'scaleResources', id)).map(id => ({ kind: 'scale', id, n: (cfg.scale[id].max | 0) + 1 })),
    ...((levers && levers.softLinks) || []).map((id: any) => ({ kind: 'soft', id, n: 2 })),
  ].filter(m => m.n > 1);
  const stats = { evals: 0, improvements: 0, seedOnly: false, leverMoves: moves.length };
  const t0 = Date.now(), span = hooks.deadline != null ? Math.max(1, hooks.deadline - t0) : 1;
  const inner = Math.max(20, cfg.innerEvals || (moves.length ? 2 * project.activities.length : cfg.maxEvals || 1e9));
  const stop = () => (hooks.deadline != null && Date.now() >= hooks.deadline ? 'budget' : cfg.maxEvals && stats.evals >= cfg.maxEvals ? 'evals' : hooks.cancelled && hooks.cancelled() ? 'budget' : null);
  let k = 0;
  const price = (st: any, startOrder: any) => {
    const variant = applyLevers(project, st, cfg);
    const left = cfg.maxEvals ? Math.max(1, cfg.maxEvals - stats.evals) : inner;
    const r = sequenceAnnealer(variant, { runningCostPerDay: 1, ...cfg, seed: seed + k++, maxEvals: Math.min(inner, left), startOrder }, { deadline: hooks.deadline, cancelled: hooks.cancelled });
    stats.evals += r.stats.evals;
    return { st, variant, order: r.order, makespanWd: r.changeSet.makespanWd, score: r.breakdown.total + leverCost(st, cfg, r.changeSet.makespanWd) };
  };
  let cur = price(noLevers(), null), best = cur, why: any;
  const out = (w: any) => ({ engine: 'lever_annealer', ok: true, state: best.st, project: best.variant, order: best.order.slice(), makespanWd: best.makespanWd, score: r2(best.score), stats, why: w, caveats: caveatsFor(stats, project, w) });
  if (hooks.report) hooks.report(out('budget'));
  const T0 = Math.max(1, Math.abs(cur.score) * 0.02);
  while (moves.length && !(why = stop())) {
    const m = moves[Math.floor(rnd() * moves.length)], st = { mode: { ...cur.st.mode }, scale: { ...cur.st.scale }, relaxed: cur.st.relaxed.slice() };
    if (m.kind === 'soft') st.relaxed = st.relaxed.includes(m.id) ? st.relaxed.filter((x: any) => x !== m.id) : [...st.relaxed, m.id];
    else { const bag = m.kind === 'mode' ? st.mode : st.scale, now = bag[m.id] || 0; bag[m.id] = (now + 1 + Math.floor(rnd() * (m.n - 1))) % m.n; } // any other value of this lever
    const cand = price(st, cur.order);
    const frac = cfg.maxEvals ? stats.evals / cfg.maxEvals : (Date.now() - t0) / span, T = T0 * Math.max(0.001, 1 - frac);
    if (cand.score <= cur.score || rnd() < Math.exp((cur.score - cand.score) / T)) cur = cand;
    if (cand.score < best.score - 1e-9) { best = cand; stats.improvements++; if (hooks.report) hooks.report(out('budget')); }
  }
  stats.seedOnly = stats.improvements === 0;
  return out(why || (cfg.maxEvals ? 'evals' : 'budget'));
}

// ponytail: one CPM solve per link added (O(n) solves on a heavily levelled plan); a single forward pass that keeps its own early dates is the
// upgrade when schedules of several thousand activities are optimised this way.
export function levelledLinks(project: any, res: any, run: any) {
  const acts = project.activities.slice().sort((a: any, b: any) => res.S[a.id] - res.S[b.id] || (a.id < b.id ? -1 : 1));
  const shares = (a: any, b: any) => Object.keys(a.req || {}).some(r => a.req[r] > 0 && (b.req || {})[r] > 0);
  let p = project, cpm = E.solveCPM(p); const links: any[] = [];
  for (const a of acts) {
    if (!cpm.ok || cpm.EF[a.id] >= res.F[a.id]) continue; // the logic already puts it there
    const held = acts.filter((b: any) => b.id !== a.id && b.dur > 0 && res.F[b.id] <= res.S[a.id] && shares(a, b)).sort((x: any, y: any) => res.F[y.id] - res.F[x.id] || (x.id < y.id ? -1 : 1));
    for (const b of held) {
      // not sequenceLinks: a path that exists through an SS link or a lead does not hold the start, so the FS link is still needed
      const l = { from: b.id, to: a.id, type: 'FS', lag: 0, soft: true, run }, q = addLinks(p, [l]), c = E.solveCPM(q);
      if (!c.ok) continue; // would close a loop
      links.push(l); p = q; cpm = c;
      break; // the latest finisher gives the strongest bound: an earlier one cannot add to it
    }
  }
  return links;
}

// Cost breakdown table of a run: what the plan costs before (the levelled plan of the LST rule) and after.
export function evaluation(project: any, before: any, variant: any, after: any, cfg: any = {}) {
  const cb = E.computeCosts(project, before), ca = E.computeCosts(variant, after);
  const pb = priceSchedule(project, before, cfg).items, pa = priceSchedule(variant, after, cfg).items;
  const rows = [
    { key: 'finish', label: 'Finish (working days)', before: before.makespanWd, after: after.makespanWd },
    { key: 'time', label: 'Time cost', before: r2(cb.timeCost), after: r2(ca.timeCost) },
    { key: 'idle', label: 'Idle resource cost', before: r2(cb.idleCost), after: r2(ca.idleCost) },
    { key: 'penalty', label: 'Delay penalty', before: r2(cb.penalty), after: r2(ca.penalty) },
    ...[...new Set([...pb, ...pa].map((i: any) => i.key))].map(k => { const x = pb.find((i: any) => i.key === k), y = pa.find((i: any) => i.key === k); return { key: k, label: (x || y)!.label, before: x ? x.amount : 0, after: y ? y.amount : 0 }; }),
  ].map(r => ({ ...r, delta: r2(r.after - r.before) }));
  const money = rows.filter(r => r.key !== 'finish');
  return { rows, total: { before: r2(money.reduce((s, r) => s + r.before, 0)), after: r2(money.reduce((s, r) => s + r.after, 0)) } };
}

export function optimiseScenario(project: any, o: any = {}, hooks: any = {}) {
  const run = o.run || 'opt-' + Date.now().toString(36);
  const clean = writeSoftLogic(project, [], run); // the soft links of an earlier run go first: a re-run replaces them, never stacks
  const solve = (p: any) => E.solveCPM(p);
  const excl = o.exclusion && o.exclusion.length ? resolveExclusion(clean, o.exclusion, solve, run) : { project: clean, links: [], violations: [] };
  const cfg = { ...(o.cfg || {}), seed: o.seed ?? 12, maxEvals: o.maxEvals, levers: o.levers };
  const h = { ...hooks, deadline: o.budgetMs != null ? Date.now() + o.budgetMs : hooks.deadline };
  // resource-loaded LOE (ENG-017): the search levels against the capacity the LOE demand leaves free; the scenario keeps the real capacity
  const lv = reserveLOE(excl.project, loeHold(excl.project, solve(excl.project))), held = reserveLOE(clean, lv.reserved).project;
  const r: any = o.engine === 'anneal' ? leverAnnealer(lv.project, cfg, h) : airlOptimize(lv.project, cfg, h);
  const variant = r.project || lv.project, res: any = E.airl(variant, r.order);
  const links = levelledLinks(variant, res, run);
  const plain = applyLevers(clean, r.state || noLevers(), cfg); // the levers on the project without any soft link
  const scenarioProject = writeSoftLogic(plain, [...excl.links, ...links], run);
  const before = E.airl(held, E.makeOrder(held, 'LST'));
  const cpm0 = solve(clean);
  const shifts = project.activities.filter((a: any) => res.S[a.id] !== cpm0.ES[a.id]).map((a: any) => ({ id: a.id, name: a.name, before: cpm0.ES[a.id], after: res.S[a.id] }));
  const ev = evaluation(clean, before, variant, res, cfg);
  const loeOver = Object.keys(lv.reserved).length || lv.full.length ? loeLoading(plain, res).overloads.map((v: any) => v.res) : [];
  const caveats = [...r.caveats,
    ...(Object.keys(lv.reserved).length ? ['Level-of-effort demand held back from the levelling for the whole plan: ' + Object.entries(lv.reserved).map(([k, v]) => k + ' ' + v).join(', ') + '.'] : []),
    ...[...new Set(loeOver)].map(k => 'With the level-of-effort demand the plan passes the capacity of ' + k + '.'),
    ...excl.violations.map((v: any) => `Exclusion group ${v.group || '(unnamed)'}: ${v.a} and ${v.b} still overlap; the logic forbids every order.`)];
  const out = { run, engine: r.engine, order: r.order, res, state: r.state || noLevers(), stats: r.stats, changes: changeSet(project, scenarioProject), shifts, evaluation: ev, caveats,
    scenario: { name: o.name || 'Optimised ' + run, project: scenarioProject, order: r.order, creator: o.creator || 'agent', run } };
  return { ...out, report: optReport(out) };
}

// What the agent posts in chat after a run (OPT-010): the result, the cost table and the caveats.
export function optReport(x: any) {
  const f = x.evaluation.rows[0];
  return [
    `Optimisation ${x.run}: finish ${f.before} -> ${f.after} working days (${f.delta > 0 ? '+' : ''}${f.delta}) after ${x.stats.evals} candidates, ${x.changes.length} changes, as scenario "${x.scenario.name}".`,
    '', '| Item | Before | After | Change |', '|---|---|---|---|',
    ...x.evaluation.rows.map((r: any) => `| ${r.label} | ${r.before} | ${r.after} | ${r.delta} |`),
    '', 'Reading the run, caveats:', ...x.caveats.map((c: any) => '- ' + c),
  ].join('\n');
}

// The chat "optimize" request (state/agent.js): runs the app's own live search, then posts the result with its caveats in the chat.
// ponytail: polls the search phase every 250 ms (a search paused for good is polled until the page closes); a completion callback of
// completeSearch is the upgrade when the entry chunk has room for it.
export function chatOptimise(app: any, iters?: any, wait: any = (f: any) => setTimeout(f, 250)) {
  const before = app.span(app.curSchedule()), prev = app.state.tweaks || {};
  const go = () => {
    app.runOptimize();
    const opt = app._opt;
    if (opt) opt.session = (app.state.agent && app.state.agent.sessionId) || null; // home-hub SES-007: the rail's Background tasks of this Skedy session
    const poll = () => {
      if (app._opt !== opt) return; // another run took over: it reports itself
      if (app.state.anim.phase === 'searching') return wait(poll);
      if (iters) app.setState({ tweaks: prev }); // only this run uses N
      const evals = opt.iter || 0, after = app.span(app.leveled), u = app.unit();
      const caveats = caveatsFor({ evals, seedOnly: after === before } as any, app.project, opt && opt.zeroDemand ? 'optimal' : 'evals').slice(0, -1); // the last one is about priced configs
      app.agentPush({ role: 'agent', mode: 'rules', chips: [], text: [`Optimisation finished: ${before} -> ${after} ${u} after ${evals} candidates. The best schedule is applied; Undo restores the plan before.`, '', 'Reading the run, caveats:', ...caveats.map((c: any) => '- ' + c)].join('\n') });
    };
    wait(poll);
  };
  if (iters) app.setState({ tweaks: { ...prev, saIterations: iters } }, go); else go();
}

// one implementation in io/xer.js (FEAT-23): the header Export XER marks soft links the same way
export function markSoftXer(xer: any, project: any) { return markSoftLinks(xer, project); }

// ---- parallel restarts (ENG-023): one seeded run per restart, the best score wins, ties to the lowest seed.
export function restart(project: any, o: any = {}) {
  const cfg = { ...(o.cfg || {}), seed: o.seed ?? 12, maxEvals: o.maxEvals, levers: o.levers }, h = { deadline: o.budgetMs != null ? Date.now() + o.budgetMs : undefined };
  const r: any = o.engine === 'anneal' ? leverAnnealer(project, cfg, h) : airlOptimize(project, cfg, h);
  return { seed: cfg.seed, score: r.score ?? r.changeSet.makespanWd, order: r.order, state: r.state || noLevers(), evals: r.stats.evals };
}
const browserWorker = () => { try { return typeof Worker === 'undefined' ? null : new Worker(new URL('./optRun.worker.ts', import.meta.url), { type: 'module' }); } catch { return null; } };
export async function parallelRestarts(project: any, o: any = {}, spawn: any = browserWorker) {
  const seeds = Array.from({ length: Math.max(1, o.restarts || 4) }, (_, i) => (o.seed ?? 12) + i);
  const one = (seed: number) => new Promise<any>((resolve) => {
    const w = spawn(), local = () => resolve(restart(project, { ...o, seed }));
    if (!w) return local();
    w.onmessage = (e: any) => { w.terminate(); resolve(e.data); };
    w.onerror = () => { w.terminate(); local(); };
    w.postMessage({ project, o: { ...o, seed } });
  });
  const results: any[] = new Array(seeds.length); let next = 0;
  const lane = async () => { while (next < seeds.length) { const i = next++; results[i] = await one(seeds[i]); } };
  await Promise.all(Array.from({ length: Math.min(seeds.length, Math.max(1, o.workers || 4)) }, lane));
  return { best: results.reduce((b, r) => (r.score < b.score || (r.score === b.score && r.seed < b.seed) ? r : b)), results };
}

// ---- several what-ifs from one prompt (SCN-003): "add 10% to #Piling vs add 30% to #Piling; delay #Roof by 5 days"
// GEN-014: a part may also be a generative what-if (another vessel, a sequence, a method, downtime): resolveGenerativeIntent -> applyIntent. The generative
// parser is asked first on generative wording (WANTS_GENERATIVE) so "30% monsoon downtime for the HLV" is a downtime what-if, never a 5-day delay on the
// first number the edit parser finds; a part that neither parser accepts says why (the edit parser's warning, the generative question).
export function promptScenarios(project: any, message: any, solve: any, cost: any = null, intentOpts: any = {}) { // intentOpts.solve: the plan the SIMOPS check of a what-if reads (generative.applyIntent / enforceSpace)
  const parts = String(message || '').replace(/^\s*(?:compare|what\s+if|bagaimana\s+(?:jika|kalau))\s*:?\s*/i, '').split(/\s+(?:vs\.?|versus|lawan)\s+|\s*;\s*/i).map(s => s.trim()).filter(Boolean);
  const scenarios: any[] = [], skipped: any[] = [];
  for (const prompt of parts) {
    const gen = WANTS_GENERATIVE.test(prompt) ? resolveGenerativeIntent(project, prompt) : null;
    const r: any = gen ? { ok: false, kind: 'unknown' } : (resolveEditIntent as any)(project, prompt);
    if (r.ok) { const x = enforceSpace(project, { ok: true, project: { ...project, ...applyEdits(project, r.proposal.edits) }, changeSet: [] }, intentOpts.solve); scenarios.push({ name: prompt.slice(0, 60), prompt, edits: r.proposal.edits, project: x.project, space: x.space }); continue; } // FEAT-02: a plain edit keeps the SIMOPS groups too
    const g: any = gen || resolveGenerativeIntent(project, prompt); // an edit verb with no scope ("30% downtime for the HLV" reads as a delay) may still be a generative what-if
    if (g && g.kind !== 'clarify' && g.kind !== 'generate' && g.kind !== 'save_top') {
      const x = applyIntent(project, g, intentOpts);
      if (x.ok) { scenarios.push({ name: prompt.slice(0, 60), prompt, intent: g, project: x.project, changeSet: x.changeSet, notes: x.notes, caveats: x.caveats, order: x.order, space: x.space }); continue; }
      skipped.push({ prompt, why: x.clarify }); continue;
    }
    skipped.push({ prompt, why: g && g.kind === 'clarify' && r.kind === 'unknown' ? g.question : (r.warnings || []).join(' ') || (g && g.question) || 'not an edit I can make' });
  }
  const rows = whatIfRows([{ name: 'Open schedule', project }, ...scenarios], solve, cost);
  return { scenarios, skipped, rows, table: whatIfTable(rows) };
}

// ---- any two schedules (CMP-001). solve(project) -> the plan to compare on (CPM or a levelled plan); it must carry S, F, makespanWd, critical or TF.
export function compareTwo(a: any, b: any, solve: any) {
  const ra = solve(a), rb = solve(b), inA = new Map(a.activities.map((x: any) => [x.id, x]));
  const crit = (p: any, r: any) => p.activities.filter((x: any) => (r.critical ? r.critical.has(x.id) : r.TF && r.TF[x.id] === 0)).map((x: any) => x.id);
  const effort = (p: any) => p.activities.reduce((s: number, x: any) => s + x.dur * Object.values<number>(x.req || {}).reduce((u, n) => u + n, 0), 0);
  const cost = (p: any, r: any) => { try { return E.computeCosts(p, r).total; } catch { return null; } };
  const kpi = [['finish', ra.makespanWd, rb.makespanWd], ['cost', cost(a, ra), cost(b, rb)], ['effort', effort(a), effort(b)]].map(([key, x, y]: any) => ({ key, a: x, b: y, delta: x == null || y == null ? null : r2(y - x) }));
  return {
    shifts: b.activities.filter((x: any) => inA.has(x.id) && (ra.S[x.id] !== rb.S[x.id] || ra.F[x.id] !== rb.F[x.id])).map((x: any) => ({ id: x.id, name: x.name, start: rb.S[x.id] - ra.S[x.id], finish: rb.F[x.id] - ra.F[x.id] })),
    added: b.activities.filter((x: any) => !inA.has(x.id)).map((x: any) => x.id), removed: a.activities.filter((x: any) => !b.activities.some((y: any) => y.id === x.id)).map((x: any) => x.id),
    critical: compareCriticalPath(crit(a, ra), crit(b, rb)), kpi,
  };
}
