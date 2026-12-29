// Deltek Acumen Risk files (ACC-RISK.1). Pure readers, no React, no DOM:
//   .uncertaintytemplate  <RiskDistributionTemplate>: the Uncertainty Factor Editor's named spreads (Min / Mode / Max in %
//                         of the remaining duration, shape, Mean and StandardDeviation for Normal);
//   .eventtemplate        <RiskEventTemplate>: the Risk Matrix (impact ranges per impact type, probability ranges, scores),
//                         also stored as the 'Template' sheet of a risk-register export;
//   Excel exports of the S3 // Risk tab: 'Activity Uncertainty' (Import / Publish > Excel > Activity Uncertainty) and the
//                         risk register (sheets Events, Links, Mitigation Steps, Template).
// Formats read from the owner's Acumen 8.x files; field meanings from the Acumen 8.11 help (Distribution Types, Risk Register
// Field Descriptions, Monte Carlo Simulation Engine, Absolute Mapping).
import { safeUnzip } from './safeZip.ts';
import { colToIdx, listSheets, parseSharedStrings, toU8, unxml } from './xlsxGantt.js';

const text = (s: any) => (typeof s === 'string' ? s : new TextDecoder().decode(toU8(s))).replace(/^\uFEFF/, '').replace(/_x000D_/gi, '');
const tags = (x: any, name: any) => [...x.matchAll(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'g'))].map(m => m[1]);
const one = (x: any, name: any) => { const v = tags(x, name)[0]; return v == null ? null : unxml(v.trim()); };
const num = (v: any) => (v == null || v === '' ? null : Number.isFinite(+v) ? +v : null);

// Acumen shape names -> sample.js / acumen.js shape codes ('None' = no uncertainty on the activity).
export const SHAPES: Record<string, string> = { Triangle: 'tri', BetaPert: 'pert', Uniform: 'uni', Normal: 'normal', TriGen: 'trigen' };
export const shapeOf = (s: any) => SHAPES[String(s || '').replace(/\s+/g, '')] || null;

/** .uncertaintytemplate -> { size, items: [{ index, name, shape, min, mode, max, mean, sd }] } (values in % of the remaining duration). */
export function parseUncertaintyTemplate(src: any) {
  const x = text(src);
  if (!/<RiskDistributionTemplate[\s>]/.test(x)) throw new Error('Not an Acumen uncertainty template (no RiskDistributionTemplate)');
  const items = tags(x, 'TemplatedRiskDistribution').map(t => ({
    index: num(one(t, 'Index')), name: one(t, 'Name'), shape: shapeOf(one(t, 'Type')), type: one(t, 'Type'),
    min: num(one(t, 'Min')), mode: num(one(t, 'Mode')), max: num(one(t, 'Max')), mean: num(one(t, 'Mean')), sd: num(one(t, 'StandardDeviation')),
  }));
  return { size: num(one(x, 'Size')) ?? items.length, items };
}

/**
 * .eventtemplate (or a register export's Template sheet) -> the Risk Matrix:
 * { impacts: [{ name, type, relative, prefix, suffix, cells: [{ index, name, value }] }], ranges: [impact range names],
 *   probs: [{ name, min, max, scores: { [impact range name]: score } }],
 *   thresholds: [{ color: '#RRGGBB', upTo: score, null on the last band }] (Risk Register Color Thresholds, Threshold HexColor
 *               ARGB / UpperBound; the help's Green <= 8, Yellow <= 16, Red when the file has none) }
 */
export function parseEventTemplate(src: any) {
  const x = text(src);
  if (!/<RiskEventTemplate[\s>]/.test(x)) throw new Error('Not an Acumen risk matrix (no RiskEventTemplate)');
  const impacts = tags(x, 'RiskImpact').map(t => ({
    name: one(t, 'Name'), type: one(t, 'Type'), relative: one(t, 'IsRelative') === 'true', prefix: one(t, 'Prefix') || '', suffix: one(t, 'Suffix') || '',
    cells: tags(t, 'ImpactCell').map(c => ({ index: num(one(c, 'Index')), name: one(c, 'ImpactName'), value: num(one(c, 'Value')) })).sort((a: any, b: any) => (a.index || 0) - (b.index || 0)),
  }));
  const rangesX = tags(x, 'ImpactRanges')[0] || '';
  const probs = tags(x, 'RiskProbabilityImpact').map(t => ({
    name: one(t, 'Name'), min: num(one(t, 'MinValue')), max: num(one(t, 'MaxValue')),
    scores: Object.fromEntries(tags(t, 'ProbabilityImpactCell').map(c => [one(c, 'ImpactName'), num(one(c, 'Value'))])),
  }));
  const thresholds = tags(x, 'Threshold').map(t => ({ color: '#' + String(one(t, 'HexColor') || '').replace(/^#/, '').slice(-6), upTo: num(one(t, 'UpperBound')) }));
  return { impacts, ranges: tags(rangesX, 'string').map(s => unxml(s.trim())), probs, thresholds: thresholds.length ? thresholds : DEFAULT_THRESHOLDS };
}
export const DEFAULT_THRESHOLDS = [{ color: '#008000', upTo: 8 }, { color: '#FFFF00', upTo: 16 }, { color: '#FF0000', upTo: null }];
/** The Risk Register colour of a score: the first threshold band that holds it (null score = no colour). */
export const scoreColor = (thresholds: any, score: any) => (score == null ? null : ((thresholds || DEFAULT_THRESHOLDS).find((t: any) => t.upTo == null || score <= t.upTo) || {}).color || null);

/**
 * The value range a named impact level stands for (Monte Carlo Simulation Engine topic: "If you chose a Schedule Impact of
 * Medium (60d) and the Low is set to 40d, the implied impact range is between 41d and 60d"): lo = the level below's value
 * (0 under the first level), hi = the level's own value. A name the matrix does not hold (Acumen's 'Negligible') = no impact.
 * -> { lo, hi, relative } or null.
 */
export function impactRange(tpl: any, type: any, name: any) {
  const imp = tpl.impacts.find((i: any) => i.type === type || i.name === type);
  if (!imp) return null;
  const k = imp.cells.findIndex((c: any) => c.name === name);
  if (k < 0) return { lo: 0, hi: 0, relative: imp.relative };
  return { lo: k ? imp.cells[k - 1].value : 0, hi: imp.cells[k].value, relative: imp.relative };
}

/** Probability band -> { min, max } (fractions), or null when the matrix has no such row. */
export const probRange = (tpl: any, name: any) => { const p = tpl.probs.find((r: any) => r.name === name); return p ? { min: p.min, max: p.max } : null; };

/**
 * Risk score (Risk Register topic: "Acumen uses the probability indicator, together with either the cost or schedule risk
 * impact (whichever is higher), to score and color-code the risk"): the probability row's cell at the higher of the
 * impact levels given. Levels are ranked by their position in the matrix's impact ranges. null when nothing scores.
 */
export function riskScore(tpl: any, prob: any, ...levels: any[]) {
  const row = tpl.probs.find((r: any) => r.name === prob);
  if (!row) return null;
  const rank = (n: any) => tpl.ranges.indexOf(n);
  const top = levels.filter((n: any) => rank(n) >= 0).sort((a: any, b: any) => rank(b) - rank(a))[0];
  return top == null ? null : row.scores[top] ?? null;
}

// ---------------------------------------------------------------------------------------------- Excel exports
// Rows of every sheet as arrays of cell values. Acumen writes rows and cells without r="" references (OpenXML SDK
// streaming), so positions follow document order when the reference is missing (xlsxGantt's parseSheet needs them).
export function sheetRows(xmlText: any, sst: any) {
  const out = [];
  let r = 0;
  for (const rm of xmlText.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    r = +((rm[1].match(/\br="(\d+)"/) || [])[1] || r + 1);
    const row = [];
    let c = 0;
    for (const cm of (rm[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = (cm[1].match(/\br="([A-Z]+)\d*"/) || [])[1];
      c = ref ? colToIdx(ref) : c + 1;
      const t = (cm[1].match(/\bt="(\w+)"/) || [])[1], inner = cm[2] || '', vm = inner.match(/<v>([\s\S]*?)<\/v>/);
      let v = null;
      if (t === 'inlineStr') v = unxml([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join(''));
      else if (vm) v = t === 's' ? sst[+vm[1]] ?? '' : t === 'str' ? unxml(vm[1]) : t === 'b' ? vm[1] === '1' : t === 'e' ? null : Number(vm[1]);
      row[c - 1] = typeof v === 'string' && !v.trim() ? null : v;
    }
    out[r - 1] = row;
  }
  return Array.from(out, x => x || []);
}
export function readBook(input: any) {
  const pkg = safeUnzip(toU8(input)), dec = (b: any) => new TextDecoder().decode(b);
  const sst = parseSharedStrings(pkg['xl/sharedStrings.xml'] ? dec(pkg['xl/sharedStrings.xml']) : '');
  const out: Record<string, any> = {};
  for (const sh of listSheets(pkg)) if (sh.path && pkg[sh.path]) out[sh.name] = sheetRows(dec(pkg[sh.path]), sst);
  return out;
}

// A register sheet has two header rows: the group (Risk / Current / Mitigation / Mitigated / Calendar Windows / Custom,
// merged cells repeat blank) and the column name. -> col('Current', 'Min Probability') = column index or -1.
function twoRowHeader(rows: any) {
  const g = rows[0] || [], h = rows[1] || [];
  let grp = '';
  const keys = h.map((n: any, i: any) => { if (g[i] != null && g[i] !== '') grp = String(g[i]).trim(); return grp + '|' + String(n ?? '').trim(); });
  return (group: any, name: any) => keys.indexOf(group + '|' + name);
}
const yes = (v: any) => v === true || /^(yes|true|1)$/i.test(String(v ?? '').trim());
const str = (v: any) => (v == null ? '' : String(v).trim());
// "0d", "12h", "3.5" -> { value, unit }
export function durText(v: any) {
  if (typeof v === 'number') return { value: v, unit: '' };
  const m = String(v ?? '').trim().match(/^(-?[\d.]+)\s*([a-z]*)$/i);
  return m ? { value: +m[1], unit: m[2].toLowerCase() } : { value: null, unit: '' };
}

/**
 * 'Activity Uncertainty' sheet -> [{ id, sourceId, name, shape, rem, min, ml, max, minPct, mlPct, maxPct, mean, meanPct, sd, poe }].
 * Durations are in the workbook's Duration Time Unit (the export does not say which); the % columns are fractions of Rem. Dur.
 * Rows whose shape is 'None' keep shape null (no uncertainty, run deterministic). Rows without an Id are skipped.
 */
export function readActivityUncertainty(book: any) {
  const name = Object.keys(book).find(n => (book[n][0] || []).some((c: any) => str(c) === 'Dur. Uncertainty Distribution'));
  if (!name) throw new Error("No sheet with a 'Dur. Uncertainty Distribution' column (Acumen Activity Uncertainty export)");
  const [head, ...rows] = book[name], col = (n: any) => head.findIndex((c: any) => str(c) === n);
  const c = { src: col('SourceId'), id: col('Id'), name: col('Description'), shape: col('Dur. Uncertainty Distribution'), rem: col('Rem. Dur.'),
    min: col('Min Rem. Dur.'), minPct: col('Min %'), ml: col('Most Likely Rem. Dur.'), mlPct: col('Most Likely %'), max: col('Max Rem. Dur.'), maxPct: col('Max %'),
    mean: col('Mean Rem. Dur.'), meanPct: col('Mean %'), sd: col('Std Deviation Dur.'), poe: col('Prob. Of Existence') };
  const g = (r: any, k: any) => ((c as any)[k] >= 0 ? r[(c as any)[k]] : null);
  return rows.filter((r: any) => str(g(r, 'id'))).map((r: any) => ({
    id: str(g(r, 'id')), sourceId: str(g(r, 'src')), name: str(g(r, 'name')), shape: shapeOf(g(r, 'shape')),
    rem: num(g(r, 'rem')), min: num(g(r, 'min')), ml: num(g(r, 'ml')), max: num(g(r, 'max')),
    minPct: num(g(r, 'minPct')), mlPct: num(g(r, 'mlPct')), maxPct: num(g(r, 'maxPct')), mean: num(g(r, 'mean')), meanPct: num(g(r, 'meanPct')),
    sd: num(g(r, 'sd')), poe: num(g(r, 'poe')) ?? 1,
  }));
}

/**
 * Acumen risk-register export -> { events, links, steps, template }.
 *  events: [{ id, enabled, absolute, type ('Threat' | 'Opportunity' | ...), name, shape, prob, sched, cost, score,
 *             mitigation: { enabled, description, duration, durationUnit ('d' | 'h' | ''), cost }, post: { prob, sched, cost, score } }]  (levels by name)
 *  links:  [{ act, risk, cur: { minProb, maxProb, minDur, mlDur, maxDur, minCost, mlCost, maxCost },
 *             post: { same }, mitDur, mitCost }]  (probabilities as fractions; impacts in the workbook's unit, 0 = from the matrix)
 *  steps:  [{ id, enabled, step, description, duration, cost, prob, sched, costLevel, score }]
 *  template: parseEventTemplate of the Template sheet, or null.
 */
export function readRiskRegister(book: any) {
  const ev = book.Events, ln = book.Links;
  if (!ev || !ln) throw new Error('Not an Acumen risk register export (needs the Events and Links sheets)');
  const e = twoRowHeader(ev), l = twoRowHeader(ln);
  const at = (r: any, i: any) => (i >= 0 ? r[i] : null);
  const events = ev.slice(2).filter((r: any) => str(at(r, e('Risk', 'ID')))).map((r: any) => ({
    id: str(at(r, e('Risk', 'ID'))), enabled: yes(at(r, e('Risk', 'Enabled'))), absolute: yes(at(r, e('Risk', 'Absolute Mapping'))),
    type: str(at(r, e('Risk', 'Type'))) || 'Threat', name: str(at(r, e('Risk', 'Name'))), shape: shapeOf(at(r, e('Risk', 'Shape'))) || 'tri',
    prob: str(at(r, e('Current', 'Probability'))), sched: str(at(r, e('Current', 'Schedule'))), cost: str(at(r, e('Current', 'Cost'))), score: num(at(r, e('Current', 'Score'))),
    mitigation: { enabled: yes(at(r, e('Mitigation', 'Enabled'))), description: str(at(r, e('Mitigation', 'Description'))),
      duration: durText(at(r, e('Mitigation', 'Duration'))).value, durationUnit: durText(at(r, e('Mitigation', 'Duration'))).unit, cost: num(at(r, e('Mitigation', 'Cost'))) },
    post: { prob: str(at(r, e('Mitigated', 'Probability'))), sched: str(at(r, e('Mitigated', 'Schedule'))), cost: str(at(r, e('Mitigated', 'Cost'))), score: num(at(r, e('Mitigated', 'Score'))) },
  }));
  const side = (r: any, grp: any) => ({
    minProb: num(at(r, l(grp, 'Min Probability'))), maxProb: num(at(r, l(grp, 'Max Probability'))),
    minDur: num(at(r, l(grp, 'Min Duration'))), mlDur: num(at(r, l(grp, 'Most Likely Duration'))), maxDur: num(at(r, l(grp, 'Max Duration'))),
    minCost: num(at(r, l(grp, 'Min Cost'))), mlCost: num(at(r, l(grp, 'Most Likely Cost'))), maxCost: num(at(r, l(grp, 'Max Cost'))),
  });
  const links = ln.slice(2).filter((r: any) => str(at(r, l('Mapping', 'Activity'))) && str(at(r, l('Mapping', 'Risk')))).map((r: any) => ({
    act: str(at(r, l('Mapping', 'Activity'))), risk: str(at(r, l('Mapping', 'Risk'))), cur: side(r, 'Current'), post: side(r, 'Mitigated'),
    mitDur: durText(at(r, l('Mitigation', 'Duration'))).value, mitDurUnit: durText(at(r, l('Mitigation', 'Duration'))).unit, mitCost: num(at(r, l('Mitigation', 'Cost'))),
  }));
  const ms = book['Mitigation Steps'] || [], mh = ms[0] || [], mc = (n: any) => mh.findIndex((c: any) => str(c) === n), mcs = (n: any) => mh.map((c: any, i: any) => (str(c) === n ? i : -1)).filter((i: any) => i >= 0);
  const steps = ms.slice(1).filter((r: any) => str(r[mc('ID')])).map((r: any) => ({
    id: str(r[mc('ID')]), enabled: yes(r[mc('Enabled')]), step: num(r[mc('Step Number')]), description: str(r[mc('Description')]),
    duration: durText(r[mc('Duration')]).value, durationUnit: durText(r[mc('Duration')]).unit, cost: num(r[mcs('Cost')[0]]), prob: str(r[mc('Probability')]), sched: str(r[mc('Schedule')]),
    costLevel: str(r[mcs('Cost')[1]]), score: num(r[mc('Score')]),
  }));
  const tx = (book.Template || [])[0];
  let template = null;
  try { template = tx && tx[0] ? parseEventTemplate(String(tx[0])) : null; } catch { template = null; }
  return { events, links, steps, template };
}

/** Which Acumen file this is, from its first bytes / text: 'uncertaintytemplate' | 'eventtemplate' | 'xlsx' | null. */
export function sniffAcumen(input: any) {
  const u = toU8(input);
  if (u[0] === 0x50 && u[1] === 0x4b) return 'xlsx';
  const head = new TextDecoder().decode(u.subarray(0, 600));
  return /<RiskDistributionTemplate[\s>]/.test(head) ? 'uncertaintytemplate' : /<RiskEventTemplate[\s>]/.test(head) ? 'eventtemplate' : null;
}
