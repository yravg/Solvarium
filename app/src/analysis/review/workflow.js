// REV-01 review and sign-off workflow (window F200). Pure: no React, no DOM, no clock, no storage. The window keeps the book in
// project.ext.F200, so it is saved with the project version and travels with it.
//
// A review item is a document, a baseline or a schedule change that moves through named steps, each signed by a person, in revision
// cycles, with a revision history and an audit trail (the layout of the document control inspector the owner uses).
//
// Contract
//   book  = { seq, items: [item] }
//   item  = { id 'RV-0001', docNo, title, kind, discipline, type, originator, party, due (YYYY-MM-DD | null), createdBy, createdAt,
//             cycles: [cycle], audit: [{ at, by, text }] }
//   cycle = { rev 'A1', purpose, status 'open' | 'approved' | 'returned' | 'superseded', subject, note, submit, ret, steps: [step] }
//   step  = { track 'internal' | 'external', key, label, approve?, state 'todo' | 'done' | 'returned', by, at, note, hash }
//   subject = { kind 'file' | 'version' | 'proposal' | 'none', name, hash, ref }   hash binds every signature to what was looked at
//   Every action returns { ok: true, book, item } or { ok: false, error } and never changes its input.
// Rules
//   - Steps are signed in order: the internal track, then the external one. A signature needs a name.
//   - The person who signed the first step (the author) cannot sign a step marked approve.
//   - A return needs a reason; it closes the cycle as returned. Only a new revision goes on.
//   - When the last step is signed the cycle is approved and locked: it takes no more signatures and no return.
//   - If the subject's hash differs from the one earlier steps of the cycle were signed on, signing is refused until a new revision.
//   - Revisions: A1, A2 ... while a letter is not approved; the revision after an approved one starts the next letter (B1).
//   - The audit trail is append-only here: every action adds one line and none is removed.

export const KINDS = ['document', 'baseline', 'change'];
export const PURPOSES = ['IFR', 'IFA', 'IFC', 'IFI']; // issued for review / approval / construction / information

const S = (track, key, label, approve) => ({ track, key, label, ...(approve ? { approve: true } : {}) });
/** the steps of each kind: internal first, then the external party's (left out when the item has no external party) */
export const TEMPLATES = {
  document: [S('internal', 'draft', 'Draft'), S('internal', 'review', 'Reviewer check'), S('internal', 'lead', 'Lead check'), S('internal', 'approval', 'Approval', true), S('internal', 'issue', 'Issue'),
    S('external', 'submitted', 'Submitted in'), S('external', 'distributed', 'Distributed'), S('external', 'reviewer', 'Reviewer'), S('external', 'focal', 'Focal Point'), S('external', 'approver', 'Approver', true), S('external', 'transmittal', 'Transmittal')],
  baseline: [S('internal', 'prepared', 'Prepared'), S('internal', 'checked', 'Planning lead check'), S('internal', 'approval', 'Project controls approval', true), S('internal', 'issue', 'Issue'),
    S('external', 'submitted', 'Submitted in'), S('external', 'reviewer', 'Reviewer'), S('external', 'approver', 'Approver', true)],
  change: [S('internal', 'proposed', 'Proposed'), S('internal', 'impact', 'Impact check'), S('internal', 'approval', 'Approval', true),
    S('external', 'submitted', 'Submitted in'), S('external', 'approver', 'Approver', true)],
};

export const emptyBook = () => ({ seq: 0, items: [] });
const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const subjectOf = (s) => (s && s.kind && s.kind !== 'none' ? { kind: String(s.kind), name: clean(s.name), hash: clean(s.hash), ref: s.ref == null ? null : String(s.ref) } : { kind: 'none', name: '', hash: '', ref: null });
const stepsFor = (kind, external) => TEMPLATES[kind].filter(s => external || s.track === 'internal').map(s => ({ ...s, state: 'todo', by: '', at: '', note: '', hash: '' }));
const fail = (error) => ({ ok: false, error });
const put = (book, item) => ({ ok: true, item, book: { ...book, items: book.items.map(i => (i.id === item.id ? item : i)) } });
const find = (book, id) => (book && book.items || []).find(i => i.id === id);
const said = (item, at, by, text) => [...item.audit, { at, by, text }];

export const current = (item) => item.cycles[item.cycles.length - 1];
export const nextStep = (cycle) => (cycle.status === 'open' ? cycle.steps.find(s => s.state === 'todo') || null : null);
/** DRAFT (nothing signed yet), IN REVIEW, RETURNED or APPROVED: the pill of the current revision */
export function statusOf(item) {
  const c = current(item);
  if (c.status === 'approved') return 'APPROVED';
  if (c.status === 'returned') return 'RETURNED';
  return c.steps.some(s => s.state === 'done') ? 'IN REVIEW' : 'DRAFT';
}
/** whole days past the due date for an item that is not approved, else 0 (today and due: YYYY-MM-DD) */
export function overdueDays(item, today) {
  if (!item.due || statusOf(item) === 'APPROVED') return 0;
  const d = Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(item.due + 'T00:00:00Z')) / 86400000);
  return Number.isFinite(d) && d > 0 ? d : 0;
}
/** the next revision label: A1 -> A2 after a return, A2 -> B1 after an approval */
export function nextRev(rev, approved) {
  const m = /^([A-Z])(\d+)$/.exec(String(rev));
  if (!m) return 'A1';
  return approved ? String.fromCharCode(Math.min(90, m[1].charCodeAt(0) + 1)) + '1' : m[1] + (+m[2] + 1);
}

/** create(book, fields, by, at): a new item with revision A1 open. fields: { docNo, title, kind, discipline, type, originator, party, due, purpose, subject, note } */
export function create(book, f, by, at) {
  const b = book && Array.isArray(book.items) ? book : emptyBook();
  if (!clean(by)) return fail('Say who is creating the review.');
  if (!KINDS.includes(f && f.kind)) return fail('Pick what is reviewed: a document, a baseline or a schedule change.');
  if (!clean(f.title)) return fail('Give the review a title.');
  if (f.due && !/^\d{4}-\d{2}-\d{2}$/.test(f.due)) return fail('The due date must be a date.');
  const seq = b.seq + 1, id = 'RV-' + String(seq).padStart(4, '0'), docNo = clean(f.docNo) || id, party = clean(f.party);
  if (b.items.some(i => i.docNo === docNo)) return fail('Document number ' + docNo + ' is already in the register.');
  const purpose = PURPOSES.includes(f.purpose) ? f.purpose : 'IFR';
  const cycle = { rev: 'A1', purpose, status: 'open', subject: subjectOf(f.subject), note: clean(f.note), submit: at, ret: '', steps: stepsFor(f.kind, !!party) };
  const item = { id, docNo, title: clean(f.title), kind: f.kind, discipline: clean(f.discipline), type: clean(f.type), originator: clean(f.originator), party, due: f.due || null,
    createdBy: clean(by), createdAt: at, cycles: [cycle], audit: [{ at, by: clean(by), text: 'Created ' + docNo + ' · Rev A1 (' + purpose + ')' }] };
  return { ok: true, item, book: { seq, items: [...b.items, item] } };
}

/** sign(book, id, by, at, { note, hash }): the next open step, signed by `by`. hash: the subject's hash now (omit when there is none). */
export function sign(book, id, by, at, o = {}) {
  const item = find(book, id);
  if (!item) return fail('No such review.');
  const who = clean(by), c = current(item), step = nextStep(c);
  if (!who) return fail('Say who is signing.');
  if (c.status !== 'open') return fail(c.status === 'approved' ? 'Rev ' + c.rev + ' is approved and locked. Issue a new revision to change it.' : 'Rev ' + c.rev + ' was returned. Issue a new revision to go on.');
  const author = c.steps[0].by;
  if (step.approve && author && author === who) return fail(who + ' prepared this revision and cannot sign ' + step.label + '. Another person signs it.');
  const hash = clean(o.hash), signedOn = c.steps.find(s => s.state === 'done' && s.hash);
  if (signedOn && hash && signedOn.hash !== hash) return fail('The ' + (c.subject.kind === 'file' ? 'file' : 'subject') + ' changed after ' + signedOn.label + ' was signed. Issue a new revision so every signature is on the same content.');
  const steps = c.steps.map(s => (s === step ? { ...s, state: 'done', by: who, at, note: clean(o.note), hash } : s)), done = steps.every(s => s.state === 'done');
  const cycle = { ...c, steps, ...(done ? { status: 'approved', ret: at } : {}) };
  const next = { ...item, cycles: [...item.cycles.slice(0, -1), cycle], audit: said(item, at, who, step.label + ' signed — Rev ' + c.rev + (done ? ' · approved' : '')) };
  return put(book, next);
}

/** giveBack(book, id, by, at, reason): return the revision with comments; the cycle closes as returned */
export function giveBack(book, id, by, at, reason) {
  const item = find(book, id);
  if (!item) return fail('No such review.');
  const who = clean(by), why = clean(reason), c = current(item), step = nextStep(c);
  if (!who) return fail('Say who is returning it.');
  if (c.status !== 'open') return fail('Rev ' + c.rev + ' is ' + c.status + ' and cannot be returned.');
  if (!why) return fail('Give the reason for the return, so the author knows what to change.');
  const steps = c.steps.map(s => (s === step ? { ...s, state: 'returned', by: who, at, note: why } : s));
  const next = { ...item, cycles: [...item.cycles.slice(0, -1), { ...c, steps, status: 'returned', ret: at }], audit: said(item, at, who, 'Returned at ' + step.label + ' — Rev ' + c.rev + ': ' + why) };
  return put(book, next);
}

/** revise(book, id, by, at, { note, subject, purpose }): a new revision after a return or an approval; the note says what changed */
export function revise(book, id, by, at, o = {}) {
  const item = find(book, id);
  if (!item) return fail('No such review.');
  const who = clean(by), note = clean(o.note), c = current(item);
  if (!who) return fail('Say who is issuing the revision.');
  if (c.status === 'open') return fail('Rev ' + c.rev + ' is still in review. Sign or return it first.');
  if (!note) return fail('Say what changed in this revision.');
  const rev = nextRev(c.rev, c.status === 'approved'), purpose = PURPOSES.includes(o.purpose) ? o.purpose : c.purpose;
  const cycle = { rev, purpose, status: 'open', subject: o.subject ? subjectOf(o.subject) : c.subject, note, submit: at, ret: '', steps: stepsFor(item.kind, !!item.party) };
  // a returned revision is superseded by the new one; an approved revision stays approved in the history
  const before = item.cycles.map(x => (x.status === 'returned' ? { ...x, status: 'superseded' } : x));
  const next = { ...item, cycles: [...before, cycle], audit: said(item, at, who, 'Rev ' + rev + ' issued (' + purpose + '): ' + note) };
  return put(book, next);
}

/** remark(book, id, by, at, text): one more line in the audit trail (a server sign-off number, a file check); changes nothing else */
export function remark(book, id, by, at, text) {
  const item = find(book, id), line = clean(text);
  if (!item) return fail('No such review.');
  if (!clean(by) || !line) return fail('A remark needs a person and a text.');
  return put(book, { ...item, audit: said(item, at, clean(by), line) });
}

/** the revision history rows, newest first: { rev, purpose, note, submit, ret, days (submit to return, whole days), status, current } */
export function history(item) {
  const day = (iso) => (iso ? Date.parse(String(iso).slice(0, 10) + 'T00:00:00Z') : NaN);
  return item.cycles.map((c, i) => {
    const d = Math.round((day(c.ret) - day(c.submit)) / 86400000);
    return { rev: c.rev, purpose: c.purpose, note: c.note, submit: String(c.submit || '').slice(0, 10), ret: String(c.ret || '').slice(0, 10), days: Number.isFinite(d) ? d : null, status: c.status, current: i === item.cycles.length - 1 };
  }).reverse();
}

/** the approved revisions that name a saved version: [{ id, docNo, title, kind, rev, version, by, at }], for the version history */
export function approvedVersions(book) {
  const out = [];
  for (const item of (book && book.items) || []) for (const c of item.cycles) {
    if (c.status !== 'approved' || c.subject.kind !== 'version' || c.subject.ref == null) continue;
    const last = c.steps[c.steps.length - 1];
    out.push({ id: item.id, docNo: item.docNo, title: item.title, kind: item.kind, rev: c.rev, version: String(c.subject.ref), by: last.by, at: last.at });
  }
  return out;
}

/** register counts for the header: { total, draft, review, returned, approved, overdue } */
export function counts(book, today) {
  const n = { total: 0, draft: 0, review: 0, returned: 0, approved: 0, overdue: 0 };
  for (const i of (book && book.items) || []) {
    n.total++; n[{ DRAFT: 'draft', 'IN REVIEW': 'review', RETURNED: 'returned', APPROVED: 'approved' }[statusOf(i)]]++;
    if (overdueDays(i, today) > 0) n.overdue++;
  }
  return n;
}
