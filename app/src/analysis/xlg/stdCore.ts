// XLG-140..144 Solvarium report standard v1.0, the DPR core (board 56; docs/references/vessel-report-standard.md sections 1-6). Pure.
import { clock, span, moment, momentIso, dm, addDays, dayNo } from './fieldUtil.ts';
import { isIdentity } from './fieldPob.ts';
import {
  wasmStdCoreClassRollup,
  wasmStdCoreDayCheck,
  wasmStdCoreLedger,
  wasmStdCoreOpMinutes,
  wasmStdCoreToDate,
} from '../../engine/analysisWasmBridge.ts';

export type ExtractionClass = 'A' | 'B' | 'C';
export type CharterClassCode = 'OP' | 'WX' | 'SBO' | 'SBC' | 'BD' | 'MD';

export interface CoreFieldSpec {
  sec: number;
  key: string;
  at: string;
  field: string;
  type: string;
  unit: string;
  rule: string;
  src: string;
  ex: ExtractionClass | string;
  [k: string]: unknown;
}

export interface DprLogRow {
  stream?: string;
  from?: string;
  to?: string;
  code?: string;
  activity?: string;
  party?: string;
  critical?: boolean;
  weather?: string | null;
  line?: string;
  [k: string]: unknown;
}

export interface DprRevision {
  rev: number;
  reason: string;
  sections: Record<string, unknown>;
  signed: boolean;
  superseded: boolean;
  changed: number[];
  signoff?: Array<{ role: string; method: string; at?: string }>;
}

export interface DprSignInput {
  role: string;
  method: string;
  at?: string;
}

export const STD = 'dpr-1.0';
export const SECTIONS = ['Header', 'Position and weather', 'HSE', 'Time log (coded)', 'Progress', 'Profile block', 'Downtime', 'Consumables',
  'Spread and movement', 'POB snapshot', 'Movement', 'Look-ahead', 'Concerns', 'Sign-off'];
export const HSE_COUNTERS = ['FAT', 'LTI', 'RWC', 'MTC', 'FAC', 'NM', 'HIPO', 'PD', 'ENV', 'DO', 'FIRE', 'SPILL', 'SEC', 'TRAF'];

const F = (sec: number, key: string, at: string, field: string, type: string, unit: string, rule: string, src: string, ex: ExtractionClass): CoreFieldSpec => ({ sec, key, at, field, type, unit, rule, src, ex });
export const CORE_FIELDS: CoreFieldSpec[] = [
  F(0, 'no', 'header.no', 'Report no.', 'n', '-', 'campaign day, auto; gaps and duplicates flagged', 'auto', 'A'),
  F(0, 'cutoff', 'header.cutoff', 'Cut-off', 'dt', 'LT', '06:00 of the report date; zone stored on the record', 'project', 'A'),
  F(0, 'rev', 'header.rev', 'Revision', 'n', '-', 'R0 first issue; R1.. needs a reason', 'workflow', 'A'),
  F(0, 'vessel', 'header.type', 'Vessel, type', 'ref', 'enum', 'DSV · HLV · PLV selects the profile block', 'vessel master', 'A'),
  F(0, 'mode', 'header.mode', 'Mode', 'enum', '-', 'mob · transit · set-up · execute · standby · demob', 'daily', 'B'),
  F(0, 'depth', 'header.depth', 'Water depth', 'num', 'm', 'min-max allowed (42-48)', 'daily', 'A'),
  F(1, 'slots', 'weather.slots.at', 'Time slots', 'time', 'LT', '12:00 · 18:00 · 24:00 · 06:00 (cut-off last)', 'entry / DP feed', 'A'),
  F(1, 'position', 'weather.slots.lat', 'Lat, lon, heading', 'num', 'deg', 'WGS84 decimal; printed DD°MM.mm N', 'entry / DP feed', 'B'),
  F(1, 'wind', 'weather.slots.wind', 'Wind dir, speed', 'num', 'deg, kn', 'speed min-max allowed', 'entry / met feed', 'B'),
  F(1, 'sea', 'weather.slots.hs', 'Hs, swell, period', 'num', 'm, m, s', 'sea state enum derived (Douglas)', 'entry / met feed', 'B'),
  F(1, 'limits', 'weather.limits.op', 'Limits, forecast', 'num', 'm, kn', 'limit per operation; a breach opens a WX row', 'profile + forecast', 'A'),
  F(2, 'counters', 'hse.counters', 'HSE counters', 'n', '-', '14 types, today only; to date computed', 'HSE events', 'A'),
  F(2, 'ltiFree', 'hse.ltiFree', 'LTI-free days', 'n', 'd', 'derived from the start date and the last LTI event', 'computed', 'A'),
  F(2, 'inductions', 'hse.inductions', 'Inductions, briefings', 'n', '-', 'induction, heli briefing counts + history', 'registers', 'A'),
  F(2, 'sorc', 'hse.sorc', 'SORC', 'n', '-', 'act / condition / safe, CY / CTR; cards per MH', 'SORC register', 'A'),
  F(2, 'drills', 'hse.drills', 'Drills, PTW', 'n', '-', 'drills by type, dated; PTW owner x type x state', 'registers', 'A'),
  F(2, 'manhours', 'hse.manhours', 'Man-hours', 'h', 'h', 'POB x 12 h per group; in / out 500 m; phase', 'POB roster', 'A'),
  F(3, 'fromTo', 'log.from', 'From, to', 'dt', 'LT', '24.0 h per stream per day; no gap, no overlap', 'entry / subcon DPR', 'B'),
  F(3, 'stream', 'log.stream', 'Stream', 'enum', '-', 'main · meanwhile · diving · ROV · deck', 'entry', 'B'),
  F(3, 'code', 'log.code', 'Activity code', 'enum', '-', 'CLASS.OP.SUB from sheet Codes', 'Codes sheet', 'B'),
  F(3, 'activity', 'log.activity', 'Activity ID', 'ref', '-', 'stable ID; each row closes or advances one', 'schedule', 'B'),
  F(3, 'party', 'log.party', 'Party, flags', 'ref', 'enum', 'responsible party · critical Y/N · weather agreed Y/N', 'entry', 'B'),
  F(4, 'progress', 'progress', 'Progress', 'num', '%', 'status, actual start / finish, weight from template', 'log roll-up', 'A'),
  F(5, 'profile', 'profile', 'Profile block', 'block', '-', 'DSV · HLV · PLV sheet (boards 57-59)', 'profile', 'A'),
  F(6, 'downtime', 'downtime', 'Downtime', 'h', 'h, d', 'derived from section 3 by class and party; d = h / 24', 'computed', 'A'),
  F(7, 'consumables', 'consumables', 'Consumables', 'num', 'm3', 'MGO, FW: open + in - transfer - used = ROB', 'ledger', 'A'),
  F(7, 'endurance', 'endurance', 'Endurance', 'num', 'd', 'ROB / 7-day average use, per liquid and vessel', 'computed', 'A'),
  F(8, 'spread', 'spread', 'Spread, movement', 'ref', 'dt', 'role · on / off hire · ETA · passage plan ref', 'spread', 'A'),
  F(9, 'pob', 'pob.count', 'POB snapshot', 'n', 'pax', 'at cut-off from the roster; capacity, free bunks', 'POB roster', 'A'),
  F(10, 'movement', 'movement.in', 'Movement', 'n', 'pax', 'POB today = yesterday + in - out', 'POB roster', 'A'),
  F(11, 'lookahead', 'lookahead.h24', 'Look-ahead', 'ref', '-', 'next 24 h and 72 h from the schedule, editable', 'schedule', 'A'),
  F(12, 'concerns', 'concerns', 'Concerns', 'text', '-', 'flag "carry to MOM"', 'entry', 'C'),
  F(13, 'signoff', 'signoff', 'Sign-off', 'ref', 'dt', 'prepared · reviewed · acknowledged; method digital / wet', 'workflow', 'A'),
];

/** Every field once, every one with a class A / B / C and a section 0-13, no identity field, every section used. */
export function coreCheck(fields: CoreFieldSpec[] = CORE_FIELDS) {
  const seen = new Set<string>(), duplicates: string[] = [], noClass: string[] = [], identity: string[] = [], byClass: Record<string, number> = { A: 0, B: 0, C: 0 }, used = new Set<number>();
  for (const f of fields) {
    if (seen.has(f.key)) duplicates.push(f.key);
    seen.add(f.key);
    if (byClass[f.ex] == null) noClass.push(f.key); else byClass[f.ex]++;
    if (isIdentity(f.field) || isIdentity(f.key)) identity.push(f.key);
    used.add(f.sec);
  }
  const emptySections = SECTIONS.map((_, i) => i).filter((i) => !used.has(i));
  return { fields: fields.length, sections: SECTIONS.length, byClass, duplicates, noClass, identity, emptySections,
    ok: !duplicates.length && !noClass.length && !identity.length && !emptySections.length };
}

function at(obj: unknown, path: string): unknown {
  let v: unknown = obj;
  for (const k of path.split('.')) {
    if (Array.isArray(v)) v = v[0];
    if (v == null || typeof v !== 'object') return undefined;
    v = (v as Record<string, unknown>)[k];
  }
  return v;
}
/** Which core fields a DPR record fills: { missing: [key], ok }. An empty list or block counts as missing. */
export function coreCoverage(record: unknown, fields: CoreFieldSpec[] = CORE_FIELDS): { missing: string[]; ok: boolean } {
  const missing = fields.filter((f) => { const v = at(record, f.at); return v == null || v === '' || (Array.isArray(v) && !v.length); }).map((f) => f.key);
  return { missing, ok: !missing.length };
}

const r1 = (x: number): number => Math.round(x * 10) / 10;
/** opening + received - transferred - used = ROB (rob); cover = ROB / average of last7 (days, 0.1), null without use. */
export function ledger({ opening = 0, received = 0, transferred = 0, used = 0, last7 = [] }: { opening?: number; received?: number; transferred?: number; used?: number; last7?: number[] }) {
  const w = wasmStdCoreLedger(opening, received, transferred, used, Float64Array.from(last7));
  if (w) {
    return { opening, received, transferred, used, rob: w[0], cover: Number.isNaN(w[1]) ? null : w[1] };
  }
  const rob = opening + received - transferred - used, sum = last7.reduce((a, b) => a + b, 0);
  return { opening, received, transferred, used, rob, cover: sum > 0 ? r1(rob * last7.length / sum) : null };
}

/** The report day that ends at the cut-off: from / to moments, issue by 12:00 the cut-off day, Operator sign by 18:00 the next day. */
export function reportDay(cutoffIso: string, atClock = '06:00') {
  const c = clock(atClock);
  if (c == null) return { ok: false as const, reason: 'bad cut-off clock' };
  const end = moment(cutoffIso, c) as number, start = end - 1440;
  const lab = (t: number): string => dm((momentIso(t) as string).slice(0, 10)) + ' ' + (momentIso(t) as string).slice(11);
  return { ok: true as const, from: momentIso(start) as string, to: momentIso(end) as string, label: lab(start) + ' - ' + lab(end),
    issueBy: momentIso(moment(cutoffIso, 720)) as string, signBy: momentIso(moment(addDays(cutoffIso, 1), 1080)) as string };
}

// <PRJ>-<VSL>_<DOC>_<YYMMDD>_R<n>.<ext>; VSL = type + name ('DSV_Petrel'), DOC = DPR-nnnn | MOM-nnnn | POB | BOOK | 2WLA
const NAME = /^([A-Z][A-Z0-9]{0,7})-((?:DSV|HLV|PLB|PLV|CSV|AHT)_[A-Za-z]+)_((?:DPR|MOM)-\d{4}|POB|BOOK|2WLA)_(\d{6})_R(\d{1,2})\.(xlsx|xlsm|docx|pdf)$/;
const REFUSED: Array<[RegExp, string]> = [[/\(\d+\)/, 'browser copy'], [/_signed\b/i, 'signed suffix'], [/_REV\d/i, 'REV suffix'], [/_R\d{1,2}_[A-Za-z]{2,3}\./, 'initials']];
const yymmdd = (iso: string): string => iso.slice(2, 4) + iso.slice(5, 7) + iso.slice(8, 10);
export function fileName({ prj, vessel, doc, cutoff, rev = 0, ext }: { prj: string; vessel: string; doc: string; cutoff: string; rev?: number; ext: string }): string {
  return `${prj}-${String(vessel).trim().replace(/\s+/g, '_')}_${doc}_${yymmdd(cutoff)}_R${rev}.${ext}`;
}
export function parseFileName(name: unknown): { ok: true; prj: string; vessel: string; doc: string; cutoff: string; rev: number; ext: string } | { ok: false; reason: string } {
  const s = String(name == null ? '' : name);
  for (const [re, reason] of REFUSED) if (re.test(s)) return { ok: false, reason };
  const m = NAME.exec(s);
  if (!m) return { ok: false, reason: 'not the naming rule' };
  const cutoff = `20${m[4].slice(0, 2)}-${m[4].slice(2, 4)}-${m[4].slice(4, 6)}`;
  try { dayNo(cutoff); } catch { return { ok: false, reason: 'bad date' }; }
  return { ok: true, prj: m[1], vessel: m[2].replace('_', ' '), doc: m[3], cutoff, rev: +m[5], ext: m[6] };
}

/** Issue the next revision. */
export function issue(revs: DprRevision[], next: { reason?: string; sections: Record<string, unknown> }): { ok: true; revs: DprRevision[] } | { ok: false; reason: string } {
  const last = revs[revs.length - 1];
  if (!last) return { ok: true, revs: [{ rev: 0, reason: next.reason || '', sections: { ...next.sections }, signed: false, superseded: false, changed: [] }] };
  if (!String(next.reason || '').trim()) return { ok: false, reason: 'reason required' };
  const keys = [...new Set([...Object.keys(last.sections), ...Object.keys(next.sections)])].sort((a, b) => Number(a) - Number(b));
  const changed = keys.filter((k) => (last.sections[k] ?? null) !== (next.sections[k] ?? null)).map(Number);
  if (!changed.length) return { ok: false, reason: 'nothing changed' };
  return { ok: true, revs: [...revs.map((r) => ({ ...r, superseded: true })),
    { rev: last.rev + 1, reason: next.reason!.trim(), sections: { ...next.sections }, signed: false, superseded: false, changed }] };
}
export const canEdit = (rev: DprRevision | null | undefined): boolean => !!rev && !rev.signed && !rev.superseded;
export const ROLES = ['prepared', 'reviewed', 'acknowledged'] as const;
export const HLV_ROLES = ['prepared', 'OIM', 'CSR'] as const;
/** sigs: [{ role, method: 'digital'|'wet', at? }]. */
export function sign<T extends { signed?: boolean; signoff?: DprSignInput[] }>(rev: T, sigs: DprSignInput[], roles: readonly string[] = ROLES): { ok: true; rev: T & { signoff: DprSignInput[]; signed: boolean } } | { ok: false; reason: string } {
  if (rev.signed) return { ok: false, reason: 'signed revision is locked' };
  const bad = sigs.find((s) => !roles.includes(s.role) || !['digital', 'wet'].includes(s.method));
  if (bad) return { ok: false, reason: 'role and method required' };
  const signoff = [...(rev.signoff || []).filter((o) => !sigs.some((s) => s.role === o.role)), ...sigs], have = new Set(signoff.map((s) => s.role));
  return { ok: true, rev: { ...rev, signoff, signed: roles.every((r) => have.has(r)) } };
}
/** Previous and to-date per key from the day records (never typed); days in report order. */
export function toDate(days: Array<{ no: string; [k: string]: unknown }>, keys: string[]) {
  if (days.length > 0 && keys.length > 0) {
    const vals = new Float64Array(days.length * keys.length);
    for (let d = 0; d < days.length; d++) {
      const row = days[d];
      for (let k = 0; k < keys.length; k++) vals[d * keys.length + k] = Number(row[keys[k]]) || 0;
    }
    const w = wasmStdCoreToDate(vals, days.length, keys.length);
    if (w) {
      return days.map((d, di) => {
        const out: Record<string, unknown> = { no: d.no };
        for (let k = 0; k < keys.length; k++) {
          const base = (di * keys.length + k) * 3;
          out[keys[k]] = { today: w[base], previous: w[base + 1], toDate: w[base + 2] };
        }
        return out;
      });
    }
  }
  const run: Record<string, number> = Object.fromEntries(keys.map((k) => [k, 0]));
  return days.map((d) => {
    const row: Record<string, unknown> = { no: d.no };
    for (const k of keys) { const v = Number(d[k]) || 0; row[k] = { today: v, previous: run[k], toDate: run[k] + v }; run[k] += v; }
    return row;
  });
}

export const CLASSES: Array<{ code: CharterClassCode; name: string }> = (
  [['OP', 'Operational'], ['WX', 'Weather'], ['SBO', 'Standby (Operator)'], ['SBC', 'Standby (Contractor)'], ['BD', 'Breakdown'], ['MD', 'Mob / Demob']] as Array<[CharterClassCode, string]>
).map(([code, name]) => ({ code, name }));
const CLASS_SET = new Set<string>(CLASSES.map((c) => c.code));
export const DOWNTIME_CLASSES: readonly CharterClassCode[] = ['WX', 'SBO', 'SBC', 'BD'];
/** 'OP.TIE.FLANGE' -> { cls, op, sub }; null when the class is not a charter class or a part is missing. */
export function parseCode(code: unknown): { cls: CharterClassCode; op: string; sub: string } | null {
  const m = /^([A-Z]+)\.([A-Z0-9]+)\.([A-Z0-9]+)$/.exec(String(code == null ? '' : code).trim());
  return m && CLASS_SET.has(m[1]) ? { cls: m[1] as CharterClassCode, op: m[2], sub: m[3] } : null;
}
/** Log rows -> hours per class (2 decimals), total, and the rows whose code is not in the tree. */
export function classRollup(log: Array<DprLogRow | unknown>): { hours: Record<CharterClassCode, number>; total: number; unknown: string[] } {
  const n = log.length;
  const clsIdx: Record<string, number> = { OP: 0, WX: 1, SBO: 2, SBC: 3, BD: 4, MD: 5 };
  const clsCodes = new Int32Array(n);
  const mins = new Float64Array(n);
  const unknown: string[] = [];
  for (let i = 0; i < n; i++) {
    const r = log[i] as DprLogRow;
    const m = rowMin(r), c = parseCode(r.code);
    if (!c) { unknown.push(String(r.code ?? '')); clsCodes[i] = -1; mins[i] = 0; continue; }
    clsCodes[i] = clsIdx[c.cls] ?? -1;
    mins[i] = m;
  }
  const w = wasmStdCoreClassRollup(clsCodes, mins);
  if (w) {
    return {
      hours: { OP: w[0], WX: w[1], SBO: w[2], SBC: w[3], BD: w[4], MD: w[5] },
      total: w[6],
      unknown,
    };
  }
  const min = Object.fromEntries(CLASSES.map((c) => [c.code, 0])) as Record<CharterClassCode, number>;
  let total = 0;
  for (let i = 0; i < n; i++) {
    if (clsCodes[i] >= 0) { min[CLASSES[clsCodes[i]].code] += mins[i]; total += mins[i]; }
  }
  const h = (x: number): number => Math.round(x / 60 * 100) / 100;
  return { hours: Object.fromEntries(CLASSES.map((c) => [c.code, h(min[c.code])])) as Record<CharterClassCode, number>, total: h(total), unknown };
}
/** minutes of a log row (from / to clocks; a 'to' at or before 'from' runs past midnight) */
export function rowMin(r: Pick<DprLogRow, 'from' | 'to'> | Record<string, unknown>): number {
  const m = span(r.from, r.to) as number | null;
  if (m == null) throw new Error(`bad time ${r.from}-${r.to}`);
  return m;
}
/** Minutes of the rows whose code starts with prefix ('OP.LAY'), optionally inside [fromMin, toMin) of the report day. */
export function opMinutes(log: Array<DprLogRow | unknown>, prefix: string, { dayStart = '06:00', fromMin = 0, toMin = 1440 }: { dayStart?: string; fromMin?: number; toMin?: number } = {}): number {
  const d0 = clock(dayStart) as number;
  const n = log.length;
  if (n > 0) {
    const matched = new Uint8Array(n);
    const fromArr = new Float64Array(n);
    const minArr = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const r = log[i] as DprLogRow;
      if (r.code === prefix || String(r.code).startsWith(prefix + '.')) {
        matched[i] = 1;
        fromArr[i] = ((clock(r.from) as number) - d0 + 1440) % 1440;
        minArr[i] = rowMin(r);
      }
    }
    const w = wasmStdCoreOpMinutes(matched, fromArr, minArr, fromMin, toMin);
    if (w != null) return w;
  }
  let total = 0;
  for (const raw of log) {
    const r = raw as DprLogRow;
    if (!(r.code === prefix || String(r.code).startsWith(prefix + '.'))) continue;
    const a = ((clock(r.from) as number) - d0 + 1440) % 1440, b = a + rowMin(r);
    total += Math.max(0, Math.min(b, toMin) - Math.max(a, fromMin));
  }
  return total;
}
/** 24.0 h per stream with no gap and no overlap, from the day start. -> { streams: [{ stream, min, gaps, overlaps }], ok } */
export function dayCheck(log: Array<DprLogRow | unknown>, { dayStart = '06:00' }: { dayStart?: string } = {}) {
  const d0 = clock(dayStart) as number;
  const n = log.length;
  if (n > 0) {
    const names: string[] = [];
    const map = new Map<string, number>();
    const sids = new Uint32Array(n);
    const starts = new Float64Array(n);
    const ends = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const r = log[i] as DprLogRow;
      const st = String(r.stream ?? '');
      let id = map.get(st);
      if (id === undefined) { id = names.length; map.set(st, id); names.push(st); }
      const a = ((clock(r.from) as number) - d0 + 1440) % 1440;
      sids[i] = id;
      starts[i] = a;
      ends[i] = a + rowMin(r);
    }
    const w = wasmStdCoreDayCheck(sids, starts, ends, names.length);
    if (w) {
      const streams = names.map((stream, i) => ({
        stream, min: w[i * 3], gaps: w[i * 3 + 1], overlaps: w[i * 3 + 2],
      }));
      return { streams, ok: streams.every((s) => s.min === 1440 && !s.gaps && !s.overlaps) };
    }
  }
  const by = new Map<string, Array<[number, number]>>();
  for (const raw of log) {
    const r = raw as DprLogRow;
    const a = ((clock(r.from) as number) - d0 + 1440) % 1440;
    const st = String(r.stream ?? '');
    if (!by.has(st)) by.set(st, []);
    by.get(st)!.push([a, a + rowMin(r)]);
  }
  const streams = [...by].map(([stream, iv]) => {
    iv.sort((x, y) => x[0] - y[0]);
    let t = 0, gaps = 0, overlaps = 0, min = 0;
    for (const [a, b] of iv) { if (a > t) gaps++; if (a < t) overlaps++; t = Math.max(t, b); min += b - a; }
    if (t < 1440) gaps++;
    return { stream, min, gaps, overlaps };
  });
  return { streams, ok: streams.every((s) => s.min === 1440 && !s.gaps && !s.overlaps) };
}
/** twins: [{ name, kind: 'xlsx'|'pdf-text'|'pdf-image' }] of one report -> the one to read; an image-only scan alone is manual entry in v1. */
export function pickSource(twins: Array<{ name: string; kind: string }>): { name: string; kind: string; manual: boolean } | null {
  for (const kind of ['xlsx', 'pdf-text']) { const f = twins.find((t) => t.kind === kind); if (f) return { name: f.name, kind, manual: false }; }
  const img = twins.find((t) => t.kind === 'pdf-image');
  return img ? { name: img.name, kind: 'pdf-image', manual: true } : null;
}
