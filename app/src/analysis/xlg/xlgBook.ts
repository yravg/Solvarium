// XLG-233 cores of the Sync and Workbook panes (F114 ripple, F146 write-back preview, F148 name map, F151 revision compare). Pure, port
// target RS-XLG.24 (crate solvarium-xlg `book`). Every result key is listed in its order; days are whole numbers.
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

import {
  wasmXlgBookRevisionCompare,
  wasmXlgBookRipple,
} from '../../engine/analysisWasmBridge.ts';

export interface BookBar {
  id?: string;
  label: string;
  vessel: string;
  start: number;
  end: number;
}

export interface RippleBar extends BookBar {
  id: string;
}

export interface WritebackMerge {
  ref: string;
  label: string;
}

export interface WritebackName {
  name: string;
  ref: string;
}

export interface WritebackNtpCell {
  sheet: string;
  ref: string;
  f?: string;
  before: unknown;
  after: unknown;
}

export interface RevisionNtpCell {
  sheet: string;
  ref: string;
  label?: string;
  value: unknown;
}

export interface RevisionSide {
  bars: BookBar[] | unknown[];
  ntp: RevisionNtpCell[];
}

interface CellBox {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

const int = (x: unknown): boolean => Number.isInteger(x);
function checkBars(list: BookBar[], what: string): void {
  for (const b of list) if (typeof b.label !== 'string' || typeof b.vessel !== 'string' || !int(b.start) || !int(b.end)) throw new Error(`${what}: bad bar ${JSON.stringify(b.label)}`);
}

export function ripplePreview({ before, after }: { before: RippleBar[]; after: RippleBar[] }) {
  checkBars(before, 'ripplePreview'); checkBars(after, 'ripplePreview');
  if (before.length > 0) {
    const vList: string[] = [];
    const vMap = new Map<string, number>();
    const vIdx = (v: string): number => {
      let id = vMap.get(v);
      if (id === undefined) { id = vList.length; vMap.set(v, id); vList.push(v); }
      return id;
    };
    const afterById = new Map<string, number>();
    const afterV = new Uint32Array(after.length);
    const afterS = new Int32Array(after.length);
    const afterE = new Int32Array(after.length);
    const beforeV = new Uint32Array(before.length);
    const beforeS = new Int32Array(before.length);
    const beforeE = new Int32Array(before.length);
    for (let i = 0; i < before.length; i++) {
      beforeV[i] = vIdx(before[i].vessel);
      beforeS[i] = before[i].start;
      beforeE[i] = before[i].end;
    }
    for (let i = 0; i < after.length; i++) {
      afterById.set(after[i].id, i);
      afterV[i] = vMap.get(after[i].vessel) ?? vList.length;
      afterS[i] = after[i].start;
      afterE[i] = after[i].end;
    }
    const afterIdx = Int32Array.from(before, (b) => afterById.get(b.id) ?? -1);
    const w = wasmXlgBookRipple(beforeV, beforeS, beforeE, afterIdx, afterV, afterS, afterE, vList.length);
    if (w) {
      const nMoved = w[0];
      const moved: Array<{ id: string; label: string; vessel: string; start: number; end: number; from: number; delta: number }> = [];
      for (let k = 0; k < nMoved; k++) {
        const bi = w[1 + k];
        const b = before[bi];
        const a = after[afterIdx[bi]];
        moved.push({ id: b.id, label: b.label, vessel: b.vessel, start: a.start, end: a.end, from: b.start, delta: a.start - b.start });
      }
      const nv = vList.length;
      const offMoved = 1 + nMoved;
      const offWas = offMoved + nv;
      const offFin = offWas + nv;
      const rows: Array<{ vessel: string; moved: number; finish: number; was: number; delta: number }> = [];
      for (let vi = 0; vi < nv; vi++) {
        const cnt = w[offMoved + vi];
        if (cnt > 0) {
          const was = w[offWas + vi];
          const finish = w[offFin + vi];
          rows.push({ vessel: vList[vi], moved: cnt, finish, was, delta: finish - was });
        }
      }
      return { moved, vessels: rows, count: moved.length };
    }
  }
  const now = new Map(after.map((b) => [b.id, b]));
  const moved: Array<{ id: string; label: string; vessel: string; start: number; end: number; from: number; delta: number }> = [];
  const vessels = new Map<string, { vessel: string; moved: number; finish: number | null; was: number | null; delta: number }>();
  for (const b of before) {
    if (!vessels.has(b.vessel)) vessels.set(b.vessel, { vessel: b.vessel, moved: 0, finish: null, was: null, delta: 0 });
    const a = now.get(b.id);
    if (!a || (a.start === b.start && a.end === b.end)) continue;
    moved.push({ id: b.id, label: b.label, vessel: b.vessel, start: a.start, end: a.end, from: b.start, delta: a.start - b.start });
    vessels.get(b.vessel)!.moved++;
  }
  const last = (list: RippleBar[], v: string): number => list.filter((b) => b.vessel === v).reduce((m, b) => Math.max(m, b.end), -Infinity);
  const rows = [...vessels.values()].filter((v) => v.moved).map((v) => {
    const was = last(before, v.vessel), finish = last(after, v.vessel); // a vessel with a moved bar has bars on both sides
    return { ...v, finish, was, delta: finish - was };
  });
  return { moved, vessels: rows, count: moved.length };
}

// ---------------------------------------------------------------- write-back diff
const colIdx = (s: string): number => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const low = (s: string): string => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
const RANGE = /^\$?([A-Z]{1,3})\$?([1-9]\d*)(?::\$?([A-Z]{1,3})\$?([1-9]\d*))?$/;
// 'S14:Z14' -> { r1, c1, r2, c2 }
function box(ref: string): CellBox | null {
  const m = RANGE.exec(ref);
  if (!m) return null;
  return { r1: +m[2], c1: colIdx(m[1]), r2: m[3] ? +m[4] : +m[2], c2: m[3] ? colIdx(m[3]) : colIdx(m[1]) };
}
// a name's formula '='Sheet'!$X$14' -> { sheet, cell box } or null (another kind of formula)
function nameTarget(ref: string): (CellBox & { sheet: string }) | null {
  const m = /^=?(?:'((?:[^']|'')+)'|([^'!=]+))!(.+)$/.exec(ref);
  if (!m) return null;
  const b = box(m[3]);
  return b && { sheet: m[1] != null ? m[1].replace(/''/g, "'") : m[2], ...b };
}
const inside = (p: CellBox, m: CellBox): boolean => m.r1 <= p.r1 && p.r1 <= m.r2 && m.c1 <= p.c1 && p.c1 <= m.c2;
const sameV = (a: unknown, b: unknown): boolean =>
  (a !== null && typeof a === 'object' && b !== null && typeof b === 'object' ? (a as { err?: unknown }).err === (b as { err?: unknown }).err : a === b);

// pair each label's bars before / after in (row, column) order
function pairBars(before: WritebackMerge[], after: WritebackMerge[]): Array<{ label: string; before: WritebackMerge | null; after: WritebackMerge | null }> {
  const key = (m: WritebackMerge): [number, number] => { const b = box(m.ref); return b ? [b.r1, b.c1] : [0, 0]; };
  const order = (x: WritebackMerge, y: WritebackMerge): number => key(x)[0] - key(y)[0] || key(x)[1] - key(y)[1];
  const group = (list: WritebackMerge[]): Map<string, WritebackMerge[]> => {
    const g = new Map<string, WritebackMerge[]>();
    for (const m of [...list].sort(order)) { if (!g.has(m.label)) g.set(m.label, []); g.get(m.label)!.push(m); }
    return g;
  };
  const a = group(after), b = group(before), pairs: Array<{ label: string; before: WritebackMerge | null; after: WritebackMerge | null }> = [];
  for (const [label, list] of b) list.forEach((m, i) => pairs.push({ label, before: m, after: (a.get(label) || [])[i] || null }));
  for (const [label, list] of a) list.slice((b.get(label) || []).length).forEach((m) => pairs.push({ label, before: null, after: m }));
  return pairs;
}

export function writebackDiff({ sheet, before, after, ntp }: {
  sheet: string;
  before: { merges: WritebackMerge[]; names: WritebackName[] };
  after: { merges: WritebackMerge[]; names: WritebackName[] };
  ntp: WritebackNtpCell[];
}) {
  for (const n of [...before.names, ...after.names, ...before.merges, ...after.merges]) if (typeof n.ref !== 'string') throw new Error('writebackDiff: a ref is not text');
  const pairs = pairBars(before.merges, after.merges), gs = low(sheet);
  const merges = pairs.filter((p) => !p.before || !p.after || p.before.ref !== p.after.ref).map((p) => {
    const b = box((p.before || p.after)!.ref);
    return { kind: 'merge' as const, sheet, cell: 'R' + (b ? b.r1 : 0), before: (p.before && p.before.ref) as unknown, after: (p.after && p.after.ref) as unknown, why: p.label as string | null };
  });
  const nowRef = new Map(after.names.map((n) => [n.name, n.ref]));
  const names = before.names.map((n) => {
    const ref = nowRef.has(n.name) ? nowRef.get(n.name)! : n.ref;
    const t = nameTarget(n.ref);
    const pair = t && low(t.sheet) === gs ? pairs.find((p) => { const mb = p.before && box(p.before.ref); return !!(mb && inside(t, mb)); }) : null;
    if (!pair) return { name: n.name, before: n.ref, after: ref, status: 'outside' as const, bar: null as string | null };
    const t2 = nameTarget(ref), nb = pair.after && box(pair.after.ref);
    const on = t2 && nb && low(t2.sheet) === gs && inside(t2, nb);
    return { name: n.name, before: n.ref, after: ref, status: (!on ? 'orphan' : ref === n.ref ? 'kept' : 'follows') as 'orphan' | 'kept' | 'follows', bar: pair.label as string | null };
  });
  const nameRows = (status: string, kind: 'name' | 'orphan') => names.filter((n) => n.status === status).map((n) => ({ kind, sheet: 'Names', cell: n.name, before: n.before as unknown, after: n.after as unknown, why: n.bar }));
  const known = new Map(before.names.map((n) => [low(n.name), n.name]));
  const reads = (f: string | undefined): string => {
    const out: string[] = [];
    for (const m of String(f || '').replace(/"(?:[^"]|"")*"|'(?:[^']|'')*'/g, ' ').matchAll(/[A-Za-z_\\][A-Za-z0-9_.]*/g)) {
      const n = known.get(low(m[0]));
      if (n && !out.includes(n)) out.push(n);
    }
    return out.join(', ');
  };
  const ntpRows = ntp.filter((c) => !sameV(c.before, c.after)).map((c) => ({ kind: 'ntp' as const, sheet: c.sheet, cell: c.ref, before: c.before, after: c.after, why: reads(c.f) as string | null }));
  const rows = [...merges, ...nameRows('follows', 'name'), ...nameRows('orphan', 'orphan'), ...ntpRows];
  const n = (s: string): number => names.filter((x) => x.status === s).length;
  return { rows, names, counts: { all: rows.length, merges: merges.length, names: n('follows'), orphans: n('orphan'), ntp: ntpRows.length, kept: n('kept'), outside: n('outside') } };
}

// ---------------------------------------------------------------- revision compare
export function revisionCompare({ base, compare }: { base: RevisionSide; compare: RevisionSide }) {
  const baseBars = base.bars as BookBar[], cmpBars = compare.bars as BookBar[];
  checkBars(baseBars, 'revisionCompare'); checkBars(cmpBars, 'revisionCompare');
  const moved: Array<{ label: string; vessel: string; start: number; end: number; delta: number }> = [];
  const duration: Array<{ label: string; vessel: string; start: number; end: number; days: number; was: number; delta: number }> = [];
  const added: Array<{ label: string; vessel: string; start: number; end: number; days: number }> = [];
  const removed: Array<{ label: string; vessel: string; start: number; end: number; days: number }> = [];
  const days = (b: BookBar): number => b.end - b.start + 1;
  const plain = (b: BookBar) => ({ label: b.label, vessel: b.vessel, start: b.start, end: b.end, days: days(b) });

  let usedWasm = false;
  if (baseBars.length > 0 || cmpBars.length > 0) {
    const keyMap = new Map<string, number>();
    const keyOf = (b: BookBar): number => {
      const k = b.vessel + '\u0000' + b.label;
      let id = keyMap.get(k);
      if (id === undefined) { id = keyMap.size; keyMap.set(k, id); }
      return id;
    };
    const bKeys = Uint32Array.from(baseBars, keyOf);
    const bS = Int32Array.from(baseBars, (b) => b.start);
    const bE = Int32Array.from(baseBars, (b) => b.end);
    const cKeys = Uint32Array.from(cmpBars, keyOf);
    const cS = Int32Array.from(cmpBars, (b) => b.start);
    const cE = Int32Array.from(cmpBars, (b) => b.end);
    const w = wasmXlgBookRevisionCompare(bKeys, bS, bE, cKeys, cS, cE, keyMap.size);
    if (w) {
      usedWasm = true;
      let pos = 0;
      const nMoved = w[pos++];
      for (let i = 0; i < nMoved; i++) {
        const ci = w[pos++], delta = w[pos++];
        const b = cmpBars[ci];
        moved.push({ label: b.label, vessel: b.vessel, start: b.start, end: b.end, delta });
      }
      const nDur = w[pos++];
      for (let i = 0; i < nDur; i++) {
        const ci = w[pos++], d = w[pos++], was = w[pos++], delta = w[pos++];
        const b = cmpBars[ci];
        duration.push({ label: b.label, vessel: b.vessel, start: b.start, end: b.end, days: d, was, delta });
      }
      const nAdd = w[pos++];
      for (let i = 0; i < nAdd; i++) added.push(plain(cmpBars[w[pos++]]));
      const nRem = w[pos++];
      for (let i = 0; i < nRem; i++) removed.push(plain(baseBars[w[pos++]]));
    }
  }
  if (!usedWasm) {
    const group = (list: BookBar[]): Map<string, BookBar[]> => {
      const g = new Map<string, BookBar[]>();
      for (const b of [...list].sort((x, y) => x.start - y.start || x.end - y.end)) { const k = b.vessel + '\u0000' + b.label; if (!g.has(k)) g.set(k, []); g.get(k)!.push(b); }
      return g;
    };
    const gb = group(baseBars), gc = group(cmpBars);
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
  }
  const old = new Map(base.ntp.map((c) => [c.sheet + '!' + c.ref, c]));
  const ntp = compare.ntp.filter((c) => old.has(c.sheet + '!' + c.ref) && !sameV(old.get(c.sheet + '!' + c.ref)!.value, c.value)).map((c) => {
    const b = old.get(c.sheet + '!' + c.ref)!.value;
    return { sheet: c.sheet, ref: c.ref, label: c.label, base: b, compare: c.value, delta: typeof b === 'number' && typeof c.value === 'number' ? c.value - b : null };
  });
  const vessels: Array<{ vessel: string; moved: number }> = [];
  for (const b of cmpBars) if (!vessels.some((v) => v.vessel === b.vessel)) vessels.push({ vessel: b.vessel, moved: 0 });
  for (const m of moved) vessels.find((v) => v.vessel === m.vessel)!.moved++;
  return {
    moved, duration, added, removed, ntp, vessels: vessels.filter((v) => v.moved),
    counts: { moved: moved.length, duration: duration.length, added: added.length, removed: removed.length, ntp: ntp.length, changes: moved.length + duration.length + added.length + removed.length },
  };
}
