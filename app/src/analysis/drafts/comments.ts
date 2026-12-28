// WF-T12 client review comments (UPDATE-15, PLAN-19): read a comment register handed to the chat (a sheet with a comment column, or a
// letter / PDF with numbered comments) and map each comment to the activities of the open schedule it names. Pure: no DOM, no storage.
//
// Contract: readComments(ref) -> { file, sheet, rows: [{ no, text, actText, action }] } | null
//   ref = chat reference (workspace/logic/chatRefs.js): { name, sheets: [{ name, rows }] } or a document { name, kind: 'document', text }
//   sheet: the header row holds a comment column (comment / remark / observation / finding); optional columns: number, activity, required
//   action. document: lines that start with a comment number ("1.", "2)", "C-03:", "Comment 4:"); a line without a number continues the comment.
//   null when no comment is found (the file is not a comment register).
// Contract: mapComments(rows, project) -> [{ ...row, acts: [{ id, name }] }]   activities by id or full name (agent/delayEvents.js namedActs)
//   in the activity column first, else in the comment text
// Contract: COMMENT_ASK  the chat wording that asks to answer / respond to / address review comments
import { namedActs } from '../../agent/namedActs.ts';

export interface CommentSheetRef {
  name: string;
  rows?: unknown[][];
  grid?: unknown[][];
}

export interface CommentSourceRef {
  name: string;
  kind?: string;
  text?: string;
  sheets?: CommentSheetRef[];
}

export interface ParsedCommentRow {
  no: string;
  text: string;
  actText: string;
  action: string;
}

export interface ReadCommentsResult {
  file: string;
  sheet: string | null;
  rows: ParsedCommentRow[];
}

export interface MappedCommentActivity {
  id: string;
  name: string;
}

export interface MappedCommentRow extends ParsedCommentRow {
  acts: MappedCommentActivity[];
}

export const COMMENT_ASK = /\b(?:answer|respond(?:\s+to)?|reply\s+to|address|close\s+out|resolve)\b[^.?!]{0,40}\bcomments?\b|\bcomments?\b[^.?!]{0,30}\b(?:response|reply|answers?)\b|\bresponse\s+(?:sheet|table|matrix)\b|\bjawab\w*\b[^.?!]{0,30}\bkomentar\b/i;
const COMMENT_HEAD = /\b(?:comments?|remarks?|observations?|findings?|review\s+notes?)\b/i;
const NO_HEAD = /^(?:no\.?|#|item|s\/?n|ref(?:erence)?|comment\s*(?:no\.?|id|#|ref))$/i;
const ACT_HEAD = /\b(?:activity|activities|act\.?\s*id|task|wbs)\b/i;
const ACTION_HEAD = /\b(?:required\s+action|action\s+required|action|requirement)\b/i;
const cellsOf = (r: unknown): string[] => Array.from((r || []) as ArrayLike<unknown>, c => (c == null ? '' : typeof c === 'object' && 'v' in (c as Record<string, unknown>) ? String((c as { v?: unknown }).v ?? '') : String(c)).trim());

function fromSheet(ref: CommentSourceRef, s: CommentSheetRef): ReadCommentsResult | null {
  const rows = (s.rows || s.grid || []).map(cellsOf);
  const h = rows.findIndex(r => r.filter(Boolean).length >= 2 && r.some(c => COMMENT_HEAD.test(c) && !NO_HEAD.test(c))); // a header row, not a title line above it
  if (h < 0) return null;
  const head = rows[h];
  const col = (re: RegExp, not = -1): number => head.findIndex((c, i) => i !== not && re.test(c));
  const cText = head.findIndex(c => COMMENT_HEAD.test(c) && !NO_HEAD.test(c) && !ACT_HEAD.test(c));
  const cNo = col(NO_HEAD, cText), cAct = col(ACT_HEAD, cText), cAction = col(ACTION_HEAD, cText);
  if (cText < 0) return null;
  const out: ParsedCommentRow[] = [];
  rows.slice(h + 1).forEach((r, i) => {
    const text = r[cText] || '';
    if (!text) return;
    out.push({ no: (cNo >= 0 && r[cNo]) || String(i + 1), text, actText: cAct >= 0 ? r[cAct] || '' : '', action: cAction >= 0 ? r[cAction] || '' : '' });
  });
  return out.length ? { file: ref.name, sheet: s.name, rows: out } : null;
}

const NUMBERED = /^\s*(?:comment\s*)?(?:no\.?\s*)?([A-Z]{0,3}-?\d{1,3})\s*[.):\-–]\s+(.+)$/i;
function fromText(ref: CommentSourceRef): ReadCommentsResult | null {
  const out: ParsedCommentRow[] = [];
  for (const line of String(ref.text || '').split(/\r?\n/)) {
    const m = NUMBERED.exec(line);
    if (m) out.push({ no: m[1], text: m[2].trim(), actText: '', action: '' });
    else if (out.length && line.trim() && !/^\s*(?:yours|regards|sincerely)\b/i.test(line)) out[out.length - 1].text += ' ' + line.trim();
  }
  return out.length ? { file: ref.name, sheet: null, rows: out } : null;
}

export function readComments(ref: CommentSourceRef | null | undefined): ReadCommentsResult | null {
  if (!ref) return null;
  if (ref.kind === 'document') return fromText(ref);
  for (const s of ref.sheets || []) { const r = fromSheet(ref, s); if (r) return r; }
  return null;
}

export function mapComments(rows: ParsedCommentRow[] | null | undefined, project: unknown): MappedCommentRow[] {
  return (rows || []).map(r => {
    const named = (r.actText && namedActs(r.actText, project as Parameters<typeof namedActs>[1])) || [];
    const acts = (named.length ? named : namedActs(r.text, project as Parameters<typeof namedActs>[1])).map(a => ({ id: String(a.id ?? ''), name: String(a.name || a.id || '') }));
    return { ...r, acts };
  });
}
