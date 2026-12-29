// F10 schedule health scorecard: file facts, 12 headline checks, WBS L1 roll-up, float and link profiles,
// weighted composite with a maturity level, and an auto-written reading of the file with metric citations.
import { runGuards } from './integrity.ts';
import { runDcma14, constraintMap, gaoRef, gaoTip } from './dcma14.ts';
import type { DcmaRow, DcmaRunResult, DcmaThresholds } from './dcma14.ts';
import { dayFmt, scheduleOf } from './schedule.ts';
import { runScheme, PRESETS, CATEGORIES, DCMA_MAP, libraryByCode } from './metrics.js';
import { wasmScorecardComposite, wasmScorecardGroupCards, wasmScorecardMaturity } from '../../engine/analysisWasmBridge.ts';

export interface PrdGroup {
  name: string;
  cats: string[];
}

export interface ScorecardCard {
  cat?: string;
  weight?: number;
  no: number | string;
  lbl: string;
  value: string;
  result: string;
  sub: string;
  ids: string[];
  gao?: string;
  gaoTip?: string;
}

export interface CardCategoryGroup {
  cat: string;
  prd: string | null;
  cards: ScorecardCard[];
  score: number | null;
  pass: number;
  warn: number;
  fail: number;
  nc: number;
}

export interface HeadlineSpec {
  no: number;
  lbl: string;
  short: string;
  w: number;
  unit: 'acts' | 'links' | 'non-FS' | 'of' | 'cpli';
}

export interface MaturityInfo {
  level: number;
  code: string;
  name: string;
}

export interface ScorecardNarrativeCite {
  no?: number;
  text: string;
}

export interface ScorecardNarrative {
  head: string;
  lines: Array<{ text: string; cites: ScorecardNarrativeCite[] }>;
}

export interface BuildScorecardOptions {
  meta?: Record<string, any>;
  startDate?: string | Date;
  thresholds?: Partial<DcmaThresholds>;
  weights?: Record<number, number>;
  scheme?: any;
  xerVersion?: string | null;
}

export interface HeaderScoreResult {
  score: number | null;
  level?: string | null;
  blocked: boolean;
}

const setName = (scheme: any): string => scheme.name || ((PRESETS as Record<string, any>)[scheme.preset] ? (PRESETS as Record<string, any>)[scheme.preset].label : 'custom');
// T-26-11: headline cards of a metric set: every scored metric, same result and colour as the Metrics view and the gate.
function setCards(run: any): ScorecardCard[] {
  return run.rows.filter((r: any) => r.result !== 'info').map((r: any) => ({ cat: r.def.cat, no: r.def.code, lbl: r.def.name, value: r.result === 'n/c' ? '—' : String(r.text).split(' · ')[0], result: r.result, sub: r.result === 'n/c' ? r.why : r.def.formula, ids: r.ids || [], weight: r.weight }));
}

// PRD US-Q01 groups the dashboard by five names; the metric library ships nine categories. The legend maps one onto the other
// (every shipped category appears under exactly one PRD name).
export const PRD_GROUPS: PrdGroup[] = [
  { name: 'Logic', cats: ['Logic'] },
  { name: 'Resources', cats: ['Resources & cost'] },
  { name: 'Dates', cats: ['Constraints', 'Float', 'Duration', 'Calendars', 'Critical path'] },
  { name: 'Baseline', cats: ['Baseline'] },
  { name: 'Progress', cats: ['Progress'] },
];
export const prdGroupOf = (cat: string): string | null => (PRD_GROUPS.find(g => g.cats.includes(cat)) || { name: null }).name || null;
const SCORE_OF: Record<string, number> = { pass: 1, warn: 0.5, fail: 0 };
/** Cards grouped by the nine shipped categories, each with a sub-score (weighted pass 1 / warn ½ / fail 0, n/c and
 * report-only left out, the same rule as the composite). Cards carry { cat, result, weight }. Empty categories are not listed. */
export function groupCards(cards: ScorecardCard[]): CardCategoryGroup[] {
  const cats = CATEGORIES as string[];
  if (cards.length) {
    const catIdx = new Map<string, number>(cats.map((c, i) => [c, i]));
    const catIds = new Uint32Array(cards.length);
    const results = new Uint8Array(cards.length);
    const weights = new Float64Array(cards.length);
    const byCat: ScorecardCard[][] = cats.map(() => []);
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i];
      const ci = c.cat != null ? catIdx.get(c.cat) : undefined;
      if (ci === undefined) {
        catIds[i] = cats.length;
      } else {
        catIds[i] = ci;
        byCat[ci].push(c);
      }
      results[i] = c.result === 'pass' ? 0 : c.result === 'warn' ? 1 : c.result === 'fail' ? 2 : c.result === 'n/c' ? 3 : 4;
      weights[i] = c.weight == null ? NaN : c.weight;
    }
    const wr = wasmScorecardGroupCards(catIds, results, weights, cats.length);
    if (wr) {
      const out: CardCategoryGroup[] = [];
      for (let ci = 0; ci < cats.length; ci++) {
        const xs = byCat[ci];
        if (!xs.length) continue;
        const b = ci * 6;
        out.push({
          cat: cats[ci],
          prd: prdGroupOf(cats[ci]),
          cards: xs,
          score: Number.isNaN(wr[b]) ? null : wr[b],
          pass: wr[b + 1],
          warn: wr[b + 2],
          fail: wr[b + 3],
          nc: wr[b + 4],
        });
      }
      return out;
    }
  }
  return cats.map(cat => {
    const xs = cards.filter(c => c.cat === cat);
    let w = 0, got = 0;
    for (const c of xs) if (c.result in SCORE_OF) { const wt = c.weight == null ? 1 : c.weight; w += wt; got += wt * SCORE_OF[c.result]; }
    const n = (k: string): number => xs.filter(c => c.result === k).length;
    return { cat, prd: prdGroupOf(cat), cards: xs, score: w ? (100 * got) / w : null, pass: n('pass'), warn: n('warn'), fail: n('fail'), nc: n('n/c') };
  }).filter(g => g.cards.length);
}
/** P6 export version from the parsed header (project.meta.xerVersion / project.xerVersion) or the ERMHDR line of the XER text; 'n/a' when none. */
export function xerVersionOf(project: any, xerText?: string | null): string {
  const v = project && ((project.meta && project.meta.xerVersion) || project.xerVersion);
  if (v) return String(v);
  const m = /^ERMHDR\t([^\t\r\n]*)/.exec(String(xerText || '').replace(/^\uFEFF/, ''));
  return m && m[1] ? m[1] : 'n/a';
}

// Headline checks = DCMA rows; weights sum to 100 (spec s8 scorecard weights).
export const HEADLINE: HeadlineSpec[] = [
  { no: 1, lbl: 'Logic', short: 'Logic', w: 12, unit: 'acts' }, { no: 2, lbl: 'Leads', short: 'Leads', w: 6, unit: 'links' },
  { no: 3, lbl: 'Lags', short: 'Lags', w: 6, unit: 'links' }, { no: 4, lbl: 'FS share', short: 'FS share', w: 6, unit: 'non-FS' },
  { no: 5, lbl: 'Hard constr.', short: 'Hard', w: 4, unit: 'acts' }, { no: 6, lbl: 'High float', short: 'High float', w: 6, unit: 'acts' },
  { no: 7, lbl: 'Neg. float', short: 'Neg. float', w: 6, unit: 'acts' }, { no: 8, lbl: 'High duration', short: 'High dur.', w: 6, unit: 'acts' },
  { no: 9, lbl: 'Invalid dates', short: 'Invalid', w: 4, unit: 'acts' }, { no: 11, lbl: 'Missed tasks', short: 'Missed', w: 14, unit: 'of' },
  { no: 13, lbl: 'CPLI', short: 'CPLI', w: 14, unit: 'cpli' }, { no: 14, lbl: 'BEI', short: 'BEI', w: 16, unit: 'of' },
];
export const DEFAULT_WEIGHTS: Record<number, number> = Object.fromEntries(HEADLINE.map(h => [h.no, h.w]));
export const LEVELS: Array<[number, string, string]> = [[90, 'L5', 'Optimizing'], [80, 'L4', 'Measured'], [65, 'L3', 'Defined'], [40, 'L2', 'Managed'], [-Infinity, 'L1', 'Initial']];
export const maturity = (score: number | null | undefined): MaturityInfo | null => {
  if (score == null) return null;
  const wl = wasmScorecardMaturity(score);
  if (wl != null && wl >= 1 && wl <= 5) {
    const i = 5 - wl;
    return { level: wl, code: LEVELS[i][1], name: LEVELS[i][2] };
  }
  const i = LEVELS.findIndex(l => score >= l[0]);
  return { level: 5 - i, code: LEVELS[i][1], name: LEVELS[i][2] };
};

const SCORE: Record<string, number> = { pass: 1, warn: 0.5, fail: 0 };
export function compositeOf(rows: DcmaRow[], weights: Record<number, number>): number | null {
  if (rows.length) {
    const nos = new Uint32Array(rows.length);
    const results = new Uint8Array(rows.length);
    const wts = new Float64Array(rows.length);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      nos[i] = r.no >>> 0;
      results[i] = r.result === 'pass' ? 0 : r.result === 'warn' ? 1 : r.result === 'fail' ? 2 : 3;
      wts[i] = weights[r.no] == null ? NaN : weights[r.no];
    }
    const wr = wasmScorecardComposite(nos, results, wts);
    if (wr !== null) return Number.isNaN(wr) ? null : wr;
  }
  let w = 0, got = 0;
  for (const h of HEADLINE) {
    const r = rows.find(x => x.no === h.no);
    if (!r || !(r.result in SCORE)) continue;
    const wt = weights[h.no] ?? h.w;
    w += wt; got += wt * SCORE[r.result];
  }
  return w ? (100 * got) / w : null;
}

const plural = (n: number | string | null, w: string): string => n + ' ' + w + (n === 1 ? '' : 's');
function cardSub(h: HeadlineSpec, r: DcmaRow): string {
  const thr = r.thr;
  if (r.result === 'n/c') return r.over;
  if (h.unit === 'links') return `${thr} · ${plural(r.num, 'link')} →`;
  if (h.unit === 'non-FS') return `${thr} · ${(r.den || 0) - Number(r.num || 0)} non-FS →`;
  if (h.unit === 'of') return `${thr} · ${h.no === 14 ? r.num : r.num} of ${r.den} →`;
  if (h.unit === 'cpli') return `${thr} · vs contract →`;
  return `${thr} · ${r.num} act${r.num === 1 ? '' : 's'} →`;
}

/** Build the scorecard for a solved project. `ctx` gives meta + startDate for labels. */
// scheme (optional) = the active metric set: its metrics become the headline cards and its composite the score.
export function buildScorecard(s: any, { meta = {}, startDate, thresholds, weights = {}, scheme = null, xerVersion = null }: BuildScorecardOptions = {}): any {
  const guards = runGuards(s.project);
  const res: DcmaRunResult = runDcma14(s, thresholds);
  const W: Record<number, number> = { ...DEFAULT_WEIGHTS, ...weights };
  const row = (no: number): DcmaRow => res.rows.find(r => r.no === no)!;
  const run = scheme ? runScheme(scheme, s) : null;
  const cards: ScorecardCard[] = run ? setCards(run) : HEADLINE.map(h => { const r = row(h.no); return { cat: ((libraryByCode as Map<string, any>).get((DCMA_MAP as Record<number, string>)[h.no]) || {}).cat, weight: W[h.no], no: h.no, lbl: h.lbl, value: r.result === 'n/c' ? '—' : h.no === 9 ? String(r.num) : r.fmt, result: r.result, sub: cardSub(h, r), ids: r.ids, gao: gaoRef(h.no), gaoTip: gaoTip(h.no) }; });
  const counts: Record<string, number> = { pass: 0, warn: 0, fail: 0, 'n/c': 0 };
  for (const c of cards) counts[c.result]++;
  const score: number | null = run ? run.composite : compositeOf(res.rows, W);
  const scoreDefault: number | null = run ? run.composite : compositeOf(res.rows, DEFAULT_WEIGHTS);
  const changed = run ? [] : HEADLINE.filter(h => W[h.no] !== h.w).map(h => ({ lbl: h.short, from: h.w, to: W[h.no] }));
  const set = run ? { name: setName(scheme), n: cards.length, weights: run.weights } : null;

  // Flags: activities failing any headline check or a guard.
  const flagged = new Set<string>();
  for (const k of cards) if (k.result === 'fail' || k.result === 'warn') for (const id of k.ids) flagged.add(id);
  for (const g of [...guards.reverse, ...guards.oos]) flagged.add(g.to);
  const d = (v: number, full?: boolean): string => dayFmt(startDate, v, full);
  const win = (xs: any[]): string => {
    const st = xs.map(a => (a.aS != null ? a.aS : a.es)).filter(v => v != null), fn = xs.map(a => (a.aF != null ? a.aF : a.ef)).filter(v => v != null);
    if (!st.length) return '—';
    const a = d(Math.min(...st)), b = d(Math.max(...fn));
    return a.slice(0, 5) + ' – ' + b;
  };
  const l1: string[] = [...new Set<string>(s.acts.map((a: any) => a.wbs1))];
  const wbs = l1.map((name, i) => {
    const xs = s.acts.filter((a: any) => a.wbs1 === name);
    return { code: '1.' + (i + 1), name, n: xs.length, done: xs.filter((a: any) => a.done).length, crit: xs.filter((a: any) => a.crit && a.incomplete).length, flags: xs.filter((a: any) => flagged.has(a.id)).length, window: win(xs), ids: xs.filter((a: any) => flagged.has(a.id)).map((a: any) => a.id) };
  });
  const total = { n: s.acts.length, done: s.acts.filter((a: any) => a.done).length, crit: s.acts.filter((a: any) => a.crit && a.incomplete).length, flags: s.acts.filter((a: any) => flagged.has(a.id)).length, window: win(s.acts) };

  const inc = s.acts.filter((a: any) => a.incomplete && a.tfWd != null);
  const BINS: Array<[string, (t: number) => boolean, number?]> = [['< 0', t => t < 0, 1], ['0', t => t === 0, 1], ['0–5', t => t > 0 && t <= 5], ['5–10', t => t > 5 && t <= 10], ['10–20', t => t > 10 && t <= 20], ['20–44', t => t > 20 && t <= 44], ['> 44', t => t > 44, 1]];
  const floatBins = BINS.map(([lbl, f, red]) => { const ids = inc.filter((a: any) => f(a.tfWd)).map((a: any) => a.id); return { lbl, n: ids.length, red: !!red, ids }; });
  // Side list lookup: id -> [name, WBS level 1].
  const acts = Object.fromEntries(s.acts.map((a: any) => [a.id, [a.name, a.wbs1]]));

  const types = ['FS', 'SS', 'FF', 'SF'].map(t => ({ t, n: s.links.filter((l: any) => l.type === t).length }));
  const L = s.links.length;
  const lp = row(4);
  const cm = constraintMap({ ...s, acts: s.acts.map((a: any) => ({ ...a, incomplete: true, loe: false })) });
  const cstr: Array<{ lbl: string; n: number; hard?: boolean; none?: boolean }> = cm.filter(c => c.cls === 'hard' && c.n).map(c => ({ lbl: 'Hard · ' + c.label, n: c.n, hard: true }));
  const soft = cm.filter(c => c.cls === 'soft' && c.n);
  if (soft.length) cstr.push({ lbl: 'Soft · ' + soft.map(c => c.label.replace('Start On or After', 'On or After').replace('Finish On or After', 'On or After').replace('As Late As Possible', 'ALAP')).filter((v, i, a) => a.indexOf(v) === i).join(' · '), n: soft.reduce((a, c) => a + c.n, 0) });
  cstr.push({ lbl: 'None', n: s.acts.filter((a: any) => !a.cstr.length).length, none: true });

  const cals: any[] = Object.values(s.project.calendars || {});
  const facts = [
    ['Format', meta.source || 'engine'], ['Project ID', s.project.code || s.project.key || '—'], ['Data date', meta.dataDate || d(s.DD)],
    ['Activities', String(s.acts.length), `${s.acts.filter((a: any) => a.incomplete).length} open · ${s.acts.filter((a: any) => a.loe).length} LOE`],
    ['Relationships', String(L)], ['Calendars', String(cals.length), cals.slice(0, 3).map(c => c.name || c.id).join('·')],
    ['WBS nodes', String(new Set(s.acts.map((a: any) => a.wbs).filter(Boolean)).size), `${l1.length} at L1`],
    ['Resources', (s.project.resources || []).length + ' loaded'], ['P6 export', xerVersion || xerVersionOf(s.project, null)], ['Scheme', set ? set.name + ' · ' + set.n : 'DCMA + core · 12'],
  ];

  return { set, guards, res, cards, groups: groupCards(cards), counts, score, scoreDefault, maturity: maturity(score), weights: W, changed, wbs, total, floatBins, incN: inc.length, types, L, fsPop: lp.num, linkPop: lp.den, cstr, facts, acts, narrative: narrative(s, res, guards, d) };
}

// Auto-written reading of the file. Every sentence cites the numbers it rests on.
function narrative(s: any, res: DcmaRunResult, guards: any, d: (v: number, full?: boolean) => string): ScorecardNarrative {
  const r = (no: number): DcmaRow => res.rows.find(x => x.no === no)!;
  const cite = (no: number): ScorecardNarrativeCite => { const x = r(no); return { no, text: `#${no} ${x.name.split(' · ')[0]} ${x.result === 'n/c' ? 'n/c' : x.den != null && x.num != null && x.no !== 13 && x.no !== 14 ? x.num + '/' + x.den : x.fmt}` }; };
  const sink = s.byId.get(s.sinkId);
  const finish = sink ? d(sink.ef, true) : '—';
  const logicOk = !guards.loops.length && r(1).result !== 'fail' && r(2).result === 'pass';
  const late = s.deadlineWd != null && s.finishWd != null ? s.finishWd - s.deadlineWd : null;
  const head = (logicOk ? 'Sound logic' : 'Logic needs work') + ', ' + (late == null ? `finish ${finish}; no contract date is set.` : late > 0 ? `late forecast: ${sink.name} finishes ${finish}, ${late} wd past the contract date.` : `forecast ${sink.name} ${finish}, ${-late} wd inside the contract date.`);
  const out: Array<{ text: string; cites: ScorecardNarrativeCite[] }> = [];
  out.push({ text: logicOk ? 'The network is complete and scoreable: no loops, no missing logic and no leads.' : `The network needs repair before its dates can be trusted: ${guards.loops.length} loops, ${r(1).num} activities with missing logic, ${r(2).num} leads.`, cites: [{ text: 'Loops ' + guards.loops.length }, cite(1), cite(2)] });
  if (r(11).result === 'n/c') out.push({ text: 'The file has no baseline dates, so missed tasks and BEI are not computable; they are left out of the score, not passed.', cites: [cite(11), cite(14)] });
  else out.push({ text: `${r(14).num} of ${r(14).den} baseline-due activities are done; ${r(11).num} missed their baseline finish.`, cites: [cite(11), cite(14)] });
  const cp = s.acts.filter((a: any) => a.crit && a.incomplete && !a.loe).sort((a: any, b: any) => a.es - b.es);
  const neg = s.acts.filter((a: any) => a.incomplete && a.tfWd < 0);
  if (cp.length) out.push({ text: `The critical path runs ${cp.slice(0, 6).map((a: any) => a.name).join(' → ')}${cp.length > 6 ? ' and ' + (cp.length - 6) + ' more' : ''}` + (neg.length ? `; ${plural(neg.length, 'activity').replace('activitys', 'activities')} sit at negative float.` : '.'), cites: [{ text: 'Critical ' + cp.length }, cite(7)] });
  const fails = res.rows.filter(x => x.result === 'fail' && x.no !== 12);
  if (fails.length) out.push({ text: 'Fix first: ' + fails.slice(0, 3).map(x => `${x.name.split(' · ')[0].toLowerCase()} (${x.ids.slice(0, 2).map(id => id + ' ' + s.byId.get(id).name).join(', ') || x.fmt})`).join('; ') + '.', cites: fails.slice(0, 3).map(x => cite(x.no)) });
  else out.push({ text: 'No headline check fails.', cites: [] });
  return { head, lines: out };
}

export const narrativeText = (n: ScorecardNarrative): string => [n.head, ...n.lines.map(l => l.text + (l.cites.length ? ' [' + l.cites.map(c => c.text).join('; ') + ']' : ''))].join('\n');

/** The one score the analysis header shows: the scorecard composite with the project's saved weights and
 * thresholds (same figure as the Scorecard tab), blocked when the logic loops, or not scored with no activities. */
// With a metric set (T-26-11) the header shows that set's composite instead.
export function headerScore(project: any, cpm: any, scheme: any = null): HeaderScoreResult | null {
  if (!project || !cpm) return null;
  const g = runGuards(project);
  if (g.blocked) return { score: null, blocked: true };
  if (!(project.activities && project.activities.length)) return { score: null, level: null, blocked: false };
  const as = project.assurance || {};
  const s = scheduleOf(project, cpm);
  const score = scheme ? runScheme(scheme, s).composite : compositeOf(runDcma14(s, as.thresholds || {}).rows, { ...DEFAULT_WEIGHTS, ...(as.weights || {}) });
  const m = maturity(score);
  return { score, level: m ? m.code : null, blocked: false };
}

// T-28-11: the scorecard as a Markdown health report. Same model the screen shows (no re-scoring), headed by the
// project, version and data date it was read from so a pasted copy says which file it describes.
export function scorecardMarkdown(m: any, { name, rev, dataDate }: { name?: string; rev?: string; dataDate?: string } = {}): string {
  const cell = (v: unknown): string => String(v == null ? '' : v).replace(/\|/g, '\|').replace(/\s*\n\s*/g, ' ');
  const table = (head: string[], rows: unknown[][]): string => ['| ' + head.join(' | ') + ' |', '|' + head.map(() => ' --- |').join(''), ...rows.map(r => '| ' + r.map(cell).join(' | ') + ' |')].join('\n');
  const c = m.counts || {};
  const mat = m.maturity ? `${m.maturity.code} ${m.maturity.name}` : 'not rated';
  return [
    `# Health scorecard · ${name || 'project'}`,
    `Version: ${rev || '—'} · Data date: ${dataDate || '—'}`,
    '',
    '## Composite',
    `Score ${m.score == null ? '—' : m.score.toFixed(1)} / 100 · maturity ${mat} · ${c.pass || 0} pass, ${c.warn || 0} warn, ${c.fail || 0} fail, ${c['n/c'] || 0} not computable`,
    '',
    '## File facts',
    table(['Fact', 'Value', 'Note'], m.facts.map((f: any) => [f[0], f[1], f[2] || ''])),
    '',
    '## Headline checks',
    table(['#', 'Check', 'Value', 'Result', 'Threshold'], m.cards.map((k: any) => [k.no, k.lbl, k.value, k.result, (k.sub || '').replace(/\s*→$/, '')])),
    '',
    ...(m.groups && m.groups.length ? ['## By category (sub-score)', table(['Category', 'PRD group', 'Sub-score', 'Pass', 'Warn', 'Fail', 'n/c'], m.groups.map((g: any) => [g.cat, g.prd || '', g.score == null ? '—' : g.score.toFixed(1), g.pass, g.warn, g.fail, g.nc])), ''] : []),
    ...(m.trend && m.trend.length > 1 ? ['## Score trend (saved versions)', table(['Version', 'Score'], m.trend.map((t: any) => [t.label, Number(t.score).toFixed(0)])), ''] : []),
    '## WBS level 1',
    table(['Code', 'WBS', 'Activities', 'Done', 'Critical', 'Flags', 'Window'], [...m.wbs.map((w: any) => [w.code, w.name, w.n, w.done, w.crit, w.flags, w.window]), ['', 'Total', m.total.n, m.total.done, m.total.crit, m.total.flags, m.total.window]]),
    '',
    `## Total float (${m.incN} open activities, working days)`,
    table(['Float', 'Activities'], m.floatBins.map((b: any) => [b.lbl, b.n])),
    '',
    `## Relationships (${m.L})`,
    table(['Type', 'Count'], m.types.map((t: any) => [t.t, t.n])),
    '',
    '## Constraints',
    table(['Constraint', 'Activities'], m.cstr.map((x: any) => [x.lbl, x.n])),
    '',
    '## Reading',
    narrativeText(m.narrative).split('\n').map((l, i) => (i ? '- ' + l : '**' + l + '**')).join('\n'),
    '',
  ].join('\n');
}
