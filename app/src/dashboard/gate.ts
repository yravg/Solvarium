// AUTO-DASH AD-10 / AD-11: the quality gate. gatePage(page, project, schedule, ctx) checks the anti-slop rules R1-R12
// (docs/research/auto-dash-research.md section 3) plus data present, a baseline where the tile asks for one, no duplicate tile, text fit
// and readable contrast in light and dark. Pure. Result: { pass, failures: [{ rule, tile, why, fix }] }; nothing is hidden.
import { evaluateQuery } from './query.js';
import { CATALOGUE } from './catalogue.ts';
import { tokensOf, contrastOf, DEFAULT_STYLE } from './styles.ts';

export interface GateFailure {
  rule: string;
  tile: string | null;
  why: string;
  fix: string;
  scale?: { min: number; max: number };
}

export interface GateResult {
  pass: boolean;
  failures: GateFailure[];
}

const CAT_TITLE: Record<string, string> = Object.fromEntries(CATALOGUE.map(c => [c.id, c.description.title]));
const STATUS = new Set(['kpi', 'kpispark', 'bullet']), ACTION = new Set(['table', 'chips', 'notes']);
const TIME = new Set(['line', 'scurve', 'banana', 'flow', 'histogram', 'stacked']), BARS = new Set(['histogram', 'stacked', 'ranked', 'waterfall', 'bullet', 'progress']);
const BANNED = /^(radar|gauge|.*3d.*)$/i;
const ROLE_SERIES = /baseline|plan|actual|forecast|\bBL\d*/i;
// text fit: measured with canvas measureText in the browser (the look's font, 12 px); Node has no canvas, so there the width is estimated
// (0.56 em per character). Board 1200 px, 24 px padding.
const CH = 12 * 0.56, BOARD = 1200;
let ctx2d: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null | undefined;
const canvas2d = (): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null => {
  if (ctx2d === undefined) try { ctx2d = (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1) : typeof document !== 'undefined' ? document.createElement('canvas') : null)?.getContext('2d') || null; } catch { ctx2d = null; }
  return ctx2d;
};
const fontOf = (t: Record<string, any>): string => { const f = String(t['--font'] || 'sans-serif'), m = /^var\((--[\w-]+)\)$/.exec(f); return '12px ' + (m ? t[m[1]] || 'sans-serif' : f); };
export function textWidth(text: string, font: string): number {
  const c = canvas2d(); if (!c) return text.length * CH;
  c.font = font; return c.measureText(text).width;
}

const rank = (form: string): number => (STATUS.has(form) ? 0 : ACTION.has(form) ? 2 : 1);
const hueOf = (hex: string): number | null => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return null;
  const s = d / (1 - Math.abs(2 * l - 1)); if (s < 0.25) return null; // grey: context, not an accent
  const h = (mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  return (h + 360) % 360;
};
const semantic = (h: number): boolean => h < 15 || h > 345 || (h >= 90 && h <= 150); // status red / green are allowed beside the accent
const coloursOf = (w: any): string[] => [...(Object.values((w.options && w.options.colors) || {}) as string[]), ...(Object.values((w.format && w.format.series) || {}) as any[]).map(s => s.color).filter(Boolean)];

/** the rules one tile can break on its own (res = evaluateQuery of its query) -> failures */
export function gateTile(w: any, res: any, ctx: Record<string, any> = {}, look: any = DEFAULT_STYLE): GateFailure[] {
  const f: GateFailure[] = [], add = (rule: string, why: string, fix: string): void => { f.push({ rule, tile: w.id, why, fix }); };
  const title = String(w.title || ''), fmt = w.format || {}, s0 = res.series[0], parts = s0 ? Math.max(res.series.length, s0.pts.length) : 0;
  if (!title.trim() || !/\d/.test(title) || title === CAT_TITLE[w.catalogue]) add('R1', 'the title "' + title + '" states no message', 'state the message from the value, e.g. "Finish 129 d (+26 vs BL)"');
  const hues = [...new Set(coloursOf(w).map(hueOf).filter((h): h is number => h != null && !semantic(h)).map(h => Math.round(h / 30)))];
  if (hues.length > 1) add('R2', hues.length + ' accent hues on one tile', 'grey for context, one accent for what needs action');
  if (BANNED.test(w.form)) add('R3', 'form ' + w.form + ' is not allowed', 'use a bar, a bullet or a KPI with a trend');
  if (w.form === 'pie' && parts > 3) add('R3', 'pie with ' + parts + ' parts', 'swap the pie for a ranked bar');
  if (w.form === 'pie' && parts <= 1) add('R4', 'a pie of one part is a gauge', 'use a bullet for actual vs target');
  if (Object.entries(fmt.series || {}).some(([k, s]: [string, any]) => ROLE_SERIES.test(k) && (s.color || s.type))) add('R5', 'a plan / actual / baseline series is styled on this tile', 'let the series role set its style');
  if (TIME.has(w.form) && s0 && s0.pts.length && s0.pts.every((p: any) => p.label != null)) add('R6', 'categories drawn on a time chart', 'draw categories as a ranked bar, top to bottom');
  if ((fmt.tile && fmt.tile.shadow && fmt.tile.shadow !== 'none') || (BARS.has(w.form) && fmt.labels && fmt.labels.show) || (fmt.axes && fmt.axes.x && fmt.axes.x.grid && fmt.axes.y && fmt.axes.y.grid))
    add('R7', 'decoration (shadow, labels on every bar or a dense grid)', 'remove the decoration');
  if (BARS.has(w.form) && fmt.axes && fmt.axes.y && fmt.axes.y.min != null && fmt.axes.y.min !== 0) add('R8', 'bar axis starts at ' + fmt.axes.y.min, 'start bar axes at zero');
  if ((w.form === 'kpi' || w.form === 'kpispark') && !/[+\-−±]\s?\d/.test(title)) add('R9', 'KPI without a signed delta', 'show the variance, e.g. "+12 d vs BL"');
  if (w.query.source === 'dcma' && !/guidance/i.test(title)) add('R10', 'DCMA threshold not labelled as guidance', 'say the thresholds are guidance');
  if (!res.series.length && res.text == null) add('R11', 'empty: ' + (res.note || 'nothing to show'), 'use a fallback tile or drop it');
  if (w.query.baseline != null && !ctx.baseline) add('baseline', 'the tile compares with a baseline the project does not have', 'store a baseline or use a tile without one');
  const px = (w.layout ? w.layout.w : 12) / 12 * BOARD - 24, lines = STATUS.has(w.form) ? 1 : 2;
  const need = textWidth(title, fontOf(tokensOf(look)));
  if (need > px * lines) add('fit', 'the title needs ' + Math.round(need) + ' px, the tile has ' + Math.round(px * lines), 'shorten the title or widen the tile');
  for (const mode of ['light', 'dark']) {
    const t = tokensOf({ ...look, mode }), bg = (fmt.tile && fmt.tile.bg) || '--surface';
    if (contrastOf('--ink', bg, t) < 4.5) add('contrast', 'text under 4.5 : 1 in ' + mode, 'use a darker text or lighter tile');
    const pale = coloursOf(w).find(c => contrastOf(c, bg, t) < 3);
    if (pale) { add('contrast', pale + ' under 3 : 1 in ' + mode, 'use a darker colour'); break; }
  }
  return f;
}

// the value range a chart draws (an axis bound set in Format wins; bars start at zero) -> [lo, hi] | null (not a chart with values)
const NO_AXIS = new Set([...STATUS, ...ACTION, 'pie', 'donut']);
function rangeOf(w: any, res: any): [number, number] | null {
  const v: number[] = NO_AXIS.has(w.form) ? [] : res.series.flatMap((s: any) => s.pts.map((p: any) => +p.v)).filter(Number.isFinite);
  if (!v.length) return null;
  const y = (w.format && w.format.axes && w.format.axes.y) || {}, lo = Math.min(...v);
  return [y.min != null ? y.min : BARS.has(w.form) ? Math.min(0, lo) : lo, y.max != null ? y.max : Math.max(...v)];
}

/** a page -> { pass, failures } on this project (an R8 shared-scale failure carries scale: { min, max } for fix-all) */
export function gatePage(page: any, project: any, schedule: any, ctx: Record<string, any> = {}): GateResult {
  const ws: any[] = page.widgets || [], look = page.style || DEFAULT_STYLE, failures: GateFailure[] = [], seen = new Map<string, string>(), rows = new Map<string, Array<{ w: any; r: [number, number] }>>();
  for (const w of ws) {
    const res = evaluateQuery(project, schedule, w.query, ctx), r = rangeOf(w, res);
    failures.push(...gateTile(w, res, ctx, look));
    if (r && w.layout) { const k = w.layout.y + '|' + w.form + '|' + (res.unit || ''); rows.set(k, [...(rows.get(k) || []), { w, r }]); }
    const k = w.form + JSON.stringify(w.query);
    if (seen.has(k)) failures.push({ rule: 'duplicate', tile: w.id, why: 'the same tile as ' + seen.get(k), fix: 'drop the duplicate' }); else seen.set(k, w.id);
  }
  // R8 shared scale: charts of one form and unit side by side are compared, so they draw on one value range
  for (const g of rows.values()) {
    if (g.length < 2 || g.every(x => x.r[0] === g[0].r[0] && x.r[1] === g[0].r[1])) continue;
    const scale = { min: Math.min(...g.map(x => x.r[0])), max: Math.max(...g.map(x => x.r[1])) };
    for (const { w } of g) failures.push({ rule: 'R8', tile: w.id, why: 'compared side by side with ' + g.filter(x => x.w !== w).map(x => x.w.id).join(', ') + ' on another scale', fix: 'give the charts in this row one scale (' + scale.min + ' to ' + scale.max + ')', scale });
  }
  if (ws.length < 7 || ws.length > 9) failures.push({ rule: 'R12', tile: null, why: ws.length + ' tiles; a page holds 7-9', fix: ws.length < 7 ? 'add tiles that answer the question' : 'move tiles to another page' });
  const order = [...ws].sort((a, b) => a.layout.y - b.layout.y || a.layout.x - b.layout.x).map(w => rank(w.form));
  if (order.some((r, i) => i && r < order[i - 1])) failures.push({ rule: 'R12', tile: null, why: 'tiles not ordered status, cause, action', fix: 'KPIs on top, charts next, tables last' });
  return { pass: !failures.length, failures };
}
