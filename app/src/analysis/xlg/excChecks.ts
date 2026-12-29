// XLG-183..186 (board 65): Exhibit C compliance of the driver schedule. Pure: JSON in, JSON out, ISO dates, calendar days.
// The checks, clauses and due-date rules are data of the applied standard (pack.auto / manual / submissions); another exhibit is another pack.

import { daysBetween, edate } from './cdRules.ts';
import { DAY_MS, isoAddDays, utcOfIso } from '../../util/dates.ts';
import {
  wasmExcCheckSummary,
  wasmExcLookahead,
  wasmExcSubmissionCalendar,
} from '../../engine/analysisWasmBridge.ts';

export type CheckOutcome = 'pass' | 'warn' | 'fail' | 'open';

export interface ExcAutoRule {
  id: string;
  clause: string;
  req: string;
  kind: string;
  severity?: 'fail' | 'warn';
  min?: number;
  max?: number;
  format?: string;
  maxDays?: number;
  minDays?: number;
  month?: number;
  from?: string;
  to?: string;
  anchor?: string;
  months?: number;
  [k: string]: unknown;
}

export interface ExcEvidenceItem {
  name: string;
  by?: string;
  at?: string;
}

export interface ExcManualCheck {
  id?: string;
  clause?: string;
  req?: string;
  evidence?: Array<any>;
  ticked?: { by?: string; at?: string } | null;
  matched?: { n: number; of: number; missing?: unknown[] };
  note?: string;
  [k: string]: unknown;
}

export interface ExcSubmissionRule {
  id?: string;
  label?: string;
  basis?: string;
  offset?: number;
  every?: number;
  submitted?: string;
  approved?: string;
  [k: string]: unknown;
}

export interface ExcLookAheadItem {
  cat: string;
  activity: string;
  start: string;
  finish: string;
  done?: boolean;
  early?: boolean;
  remarks?: string;
}

export interface ExcFacts {
  wbs?: { levels: number; withoutL4: number };
  rollup?: { coded: number; of: number };
  calendars?: Array<{ name: string; days: number }>;
  floats?: { free: boolean; total: boolean };
  critical?: { count: number; method: string };
  openEnds?: { noSucc: number; noPred: number };
  timeBasis?: { unit: string; hourOnly: number };
  file?: { format: string; name: string };
  lookAhead?: { issued: string; rev: string };
  keyDates?: { required: string[]; mapped: string[] };
  settlement?: Array<{ id: string; piles: string; handover: string }>;
  firstOffshore?: string;
  cds?: Array<{ id: string; date: string }>;
  lastBay?: { id: string; date: string };
  spreads?: Array<{ id: string; float: number }>;
  [k: string]: unknown;
}

export interface ExcPack {
  dataDate?: string;
  anchors?: Record<string, string>;
  facts?: ExcFacts;
  auto?: ExcAutoRule[];
  manual?: any[];
  submissions?: any[];
  lookAhead?: any[];
  [k: string]: unknown;
}

const inWindow = (iso: string, from: string, to: string): boolean => { const md = iso.slice(5); return from <= to ? md >= from && md <= to : md >= from || md <= to; };

// each kind: (facts, rule, pack) -> [ok, value] or null when the schedule does not carry the fact
const KINDS: Record<string, (f: ExcFacts, r: ExcAutoRule, p: ExcPack) => [boolean, string] | null | undefined> = {
  wbsLevel: (f, r) => f.wbs && [f.wbs.levels >= (r.min ?? 0) && f.wbs.withoutL4 === 0, `${f.wbs.levels} levels · ${f.wbs.withoutL4} activities without an L${r.min} code`],
  rollup: (f) => f.rollup && [f.rollup.coded === f.rollup.of, `roll-up codes on ${f.rollup.coded} of ${f.rollup.of}`],
  calendars: (f) => f.calendars && [f.calendars.length > 0, `${f.calendars.length} calendars · ${f.calendars.map((c) => `${c.name} ${c.days} d`).join(' · ')}`],
  floats: (f) => f.floats && [!!(f.floats.free && f.floats.total), f.floats.free && f.floats.total ? 'both fields on every activity' : 'free or total float missing'],
  critical: (f) => f.critical && [f.critical.count > 0, `${f.critical.count} critical · ${f.critical.method}`],
  openEnds: (f, r) => f.openEnds && [f.openEnds.noSucc + f.openEnds.noPred <= (r.max ?? 0), `${f.openEnds.noSucc + f.openEnds.noPred} open ends (${f.openEnds.noSucc} no successor, ${f.openEnds.noPred} no predecessor)`],
  timeBasis: (f) => f.timeBasis && [f.timeBasis.unit === 'day' && f.timeBasis.hourOnly === 0, `durations in ${f.timeBasis.unit}s · ${f.timeBasis.hourOnly} hour-only tasks`],
  native: (f, r) => f.file && [f.file.format === r.format, `${f.file.name} · ${f.file.format}`],
  lookAheadAge: (f, r, p) => { if (!f.lookAhead) return null; const age = daysBetween(f.lookAhead.issued, p.dataDate) as number; return [age <= (r.maxDays ?? 0), `Rev ${f.lookAhead.rev} · ${age} d old at the data date`]; },
  keyDates: (f) => { if (!f.keyDates) return null; const miss = f.keyDates.required.filter((k) => !f.keyDates!.mapped.includes(k)); return [!miss.length, miss.length ? `${miss.join(', ')} not mapped` : `${f.keyDates.required.length} key dates mapped`]; },
  settlement: (f, r) => {
    if (!f.settlement) return null;
    const gaps = f.settlement.map((s) => ({ ...s, gap: daysBetween(s.piles, s.handover) as number })), bad = gaps.filter((g) => g.gap < (r.minDays ?? 0));
    return [!bad.length, bad.length ? bad.map((g) => `${g.id} gap ${g.gap} d (piles ${g.piles}, HO ${g.handover})`).join('; ') : `every gap ≥ ${r.minDays} d`];
  },
  startMonth: (f, r) => f.firstOffshore ? [Number(f.firstOffshore.slice(5, 7)) === r.month, `first offshore start ${f.firstOffshore}`] : null,
  seasonalCd: (f, r) => {
    if (!f.cds) return null;
    const inside = f.cds.filter((c) => inWindow(c.date, r.from || '', r.to || '')), ordered = f.cds.every((c, i) => !i || f.cds![i - 1].date <= c.date);
    return [!inside.length && ordered, inside.length ? `${inside.map((c) => c.id).join(', ')} inside ${r.from}..${r.to}` : !ordered ? 'CDs out of order' : f.cds.map((c) => `${c.id} ${c.date}`).join(' · ')];
  },
  lastBay: (f, r, p) => { if (!f.lastBay) return null; const min = edate((p.anchors || {})[r.anchor || ''], r.months) as string; return [f.lastBay.date >= min, `${f.lastBay.id} last bay ${f.lastBay.date} (≥ ${min})`]; },
  spreadFloat: (f, r) => {
    if (!f.spreads) return null;
    const low = f.spreads.filter((s) => s.float < (r.minDays ?? 0));
    return [!low.length, low.length ? low.map((s) => `spread ${s.id} float ${s.float} d`).join('; ') : `every spread ≥ ${r.minDays} d`];
  },
};

export function autoChecks(pack: ExcPack | Record<string, any>): Array<{ id: string; clause: string; req: string; type: 'auto'; result: CheckOutcome; value: string }> {
  return ((pack.auto || []) as ExcAutoRule[]).map((r) => {
    const k = KINDS[r.kind];
    if (!k) throw new Error(`${r.id}: unknown check kind ${r.kind}`);
    const got = k(pack.facts || {}, r, pack);
    return { id: r.id, clause: r.clause, req: r.req, type: 'auto', result: !got ? 'open' : got[0] ? 'pass' : r.severity === 'warn' ? 'warn' : 'fail', value: got ? got[1] : 'not in this schedule' };
  });
}

const unmatched = (c: ExcManualCheck): boolean => !!(c.matched && c.matched.n < c.matched.of);
export function manualResult(c: ExcManualCheck): 'pass' | 'warn' | 'open' {
  if (!(c.evidence || []).length) return 'open';
  if (unmatched(c)) return 'warn';
  return c.ticked ? 'pass' : 'open';
}
export function manualChecks(pack: ExcPack | Record<string, any>) {
  return ((pack.manual || []) as ExcManualCheck[]).map((c) => ({ id: c.id || '', clause: c.clause || '', req: c.req || '', type: 'manual' as const, result: manualResult(c), evidence: c.evidence || [], ticked: c.ticked || null,
    value: !(c.evidence || []).length ? `evidence needed${c.note ? ' · ' + c.note : ''}` : unmatched(c) ? `${c.evidence![0].name} · ${c.matched!.n} of ${c.matched!.of} matched` : c.evidence!.map((e: ExcEvidenceItem) => e.name).join(' · ') }));
}
export function attachEvidence(c: any, file: Partial<ExcEvidenceItem> | null | undefined): ExcManualCheck {
  if (!c) throw new Error('missing manual check');
  if (!file || !String(file.name || '').trim()) throw new Error('evidence needs a file name');
  return { ...c, evidence: [...(c.evidence || []), { name: String(file.name).trim(), by: file.by || '', at: file.at || '' }] };
}
export function markPass(c: any, who?: { by?: string; at?: string } | null): ExcManualCheck {
  if (!c) throw new Error('missing manual check');
  if (!(c.evidence || []).length) throw new Error(`${c.id}: a manual check passes only with evidence attached`);
  return { ...c, ticked: { by: (who && who.by) || '', at: (who && who.at) || '' } };
}

const epochDay = (iso: string): number => Math.round((utcOfIso(iso) as number) / DAY_MS);
const isoOfDay = (d: number): string => new Date(d * DAY_MS).toISOString().slice(0, 10);

export function checkSummary(rows: Array<{ result: CheckOutcome | string }>) {
  if (rows.length) {
    const codes = new Uint8Array(rows.length);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i].result;
      codes[i] = r === 'pass' ? 0 : r === 'warn' ? 1 : r === 'fail' ? 2 : r === 'open' ? 3 : 255;
    }
    const wr = wasmExcCheckSummary(codes);
    if (wr) return { pass: wr[0], warn: wr[1], fail: wr[2], open: wr[3], total: wr[4] };
  }
  const n = (r: CheckOutcome): number => rows.filter((x) => x.result === r).length;
  return { pass: n('pass'), warn: n('warn'), fail: n('fail'), open: n('open'), total: rows.length };
}

export function submissionCalendar(pack: ExcPack | Record<string, any>): Array<{ id: string; label: string; basis: string; due: any; status: 'approved' | 'submitted' | 'late' | 'due'; days: any; [k: string]: unknown }> {
  const dd = pack.dataDate || '';
  const anchors = pack.anchors || {};
  const subs = (pack.submissions || []) as ExcSubmissionRule[];
  if (subs.length && dd) {
    const aDays = new Int32Array(subs.length);
    const offsets = new Int32Array(subs.length);
    const everys = new Int32Array(subs.length);
    const hasSub = new Uint8Array(subs.length);
    const hasAppr = new Uint8Array(subs.length);
    for (let i = 0; i < subs.length; i++) {
      const s = subs[i], basis = s.basis || '', a = anchors[basis];
      if (!a) throw new Error(`${s.id}: unknown basis ${basis}`);
      aDays[i] = epochDay(a);
      offsets[i] = s.offset || 0;
      everys[i] = s.every || 0;
      hasSub[i] = s.submitted ? 1 : 0;
      hasAppr[i] = s.approved ? 1 : 0;
    }
    const wr = wasmExcSubmissionCalendar(aDays, offsets, everys, hasSub, hasAppr, epochDay(dd));
    if (wr) {
      const ST: Array<'approved' | 'submitted' | 'late' | 'due'> = ['approved', 'submitted', 'late', 'due'];
      return subs.map((s, i) => ({
        id: s.id || '', label: s.label || '',
        basis: s.every ? (s.every === 7 ? 'weekly' : `every ${s.every} d`) : `${s.basis || ''} + ${s.offset}`,
        due: isoOfDay(wr[i * 3]), status: ST[wr[i * 3 + 1]] ?? 'due',
        days: wr[i * 3 + 2] === -2147483648 ? null : wr[i * 3 + 2],
      }));
    }
  }
  return subs.map((s) => {
    const basis = s.basis || '';
    const a = anchors[basis];
    if (!a) throw new Error(`${s.id}: unknown basis ${basis}`);
    const due = (s.every ? isoAddDays(a, s.every * Math.floor((daysBetween(a, dd) as number) / s.every)) : isoAddDays(a, s.offset || 0)) as string;
    const status: 'approved' | 'submitted' | 'late' | 'due' = s.approved ? 'approved' : s.submitted ? 'submitted' : due < dd ? 'late' : 'due';
    return { id: s.id || '', label: s.label || '', basis: s.every ? (s.every === 7 ? 'weekly' : `every ${s.every} d`) : `${basis} + ${s.offset}`, due, status, days: status === 'late' ? (daysBetween(due, dd) as number) : status === 'due' ? (daysBetween(dd, due) as number) : null };
  });
}

export const LOOKAHEAD_CATS = 'abcdefghijk'.split('');
export function lookAhead(pack: ExcPack | Record<string, any>, days = 60): { from: string; to: string; rows: Array<{ cat: string; activity: string; start: any; finish: any; status: 'completed' | 'overdue' | 'open'; remarks: string; [k: string]: unknown }>; overdue: number; emptyCats: string[]; [k: string]: unknown } {
  const from = pack.dataDate || '', to = isoAddDays(from, days - 1) as string;
  const src = (pack.lookAhead || []) as ExcLookAheadItem[];
  if (src.length && from) {
    const starts = new Int32Array(src.length);
    const finishes = new Int32Array(src.length);
    const cats = new Uint8Array(src.length);
    const doneFlags = new Uint8Array(src.length);
    const earlyFlags = new Uint8Array(src.length);
    let ok = true;
    for (let i = 0; i < src.length; i++) {
      const r = src[i];
      const ci = LOOKAHEAD_CATS.indexOf(r.cat);
      if (ci < 0) { ok = false; break; }
      starts[i] = epochDay(r.start);
      finishes[i] = epochDay(r.finish);
      cats[i] = ci;
      doneFlags[i] = r.done ? 1 : 0;
      earlyFlags[i] = r.early ? 1 : 0;
    }
    if (ok) {
      const wr = wasmExcLookahead(starts, finishes, cats, doneFlags, earlyFlags, epochDay(from), days);
      if (wr && wr.length >= 3) {
        const cnt = wr[0], overdue = wr[1], emptyMask = wr[2];
        const ST: Array<'completed' | 'overdue' | 'open'> = ['completed', 'overdue', 'open'];
        const rows = new Array(cnt);
        for (let k = 0; k < cnt; k++) {
          const r = src[wr[3 + k * 2]];
          rows[k] = { cat: r.cat, activity: r.activity, start: r.start, finish: r.finish, status: ST[wr[4 + k * 2]] ?? 'open', remarks: r.remarks || '' };
        }
        const emptyCats = LOOKAHEAD_CATS.filter((_, idx) => (emptyMask & (1 << idx)) !== 0);
        return { from, to, rows, overdue, emptyCats };
      }
    }
  }
  const rows = src.filter((r) => r.start <= to && (r.finish >= from || !r.done || r.early))
    .map((r, i) => ({ ...r, i })).sort((a, b) => (a.cat < b.cat ? -1 : a.cat > b.cat ? 1 : a.i - b.i))
    .map((r) => ({ cat: r.cat, activity: r.activity, start: r.start, finish: r.finish, status: (r.done ? 'completed' : r.finish < from ? 'overdue' : 'open') as 'completed' | 'overdue' | 'open', remarks: r.remarks || '' }));
  return { from, to, rows, overdue: rows.filter((r) => r.status === 'overdue').length, emptyCats: LOOKAHEAD_CATS.filter((c) => !rows.some((r) => r.cat === c)) };
}
