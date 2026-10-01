// Time-lapse playback and S-curve strip (F23 / T-44-08, T-44-09): planned progress, cost and labour-hours
// curve totals, the baseline picked from saved Projects-store versions, calendars, an empty project and
// a missing baseline. Usage: npm run test:timelapse
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { datasets, solveCPM } from '../src/engine/engine.js';
import { progressAt, sCurve, hoursCurve, pickBaseline, shiftRes, baselineCurves, countCurve, defaultBasis, curveFor, resolvePlaySource, BASES } from '../src/analysis/timecost/playback.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

const P = datasets.construction(), cpm = solveCPM(P);
const DD = P.dataDate | 0, end = Math.max(...P.activities.map(a => cpm.F[a.id]));
const live = P.activities.filter(a => a.status !== 'Complete' && a.dur > 0);

console.log('planned progress (T-44-09)');
{
  const a = live.find(x => cpm.F[x.id] - cpm.S[x.id] >= 2);
  const mid = Math.floor((cpm.S[a.id] + cpm.F[a.id]) / 2), p = progressAt(a, cpm, mid);
  ok(progressAt(a, cpm, cpm.S[a.id] - 1) === 0 && progressAt(a, cpm, cpm.S[a.id]) === 0 && progressAt(a, cpm, cpm.F[a.id]) === 1 && progressAt(a, cpm, cpm.F[a.id] + 9) === 1, `${a.id}: 0 before and at its start, 1 at and after its finish`);
  ok(p > 0 && p < 1 && near(p, (mid - cpm.S[a.id]) / (cpm.F[a.id] - cpm.S[a.id])), `${a.id}: ${Math.round(p * 100)} % half-way, in proportion to the span`);
  ok(P.activities.filter(x => x.status === 'Complete').every(x => progressAt(x, cpm, DD - 100) === 1), 'completed work is 100 % at any playback date');
  const days = [DD, DD + 7, DD + 21, end];
  ok(live.every(x => days.every((d, i) => !i || progressAt(x, cpm, d) >= progressAt(x, cpm, days[i - 1]))), 'no activity ever loses progress as the date moves on');
}

console.log('calendars (T-44-09)');
{
  const seven = datasets.construction();
  const wk = Object.keys(seven.calendars).find(id => id !== seven.defaultCal) || seven.defaultCal;
  const c5 = seven.calendars[seven.defaultCal];
  const r5 = cpm, a = live.find(x => r5.F[x.id] - r5.S[x.id] > x.dur); // spans a non-working day
  ok(!a || (progressAt(a, r5, r5.F[a.id] - 1) < 1 && progressAt(a, r5, r5.F[a.id]) === 1), a ? `${a.id} on ${a.cal || seven.defaultCal}: ${a.dur} wd over ${r5.F[a.id] - r5.S[a.id]} calendar days, 100 % only at its finish` : 'no activity spans a non-working day (nothing to check)');
  const per = Object.fromEntries(P.activities.map(x => [x.id, { td: 70, fixed: 30 }]));
  const priced = P.activities.length * 100; // a zero-length finish milestone lands on the day after the finish, hence end + 1
  const sc = sCurve(P, r5, per, DD, end + 1);
  ok(near(sc[sc.length - 1].v, priced, 1e-9), `cost curve total = Σ priced activities (${priced}) whatever the calendar spans`);
  ok(sc.every((r, i) => !i || r.v >= sc[i - 1].v), 'cost curve never falls across non-working days');
  ok(!!c5 && !!wk, `calendars present (${Object.keys(seven.calendars).join(', ')})`);
}

console.log('empty project (T-44-09)');
{
  const E0 = { ...datasets.construction(), activities: [] }, r0 = { S: {}, F: {} };
  ok(sCurve(E0, r0, {}, 0, 10).every(r => r.v === null) && hoursCurve(E0, r0, 0, 10).every(r => r.v === null), 'no activities → both curves null (nothing to plot), no throw');
  ok(pickBaseline([{ key: 'c1', cid: 'c1', label: 'x', project: E0 }], 'c2') === null, 'an empty saved version is no baseline (missing-baseline state)');
}

console.log('labour-hours curve (T-44-08)');
{
  const hc = hoursCurve(P, cpm, DD, end);
  const total = live.reduce((s, a) => s + Object.values(a.req || {}).reduce((x, u) => x + u, 0) * 8 * a.dur, 0);
  ok(hc[0].v === 0 && hc.every((r, i) => !i || r.v >= hc[i - 1].v), 'starts at 0 at the data date and never falls');
  ok(near(hc[hc.length - 1].v, total, 1e-9), `ends at Σ units × 8 h × duration = ${total} h`);
  ok(near(hoursCurve(P, cpm, DD, end, 10)[hc.length - 1].v, total * 10 / 8, 1e-9), 'hours per day is a parameter (10 h day scales the total)');
  const bare = { ...P, activities: P.activities.map(a => ({ ...a, req: {} })) };
  ok(hoursCurve(bare, cpm, DD, end).every(r => r.v === null), 'no resource demand → curve is null (no hours set), not 0');
}

console.log('baseline from saved versions (T-44-08)');
{
  const base = datasets.construction();
  base.activities.forEach(a => { if (a.id === 'A4') a.dur += 5; });
  const revs = [
    { key: 'c1', cid: 'c1', label: 'Baseline', project: base, startDate: '2026-01-05' },
    { key: 'c2', cid: 'c2', label: 'Update 1', project: P, startDate: '2026-01-12' },
  ];
  const b = pickBaseline(revs, 'c2');
  ok(b && b.label === 'Baseline' && b.project === base, 'the earliest saved version other than the open one is the baseline');
  ok(pickBaseline(revs, 'c1').label === 'Update 1', 'opening the first version makes the next one the baseline');
  ok(pickBaseline([revs[1]], 'c2') === null && pickBaseline([{ key: 'open', project: P }], null) === null && pickBaseline(null, null) === null, 'only the open version (or nothing saved) → no baseline');
  ok(pickBaseline([{ key: 'c0', cid: 'c0', label: 'Empty', project: { activities: [] } }, ...revs], 'c2').label === 'Baseline', 'an empty saved version is not used as the baseline');
  const bres = solveCPM(base);
  ok(shiftRes(bres, 0) === bres && shiftRes(bres, 7).S.A4 === bres.S.A4 + 7 && shiftRes(bres, -3).F.A4 === bres.F.A4 - 3, 'baseline grid moves by the start-date difference');
  const per = Object.fromEntries(P.activities.map(a => [a.id, { td: 100 }]));
  const bc = baselineCurves(base, bres, per, 0, DD, end + 10);
  const cur = sCurve(P, cpm, per, DD, end + 10);
  ok(near(bc.cost[bc.cost.length - 1].v, cur[cur.length - 1].v, 1e-9), 'same prices → baseline and plan end at the same cost');
  const mid = Math.floor((DD + end) / 2) - DD;
  ok(bc.hours[bc.hours.length - 1].v > hoursCurve(P, cpm, DD, end + 10)[bc.hours.length - 1].v, 'the longer baseline activity adds labour-hours');
  ok(bc.cost[mid].v <= cur[mid].v + 1e-9, 'a slower baseline sits on or under the plan mid-way');
  const shifted = baselineCurves(base, bres, per, 5, DD, end + 10);
  ok(shifted.cost[5].v === 0 || shifted.cost[5].v <= bc.cost[5].v, 'a baseline that starts later spends later');
}

console.log('S-curve basis and playback source (US-CC05 / US-CC06)');
{
  const cc = countCurve(P, cpm, DD, end + 3), nAct = P.activities.filter(a => a.kind !== 'LOE').length;
  ok(cc.every((r, i) => !i || r.v >= cc[i - 1].v) && cc[cc.length - 1].v === nAct && cc[0].v === P.activities.filter(a => a.kind !== 'LOE' && cpm.F[a.id] <= DD).length, 'count basis: cumulative activities finished, never falls, ends at every activity');
  ok(countCurve({ activities: [] }, cpm, 0, 3).every(r => r.v === null), 'no activities: the count curve is null, not 0');
  const noCost = Object.fromEntries(P.activities.map(a => [a.id, { td: 0 }])), priced = { A: { td: 5 } };
  ok(BASES.join() === 'cost,hours,count' && defaultBasis(priced, P) === 'cost' && defaultBasis(noCost, P) === 'hours' && defaultBasis(null, { activities: [{ id: 'X', status: 'Not Started', req: {} }] }) === 'count', 'basis: cost when anything is priced, else labour-hours, else the activity count');
  ok(curveFor('count', P, cpm, null, DD, end).at(-1).v === nAct && curveFor('cost', P, cpm, { [live[0].id]: { td: 10 } }, DD, end).at(-1).v === 10 && curveFor('hours', P, cpm, null, DD, end).at(-1).v > 0, 'curveFor dispatches on the basis');
  const a0 = live[0];
  ok(progressAt(a0, { S: {}, F: {} }, DD + 5) === 0, 'an activity that is not in the played schedule (another source) shows no progress instead of NaN');
  const env = { crash: { project: P, res: cpm, label: 'c' }, current: { project: P, res: cpm }, baseline: { project: P, res: cpm, label: 'b' }, scenarios: [{ id: 's1', name: 'Night', project: P, res: cpm }, { id: 7, name: 'Num', project: P, res: cpm }] };
  ok(resolvePlaySource('baseline', env).key === 'baseline' && resolvePlaySource('sc:s1', env).label === 'Night' && resolvePlaySource('sc:s1', env).scenario && resolvePlaySource('sc:7', env).label === 'Num', 'source: baseline, current crash state, or a saved scenario by id');
  ok(resolvePlaySource('sc:gone', env).key === 'crash' && resolvePlaySource('baseline', { ...env, baseline: null }).key === 'crash' && resolvePlaySource('crash', { current: env.current }, 'crash').key === 'current', 'an unknown or unavailable choice falls back (crash, then the open schedule)');
}

console.log('playback strip wiring and states (T-44-05, T-44-10)');
{
  const here = dirname(fileURLToPath(import.meta.url));
  const tmp = mkdtempSync(join(here, '../node_modules/.tl-'));
  const f = x => JSON.stringify(join(here, x).split(String.fromCharCode(92)).join('/'));
  writeFileSync(join(tmp, 'entry.jsx'), `export { default as TC } from ${f('../src/views/analysis/timecost/index.js')};
export { makeAnalysisContext } from ${f('../src/analysis/context.js')};
export { primeRevisions } from ${f('../src/views/analysis/forensics/useRevisions.js')};
export * as MODEL from ${f('../src/analysis/timecost/model.js')};
export { GanttSCurve } from ${f('../src/views/GanttPlay.jsx')};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
  const out = join(tmp, 'bundle.mjs');
  await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
  const M = await import(pathToFileURL(out).href);
  rmSync(tmp, { recursive: true, force: true });
  const view = (project, tcBag = {}) => {
    const c = M.makeAnalysisContext({ tab: 'timecost', subState: { timecost: 'network' }, go: () => {}, v: {}, E: null, project, startDate: '2026-01-12', realMeta: project ? { name: 'TL', rev: 'Update 1' } : undefined, datasetKey: project ? 'custom' : 'construction', an: { timecost: { netMode: 'aon', ...tcBag } }, setAn: () => {}, toast: () => {} });
    try { return M.renderToString(M.createElement(M.TC.network, { ctx: c })).replace(/<!-- -->/g, ''); } catch (e) { return 'THROW ' + e.stack; }
  };
  const demo = view(null, { playT: DD + 14 });
  ok(demo.includes('data-curve="baseline"') && demo.includes('baseline (normal)') && demo.includes('data-curve="planned"'), 'demo: plan and normal-duration baseline curves');
  const Q = datasets.construction();
  const noBase = view(Q, { playT: DD + 7 });
  ok(!noBase.startsWith('THROW') && noBase.includes('No baseline version saved — showing current plan only') && noBase.includes('data-curve="planned"') && !noBase.includes('data-curve="baseline"'), 'no saved version: plan curve only, with the plain no-baseline note' + (noBase.startsWith('THROW') ? ' · ' + noBase.slice(0, 300) : ''));
  ok(noBase.includes('data-testid="tc-curve-mode"') && / h · /.test(noBase) === false && /\d h/.test(noBase), 'an unpriced project opens on the labour-hours curve');
  const B = datasets.construction(); B.activities.forEach(a => { if (a.id === 'A4') a.dur += 5; });
  M.primeRevisions(Q, [{ key: 'c1', cid: 'c1', label: 'Baseline R0', project: B, startDate: '2026-01-05' }, { key: 'open', label: 'Update 1', project: Q, startDate: '2026-01-12' }]);
  const withBase = view(Q, { playT: DD + 7 });
  ok(withBase.includes('data-curve="baseline"') && withBase.includes('baseline (Baseline R0)') && withBase.includes('Δ') && !withBase.includes('No baseline version saved'), 'a saved earlier version is drawn as the grey baseline, labelled, with the difference at the cursor');
  const empty = view({ ...datasets.construction(), activities: [] });
  ok(empty.includes('No activities yet — nothing to play back') && !empty.includes('data-testid="tc-scurve"'), 'empty project: a plain note, no empty chart' + (empty.startsWith('THROW') ? ' · ' + empty.slice(0, 300) : ''));
  const rm = view(null, { reducedMotion: true, playT: DD + 7 });
  ok(rm.includes('data-testid="tc-play-reduced"') && !rm.includes('data-testid="tc-play"') && rm.includes('data-testid="tc-play-fwd"') && rm.includes('data-testid="tc-play-back"'), 'reduced motion: no auto-play, Step back / Step forward and a note instead');
  const unpriced = view(Q, { playT: DD + 7 });
  ok(!unpriced.includes('THROW'), 'rendering never throws');
  // source picker (US-CC05): baseline, the crash state on show and saved crash scenarios are all choices
  ok(withBase.includes('data-testid="tc-play-source"') && withBase.includes('Crash state · step 0') && withBase.includes('Baseline · Baseline R0'), 'playback source picker lists the crash state on show and the saved baseline');
  const asBase = view(Q, { playT: DD + 7, playSrc: 'baseline' });
  ok(!asBase.startsWith('THROW') && /<option value="baseline" selected="">Baseline · Baseline R0/.test(asBase) && asBase.includes('— baseline (Baseline R0)') && !asBase.includes('— — ') && asBase.includes('— crash state'), 'playing the baseline: it is the planned curve, the crash state becomes the grey reference');
  ok(demo.includes('Baseline · normal durations') && demo.includes('data-testid="tc-curve-mode"') && />Activities</.test(demo), 'demo: the normal-duration run is a source; the curve basis offers Cost, Labour-hours and Activities');
  { // a saved crash scenario is a source: replayed on its own inputs, bars and curve follow it
    const MM = M.MODEL, { crashModel } = await import('../src/analysis/timecost/crash.js');
    const cq = solveCPM(Q), crit = Q.activities.filter(a => a.status !== 'Complete' && a.dur >= 3 && cq.TF[a.id] === 0).map(a => a.id);
    const lastId = Q.activities.filter(a => a.kind !== 'LOE').reduce((b, a) => (!b || cq.EF[a.id] > cq.EF[b.id] ? a : b), null).id;
    const inpQ = { money: { indirectRateWeek: 7 }, indirectEndMilestone: lastId, crashLimitPct: 50, activities: Object.fromEntries(crit.map(id => [id, { slope: 1 }])) };
    const mq = crashModel(Q, inpQ, { normalDirect: 0, coverage: 'full' }), stq = mq.step(mq.start());
    MM.saveScenario('TL', MM.scenarioRecord({ id: 'tl-sc', name: 'Night shift', rev: 'Update 1', inputs: inpQ, state: stq }));
    const withSc = view(Q, { playT: DD + 7, playSrc: 'sc:tl-sc' });
    ok(!withSc.startsWith('THROW') && withSc.includes('Scenario · Night shift') && /<option value="sc:tl-sc" selected="">/.test(withSc) && withSc.includes('— Night shift') && withSc.includes('data-curve="planned"'), 'a saved crash scenario is a playback source: listed, selected and drawn as the planned curve' + (withSc.startsWith('THROW') ? ' · ' + withSc.slice(0, 200) : ''));
  }
  { // Gantt S-curve strip (US-CC06): draws the active crash scenario, not only the open schedule
    const { crashModel } = await import('../src/analysis/timecost/crash.js');
    const cq = solveCPM(Q), crit = Q.activities.filter(a => a.status !== 'Complete' && a.dur >= 3 && cq.TF[a.id] === 0).map(a => a.id);
    const lastId = Q.activities.filter(a => a.kind !== 'LOE').reduce((b, a) => (!b || cq.EF[a.id] > cq.EF[b.id] ? a : b), null).id;
    const inpQ = { money: { indirectRateWeek: 7 }, indirectEndMilestone: lastId, crashLimitPct: 50, activities: Object.fromEntries(crit.map(id => [id, { slope: 1 }])) };
    const mq = crashModel(Q, inpQ, { normalDirect: 0, coverage: 'full' }), s0 = mq.start(), s2 = mq.step(mq.step(s0));
    const strip = (tc) => {
      const c = M.makeAnalysisContext({ tab: 'gantt', subState: {}, go: () => {}, v: {}, E: null, project: Q, cpm: cq, startDate: '2026-01-12', realMeta: { name: 'GS', rev: 'Update 1' }, datasetKey: 'custom', an: { timecost: { playT: 3, playDay0: '2026-01-12', ...tc } }, setAn: () => {}, toast: () => {} });
      try { return M.renderToString(M.createElement(M.GanttSCurve, { ctx: c, v: { gtPpd: 7, gtTotalW: 2400, gtTableW: 300, gtChartW: 2100 } })).replace(/<!-- -->/g, ''); } catch (e) { return 'THROW ' + e.stack; }
    };
    const pathOf = (h) => (/data-curve="planned" d="([^"]+)"|d="([^"]+)"[^>]*data-curve="planned"/.exec(h) || []).slice(1).find(Boolean) || '';
    const open = strip({}), crashed = strip({ crash: { hist: [s0, s2], project: Q, day0: '2026-01-12', at: 5 } }), pickedOpen = strip({ crash: { hist: [s0, s2], project: Q, day0: '2026-01-12', at: 5 }, playSrc: 'current' });
    ok(!open.startsWith('THROW') && open.includes('data-source="current"') && open.includes('data-testid="gantt-scurve-basis"'), 'no crash applied: the strip draws the open schedule, with a basis selector' + (open.startsWith('THROW') ? ' · ' + open.slice(0, 200) : ''));
    ok(!crashed.startsWith('THROW') && crashed.includes('data-source="crash"') && crashed.includes('Crash state · step 2') && crashed.includes('data-testid="gantt-scurve-source"') && pathOf(crashed) !== pathOf(open) && pathOf(crashed) !== '', 'a crash on show: the strip draws it (a different curve), and the source picker names the crash state');
    ok(pickedOpen.includes('data-source="current"') && pathOf(pickedOpen) === pathOf(open), 'picking the open schedule brings the plain curve back');
  }
  const counted = view({ ...datasets.construction(), resources: [], activities: datasets.construction().activities.map(a => ({ ...a, req: {} })) }, { playT: DD + 7 });
  ok(!counted.startsWith('THROW') && counted.includes('data-curve="planned"') && !counted.includes('No resource demand'), 'nothing costed and no crews: the strip opens on the activity count (US-CC06) and draws a curve');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
