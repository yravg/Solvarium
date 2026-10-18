// Acumen Fuse golden gate (optional): scores SchedMate's Fuse metrics (src/analysis/quality/fuse.js) against the owner's Fuse exports.
// Evidence = a ribbon xlsx exported from Fuse (sheet 'Ribbon Analysis': 'Primary Formula Analysis' and 'Secondary Formula Analysis'
// rows, Score column; sheet 'Phase Analysis': year phases and their Score), the XER that workbook analysed, the XER of the previous update (Fuse's baseline) and the .afw workbook that holds the metric
// definitions (read with io/afw.js; the owner's own metric groups are never copied into the repo).
// Map (outside git): AIRL_FUSE_MAP = a JSON file, or the keys 'fuse-*' of scripts/fixtures.local.json:
//   { "fuse-a": { "xlsx": "<abs path>", "xer": "<abs path>", "baseline": "<abs path>", "afw": "<abs path>", "group": "<metric group name>" } }
// No map / a missing file = SKIP (exit 0). Prints cells compared / equal / % per metric; fails below 100 % (FUSE_GOLDEN_STRICT=0 only reports).
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { unzipSync, strFromU8 } from 'fflate';
import { parseXER, decodeXERBytes } from '../src/io/xer.js';
import { readAfwMetrics } from '../src/io/afw.js';
import { fuseRowsFromXer, evalMetric, fuseScore, fusePhases, phaseRows } from '../src/analysis/quality/fuse.js';

const LOCAL = new URL('./fixtures.local.json', import.meta.url);
const mapFile = process.env.AIRL_FUSE_MAP && existsSync(process.env.AIRL_FUSE_MAP) ? process.env.AIRL_FUSE_MAP : existsSync(LOCAL) ? LOCAL : null;
const all = mapFile ? JSON.parse(readFileSync(mapFile, 'utf8')) : {};
const keys = Object.keys(all).filter(k => k.startsWith('fuse-') && all[k] && typeof all[k] === 'object');
const usable = keys.filter(k => ['xlsx', 'xer', 'afw'].every(f => all[k][f] && existsSync(all[k][f])));
if (!usable.length) { console.log('SKIP test-fuse-golden: no Fuse fixtures (AIRL_FUSE_MAP or fuse-* keys in fixtures.local.json)'); process.exit(0); }

// --- a minimal xlsx sheet reader (shared strings + inline values), enough for Fuse's ribbon exports
export function readSheet(path, name) {
  const z = unzipSync(new Uint8Array(readFileSync(path)));
  const txt = (p) => (z[p] ? strFromU8(z[p]) : '');
  const sst = [...txt('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join(''));
  const wb = txt('xl/workbook.xml'), rels = txt('xl/_rels/workbook.xml.rels');
  const sheet = [...wb.matchAll(/<sheet [^>]*name="([^"]*)"[^>]*r:id="([^"]*)"/g)].find(m => m[1] === name);
  if (!sheet) return [];
  const target = new RegExp('Id="' + sheet[2] + '"[^>]*Target="([^"]*)"').exec(rels) || new RegExp('Target="([^"]*)"[^>]*Id="' + sheet[2] + '"').exec(rels);
  const xml = txt('xl/' + target[1].replace(/^\/?xl\//, ''));
  const col = (ref) => [...ref].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  return [...xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(r => {
    const out = [];
    let k = -1; // SpreadsheetGear (Fuse's writer) leaves out the cell references: a cell without r= is the next column
    for (const c of r[1].matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const a = c[1] || '', ref = /\sr="([A-Z]+)\d+"/.exec(a);
      k = ref ? col(ref[1]) : k + 1;
      const t = /\st="([^"]*)"/.exec(a), v = /<v>([\s\S]*?)<\/v>/.exec(c[2] || ''), is = /<t[^>]*>([\s\S]*?)<\/t>/.exec(c[2] || '');
      out[k] = t && t[1] === 's' ? sst[+v[1]] : t && t[1] === 'inlineStr' ? (is ? is[1] : '') : t && t[1] === 'str' ? (v ? v[1] : '') : v ? +v[1] : null;
    }
    return out;
  });
}
function ribbonExport(path) {
  const rows = readSheet(path, 'Ribbon Analysis');
  const at = (label) => rows.findIndex(r => r && r[0] === label);
  const block = (i) => { const head = rows.find((r, j) => j > i && r && r[2] != null) || [], data = rows.find((r, j) => j > i && r && r[0] === 'Ribbons'); return { head, data }; };
  const p = block(at('Primary Formula Analysis')), s = block(at('Secondary Formula Analysis'));
  const group = (rows.find(r => r && r[0] && !/^(Deltek|Workbook:|Created|Ribbon Analysis)/.test(r[0])) || [])[0];
  const metrics = [];
  for (let c = 2; c < p.head.length; c++) if (p.head[c]) metrics.push({ name: String(p.head[c]).trim(), primary: p.data && p.data[c], secondary: s.data && s.data[c] });
  return { group, metrics };
}
// sheet 'Phase Analysis': the phase labels (the row under 'Time Line') and the Score row of the primary block
function phaseExport(path) {
  const rows = readSheet(path, 'Phase Analysis'), i = rows.findIndex(r => r && r[0] === 'Primary Formula Analysis');
  if (i < 0) return null;
  const j = rows.findIndex((r, k) => k > i && r && r[2] === 'Time Line'), score = rows.find((r, k) => k > i && r && r[0] === 'Phase Analyzer' && r[1] === 'Score');
  return j < 0 ? null : { labels: rows[j + 1].slice(2).map(String), score: (score || []).slice(2) };
}
// an export cell shows the value rounded to its display format: compare at the export's decimals
const decimals = (v) => { const s = String(v); return s.includes('e') ? 10 : (s.split('.')[1] || '').length; };
const same = (ours, theirs) => {
  if (theirs == null || theirs === '') return ours == null;
  if (typeof theirs === 'string') return String(ours) === theirs;
  if (typeof ours !== 'number') return false;
  const d = decimals(theirs);
  return Math.abs(Math.round(ours * 10 ** d) / 10 ** d - theirs) < 10 ** -d / 2 + 1e-9;
};
const xerOf = (p) => parseXER(decodeXERBytes(new Uint8Array(readFileSync(p))));

const score = {}; // metric -> { n, ok }
let fails = 0;
for (const key of usable) {
  const fx = all[key];
  const exp = ribbonExport(fx.xlsx);
  const bytes = readFileSync(fx.afw);
  const lib = readAfwMetrics(new Uint8Array(bytes[0] === 0x1f ? gunzipSync(bytes) : bytes));
  const grp = lib.groups.find(g => g.name === (fx.group || exp.group));
  if (!grp) { console.log(key, "SKIP: group not in the workbook", JSON.stringify(exp.group)); continue; }
  const { rows, project } = fuseRowsFromXer(xerOf(fx.xer), { baseline: fx.baseline && existsSync(fx.baseline) ? xerOf(fx.baseline) : null });
  const vars = { floatcriticality: fx.floatCriticality ?? 30 }; // ASSUMED: the workbooks' Float Criticality is 30 days (all six goldens match with it)
  const line = [];
  const tally = (name, pairs) => {
    const s = score[name] || (score[name] = { n: 0, ok: 0 });
    for (const [ours, theirs] of pairs) {
      if (theirs === undefined) continue;
      s.n++; if (same(ours, theirs)) s.ok++; else { fails++; line.push(name + ' ' + fmt(ours) + ' vs ' + theirs); }
    }
  };
  const shown = [];
  for (const e of exp.metrics) {
    const m = grp.metrics.find(x => x.name.trim() === e.name);
    if (!m) continue;
    const r = evalMetric(m, rows, project, vars);
    shown.push([m, r]);
    tally(e.name, [[r.primary, e.primary], [r.secondary, e.secondary]]);
  }
  // Score: the record-based score over the metrics of the view, exported as a whole percent (blank on the secondary row)
  const pct = (v) => (v == null ? 'N/A' : Math.round(100 * v));
  const sc = exp.metrics.find(e => e.name === 'Score');
  if (sc) tally('Score', [[pct(fuseScore(shown.map(x => x[0]), shown.map(x => x[1]), rows)), sc.primary], [null, sc.secondary]]);
  // Phase Analyzer: the year phases and their Score (N/A when no metric of the group applies to phases)
  const pe = phaseExport(fx.xlsx);
  if (pe) {
    const ph = fusePhases(rows), pm = grp.metrics.filter(m => m.appliesToPhases !== false);
    tally('Phase labels', pe.labels.map((t, i) => [ph[i] ? ph[i].label : null, t]));
    tally('Phase Score', pe.score.map((t, i) => [ph[i] ? pct(fuseScore(pm, pm.map(m => evalMetric(m, rows, project, vars, ph[i])), phaseRows(rows, ph[i]))) : null, t]));
  }
  console.log(key, rows.length, 'activities', line.length ? 'MISMATCH ' + line.join(' | ') : 'all equal');
}
function fmt(v) { return typeof v === 'number' ? +v.toFixed(4) : String(v); }
let N = 0, OK = 0;
console.log('\nmetric'.padEnd(46) + 'cells  equal      %');
for (const [k, s] of Object.entries(score)) { N += s.n; OK += s.ok; console.log(k.padEnd(45) + String(s.n).padStart(5) + String(s.ok).padStart(7) + (100 * s.ok / s.n).toFixed(1).padStart(7)); }
console.log('TOTAL'.padEnd(45) + String(N).padStart(5) + String(OK).padStart(7) + (N ? (100 * OK / N).toFixed(1) : '0').padStart(7));
// every metric, Score and phase cell matches Fuse on every fixture (288 / 288), so a mismatch fails the gate; FUSE_GOLDEN_STRICT=0 only reports
if (process.env.FUSE_GOLDEN_STRICT !== '0' && fails) process.exit(1);
