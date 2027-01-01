import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as E from '../src/engine/engine.js';
import { buildReport, demoPackInputs, facts, narrative, PACKS, simFacts, stamp, traced } from '../src/analysis/reports/pack.ts';
import { simulate } from '../src/analysis/risk/mc.js';
import { comparableMitigation } from '../src/analysis/reports/planningReports.ts';
import { sourceBlock } from '../src/analysis/reports/manifest.ts';
import { wasmReportMovement } from '../src/engine/analysisWasmBridge.ts';
import { runStarterReport } from '../src/analysis/reports/p6StarterReports.ts';
import { loadStudio, saveStudio, studioDraft, studioOutline, studioPreset } from '../src/analysis/reports/studio.ts';
import { unzipSync, strFromU8 } from 'fflate';
import { buildPack } from '../src/analysis/reports/manifest.ts';

const origin = '2024-07-01';
function input(project = E.buildJ30(), withPrevious = false) {
  const meta = { name: project.name, rev: 'Update 2', dataDate: origin, startDate: origin };
  const demo = withPrevious ? demoPackInputs(E, project, origin) : null;
  const F = demo?.F ?? facts(E, project, origin);
  assert.ok(F.ok);
  return {
    project, meta, F, sim: demo?.sim || null, nar: narrative(project, meta, F, null),
    rows: traced(project, F, null), base: 'demo', st: stamp(meta, null, 0),
    block: (activityIds: string[]) => sourceBlock({ projectCode: 'DEMO', meta, activityIds, now: 0 }),
  };
}

function html(key: string, x: ReturnType<typeof input>) {
  const out = buildReport(key, x);
  assert.equal(out.ok, true);
  assert.equal(out.type, 'text/html');
  assert.equal(typeof out.data, 'string');
  return String(out.data).split('<body>')[1];
}

test('templates are unique and every scheduled template has its own output', () => {
  assert.equal(new Set(PACKS.map(p => p.key)).size, PACKS.length);
  const x = input();
  const output = String(html('logic-exceptions', x));
  assert.match(output, /WBS coverage/);
  assert.match(output, /Forecast finish buckets/);
  assert.match(output, /Exception detail/);
  assert.match(String(html('update-movement', x)), /solved prior update/);
  assert.match(String(html('mitigation-compare', x)), /Run pre- and post-mitigation/);
  assert.equal(sourceBlock({ meta: x.meta, parity: { state: 'unknown' } }).parity, 'Not run');
});

test('an empty three-week window does not insert unrelated jobs', () => {
  const x = input();
  x.project.dataDate = 5000;
  assert.match(String(html('lookahead', x)), /No incomplete activities overlap this window/);
});

test('missing baselines stay missing on the benchmark', () => {
  const x = input();
  const out = html('variance', x);
  assert.match(out, /Finish dates matched<\/span><b>0\/32<\/b>/);
  assert.match(out, /Max Slip · cd<\/span><b>—<\/b>/);
  const starter = runStarterReport('baseline-variance', x.project, x.F.cpm, { day0Ms: Date.parse(origin) });
  assert.ok(starter.rows.every(row => row[2] === '—' && row[3] === '—' && row.at(-1) === '—'));
});

test('Rust update movement distinguishes true zero and unmeasured movement', () => {
  const a = Float64Array.of(5, 7, NaN), b = Float64Array.of(8, 7, 10);
  const r = wasmReportMovement(a, b, Float64Array.of(5, 0, 1), Float64Array.of(1, NaN, 0));
  assert.ok(r, 'Build the Rust WASM package before testing');
  assert.deepEqual([...r], [3, -4, 0, NaN, NaN, -1]);
  const project = E.datasets.construction();
  const x = input(project, true);
  assert.match(html('update-movement', x), /Largest float erosion/);
  assert.match(html('update-movement', x), /Prior TF wd/);
});

test('paired risk results require a common model basis, mode, date, identity and seed', () => {
  const common = { cid: 'v', rev: '2', sched: 'network', reportBasis: 'model', rc: false };
  const pre = { stamp: { ...common, mode: 'pre' }, startDate: origin, seed: 21, iterations: 300, raw: { 80: 9 }, trackedId: 'M1' };
  const post = { ...pre, stamp: { ...common, mode: 'post' }, raw: { 80: 6 } };
  assert.equal(comparableMitigation(pre, post), true);
  assert.equal(comparableMitigation(pre, { ...post, seed: 22 }), false);
  assert.equal(comparableMitigation(pre, { ...post, trackedId: 'M2' }), false);
  assert.equal(comparableMitigation(pre, { ...post, run: { cancelled: true } }), false);
  assert.equal(comparableMitigation(pre, { ...post, stamp: { ...post.stamp, reportBasis: 'other' } }), false);
});

test('authored notes leave the computed report intact and a changed threshold refreshes the count', () => {
  const x = input();
  const base = html('critical', x);
  const commentary = '<weather assumption> to confirm';
  const withNotes = html('critical', Object.assign({}, x, { notes: { critical: commentary } }));
  assert.match(withNotes, /&lt;weather assumption&gt; to confirm/);
  assert.equal(withNotes.replace(/<section class="pub-note" data-report-commentary>.*?<\/section>/s, ''), base);
  const low = html('critical', Object.assign({}, x, { nearCriticalDays: 5 }));
  const high = html('critical', Object.assign({}, x, { nearCriticalDays: 30 }));
  const flagged = (h: string) => Number(h.match(/Near-Critical \(≤ \d+d\)<\/span><b>(\d+)/)?.[1]);
  assert.ok(flagged(high) > flagged(low));
});

test('budget display cutoff leaves the distribution unchanged and a rerun on changed duration moves finish', () => {
  const project = E.buildJ30();
  const critical = E.solveCPM(project).critical;
  const activity = project.activities.find(a => a.dur > 0 && critical.has(a.id))!;
  const config = (shift: number) => ({
    inputs: { [activity.id]: { o: activity.dur + shift, ml: activity.dur + shift + 1, p: activity.dur + shift + 2, dist: 'tri' } },
    cost: { items: { [activity.id]: { timeDep: 100, fixed: 5 } } },
  });
  const opts = { seed: 72, iterations: 300, startDate: origin };
  const raw = simulate(project, config(0), opts);
  const a = simFacts(raw, origin, 105);
  const b = simFacts(raw, origin, 1000);
  const changed = simFacts(simulate(project, config(12), opts), origin, 105);
  assert.ok(a && b && changed && a.costRisk && b.costRisk);
  assert.deepEqual(a.raw, b.raw);
  assert.deepEqual(a.costP, b.costP);
  assert.ok(b.costRisk.pBudget! > a.costRisk.pBudget!);
  assert.ok(changed.raw[80] > a.raw[80]);
});

test('contract confidence only uses the tracked milestone linked to the target', () => {
  const raw = {
    ok: true, tracked: ['project', 'milestone'], names: {}, finish: [[21, 21, 21], [8, 10, 12]], iterations: 3, seed: 42,
  };
  const target = { contractDate: '2024-07-11' };
  const linked = simFacts(raw, origin, null, { contract: { ...target, act: 'milestone' } });
  assert.equal(linked?.contract?.pContract, 2 / 3);
  assert.equal(linked?.trackedFinishes?.[1].target, 10);
  assert.equal(linked?.trackedFinishes?.[0].target, null);
  const missing = simFacts(raw, origin, null, { contract: { ...target, act: 'outside-run' } });
  assert.equal(missing?.contract?.pContract, null);
});

test('studio stores drafts independently per project and revision', () => {
  const data = new Map<string, string>();
  const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  const exec = studioDraft({ title: 'Issue copy', notes: 'Read before issue', cover: false });
  assert.equal(saveStudio('p1/r2', { exec }, store), true);
  assert.deepEqual(loadStudio('p1/r2', store), { exec });
  assert.deepEqual(loadStudio('p1/r1', store), {});
  assert.deepEqual(loadStudio('p2/r2', store), {});
});

test('studio composition changes the published item and remains identical in ZIP', () => {
  const x = input(E.datasets.construction(), true);
  const base = buildReport('exec', x);
  assert.ok(base.ok && typeof base.data === 'string');
  const outline = studioOutline(base.data);
  assert.ok(outline.some(part => part.kind === 'chart'));
  assert.ok(outline.some(part => part.kind === 'section'));
  const parts = studioPreset('analytical', outline).parts;
  const excluded = [outline.find(p => p.title === 'Quality')!.id];
  const studioDocs = { exec: studioDraft({ title: 'Owner $& <scope>', abstract: 'Read <this>', notes: 'Issued for review', parts, excluded }) };
  const edited = { ...x, studioDocs };
  const result = buildReport('exec', edited);
  assert.ok(result.ok && typeof result.data === 'string');
  assert.match(result.data, /Owner \$&amp; &lt;scope&gt;/);
  assert.match(result.data, /Read &lt;this&gt;/);
  assert.match(result.data, /Issued for review/);
  assert.doesNotMatch(result.data, /<h2>Quality<\/h2>/);
  assert.match(result.data, /Schedule health/);
  assert.match(result.data, /data-schema="report-source.v1"/);
  const packed = buildPack(['exec'], edited);
  assert.equal(strFromU8(unzipSync(packed.data)[result.name]), result.data);
});

test('schedule scope filters actual output, and look-ahead period changes the report window', () => {
  const x = input(E.datasets.construction());
  const schedule = studioDraft({ scope: 'milestones', baseline: true, from: '2024-01-01', to: '2025-01-01' });
  const lookahead = studioDraft({ period: 42 });
  const edited = { ...x, studioDocs: { schedule, lookahead } };
  const full = html('schedule', x), scoped = html('schedule', edited);
  assert.doesNotMatch(full, /Baseline finish<\/th>/);
  assert.match(scoped, /Baseline finish<\/th>/);
  assert.ok((scoped.match(/class="bar"/g) || []).length < (full.match(/class="bar"/g) || []).length);
  assert.match(html('lookahead', edited), /6-Week Look-Ahead Report/);
  assert.equal(buildReport('schedule', { ...x, studioDocs: { schedule: studioDraft({ from: '2025-01-01', to: '2024-01-01' }) } }).ok, false);
});
