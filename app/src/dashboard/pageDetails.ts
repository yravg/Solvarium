// DFS-020 page details (canvas F08; uiux template-groups.md "memorable detail"), the pure half of PageDetails.tsx: the Console command
// line parser, the Poster headline KPI and the Editorial findings. Each reads the evaluated results the grid already has; nothing is computed
// again and nothing here writes the board (the board actions do, through the same calls as the rail, the Style picker and Export).
import { STYLE_IDS, SKINS } from './styles.ts';
import { ragOf } from './board.ts';

export type ParsedCommand =
  | { kind: 'filter'; patch: Record<string, string> }
  | { kind: 'style'; patch: Record<string, string> }
  | { kind: 'export'; fmt: string }
  | { kind: 'edit' }
  | { kind: 'help' }
  | { kind: 'none' }
  | { kind: 'error'; key: string; slots: Record<string, string> };

export interface HeadlineResult {
  w: any;
  name: string;
  v: number;
  unit: string;
  rag: string | null;
}

export interface FindingEntry {
  id: string;
  label: string;
  v: number | null;
  unit?: string;
  text: string | null;
}

export const EXPORTS: string[] = ['pdf', 'png', 'svg', 'xlsx', 'csv'];
const FIELDS: Record<string, string> = { wbs: 'wbs', phase: 'phase', resp: 'responsible', responsible: 'responsible', period: 'period' };
const norm = (s: unknown): string => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '');
const unq = (s: unknown): string => String(s).replace(/^"|"$/g, '');
/** value typed by the user -> the option it names: exact (ignoring case and punctuation), else the first that starts with it */
function pick(v: string, items: Array<{ value: string; label: string }>): { value: string; label: string } | null {
  const q = norm(v); if (!q) return null;
  return items.find(i => norm(i.value) === q || norm(i.label) === q) || items.find(i => norm(i.label).startsWith(q) || norm(i.value).startsWith(q)) || null;
}

/** one command line (untrusted text) + the filter options { wbs, phase, responsible } -> what to run:
 *  { kind: 'filter', patch } | { kind: 'style', patch } | { kind: 'export', fmt } | { kind: 'edit' } | { kind: 'help' } | { kind: 'none' } | { kind: 'error', key, slots } */
export function parseCommand(text: unknown, opts: Record<string, any> = {}): ParsedCommand {
  const words = String(text || '').slice(0, 200).trim().match(/\w+="[^"]*"|"[^"]*"|\S+/g) || [];
  const [c0, ...args] = words, cmd = (c0 || '').toLowerCase(), err = (key: string, slots: Record<string, string> = {}): ParsedCommand => ({ kind: 'error', key, slots });
  if (!cmd) return { kind: 'none' };
  if (cmd === 'help' || cmd === '?') return { kind: 'help' };
  if (cmd === 'edit') return { kind: 'edit' };
  if (cmd === 'filter') {
    if (args.length === 1 && /^(clear|all|reset)$/i.test(args[0])) return { kind: 'filter', patch: { wbs: 'All', phase: 'All', responsible: 'All' } };
    if (!args.length) return err('cmd_filter_use');
    const patch: Record<string, string> = {};
    for (const a of args) {
      const m = /^(\w+)=(.+)$/.exec(a), field = m && FIELDS[m[1].toLowerCase()];
      if (!field || !m) return err('cmd_bad_field', { f: a.split('=')[0] });
      const all = { value: 'All', label: 'All' }, plain = (xs: string[] | undefined) => (xs || []).map(x => ({ value: x, label: x }));
      const items = field === 'period' ? plain(['week', 'month']) : field === 'responsible' ? [all, ...(opts.responsible || [])] : [all, ...plain(opts[field])];
      const it = pick(unq(m[2]), items); if (!it) return err('cmd_bad_value', { f: m[1], v: unq(m[2]) });
      patch[field] = it.value;
    }
    return { kind: 'filter', patch };
  }
  if (cmd === 'style') {
    if (!args.length) return err('cmd_style_use');
    const patch: Record<string, string> = {};
    for (const a of args.map(unq)) {
      const id = STYLE_IDS.find((s: string) => s.toLowerCase() === a.toLowerCase()), skin = SKINS.find((sk: string[]) => sk[0] === a.toLowerCase() || norm(sk[1]) === norm(a));
      if (id) patch.name = id; else if (/^(light|dark)$/i.test(a)) patch.mode = a.toLowerCase(); else if (skin) patch.skin = skin[0]; else return err('cmd_bad_style', { v: a });
    }
    return { kind: 'style', patch };
  }
  if (cmd === 'export') { const fmt = (args[0] || '').toLowerCase(); return EXPORTS.includes(fmt) ? { kind: 'export', fmt } : err('cmd_export_use'); }
  return err('cmd_unknown', { c: (c0 || '').slice(0, 24) });
}

/** the page's filters as the command that sets them (the Console line's placeholder) */
export const filterCommand = (f: Record<string, any> | null | undefined): string => 'filter ' + ['wbs', 'phase', 'responsible', 'period'].filter(k => f && f[k] != null).map(k => (k === 'responsible' ? 'resp' : k) + '=' + (/\s/.test(f![k]) ? '"' + f![k] + '"' : f![k])).join(' ');

const last = (s: any): number | null => { const p = s && s.pts[s.pts.length - 1]; return p && Number.isFinite(+p.v) ? +p.v : null; };
const RANK: Record<string, number> = { red: 0, amber: 1, green: 2 };
/** order (tiles in reading order) + res (id -> evaluated result) -> the Poster hero: the KPI that needs the most attention (red, then amber,
 *  then the first) as { w, name, v, unit, rag }, or null when the page has no KPI tile with a value */
export function headlineOf(order: any[], res: Record<string, any>): HeadlineResult | null {
  let best: (HeadlineResult & { rank: number }) | null = null;
  for (const w of order) {
    const r = res[w.id]; if (w.form !== 'kpi' || !r) continue;
    for (let i = 0; i < r.series.length; i++) {
      const s = r.series[i], v = last(s); if (v == null) continue;
      const rag = ragOf(v, w.options.thresholds), rank = rag ? RANK[rag] : 3;
      if (!best || rank < best.rank) best = { w, name: s.name, v, unit: i > 0 && !w.options.units ? '' : w.options.units || r.unit || '', rag, rank };
    }
  }
  return best ? { w: best.w, name: best.name, v: best.v, unit: best.unit, rag: best.rag } : null;
}

/** the Editorial margin index: one finding per tile in reading order (a KPI tile its value that needs attention, as the hero; a note its first
 *  sentence; a labelled chart its largest value; a time chart the last value of its first series), at most `max` -> [{ id, label, v, unit, text }] */
export function findingsOf(order: any[], res: Record<string, any>, max = 6): FindingEntry[] {
  const out: FindingEntry[] = [];
  for (const w of order) {
    const r = res[w.id]; if (!r || out.length >= max) continue;
    const title = w.title || w.id;
    if (r.text != null) { const t = String(r.text).trim().split(/(?<=[.!?])\s/)[0].slice(0, 90); if (t) out.push({ id: w.id, label: title, v: null, text: t }); continue; }
    if (w.form === 'kpi') { const h = headlineOf([w], res); if (h) out.push({ id: w.id, label: h.name, v: h.v, unit: h.unit, text: null }); continue; }
    const s = r.series[0]; if (!s || !s.pts.length) continue;
    if (s.pts.some((p: any) => p.label != null)) { const top = s.pts.reduce((a: any, p: any) => (p.v > a.v ? p : a)); out.push({ id: w.id, label: title + ': ' + top.label, v: +top.v, text: null }); }
    else { const v = last(s); if (v != null) out.push({ id: w.id, label: title + (r.series.length > 1 ? ' · ' + s.name : ''), v, text: null }); }
  }
  return out;
}

const ROMAN: [number, string][] = [[10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
/** 1..39 -> i..xxxix (the Editorial index numerals) */
export function roman(n: number): string { let s = ''; for (const [v, r] of ROMAN) while (n >= v) { s += r; n -= v; } return s; }
/** a page title -> the Console path segment (dash/<first word>/, canvas F08 dash/exec/) */
export const slugOf = (t: unknown): string => (String(t || '').toLowerCase().match(/[a-z0-9]+/) || ['page'])[0].slice(0, 12);
