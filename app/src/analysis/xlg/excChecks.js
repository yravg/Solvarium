// XLG-183..186 (board 65): Exhibit C compliance of the driver schedule. Pure: JSON in, JSON out, ISO dates, calendar days.
// The checks, clauses and due-date rules are data of the applied standard (pack.auto / manual / submissions); another exhibit is another pack.
//
// pack = { dataDate, anchors: { ED, NTP1, NTP2: iso }, facts: { ... measured on the schedule }, auto: [{ id, clause, req, kind, severity ('fail' | 'warn'), ...params }],
//   manual: [{ id, clause, req, evidence: [{ name, by, at }], ticked?: { by, at }, matched?: { n, of, missing } }],
//   submissions: [{ id, label, basis (anchor), offset? | every? (weekly from the anchor), submitted?, approved? }], lookAhead: [{ cat, activity, start, finish, done?, early?, remarks? }] }
//
// autoChecks(pack)  -> [{ id, clause, req, type 'auto', result ('pass' | 'warn' | 'fail' | 'open'), value }]: a fact the schedule does not carry gives 'open', never a guess
// manualResult(check)  -> 'pass' | 'warn' | 'open': pass only with evidence and a tick, warn while items stay unmatched
// attachEvidence(check, file) / markPass(check, who)  -> a new check (markPass throws without evidence)
// checkSummary(rows)  -> { pass, warn, fail, open, total }
// submissionCalendar(pack)  -> [{ id, label, basis, due, status ('approved' | 'submitted' | 'late' | 'due'), days }]
// lookAhead(pack, days = 60)  -> { from, to, rows: [{ cat, activity, start, finish, status ('completed' | 'overdue' | 'open'), remarks }], overdue, emptyCats }

import { daysBetween, edate } from './cdRules.js';
import { isoAddDays } from '../../util/dates.js';

const inWindow = (iso, from, to) => { const md = iso.slice(5); return from <= to ? md >= from && md <= to : md >= from || md <= to; };

// each kind: (facts, rule, pack) -> [ok, value] or null when the schedule does not carry the fact
const KINDS = {
  wbsLevel: (f, r) => f.wbs && [f.wbs.levels >= r.min && f.wbs.withoutL4 === 0, `${f.wbs.levels} levels · ${f.wbs.withoutL4} activities without an L${r.min} code`],
  rollup: (f) => f.rollup && [f.rollup.coded === f.rollup.of, `roll-up codes on ${f.rollup.coded} of ${f.rollup.of}`],
  calendars: (f) => f.calendars && [f.calendars.length > 0, `${f.calendars.length} calendars · ${f.calendars.map((c) => `${c.name} ${c.days} d`).join(' · ')}`],
  floats: (f) => f.floats && [!!(f.floats.free && f.floats.total), f.floats.free && f.floats.total ? 'both fields on every activity' : 'free or total float missing'],
  critical: (f) => f.critical && [f.critical.count > 0, `${f.critical.count} critical · ${f.critical.method}`],
  openEnds: (f, r) => f.openEnds && [f.openEnds.noSucc + f.openEnds.noPred <= r.max, `${f.openEnds.noSucc + f.openEnds.noPred} open ends (${f.openEnds.noSucc} no successor, ${f.openEnds.noPred} no predecessor)`],
  timeBasis: (f) => f.timeBasis && [f.timeBasis.unit === 'day' && f.timeBasis.hourOnly === 0, `durations in ${f.timeBasis.unit}s · ${f.timeBasis.hourOnly} hour-only tasks`],
  native: (f, r) => f.file && [f.file.format === r.format, `${f.file.name} · ${f.file.format}`],
  lookAheadAge: (f, r, p) => { if (!f.lookAhead) return null; const age = daysBetween(f.lookAhead.issued, p.dataDate); return [age <= r.maxDays, `Rev ${f.lookAhead.rev} · ${age} d old at the data date`]; },
  keyDates: (f) => { if (!f.keyDates) return null; const miss = f.keyDates.required.filter((k) => !f.keyDates.mapped.includes(k)); return [!miss.length, miss.length ? `${miss.join(', ')} not mapped` : `${f.keyDates.required.length} key dates mapped`]; },
  settlement: (f, r) => {
    if (!f.settlement) return null;
    const gaps = f.settlement.map((s) => ({ ...s, gap: daysBetween(s.piles, s.handover) })), bad = gaps.filter((g) => g.gap < r.minDays);
    return [!bad.length, bad.length ? bad.map((g) => `${g.id} gap ${g.gap} d (piles ${g.piles}, HO ${g.handover})`).join('; ') : `every gap ≥ ${r.minDays} d`];
  },
  startMonth: (f, r) => f.firstOffshore && [Number(f.firstOffshore.slice(5, 7)) === r.month, `first offshore start ${f.firstOffshore}`],
  seasonalCd: (f, r) => {
    if (!f.cds) return null;
    const inside = f.cds.filter((c) => inWindow(c.date, r.from, r.to)), ordered = f.cds.every((c, i) => !i || f.cds[i - 1].date <= c.date);
    return [!inside.length && ordered, inside.length ? `${inside.map((c) => c.id).join(', ')} inside ${r.from}..${r.to}` : !ordered ? 'CDs out of order' : f.cds.map((c) => `${c.id} ${c.date}`).join(' · ')];
  },
  lastBay: (f, r, p) => { if (!f.lastBay) return null; const min = edate(p.anchors[r.anchor], r.months); return [f.lastBay.date >= min, `${f.lastBay.id} last bay ${f.lastBay.date} (≥ ${min})`]; },
  spreadFloat: (f, r) => {
    if (!f.spreads) return null;
    const low = f.spreads.filter((s) => s.float < r.minDays);
    return [!low.length, low.length ? low.map((s) => `spread ${s.id} float ${s.float} d`).join('; ') : `every spread ≥ ${r.minDays} d`];
  },
};
export const CHECK_KINDS = Object.keys(KINDS);

export function autoChecks(pack) {
  return (pack.auto || []).map((r) => {
    const k = KINDS[r.kind];
    if (!k) throw new Error(`${r.id}: unknown check kind ${r.kind}`);
    const got = k(pack.facts || {}, r, pack);
    return { id: r.id, clause: r.clause, req: r.req, type: 'auto', result: !got ? 'open' : got[0] ? 'pass' : r.severity === 'warn' ? 'warn' : 'fail', value: got ? got[1] : 'not in this schedule' };
  });
}

const unmatched = (c) => !!(c.matched && c.matched.n < c.matched.of);
export function manualResult(c) {
  if (!(c.evidence || []).length) return 'open';
  if (unmatched(c)) return 'warn';
  return c.ticked ? 'pass' : 'open';
}
export function manualChecks(pack) {
  return (pack.manual || []).map((c) => ({ id: c.id, clause: c.clause, req: c.req, type: 'manual', result: manualResult(c), evidence: c.evidence || [], ticked: c.ticked || null,
    value: !(c.evidence || []).length ? `evidence needed${c.note ? ' · ' + c.note : ''}` : unmatched(c) ? `${c.evidence[0].name} · ${c.matched.n} of ${c.matched.of} matched` : c.evidence.map((e) => e.name).join(' · ') }));
}
export function attachEvidence(c, file) {
  if (!file || !String(file.name || '').trim()) throw new Error('evidence needs a file name');
  return { ...c, evidence: [...(c.evidence || []), { name: String(file.name).trim(), by: file.by || '', at: file.at || '' }] };
}
export function markPass(c, who) {
  if (!(c.evidence || []).length) throw new Error(`${c.id}: a manual check passes only with evidence attached`);
  return { ...c, ticked: { by: (who && who.by) || '', at: (who && who.at) || '' } };
}

export function checkSummary(rows) {
  const n = (r) => rows.filter((x) => x.result === r).length;
  return { pass: n('pass'), warn: n('warn'), fail: n('fail'), open: n('open'), total: rows.length };
}

export function submissionCalendar(pack) {
  const dd = pack.dataDate;
  return (pack.submissions || []).map((s) => {
    const a = pack.anchors[s.basis];
    if (!a) throw new Error(`${s.id}: unknown basis ${s.basis}`);
    const due = s.every ? isoAddDays(a, s.every * Math.floor(daysBetween(a, dd) / s.every)) : isoAddDays(a, s.offset);
    const status = s.approved ? 'approved' : s.submitted ? 'submitted' : due < dd ? 'late' : 'due';
    return { id: s.id, label: s.label, basis: s.every ? (s.every === 7 ? 'weekly' : `every ${s.every} d`) : `${s.basis} + ${s.offset}`, due, status, days: status === 'late' ? daysBetween(due, dd) : status === 'due' ? daysBetween(dd, due) : null };
  });
}

export const LOOKAHEAD_CATS = 'abcdefghijk'.split('');
export function lookAhead(pack, days = 60) {
  const from = pack.dataDate, to = isoAddDays(from, days - 1);
  const rows = (pack.lookAhead || []).filter((r) => r.start <= to && (r.finish >= from || !r.done || r.early))
    .map((r, i) => ({ ...r, i })).sort((a, b) => (a.cat < b.cat ? -1 : a.cat > b.cat ? 1 : a.i - b.i))
    .map((r) => ({ cat: r.cat, activity: r.activity, start: r.start, finish: r.finish, status: r.done ? 'completed' : r.finish < from ? 'overdue' : 'open', remarks: r.remarks || '' }));
  return { from, to, rows, overdue: rows.filter((r) => r.status === 'overdue').length, emptyCats: LOOKAHEAD_CATS.filter((c) => !rows.some((r) => r.cat === c)) };
}
