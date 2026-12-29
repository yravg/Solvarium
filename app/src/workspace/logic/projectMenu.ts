// Project menu items (board S-06): "Send notifications..." and "Create standard reference books...". Pure logic of the two small dialogs of F101. Nothing is stored here:
// the notices go through F74's own functions (logic/access.js: periodEvents, personalNotice, previewNotification, sendNotifications), the books through F48's (logic/normBooks.js).
//   checkDays(v)                       the "next N days" field: whole days 1 to 90
//   notifyRows(o)                      one row per person who has activities starting in the period (people = the users of the F74 organisation)
//   logNotices(org, rows, o)           write each ticked notice to the mail log (always 'not sent: no mail contract'; no transport exists in this build)
//   bookPlan(project, books, o)        which of the two standard books Create would make, keep or replace
//   menuState(api)                     what the menu needs to switch its two items on or off
// ASSUMED (no Spider documentation or probe): "the next period" is N days from the data date (the board's own wording); 1 to 90 days; 14 is the default; a person is a user of the F74
// organisation, and has tasks when an activity that starts in the period lies in a WBS node the user can see; the standard books are the two kinds the board names, created EMPTY under the
// codes STD-PROD and STD-COST; Replace empties an existing book of that code (the user is asked first when it holds norms).
import * as AC from './access.js';
import * as NB from './normBooks.ts';

export const DAYS_MIN = 1, DAYS_MAX = 90, DAYS_DEFAULT = 14;
export const BOOK_KINDS: StandardBookKind[] = ['productivity', 'unitcost'];
export type StandardBookKind = 'productivity' | 'unitcost';
const BOOK_CODE: Record<StandardBookKind, string> = { productivity: 'STD-PROD', unitcost: 'STD-COST' };

export type CheckDaysResult =
  | { ok: true; n: number }
  | { ok: false; error: 'range' | 'whole'; typed: string };

export interface NotifyRow {
  id: string;
  name: string;
  email?: string;
  tasks: number;
  first: string;
  message: string;
  off?: boolean;
  reason?: string;
}

export interface NotifyRowsInput {
  org?: { users: Array<{ id: string; name?: string; email?: string; notify?: boolean; [key: string]: unknown }> } | null;
  project: { dataDate?: number; [key: string]: unknown };
  cpm?: unknown;
  days: number;
  fmt: unknown;
  intro?: string;
}

export interface BookPlanItem {
  kind: StandardBookKind;
  code: string;
  name: string;
  exists: boolean;
  rows: number;
  ticked: boolean;
}

export interface BookPlanResult {
  items: BookPlanItem[];
  todo: string[];
  existing: number;
  create: Array<{ code: string; [key: string]: unknown }>;
  lost: number;
  none: boolean;
}

/** -> { ok: true, n } or { ok: false, error: 'range' | 'whole', typed } */
export function checkDays(v: unknown): CheckDaysResult {
  const s = String(v == null ? '' : v).trim(), n = Number(s);
  if (s === '' || !Number.isFinite(n) || !Number.isInteger(n)) return { ok: false, error: 'whole', typed: s };
  return n < DAYS_MIN || n > DAYS_MAX ? { ok: false, error: 'range', typed: s } : { ok: true, n };
}
export const defaultSubject = (days: number, name: string): string => 'Your tasks for the next ' + days + ' days: ' + name;

/** o = { org, project, cpm, days, fmt, intro } -> [{ id, name, email, tasks, first, message, off, reason }]; people with no task in the period are not listed */
export function notifyRows({ org, project, cpm, days, fmt, intro = '' }: NotifyRowsInput): NotifyRow[] {
  if (!org || !cpm) return [];
  const day = (project.dataDate || 0) | 0;
  const ev = AC.periodEvents(project, cpm, day, day + days - 1, 'starts') as Array<{ id: string; name: string; wbs?: string }>;
  return org.users.map((u): NotifyRow | null => {
    const p = AC.personalNotice(org, u.id, intro, ev, fmt) as { count: number; body: string }; if (!p.count) return null;
    const mine = ev.filter(e => AC.nodeVisible(org, u.id, e.wbs)), pv = AC.previewNotification(org, { to: [u.id] }) as { skipped: Array<{ reason: string }> }, sk = pv.skipped[0];
    return { id: u.id, name: u.name || u.id, email: u.email || '', tasks: p.count, first: mine[0].id + ' ' + mine[0].name, message: p.body, off: !!sk, reason: sk ? sk.reason : '' };
  }).filter((r): r is NotifyRow => r !== null);
}

/** -> { ok, org, logged, skipped: [{name, reason}] } or { ok: false, error }. The first refusal of access.js (role, subject) stops the run; nothing is half-written to the caller's org. */
export function logNotices<O>(
  org: O,
  rows: NotifyRow[],
  { picked, subject, by }: { picked: Record<string, boolean>; subject: string; by: string },
): { ok: true; org: O; logged: number; skipped: Array<{ name: string; reason: string }> } | { ok: false; error: string } {
  const take = rows.filter(r => !r.off && picked[r.id]), skipped = rows.filter(r => r.off).map(r => ({ name: r.name, reason: r.reason || '' }));
  let o: O = org, logged = 0;
  for (const r of take) {
    const res = AC.sendNotifications(o, { send: [{ id: r.id, name: r.name, email: r.email }], skipped: [], subject, body: r.message }, { by, confirmed: true }) as { ok: boolean; org: O; sent: unknown[]; error?: string };
    if (!res.ok) return { ok: false, error: res.error || '' };
    o = res.org; logged += res.sent.length;
  }
  return { ok: true, org: o, logged, skipped };
}

/** the text of every ticked notice, as the Copy all button puts it on the clipboard */
export const noticesText = (rows: NotifyRow[], picked: Record<string, boolean>, subject: string): string =>
  rows.filter(r => !r.off && picked[r.id]).map(r => 'To: ' + r.name + ' <' + r.email + '>\nSubject: ' + subject + '\n\n' + r.message).join('\n\n----\n\n');

/** mode 'keep' | 'replace'; want = kinds ticked. -> { items: [{ kind, code, exists, rows, make }], create: [book], replaced: [code], lost: n norms that Replace empties, none: bool } */
export function bookPlan(
  project: unknown,
  books: Array<{ code: string; rows: unknown[] }> | unknown[] | null | undefined,
  { want = BOOK_KINDS, mode = 'keep' }: { want?: readonly StandardBookKind[] | string[]; mode?: 'keep' | 'replace' | string } = {},
): BookPlanResult {
  const bookList = (books || []) as Array<{ code: string; rows: unknown[] }>;
  const std = NB.standardBooks(project) as Array<{ kind: string; name: string }>;
  const have = (code: string): { code: string; rows: unknown[] } | null => bookList.find(b => b.code === code) || null;
  const items: BookPlanItem[] = BOOK_KINDS.map(kind => {
    const proto = std.find(b => b.kind === kind)!, code = BOOK_CODE[kind], old = have(code);
    return { kind, code, name: proto.name, exists: !!old, rows: old ? old.rows.length : 0, ticked: (want as readonly string[]).includes(kind) };
  });
  const todo = items.filter(i => i.ticked && (!i.exists || mode === 'replace'));
  return {
    items, todo: todo.map(i => i.code), existing: items.filter(i => i.exists).length,
    create: todo.map(i => NB.newBook({ code: i.code, name: i.name, kind: i.kind, organisation: 'Standard', rows: [] }) as { code: string; [key: string]: unknown }),
    lost: todo.filter(i => i.exists).reduce((n, i) => n + i.rows, 0), none: !todo.length,
  };
}
/** the books after Create: a replaced book goes, the new empty one takes its place */
export const applyBooks = <B = { code: string; [key: string]: unknown }>(books: B[] | null | undefined, plan: { todo: string[]; create?: unknown[] }): B[] =>
  [...(books || []).filter(b => !plan.todo.includes((b as { code?: string }).code || '')), ...((plan.create || []) as unknown as B[])];

/** the menu's view: how many people could get a notice (a user with a valid address who is not muted) */
export function menuState(api: { ext: (id: string) => { org?: { users: Array<{ notify?: boolean; email?: string }> } } | null | undefined }): { people: number } {
  const org = (api.ext('F74') || {}).org || null;
  return { people: org ? org.users.filter(u => u.notify !== false && AC.EMAIL_RE.test(u.email || '')).length : 0 };
}
