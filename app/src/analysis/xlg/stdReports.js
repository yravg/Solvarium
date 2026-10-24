// XLG-160..164 Report numbers, spread and MOM carry-over of the Solvarium report standard (board 60, hlv F-DPR-02, 30, 37..39, 42;
// F-ACT-06; F-MOM-05..07, 13; dsv F-MOM-05, 06, 10, 11, F-DPR-02, 13; plv F-MOM-08). Pure; refusals are { ok: false, reason } values.
// reportSet(reports) -> { groups: [{ vessel, campaign, first, last, count, gaps, duplicates }], noFinal, bad }
//   reports: [{ vessel, campaign, no: 'DPR-0036', revs: [{ rev, issuedAt, final: file | null }] }]. The number runs per vessel per campaign;
//   a missing number between the first and the last is a gap; a report none of whose revisions has the signed PDF recorded has no final.
// reprint(rev, now) -> the revision with its issue time kept (set to `now` only when it never had one) and printedAt = now.
// recordFinal(rev, file) -> { ok, rev }: the signed PDF recorded as the final; refused before the revision is signed.
// changedSince(today, yesterday) -> keys whose value differs, sorted (the changed-since-yesterday highlight).
// spreadOn(moves, date) -> the vessels and helicopters on hire that day: { name, role, onHire, offHire, status, eta, arriving }.
//   moves: [{ name, role, onHire: ISO, offHire: ISO | null, status, eta: 'hh:mm' | null }]
// assetField(tag, table) -> the field of the longest PLANT tag prefix in table [{ prefix, field }] (a lookup, never nested IF), or null.
// momHse(prev, { target }) -> { sorc, manhours, perSorc, ratio: '1:304', target, meets, ptw: { state: n } }: the HSE block of a MOM from the
//   previous day's DPR hse (stdCore record shape); meets when the man-hours per SORC are at or below the target.
// momCarry({ permits, spread, stock }) -> permits remaining = open + new - closed - handback (negative refused), endurance days per
//   consumable = ROB / use per day (1 decimal), stock rows Stock / Today / Prev / Cum / Remaining from the daily use list.
// dprNumber({ prj, vessel, day, cutoff, rev, ext }) -> { fileNo: '<PRJ>-<VSL>-DPR-NNN', file: stdCore fileName with DPR-NNNN }.
// nextDpr(existing, no) -> { ok } or { ok: false, reason: 'duplicate' | 'gap' | 'bad number', missing }: the next DPR number of a vessel.
// onBoard(register, date) -> the equipment on board that day: arrived on or before it and not departed (depart is the first day off).
import { fileName } from './stdCore.js';
import { r1 } from './fieldUtil.js';

const NO = /^(DPR|MOM)-(\d{4})$/;
const pad = (n, w) => String(n).padStart(w, '0');

export function reportSet(reports = []) {
  const by = new Map(), bad = [], noFinal = [];
  for (const r of reports) {
    const m = NO.exec(String(r.no == null ? '' : r.no));
    if (!m) { bad.push(String(r.no == null ? '' : r.no)); continue; }
    const key = r.vessel + '|' + r.campaign;
    if (!by.has(key)) by.set(key, { vessel: r.vessel, campaign: r.campaign, kind: m[1], nos: [] });
    by.get(key).nos.push(+m[2]);
    if (!(r.revs || []).some(v => v.final)) noFinal.push(r.no);
  }
  const groups = [...by.values()].sort((a, b) => (a.vessel + '|' + a.campaign < b.vessel + '|' + b.campaign ? -1 : 1)).map(g => {
    const nos = [...g.nos].sort((a, b) => a - b), seen = new Set(), duplicates = [], gaps = [];
    for (const n of nos) { if (seen.has(n)) { if (!duplicates.includes(g.kind + '-' + pad(n, 4))) duplicates.push(g.kind + '-' + pad(n, 4)); } seen.add(n); }
    for (let n = nos[0]; n <= nos[nos.length - 1]; n++) if (!seen.has(n)) gaps.push(g.kind + '-' + pad(n, 4));
    return { vessel: g.vessel, campaign: g.campaign, first: g.kind + '-' + pad(nos[0], 4), last: g.kind + '-' + pad(nos[nos.length - 1], 4), count: seen.size, gaps, duplicates };
  });
  return { groups, noFinal, bad };
}

export const reprint = (rev, now) => ({ ...rev, issuedAt: rev.issuedAt || now, printedAt: now });

export function recordFinal(rev, file) {
  if (!rev.signed) return { ok: false, reason: 'not signed' };
  if (!/\.pdf$/i.test(String(file || ''))) return { ok: false, reason: 'the final is the signed PDF' };
  return { ok: true, rev: { ...rev, final: file } };
}

export function changedSince(today = {}, yesterday = {}) {
  const keys = [...new Set([...Object.keys(today), ...Object.keys(yesterday)])].sort();
  return keys.filter(k => JSON.stringify(today[k] ?? null) !== JSON.stringify(yesterday[k] ?? null));
}

export function spreadOn(moves = [], date) {
  return moves.filter(m => m.onHire && m.onHire <= date && (!m.offHire || m.offHire >= date))
    .map(m => ({ name: m.name, role: m.role || '', onHire: m.onHire, offHire: m.offHire || null, status: m.status || '', eta: m.eta || null, arriving: m.onHire === date }));
}

export function assetField(tag, table = []) {
  const t = String(tag == null ? '' : tag).trim().toUpperCase();
  let best = null;
  for (const row of table) {
    const p = String(row.prefix || '').trim().toUpperCase();
    if (p && t.startsWith(p) && (!best || p.length > best.p.length)) best = { p, field: row.field };
  }
  return best ? best.field : null;
}

export function momHse(prev = {}, { target = 300 } = {}) {
  const s = prev.sorc || {}, mh = prev.manhours || {};
  const sorc = (s.act || 0) + (s.condition || 0) + (s.safe || 0), manhours = (mh.in500 || 0) + (mh.out500 || 0);
  const perSorc = sorc ? Math.round(manhours / sorc) : null, ptw = {};
  for (const p of prev.ptw || []) ptw[p.state] = (ptw[p.state] || 0) + 1;
  return { sorc, manhours, perSorc, ratio: perSorc == null ? null : '1:' + perSorc, target, meets: perSorc != null && perSorc <= target,
    ptw: Object.fromEntries(Object.keys(ptw).sort().map(k => [k, ptw[k]])) };
}

export function momCarry({ permits = {}, spread = [], stock = [] } = {}) {
  const p = { open: permits.open || 0, new: permits.new || 0, closed: permits.closed || 0, handback: permits.handback || 0 };
  const remaining = p.open + p.new - p.closed - p.handback;
  if (remaining < 0) return { ok: false, reason: 'more permits closed than open' };
  const days = (c) => (c && c.perDay > 0 ? r1(c.rob / c.perDay) : null);
  return { ok: true, permits: { ...p, remaining },
    spread: spread.map(v => ({ vessel: v.vessel, mgo: days(v.mgo), fw: days(v.fw), food: days(v.food) })),
    stock: stock.map(s => {
      const used = s.used || [], cum = used.reduce((a, b) => a + b, 0), today = used.length ? used[used.length - 1] : 0;
      return { item: s.item, stock: s.stock || 0, today, prev: cum - today, cum, remaining: (s.stock || 0) - cum };
    }) };
}

export function dprNumber({ prj, vessel, day, cutoff, rev = 0, ext = 'xlsx' }) {
  return { fileNo: `${prj}-${String(vessel).trim().replace(/\s+/g, '_')}-DPR-${pad(day, 3)}`, file: fileName({ prj, vessel, doc: 'DPR-' + pad(day, 4), cutoff, rev, ext }) };
}

export function nextDpr(existing = [], no) {
  const m = NO.exec(String(no == null ? '' : no));
  if (!m || m[1] !== 'DPR') return { ok: false, reason: 'bad number', missing: [] };
  const have = existing.map(x => NO.exec(String(x))).filter(Boolean).map(x => +x[2]), n = +m[2];
  if (have.includes(n)) return { ok: false, reason: 'duplicate', missing: [] };
  const missing = [];
  for (let k = have.length ? Math.min(...have) : n; k < n; k++) if (!have.includes(k)) missing.push('DPR-' + pad(k, 4));
  return missing.length ? { ok: false, reason: 'gap', missing } : { ok: true, missing: [] };
}

export function onBoard(register = [], date) {
  return register.filter(e => e.arrive && e.arrive <= date && (!e.depart || e.depart > date)).map(e => ({ tag: e.tag, name: e.name, arrive: e.arrive, depart: e.depart || null }));
}
