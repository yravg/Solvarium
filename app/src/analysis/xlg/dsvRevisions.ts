// XLG-24..31 cut-offs read from DSV-Sch. sheet names across a folder of books (board 27) and the revision diff with stable activity IDs
// (board 28). Pure; moments are integer minutes (dsvTime.js).
import { decodeRows } from './dsvGantt.js';
import { MIN_DAY } from './dsvTime.js';

export type ParsedSheetName = { day: number; mon: number } | { bare: true } | null;

export interface FileStamp {
  y: number;
  m: number;
  d: number;
  hhmm: number | null;
}

export interface SheetStats {
  tasks: number;
  done: number;
  finish: number | null;
  fingerprint: string;
}

export interface CutoffEntry {
  key: number;
  dataDate: number;
  sheet: string;
  scroll: number | null;
  check: { expected: number; diffDays: number | null; mark: boolean };
  tasks: number;
  done: number;
  finish: number | null;
  files: string[];
  held: string[];
  kept: string;
  states: Array<{ fingerprint: string; tasks: number; files: string[]; saved: number }>;
  drafts: Array<{ fingerprint: string; tasks: number; files: string[]; saved: number; label: string }>;
  label: string;
}

export interface MatchPair {
  a: number;
  b: number;
  how: 'text' | 'renamed' | 'confirmed' | 'waiting';
  score: number;
  neighbours?: number;
}

export interface RevDiffRow {
  id: string;
  group: 'added' | 'removed' | 'renamed' | 'moved' | 'same';
  waiting?: boolean;
  left: { text: string; finish: number; progress: number } | null;
  right: { text: string; finish: number; progress: number } | null;
  dPrevH: number | null;
  dBaseH: number | null;
  slip: 'none' | 'amber' | 'red';
}

const MAX_DAY = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function parseSheetName(name: unknown): ParsedSheetName {
  const s = String(name ?? '').trim();
  if (/^DSV-Sch\.?$/i.test(s)) return { bare: true };
  const m = /^DSV-Sch\.?\s*\(?\s*(\d{1,2})[-\s]?([A-Za-z]{3})[A-Za-z]*\s*\)?$/i.exec(s);
  if (!m) return null;
  const mon = MONTHS.indexOf(m[2].toLowerCase()) + 1;
  return mon && +m[1] >= 1 && +m[1] <= MAX_DAY[mon - 1] ? { day: +m[1], mon } : null;
}

export function fileStamp(name: unknown): FileStamp | null {
  const m = /_(\d{2})(\d{2})(\d{2})(?:_(\d{2})(\d{2}))?(?=[^\d]|$)/.exec(String(name));
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return null;
  return { y: 2000 + +m[1], m: +m[2], d: +m[3], hhmm: m[4] ? +m[4] * 60 + +m[5] : null };
}

const dayOf = (y: number, m: number, d: number): number => Date.UTC(y, m - 1, d) / 60000;
const validDay = (y: number, m: number, d: number): boolean => new Date(Date.UTC(y, m - 1, d)).getUTCDate() === d;

const enc = new TextEncoder();
export function fnv(str: string): string {
  let h = 0x811c9dc5;
  for (const b of enc.encode(str)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

export function sheetStats(rows: Array<{ text: string; start: number; end: number; progress: number | null }>, dataDate: number): SheetStats {
  const dec = decodeRows(rows, dataDate) as { counts: { complete: number } };
  return {
    tasks: rows.length, done: dec.counts.complete, finish: rows.length ? Math.max(...rows.map((r) => r.end)) : null,
    fingerprint: fnv(rows.map((r) => `${r.text}|${r.start}|${r.end}|${r.progress}`).join('\n')),
  };
}

export function readCutoffs({ files, campaignStart, dayStartHour = 6 }: {
  files: Array<{ name: string; saved: number; active?: string; sheets: Array<{ name: string; hidden?: boolean; scroll?: number | null; stats?: SheetStats | null }> }>;
  campaignStart: number;
  dayStartHour?: number;
}) {
  const startDay = Math.floor(campaignStart / MIN_DAY) * MIN_DAY;
  const occ: Array<{ file: string; saved: number; active: boolean; sheet: string; hidden: boolean; scroll: number | null | undefined; dataDate: number; day: number; stats: SheetStats }> = [];
  const frag = new Map<string, { sheet: string; files: string[]; hidden: boolean }>();
  for (const f of files) {
    const stamp = fileStamp(f.name);
    for (const sh of f.sheets) {
      if (!sh.stats) continue;
      const p = parseSheetName(sh.name);
      if (!p) { const k = sh.name; if (!frag.has(k)) frag.set(k, { sheet: k, files: [], hidden: !!sh.hidden }); frag.get(k)!.files.push(f.name); continue; }
      let day: number;
      if ('bare' in p) {
        if (!stamp || !validDay(stamp.y, stamp.m, stamp.d)) continue;
        day = dayOf(stamp.y, stamp.m, stamp.d);
      } else {
        let y = new Date(startDay * 60000).getUTCFullYear();
        while (!validDay(y, p.mon, p.day) || dayOf(y, p.mon, p.day) < startDay) y++;
        day = dayOf(y, p.mon, p.day);
      }
      const sameDay = Boolean(stamp && validDay(stamp.y, stamp.m, stamp.d) && dayOf(stamp.y, stamp.m, stamp.d) === day);
      const t = day + (sameDay && stamp!.hhmm != null ? stamp!.hhmm : dayStartHour * 60);
      occ.push({ file: f.name, saved: f.saved, active: f.active === sh.name, sheet: sh.name, hidden: !!sh.hidden, scroll: sh.scroll, dataDate: t, day, stats: sh.stats });
    }
  }
  const byDay = new Map<number, typeof occ>();
  for (const o of occ) { if (!byDay.has(o.day)) byDay.set(o.day, []); byDay.get(o.day)!.push(o); }
  const cutoffs: CutoffEntry[] = [...byDay.keys()].sort((a, b) => a - b).map((day) => {
    const list = byDay.get(day)!.sort((a, b) => a.saved - b.saved || (a.file < b.file ? -1 : 1));
    const act = list.filter((o) => o.active), kept = (act.length ? act : list)[(act.length ? act : list).length - 1];
    const dataDate = Math.max(...list.map((o) => o.dataDate));
    const states: Array<{ fingerprint: string; tasks: number; files: string[]; saved: number }> = [];
    for (const o of list) {
      let s = states.find((x) => x.fingerprint === o.stats.fingerprint);
      if (!s) { s = { fingerprint: o.stats.fingerprint, tasks: o.stats.tasks, files: [], saved: o.saved }; states.push(s); }
      s.files.push(o.file); s.saved = Math.max(s.saved, o.saved);
    }
    const label = new Date(day * 60000).toISOString().slice(8, 10) + '-' + MONTHS[new Date(day * 60000).getUTCMonth()].replace(/^./, (c) => c.toUpperCase());
    const drafts = states.filter((s) => s.fingerprint !== kept.stats.fingerprint).sort((a, b) => a.saved - b.saved)
      .map((s, i) => ({ ...s, label: `${label} ${String.fromCharCode(97 + i)}` }));
    const expected = startDay + (dayStartHour * 60) + (kept.scroll ?? 0) * MIN_DAY;
    const diffDays = kept.scroll == null ? null : Math.round((day + dayStartHour * 60 - expected) / MIN_DAY);
    return {
      key: dataDate, dataDate, sheet: kept.sheet, scroll: kept.scroll ?? null, check: { expected, diffDays, mark: diffDays != null && Math.abs(diffDays) > 1 },
      tasks: kept.stats.tasks, done: kept.stats.done, finish: kept.stats.finish,
      files: act.map((o) => o.file), held: [...new Set(list.map((o) => o.file))], kept: kept.file, states, drafts, label,
    };
  });
  return {
    cutoffs, fragments: [...frag.values()], filesRead: files.length,
    current: cutoffs.length ? cutoffs[cutoffs.length - 1].key : null, baseline: cutoffs.length ? cutoffs[0].key : null,
  };
}

export const exportSheetName = (dataDate: number): string => 'DSV-Sch. ' + new Date(dataDate * 60000).toISOString().slice(0, 10);

export function finishTrend(cutoffs: Array<{ dataDate: number; finish: number; done: number }>) {
  const points = cutoffs.map((c) => ({ dataDate: c.dataDate, finish: c.finish, done: c.done }));
  let peak: { dataDate: number; finish: number; done: number } | null = null;
  for (const p of points) if (!peak || p.finish > peak.finish) peak = p;
  return { points, peak, slipToBase: points.length ? points[points.length - 1].finish - points[0].finish : 0 };
}

const norm = (t: unknown): string => String(t ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
export const pairKey = (a: unknown, b: unknown): string => norm(a) + ' => ' + norm(b);
export function similarity(a: unknown, b: unknown): number {
  const bi = (s: unknown): Map<string, number> => { const t = norm(s).replace(/[^a-z0-9]+/g, ' '), out = new Map<string, number>(); for (let i = 0; i < t.length - 1; i++) { const g = t.slice(i, i + 2); out.set(g, (out.get(g) || 0) + 1); } return out; };
  const x = bi(a), y = bi(b);
  let nx = 0, ny = 0, both = 0;
  for (const v of x.values()) nx += v;
  for (const [g, v] of y) { ny += v; both += Math.min(v, x.get(g) || 0); }
  return nx + ny ? (2 * both) / (nx + ny) : 1;
}

export function matchSheets(
  a: Array<{ text: string }>,
  b: Array<{ text: string }>,
  { decisions = {}, threshold = 0.85, floor = 0.5 }: { decisions?: Record<string, string>; threshold?: number; floor?: number } = {},
): { pairs: MatchPair[]; added: number[]; removed: number[] } {
  const A = a.map((r) => norm(r.text)), B = b.map((r) => norm(r.text)), n = A.length, m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const pairs: MatchPair[] = [], ma = new Int32Array(n).fill(-1), mb = new Int32Array(m).fill(-1);
  const gaps: Array<[number, number, number, number]> = [];
  let i = 0, j = 0, gi = 0, gj = 0;
  const flush = (ei: number, ej: number): void => { if (ei > gi || ej > gj) gaps.push([gi, ei, gj, ej]); };
  while (i < n && j < m) {
    if (A[i] === B[j]) { flush(i, j); pairs.push({ a: i, b: j, how: 'text', score: 1 }); ma[i] = j; mb[j] = i; i++; j++; gi = i; gj = j; }
    else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  flush(n, m);
  for (const [i0, i1, j0, j1] of gaps) {
    const cand: Array<{ x: number; y: number; s: number; dec: string | undefined }> = [];
    for (let x = i0; x < i1; x++) for (let y = j0; y < j1; y++) {
      const dec = decisions[pairKey(a[x].text, b[y].text)];
      if (dec === 'different') continue;
      const s = similarity(a[x].text, b[y].text);
      if (s >= threshold || dec === 'same' || s >= floor) cand.push({ x, y, s, dec });
    }
    cand.sort((p, q) => q.s - p.s || p.x - q.x || p.y - q.y);
    for (const c of cand) {
      if (ma[c.x] >= 0 || mb[c.y] >= 0) continue;
      ma[c.x] = c.y; mb[c.y] = c.x;
      pairs.push({ a: c.x, b: c.y, how: c.s >= threshold ? 'renamed' : c.dec === 'same' ? 'confirmed' : 'waiting', score: Math.round(c.s * 100) / 100 });
    }
  }
  for (const p of pairs) {
    let nb = 0;
    if (p.a > 0 && p.b > 0 && ma[p.a - 1] === p.b - 1) nb++;
    if (p.a < n - 1 && p.b < m - 1 && ma[p.a + 1] === p.b + 1) nb++;
    p.neighbours = nb;
  }
  pairs.sort((p, q) => p.b - q.b);
  return { pairs, added: [...mb.keys()].filter((y) => mb[y] < 0), removed: [...ma.keys()].filter((x) => ma[x] < 0) };
}

const idOf = (k: number): string => 'DP-' + String(k).padStart(4, '0');
export function chainIds(sheets: Array<Array<{ text: string }>>, decisions: Record<string, string> = {}): { ids: string[][]; how: string[][]; next: number } {
  let next = 1;
  const ids: string[][] = [], how: string[][] = [];
  sheets.forEach((rows, s) => {
    if (s === 0) { ids.push(rows.map(() => idOf(next++))); how.push(rows.map(() => 'new')); return; }
    const m = matchSheets(sheets[s - 1], rows, { decisions }), id: Array<string | null> = rows.map(() => null), hw = rows.map(() => 'new');
    for (const p of m.pairs) { id[p.b] = ids[s - 1][p.a]; hw[p.b] = p.how; }
    for (let y = 0; y < rows.length; y++) if (!id[y]) id[y] = idOf(next++);
    ids.push(id as string[]); how.push(hw);
  });
  return { ids, how, next };
}

const slipOf = (h: number | null): 'none' | 'amber' | 'red' => (h == null || h <= 0 ? 'none' : h <= 24 ? 'amber' : 'red');
export function revDiff({ left, right, leftIds, rightIds, base = null, baseIds = null, waiting = new Set<string>() }: {
  left: Array<{ text: string; finish: number; progress: number }>;
  right: Array<{ text: string; finish: number; progress: number }>;
  leftIds: string[];
  rightIds: string[];
  base?: Array<{ text: string; finish: number; progress: number }> | null;
  baseIds?: string[] | null;
  waiting?: Set<string>;
}) {
  const li = new Map(leftIds.map((id, i) => [id, i])), bi = baseIds ? new Map(baseIds.map((id, i) => [id, i])) : new Map<string, number>();
  const rows: RevDiffRow[] = [], counts = { same: 0, renamed: 0, waiting: 0, added: 0, removed: 0, moved: 0, progress: 0 }, seen = new Set<string>();
  rightIds.forEach((id, y) => {
    const r = right[y], x = li.get(id), l = x == null ? null : left[x], b = bi.has(id) && base ? base[bi.get(id)!] : null;
    const dBaseH = b ? (r.finish - b.finish) / 60 : null;
    if (!l) { counts.added++; rows.push({ id, group: 'added', left: null, right: r, dPrevH: null, dBaseH, slip: 'none' }); return; }
    seen.add(id);
    const dPrevH = (r.finish - l.finish) / 60, renamed = norm(l.text) !== norm(r.text);
    if (renamed) { counts.renamed++; if (waiting.has(id)) counts.waiting++; } else counts.same++;
    if (dPrevH !== 0) counts.moved++;
    if (l.progress !== r.progress) counts.progress++;
    rows.push({ id, group: renamed ? 'renamed' : dPrevH !== 0 ? 'moved' : 'same', waiting: waiting.has(id), left: l, right: r, dPrevH, dBaseH, slip: slipOf(dPrevH) });
  });
  leftIds.forEach((id, x) => { if (!seen.has(id)) { counts.removed++; rows.push({ id, group: 'removed', left: left[x], right: null, dPrevH: null, dBaseH: null, slip: 'none' }); } });
  const lastLeft = new Map(left.map((r) => [norm(r.text), r]));
  const traps: Array<{ id: string; right: { text: string; finish: number; progress: number }; textOnly: { text: string; finish: number; progress: number }; falseH: number; idH: number | null }> = [];
  rows.forEach((row) => {
    if (!row.left || !row.right) return;
    const t = lastLeft.get(norm(row.right.text));
    if (t && t !== row.left) traps.push({ id: row.id, right: row.right, textOnly: t, falseH: (row.right.finish - t.finish) / 60, idH: row.dPrevH });
  });
  return { rows, counts, traps };
}

export function pickBaseline<T extends { key: number }>(
  cutoffs: T[],
  stored: number | { key: number; name?: string | null } | null = null,
): { baseline: T | null; stored: number | { key: number; name?: string | null } | null; name: string | null } {
  const key = stored && typeof stored === 'object' ? stored.key : stored;
  const hit = key != null ? cutoffs.find((c) => c.key === key) : undefined;
  if (hit) return { baseline: hit, stored, name: stored && typeof stored === 'object' ? (stored.name ?? null) : null };
  const oldest = cutoffs.reduce<T | null>((a, c) => (!a || c.key < a.key ? c : a), null);
  return { baseline: oldest, stored: oldest ? oldest.key : null, name: null };
}
