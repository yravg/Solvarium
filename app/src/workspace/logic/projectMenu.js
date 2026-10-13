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
import * as NB from './normBooks.js';

export const DAYS_MIN = 1, DAYS_MAX = 90, DAYS_DEFAULT = 14;
export const BOOK_KINDS = ['productivity', 'unitcost'];
const BOOK_CODE = { productivity: 'STD-PROD', unitcost: 'STD-COST' };

/** -> { ok: true, n } or { ok: false, error: 'range' | 'whole', typed } */
export function checkDays(v) {
  const s = String(v == null ? '' : v).trim(), n = Number(s);
  if (s === '' || !Number.isFinite(n) || !Number.isInteger(n)) return { ok: false, error: 'whole', typed: s };
  return n < DAYS_MIN || n > DAYS_MAX ? { ok: false, error: 'range', typed: s } : { ok: true, n };
}
export const defaultSubject = (days, name) => 'Your tasks for the next ' + days + ' days: ' + name;

/** o = { org, project, cpm, days, fmt, intro } -> [{ id, name, email, tasks, first, message, off, reason }]; people with no task in the period are not listed */
export function notifyRows({ org, project, cpm, days, fmt, intro = '' }) {
  if (!org || !cpm) return [];
  const day = project.dataDate | 0, ev = AC.periodEvents(project, cpm, day, day + days - 1, 'starts');
  return org.users.map(u => {
    const p = AC.personalNotice(org, u.id, intro, ev, fmt); if (!p.count) return null;
    const mine = ev.filter(e => AC.nodeVisible(org, u.id, e.wbs)), pv = AC.previewNotification(org, { to: [u.id] }), sk = pv.skipped[0];
    return { id: u.id, name: u.name, email: u.email || '', tasks: p.count, first: mine[0].id + ' ' + mine[0].name, message: p.body, off: !!sk, reason: sk ? sk.reason : '' };
  }).filter(Boolean);
}

/** -> { ok, org, logged, skipped: [{name, reason}] } or { ok: false, error }. The first refusal of access.js (role, subject) stops the run; nothing is half-written to the caller's org. */
export function logNotices(org, rows, { picked, subject, by }) {
  const take = rows.filter(r => !r.off && picked[r.id]), skipped = rows.filter(r => r.off).map(r => ({ name: r.name, reason: r.reason }));
  let o = org, logged = 0;
  for (const r of take) {
    const res = AC.sendNotifications(o, { send: [{ id: r.id, name: r.name, email: r.email }], skipped: [], subject, body: r.message }, { by, confirmed: true });
    if (!res.ok) return { ok: false, error: res.error };
    o = res.org; logged += res.sent.length;
  }
  return { ok: true, org: o, logged, skipped };
}

/** the text of every ticked notice, as the Copy all button puts it on the clipboard */
export const noticesText = (rows, picked, subject) => rows.filter(r => !r.off && picked[r.id]).map(r => 'To: ' + r.name + ' <' + r.email + '>\nSubject: ' + subject + '\n\n' + r.message).join('\n\n----\n\n');

/** mode 'keep' | 'replace'; want = kinds ticked. -> { items: [{ kind, code, exists, rows, make }], create: [book], replaced: [code], lost: n norms that Replace empties, none: bool } */
export function bookPlan(project, books, { want = BOOK_KINDS, mode = 'keep' } = {}) {
  const std = NB.standardBooks(project), have = (code) => (books || []).find(b => b.code === code) || null;
  const items = BOOK_KINDS.map(kind => {
    const proto = std.find(b => b.kind === kind), code = BOOK_CODE[kind], old = have(code);
    return { kind, code, name: proto.name, exists: !!old, rows: old ? old.rows.length : 0, ticked: want.includes(kind) };
  });
  const todo = items.filter(i => i.ticked && (!i.exists || mode === 'replace'));
  return {
    items, todo: todo.map(i => i.code), existing: items.filter(i => i.exists).length,
    create: todo.map(i => NB.newBook({ code: i.code, name: i.name, kind: i.kind, organisation: 'Standard', rows: [] })),
    lost: todo.filter(i => i.exists).reduce((n, i) => n + i.rows, 0), none: !todo.length,
  };
}
/** the books after Create: a replaced book goes, the new empty one takes its place */
export const applyBooks = (books, plan) => [...(books || []).filter(b => !plan.todo.includes(b.code)), ...plan.create];

/** the menu's view: how many people could get a notice (a user with a valid address who is not muted) */
export function menuState(api) {
  const org = (api.ext('F74') || {}).org || null;
  return { people: org ? org.users.filter(u => u.notify !== false && AC.EMAIL_RE.test(u.email || '')).length : 0 };
}
