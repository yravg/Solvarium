// Spider-compatible script grammar (F71 / F35, SP-15-01, SP-15-02, SP-15-06): the language is data, the interpreter only ever calls registry commands.
//
//   statements end with ';' (the last one may omit it); NAME (arg, arg, KEY : value);  NAME without brackets = no arguments
//   // comment to the end of the line (at the line start or after a blank; a path such as http://x is not a comment)
//   <<macro>>   replaced by the value of the macro (the macro map, then the macro file) before anything is read; nested macros up to 5 deep
//   #include file   splice the statements of another script; relative to the including file, cycles and depth > 8 refused
//   #CurrentDate #DataDate #ProjCode   standard macros, resolved when the command runs (the project may change in between): expandStd()
//   "text, with ; inside"   a quoted argument keeps its separators ("" is a quote)
//   KEY : value   an option; the key has two or more letters, so C:\dir is a path and not the key C
//
// Pure: files come in through `readFile(path) -> text | null`. Errors carry { file, line, message } and never throw; a statement with an error is dropped.
//
//   parseMacroFile(text)                          -> { NAME: value }
//   parseScript(text, { file, readFile, macros }) -> { statements: [{ name, pos, opts, optKeys, raw, file, line }], errors, warnings, includes }
//   expandStd(str, std)                           -> str with #CurrentDate / #DataDate / #ProjCode replaced
//   highlightLine(line)                           -> [{ t: 'cmd' | 'key' | 'comment' | 'macro' | 'str' | 'inc' | 'plain', s }]
//   scriptText(statements)                        -> canonical script text of statements (what the recorder and Copy as script write)

const KEY_RE = /^([A-Za-z][A-Za-z0-9_]+)\s*:\s*([\s\S]*)$/;
const NAME_RE = /^[A-Za-z][A-Za-z0-9_]*$/;
const MAX_INCLUDE_DEPTH = 8, MAX_MACRO_DEPTH = 5;
export const STD_MACROS = ['CurrentDate', 'DataDate', 'ProjCode'];

/** macro file (.smac): one `NAME = value` (or `NAME : value`) per line, '//' comments */
export function parseMacroFile(text: any) {
  const out: Record<string, string> = {};
  for (const raw of String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = stripComment(raw).trim(); if (!line) continue;
    const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*[=:]\s*([\s\S]*)$/.exec(line);
    if (m) out[m[1].toUpperCase()] = unquote(m[2].trim());
  }
  return out;
}

/** the macro panel: the standard macros (std = their values from the project) then each own macro with its source label; lines that are not NAME = value are errors */
export function parseMacroTable(text: any, { std = {}, source = 'window' }: { std?: Record<string, any>; source?: string } = {}) {
  const own = new Map<string, string>(), errors: Array<{ line: number; text: string }> = [];
  String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).forEach((raw, i) => {
    const line = stripComment(raw).trim(); if (!line) return;
    const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*[=:]\s*([\s\S]*)$/.exec(line);
    if (m) own.set(m[1].toUpperCase(), unquote(m[2].trim())); else errors.push({ line: i + 1, text: raw.trim() });
  });
  const rows = STD_MACROS.map(n => ({ name: n.toUpperCase(), value: std[n] == null ? '' : String(std[n]), source: 'standard' }));
  for (const [name, value] of own) rows.push({ name, value, source });
  return { rows, errors };
}

/** the macro panel of the editor: the standard macros, then the macros of the user option text and of the editor field, the editor overriding the option; each row with its source */
export function macroSources({ window: w = '', option: o = '', std = {} }: { window?: string; option?: string; std?: Record<string, any> } = {}) {
  const a = parseMacroTable(o, { std, source: 'option' }), b = parseMacroTable(w, { std, source: 'window' });
  const own = new Map<string, { name: string; value: string; source: string }>();
  for (const r of [...a.rows, ...b.rows]) if (r.source !== 'standard') own.set(r.name, r);
  return { rows: [...a.rows.filter(r => r.source === 'standard'), ...own.values()], errors: [...a.errors.map(e => ({ ...e, where: 'option' })), ...b.errors.map(e => ({ ...e, where: 'window' }))], map: Object.fromEntries([...own.values()].map(r => [r.name, r.value])) };
}
/** deleting a project script needs the project code typed exactly */
export const deleteConfirmed = (typed: any, code: any) => !!code && String(typed) === String(code);

const unquote = (s: string) => (s.length > 1 && s[0] === '"' && s[s.length - 1] === '"' ? s.slice(1, -1).replace(/""/g, '"') : s);

/** the line without its // comment (outside quotes) */
export function stripComment(line: string) {
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') q = !q;
    else if (!q && c === '/' && line[i + 1] === '/' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
  }
  return line;
}

function expandMacros(line: string, macros: Record<string, any>, err: (message: string) => void) {
  let s = line;
  for (let depth = 0; depth < MAX_MACRO_DEPTH && /<<[^<>]*>>/.test(s); depth++) {
    s = s.replace(/<<\s*([A-Za-z_][A-Za-z0-9_]*)\s*>>/g, (all, n) => {
      const v = macros[n.toUpperCase()];
      if (v === undefined) { err('undefined macro <<' + n + '>>'); return ''; }
      return String(v).replace(/\r?\n/g, ' ');
    });
  }
  if (/<<[A-Za-z_]/.test(s) && /<<\s*[A-Za-z_][A-Za-z0-9_]*\s*>>/.test(s)) err('macro nesting deeper than ' + MAX_MACRO_DEPTH);
  return s;
}

const dirOf = (f: string) => { const i = Math.max(String(f || '').lastIndexOf('/'), String(f || '').lastIndexOf('\\')); return i < 0 ? '' : f.slice(0, i + 1); };

/** the (file, line, text) records of a script with its includes spliced in */
function flatten(text: any, file: string, o: any, stack: string[], out: Array<{ file: string; line: number; text: string }>) {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const at = (message: string) => o.errors.push({ file, line: i + 1, message });
    let s = stripComment(lines[i]);
    if (!s.trim()) continue;
    s = expandMacros(s, o.macros, at);
    const inc = /^\s*#include\s+(.*?)\s*$/i.exec(s);
    if (inc) {
      const name = unquote(inc[1].trim());
      if (!name) { at('#include needs a file name'); continue; }
      if (stack.length >= MAX_INCLUDE_DEPTH) { at('#include nested deeper than ' + MAX_INCLUDE_DEPTH + ': ' + name); continue; }
      const body = o.readFile ? (o.readFile(dirOf(file) + name) ?? o.readFile(name)) : null;
      if (body == null) { at('#include file not found: ' + name); continue; }
      if (stack.includes(name)) { at('#include cycle: ' + [...stack, name].join(' -> ')); continue; }
      o.includes.push(name);
      flatten(body, name, o, [...stack, name], out);
      continue;
    }
    out.push({ file, line: i + 1, text: s });
  }
}

/** split NAME ( ... ) -> { name, args: [string] } or { error } */
function splitStatement(raw: string): { error: string } | { name: string; args: string[]; error?: undefined } {
  const t = raw.trim();
  const open = t.indexOf('(');
  const name = (open < 0 ? t : t.slice(0, open)).trim();
  if (!NAME_RE.test(name)) return { error: 'not a command name: ' + JSON.stringify(name.slice(0, 40)) };
  if (open < 0) return { name: name.toUpperCase(), args: [] };
  if (t[t.length - 1] !== ')') return { error: 'missing ) after ' + name };
  const inner = t.slice(open + 1, -1);
  const args: string[] = []; let cur = '', q = false, d = 0;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (c === '"') { q = !q; cur += c; } else if (!q && c === '(') { d++; cur += c; } else if (!q && c === ')') { d--; cur += c; if (d < 0) return { error: 'unbalanced ) in ' + name }; }
    else if (!q && d === 0 && c === ',') { args.push(cur); cur = ''; } else cur += c;
  }
  if (q) return { error: 'unterminated quote in ' + name };
  if (d !== 0) return { error: 'unbalanced ( in ' + name };
  args.push(cur);
  const list = args.map(a => a.trim());
  return { name: name.toUpperCase(), args: list.length === 1 && list[0] === '' ? [] : list };
}

export function parseScript(text: any, o: any = {}) {
  const ctx = { macros: Object.fromEntries(Object.entries(o.macros || {}).map(([k, v]) => [k.toUpperCase(), v])), readFile: o.readFile, errors: [] as Array<{ file: string; line: number; message: string }>, includes: [] as string[] };
  const file = o.file || 'script';
  const recs: Array<{ file: string; line: number; text: string }> = []; flatten(text, file, ctx, [file], recs);
  const statements: Array<{ name: string; pos: string[]; opts: Record<string, string>; optKeys: string[]; raw: string; file: string; line: number }> = [], warnings: Array<{ file: string; line: number; message: string }> = [];
  let buf = '', start: { file: string; line: number } | null = null, q = false, d = 0;
  const flush = (end?: any) => {
    const raw = buf.trim(); buf = '';
    if (raw && start) {
      const r = splitStatement(raw);
      if (r.error !== undefined) ctx.errors.push({ file: start.file, line: start.line, message: r.error });
      else {
        const pos: string[] = [], opts: Record<string, string> = {}, optKeys: string[] = [];
        for (const a of r.args) {
          const m = KEY_RE.exec(a);
          if (m) { const k = m[1].toUpperCase(); if (k in opts) warnings.push({ file: start.file, line: start.line, message: 'option ' + k + ' given twice: the last one wins' }); else optKeys.push(k); opts[k] = unquote(m[2].trim()); }
          else pos.push(unquote(a));
        }
        statements.push({ name: r.name, pos, opts, optKeys, raw, file: start.file, line: start.line });
      }
    }
    start = null; q = false; d = 0;
    return end;
  };
  for (const rec of recs) {
    for (const c of rec.text) {
      if (!start && !/\s/.test(c) && c !== ';') start = { file: rec.file, line: rec.line };
      if (c === '"') q = !q;
      else if (!q && c === '(') d++;
      else if (!q && c === ')') d--;
      if (!q && d <= 0 && c === ';') { flush(); continue; }
      buf += c;
    }
    buf += ' ';
  }
  if (buf.trim()) flush();
  return { statements, errors: ctx.errors, warnings, includes: ctx.includes };
}

const pad2 = (n: number) => String(n).padStart(2, '0');
/** dd/mm/yyyy of a Date (UTC wall clock, the way the engine keeps dates) */
export const fmtScriptDate = (d: Date) => pad2(d.getUTCDate()) + '/' + pad2(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();

/** std: { CurrentDate, DataDate, ProjCode } (strings); a name without a value stays as it is */
export function expandStd(str: any, std: Record<string, any> = {}) {
  return String(str).replace(/#(CurrentDate|DataDate|ProjCode)\b/gi, (all, n) => {
    const k = STD_MACROS.find(x => x.toLowerCase() === n.toLowerCase());
    return k && std[k] != null ? String(std[k]) : all;
  });
}

const needsQuote = (s: any) => /[,;()"]/.test(s) || /^\s|\s$/.test(s);
const q = (s: any) => (needsQuote(s) ? '"' + String(s).replace(/"/g, '""') + '"' : String(s));
/** canonical text of statements: NAME (pos, KEY : value);  one per line */
export function scriptText(statements: any[]) {
  return statements.map(s => {
    const a = [...(s.pos || []).map(q), ...Object.entries(s.opts || {}).map(([k, v]) => k + ' : ' + q(v))];
    return s.name + ' (' + a.join(', ') + ');';
  }).join('\n') + (statements.length ? '\n' : '');
}

/** syntax highlight of one line for the editor: [{ t, s }] whose texts join back to the line */
export function highlightLine(line: any) {
  const out: Array<{ t: string; s: string }> = [], src = String(line);
  const push = (t: string, s: string) => { if (!s) return; const l = out[out.length - 1]; if (l && l.t === t && t === 'plain') l.s += s; else out.push({ t, s }); };
  let ci = -1, qq = false;
  for (let i = 0; i < src.length; i++) { const c = src[i]; if (c === '"') qq = !qq; else if (!qq && c === '/' && src[i + 1] === '/' && (i === 0 || /\s/.test(src[i - 1]))) { ci = i; break; } }
  const body = ci >= 0 ? src.slice(0, ci) : src;
  let i = 0, atStart = true;
  const inc = /^(\s*)(#include)\b/i.exec(body);
  if (inc) { push('plain', inc[1]); push('inc', inc[2]); i = inc[0].length; atStart = false; }
  while (i < body.length) {
    const rest = body.slice(i); let m: RegExpExecArray | null;
    if ((m = /^<<[^<>]*>>/.exec(rest)) || (m = /^#(?:CurrentDate|DataDate|ProjCode)\b/i.exec(rest))) { push('macro', m[0]); i += m[0].length; }
    else if ((m = /^"(?:[^"]|"")*"?/.exec(rest))) { push('str', m[0]); i += m[0].length; atStart = false; }
    else if ((m = /^[A-Za-z][A-Za-z0-9_]*/.exec(rest))) {
      const after = rest.slice(m[0].length);
      if (atStart) push('cmd', m[0]);
      else if (m[0].length > 1 && /^\s*:(?![\\/])/.test(after)) push('key', m[0]);
      else push('plain', m[0]);
      atStart = false; i += m[0].length;
    } else { const c = rest[0]; push('plain', c); if (c === ';') atStart = true; else if (!/\s/.test(c)) atStart = false; i++; }
  }
  if (ci >= 0) push('comment', src.slice(ci));
  return out;
}
