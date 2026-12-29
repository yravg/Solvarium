// AUTO-DASH step 8 (AD-80..84): recreate a dashboard from an image, video key frames or a link. The active model reads the picture and
// returns a widget SPEC only (layout, form, title words, catalogue guess, confidence per binding, style tokens). Structure, not numbers:
// a spec that carries a number read from the picture is refused, and digits are stripped from titles; every value comes from the open
// project (checkDraft -> fillDraft -> gate, draftGen.ts). Bindings under ASK confidence are asked. The match score compares our board with
// the source: structure (slots, forms, titles, grid; 0.7) and look (colour histogram + block SSIM on a small raster; 0.3). Pure, no DOM:
// Recreate.tsx does the file reading, canvas and video work.
import { CATALOGUE } from './catalogue.ts';
import { FORM_KEYS } from './describe.js';
import { evaluateQuery } from './query.js';
import { checkDraft, fillDraft } from './draftGen.ts';
import { gatePage } from './gate.ts';
import type { GateResult } from './gate.ts';
import type { BoardPage, WidgetLayout } from './board.ts';
import { fixAll } from './autoDash.ts';
import { STYLES, SKINS, tokensOf, colourOf, readableColour } from './styles.js';

export interface RecreateTileSpec {
  i: number;
  seen: string;
  form: string;
  note: string;
  catalogue: string;
  title: string;
  layout: WidgetLayout;
  period?: string;
  conf: { form: number; source: number; period: number };
}

export interface RecreateStyleSpec {
  colors: string[];
  font: string;
  radius: number | null;
  density: string;
  mode: string;
}

export interface CheckedSpec {
  name: string;
  tiles: RecreateTileSpec[];
  style: RecreateStyleSpec;
}

export interface RgbaRaster {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export const ASK = 0.6, W_STRUCT = 0.7, W_LOOK = 0.3, MAX_TILES = 12, MAX_FRAMES = 6;
export const LIMITS: Record<string, number> = { image: 5 * 1024 * 1024, video: 60 * 1024 * 1024 };
export const IMAGE_TYPES: string[] = ['image/png', 'image/jpeg', 'image/webp'], VIDEO_TYPES: string[] = ['video/mp4', 'video/webm'];
const CAT: Record<string, any> = Object.fromEntries(CATALOGUE.map(c => [c.id, c.description]));
const UNSAFE = /[<>]|javascript:|\bon\w+\s*=|[\u0000-\u001f]/i;
const lc = (x: unknown): string => String(x == null ? '' : x).toLowerCase().trim();
const clamp01 = (v: unknown): number => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(1, Number(v))) : 0);

/** a file { name, type, size } or a link { url } -> { ok, kind } | { ok: false, reason } (the trust boundary before anything is read) */
export function checkInput(x: any): { ok: true; kind: 'image' | 'video' | 'link'; url?: string } | { ok: false; reason: string } {
  if (x && typeof x.url === 'string') {
    let u: URL; try { u = new URL(x.url.trim()); } catch { return { ok: false, reason: 'That is not a link.' }; }
    return /^https?:$/.test(u.protocol) && !u.username && !u.password ? { ok: true, kind: 'link', url: u.href } : { ok: false, reason: 'Only http and https links can be read.' };
  }
  const type = lc(x && x.type), size = +(x && x.size);
  const kind = IMAGE_TYPES.includes(type) ? 'image' : VIDEO_TYPES.includes(type) ? 'video' : null;
  if (!kind) return { ok: false, reason: 'Use a PNG, JPG or WebP image, or an MP4 or WebM video.' };
  if (!(size > 0)) return { ok: false, reason: 'The file is empty.' };
  if (size > LIMITS[kind]) return { ok: false, reason: 'The ' + kind + ' is larger than ' + LIMITS[kind] / 1048576 + ' MB.' };
  return { ok: true, kind };
}
/** the first bytes of an image -> its real type, or null (a renamed file is refused, not trusted by its extension) */
export function sniffImage(u8: Uint8Array | ArrayLike<number>): string | null {
  const b = (i: number) => u8[i];
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47) return 'image/png';
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return 'image/jpeg';
  if (String.fromCharCode(b(0), b(1), b(2), b(3)) === 'RIFF' && String.fromCharCode(b(8), b(9), b(10), b(11)) === 'WEBP') return 'image/webp';
  return null;
}

/** key frames of a video: grey thumbnails (equal-length arrays, 0-255) -> indexes picked by scene change, the first always, at most `max` */
export function pickKeyFrames(greys: ArrayLike<number>[], max = MAX_FRAMES, thr = 12): number[] {
  const out: number[] = [];
  for (let i = 0; i < greys.length && out.length < max; i++) {
    if (!out.length) { out.push(i); continue; }
    const a = greys[out[out.length - 1]], g = greys[i]; let d = 0;
    for (let k = 0; k < g.length; k++) d += Math.abs(g[k] - a[k]);
    if (d / g.length > thr) out.push(i);
  }
  return out;
}

const FORM_MAP: Record<string, string> = { gauge: 'bullet', donut: 'pie', doughnut: 'pie', radar: 'ranked', bar: 'ranked', column: 'histogram', area: 'line', card: 'kpi', number: 'kpi', 'stacked bar': 'stacked', grid: 'table', list: 'table' };
export const PROMPT = ['You see a dashboard. Describe its STRUCTURE as JSON only, no prose. Never copy a number from the picture.',
  'Shape: { "name", "tiles": [{ "x", "y", "w", "h" (12-column grid, rows of ~80 px), "form" (' + FORM_KEYS.join(', ') + ', or what you see: gauge, donut, radar),',
  '"title" (the words of the tile title), "parts" (slices of a pie), "catalogue" (the closest id below), "period" (week, month)?, "confidence": { "form", "source", "period" } 0-1 }],',
  '"style": { "colors": [hex, accent first], "font" (family name), "radius" (px), "density" (compact, normal, airy), "mode" (light, dark) } }.',
  'Catalogue: ' + CATALOGUE.map(c => c.id + ' ' + c.description.title + ' (' + c.description.form + ')').join('; ') + '.'].join('\n');

const NUM_OK = new Set(['x', 'y', 'w', 'h', 'parts', 'radius']);
/** model text or object -> { ok, spec } | { ok: false, reasons, empty? } (structure only; numbers from the picture refused) */
export function checkSpec(input: unknown): { ok: true; spec: CheckedSpec } | { ok: false; empty?: boolean; reasons: string[] } {
  let d: any = input;
  if (typeof d === 'string') { try { d = JSON.parse(d.replace(/^[\s\S]*?```(?:json)?\s*|\s*```[\s\S]*$/g, '').trim() || d); } catch { return { ok: false, reasons: ['the spec is not JSON'] }; } }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return { ok: false, reasons: ['the spec must be one JSON object'] };
  const tiles = Array.isArray(d.tiles) ? d.tiles : [];
  if (!tiles.length) return { ok: false, empty: true, reasons: ['No chart or KPI found in the image.'] };
  if (tiles.length > MAX_TILES) return { ok: false, reasons: [tiles.length + ' tiles; recreate reads at most ' + MAX_TILES] };
  const reasons: string[] = [], hasNum = (v: unknown): boolean => typeof v === 'number' || (Array.isArray(v) && v.some(hasNum)) || (!!v && typeof v === 'object' && Object.values(v).some(hasNum));
  const out = tiles.map((t: any, i: number): RecreateTileSpec | null => {
    const at = 'tile ' + (i + 1);
    if (!t || typeof t !== 'object') { reasons.push(at + ' is not an object'); return null; }
    const nums = Object.keys(t).filter(k => !NUM_OK.has(k) && k !== 'confidence' && hasNum(t[k]));
    if (nums.length) { reasons.push(at + ' carries numbers read from the picture (' + nums.join(', ') + '); only structure is used'); return null; }
    const title = typeof t.title === 'string' ? t.title : '';
    if (UNSAFE.test(title)) { reasons.push(at + ' title holds markup or script'); return null; }
    const seen = lc(t.form), parts = Number.isInteger(t.parts) ? (t.parts as number) : null;
    let form = FORM_MAP[seen] || seen, note = '';
    if (form === 'pie' && parts != null && parts > 3) { form = 'ranked'; note = 'pie of ' + parts + ' parts → ranked bar (R3)'; }
    else if (seen === 'gauge') note = 'gauge → bullet (R3)';
    else if (FORM_MAP[seen] && FORM_MAP[seen] !== seen) note = seen + ' → ' + form;
    const cat = String(t.catalogue || '').toUpperCase(), c0 = t.confidence && typeof t.confidence === 'object' ? t.confidence : {};
    const known = CAT[cat] ? cat : (CATALOGUE.find(c => c.description.form === form) || CATALOGUE[0]).id;
    if (!FORM_KEYS.includes(form)) { note = (seen || 'unknown') + ' → ' + CAT[known].form + ' (nearest form)'; form = CAT[known].form; }
    const conf = { form: clamp01(c0.form ?? 0.5), source: CAT[cat] ? clamp01(c0.source ?? 0.5) : Math.min(0.3, clamp01(c0.source ?? 0.3)), period: clamp01(c0.period ?? 1) };
    const words = title.replace(/[-+−±]?[£$€]?\d[\d.,:/%]*\s*(?:wd|d|k|m|%)?\b/gi, ' ').replace(/[()[\]]/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 40);
    const n = (k: string, lo: number, hi: number, dflt: number): number => (Number.isInteger(t[k]) && t[k] >= lo && t[k] <= hi ? t[k] : dflt);
    const w = n('w', 1, 12, 6), x = Math.min(n('x', 0, 11, 0), 12 - w);
    return { i, seen: seen || form, form, note, catalogue: known, title: words || CAT[known].title, layout: { x, y: n('y', 0, 48, 0), w, h: n('h', 1, 12, 4) },
      ...(t.period && ['week', 'month'].includes(lc(t.period)) ? { period: lc(t.period) } : {}), conf };
  });
  if (reasons.length) return { ok: false, reasons };
  const s = d.style && typeof d.style === 'object' ? d.style : {};
  const colors = (Array.isArray(s.colors) ? s.colors : []).filter((c: unknown) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 6);
  const style: RecreateStyleSpec = { colors, font: typeof s.font === 'string' && !UNSAFE.test(s.font) ? s.font.slice(0, 40) : '', radius: Number.isFinite(+s.radius) ? Math.max(0, Math.min(40, +s.radius)) : null,
    density: ['compact', 'normal', 'airy'].includes(lc(s.density)) ? lc(s.density) : 'normal', mode: lc(s.mode) === 'dark' ? 'dark' : 'light' };
  const name = typeof d.name === 'string' && !UNSAFE.test(d.name) && d.name.trim() ? d.name.replace(/\d[\d.,:/%]*/g, '').trim().slice(0, 60) : 'Recreated board';
  return { ok: true, spec: { name: name || 'Recreated board', tiles: (out as RecreateTileSpec[]).sort((a, b) => a.layout.y - b.layout.y || a.layout.x - b.layout.x), style } };
}

// ---------------------------------------------------------------- style: nearest look (style × skin) to the extracted tokens
const rgb = (v: string, t: any): number[] | null => { try { return colourOf(v, t).slice(0, 3); } catch { return null; } };
const hex = (h: string): number[] => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const dist = (a: number[], b: number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** spec.style -> { look: { name, skin, mode }, accent } (accent = a tile override when no look carries the source accent closely) */
export function lookOf(style: RecreateStyleSpec): { look: { name: string; skin: string; mode: string }; accent: string | null } {
  const want = (style.colors || []).map(hex), font = lc(style.font);
  let best: { d: number; look: { name: string; skin: string; mode: string }; acc: number[] | null } | null = null;
  for (const { id } of STYLES) for (const [skin] of SKINS) {
    const look = { name: id, skin, mode: style.mode || 'light' }, t = tokensOf(look);
    const acc = rgb('var(--accent)', t), pal = ['var(--accent)', 'var(--surface)', 'var(--ink)'].map(v => rgb(v, t)).filter((x): x is number[] => x !== null);
    let d = want.length && acc ? 2 * dist(want[0], acc) + want.slice(1).reduce((s, c) => s + Math.min(...pal.map(p => dist(c, p))), 0) / Math.max(1, want.length - 1) : 0;
    const fam = lc(String(t['--font']).replace('var(--mono)', 'mono ' + t['--mono']).replace('var(--serif)', 'serif ' + t['--serif']));
    if (font && !fam.includes(font) && !(/mono/.test(font) && /mono/.test(fam)) && !(/serif/.test(font) && !/sans/.test(font) && /serif/.test(fam))) d += 60;
    if (style.radius != null) d += Math.abs(parseFloat(t['--r']) - style.radius) * 2;
    if (style.density !== 'normal') d += Math.abs(parseFloat(t['--gap'] || '10') - (style.density === 'compact' ? 6 : 18)) * 2;
    if (!best || d < best.d) best = { d, look, acc };
  }
  const accent = want.length && best!.acc && dist(want[0], best!.acc) > 60 ? style.colors[0] : null;
  return { look: best!.look, accent: accent ? readableColour(accent, best!.look) : null };
}

// ---------------------------------------------------------------- spec -> page on the open project
// a KPI needs a reference for its signed delta (R9). Never a number from the picture: DCMA compares with its guidance (100 %), anything
// else with zero; a baseline series, when the project has one, wins in messageTitle. The words after "vs" in the source title are kept.
const kpiRef = (t: RecreateTileSpec) => (['kpi', 'kpispark'].includes(t.form) ? { target: CAT[t.catalogue].query.source === 'dcma' ? 100 : 0, vs: CAT[t.catalogue].query.source === 'dcma' ? 'vs guidance' : ((/ vs\s+[a-z]+/i.exec(t.title) || [])[0] || 'vs zero').slice(0, 20) } : {});
/** env { project, schedule, ctx }, a checked spec, answers { [tileIndex]: catalogueId } -> { ok, page, asks, notes, reasons, look } */
export function buildPage(env: any, spec: CheckedSpec, answers: Record<number, string> = {}): any {
  const tiles = spec.tiles.map((t, i) => (answers[i] && CAT[answers[i]] ? { ...t, catalogue: answers[i], form: CAT[answers[i]].form === t.form || !FORM_KEYS.includes(t.form) ? CAT[answers[i]].form : t.form, conf: { ...t.conf, source: 1, form: 1 } } : t));
  const c = checkDraft({ name: spec.name, question: 'Recreated from a picture', slots: tiles.map(t => ({ catalogue: t.catalogue, form: t.form, label: t.title.replace(/\s* vs .*$/i, '') || t.title, layout: t.layout, ...(t.period ? { period: t.period } : {}), ...kpiRef(t) })) }, { min: 1, max: MAX_TILES });
  if (!c.ok) return { ok: false, reasons: c.reasons, asks: [], notes: [] };
  const f = fillDraft(c.draft, env.project, env.schedule, env.ctx || {});
  const { look, accent } = lookOf(spec.style);
  let page: BoardPage = { ...f.page, style: look, gen: { ...f.page.gen, source: 'Recreated by Skedy' },
    widgets: f.page.widgets.map(w => (accent ? { ...w, options: { ...w.options, colors: { ...((w.options || {}).colors || {}), main: accent } } } : w)) };
  // binding confidence: a tile whose query finds nothing on this project is not bound, whatever the model guessed
  const conf = tiles.map((t, i) => { const w = page.widgets[i], empty = !w || !evaluateQuery(env.project, env.schedule, w.query, env.ctx || {}).series.length; return { ...t.conf, source: empty ? 0 : t.conf.source }; });
  const asks = tiles.map((t, i) => ({ i, title: t.title, form: t.form, catalogue: t.catalogue, conf: conf[i], min: Math.min(conf[i].form, conf[i].source, conf[i].period) }))
    .filter(a => a.min < ASK && !answers[a.i]).map(a => ({ ...a, options: CATALOGUE.filter(c => c.description.form === a.form || c.id === a.catalogue).slice(0, 12).map(c => ({ id: c.id, title: c.description.title })) }));
  // the source's tile count and order are its structure: R12 is reported, not enforced; anything else goes through the gate's own fixes
  const blocking = (g: GateResult) => g.failures.filter(x => x.rule !== 'R12');
  let gate = gatePage(page, env.project, env.schedule, env.ctx || {}), notes = tiles.filter(t => t.note).map(t => 'tile ' + (t.i + 1) + ': ' + t.note);
  if (blocking(gate).length) {
    const x = fixAll(page, env.project, env.schedule, env.ctx || {});
    if (blocking(x.gate).length < blocking(gate).length) { notes.push('fixed by the gate: ' + [...new Set(blocking(gate).map(r => r.rule))].join(', ')); page = { ...x.page, style: look, gen: page.gen }; gate = gatePage(page, env.project, env.schedule, env.ctx || {}); }
  }
  notes = [...notes, ...gate.failures.filter(x => x.rule === 'R12').map(x => 'kept from the source: ' + x.why)];
  const reasons = blocking(gate).map(x => (x.tile ? x.tile + ' ' : '') + x.rule + ': ' + x.why + ' - ' + x.fix);
  return { ok: !reasons.length, page, gate, asks, notes, reasons, look, conf };
}

/** images [{ type, data (base64) }] or text (a fetched page) -> the model -> checked spec -> page. model: async (msgs) -> text */
export async function recreate(env: any, input: { text?: string; images?: any[] }, model: ((msgs: any[]) => Promise<any>) | null | undefined, answers: Record<number, string> = {}): Promise<any> {
  if (!model) return { ok: false, reasons: ['The active model cannot read images. Pick a vision model in Models.'] };
  const msg = { role: 'user', content: PROMPT + (input.text ? '\n\nThe dashboard page as text (headings, labels, chart titles):\n' + String(input.text).slice(0, 8000) : ''), ...(input.images && input.images.length ? { images: input.images.slice(0, MAX_FRAMES) } : {}) };
  let out: any; try { out = await model([msg]); } catch (e: any) { return { ok: false, reasons: ['the model did not answer: ' + String((e && e.message) || e).slice(0, 160)] }; }
  const c = checkSpec(out);
  if (!c.ok) return { ok: false, empty: !!c.empty, reasons: c.reasons };
  return { ...buildPage(env, c.spec, answers), spec: c.spec };
}

// ---------------------------------------------------------------- match score
const words = (s: string): string[] => lc(s).replace(/[^a-z ]/g, ' ').split(/\s+/).filter(w => w.length > 1);
const iou = (a: WidgetLayout, b: WidgetLayout): number => { const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)), i = ix * iy; return i / (a.w * a.h + b.w * b.h - i || 1); };
const byPos = <T extends { layout: WidgetLayout }>(xs: T[]): T[] => [...xs].sort((a, b) => a.layout.y - b.layout.y || a.layout.x - b.layout.x);
/** source spec tiles vs our page -> { score, parts: { slots, forms, titles, grid }, diffs } */
export function structureScore(spec: CheckedSpec, page: BoardPage): { score: number; parts: { slots: number; forms: number; titles: number; grid: number }; counts: { slots: [number, number]; forms: [number, number] }; diffs: string[] } {
  const src = byPos(spec.tiles), ours = byPos(page.widgets || []), n = Math.max(src.length, ours.length) || 1, diffs: string[] = [];
  let forms = 0, titles = 0, grid = 0;
  src.forEach((t, i) => {
    const w = ours[i]; if (!w) { diffs.push('tile ' + (i + 1) + ' (' + t.title + ') is missing'); return; }
    if (w.form === t.seen) forms++; else diffs.push('tile ' + (i + 1) + ': ' + t.seen + ' → ' + w.form);
    const sw = words(t.title), ow = new Set(words(w.title)), hit = sw.length ? sw.filter(x => ow.has(x)).length / sw.length : 1;
    titles += hit; if (hit < 0.5) diffs.push('tile ' + (i + 1) + ' title "' + w.title + '" vs "' + t.title + '"');
    const g = iou(t.layout, w.layout); grid += g; if (g < 0.5) diffs.push('tile ' + (i + 1) + ' moved or resized');
  });
  const parts = { slots: Math.min(src.length, ours.length) / n, forms: forms / n, titles: titles / n, grid: grid / n };
  return { score: (parts.slots + parts.forms + parts.titles + parts.grid) / 4, parts, counts: { slots: [Math.min(src.length, ours.length), src.length], forms: [forms, src.length] }, diffs };
}

/** a page drawn as a small RGBA raster ({ width, height, data }): page background, tile cards, an accent glyph per form. The look side of the
 *  score compares this with the source picture at the same size.
 *  Node fallback only: in the browser Recreate.tsx scores against the real board rendered to an image */
export function rasterOf(page: BoardPage, W = 96, H = 64): RgbaRaster {
  const t = tokensOf(page.style), col = (v: string, d: number[]): number[] => rgb(v, t) || d;
  const bg = col('var(--canvas)', [245, 245, 245]), card = col('var(--surface)', [255, 255, 255]), acc = col('var(--accent)', [40, 80, 160]), line = col('var(--line)', [220, 220, 220]);
  const data = new Uint8ClampedArray(W * H * 4), rows = Math.max(1, ...(page.widgets || []).map(w => w.layout.y + w.layout.h));
  const put = (x: number, y: number, c: number[]): void => { if (x < 0 || y < 0 || x >= W || y >= H) return; const k = (y * W + x) * 4; data[k] = c[0]; data[k + 1] = c[1]; data[k + 2] = c[2]; data[k + 3] = 255; };
  const rect = (x0: number, y0: number, x1: number, y1: number, c: number[]): void => { for (let y = Math.round(y0); y < Math.round(y1); y++) for (let x = Math.round(x0); x < Math.round(x1); x++) put(x, y, c); };
  rect(0, 0, W, H, bg);
  for (const w of page.widgets || []) {
    const L = w.layout, x0 = L.x / 12 * W + 1, y0 = L.y / rows * H + 1, x1 = (L.x + L.w) / 12 * W - 1, y1 = (L.y + L.h) / rows * H - 1, cw = x1 - x0, ch = y1 - y0;
    const a = (w.options && w.options.colors && w.options.colors.main && /^#/.test(w.options.colors.main)) ? hex(w.options.colors.main) : acc;
    rect(x0, y0, x1, y1, card); rect(x0 + 1, y0 + 1, x0 + cw * 0.6, y0 + 2, line); // title rule
    if (['kpi', 'kpispark', 'bullet'].includes(w.form)) rect(x0 + 2, y0 + ch * 0.45, x0 + cw * 0.5, y0 + ch * 0.75, a);
    else if (['table', 'chips', 'notes'].includes(w.form)) for (let y = y0 + 4; y < y1 - 1; y += 3) rect(x0 + 2, y, x1 - 2, y + 1, line);
    else if (w.form === 'pie') { const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 + 1, r = Math.min(cw, ch) / 3; for (let y = cy - r; y < cy + r; y++) for (let x = cx - r; x < cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) put(Math.round(x), Math.round(y), a); }
    else if (['line', 'scurve', 'banana', 'flow', 'mta'].includes(w.form)) for (let x = x0 + 2; x < x1 - 2; x++) { const y = y1 - 2 - (x - x0) / cw * (ch - 6); put(Math.round(x), Math.round(y), a); put(Math.round(x), Math.round(y) + 1, a); }
    else { const n = 5; for (let k = 0; k < n; k++) { const bx = x0 + 2 + k * (cw - 4) / n; rect(bx, y1 - 2 - (ch - 6) * (0.4 + 0.12 * k), bx + (cw - 4) / n - 1, y1 - 2, a); } }
  }
  return { width: W, height: H, data };
}

const grey = (img: RgbaRaster): Float64Array => { const g = new Float64Array(img.width * img.height); for (let i = 0; i < g.length; i++) g[i] = 0.299 * img.data[i * 4] + 0.587 * img.data[i * 4 + 1] + 0.114 * img.data[i * 4 + 2]; return g; };
/** two RGBA rasters of one size -> { score, hist, ssim } (colour histogram intersection, 4 levels a channel; SSIM over 8 × 8 blocks of grey) */
export function lookScore(a: RgbaRaster | null | undefined, b: RgbaRaster | null | undefined): { score: number; hist: number; ssim: number } | null {
  if (!a || !b || a.width !== b.width || a.height !== b.height) return null;
  const hist = (img: RgbaRaster): Float64Array => { const h = new Float64Array(64), n = img.width * img.height; for (let i = 0; i < n; i++) h[(img.data[i * 4] >> 6) * 16 + (img.data[i * 4 + 1] >> 6) * 4 + (img.data[i * 4 + 2] >> 6)] += 1 / n; return h; };
  const ha = hist(a), hb = hist(b); let inter = 0; for (let i = 0; i < 64; i++) inter += Math.min(ha[i], hb[i]);
  const ga = grey(a), gb = grey(b), W = a.width, C1 = 6.5025, C2 = 58.5225; let s = 0, k = 0;
  for (let by = 0; by + 8 <= a.height; by += 8) for (let bx = 0; bx + 8 <= W; bx += 8) {
    let ma = 0, mb = 0; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { ma += ga[(by + y) * W + bx + x]; mb += gb[(by + y) * W + bx + x]; }
    ma /= 64; mb /= 64; let va = 0, vb = 0, cv = 0;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const p = ga[(by + y) * W + bx + x] - ma, q = gb[(by + y) * W + bx + x] - mb; va += p * p; vb += q * q; cv += p * q; }
    va /= 63; vb /= 63; cv /= 63;
    s += ((2 * ma * mb + C1) * (2 * cv + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2)); k++;
  }
  const ssim = Math.max(0, k ? s / k : 0);
  return { score: (inter + ssim) / 2, hist: inter, ssim };
}

/** -> { score, structure, look, diffs } (look null when there is no source picture, e.g. a link read as text: structure alone then).
 *  ours = our board rendered to a raster of the source's size (Recreate.tsx, the real Grid through Board pageSvg); without it (Node) the schematic */
export function matchScore(spec: CheckedSpec, page: BoardPage, srcRaster: RgbaRaster | null = null, ours: RgbaRaster | null = null): { score: number; structure: ReturnType<typeof structureScore>; look: ReturnType<typeof lookScore>; diffs: string[] } {
  const st = structureScore(spec, page), lk = srcRaster ? lookScore(srcRaster, ours || rasterOf(page, srcRaster.width, srcRaster.height)) : null;
  return { score: lk ? W_STRUCT * st.score + W_LOOK * lk.score : st.score, structure: st, look: lk, diffs: st.diffs };
}
