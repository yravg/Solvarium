// OPT-020 benchmark, Spider side: AIRL levelled makespan vs the makespan Spider Project itself stored in an exported .json.
//   AIRL_SPIDER_BENCH_DIR  folder of Spider JSON exports (default: E:/devSchedule/Generative Scheduler/outputs/spider-import-cache) plus
//                          the owner's "SP Demo" folder (1km_road_1..5.json, resource-levelled by Spider)
//   node scripts/bench-spider.mjs [--json=out.json]
// Spider value = latest finish day of the real activities in the file (days from the first start, calendar days as Spider writes them).
// AIRL value = best of the 5 one-shot priority rules on the SAME project imported by spiderToProject (day-grid, resources and links as read).
// CAVEATS (read before quoting): Spider schedules on minutes with shift calendars, resource calendars and variable loads; the day-grid import keeps
// none of those, and "CPM" exports still carry resources, so AIRL levels them while Spider's CPM export did not (rows marked CPM are shown, not scored).
// Several files are in-progress snapshots (actuals / data date), where Spider's finish includes progress that AIRL's grid plan does not.
// Treat this table as indicative on 14 tiny projects, not as a benchmark of Spider's optimiser. Spider's own RSC is reproduced by the minute engine
// (test:spider-rsc), not by AIRL.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import * as SP from '../src/io/spider.js';

const DIRS = [process.env.AIRL_SPIDER_BENCH_DIR || 'E:/devSchedule/Generative Scheduler/outputs/spider-import-cache/', 'C:/Users/Enrico D. Marlon/OneDrive/(88) NexPlan Solutions/P6/(0) All P6/SP Demo/']
  .map(d => d.replace(/\\/g, '/').replace(/\/?$/, '/'));
const RULES = ['LST', 'LFT', 'SLK', 'ES', 'MTS'];
const pct = (a, b) => (b ? (a - b) / b * 100 : null);

export function runFile(file) {
  const { project, meta } = SP.spiderToProject(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  let mx = -Infinity, mn = Infinity;
  for (const a of project.activities) { const s = meta.spiderDates[a.id]; if (!s || s.synthetic || s.finDay == null) continue; mx = Math.max(mx, s.finDay); mn = Math.min(mn, s.startDay); }
  let best = Infinity; const per = {};
  for (const r of RULES) { const x = E.airl(project, E.makeOrder(project, r)); per[r] = x.makespan; if (x.ok && !(x.overloads || []).length && x.makespan < best) best = x.makespan; }
  return { n: project.activities.length, res: project.resources.length, spider: mx - mn, cpm: E.solveCPM(project).makespan, airl: best, per };
}
export function collect() {
  const rows = [];
  for (const d of DIRS) if (existsSync(d)) for (const f of readdirSync(d).filter(f => /\.json$/i.test(f)).sort()) {
    if (/^spider|^\./.test(f)) continue;
    try { const r = runFile(d + f); const kind = /CPM/i.test(f) ? 'CPM' : (/RSC|road_\d/i.test(f) ? 'levelled' : 'other'); rows.push({ file: f, kind, ...r }); } catch (e) { rows.push({ file: f, kind: 'error', error: e.message }); }
  }
  return rows;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rows = collect(), ok = rows.filter(r => !r.error);
  console.log('file'.padEnd(56) + 'kind      n  res  Spider  CPM  AIRL  AIRL vs Spider %');
  for (const r of ok) console.log(r.file.padEnd(55) + ` ${r.kind.padEnd(8)} ${String(r.n).padStart(3)} ${String(r.res).padStart(3)} ${String(r.spider).padStart(7)} ${String(r.cpm).padStart(4)} ${String(r.airl).padStart(5)}  ${pct(r.airl, r.spider).toFixed(1).padStart(8)}`);
  for (const k of ['levelled', 'CPM']) {
    const rs = ok.filter(r => r.kind === k); if (!rs.length) continue;
    const g = rs.map(r => pct(r.airl, r.spider));
    console.log(`${k}: ${rs.length} files, average AIRL vs Spider ${(g.reduce((s, x) => s + x, 0) / g.length).toFixed(1)} %, AIRL shorter ${rs.filter(r => r.airl < r.spider).length}, equal ${rs.filter(r => r.airl === r.spider).length}, longer ${rs.filter(r => r.airl > r.spider).length}`);
  }
  console.log('CPM-kind rows: Spider did not level them, AIRL does: not a like-for-like comparison. Day-grid import is lossy: see header caveats.');
  const jo = (process.argv.find(a => a.startsWith('--json=')) || '').slice(7); if (jo) writeFileSync(jo, JSON.stringify(rows, null, 1));
}
