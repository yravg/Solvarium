// T-DEMO-02 Run A gate (docs/plans/demo-recreation.prd.md section 6): demos/spec/ holds, per vendor original, only counts, schema enumeration
// codes, feature flags, table / field names and SHA-256 hashes, under opaque slot ids (p6-01.., sp-01.., ordered by the SHA-256 of the file bytes).
//   1 fingerprint.mjs on a hand-made project (hand-computed signatures, invariance, sensitivity)
//   2 every slot is present with the required fields
//   3 no value outside the allowed kinds; no spec string matches a hashed vendor string
//   4 with the vendor folder present, recomputing gives the committed spec exactly (SKIP when absent)
// Usage: node scripts/test-demos-spec.mjs [--write]   (--write regenerates demos/spec/ from the vendor folder)
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodeXERBytes, parseXER } from '../src/io/xer.js';
import { sprjToSpiderJSON } from '../src/io/sprj.js';
import * as F from '../../demos/lib/fingerprint.mjs';

let fail = 0, pass = 0;
const check = (ok, msg) => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const ROOT = new URL('../../', import.meta.url).pathname, SPEC = join(ROOT, 'demos/spec'), VENDOR = join(ROOT, 'app/public/uploads/demo-files');
const KINDS = { p6: { dirs: ['p6-24.12', 'p6-25.12'], ext: /\.xer$/i, prefix: 'p6', count: 14 }, spider: { dirs: ['spider'], ext: /\.sprj$/i, prefix: 'sp', count: 38 } };
const sha = (b) => createHash('sha256').update(b).digest('hex');
const ID = /^[A-Za-z_][A-Za-z0-9_]*$/, SLOT = /^(p6|sp)-\d{2}$/;

// ---- 1. fingerprint.mjs on a tiny hand-made project
console.log('fingerprint.mjs');
check(F.normaliseString('  Hello \t  World\n ') === 'hello world', 'normaliseString trims, lower-cases, collapses whitespace');
const sh = F.stringHashes({ strings: ['Pour Slab', 'pour   slab ', 'short', '12345678', '2024-07-15 08:00', 'Level 2 deck'] });
check(sh.length === 2 && sh.includes(F.sha256('pour slab')) && sh.includes(F.sha256('level 2 deck')) && sh.join() === [...sh].sort().join(), 'stringHashes: 6+ chars, deduped after normalising, numbers / dates left out, sorted');
// W1 { W2 { W4 }, W3 } and a second root W5 { W6 }
const wbs = [{ id: 'W1', parent: null }, { id: 'W2', parent: 'W1' }, { id: 'W3', parent: 'W1' }, { id: 'W4', parent: 'W2' }, { id: 'W5', parent: 'EPS' }, { id: 'W6', parent: 'W5' }];
const sigs = F.wbsSignatures(wbs);
check(JSON.stringify(sigs) === JSON.stringify(['0:1,1:0', '0:2,1:0,1:1,2:0']), 'wbsSignatures: two trees, sorted depth:childCount (hand-computed)');
check(JSON.stringify(F.wbsShape(wbs)) === JSON.stringify(sigs.map(F.sha256).sort()), 'wbsShape = sorted SHA-256 of each signature');
const relabel = wbs.map((w) => ({ id: 'x' + w.id, parent: w.parent && 'x' + w.parent })).reverse();
check(JSON.stringify(F.wbsShape(relabel)) === JSON.stringify(F.wbsShape(wbs)), 'wbsShape ignores ids and row order');
// A -FS-> B -FS-> C, A -SS-> C, D isolated
const acts = ['A', 'B', 'C', 'D'].map((id) => ({ id })), links = [{ from: 'A', to: 'B', type: 'PR_FS' }, { from: 'B', to: 'C', type: 'PR_FS' }, { from: 'A', to: 'C', type: 'PR_SS' }];
const wl = F.networkWL(acts, links), ren = { A: 'q', B: 'r', C: 's', D: 't' };
check(F.HEX64.test(wl) && wl === F.networkWL(acts.map((a) => ({ id: ren[a.id] })).reverse(), links.map((l) => ({ from: ren[l.from], to: ren[l.to], type: l.type })).reverse()), 'networkWL ignores ids and row order');
check(wl !== F.networkWL(acts, links.map((l, i) => (i === 2 ? { ...l, type: 'PR_FS' } : l))), 'networkWL sees a changed link type');
check(wl !== F.networkWL(acts.slice(0, 3), links), 'networkWL sees a dropped isolated activity');
// path A>B>C vs star A>B, A>C: same node and edge counts, different structure
check(F.networkWL(acts.slice(0, 3), links.slice(0, 2)) !== F.networkWL(acts.slice(0, 3), [links[0], { from: 'A', to: 'C', type: 'PR_FS' }]), 'networkWL tells a path from a star');
const l0 = F.sha256('' + '|' + '|'); // round 1 label of an isolated node: H(''|''|'')
check(F.networkWL([{ id: 'z' }], [], 1) === F.sha256(l0), 'networkWL of one isolated node, 1 round (hand-computed)');
const fx = { header: { user: 'someone' }, tables: { PROJECT: { fields: ['proj_id'], rows: [{ proj_id: '1' }] }, PROJWBS: { fields: ['wbs_id', 'proj_id', 'parent_wbs_id', 'wbs_name'], rows: [{ wbs_id: '10', proj_id: '1', parent_wbs_id: '9', wbs_name: 'Main building' }, { wbs_id: '11', proj_id: '1', parent_wbs_id: '10', wbs_name: '' }] },
  TASK: { fields: ['task_id', 'proj_id', 'task_type', 'task_name'], rows: [{ task_id: '100', proj_id: '1', task_type: 'TT_Task', task_name: 'Excavate' }, { task_id: '101', proj_id: '1', task_type: 'TT_Mile', task_name: 'Done' }] },
  TASKPRED: { fields: ['task_id', 'pred_task_id', 'pred_type', 'proj_id', 'pred_proj_id'], rows: [{ task_id: '101', pred_task_id: '100', pred_type: 'PR_FS', proj_id: '1', pred_proj_id: '1' }] } } };
const fp = F.xerProfile(fx), fg = F.xerProjects(fx)[0];
check(fp.tables.TASK.rows === 2 && JSON.stringify(fp.tables.TASK.enums) === '{"task_type":["TT_Mile","TT_Task"]}' && !('task_name' in fp.tables.TASK.enums) && fp.tables.PROJWBS.fields.join() === 'parent_wbs_id,proj_id,wbs_id,wbs_name', 'xerProfile: rows, fields carrying a value, enum codes only');
check(fg.acts.length === 2 && fg.links.length === 1 && JSON.stringify(F.wbsSignatures(fg.wbs)) === '["0:1,1:0"]', 'xerProjects: activities, links, WBS tree per project');
check(JSON.stringify(F.stringHashes(F.xerFile(fx))) === JSON.stringify(['main building', 'excavate', 'someone'].map(F.sha256).sort()), 'xerFile strings: names and header user, enum codes and ids left out');
const sd = { project: { Code: 'P1', Name: 'Test tower' }, wbsCont: [{ Code: 'a', Level: 1 }, { Code: 'b', Level: 2 }, { Code: 'c', Level: 2 }], activities: [{ Code: 'act001', Name: 'Formwork', DPH: 'Duration' }, { Code: 'act002', DPH: 'Milestone' }],
  links: [{ PredCode: 'act001', SuccCode: 'act002', TypeSF: 'Finish-Start', Main: 'Yes' }], wbs: [{ Code: 'struct_main', Name: 'Structure Main' }], _sprj: { format_version: 7, scenario_projects: [] } };
const sp = F.sprjProfile(sd), sg = F.sprjProject(sd);
check(JSON.stringify(sp.tables.activities.enums) === '{"DPH":["Duration","Milestone"]}' && !sp.tables.wbs && sp.features.formatVersion === 7, 'sprjProfile: Spider labels only, decoder-made wbs row left out');
check(JSON.stringify(F.wbsSignatures(sg.wbs)) === '["0:2,1:0,1:0"]' && sg.links[0].type === 'Finish-Start', 'sprjProject: WBS from Level order, links by TypeSF');
check(JSON.stringify(F.stringHashes(sg)) === JSON.stringify(['act001', 'act002', 'formwork', 'test tower'].map(F.sha256).sort()), 'sprjProject strings: codes and names, decoder rows left out');

// ---- build the spec from the vendor files
function vendorFiles(kind) {
  const k = KINDS[kind], out = [];
  for (const d of k.dirs) { const p = join(VENDOR, d); if (existsSync(p)) for (const n of readdirSync(p)) if (k.ext.test(n)) out.push(readFileSync(join(p, n))); }
  return out.map((b) => ({ b, h: sha(b) })).sort((x, y) => (x.h < y.h ? -1 : 1));
}
function specOf(kind, slot, b, h) {
  if (kind === 'p6') {
    const px = parseXER(decodeXERBytes(b)), file = F.xerFile(px), { tables, features } = F.xerProfile(px);
    const projects = F.xerProjects(px).map(F.shapeOf).sort((x, y) => (x.network + x.wbsShape.join() < y.network + y.wbsShape.join() ? -1 : 1));
    return { slot, kind, sha256: h, bytes: b.length, tables, features, shape: { file: F.shapeOf(file), projects }, strings: F.stringHashes(file) };
  }
  const d = sprjToSpiderJSON(b, { name: 'x' }), g = F.sprjProject(d), { tables, features } = F.sprjProfile(d);
  return { slot, kind, sha256: h, bytes: b.length, tables, features, shape: F.shapeOf(g), strings: F.stringHashes(g) };
}
function buildAll() {
  const slots = [];
  for (const kind of Object.keys(KINDS)) vendorFiles(kind).forEach(({ b, h }, i) => slots.push(specOf(kind, KINDS[kind].prefix + '-' + String(i + 1).padStart(2, '0'), b, h)));
  return slots;
}
const fileOf = (s) => join(SPEC, s.kind, s.slot + '.json');
const vendorPresent = Object.keys(KINDS).every((k) => vendorFiles(k).length === KINDS[k].count);

if (process.argv.includes('--write')) {
  if (!vendorPresent) { console.log('vendor folder incomplete: nothing written'); process.exit(1); }
  const slots = buildAll();
  for (const s of slots) { mkdirSync(join(SPEC, s.kind), { recursive: true }); writeFileSync(fileOf(s), JSON.stringify(s) + '\n'); }
  writeFileSync(join(SPEC, 'index.json'), JSON.stringify({ card: 'T-DEMO-02', slots: slots.map(({ slot, kind, sha256 }) => ({ slot, kind, sha256 })) }, null, 1) + '\n');
  console.log(`wrote ${slots.length} slots`);
}

// ---- 2. every slot present with the required fields
console.log('demos/spec');
const index = existsSync(join(SPEC, 'index.json')) ? JSON.parse(readFileSync(join(SPEC, 'index.json'), 'utf8')) : { slots: [] };
for (const kind of Object.keys(KINDS)) {
  const ids = index.slots.filter((s) => s.kind === kind).map((s) => s.slot), want = Array.from({ length: KINDS[kind].count }, (_, i) => KINDS[kind].prefix + '-' + String(i + 1).padStart(2, '0'));
  check(ids.join() === want.join(), `index lists ${want.length} ${kind} slots in order`);
}
check(new Set(index.slots.map((s) => s.sha256)).size === index.slots.length && index.slots.every((s) => F.HEX64.test(s.sha256)), 'every slot has its own SHA-256');
const committed = index.slots.map((s) => (existsSync(fileOf(s)) ? JSON.parse(readFileSync(fileOf(s), 'utf8')) : null));
const isShape = (x) => x && Number.isInteger(x.acts) && Number.isInteger(x.links) && Number.isInteger(x.wbs) && Array.isArray(x.wbsShape) && F.HEX64.test(x.network);
const missing = index.slots.filter((s, i) => {
  const c = committed[i];
  if (!c || c.slot !== s.slot || c.kind !== s.kind || c.sha256 !== s.sha256 || !Number.isInteger(c.bytes) || !c.features) return true;
  if (!Object.keys(c.tables || {}).length || !Object.values(c.tables).every((t) => Number.isInteger(t.rows) && Array.isArray(t.fields) && t.enums && typeof t.enums === 'object')) return true;
  if (!(c.kind === 'p6' ? isShape(c.shape.file) && Array.isArray(c.shape.projects) && c.shape.projects.length && c.shape.projects.every(isShape) : isShape(c.shape))) return true;
  return !Array.isArray(c.strings) || c.strings.some((h, j) => !F.HEX64.test(h) || (j && c.strings[j - 1] >= h));
});
check(!missing.length, `every slot file has sha256, bytes, tables (rows / fields / enums), features, shape, sorted strings${missing.length ? ' — ' + missing.map((s) => s.slot).join(', ') : ''}`);

// ---- 3. allowed kinds only
const bad = [];
function scan(v, path, kind) {
  if (bad.length > 10) return;
  if (typeof v === 'number') { if (!Number.isFinite(v)) bad.push(path); return; }
  if (typeof v === 'boolean') return;
  if (typeof v === 'string') {
    const enumAt = /\.enums\.[^.]+\.\d+$/.test(path) || /\.udfByTable\.[^.]+\.\d+$/.test(path);
    const ok = F.HEX64.test(v) || (path.endsWith('.slot') && SLOT.test(v)) || (path.endsWith('.kind') && v in KINDS) || (/\.fields\.\d+$/.test(path) && ID.test(v))
      || (enumAt && (kind === 'p6' ? F.P6_ENUM.test(v) : F.SPIDER_ENUM.has(v))) || (path === 'index.card' && v === 'T-DEMO-02');
    if (!ok) bad.push(path);
    return;
  }
  if (Array.isArray(v)) { v.forEach((x, i) => scan(x, path + '.' + i, kind)); return; }
  if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      const tableKey = /\.tables$/.test(path), okKey = tableKey ? (kind === 'p6' ? /^[A-Z][A-Z0-9_]*$/ : /^[a-z][A-Za-z0-9_]*$/).test(k) : ID.test(k);
      if (!okKey) bad.push(path + '[key]');
      scan(x, path + '.' + k, kind);
    }
    return;
  }
  bad.push(path);
}
scan(index, 'index', null);
committed.forEach((c, i) => c && scan(c, index.slots[i].slot, c.kind));
check(!bad.length, `every spec value is a hash, a count, a slot id / kind, a table / field name or a schema enumeration code${bad.length ? ' — ' + bad.slice(0, 5).join(', ') : ''}`);
const vendorHashes = new Set(committed.flatMap((c) => (c ? c.strings : [])));
const words = new Set(); // the file-derived words: field names and enumeration codes (table keys and feature names are this gate's own vocabulary)
for (const c of committed) for (const t of Object.values(c ? c.tables : {})) { t.fields.forEach((f) => words.add(f)); Object.values(t.enums).flat().forEach((v) => words.add(v)); }
const leaks = [...words].filter((w) => !F.HEX64.test(w) && F.stringHashes({ strings: [w] }).some((h) => vendorHashes.has(h)));
check(!leaks.length, `no field name or enumeration code equals a hashed vendor text (${words.size} distinct words checked)${leaks.length ? ' — ' + leaks.length + ' hit(s)' : ''}`);

// ---- 4. recompute
if (!vendorPresent) console.log('SKIP  vendor folder absent or incomplete: recompute not run');
else {
  const fresh = buildAll(), diff = fresh.filter((s, i) => JSON.stringify(s) !== JSON.stringify(committed[i]));
  check(!diff.length, `recomputing from the ${fresh.length} vendor files gives the committed spec${diff.length ? ' — differs: ' + diff.map((s) => s.slot).join(', ') : ''}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
