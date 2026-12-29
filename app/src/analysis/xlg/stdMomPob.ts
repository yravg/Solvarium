// XLG-157..159 MOM and POB standard and the template builder (board 60; vessel-report-standard.md sections 10-12). Pure.
import { clock, dayNo } from './fieldUtil.js';
import { isIdentity, pobRoster } from './fieldPob.js';
import { classRollup, fileName, parseFileName, type DprLogRow } from './stdCore.ts';

export interface MomItemDef {
  no: number;
  item: string;
  from: string;
}

export interface MomAction {
  id: string;
  item: number;
  text: string;
  owner: string;
  due: string;
  status: 'open' | 'closed';
  from: string;
  carried?: boolean;
}

export interface MomActionInput {
  item: number;
  text: string;
  owner: string;
  due: string;
}

export interface PobRosterPerson {
  ref: string;
  cert: 'valid' | 'expiring' | 'expired' | string;
  arrived: string | null;
  departed: string | null;
}

export interface PobSheetInput {
  name: string;
  hidden?: boolean;
  vessel: string;
  header: string[];
  rows: unknown[][];
}

export interface NewBookProject {
  prj: string;
  name?: string;
  tz: string;
  cutoff: string;
  first: string;
  vessels?: Array<{ name: string; profile: string | null }>;
}

export const momNo = (dprNo: string): string => String(dprNo).replace(/^DPR-/, 'MOM-');
export const MOM_ITEMS: MomItemDef[] = (
  [['HSE', 'DPR 2 · events, SORC, drills, man-hours'], ['Weather', 'DPR 1 + WX hours of the time log'], ['Marine', 'DPR 8 · spread, movement, ROB'],
    ['Progress', 'DPR 4-5 · % and the profile block'], ['QA / QC', 'punch, NDT and ITP registers'], ['PTW', 'DPR 2 · permits by state'],
    ['Personnel', 'DPR 9-10 · POB snapshot, in / out'], ['Subcon & MWS', 'spread + MWS approvals'], ['AOB', 'DPR 12 concerns flagged "carry to MOM"']] as Array<[string, string]>
).map(([item, from], i) => ({ no: i + 1, item, from }));
export const OWNER_ROLES = ['OCM', 'OIM', 'Master', 'Planner', 'QA / QC lead', 'HSE advisor', 'Diving superintendent', 'Construction manager', 'Contractor A', 'Operator B', 'Surveyor D'];

export function momItems(rec: {
  hse?: { counters?: Record<string, number>; sorc?: Record<string, number>; drills?: unknown[]; ptw?: unknown[] };
  log?: DprLogRow[];
  spread?: unknown[];
  progress?: unknown[];
  pob?: { count?: number };
  movement?: { in?: number; out?: number };
  concerns?: Array<{ mom?: boolean }>;
}) {
  const sum = (o: Record<string, number> | undefined): number => Object.values(o || {}).reduce((a, b) => a + b, 0), hse = rec.hse || {}, sorc = hse.sorc || {};
  const v = [
    `${sum(hse.counters)} events · SORC ${sum(sorc)} · ${(hse.drills || []).length} drills`, `WX ${classRollup(rec.log || []).hours.WX} h`,
    `${(rec.spread || []).length} spread vessels`, `${(rec.progress || []).length} activities`, '-', `${(hse.ptw || []).length} permits`,
    `POB ${(rec.pob || {}).count ?? '-'} · in ${(rec.movement || {}).in ?? '-'} / out ${(rec.movement || {}).out ?? '-'}`, `${(rec.spread || []).length} units`,
    `${(rec.concerns || []).filter((c) => c.mom).length} concerns`];
  return MOM_ITEMS.map((it, i) => ({ ...it, value: v[i] }));
}

export function saveAction(a: Partial<MomActionInput>): { ok: true } | { ok: false; reason: string } {
  if (!(a.item != null && a.item >= 1 && a.item <= 9)) return { ok: false, reason: 'item 1-9 required' };
  if (!String(a.text || '').trim()) return { ok: false, reason: 'action text required' };
  if (!a.owner || !OWNER_ROLES.includes(a.owner)) return { ok: false, reason: 'owner role required' };
  try { dayNo(a.due); } catch { return { ok: false, reason: 'due date required' }; }
  return { ok: true };
}

export function mom(no: string, register: MomAction[], { close = [], add = [] }: { close?: string[]; add?: Partial<MomActionInput>[] } = {}) {
  const n4 = String(no).replace(/^MOM-/, ''), refused: Array<{ text: string; reason: string }> = [], actions: MomAction[] = [];
  for (const a of register) {
    if (a.status !== 'open') continue;
    actions.push({ ...a, status: close.includes(a.id) ? 'closed' : 'open', carried: true });
  }
  let k = 0;
  for (const a of add) {
    const chk = saveAction(a);
    if (!chk.ok) { refused.push({ text: a.text || '', reason: chk.reason }); continue; }
    actions.push({ id: `A-${n4}-${String(++k).padStart(2, '0')}`, item: a.item!, text: a.text!.trim(), owner: a.owner!, due: a.due!, status: 'open', from: no, carried: false });
  }
  const items = MOM_ITEMS.map((it) => {
    const on = actions.filter((a) => a.item === it.no);
    return { ...it, open: on.filter((a) => a.status === 'open').length, closed: on.filter((a) => a.status === 'closed').length,
      new: on.filter((a) => !a.carried).length, carried: on.filter((a) => a.carried).length };
  });
  return { no, items, actions, refused };
}

export const POB_COLUMNS = (
  [['Person ref', 'P-0412, stable across trips', 'ref', 'roster'], ['Role', 'Diver, LST, OCM, rigger, client rep', 'enum', 'roster'],
    ['Company, group', 'Contractor A, Operator B, subcon', 'ref', 'roster'], ['Nationality', 'country code, for counts only', 'ISO', 'roster'],
    ['Cabin, bunk', 'free bunks = capacity - POB', 'ref', 'vessel'], ['Shift', 'day / night', 'enum', 'roster'], ['Arrival, transport', 'crew boat or helicopter ref', 'dt, ref', 'movement'],
    ['Planned departure', 'from the crew change plan', 'dt', 'movement'], ['Days on board', 'cut-off - arrival, derived', 'n', 'computed'],
    ['Cert status', 'valid / expiring 30 d / expired only', 'enum', 'cert register']] as Array<[string, string, string, string]>
).map(([column, rule, type, source]) => ({ column, rule, type, source }));
export const NEVER_COLUMNS = ['Name', 'Date of birth', 'Passport / ID no, expiry', 'Client personnel ID', 'Medical detail'];

export function templateCheck(templates: Array<{ name: string; columns: string[] }>) {
  const identity: Array<{ template: string; column: string }> = [];
  for (const t of templates) for (const c of t.columns) if (isIdentity(c)) identity.push({ template: t.name, column: c });
  return { identity, ok: !identity.length };
}

const POB_SHEET = /\b(pob|crew|manifest|personnel on board)\b/i;
export function readPob(sheets: PobSheetInput[], date: string) {
  const skipped: Array<{ sheet: string; why: string }> = [], read: Array<{ vessel: string; header: string[]; rows: unknown[][]; sheet: string }> = [];
  for (const s of sheets) {
    if (s.hidden) { skipped.push({ sheet: s.name, why: 'hidden' }); continue; }
    if (POB_SHEET.test(s.name)) read.push({ vessel: s.vessel, header: s.header, rows: s.rows, sheet: s.name });
  }
  const r = pobRoster(read, { date }) as { rows: unknown[]; excluded: unknown[] };
  return { rows: r.rows, excluded: r.excluded, read: read.map((s) => s.sheet), skipped };
}

export function snapshotChecks(roster: PobRosterPerson[], { date, capacity }: { date: string; capacity: number }) {
  const on = roster.filter((p) => Boolean(p.arrived && p.arrived <= date && !(p.departed && p.departed <= date))), seen = new Set<string>(), dup = new Set<string>();
  for (const p of on) { if (seen.has(p.ref)) dup.add(p.ref); seen.add(p.ref); }
  const expired = on.filter((p) => p.cert === 'expired').map((p) => p.ref), noArrival = roster.filter((p) => p.departed && !p.arrived).map((p) => p.ref);
  const checks = [
    { id: 'duplicate', pass: !dup.size, detail: [...dup] }, { id: 'expired', pass: !expired.length, detail: expired },
    { id: 'capacity', pass: on.length <= capacity, detail: [`${on.length} / ${capacity}`] }, { id: 'noArrival', pass: !noArrival.length, detail: noArrival }];
  return { pob: on.length, checks, blocksIssue: checks.some((c) => !c.pass) };
}

const BOOK_DOCS: Array<[string, string]> = [['DPR-0001', 'xlsx'], ['MOM-0001', 'docx'], ['POB', 'xlsx'], ['BOOK', 'xlsx']];
export interface NewBookResult {
  ok: boolean;
  reason?: string;
  files?: Array<any>;
  skipped?: Array<any>;
  lanes?: string[];
  refused?: string[];
  [k: string]: unknown;
}

export function newBook(p: NewBookProject, existing: string[] = []): NewBookResult {
  if (!/^[A-Z][A-Z0-9]{0,7}$/.test(p.prj || '')) return { ok: false as const, reason: 'project code: capitals and digits, up to 8' };
  if (!/^[+-](0\d|1[0-4]):(00|30|45)$/.test(p.tz || '')) return { ok: false as const, reason: 'time zone as +07:00' };
  if (clock(p.cutoff) == null) return { ok: false as const, reason: 'cut-off as hh:mm' };
  try { dayNo(p.first); } catch { return { ok: false as const, reason: 'first cut-off date required' }; }
  const files: Array<{ vessel: string; profile: string; doc: string; name: string }> = [], skipped: Array<{ vessel: string; profile: string; doc: string; name: string }> = [], lanes: string[] = [], refused: string[] = [], have = new Set(existing);
  for (const v of p.vessels || []) {
    if (!v.profile) { lanes.push(v.name); continue; }
    for (const [doc, ext] of BOOK_DOCS) {
      const name = fileName({ prj: p.prj, vessel: v.name, doc, cutoff: p.first, rev: 0, ext });
      if (!parseFileName(name).ok) { refused.push(name); continue; }
      (have.has(name) ? skipped : files).push({ vessel: v.name, profile: v.profile, doc, name });
    }
  }
  return { ok: !refused.length, files, skipped, lanes, refused };
}
