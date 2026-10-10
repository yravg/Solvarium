// Spider native .sprj importer (io/sprj.js): refusals always run; the real-file gate reads AIRL_SPRJ_DIR (default: the owner's probe pack) and SKIPS without it.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { sprjToSpiderJSON, isSprj, SPRJ_MAGIC } from '../src/io/sprj.js';
import { readSchedule, detectFormat } from '../src/io/readSchedule.js';
import { guardUpload } from '../src/io/uploadGuard.js';
import { networkFromSpider } from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';

let fail = 0;
const check = (ok, msg) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const thrown = (f) => { try { f(); return null; } catch (e) { return e; } };

// ---- always: refusals
const junk = new Uint8Array(200).fill(7), magic = new Uint8Array(200); new DataView(magic.buffer).setUint32(0, SPRJ_MAGIC, true);
check(!isSprj(junk) && isSprj(magic), 'isSprj checks the magic 0x2E539A16');
check(/magic/.test(thrown(() => sprjToSpiderJSON(junk))?.message || ''), 'wrong magic is refused by name');
check(!!guardUpload(junk, 'x.001.sprj') && guardUpload(magic, 'x.001.sprj') === null, 'upload guard: .sprj needs the magic');
check(detectFormat(magic, 'x.sprj').kind === 'SPJ', 'detectFormat: magic -> SPJ');
const bare = sprjToSpiderJSON(magic);
check(bare._decoder.status === 'ERROR' && bare._decoder.errors.length > 0, 'a file with the magic but no tables is ERROR, never OK');
check(/not read/.test(thrown(() => readSchedule(magic.buffer, 'x.sprj'))?.message || ''), 'readSchedule refuses an ERROR decode with the reason');

// ---- real files
const DIR = process.env.AIRL_SPRJ_DIR || 'E:/devReference/Spider Import/Grok files/Spider-Probes-Pack/Spider-Probes-Pack';
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : /\.sprj$/i.test(n) ? [p] : []; });
if (!existsSync(DIR)) console.log(`SKIP  no .sprj folder at ${DIR}`);
else {
  const files = walk(DIR);
  let n = 0, bad = [];
  for (const f of files) {
    const bytes = new Uint8Array(readFileSync(f)), j = sprjToSpiderJSON(bytes, { name: f });
    if (j._decoder.status === 'ERROR') { bad.push(f + ': ' + j._decoder.errors[0]); continue; }
    const r = readSchedule(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), f.split(/[\/]/).pop());
    const real = r.project.activities.filter((a) => !a.spider?.synthetic).length;
    if (r.kind !== 'SPJ' || real !== j.activities.length) bad.push(`${f}: ${real} project activities vs ${j.activities.length} decoded`);
    const nc = new Set((j.costs || []).map((c) => String(c.Code))).size, got = ((r.project.ext && r.project.ext.F32 && r.project.ext.F32.components) || []).filter((c) => c.id.startsWith('sp_')).length;
    if (nc !== got) bad.push(`${f}: ${nc} cost components decoded vs ${got} in the cost model`);
    n++;
  }
  check(files.length > 0 && !bad.length, `${n}/${files.length} real .sprj files decode and open with the decoder's activity count${bad.length ? ' — ' + bad.slice(0, 3).join(' | ') : ''}`);
  const one = files.find((f) => /Bridge_link\.001\.sprj$/.test(f));
  if (one) {
    const j = sprjToSpiderJSON(new Uint8Array(readFileSync(one)));
    check(j.activities.length === 36 && j._decoder.status === 'OK' && j.links.length > 0 && j.calendars.length > 0, 'Bridge_link.001: 36 activities, links and calendars, status OK');
  }
}
// ---- sibling pairs: a native .sprj against the JSON export of the same saved project (Spider's own export is the ground truth).
// AIRL_SPRJ_DEMO_DIR (default: the owner's SP Demo folder) holds 1km_road_CPM.00N.sprj + 1km_road_CPM_N.json (and RSCOptPlus); SKIPs without it.
const DEMO = process.env.AIRL_SPRJ_DEMO_DIR || 'C:/Users/Enrico D. Marlon/OneDrive/(88) NexPlan Solutions/P6/(0) All P6/SP Demo';
const pairs = [];
if (existsSync(DEMO)) for (const base of ['1km_road_CPM', '1km_road_RSCOptPlus']) for (let n = 1; n <= 5; n++) {
  const s = join(DEMO, `${base}.00${n}.sprj`), j = join(DEMO, `${base}_${n}.json`);
  if (existsSync(s) && existsSync(j)) pairs.push({ name: `${base} v${n}`, s: sprjToSpiderJSON(new Uint8Array(readFileSync(s))), j: JSON.parse(readFileSync(j, 'utf8')) });
}
if (!pairs.length) console.log(`SKIP  no sibling .sprj/.json pairs at ${DEMO}`);
else {
  const bad = (f) => pairs.flatMap((p) => f(p).map((m) => `${p.name}: ${m}`));
  const cnt = (tables) => bad((p) => tables.filter((t) => (p.s[t] || []).length !== (p.j[t] || []).length).map((t) => `${t} ${(p.s[t] || []).length} vs ${(p.j[t] || []).length}`));
  const same = (t, key, fields) => bad((p) => {
    const jm = new Map((p.j[t] || []).map((r) => [key(r), r])), out = [];
    for (const r of p.s[t] || []) { const o = jm.get(key(r)); if (!o) { if (fields.some((f) => r[f] !== undefined)) out.push(`${t} ${key(r)} not in the JSON`); continue; } for (const f of fields) if (o[f] !== undefined && String(r[f] ?? '') !== String(o[f])) out.push(`${t} ${key(r)} ${f} ${r[f]} vs ${o[f]}`); }
    return out;
  });
  const inputs = (rows) => (rows || []).filter((r) => r.Fix !== undefined || r.Hour !== undefined).length;
  const res = (label, m) => check(!m.length, `${pairs.length} sibling pairs: ${label}${m.length ? ' — ' + m.slice(0, 3).join(' | ') : ''}`);
  // Number / NumPlan: a Productivity assignment may carry no Number tag in the file (the JSON then shows the resource's), so only a value that is there must agree
  const nums = (rows) => (rows || []).filter((r) => r.Number !== undefined).length;
  res('assignment Number / Load / TeamCode equal', [...same('assigns', (r) => r.OperCode + '|' + r.ResCode, ['Load', 'TeamCode']), ...bad((p) => (nums(p.s.assigns) < 0.8 * nums(p.j.assigns) ? ['assigns with a Number ' + nums(p.s.assigns) + ' vs ' + nums(p.j.assigns)] : [])), ...bad((p) => { const jm = new Map(p.j.assigns.map((r) => [r.OperCode + '|' + r.ResCode, r])); return p.s.assigns.filter((r) => { const o = jm.get(r.OperCode + '|' + r.ResCode); return o && o.Number !== undefined && r.Number !== undefined && r.Number !== o.Number; }).map((r) => 'Number differs on ' + r.OperCode + '|' + r.ResCode); })]);
  res('cost inputs (Fix, Hour) of activities, assignments and resources equal', [
    ...same('activitiesCosts', (r) => r.OperCode + '|' + r.CostCode, ['Fix', 'Hour']),
    ...same('assignsCosts', (r) => r.OperCode + '|' + r.ResCode + '|' + r.CostCode, ['Fix', 'Hour']),
    ...same('resourcesCosts', (r) => r.ResCode + '|' + r.CostCode, ['Fix', 'Hour']),
    ...bad((p) => ['activitiesCosts', 'assignsCosts', 'resourcesCosts'].filter((k) => inputs(p.s[k]) !== inputs(p.j[k])).map((k) => `${k} inputs ${inputs(p.s[k])} vs ${inputs(p.j[k])}`))]);
  res('user fields and their values', cnt(['userFields', 'userFieldsValues']));
  res('structure objects (OBS, MBS, WBS) and cost centre members', cnt(['obsObjects', 'mbsObjects', 'wbsObjects', 'costCentersCont', 'resCentersCont']));
  res('crew and skill members', cnt(['resourcesMultsCont', 'resourcesSkillsCont']));
  res('material consumption and prices', cnt(['resourcesMaterials', 'activitiesMaterials', 'assignsMaterials', 'materialsCosts']));
  // actuals (S1): a performance row sets FactStart / DurFact / VolFact, FactFin only when no work is left (Active keeps DurPlan / VolPlan = remaining)
  res('actuals FactStart / FactFin / DurFact / VolFact equal (Complete has FactFin, Active has none)', same('activities', (r) => r.Code, ['FactStart', 'FactFin', 'DurFact', 'VolFact']));
  // the progress rules on the sprj-derived network give the twin's ES / EF on every activity. Known exception: in CPM v2 the sprj stores drc DurPlan 125 (4000 / 32)
  // where the export has 148.148 (4000 / 27): the saved file and the export disagree on a productivity assignment, not an actual (drc has none in v2).
  const KNOWN = new Set(['1km_road_CPM v2: drc']);
  const slow = [];
  for (const p of pairs) {
    const an = networkFromSpider(p.s), a = solveTimeCpm(an), bn = networkFromSpider(p.j), b = solveTimeCpm(bn), ix = new Map(bn.tasks.map((t, i) => [t.code, i]));
    an.tasks.forEach((t, i) => { const k = ix.get(t.code); if (k != null && (a.ES[i] !== b.ES[k] || a.EF[i] !== b.EF[k])) slow.push(`${p.name}: ${t.code}`); });
  }
  res('progress CPM of the .sprj equals its JSON twin (ES / EF of every activity)', slow.filter((x) => !KNOWN.has(x)));
}

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
