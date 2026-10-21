// XLG-24..31 cut-offs read from DSV-Sch. sheet names across a folder of books (board 27) and the revision diff with stable activity IDs
// (board 28). Pure; moments are integer minutes (dsvTime.js).
//
// parseSheetName(name) -> { day, mon (1-12) } | { bare: true } | null. 'DSV-Sch. 14-FEB', 'DSV-Sch. (20-Dec)', 'DSV-Sch.' (bare).
// fileStamp(name) -> { y, m, d, hhmm? } from '_YYMMDD' or '_YYMMDD_HHMM' in a file name, or null.
// sheetStats(rows, dataDate) -> { tasks, done, finish, fingerprint } (done = rows complete after decoding; fingerprint = FNV-1a of the rows).
// readCutoffs({ files: [{ name, saved, active, sheets: [{ name, hidden, scroll, stats | null }] }], campaignStart, dayStartHour = 6 })
//   -> { cutoffs: [{ key, dataDate, sheet, scroll, check: { expected, diffDays, mark }, tasks, done, finish, files (where active), held (every
//        file holding it), kept, states: [{ fingerprint, tasks, files, saved }], drafts: [{ label, ... }] }], fragments: [{ sheet, files }],
//        current, baseline, filesRead }
//   One cut-off per data date read from the sheet name (year: the first on or after the campaign start), never from a '(NN)' file suffix; a
//   bare 'DSV-Sch.' takes the file-name date; an hhmm in the file name sets the time, else the report-day start. Duplicates keep the latest
//   file where the sheet is active (else the latest holding it); different contents under one name are kept as drafts ('06-Feb a', 'b').
//   A template sheet whose name is not a cut-off is a fragment. scroll = scrolling_increment days; marked when more than 1 day off.
// exportSheetName(dataDate) -> 'DSV-Sch. 2026-02-14'.
// finishTrend(cutoffs) -> { points: [{ dataDate, finish, done }], peak, slipToBase (minutes) }.
// similarity(a, b) -> Dice coefficient of character bigrams of the lowered alphanumeric text (0..1).
// matchSheets(a, b, { decisions, threshold = 0.85, floor = 0.5 }) rows: [{ text }] -> { pairs: [{ a, b, how, score, neighbours }], added, removed }
//   how: text (same text, aligned in order: a repeated text pairs with its own occurrence) | renamed (score >= threshold) | confirmed
//   (decisions[key] = 'same') | waiting (floor <= score < threshold, no decision). decisions[key] = 'different' keeps them added + removed.
//   key = pairKey(aText, bText).
// chainIds(sheets, decisions) -> { ids: [[id per row]], how: [[how per row vs the sheet before]], next }: IDs DP-0001.. issued at the first
//   sheet, carried by every pair (a waiting pair carries it until rejected), new rows take the next number.
// revDiff({ left, right, leftIds, rightIds, base, baseIds, waiting }) rows: [{ text, finish, progress }]
//   -> { rows: [{ id, group, left, right, dPrevH, dBaseH, slip }], counts: { same, renamed, waiting, added, removed, moved, progress }, traps }
//   group moved | renamed | added | removed | same; slip none | amber (0 < d <= 24 h) | red (> 24 h). traps: a text-only pair (the last left
//   row with the right row's text) that differs from the ID pair, with its false shift.
// pickBaseline(cutoffs, stored) -> { baseline, stored }: the stored choice (a cut-off key or { name, key }) when it still exists, else the
//   oldest cut-off; the caller keeps `stored`, so a later import never moves it.
import { decodeRows } from './dsvGantt.js';
import { MIN_DAY } from './dsvTime.js';

const MAX_DAY = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function parseSheetName(name) {
  const s = String(name ?? '').trim();
  if (/^DSV-Sch\.?$/i.test(s)) return { bare: true };
  const m = /^DSV-Sch\.?\s*\(?\s*(\d{1,2})[-\s]?([A-Za-z]{3})[A-Za-z]*\s*\)?$/i.exec(s);
  if (!m) return null;
  const mon = MONTHS.indexOf(m[2].toLowerCase()) + 1;
  return mon && +m[1] >= 1 && +m[1] <= MAX_DAY[mon - 1] ? { day: +m[1], mon } : null; // 31-Feb is no cut-off (29-Feb waits for a leap year)
}
export function fileStamp(name) {
  const m = /_(\d{2})(\d{2})(\d{2})(?:_(\d{2})(\d{2}))?(?=[^\d]|$)/.exec(String(name));
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return null;
  return { y: 2000 + +m[1], m: +m[2], d: +m[3], hhmm: m[4] ? +m[4] * 60 + +m[5] : null };
}
const dayOf = (y, m, d) => Date.UTC(y, m - 1, d) / 60000;
const validDay = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).getUTCDate() === d;

const enc = new TextEncoder();
export function fnv(str) {
  let h = 0x811c9dc5;
  for (const b of enc.encode(str)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
export function sheetStats(rows, dataDate) {
  const dec = decodeRows(rows, dataDate);
  return {
    tasks: rows.length, done: dec.counts.complete, finish: rows.length ? Math.max(...rows.map((r) => r.end)) : null,
    fingerprint: fnv(rows.map((r) => `${r.text}|${r.start}|${r.end}|${r.progress}`).join('\n')),
  };
}

export function readCutoffs({ files, campaignStart, dayStartHour = 6 }) {
  const startDay = Math.floor(campaignStart / MIN_DAY) * MIN_DAY;
  const occ = [], frag = new Map();
  for (const f of files) {
    const stamp = fileStamp(f.name);
    for (const sh of f.sheets) {
      if (!sh.stats) continue;
      const p = parseSheetName(sh.name);
      if (!p) { const k = sh.name; if (!frag.has(k)) frag.set(k, { sheet: k, files: [], hidden: !!sh.hidden }); frag.get(k).files.push(f.name); continue; }
      let day;
      if (p.bare) {
        if (!stamp || !validDay(stamp.y, stamp.m, stamp.d)) continue; // a bare sheet in a file with no date cannot be placed
        day = dayOf(stamp.y, stamp.m, stamp.d);
      } else {
        let y = new Date(startDay * 60000).getUTCFullYear();
        while (!validDay(y, p.mon, p.day) || dayOf(y, p.mon, p.day) < startDay) y++;
        day = dayOf(y, p.mon, p.day);
      }
      const sameDay = stamp && validDay(stamp.y, stamp.m, stamp.d) && dayOf(stamp.y, stamp.m, stamp.d) === day;
      const t = day + (sameDay && stamp.hhmm != null ? stamp.hhmm : dayStartHour * 60);
      occ.push({ file: f.name, saved: f.saved, active: f.active === sh.name, sheet: sh.name, hidden: !!sh.hidden, scroll: sh.scroll, dataDate: t, day, stats: sh.stats });
    }
  }
  const byDay = new Map();
  for (const o of occ) { if (!byDay.has(o.day)) byDay.set(o.day, []); byDay.get(o.day).push(o); }
  const cutoffs = [...byDay.keys()].sort((a, b) => a - b).map((day) => {
    const list = byDay.get(day).sort((a, b) => a.saved - b.saved || (a.file < b.file ? -1 : 1));
    const act = list.filter((o) => o.active), kept = (act.length ? act : list)[(act.length ? act : list).length - 1];
    const dataDate = Math.max(...list.map((o) => o.dataDate)); // a file name with the hhmm sets the time for every copy
    const states = [];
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

export const exportSheetName = (dataDate) => 'DSV-Sch. ' + new Date(dataDate * 60000).toISOString().slice(0, 10);

export function finishTrend(cutoffs) {
  const points = cutoffs.map((c) => ({ dataDate: c.dataDate, finish: c.finish, done: c.done }));
  let peak = null;
  for (const p of points) if (!peak || p.finish > peak.finish) peak = p;
  return { points, peak, slipToBase: points.length ? points[points.length - 1].finish - points[0].finish : 0 };
}

// ---- activity match
const norm = (t) => String(t ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
export const pairKey = (a, b) => norm(a) + ' => ' + norm(b);
export function similarity(a, b) {
  const bi = (s) => { const t = norm(s).replace(/[^a-z0-9]+/g, ' '), out = new Map(); for (let i = 0; i < t.length - 1; i++) { const g = t.slice(i, i + 2); out.set(g, (out.get(g) || 0) + 1); } return out; };
  const x = bi(a), y = bi(b);
  let nx = 0, ny = 0, both = 0;
  for (const v of x.values()) nx += v;
  for (const [g, v] of y) { ny += v; both += Math.min(v, x.get(g) || 0); }
  return nx + ny ? (2 * both) / (nx + ny) : 1;
}

export function matchSheets(a, b, { decisions = {}, threshold = 0.85, floor = 0.5 } = {}) {
  const A = a.map((r) => norm(r.text)), B = b.map((r) => norm(r.text)), n = A.length, m = B.length;
  // LCS on the exact text, so a repeated text pairs with its own occurrence in order
  const L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const pairs = [], ma = new Int32Array(n).fill(-1), mb = new Int32Array(m).fill(-1);
  const gaps = [];
  let i = 0, j = 0, gi = 0, gj = 0;
  const flush = (ei, ej) => { if (ei > gi || ej > gj) gaps.push([gi, ei, gj, ej]); };
  while (i < n && j < m) {
    if (A[i] === B[j]) { flush(i, j); pairs.push({ a: i, b: j, how: 'text', score: 1 }); ma[i] = j; mb[j] = i; i++; j++; gi = i; gj = j; }
    else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  flush(n, m);
  for (const [i0, i1, j0, j1] of gaps) {
    const cand = [];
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

const idOf = (k) => 'DP-' + String(k).padStart(4, '0');
export function chainIds(sheets, decisions = {}) {
  let next = 1;
  const ids = [], how = [];
  sheets.forEach((rows, s) => {
    if (s === 0) { ids.push(rows.map(() => idOf(next++))); how.push(rows.map(() => 'new')); return; }
    const m = matchSheets(sheets[s - 1], rows, { decisions }), id = rows.map(() => null), hw = rows.map(() => 'new');
    for (const p of m.pairs) { id[p.b] = ids[s - 1][p.a]; hw[p.b] = p.how; }
    for (let y = 0; y < rows.length; y++) if (!id[y]) id[y] = idOf(next++);
    ids.push(id); how.push(hw);
  });
  return { ids, how, next };
}

const slipOf = (h) => (h == null || h <= 0 ? 'none' : h <= 24 ? 'amber' : 'red');
export function revDiff({ left, right, leftIds, rightIds, base = null, baseIds = null, waiting = new Set() }) {
  const li = new Map(leftIds.map((id, i) => [id, i])), bi = baseIds ? new Map(baseIds.map((id, i) => [id, i])) : new Map();
  const rows = [], counts = { same: 0, renamed: 0, waiting: 0, added: 0, removed: 0, moved: 0, progress: 0 }, seen = new Set();
  rightIds.forEach((id, y) => {
    const r = right[y], x = li.get(id), l = x == null ? null : left[x], b = bi.has(id) ? base[bi.get(id)] : null;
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
  // traps: a lookup by text alone (a map over the left sheet keeps the LAST row of a repeated text) pairs a right row with another
  // left row than its ID does; its false shift is what a text-only diff would show
  const lastLeft = new Map(left.map((r) => [norm(r.text), r]));
  const traps = [];
  rows.forEach((row) => {
    if (!row.left || !row.right) return;
    const t = lastLeft.get(norm(row.right.text));
    if (t && t !== row.left) traps.push({ id: row.id, right: row.right, textOnly: t, falseH: (row.right.finish - t.finish) / 60, idH: row.dPrevH });
  });
  return { rows, counts, traps };
}

export function pickBaseline(cutoffs, stored = null) {
  const key = stored && typeof stored === 'object' ? stored.key : stored;
  const hit = key != null && cutoffs.find((c) => c.key === key);
  if (hit) return { baseline: hit, stored, name: stored && typeof stored === 'object' ? stored.name : null };
  const oldest = cutoffs.reduce((a, c) => (!a || c.key < a.key ? c : a), null);
  return { baseline: oldest, stored: oldest ? oldest.key : null, name: null };
}
