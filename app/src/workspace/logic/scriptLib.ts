// Script editor and library logic (F71: SP-15-01, SP-15-02, SP-15-08, SP-15-09, SP-15-10, SP-15-11, SP-15-12, SP-AA-08, SP-18-33) and the agent proposal as a script
// (F35: SP-15-15). Pure: the windows call these and keep the results in ext.F71 (project scripts) or the user's preferences (user scripts).
//
//   diagnose(text, { macros, readFile })      -> [{ line, severity: 'error' | 'warning', message, command? }]   the editor's line-linked errors
//   completions(text, offset)                  -> [{ label, kind: 'command' | 'key', detail }]                    at a statement start: commands; inside ( ): the keys of that command
//   statementAt(text, offset)                  -> { name, startOffset, argIndex } | null
//   newScript / upsert / remove / recordRun    the library (name, owner, scope 'user' | 'project', last run, last exit)
//   visibleScripts(project, user, scope)       project scripts + the user's own
//   recorderLine(kind, args)                   one script line for an edit the user made (Record toggle), or null when the edit has no command
//   proposalToScript(proposal)                 -> { text, count, skipped: [{ field, activityId }] }  Copy as script: running it equals Accept
//   runBatch(steps, runStep, { notify })       -> { steps: [{ name, exit, log, ms }], exit, notification | null }  nightly / monthly runs with a per-step log and a failure notice
import { parseScript, scriptText } from './cmdScript.ts';
import { entryOf, registry, checkArgs } from './cmdRegistry.js';

export interface ScriptDiagnostic {
  line: number;
  severity: 'error' | 'warning';
  message: string;
  command?: string;
}

export interface ScriptCompletion {
  label: string;
  kind: 'command' | 'key';
  detail: string;
  desc?: string;
  effect?: string;
  status?: string;
}

export interface ScriptRecord {
  id: string;
  name: string;
  text: string;
  owner: string;
  scope: 'user' | 'project';
  lastRun: string | null;
  lastExit: number | null;
  created: string;
}

// ---------------------------------------------------------------- the editor
export function diagnose(text: string, o: { macros?: any; readFile?: any } = {}): ScriptDiagnostic[] {
  const out: ScriptDiagnostic[] = [], p: any = parseScript(text, { file: 'script', macros: o.macros, readFile: o.readFile });
  for (const e of p.errors) out.push({ line: e.line, severity: 'error', message: e.message });
  for (const w of p.warnings) out.push({ line: w.line, severity: 'warning', message: w.message });
  for (const st of p.statements) {
    const e: any = entryOf(st.name);
    if (!e) { out.push({ line: st.line, severity: 'error', message: st.name + ' is not a command of the catalogue', command: st.name }); continue; }
    if (e.status === 'unsupported') out.push({ line: st.line, severity: 'warning', message: st.name + ' is not supported here: the run stops with exit 2 (or skips it with --skip-unsupported)', command: st.name });
    else if (e.status === 'stub') out.push({ line: st.line, severity: 'warning', message: st.name + ' runs a shortened version: ' + e.statusNote, command: st.name });
    const c: any = checkArgs(e, st);
    for (const m of c.errors) out.push({ line: st.line, severity: 'error', message: st.name + ': ' + m, command: st.name });
    for (const m of c.warnings) out.push({ line: st.line, severity: 'warning', message: st.name + ': ' + m, command: st.name });
  }
  return out.sort((a, b) => a.line - b.line);
}

/** the statement the cursor is in: text since the last ';' outside quotes. { name, args (text of the brackets so far), argIndex, start } */
export function statementAt(text: string, offset: number): { name: string; typing: boolean; args: string; argIndex: number; start: number } {
  const src = String(text).slice(0, offset); let start = 0, q = false, lineComment = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\n') lineComment = false;
    else if (!q && c === '/' && src[i + 1] === '/' && (i === 0 || /\s/.test(src[i - 1]))) lineComment = true;
    else if (!lineComment) { if (c === '"') q = !q; else if (!q && c === ';') start = i + 1; }
  }
  const body = src.slice(start), m = /^\s*([A-Za-z][A-Za-z0-9_]*)?/.exec(body);
  const open = body.indexOf('(');
  return { name: m && m[1] ? m[1].toUpperCase() : '', typing: open < 0, args: open < 0 ? '' : body.slice(open + 1), argIndex: open < 0 ? 0 : (body.slice(open + 1).match(/,/g) || []).length, start };
}

export function completions(text: unknown, offset: number, limit = 12): ScriptCompletion[] {
  const st = statementAt(String(text ?? ''), offset);
  if (st.typing) {
    const p = (/^\s*([A-Za-z][A-Za-z0-9_]*)?$/.exec(String(text).slice(st.start, offset)) || [])[1] || '';
    if (!p) return [];
    const up = p.toUpperCase();
    return registry().filter((e: any) => e.overload === 1 && e.name.startsWith(up)).slice(0, limit).map((e: any) => ({ label: e.name, kind: 'command' as const, detail: e.name + ' (' + e.signature + ')' + (e.status === 'unsupported' ? '  (not supported)' : ''), desc: e.description, effect: e.effect, status: e.status }));
  }
  const e: any = entryOf(st.name); if (!e) return [];
  const cur = (st.args.split(',').pop() || '').trim(), used = new Set([...st.args.matchAll(/([A-Za-z][A-Za-z0-9_]+)\s*:/g)].map(m => m[1].toUpperCase()));
  if (/:/.test(cur)) return [];
  const keys: string[] = (e.params || []).filter((x: any) => x.key).map((x: any) => x.name.toUpperCase());
  return keys.filter(k => k.startsWith(cur.toUpperCase()) && !used.has(k)).slice(0, limit).map(k => ({ label: k, kind: 'key' as const, detail: e.name + ' key' }));
}

/** syntax highlighting: one array of spans { c: 'k' command | 'c' comment | 's' string | 'm' macro / #include | '' plain, x } per line; the spans join back into the line */
export function highlightLines(text: unknown): Array<Array<{ c: string; x: string }>> {
  let atStart = true;
  return String(text).split('\n').map(line => {
    if (/^\s*#/.test(line)) return [{ c: 'm', x: line }];
    const out: Array<{ c: string; x: string }> = []; let plain = '';
    const flush = () => { if (plain) { out.push({ c: '', x: plain }); plain = ''; } };
    for (let i = 0; i < line.length;) {
      const ch = line[i];
      if (ch === '/' && line[i + 1] === '/' && (i === 0 || /\s/.test(line[i - 1]))) { flush(); out.push({ c: 'c', x: line.slice(i) }); i = line.length; }
      else if (ch === '"') { flush(); const j = line.indexOf('"', i + 1), e = j < 0 ? line.length : j + 1; out.push({ c: 's', x: line.slice(i, e) }); i = e; }
      else if (ch === '<' && line[i + 1] === '<' && line.indexOf('>>', i + 2) > 0) { flush(); const e = line.indexOf('>>', i + 2) + 2; out.push({ c: 'm', x: line.slice(i, e) }); i = e; }
      else if (atStart && /[A-Za-z]/.test(ch)) { flush(); const m = /^[A-Za-z0-9_]+/.exec(line.slice(i))![0]; out.push({ c: 'k', x: m }); i += m.length; atStart = false; }
      else { if (ch === ';') atStart = true; else if (!/\s/.test(ch)) atStart = false; plain += ch; i++; }
    }
    flush(); return out;
  });
}

// ---------------------------------------------------------------- the library
const slug = (s: unknown): string => String(s || 'script').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'script';
/** { id, name, text, owner, scope: 'user' | 'project', lastRun: iso | null, lastExit: 0 | 1 | 2 | null } */
export function newScript(name: string, text: string, owner?: string, scope: 'user' | 'project' | string = 'user', now = Date.now()): ScriptRecord {
  return { id: slug(name) + '-' + now.toString(36), name: String(name), text: String(text), owner: String(owner || 'me'), scope: scope === 'project' ? 'project' : 'user', lastRun: null, lastExit: null, created: new Date(now).toISOString() };
}
export const upsert = <T extends { id: string }>(list: T[], s: T): T[] => (list.some(x => x.id === s.id) ? list.map(x => (x.id === s.id ? { ...x, ...s } : x)) : [...list, s]);
export const remove = <T extends { id: string }>(list: T[], id: string): T[] => list.filter(x => x.id !== id);
export const recordRun = <T extends { id: string }>(list: T[], id: string, run: { at: string; exit: number }): T[] => list.map(x => (x.id === id ? { ...x, lastRun: run.at, lastExit: run.exit } : x));
/** project scripts live on the project (ext.F71.scripts, carried by every version), user scripts with the user */
export function visibleScripts(projectScripts: any[] | null | undefined, userScripts: any[] | null | undefined): ScriptRecord[] {
  const seen = new Set<string>(), out: ScriptRecord[] = [];
  for (const s of [...(projectScripts || []).map(x => ({ ...x, scope: 'project' as const })), ...(userScripts || []).map(x => ({ ...x, scope: 'user' as const }))]) { if (!seen.has(s.id)) { seen.add(s.id); out.push(s); } }
  return out;
}

// ---------------------------------------------------------------- the recorder
/** edits the user makes on the screens, as script lines of the SM_ commands (kind: 'duration' | 'lag' | 'demand' | 'delay') */
export function recorderLine(kind: string, a: Record<string, any>): string | null {
  const st = (name: string, pos: any[]): string => scriptText([{ name, pos: pos.map(String), opts: {} }]).trim();
  if (kind === 'duration') return st('SM_SETDUR', [a.id, a.days]);
  if (kind === 'lag') return st('SM_SETLAG', [a.pred, a.succ, a.days]);
  if (kind === 'demand') return st('SM_SETDEMAND', [a.id, a.res, a.units]);
  if (kind === 'delay') return st('SM_DELAY', [a.id, a.days]);
  return null;
}

/** the Record toggle: what the user changed between two schedules (durations, link lags, demands), as SM_ lines in activity order; added / removed activities have no command */
export function diffRows(before: any, after: any): { rows: any[]; skipped: number } {
  const bm = new Map<string, any>(((before && before.activities) || []).map((a: any) => [a.id, a])), rows: any[] = [];
  const am = new Set(((after && after.activities) || []).map((a: any) => a.id)); let skipped = 0;
  for (const a of (after && after.activities) || []) {
    const b = bm.get(a.id);
    if (!b) { skipped++; continue; }
    if (b.dur !== a.dur) rows.push({ kind: 'duration', id: a.id, before: b.dur, after: a.dur });
    for (const p of a.preds || []) { const q = (b.preds || []).find((x: any) => x.id === p.id && x.type === p.type); if (q && (q.lag || 0) !== (p.lag || 0)) rows.push({ kind: 'lag', id: a.id, pred: p.id, before: q.lag || 0, after: p.lag || 0 }); }
    for (const [r, u] of Object.entries(a.req || {})) if ((b.req || {})[r] !== u) rows.push({ kind: 'demand', id: a.id, res: r, before: (b.req || {})[r] || 0, after: u });
  }
  for (const id of bm.keys()) if (!am.has(id)) skipped++;
  return { rows, skipped };
}
export function diffToLines(before: any, after: any): { lines: Array<string | null>; skipped: number } {
  const { rows, skipped } = diffRows(before, after);
  return { lines: rows.map(r => (r.kind === 'duration' ? recorderLine('duration', { id: r.id, days: r.after }) : r.kind === 'lag' ? recorderLine('lag', { pred: r.pred, succ: r.id, days: r.after }) : recorderLine('demand', { id: r.id, res: r.res, units: r.after }))), skipped };
}

// ---------------------------------------------------------------- the agent proposal as a script (what Accept does, as commands)
export function proposalToScript(proposal: any): { text: string; count: number; skipped: Array<{ field: string; activityId: string }> } {
  const lines: Array<string | null> = [], skipped: Array<{ field: string; activityId: string }> = [];
  for (const e of (proposal && proposal.edits) || []) {
    if (e.field === 'duration') lines.push(recorderLine('duration', { id: e.activityId, days: e.after }));
    else if (e.field === 'lag_after') lines.push(recorderLine('lag', { pred: e.activityId, succ: e.relatedId, days: e.after }));
    else if (e.field === 'lag_before') lines.push(recorderLine('lag', { pred: e.relatedId, succ: e.activityId, days: e.after }));
    else if (e.field === 'resource') lines.push(recorderLine('demand', { id: e.activityId, res: e.relatedId, units: e.after }));
    else skipped.push({ field: e.field, activityId: e.activityId });
  }
  const head = proposal && proposal.summary ? '// ' + String(proposal.summary).replace(/\s+/g, ' ').slice(0, 200) + '\n' : '';
  const tail = skipped.length ? skipped.map(s => '// not scriptable: ' + s.field + ' on ' + s.activityId).join('\n') + '\n' : '';
  return { text: head + lines.join('\n') + (lines.length ? '\n' : '') + tail, count: lines.length, skipped };
}

// ---------------------------------------------------------------- batches (nightly, monthly)
/**
 * steps: [{ name, text, ... }]; runStep(step) -> a run result { exit, log, stats }. Every step runs, in order; a step that ends with exit 2 is a failure
 * and the batch carries ONE notification for the owner (the preview the window shows; sending it is F74's mail log), exit = the worst exit.
 */
export function runBatch(steps: any[], runStep: (step: any) => any, o: { stopOnFail?: boolean; notify?: string; title?: string } = {}): any {
  const out: any[] = [];
  for (const s of steps) {
    const t0 = Date.now(); let r: any;
    try { r = runStep(s); } catch (e: any) { r = { exit: 2, log: [{ status: 'error', command: '', line: 0, message: String((e && e.message) || e), warnings: [], notes: [] }], stats: { statements: 0, executed: 0, warnings: 0 } }; }
    out.push({ name: s.name, exit: r.exit, log: r.log, stats: r.stats, ms: Date.now() - t0 });
    if (r.exit === 2 && o.stopOnFail) break;
  }
  const failed = out.filter(s => s.exit === 2), exit = out.reduce((m, s) => Math.max(m, s.exit), 0);
  const notification = failed.length ? { to: o.notify || null, subject: (o.title || 'Batch') + ': ' + failed.length + ' step' + (failed.length > 1 ? 's' : '') + ' failed',
    body: failed.map(s => s.name + ': ' + ((s.log.find((e: any) => e.status === 'error' || e.status === 'refused' || e.status === 'unsupported') || {}).message || 'aborted')).join('\n') } : null;
  return { steps: out, exit, notification, ran: out.length, planned: steps.length };
}
