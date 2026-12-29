export interface MentionRange {
  start: number;
  end: number;
  query: string;
}

export interface PickEntry {
  name: string;
  dir?: boolean;
}

export interface PickListItem {
  name: string;
  dir: boolean;
  path: string;
}

export interface ChatFileAttachment {
  kind: 'file';
  name: string;
  size: number;
  type: string;
  data: string;
}

export interface ChatPathAttachment {
  kind: 'path';
  name: string;
  path: string;
}

export type ChatAttachment = ChatFileAttachment | ChatPathAttachment;

export const MENTION = { count: 5, bytes: 2 * 1024 * 1024, list: 8 }; // Home chat @mentions and attached files (Clausarium 9b446c97); server: server/chat/attach.mjs
export const TEXT_ACCEPT: readonly string[] = ['.txt', '.md', '.log', '.tsv', '.yaml', '.yml', '.html', '.htm', '.ini', '.sql']; // Text files the attach button takes on top of the import list (homeDrop ACCEPT): sent with the message, read by the server.

const SEP = /[\\/]/;
const sepOf = (dir: string): string => (dir.includes('\\') && !dir.includes('/') ? '\\' : '/');
export const baseName = (p: unknown): string => String(p).split(SEP).filter(Boolean).pop() || String(p);

export function mentionAt(text: unknown, caret: number): MentionRange | null { // The @ word the caret is in: { start, end, query } or null. The @ starts a word (an e-mail is not a mention).
  const before = String(text).slice(0, caret);
  const at = before.lastIndexOf('@');
  if (at < 0 || (at > 0 && !/\s/.test(before[at - 1]))) return null;
  const query = before.slice(at + 1);
  if (/\s/.test(query)) return null;
  return { start: at, end: caret, query };
}

export function insertMention(text: string, at: { start?: number; end?: number; [k: string]: any }, path: string, isDir?: boolean): { text: string; caret: number } { // The text with the picked path in place of the @ word; a path with spaces is quoted; a folder stays open for the next part.
  const p = isDir ? path.replace(/[\\/]+$/, '') + sepOf(path) : path;
  const tok = '@' + (/\s/.test(p) ? '"' + p + '"' : p) + (isDir ? '' : ' ');
  const start = Number(at.start ?? 0), end = Number(at.end ?? start);
  const out = text.slice(0, start) + tok + text.slice(end);
  return { text: out, caret: start + tok.length };
}

export function mentionsIn(text: unknown): string[] { // The paths mentioned in a message, once each: @/abs/path, @"path with spaces", @C:\path, @sub/file. A plain @name is not a path.
  const out: string[] = [];
  for (const m of String(text).matchAll(/(^|\s)@(?:"([^"]+)"|(\S+))/g)) {
    const p = (m[2] || m[3] || '').replace(/[.,;:)]+$/, '');
    if (SEP.test(p) && !out.includes(p)) out.push(p);
  }
  return out;
}

export function listTarget(query: unknown): { dir: string | null; filter: string } { // What to list for a query: a typed path lists its folder, filtered by the last part; a bare word searches the granted folders.
  const q = String(query), i = Math.max(q.lastIndexOf('/'), q.lastIndexOf('\\'));
  if (i < 0) return { dir: null, filter: q };
  return { dir: q.slice(0, i) || q.slice(0, 1), filter: q.slice(i + 1) };
}

export function pickList(entries: readonly any[] | null | undefined, dir: string, filter: unknown, max: number = MENTION.list): PickListItem[] { // The picker rows from one folder listing ({ name, dir }): names containing the filter, folders first, then names that start with it.
  const f = String(filter).toLowerCase(), sep = sepOf(dir), base = dir.replace(/[\\/]+$/, '');
  const rank = (e: PickEntry): number => (e.dir ? 0 : 2) + (e.name.toLowerCase().startsWith(f) ? 0 : 1);
  return (entries || []).filter((e): e is PickEntry => Boolean(e && e.name && String(e.name).toLowerCase().includes(f)))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)).slice(0, max)
    .map(e => ({ name: e.name, dir: !!e.dir, path: base + sep + e.name }));
}

const extOf = (name: string): string => { const i = name.lastIndexOf('.'); return i > 0 ? name.slice(i).toLowerCase() : ''; };
export function splitPicked<T extends { name: string }>(files: T[] | null | undefined, accept: readonly string[]): { local: T[]; server: T[] } { // Picked files split: the import path's extensions (schedules, references, photos: state/io.js importPicked) and the rest, sent with the message.
  const local: T[] = [], server: T[] = [];
  for (const f of files || []) (accept.includes(extOf(f.name)) ? local : server).push(f);
  return { local, server };
}

export const SNIFFED: readonly string[] = ['.txt']; // a picked .txt is a schedule only when its content says so (HOM-021 PSPLIB); any other .txt rides with the message
export const isPsplib = (head: unknown): boolean => /jobs \(incl\. supersource\/sink|PRECEDENCE RELATIONS|file with basedata\s*:/.test(String(head || '').slice(0, 4096)); // PSPLIB markers in the first 4 KB
export const mayRide = (files: Array<{ name: string }> | null | undefined, accept: readonly string[]): boolean => splitPicked(files, accept.filter(e => !SNIFFED.includes(e))).server.length > 0; // sync (a drop must preventDefault now): a .txt might still be a chip
export async function splitSniffed<T extends { name: string; slice: (start: number, end: number) => { text: () => Promise<string> } }>(files: T[] | null | undefined, accept: readonly string[]): Promise<{ local: T[]; server: T[] }> { // splitPicked, then each sniffed extension by its first 4 KB: PSPLIB -> import path, else with the message
  const { local, server } = splitPicked(files, accept), keep: T[] = [];
  for (const f of local) {
    if (!SNIFFED.includes(extOf(f.name))) { keep.push(f); continue; }
    let head = ''; try { head = await f.slice(0, 4096).text(); } catch { head = ''; }
    (isPsplib(head) ? keep : server).push(f);
  }
  return { local: keep, server };
}

export function checkAdd(list: unknown[] | null | undefined, file: { size?: number } | null | undefined): 'too_many' | 'too_large' | null { // Why a file cannot join the message: 'too_many' (5 already), 'too_large' (over 2 MB) or null.
  if ((list || []).length >= MENTION.count) return 'too_many';
  if (Number(file && file.size) > MENTION.bytes) return 'too_large';
  return null;
}

export function attachmentsFor({ files = [], mentions = [] }: { files?: Array<{ name: string; size: number; type?: string; data: string }>; mentions?: string[] }): ChatAttachment[] { // The request's attachments: the attached files first, then the mentioned paths, at most 5 in all.
  return [
    ...files.map((f): ChatFileAttachment => ({ kind: 'file', name: f.name, size: f.size, type: f.type || '', data: f.data })),
    ...mentions.map((p): ChatPathAttachment => ({ kind: 'path', name: baseName(p), path: p })),
  ].slice(0, MENTION.count);
}

export function b64(bytes: Uint8Array): string { // Base64 of bytes (a Uint8Array), in chunks so a 2 MB file does not overflow the call stack.
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
  return btoa(s);
}

export function cliDirs(paths: string[] | null | undefined): string[] { // The folders a local CLI must be allowed to read (its --add-dir list) for the mentioned paths, once each.
  const out: string[] = [];
  for (const p of paths || []) {
    const i = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
    const d = i > 0 ? p.slice(0, i) : p.slice(0, 1);
    if (!out.includes(d)) out.push(d);
  }
  return out;
}
