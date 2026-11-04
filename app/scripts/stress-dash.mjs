// AUTO-DASH step 6 (AD-30, AD-31): the stress run. Every one of the 300 templates (templateGen.js) is generated, filled and gated
// (gate.js) on every XER / XML schedule in AIRL_P6_DIR, read through the app's own reader (io/readSchedule.js). Node, no browser.
// Report: .local/autodash/stress-<date>.json and .md (git-ignored; holds file names). Console and anything shareable: file hashes only.
// Usage (from app/): node scripts/stress-dash.mjs [--limit N]   (exit 1 on any crash; SKIP when AIRL_P6_DIR is missing)
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import * as E from '../src/engine/engine.js';
import { readSchedule } from '../src/io/readSchedule.js';
import { generateTemplates, fillTemplate, tierOf } from '../src/dashboard/templateGen.js';
import { priceProject, emptyInputs } from '../src/analysis/timecost/costs.js';

export const hashOf = (s) => createHash('sha256').update(s).digest('hex').slice(0, 10);

/** the dashboard context of a read project: day 0, a baseline from the imported baseline dates, a cost plan from resource rates */
export function stressCtx(project, schedule, meta = {}) {
  const day0 = meta.day0 != null ? +new Date(meta.day0) : Date.UTC(2024, 6, 15), startIso = new Date(day0).toISOString().slice(0, 10);
  // the imported baseline project's dates, else the P6 target (planned) dates, as the import's targetIsBaseline option reads them
  const [s0, f0] = project.activities.some(a => a.blStart != null || a.blFinish != null) ? ['blStart', 'blFinish'] : ['tgtStart', 'tgtFinish'];
  const bl = project.activities.filter(a => a[s0] != null || a[f0] != null);
  const baseline = bl.length ? { S: Object.fromEntries(bl.map(a => [a.id, a[s0] ?? a[f0]])), F: Object.fromEntries(bl.map(a => [a.id, a[f0] ?? a[s0]])), makespan: Math.max(...bl.map(a => a[f0] ?? a[s0])), from: s0 } : null;
  // shortcut: cost = resource rate x units x duration (as test-dash-gen.mjs); swap for the project's own cost plan when the app stores one per file
  const rate = Object.fromEntries((project.resources || []).map(r => [r.id, +r.rate || 0]));
  const lumpSums = project.activities.map(a => ({ act: a.id, amount: Object.entries(a.req || {}).reduce((s, [k, u]) => s + u * (rate[k] || 0) * a.dur, 0) / 1000 })).filter(l => l.amount > 0);
  const priced = lumpSums.length ? priceProject(project, schedule, { ...emptyInputs(), lumpSums }, null).per : null;
  return { day0, startIso, baseline, priced };
}

/** one dataset { label, project, meta, bytes } -> its profile and per-template results; a throw anywhere is a crash with its stack */
export function stressOne({ label, project, meta = {}, bytes = 0 }, templates = generateTemplates()) {
  const out = { file: label, profile: null, templates: [], crashes: [] };
  let S, ctx;
  try { S = E.solveCPM(project); ctx = stressCtx(project, S, meta); }
  catch (e) { out.crashes.push({ where: 'schedule', stack: e.stack }); return out; }
  out.profile = { kind: meta.kind || 'demo', tier: tierOf(project, ctx), baseline: ctx.baseline ? (ctx.baseline.from === 'blStart' ? 'imported' : 'target dates') : 'none', cost: !!ctx.priced, activities: project.activities.length, bytes };
  for (const t of templates) {
    const t0 = performance.now();
    try {
      const { page, dropped, gate } = fillTemplate(t, project, S, ctx);
      const used = page.widgets.map(w => w.catalogue), primary = t.slots.map(s => s[0].catalogue);
      out.templates.push({ id: t.id, tier: t.tier, pass: gate.pass, rules: gate.failures.map(f => f.rule), fallbacks: primary.filter(c => !used.includes(c)).length,
        dropped: dropped.map(d => primary[d.slot] + ': ' + d.why), fellBack: primary.filter(c => !used.includes(c)), msPerTile: (performance.now() - t0) / t.slots.length });
    } catch (e) { out.crashes.push({ where: t.id, stack: e.stack }); }
  }
  return out;
}

/** results -> the summary that may be shared: counts only */
export function summarise(results) {
  const all = results.flatMap(r => r.templates), pct = (a, b) => (b ? Math.round(1000 * a / b) / 10 : 0);
  const rules = {}; for (const t of all) for (const r of t.rules) rules[r] = (rules[r] || 0) + 1;
  const fits = results.flatMap(r => r.templates.filter(t => r.profile && t.tier <= r.profile.tier)); // PRD AD-30: >= 90 % where the data tier allows the template
  return { files: results.length, runs: all.length, passRate: pct(all.filter(t => t.pass).length, all.length), tierFitRuns: fits.length, tierFitPassRate: pct(fits.filter(t => t.pass).length, fits.length), fallbackRate: pct(all.reduce((s, t) => s + t.fallbacks, 0), all.length * 7),
    crashes: results.reduce((s, r) => s + r.crashes.length, 0), msPerTile: Math.round(100 * all.reduce((s, t) => s + t.msPerTile, 0) / (all.length || 1)) / 100, rules };
}

const profileKey = (p) => (p.cost ? 'cost' : 'no cost') + ', ' + (p.baseline !== 'none' ? 'baseline' : 'no baseline');
/** [profile, catalogue row] pairs where the primary tile fell back on every template that asks for it, on every file of that profile */
export function lessonsOf(results) {
  const fell = {}, files = {};
  for (const r of results) if (r.profile) {
    const p = profileKey(r.profile); (files[p] ||= new Set()).add(r.file);
    for (const t of r.templates) for (const c of t.fellBack) (fell[p + '|' + c] ||= new Set()).add(r.file);
  }
  return Object.entries(fell).filter(([k, s]) => s.size === files[k.split('|')[0]].size).map(([k]) => k.split('|')).sort();
}

function readFolder(dir, limit) {
  return readdirSync(dir).filter(f => /\.(xer|xml)$/i.test(f)).sort().slice(0, limit).map(f => {
    const buf = readFileSync(dir + f), label = hashOf(f);
    try { const r = readSchedule(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), f); return { label, name: f, project: r.project, meta: { ...r.meta, kind: r.kind }, bytes: buf.length }; }
    catch (e) { return { label, name: f, importError: e.message, bytes: buf.length }; }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { P6_DIR } = await import('./fixtures.mjs');
  if (!existsSync(P6_DIR)) { console.log('SKIP  AIRL_P6_DIR missing'); process.exit(0); }
  const li = process.argv.indexOf('--limit'), limit = li > 0 ? +process.argv[li + 1] : undefined;
  const T = generateTemplates(), results = [], names = {}, importErrors = [];
  for (const d of readFolder(P6_DIR, limit)) {
    names[d.label] = d.name;
    if (d.importError) { importErrors.push({ file: d.label, error: d.importError }); console.log(d.label + '  import refused'); continue; }
    const t0 = Date.now(), r = stressOne(d, T), s = summarise([r]), p = r.profile || {};
    results.push(r);
    console.log(d.label + '  ' + p.kind + ' D' + p.tier + ' ' + p.activities + ' acts  pass ' + s.passRate + ' % (tier-fit ' + s.tierFitPassRate + ' % of ' + s.tierFitRuns + ')  fallback ' + s.fallbackRate + ' %  crashes ' + s.crashes + '  ' + (Date.now() - t0) + ' ms');
  }
  const sum = summarise(results), lessons = lessonsOf(results), date = new Date().toISOString().slice(0, 10), dir = new URL('../../.local/autodash/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  writeFileSync(new URL('stress-' + date + '.json', dir), JSON.stringify({ date, summary: sum, lessons, importErrors, names, results }, null, 1));
  const fence = '`'.repeat(3), row = (r) => { const s = summarise([r]), p = r.profile || {}; return ['', r.file, names[r.file], p.kind, 'D' + p.tier, p.baseline, p.cost, p.activities, s.passRate, s.fallbackRate, s.crashes, ''].join(' | ').trim(); };
  writeFileSync(new URL('stress-' + date + '.md', dir), ['# AUTO-DASH stress run ' + date, '', 'Local only: this file holds file names.', '', fence, JSON.stringify(sum, null, 1), fence, '',
    '| hash | file | kind | tier | baseline | cost | acts | pass % | fallback % | crashes |', '|---|---|---|---|---|---|---|---|---|---|', ...results.map(row),
    '', '## Import refused', ...importErrors.map(e => '- ' + e.file + ' ' + names[e.file] + ': ' + e.error),
    '', '## Lessons (profile | tile that always falls back)', ...lessons.map(l => '- ' + l.join(' | ')),
    '', '## Crashes', ...results.flatMap(r => r.crashes.map(c => '### ' + r.file + ' ' + c.where + '\n' + fence + '\n' + c.stack + '\n' + fence))].join('\n'));
  console.log('\n' + JSON.stringify(sum) + '\nimport refused ' + importErrors.length + '; lessons ' + lessons.length + '; report .local/autodash/stress-' + date + '.{json,md}');
  process.exit(sum.crashes ? 1 : 0);
}
