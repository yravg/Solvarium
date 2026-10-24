// XLG-233 cores of the Sync and Workbook panes (F114 ripple, F146 write-back preview, F148 name map, F151 revision compare). Pure, port
// target RS-XLG.23 (crate solvarium-xlg `book`). Every result key is listed in its order; days are whole numbers.
//
//   ripplePreview({ before, after }) -> { moved, vessels, count }
//     before / after = [{ id, label, vessel, start, end }] (engine days, end exclusive): the bars now and after a candidate edit.
//     moved = bars of `before` whose start or end differs in `after`, in `before` order: { id, label, vessel, start, end, from, delta }
//     (start / end = after, from = the start before, delta = after start - before start); a bar missing from `after` is not listed.
//     vessels = one row per vessel with a moved bar, in first-seen order of `before`: { vessel, moved, finish, was, delta } (finish /
//     was = the vessel's last bar end after / before, delta = finish - was). count = moved.length.
//
//   writebackDiff({ sheet, before, after, ntp }) -> { rows, names, counts }
//     sheet = the Gantt sheet's name; before / after = { merges: [{ ref, label }], names: [{ name, ref }] } of the workbook as linked and
//     as Solvarium writes it (merges of the Gantt sheet, 'S14:Z14', label = the bar text in its top-left cell); ntp = [{ sheet, ref, f,
//     before, after }] (the milestone formula cells, cached value before, value written).
//     Bars match by label, then by order of (row, column) among equal labels. A merge row per bar whose range changed (before or after
//     null for a bar that is gone or new): { kind: 'merge', sheet, cell: 'R' + row, before, after, why: label }.
//     names (every name in `before` order): { name, before, after, status, bar } with status 'follows' (on a bar, the ref changed),
//     'kept' (on a bar, unchanged), 'orphan' (it was on a bar and the ref is no longer inside that bar's new range), 'outside' (not a
//     cell or range of `sheet` inside a bar); bar = the label or null. A name missing from `after` keeps its old ref.
//     Name rows: 'name' (follows) and 'orphan', { kind, sheet: 'Names', cell: name, before, after, why: bar }.
//     NTP rows: every ntp cell whose value changed (numbers by value, errors by code): { kind: 'ntp', sheet, cell: ref, before, after,
//     why: the defined names its formula reads, joined by ', ' }.
//     rows = merges (by before row, then column; new bars last), names, orphans, ntp. counts = { all, merges, names, orphans, ntp, kept, outside }.
//
//   revisionCompare({ base, compare }) -> { moved, duration, added, removed, ntp, vessels, counts }
//     base / compare = { bars: [{ label, vessel, start, end }], ntp: [{ sheet, ref, label, value }] } (start / end = date serials of the
//     first and last day). Bars match by vessel + label, then by start order. moved: start differs { label, vessel, start, end, delta };
//     duration: day count differs { label, vessel, start, end, days, was, delta }; added / removed: { label, vessel, start, end, days }.
//     ntp: cells present on both sides whose value differs { sheet, ref, label, base, compare, delta } (delta null unless both numbers).
//     vessels: moved count per vessel, in compare order [{ vessel, moved }]. counts = { moved, duration, added, removed, ntp, changes }
//     (changes = moved + duration + added + removed).
// Refuses (throws): a bar without a string label / vessel or with non-integer start / end, a ref that is not text.

const int = (x) => Number.isInteger(x);
function checkBars(list, what) {
  for (const b of list) if (typeof b.label !== 'string' || typeof b.vessel !== 'string' || !int(b.start) || !int(b.end)) throw new Error(`${what}: bad bar ${JSON.stringify(b.label)}`);
}

export function ripplePreview({ before, after }) {
  checkBars(before, 'ripplePreview'); checkBars(after, 'ripplePreview');
  const now = new Map(after.map((b) => [b.id, b]));
  const moved = [], vessels = new Map();
  for (const b of before) {
    if (!vessels.has(b.vessel)) vessels.set(b.vessel, { vessel: b.vessel, moved: 0, finish: null, was: null, delta: 0 });
    const a = now.get(b.id);
    if (!a || (a.start === b.start && a.end === b.end)) continue;
    moved.push({ id: b.id, label: b.label, vessel: b.vessel, start: a.start, end: a.end, from: b.start, delta: a.start - b.start });
    vessels.get(b.vessel).moved++;
  }
  const last = (list, v) => list.filter((b) => b.vessel === v).reduce((m, b) => Math.max(m, b.end), -Infinity);
  const rows = [...vessels.values()].filter((v) => v.moved).map((v) => {
    const was = last(before, v.vessel), finish = last(after, v.vessel); // a vessel with a moved bar has bars on both sides
    return { ...v, finish, was, delta: finish - was };
  });
  return { moved, vessels: rows, count: moved.length };
}

// ---------------------------------------------------------------- write-back diff
const colIdx = (s) => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const low = (s) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
const RANGE = /^\$?([A-Z]{1,3})\$?([1-9]\d*)(?::\$?([A-Z]{1,3})\$?([1-9]\d*))?$/;
// 'S14:Z14' -> { r1, c1, r2, c2 }
function box(ref) {
  const m = RANGE.exec(ref);
  if (!m) return null;
  return { r1: +m[2], c1: colIdx(m[1]), r2: m[3] ? +m[4] : +m[2], c2: m[3] ? colIdx(m[3]) : colIdx(m[1]) };
}
// a name's formula '='Sheet'!$X$14' -> { sheet, cell box } or null (another kind of formula)
function nameTarget(ref) {
  const m = /^=?(?:'((?:[^']|'')+)'|([^'!=]+))!(.+)$/.exec(ref);
  if (!m) return null;
  const b = box(m[3]);
  return b && { sheet: m[1] != null ? m[1].replace(/''/g, "'") : m[2], ...b };
}
const inside = (p, m) => m.r1 <= p.r1 && p.r1 <= m.r2 && m.c1 <= p.c1 && p.c1 <= m.c2;
const sameV = (a, b) => (a !== null && typeof a === 'object' && b !== null && typeof b === 'object' ? a.err === b.err : a === b);

// pair each label's bars before / after in (row, column) order
function pairBars(before, after) {
  const key = (m) => { const b = box(m.ref); return b ? [b.r1, b.c1] : [0, 0]; };
  const order = (x, y) => key(x)[0] - key(y)[0] || key(x)[1] - key(y)[1];
  const group = (list) => { const g = new Map(); for (const m of [...list].sort(order)) { if (!g.has(m.label)) g.set(m.label, []); g.get(m.label).push(m); } return g; };
  const a = group(after), b = group(before), pairs = [];
  for (const [label, list] of b) list.forEach((m, i) => pairs.push({ label, before: m, after: (a.get(label) || [])[i] || null }));
  for (const [label, list] of a) list.slice((b.get(label) || []).length).forEach((m) => pairs.push({ label, before: null, after: m }));
  return pairs;
}

export function writebackDiff({ sheet, before, after, ntp }) {
  for (const n of [...before.names, ...after.names, ...before.merges, ...after.merges]) if (typeof n.ref !== 'string') throw new Error('writebackDiff: a ref is not text');
  const pairs = pairBars(before.merges, after.merges), gs = low(sheet);
  const merges = pairs.filter((p) => !p.before || !p.after || p.before.ref !== p.after.ref).map((p) => {
    const b = box((p.before || p.after).ref);
    return { kind: 'merge', sheet, cell: 'R' + (b ? b.r1 : 0), before: p.before && p.before.ref, after: p.after && p.after.ref, why: p.label };
  });
  const nowRef = new Map(after.names.map((n) => [n.name, n.ref]));
  const names = before.names.map((n) => {
    const ref = nowRef.has(n.name) ? nowRef.get(n.name) : n.ref;
    const t = nameTarget(n.ref);
    const pair = t && low(t.sheet) === gs ? pairs.find((p) => p.before && box(p.before.ref) && inside(t, box(p.before.ref))) : null;
    if (!pair) return { name: n.name, before: n.ref, after: ref, status: 'outside', bar: null };
    const t2 = nameTarget(ref), nb = pair.after && box(pair.after.ref);
    const on = t2 && nb && low(t2.sheet) === gs && inside(t2, nb);
    return { name: n.name, before: n.ref, after: ref, status: !on ? 'orphan' : ref === n.ref ? 'kept' : 'follows', bar: pair.label };
  });
  const nameRows = (status, kind) => names.filter((n) => n.status === status).map((n) => ({ kind, sheet: 'Names', cell: n.name, before: n.before, after: n.after, why: n.bar }));
  const known = new Map(before.names.map((n) => [low(n.name), n.name]));
  const reads = (f) => {
    const out = [];
    for (const m of String(f || '').replace(/"(?:[^"]|"")*"|'(?:[^']|'')*'/g, ' ').matchAll(/[A-Za-z_\\][A-Za-z0-9_.]*/g)) {
      const n = known.get(low(m[0]));
      if (n && !out.includes(n)) out.push(n);
    }
    return out.join(', ');
  };
  const ntpRows = ntp.filter((c) => !sameV(c.before, c.after)).map((c) => ({ kind: 'ntp', sheet: c.sheet, cell: c.ref, before: c.before, after: c.after, why: reads(c.f) }));
  const rows = [...merges, ...nameRows('follows', 'name'), ...nameRows('orphan', 'orphan'), ...ntpRows];
  const n = (s) => names.filter((x) => x.status === s).length;
  return { rows, names, counts: { all: rows.length, merges: merges.length, names: n('follows'), orphans: n('orphan'), ntp: ntpRows.length, kept: n('kept'), outside: n('outside') } };
}

// ---------------------------------------------------------------- revision compare
export function revisionCompare({ base, compare }) {
  checkBars(base.bars, 'revisionCompare'); checkBars(compare.bars, 'revisionCompare');
  const group = (list) => {
    const g = new Map();
    for (const b of [...list].sort((x, y) => x.start - y.start || x.end - y.end)) { const k = b.vessel + '\u0000' + b.label; if (!g.has(k)) g.set(k, []); g.get(k).push(b); }
    return g;
  };
  const gb = group(base.bars), gc = group(compare.bars);
  const moved = [], duration = [], added = [], removed = [];
  const days = (b) => b.end - b.start + 1;
  const plain = (b) => ({ label: b.label, vessel: b.vessel, start: b.start, end: b.end, days: days(b) });
  for (const [k, list] of gc) {
    const was = gb.get(k) || [];
    list.forEach((b, i) => {
      const o = was[i];
      if (!o) { added.push(plain(b)); return; }
      if (b.start !== o.start) moved.push({ label: b.label, vessel: b.vessel, start: b.start, end: b.end, delta: b.start - o.start });
      if (days(b) !== days(o)) duration.push({ label: b.label, vessel: b.vessel, start: b.start, end: b.end, days: days(b), was: days(o), delta: days(b) - days(o) });
    });
  }
  for (const [k, list] of gb) list.slice((gc.get(k) || []).length).forEach((b) => removed.push(plain(b)));
  const old = new Map(base.ntp.map((c) => [c.sheet + '!' + c.ref, c]));
  const ntp = compare.ntp.filter((c) => old.has(c.sheet + '!' + c.ref) && !sameV(old.get(c.sheet + '!' + c.ref).value, c.value)).map((c) => {
    const b = old.get(c.sheet + '!' + c.ref).value;
    return { sheet: c.sheet, ref: c.ref, label: c.label, base: b, compare: c.value, delta: typeof b === 'number' && typeof c.value === 'number' ? c.value - b : null };
  });
  const vessels = [];
  for (const b of compare.bars) if (!vessels.some((v) => v.vessel === b.vessel)) vessels.push({ vessel: b.vessel, moved: 0 });
  for (const m of moved) vessels.find((v) => v.vessel === m.vessel).moved++;
  return { moved, duration, added, removed, ntp, vessels: vessels.filter((v) => v.moved),
    counts: { moved: moved.length, duration: duration.length, added: added.length, removed: removed.length, ntp: ntp.length, changes: moved.length + duration.length + added.length + removed.length } };
}
