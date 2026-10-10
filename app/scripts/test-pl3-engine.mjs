// PlanLab PRD wave 3, engine cluster (pl3-engine): ENG-012 / NFR-003 (the engine as a job: page, Web Worker, API server, identical results),
// ENG-016 (un-interruptible activities), ENG-017 / OPT-006 (levelling and the optimiser leave room for resource-loaded LOE), OPT-020 (benchmark
// harness: deviation from the critical-path lower bound). Pure logic plus one throwaway API server on an in-memory database.
// Dates are hand-computed in the comments. Usage: npm run test:pl3-engine
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { kernelBlocker } from '../src/analysis/risk/cpmKernel.js';
import { loeLoading, levelAroundLOE, reserveLOE } from '../src/workspace/logic/loeLoading.js';
import { optimiseScenario } from '../src/workspace/logic/optRun.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// 5-day week, day 0 = Monday: 0-4 work, 5-6 weekend, 7-11 work, ...
const H = 60, wk5 = [1, 1, 1, 1, 1, 0, 0];
const cal5 = (holidays) => E.makeCalendar('wd5', '5-day', wk5, 0, H, holidays ? { nonWorkDays: holidays } : undefined);
const act = (id, dur, preds = [], more = {}) => ({ id, name: id, dur, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), req: {}, ...more });
const proj = (activities, cal, resources = []) => ({ key: 't', name: 't', unit: 'wd', horizon: H, defaultCal: 'wd5', calendars: { wd5: cal }, resources, activities });
const whole = { intr: { continuous: true } };

console.log('ENG-016 un-interruptible activities');
{
  // A 3 d Mon-Wed (0..3). P 3 d after A: Thu, Fri, then the weekend; Mon, Tue, then the holiday on Wed (day 9); Thu, Fri, weekend;
  // the first three working days in a row are Mon-Wed of week 3 (14, 15, 16). Z 2 d after P.
  const acts = (more) => [act('A', 3), act('P', 3, ['A'], more), act('Z', 2, ['P'])];
  const plain = E.solveCPM(proj(acts({}), cal5([9]))), res = E.solveCPM(proj(acts(whole), cal5([9])));
  eq([plain.S.P, plain.F.P, plain.F.Z], [3, 8, 11], 'premise: a plain activity is split around the weekend (Thu, Fri, Mon) and Z around the holiday');
  eq([res.S.P, res.F.P], [14, 17], 'the un-interruptible activity waits for three working days in a row: Mon-Wed of week 3, not around the weekend or the holiday');
  eq([res.S.Z, res.F.Z, res.makespan], [17, 19, 19], 'its successor follows');
  eq([res.LS.P, res.LF.P, res.TF.P, res.TF.A], [14, 17, 0, 6], 'late dates: P is critical in one piece; A may slip 6 working days (to Tue 8, Thu 10, Fri 11)');

  // backward pass: L 6 d (Mon-Fri + Mon, finish 8). Q 2 d with no link: plain late start Fri (Fri + Mon); in one piece Thu + Fri
  const back = (more) => proj([act('L', 6), act('Q', 2, [], more)], cal5());
  const b0 = E.solveCPM(back({})), b1 = E.solveCPM(back(whole));
  eq([b0.LS.Q, b0.TF.Q], [4, 4], 'premise: the plain late start is Friday, split over the weekend');
  eq([b1.ES.Q, b1.LS.Q, b1.LF.Q, b1.TF.Q], [0, 3, 5, 3], 'late start Thursday, late finish Friday evening, total float 3 working days');
  const alap = E.solveCPM(back({ ...whole, cstr: { type: 'ALAP', day: 0 } }));
  eq([alap.S.Q, alap.F.Q], [3, 5], 'as late as possible keeps it in one piece too (Thu, Fri)');

  // levelling: B 4 d holds the one crew Mon-Thu; C 2 d would take Fri + Mon; in one piece it takes Mon + Tue
  const lev = (more) => proj([act('B', 4, [], { req: { R: 1 } }), act('C', 2, [], { req: { R: 1 }, ...more })], cal5(), [{ id: 'R', name: 'Crew', cap: 1 }]);
  const l0 = E.airl(lev({}), ['B', 'C']), l1 = E.airl(lev(whole), ['B', 'C']);
  eq([l0.S.C, l0.F.C], [4, 8], 'premise: levelling splits the plain activity over the weekend');
  eq([l1.S.C, l1.F.C, l1.overloads.length], [7, 9, 0], 'levelling places the un-interruptible activity on Mon + Tue, no overload');

  // nothing to keep whole: 6 d on a 5-day week has no run of 6 working days; a mandatory start pins the activity
  const long = (more) => E.solveCPM(proj([act('A', 3), act('P', 6, ['A'], more)], cal5()));
  eq([long(whole).S.P, long(whole).F.P], [long({}).S.P, long({}).F.P], 'longer than every working run: scheduled as before');
  const pin = E.solveCPM(proj([act('P', 3, [], { ...whole, cstr: { type: 'MSO', day: 3 } })], cal5()));
  eq([pin.S.P, pin.F.P], [3, 8], 'a mandatory start still pins it');
  ok(/continuous/.test(kernelBlocker(proj(acts(whole), cal5()))) && kernelBlocker(proj(acts({}), cal5())) === '', 'Monte Carlo falls back to solveCPM for it (the typed kernel does not model it)');
}

console.log('ENG-017 / OPT-006 resource-loaded level of effort');
{
  // every day works. X and Y, 4 d each, one crew each, no link; the crew has 2. L is a level of effort from the start of X to the finish of Y
  // and holds one crew for supervision. Plain levelling runs X and Y side by side (days 0-3): with L that is 3 of 2.
  // With room for L one crew is left: X days 0-3, Y days 4-7, L days 0-7, never more than 2.
  const cal7 = E.makeCalendar('wd5', '7-day', [1, 1, 1, 1, 1, 1, 1], 0, H);
  const link = (id, type) => ({ id, type, lag: 0 });
  const loe = (id, preds, req) => ({ id, name: id, dur: 0, kind: 'LOE', preds, req });
  const crew = { id: 'CREW', name: 'Crew', cap: 2 };
  const p = proj([act('X', 4, [], { req: { CREW: 1 } }), act('Y', 4, [], { req: { CREW: 1 } }), loe('L', [link('X', 'SS'), link('Y', 'FF')], { CREW: 1 })], cal7, [crew]);
  const order = ['X', 'Y', 'L'], plain = E.airl(p, order), ld0 = loeLoading(p, plain);
  eq([plain.makespan, ld0.overloads.map(o => [o.res, o.from, o.to, o.peak])], [4, [['CREW', 0, 4, 3]]], 'premise: plain levelling books nothing for the LOE, so plan + LOE is 3 crews of 2 on days 0-3');
  const lev = levelAroundLOE(E, p, order);
  eq([lev.S.X, lev.F.X, lev.S.Y, lev.F.Y, lev.S.L, lev.F.L, lev.makespan], [0, 4, 4, 8, 0, 8, 8], 'levelling leaves one crew for the LOE: X days 0-3, Y days 4-7, the LOE over both');
  eq([lev.overloads.length, Math.max(...lev.usage.CREW), lev.loe.reserved, lev.loe.unitDays], [0, 2, { CREW: 1 }, { CREW: 8 }], 'usage includes the LOE demand (8 crew-days) and never passes the capacity of 2');
  eq(E.airl(reserveLOE(p, { CREW: 1 }).project, order).S, lev.S, 'the same plan replays through plain airl on the reserved project');
  const free = proj([act('X', 4, [], { req: { CREW: 1 } }), act('Y', 4, [], { req: { CREW: 1 } })], cal7, [crew]);
  eq(levelAroundLOE(E, free, ['X', 'Y']), E.airl(free, ['X', 'Y']), 'a project without loaded LOE: plain airl, nothing added');

  // two LOE one after the other on one supervisor (cap 1): the peak is 1, not the sum 2, and nothing else needs the supervisor
  const sup = { id: 'SUP', name: 'Supervisor', cap: 1 };
  const seq = proj([act('X', 4, [], { req: { CREW: 1 } }), act('Y', 4, ['X'], { req: { CREW: 1 } }),
    loe('L1', [link('X', 'SS'), link('X', 'FF')], { SUP: 1 }), loe('L2', [link('Y', 'SS'), link('Y', 'FF')], { SUP: 1 })], cal7, [crew, sup]);
  const ls = levelAroundLOE(E, seq, ['X', 'Y', 'L1', 'L2']);
  eq([ls.makespan, ls.overloads.length, ls.loe.full, Math.max(...ls.usage.SUP)], [8, 0, ['SUP'], 1], 'LOE that follow each other hold their peak (1), not their sum; a fully held resource is reported');

  // OPT-006: the optimised scenario keeps the same room
  const x = optimiseScenario({ ...p, dayCost: 0 }, { run: 'r1', seed: 12, maxEvals: 60 });
  eq([x.res.makespan, loeLoading(p, x.res).overloads.length], [8, 0], 'the optimised scenario levels around the LOE demand: 8 days, plan + LOE within the capacity');
  ok(x.caveats.some(c => /level-of-effort/i.test(c) && /CREW 1/.test(c)), 'and says what it held back: ' + x.caveats.find(c => /level-of-effort/i.test(c)));
  ok(x.scenario.project.resources.find(r => r.id === 'CREW').cap === 2, 'the scenario keeps the real capacity');
  ok(!optimiseScenario({ ...free, dayCost: 0 }, { run: 'r2', seed: 12, maxEvals: 60 }).caveats.some(c => /level-of-effort/i.test(c)), 'no LOE, no such caveat');
}

console.log('ENG-012 the engine as a job: page, worker, API server');
{
  const { Worker } = await import('node:worker_threads');
  const { createServer } = await import('node:http');
  const { openTestDb } = await import('../../server/db/index.mjs');
  const { createApp } = await import('../../server/index.mjs');
  const { memoryMailer } = await import('../../server/auth.mjs');
  const { serializeProject } = await import('../src/projects/store.js');
  const { runEngineJob, engineAsync, wire } = await import('../src/workspace/logic/engineJob.js');

  // the worker_threads twin of engineJob.worker.js, with the Web Worker surface engineAsync talks to
  const spawn = () => {
    const w = new Worker(new URL('./lib-engine-worker.mjs', import.meta.url)), h = { postMessage: (m) => w.postMessage(m), terminate: () => w.terminate() };
    w.on('message', (data) => h.onmessage({ data })); w.on('error', (e) => h.onerror(e));
    return h;
  };
  const projects = { construction: E.buildConstruction(), j30: E.datasets.j30(), calendars: proj([act('A', 3), act('P', 3, ['A'], whole), act('Z', 2, ['P'])], cal5([9])) };
  for (const [name, p] of Object.entries(projects)) {
    const cpm = E.solveCPM(p), order = E.makeOrder(p, 'LST'), lev = E.airl(p, order);
    eq(runEngineJob({ op: 'cpm', project: p }), cpm, name + ': the job is solveCPM');
    eq(runEngineJob({ op: 'level', project: p }), lev, name + ': the job is airl on the LST order');
    eq(await engineAsync({ op: 'cpm', project: p }, spawn), cpm, name + ': CPM in a worker = CPM on the page');
    eq(await engineAsync({ op: 'level', project: p, order }, spawn), lev, name + ': levelling in a worker = levelling on the page');
  }
  const c = projects.construction, cpm = E.solveCPM(c);
  eq(await engineAsync({ op: 'cpm', project: c }, () => null), cpm, 'no worker: the job runs on the page');
  eq(await engineAsync({ op: 'cpm', project: c }, () => ({ postMessage() { throw new Error('DataCloneError'); }, terminate() {} })), cpm, 'a project that cannot be posted runs on the page');
  ok(await engineAsync({ op: 'nope', project: c }, spawn).then(() => false, (e) => /Unknown engine job/.test(e.message)), 'an unknown job is an error, in the worker too');

  const mailer = memoryMailer(), srv = createServer(createApp({ db: await openTestDb(), mailer }));
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  try {
    const base = 'http://127.0.0.1:' + srv.address().port;
    const call = async (method, path, body, session) => {
      const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
      return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie') || '' };
    };
    const signIn = async (email) => {
      await call('POST', '/api/auth/link', { email });
      const m = [...mailer.outbox].reverse().find(x => x.to === email);
      const r = await call('POST', '/api/auth/signin', { token: /signin=([\w-]+)/.exec(m.text)[1], name: 'x' });
      return (/sm_session=([^;]+)/.exec(r.cookie) || [])[1];
    };
    const ana = await signIn('ana@example.com'), bo = await signIn('bo@example.com');
    const org = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id, url = `/api/orgs/${org}/engine/run`;
    for (const [name, p] of Object.entries(projects)) {
      const text = serializeProject(p), order = E.makeOrder(p, 'LST');
      const a = await call('POST', url, { op: 'cpm', project: text }, ana), b = await call('POST', url, { op: 'level', project: text, order }, ana);
      eq([a.status, a.body.result], [200, wire(E.solveCPM(p))], name + ': the server answers the CPM of the page');
      eq([b.status, b.body.result], [200, wire(E.airl(p, order))], name + ': the server answers the levelled plan of the page');
    }
    const text = serializeProject(c);
    eq((await call('POST', url, { op: 'level', project: text, rule: 'LFT' }, ana)).body.result.makespan, E.airl(c, E.makeOrder(c, 'LFT')).makespan, 'a rule instead of an order');
    eq((await call('POST', url, { op: 'cpm', project: text })).status, 401, 'not signed in: 401');
    eq((await call('POST', url, { op: 'cpm', project: text }, bo)).status, 404, 'a user of another organisation: 404');
    eq([(await call('POST', url, { op: 'drag', project: text }, ana)).status, (await call('POST', url, { op: 'cpm', project: '{' }, ana)).status, (await call('POST', url, { op: 'cpm', project: { activities: [] } }, ana)).status], [400, 400, 400], 'an unknown op, broken text and a project that is not text: 400');
    const [x, y] = c.activities, looped = { ...c, activities: c.activities.map((a, i) => (i < 2 ? { ...a, preds: [{ id: (i ? x : y).id, type: 'FS', lag: 0 }] } : a)) }; // x and y wait for each other
    const lr = await call('POST', url, { op: 'level', project: serializeProject(looped) }, ana);
    eq([lr.status, /cycle/i.test(lr.body.error || ''), (lr.body.error || '').includes(c.activities[0].id)], [400, true, true], 'a project with a precedence loop: 400 that names the loop (D1, D2)');
    eq([(await call('POST', url, { op: 'level', project: text, order: ['nope'] }, ana)).status, (await call('POST', url, { op: 'level', project: text, rule: 'XYZ' }, ana)).status], [400, 400], 'an order that is not every activity once, an unknown rule: 400');
  } finally { await new Promise(r => srv.close(r)); }

  // NFR-003: how long the page is busy with one CPM. 10,000 activities in a ladder (FS + SS links, 5-day calendar)
  const N = 10000, big = { ...proj(Array.from({ length: N }, (_, i) => ({ id: 'A' + i, name: 'A' + i, dur: 1 + (i % 5), req: {},
    preds: i < 4 ? [] : [{ id: 'A' + (i - 4), type: 'FS', lag: 0 }, ...(i % 3 ? [] : [{ id: 'A' + (i - 3), type: 'SS', lag: 1 }])] })), E.makeCalendar('wd5', '5-day', wk5, 0, N * 3)), horizon: N * 3 };
  const t0 = performance.now(), r = E.solveCPM(big), ms = Math.round(performance.now() - t0);
  ok(r.ok && ms < 1000, 'CPM of 10,000 activities on the page: ' + ms + ' ms (bound 1000 ms; about 40 ms on a laptop)');
}

console.log('NFR-003 the header Level on a large schedule leaves the page');
{
  const { scheduleActions } = await import('../src/state/schedule.js');
  const { readFileSync } = await import('node:fs');
  const crew = { id: 'CREW', name: 'Crew', cap: 2 }, HB = 9000;
  const chain = (N) => ({ ...proj(Array.from({ length: N }, (_, i) => act('A' + i, 1 + (i % 3), i < 2 ? [] : ['A' + (i - 2)], { req: { CREW: 1 + (i % 2) } })), E.makeCalendar('wd5', '5-day', wk5, 0, HB), [crew]), horizon: HB });
  const app = (project) => ({ project, order: E.makeOrder(project, 'LST'), calls: [], toastUndo() {}, runLevel(animate, res) { this.calls.push([animate, res]); }, levelAsync: scheduleActions.levelAsync });
  const small = app(chain(50)); small.levelAsync(true);
  eq(small.calls, [[true, undefined]], 'under 2,000 activities: levelled at once on the page, as before');
  const big = app(chain(2000)); big.levelAsync(true);
  eq(big.calls, [], '2,000 activities: the click returns before the levelling');
  await new Promise(r => setTimeout(r, 0)); while (!big.calls.length) await new Promise(r => setTimeout(r, 10));
  eq(big.calls, [[true, E.airl(big.project, big.order)]], 'then the plan of the engine job arrives: the same plan airl gives on the page');
  const gone = app(chain(2000)); gone.levelAsync(true); gone.project = chain(10);
  await new Promise(r => setTimeout(r, 300));
  eq(gone.calls, [], 'another schedule opened meanwhile: the answer is dropped');
  ok(/onLevel: \(\) => this\.levelAsync\(st\.tab === 'sim'\)/.test(readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')), 'the header Level button calls it');
}

console.log('OPT-020 benchmark harness: deviation from the critical-path lower bound');
{
  const B = await import('./bench-optim.mjs');
  const j30 = B.INSTANCES.filter(i => i.set === 'j30').map(i => B.runOne(i));
  const first = j30.find(r => r.id === 'j301_1');
  eq([first.lb, first.makespan], [38, 43], 'j301_1: lower bound 38 (its CPM), plan 43 (its optimum)');
  ok(j30.length === 12 && j30.every(r => r.ok && r.makespan >= r.lb), 'no j30 plan is shorter than its lower bound');
  // hand-computed: (43 - 38) / 38 = 13.158 %, (50 - 50) / 50 = 0 %, average 6.579 %
  eq([B.deviation([{ makespan: 43, lb: 38 }, { makespan: 50, lb: 50 }]).toFixed(3), B.deviation([])], ['6.579', null], 'average deviation in %; no rows, no figure');
  const d = B.deviation(j30);
  ok(d > 0 && d < 100, 'the j30 spread: ' + d.toFixed(2) + ' % over the lower bound (printed per set by npm run bench:optim)');
}

console.log(`\n${n} checks passed`);
