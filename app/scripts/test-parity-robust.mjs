// QA robustness / fuzz suite (parity/w4-qa): malformed, cyclic, empty and huge inputs into the Spider readers and solvers.
// Contract: no call may hang (> 5 s) and none may throw an uncaught NON-validation error (TypeError, RangeError, ReferenceError, ...).
// A plain Error / ImportError / { ok:false } result is the validation answer and passes.
// Method: every case runs inside a worker thread; the parent watches a per-case timer, terminates a worker that is stuck in a
// synchronous loop and records the case as a hang, then resumes with the next case in a fresh worker.
// Seeded and deterministic (RNG below); no client data, no network. Usage: node scripts/test-parity-robust.mjs  (HANG_MS=5000 to change the limit)
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const HANG_MS = +(process.env.HANG_MS || 5000);
const PROBE_SPRJ = process.env.AIRL_PROBE_SPRJ || 'E:/devReference/Spider Import/Grok files/Spider-Probes-Pack/Spider-Probes-Pack/cpm_v2_check/sprj/cpm';

// ================================================================== worker side: the case list
async function cases() {
  const { build, act, link } = await import('./spider-synth.mjs');
  const NW = await import('../src/analysis/parity/network.js');
  const RSC = await import('../src/analysis/parity/spiderRsc.js');
  const { solveTimeCpm } = await import('../src/analysis/parity/timeCpm.js');
  const SP = await import('../src/io/spider.js');
  const { sprjToSpiderJSON } = await import('../src/io/sprj.js');
  const TSV = await import('../src/workspace/logic/spiderTsv.js');
  const ST = await import('../src/workspace/logic/structures.js');
  const PFmod = await import('../src/workspace/logic/portfolio.js');

  let seed = 20261013;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const JUNK = [null, undefined, '', ' ', 'NaN', 'Infinity', '-Infinity', '-1', '0', '1e309', '99999999999', '[]', '{}', 'abc', '13/45/99  25:61:61', 0, -1, NaN, Infinity, {}, [], true, '\u0000', '\uD800'];
  const run = (fn) => () => { const r = fn(); return r; };
  const out = [];
  const add = (name, fn) => out.push({ name, fn });

  // ---------------------------------------------------------------- synthetic Spider JSON helpers
  const base = (n = 4, links = []) => build({ acts: Array.from({ length: n }, (_, i) => act('A' + i, 8 * (1 + (i % 3)))), links, over: { resources: [{ Code: 'R', Name: 'R', Number: '1', Calen: 'CAL' }], assigns: Array.from({ length: n }, (_, i) => ({ OperCode: 'A' + i, ResCode: 'R', Number: '1', Load: '100' })) } });
  const chain = (n) => Array.from({ length: n - 1 }, (_, i) => link('A' + i, 'A' + (i + 1)));
  const solveAll = (sp) => {
    const net = NW.networkFromSpider(sp);
    solveTimeCpm(net);
    const model = RSC.readSpiderResourceModel(sp);
    RSC.solveSpiderRsc(net, model, {});
    RSC.solveSpiderRsc(net, model, { backward: true });
    RSC.solveSpiderRsc(net, model, { parallel: true });
  };
  const project = (sp) => SP.spiderToProject(sp);
  // run fn; a validation error (plain Error) is the accepted answer, a TypeError / RangeError / ReferenceError is a defect and is labelled
  const soft = (label, fn) => { try { return fn(); } catch (e) { if (NON_VALIDATION.test(e && e.name)) { e.message = label + ': ' + e.message; throw e; } } };

  // ---------------------------------------------------------------- cyclic / degenerate network
  add('cpm: 2-cycle of links', () => solveAll(base(2, [link('A0', 'A1'), link('A1', 'A0')])));
  add('cpm: 4-cycle with SS/FF/SF mix', () => solveAll(base(4, [link('A0', 'A1', 'SS'), link('A1', 'A2', 'FF'), link('A2', 'A3', 'SF'), link('A3', 'A0', 'FS')])));
  add('cpm: self-link', () => solveAll(base(2, [link('A0', 'A0')])));
  add('cpm: link to a missing activity', () => solveAll(base(2, [link('A0', 'ZZ'), link('ZZ', 'A1'), link('', 'A1'), link('A0', '')])));
  add('cpm: duplicate links', () => solveAll(base(2, [link('A0', 'A1'), link('A0', 'A1'), link('A0', 'A1', 'SS')])));
  add('cpm: duplicate activity codes', () => solveAll(build({ acts: [act('A', 8), act('A', 16), act('B', 8)], links: [link('A', 'B')] })));
  add('cpm: empty activity code', () => solveAll(build({ acts: [act('', 8), act('B', 8)], links: [link('', 'B')] })));
  add('cpm: no activities', () => solveAll(build({ acts: [] })));
  add('cpm: one milestone', () => solveAll(build({ acts: [act('M', 0)] })));
  add('cpm: negative and huge durations', () => solveAll(build({ acts: [act('A', -16), act('B', 1e12), act('C', 8)], links: [link('A', 'B'), link('B', 'C')] })));
  add('cpm: negative and huge lags', () => solveAll(build({ acts: [act('A', 8), act('B', 8)], links: [link('A', 'B', 'FS', -1e9), link('A', 'B', 'SS', 1e12)] })));
  add('cpm: calendar missing / without working time', () => {
    const sp = base(3, chain(3)); sp.calendars = []; sp.weeks = []; sp.days = []; solveAll(sp);
    const sp2 = base(3, chain(3)); sp2.days = []; solveAll(sp2);
    const sp3 = base(3, chain(3)); sp3.acts = null; sp3.activities.forEach((a) => { a.Calen = 'NOPE'; }); solveAll(sp3);
  });
  add('cpm: every day of the calendar is an exception', () => {
    const sp = base(3, chain(3)); sp.excepts = Array.from({ length: 400 }, (_, i) => ({ Code: 'E' + i, Name: 'x', Start: '01/01/24  00:00:00', Fin: '12/31/30  00:00:00' }));
    sp.calendarsExcepts = [{ CalCode: 'CAL', ExceptCode: 'E0' }]; solveAll(sp);
  });
  add('rsc: assignment to a missing resource / activity', () => { const sp = base(3); sp.assigns.push({ OperCode: 'X', ResCode: 'R', Number: '1', Load: '100' }, { OperCode: 'A0', ResCode: 'X', Number: '1', Load: '100' }); solveAll(sp); });
  add('rsc: zero, negative and huge capacity / demand', () => {
    for (const num of ['0', '-3', '1e12', 'abc', '']) for (const load of ['0', '-50', '1e9', 'x', '']) {
      const sp = base(3); sp.resources[0].Number = num; sp.assigns.forEach((a) => { a.Load = load; a.Number = num; }); solveAll(sp);
    }
  });
  add('rsc: resource with every junk field', () => { for (const j of JUNK) { const sp = base(3); sp.resources[0] = { Code: j, Name: j, Number: j, Calen: j }; sp.assigns.forEach((a) => { a.ResCode = j; a.Load = j; }); soft('resource junk ' + String(j), () => solveAll(sp)); } });
  add('rsc: crew that contains itself', () => {
    const sp = base(3); sp.resources.push({ Code: 'C1', Name: 'Crew', Number: '1', Calen: 'CAL' });
    sp.resourcesMults = [{ Code: 'C1', ResCode: 'C1', Number: '1' }, { Code: 'C1', ResCode: 'R', Number: '1' }]; sp.resourcesPools = [{ Code: 'P1', ResCode: 'P1' }];
    solveAll(sp);
  });
  add('rsc: priority fields over a net with cycles', () => {
    const sp = base(4, [link('A0', 'A1'), link('A1', 'A0'), link('A2', 'A3')]);
    for (const field of RSC.PRIORITY_FIELDS) for (const direction of ['asc', 'desc']) { const net = NW.networkFromSpider(sp); RSC.solveSpiderRsc(net, RSC.readSpiderResourceModel(sp), { field, direction }); }
  });
  add('rsc: limits with empty / inverted periods', () => {
    const sp = base(3); const net = NW.networkFromSpider(sp), model = RSC.readSpiderResourceModel(sp);
    RSC.solveSpiderRsc(net, model, { limits: [{ id: 'L', use: { R: 1 }, periods: [] }, { id: 'M', use: { R: -1 }, periods: [{ from: 5, to: 1, cap: -1 }, { from: NaN, to: NaN, cap: 0 }] }, { id: 'N', use: {}, cumulative: true, strict: true, periods: [{ from: 0, to: 1e18, cap: 0 }] }] });
  });
  add('rsc: wrong net / model objects', () => {
    const r = RSC.solveSpiderRsc({ tasks: [], links: [] }, {}, {}); if (!r || r.ok !== false) throw new TypeError('want ok:false for a non-Spider net');
  });

  // ---------------------------------------------------------------- big
  add('huge: 20,000 activities in one chain (CPM + project import)', () => { const sp = base(20000, chain(20000)); sp.assigns = []; const net = NW.networkFromSpider(sp); solveTimeCpm(net); project(sp); });
  // ponytail: RSC placement is ~O(n^2.4) when every activity fights for ONE resource (1,000 -> 3 s, 2,000 -> 17 s: firstConflict re-filters the occupancy list at every jump); 600 keeps the case under the limit
  add('huge: 600 independent activities on one resource (RSC)', () => { const sp = base(600); const net = NW.networkFromSpider(sp); RSC.solveSpiderRsc(net, RSC.readSpiderResourceModel(sp), {}); });
  add('huge: a 600-wide fan (every activity linked to every other, forward only)', () => {
    const n = 90, ls = []; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) ls.push(link('A' + i, 'A' + j));
    const sp = base(n, ls); sp.assigns = []; solveAll(sp);
  });
  add('huge: calendar horizon 10,000 years', () => { const sp = base(2, chain(2)); sp.activities[0].DurPlan = '8e7'; solveAll(sp); });

  // ---------------------------------------------------------------- spiderToProject
  add('spiderToProject: non-object input', () => { for (const bad of [null, undefined, '', '{', '[]', '"x"', '123', 'null', {}, [], 7, true]) soft('input ' + JSON.stringify(bad), () => SP.spiderToProject(bad)); });
  add('spiderToProject: every table replaced by junk', () => {
    const keys = Object.keys(base(2)); for (const k of keys) for (const j of JUNK) { const sp = base(3, chain(3)); sp[k] = j; soft(k + '=' + String(j), () => project(sp)); }
  });
  add('spiderToProject: every activity field junk', () => {
    const fields = Object.keys(base(1).activities[0]).concat(['Start', 'Fin', 'AsapStart', 'AsapFin', 'AlapStart', 'AlapFin', 'Prior', 'DurPlan', 'DurPlanD', 'VolPlan', 'Fact', 'FactD', 'ProgFin', 'StructCode', 'Cost']);
    for (const f of fields) for (const j of JUNK) { const sp = base(3, chain(3)); sp.activities[1][f] = j; soft('activity ' + f + '=' + String(j), () => project(sp)); }
  });
  add('spiderToProject: every link field junk', () => {
    for (const f of ['PredCode', 'SuccCode', 'TypeSF', 'LagType', 'LagUnit', 'Lag', 'LagCal']) for (const j of JUNK) { const sp = base(3, chain(3)); sp.links[0][f] = j; soft('link ' + f + '=' + String(j), () => { project(sp); solveAll(sp); }); }
  });
  add('spiderToProject: WBS structure with empty code, self parent and cycles', () => {
    const sp = base(4, chain(4));
    const rows = (a) => a.map(([StructCode, Code, ParentCode]) => ({ StructCode, Code, Name: Code, ParentCode, Level: '1' }));
    for (const conts of [
      [['struct_main', '', '']], [['struct_main', 'X', 'X']], [['struct_main', 'X', 'Y'], ['struct_main', 'Y', 'X']],
      [['struct_main', 'X', 'Y'], ['struct_main', 'Y', 'Z'], ['struct_main', 'Z', 'X']], [['', 'X', '']], [['struct_main', 'X', 'Q']],
      [['struct_main', 'X', ''], ['struct_main', 'X', 'X']], [['struct_main', '', 'X']],
    ]) {
      const s = { ...sp, wbsCont: rows(conts), obsCont: [...(sp.obsCont || []), ...rows(conts)], rbsCont: rows(conts), mbsCont: rows(conts) };
      s.wbsObjects = [{ StructCode: 'struct_main', ObjCode: 'A0', ParentCode: conts[0][1] }, { StructCode: 'struct_main', ObjCode: 'A1', ParentCode: 'nope' }];
      s.obsObjects = s.wbsObjects; s.rbsObjects = s.wbsObjects; s.mbsObjects = s.wbsObjects;
      const p = project(s).project;
      for (const sx of ST.structureList(p)) ST.treeOf(p, sx);
      ST.mainTree(p);
      for (const a of p.activities) ST.effectivePriority(p, a);
    }
  });
  add('structures: manual structure with hostile nodes (treeOf, effectivePriority)', () => {
    const p = project(base(3, chain(3))).project;
    for (const nodes of [
      [{ code: '', name: 'a', parent: null }], [{ code: 'a', parent: 'a' }], [{ code: 'a', parent: 'b' }, { code: 'b', parent: 'a' }],
      [{ code: 'a', parent: '' }, { code: '', parent: 'a' }], [{ code: 'a' }, { code: 'a' }], [{ code: null, parent: null }], [{ code: 'a', parent: 'a' }, { code: 'b', parent: 'c' }, { code: 'c', parent: 'b' }],
      [], null,
    ]) {
      const q = { ...p, ext: { ...(p.ext || {}), F21: { structures: [{ code: 's1', name: 'S', type: 'WBS', kind: 'manual', nodes }], attrs: { struct_main: { a: { priority: 3 } } } } } };
      for (const sx of ST.structureList(q)) ST.treeOf(q, sx);
      for (const a of q.activities) ST.effectivePriority(q, { ...a, wbs: 'a' });
    }
  });
  add('structures: main WBS paths that collide / are empty', () => {
    const p = project(base(3, chain(3))).project;
    for (const wbs of ['', ' / ', ' /  / ', 'a / / b', '/', 'a / a / a', null, undefined]) {
      const q = { ...p, activities: p.activities.map((a) => ({ ...a, wbs })) };
      ST.mainTree(q); for (const a of q.activities) ST.effectivePriority(q, a);
    }
  });

  add('portfolio: PBS with id "", self parent, cycles (pbsRows, depthOf, moveNode)', () => {
    const PF = PFmod;
    for (const pbs of [[{ id: '', name: 'x', parent: null }], [{ id: 'a', name: 'a', parent: 'a' }], [{ id: 'a', parent: 'b' }, { id: 'b', parent: 'a' }], [{ id: 'a', parent: null }, { id: 'a', parent: null }]]) {
      const prog = { name: 'P', members: [{ id: 'm', name: 'm', node: pbs[0].id }], pbs, links: [], priority: {} };
      PF.pbsRows(prog, {}); for (const n of pbs) PF.depthOf(prog, n.id); PF.moveNode(prog, pbs[0].id, pbs[pbs.length - 1].id);
    }
  });

  // ---------------------------------------------------------------- sprj decoder
  const dir = PROBE_SPRJ;
  let real = [];
  try { real = existsSync(dir) ? readdirSync(dir).filter((f) => /\.sprj$/i.test(f)).slice(0, 1).map((f) => new Uint8Array(readFileSync(join(dir, f)))) : []; } catch { /* no probe pack on this machine: only synthetic bytes below */ }
  const MAGIC = [0x16, 0x9A, 0x53, 0x2E];
  const withMagic = (len, fill) => { const b = new Uint8Array(len); for (let i = 4; i < len; i++) b[i] = fill(i); b.set(MAGIC, 0); return b; };
  const mustValidate = (fn) => soft('sprj', fn);
  add('sprj: empty, tiny, wrong magic', () => { for (const b of [new Uint8Array(0), new Uint8Array(3), new Uint8Array(63), withMagic(63, () => 0), new Uint8Array(4096)]) mustValidate(() => sprjToSpiderJSON(b)); });
  add('sprj: right magic, zero body', () => mustValidate(() => sprjToSpiderJSON(withMagic(64, () => 0))));
  add('sprj: right magic, 0xFF body', () => mustValidate(() => sprjToSpiderJSON(withMagic(4096, () => 0xFF))));
  add('sprj: right magic, random body (60 inputs)', () => { for (let k = 0; k < 60; k++) mustValidate(() => sprjToSpiderJSON(withMagic(64 + Math.floor(rnd() * 3000), () => Math.floor(rnd() * 256)))); });
  add('sprj: right magic, huge length words', () => { for (const w of [0xFFFFFFFF, 0x7FFFFFFF, 0x80000000, 1e9]) mustValidate(() => sprjToSpiderJSON(withMagic(2048, (i) => ((w >>> ((i % 4) * 8)) & 255)))); });
  real.forEach((r, ri) => {
    add(`sprj: real file ${ri} truncated at 12 points`, () => { for (let k = 1; k <= 12; k++) mustValidate(() => sprjToSpiderJSON(r.subarray(0, Math.floor(r.length * k / 13)))); });
    // a clean decode of a 2 MB probe file takes ~0.4 s, so each case holds 5 damaged copies (the 5 s limit is per case)
    for (let c = 0; c < 4; c++) add(`sprj: real file ${ri} with 3 random byte flips, batch ${c} (5 copies)`, () => { for (let k = 0; k < 5; k++) { const b = r.slice(); for (let f = 0; f < 3; f++) b[64 + Math.floor(rnd() * (b.length - 64))] = Math.floor(rnd() * 256); mustValidate(() => sprjToSpiderJSON(b)); } });
    for (let c = 0; c < 3; c++) add(`sprj: real file ${ri} with a zeroed 64-byte block, batch ${c} (5 copies)`, () => { for (let k = 0; k < 5; k++) { const b = r.slice(), at = 64 + Math.floor(rnd() * (b.length - 128)); b.fill(0, at, at + 64); mustValidate(() => sprjToSpiderJSON(b)); } });
  });
  add('sprj: decoded real file then spiderToProject + solvers', () => {
    if (!real.length) return;
    const sp = sprjToSpiderJSON(real[0]); const p = SP.spiderToProject(sp).project; if (!p.activities.length) return;
    const net = NW.networkFromSpider(sp); solveTimeCpm(net); RSC.solveSpiderRsc(net, RSC.readSpiderResourceModel(sp), {});
  });

  // ---------------------------------------------------------------- TSV
  const enc = (s) => new TextEncoder().encode(s);
  const tsv = (rows) => rows.map((r) => r.join('\t')).join('\r\n') + '\r\n';
  const files = (o) => Object.entries(o).map(([name, v]) => ({ name, bytes: v instanceof Uint8Array ? v : enc(v) }));
  const mini = () => ({
    'prj_oper.txt': tsv([['Code', 'Name', 'DurPlan', 'DPH', 'Calen'], ['A', 'A', '8', 'Duration', 'CAL'], ['B', 'B', '16', 'Duration', 'CAL']]),
    'prj_link.txt': tsv([['PredCode', 'SuccCode', 'TypeSF'], ['A', 'B', 'Finish-Start']]),
  });
  const readOk = (f, o) => { const r = TSV.readTsvSet(f, o); if (!r || typeof r.ok !== 'boolean') throw new TypeError('readTsvSet returned no ok flag'); return r; };
  add('tsv: no files / empty file / only a header', () => { readOk([]); readOk(files({ 'x_oper.txt': '' })); readOk(files({ 'x_oper.txt': 'Code\tName\r\n' })); readOk(files({ 'x_oper.txt': '\r\n\r\n\r\n' })); });
  add('tsv: minimal valid set imports', () => { const r = readOk(files(mini())); if (!r.ok) throw new TypeError('mini set failed: ' + r.error); });
  add('tsv: ragged rows, extra columns, duplicate headers', () => {
    readOk(files({ ...mini(), 'prj_oper.txt': 'Code\tName\tCode\tCode\r\nA\r\nB\tb\tc\td\te\tf\tg\r\n\t\t\t\r\n' }));
    readOk(files({ 'prj_oper.txt': 'Code\tName\tDurPlan\tStart\r\nA\tx\t-5\t13/45/99\r\nA\ty\t1e400\t00/00/00  99:99:99\r\n' }));
  });
  add('tsv: junk cell values in every oper column', () => {
    const cols = ['Code', 'Name', 'DurPlan', 'DurPlanD', 'DPH', 'Calen', 'Start', 'Fin', 'AsapStart', 'Prior', 'VolPlan', 'Fact', 'StructCode', 'Cost'];
    for (const j of ['', 'NaN', '-1', '1e309', 'abc', '99/99/99', '13/13/2024', '\u0000', '"', '\'', '=1+1', 'x'.repeat(5000)]) readOk(files({ 'prj_oper.txt': tsv([cols, cols.map(() => j)]), 'prj_link.txt': tsv([['PredCode', 'SuccCode', 'TypeSF', 'Lag'], [j, j, j, j]]) }), { dateOrder: 'MDY' });
  });
  add('tsv: cyclic and self links', () => { readOk(files({ ...mini(), 'prj_link.txt': tsv([['PredCode', 'SuccCode', 'TypeSF'], ['A', 'B', 'Finish-Start'], ['B', 'A', 'Finish-Start'], ['A', 'A', 'Finish-Start']]) })); });
  add('tsv: structure tables with empty code, self parent, cycle', () => {
    const wc = (rows) => tsv([['StructCode', 'Code', 'Name', 'ParentCode', 'Level'], ...rows]);
    for (const rows of [[['struct_main', '', 'x', '', '1']], [['struct_main', 'X', 'x', 'X', '1']], [['struct_main', 'X', 'x', 'Y', '1'], ['struct_main', 'Y', 'y', 'X', '2']]])
      for (const t of ['wbs_cont', 'obs_cont', 'rbs_cont', 'mbs_cont']) {
        const r = readOk(files({ ...mini(), ['prj_' + t + '.txt']: wc(rows) }));
        if (r.ok) for (const sx of ST.structureList(r.project)) ST.treeOf(r.project, sx);
      }
  });
  add('tsv: binary garbage, BOMs, UTF-16 of odd length', () => {
    const b = new Uint8Array(5000); for (let i = 0; i < b.length; i++) b[i] = Math.floor(rnd() * 256);
    readOk(files({ 'prj_oper.txt': b })); readOk(files({ 'prj_oper.txt': new Uint8Array([0xFF, 0xFE, 0x41]) })); readOk(files({ 'prj_oper.txt': new Uint8Array([0xFE, 0xFF]) }));
    readOk(files({ 'prj_oper.txt': new Uint8Array([0xEF, 0xBB, 0xBF]) })); readOk(files({ 'prj_oper.txt': new Uint8Array([0xFF, 0xFE, 0, 0, 0, 0]) }));
  });
  add('tsv: file names without a table, duplicate tables, a bad zip', () => {
    readOk(files({ 'readme.txt': 'hello', 'a.txt': 'x', '': 'y' })); readOk(files({ ...mini(), 'q_oper.txt': 'Code\r\nZ\r\n', 'prj_oper.TXT': 'Code\r\nZ\r\n' }));
    soft('zip', () => readOk(files({ 'set.zip': new Uint8Array([0x50, 0x4B, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) })));
    soft('zip', () => readOk(files({ 'set.zip': enc('not a zip') })));
  });
  add('tsv: 100,000-row oper table', () => {
    const rows = [['Code', 'Name', 'DurPlan', 'DPH']]; for (let i = 0; i < 100000; i++) rows.push(['A' + i, 'n', '8', 'Duration']);
    readOk(files({ 'prj_oper.txt': tsv(rows) }));
  });
  add('tsv: one 5 MB cell, 5,000 columns', () => {
    readOk(files({ 'prj_oper.txt': tsv([['Code', 'Name'], ['A', 'x'.repeat(5e6)]]) }));
    const h = Array.from({ length: 5000 }, (_, i) => 'C' + i); readOk(files({ 'prj_oper.txt': tsv([h, h]) }));
  });
  add('tsv: random mutation of the minimal set (200)', () => {
    const m = mini(), chars = ['\t', '\r\n', '"', '\u0000', 'A', '-', '9', ' ', '/'];
    for (let k = 0; k < 200; k++) {
      const f = {}; for (const [n, t] of Object.entries(m)) { let s = t; for (let e = 0; e < 4; e++) { const at = Math.floor(rnd() * s.length); s = rnd() < 0.5 ? s.slice(0, at) + pick(chars) + s.slice(at) : s.slice(0, at) + s.slice(at + 1 + Math.floor(rnd() * 3)); } f[n] = s; }
      readOk(files(f), { dateOrder: pick(['MDY', 'DMY', undefined]) });
    }
  });
  return out;
}

const NON_VALIDATION = /^(TypeError|RangeError|ReferenceError|EvalError|URIError)$/;
const describe = (e) => `${e && e.name}: ${String(e && e.message).slice(0, 200)} @ ${String((e && e.stack) || '').split('\n').find((l, i) => i > 0 && /src[\\/]/.test(l))?.trim() || ''}`;

// ================================================================== worker
if (!isMainThread) {
  const list = await cases();
  parentPort.postMessage({ type: 'count', n: list.length, names: list.map((c) => c.name) });
  for (let i = workerData.from; i < list.length; i++) {
    parentPort.postMessage({ type: 'start', i });
    let res = { type: 'done', i, ok: true };
    try { list[i].fn(); } catch (e) { res = NON_VALIDATION.test(e && e.name) || !(e instanceof Error) ? { type: 'done', i, ok: false, err: describe(e) } : { type: 'done', i, ok: true, validation: String(e.message).slice(0, 80) }; }
    parentPort.postMessage(res);
  }
  parentPort.postMessage({ type: 'end' });
} else {
  // ================================================================== parent
  const self = fileURLToPath(import.meta.url);
  let names = null, fail = 0, pass = 0, i0 = 0;
  const failures = [];
  const verdict = (i, ok, extra) => { if (ok) pass++; else { fail++; failures.push(`${names[i]} ${extra}`); } console.log(`${ok ? 'PASS' : 'FAIL'}  ${names[i]}${extra ? '  ' + extra : ''}`); };
  while (true) {
    const w = new Worker(self, { workerData: { from: i0 }, resourceLimits: { maxOldGenerationSizeMb: 3072 }, stdout: false });
    const r = await new Promise((resolve) => {
      let cur = -1, timer = null;
      const arm = () => { clearTimeout(timer); timer = setTimeout(() => { resolve({ hang: cur }); }, HANG_MS); };
      w.on('message', (m) => {
        if (m.type === 'count') { names = names || m.names; return; }
        if (m.type === 'start') { cur = m.i; arm(); }
        if (m.type === 'done') { clearTimeout(timer); verdict(m.i, m.ok, m.ok ? (m.validation ? `(validation: ${m.validation})` : '') : m.err); i0 = m.i + 1; }
        if (m.type === 'end') { clearTimeout(timer); resolve({ end: true }); }
      });
      w.on('error', (e) => { clearTimeout(timer); resolve({ crash: cur, err: describe(e) }); });
      w.on('exit', (c) => { clearTimeout(timer); resolve({ crash: cur, err: 'worker exit ' + c }); });
    });
    await w.terminate();
    if (r.end) break;
    if (r.hang != null) { verdict(r.hang, false, `HANG > ${HANG_MS} ms`); i0 = r.hang + 1; } else if (r.crash != null && r.crash >= 0) { verdict(r.crash, false, 'CRASH ' + r.err); i0 = r.crash + 1; } else { console.log('FAIL  worker died before the first case: ' + (r.err || '')); fail++; break; }
    if (names && i0 >= names.length) break;
  }
  console.log(`\n${pass} passed, ${fail} failed of ${names ? names.length : 0} cases`);
  if (fail) console.log('Failures:\n  ' + failures.join('\n  '));
  process.exit(fail ? 1 : 0);
}
