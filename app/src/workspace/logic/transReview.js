// A-03 F50 "Review translations": the human review of the machine-drafted ws.* strings of the ten draft locales. Pure: no React, no DOM, no storage.
// A decision per key is { s: 'accepted' | 'edited' | 'flagged', text? (edited), was? (the machine text an edit replaced), note? (flagged) }; no decision = Draft.
// Decisions never change the running UI: they are kept per user (F50 pref) and exported as JSON for a developer to merge into the locale file, because the
// locale tables and the REVIEWED list (i18n/index.js) are shipped source, not stored data.
// ASSUMED: the review scope is the ws.* keys of the locale table (the keys the draft tables add for the feature windows); decisions persist as a per-locale JSON in
//   the F50 per-user pref; the viewer role reads, planner and admin review; a text over 130 % of the English length (from 12 characters) warns but may be accepted.
import { LOCALES, REVIEWED } from '../../i18n/index.js';

export const SCOPE = 'ws.';
export const LONG_RATIO = 1.3, LONG_FROM = 12;
export const STATES = ['draft', 'accepted', 'edited', 'flagged'];
export const reviewLocales = () => LOCALES.filter(l => !REVIEWED.includes(l.code));
export const groupOf = (key) => key.split('.').slice(0, 2).join('.');

/** The {name} slots of a string, sorted and unique. */
export const slots = (s) => [...new Set(String(s == null ? '' : s).match(/\{\w+\}/g) || [])].sort();

/** A text against its English source: missing / extra slots (an error: Accept stays off) and a length warning (display only). */
export function checkText(src, text) {
  const a = slots(src), b = slots(text), missing = a.filter(x => !b.includes(x)), extra = b.filter(x => !a.includes(x));
  const s = String(src || ''), x = String(text || '');
  return { ok: !missing.length && !extra.length && x.trim() !== '', missing, extra, empty: x.trim() === '', long: s.length >= LONG_FROM && x.length > s.length * LONG_RATIO };
}

/** The rows of one locale: key, group, English, the text now (the edit when there is one), the state, the decision and the check of the text now. */
export function reviewRows(code, tables, decisions = {}) {
  const en = tables.en || {}, tb = tables[code];
  if (!tb) return null;
  return Object.keys(tb).filter(k => k.startsWith(SCOPE)).sort().map(key => {
    const d = decisions[key] || null, machine = tb[key], text = d && d.s === 'edited' ? d.text : machine;
    return { key, group: groupOf(key), src: en[key] == null ? '' : String(en[key]), machine, text, state: d ? d.s : 'draft', dec: d, check: checkText(en[key], text) };
  });
}

export function tally(rows) {
  const n = { draft: 0, accepted: 0, edited: 0, flagged: 0, total: rows.length };
  rows.forEach(r => { n[r.state]++; });
  n.done = n.accepted + n.edited;
  n.left = n.draft + n.flagged;
  return n;
}

/** Whether the locale may be marked reviewed: only when no Draft or Flagged string is left. */
export function signOff(rows) {
  const n = tally(rows);
  return { ok: n.total > 0 && n.left === 0, left: n.left, draft: n.draft, flagged: n.flagged };
}

/** Rows to show: view = 'open' (Draft and flagged) | 'all' | 'edited'; group = a groupOf value or ''; q = a search over key, English and the text. */
export function filterRows(rows, { view = 'open', group = '', q = '' } = {}) {
  const s = String(q || '').trim().toLowerCase();
  return rows.filter(r => (view === 'all' || (view === 'edited' ? r.state === 'edited' : r.state === 'draft' || r.state === 'flagged'))
    && (!group || r.group === group) && (!s || (r.key + '\n' + r.src + '\n' + r.text).toLowerCase().includes(s)));
}

export const groupsOf = (rows) => [...new Set(rows.map(r => r.group))].sort();

/** The new decisions of one locale after one action: op 'accept' | 'edit' (arg = text) | 'flag' (arg = note) | 'undo'. Refuses an accept or edit that breaks a slot. */
export function decide(decisions, row, op, arg) {
  const n = { ...decisions };
  if (op === 'undo') { delete n[row.key]; return n; }
  if (op === 'flag') { n[row.key] = { s: 'flagged', note: String(arg || '').trim() }; return n; }
  if (op === 'accept') { if (!row.check.ok) return decisions; n[row.key] = { s: 'accepted' }; return n; }
  if (op === 'edit') {
    const text = String(arg == null ? '' : arg);
    if (!checkText(row.src, text).ok) return decisions;
    if (text === row.machine) { n[row.key] = { s: 'accepted' }; return n; }   // an edit back to the machine text is an acceptance
    n[row.key] = { s: 'edited', text, was: row.machine };
    return n;
  }
  return decisions;
}

/** Accept every key of the list that may be accepted; returns { decisions, accepted, skipped }. */
export function acceptMany(decisions, rows) {
  const n = { ...decisions }; let accepted = 0, skipped = 0;
  rows.forEach(r => { if (r.state !== 'accepted' && r.state !== 'edited' && r.check.ok) { n[r.key] = { s: 'accepted' }; accepted++; } else if (r.state !== 'accepted' && r.state !== 'edited') skipped++; });
  return { decisions: n, accepted, skipped };
}

/** Locales whose sign-off holds now: marked reviewed and still no Draft or Flagged string (an undo reopens the review). */
export function signedCodes(tables, review, signed) {
  return (signed || []).filter(c => { const r = reviewRows(c, tables, (review || {})[c]); return r && signOff(r).ok; });
}

/** The JSON a developer merges into the locale file: only decided keys, edited ones with their text. */
export function exportDecisions(code, rows, signed) {
  const decisions = {};
  rows.forEach(r => { if (r.dec) decisions[r.key] = r.dec.s === 'edited' ? { status: 'edited', text: r.dec.text, was: r.dec.was } : r.dec.s === 'flagged' ? { status: 'flagged', note: r.dec.note || '' } : { status: 'accepted' }; });
  const n = tally(rows);
  return { format: 'schedmate-translation-review', version: 1, locale: code, scope: SCOPE + '*', reviewed: !!signed, counts: { accepted: n.accepted, edited: n.edited, draft: n.draft, flagged: n.flagged, total: n.total }, decisions };
}
