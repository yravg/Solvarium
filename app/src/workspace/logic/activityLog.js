// F160 Activity log (XLG-235, board 25): every add-in write and edit in one trail, newest first, read from the records the app already keeps. Pure.
//   steps      the undo timeline (app.histRows(): { index, label, kind, at, user, applied }), the only rows that can be undone (app.undoTo(index))
//   audit      the audit log of this schedule (projects/auditLog.js list): 'edit' rows carry the field changes of a step (joined by time + label;
//              an edit of an earlier session has no live step, so it shows without Undo), 'export' rows every saved file (util/download.js),
//              'import' / 'save' / 'undo' / 'redo' rows the rest
//   scenarios  app.scenarios ({ name, createdAt, creator, prompt? }); me = the user a scenario of 'user' is credited to
// row = { id, at, user, kind, text, before, after, artefact, changes, undo (step index or null) }
// kind  = 'edit' | 'push' | 'save' | 'scenario' | 'import' | 'report'
import { csvCell } from '../../util/csv.js';

export const KINDS = ['edit', 'push', 'save', 'scenario', 'import', 'report'];
const REPORT = /^(DOCX|PDF|PPTX)$/;
const msOf = (at) => (typeof at === 'number' ? at : Date.parse(at));
const stepKind = (label, kind) => (/\b(push|ripple)/i.test(label) ? 'push' : kind === 'import' ? 'import' : 'edit');
const summary = (changes, side) => (changes && changes.length ? changes[0].obj + ' ' + changes[0].field + ': ' + changes[0][side] + (changes.length > 1 ? ' (+' + (changes.length - 1) + ')' : '') : '');

export function activityRows({ steps = [], audit = [], scenarios = [], me = '' } = {}) {
  const edits = new Map(), out = [];
  for (const r of audit) if (r && r.action === 'edit') edits.set(msOf(r.at) + '|' + r.text, r);
  const live = new Set();
  for (const s of steps) {
    const key = s.at + '|' + s.label, a = edits.get(key), changes = (a && a.changes) || [];
    live.add(key);
    out.push({ id: 's' + s.id, at: s.at, user: s.user || '', kind: stepKind(s.label, s.kind), text: s.label, before: summary(changes, 'before'), after: summary(changes, 'after'), artefact: '', changes, undo: s.applied ? s.index : null });
  }
  for (const r of audit) {
    if (!r) continue;
    const at = msOf(r.at), base = { id: 'a' + (r.seq ?? at), at, user: r.user || '', before: '', after: '', artefact: '', changes: [], undo: null };
    if (r.action === 'edit' && !live.has(at + '|' + r.text)) out.push({ ...base, kind: stepKind(r.text || '', r.kind), text: r.text || '', changes: r.changes || [], before: summary(r.changes, 'before'), after: summary(r.changes, 'after') });
    else if (r.action === 'export') out.push({ ...base, kind: REPORT.test(r.message || '') ? 'report' : 'save', text: r.subject || '', artefact: r.subject || '' });
    else if (r.action === 'import' || r.action === 'save') out.push({ ...base, kind: r.action, text: [r.subject, r.message].filter(Boolean).join(' · '), artefact: r.subject || '' });
    else if (r.action === 'undo' || r.action === 'redo') out.push({ ...base, kind: 'edit', text: (r.action === 'undo' ? 'Undo' : 'Redo') + ' · ' + (r.text || '') });
  }
  for (const s of scenarios) if (s && s.createdAt) out.push({ id: 'c' + (s.id || s.name), at: msOf(s.createdAt), user: s.creator === 'agent' ? 'Solvarium' : s.user || me, kind: 'scenario', text: s.prompt || s.name, before: '', after: '', artefact: s.name, changes: [], undo: null });
  return out.filter(r => Number.isFinite(r.at)).sort((a, b) => b.at - a.at);
}

/** rows of one user and / or kind ('' = every) */
export const filterRows = (rows, { who = '', kind = '' } = {}) => rows.filter(r => (!who || r.user === who) && (!kind || r.kind === kind));

/** { who: Map user -> n, kind: Map kind -> n } over the rows */
export function counts(rows) {
  const who = new Map(), kind = new Map();
  for (const r of rows) { who.set(r.user, (who.get(r.user) || 0) + 1); kind.set(r.kind, (kind.get(r.kind) || 0) + 1); }
  return { who, kind };
}

/** how many undoable steps come after this one (the confirm of Undo to here counts them); cursor = app.histInfo().cursor */
export const laterSteps = (row, cursor) => (row && row.undo != null ? Math.max(0, cursor - row.undo - 1) : 0);

export function logCsv(rows) {
  const head = ['time', 'user', 'kind', 'event', 'before', 'after', 'artefact'];
  return '﻿' + [head, ...rows.map(r => [new Date(r.at).toISOString(), r.user, r.kind, r.text, r.before, r.after, r.artefact])].map(l => l.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
