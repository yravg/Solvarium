// PLG-023: the editor modes Dev Tools adds to the F71 editor (PRD 6.11): HTML, JS and CSS next to the Spider-script mode, highlighting in the
// span shape of workspace/logic/scriptLib.js highlightLines (classes k / s / c / m of the c11 editor), completion of `sol.` and `tx.` from
// the one schema (plugins/schema.js: the same rows sol.d.ts is generated from), and a lint (bracket balance + the static scan of plugins/scan.js,
// so what Create version would refuse is underlined while typing). Pure, no DOM.
//
//   modeOf(path)                    -> 'html' | 'js' | 'css' | 'spd' | 'json' | 'text'
//   highlight(text, mode)           -> [[{ c, x }]] one span list per line
//   completeAt(text, offset, mode)  -> [{ label, insert, detail, desc, kind }]   sol.* / tx.* members (spd: the F71 command completion)
//   lint(text, mode, path)          -> [{ line, severity: 'error' | 'warning', message }]
import { METHODS, TX_METHODS, EVENTS } from './schema.ts';
import { SCAN_RULES } from './scan.ts';
import { highlightLines, completions as spdCompletions, diagnose } from '../workspace/logic/scriptLib.ts';
import { wasmPluginDevModeOf } from '../engine/agentWasmBridge.ts';

export type DevEditorMode = 'html' | 'js' | 'css' | 'spd' | 'json' | 'text';

export interface HighlightSpan {
  c: string;
  x: string;
}

export interface EditorCompletion {
  label: string;
  insert: string;
  detail: string;
  desc: string;
  kind: string;
}

export interface EditorLintDiagnostic {
  line: number;
  severity: 'error' | 'warning';
  message: string;
}

export const modeOf = (p: unknown): DevEditorMode => {
  const w = wasmPluginDevModeOf(String(p));
  if (w === 'html' || w === 'js' || w === 'css' || w === 'spd' || w === 'json' || w === 'text') return w;
  const e = (/\.([a-z]+)$/i.exec(String(p)) || [])[1]; const x = e && e.toLowerCase(); return x === 'htm' || x === 'html' ? 'html' : x === 'js' || x === 'mjs' ? 'js' : x === 'css' ? 'css' : x === 'spd' ? 'spd' : x === 'json' ? 'json' : 'text';
};

const JS_KW = new Set(['const', 'let', 'var', 'function', 'async', 'await', 'return', 'if', 'else', 'for', 'of', 'in', 'while', 'do', 'break', 'continue', 'new', 'try', 'catch', 'finally', 'throw', 'class', 'extends', 'import', 'export', 'default', 'typeof', 'instanceof', 'null', 'undefined', 'true', 'false', 'this', 'switch', 'case']);
const push = (out: HighlightSpan[], c: string, x: string) => { if (!x) return; const last = out[out.length - 1]; if (last && last.c === c) last.x += x; else out.push({ c, x }); };

function jsLine(line: string): HighlightSpan[] {
  const out: HighlightSpan[] = [];
  for (let i = 0; i < line.length;) {
    const ch = line[i];
    if (ch === '/' && line[i + 1] === '/') { push(out, 'c', line.slice(i)); break; }
    if (ch === '/' && line[i + 1] === '*') { const e = line.indexOf('*/', i + 2), j = e < 0 ? line.length : e + 2; push(out, 'c', line.slice(i, j)); i = j; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { let j = i + 1; while (j < line.length && line[j] !== ch) j += line[j] === '\\' ? 2 : 1; push(out, 's', line.slice(i, j + 1)); i = j + 1; continue; }
    const w = /^[A-Za-z_$][\w$]*/.exec(line.slice(i));
    if (w) { push(out, JS_KW.has(w[0]) ? 'k' : w[0] === 'sol' ? 'm' : '', w[0]); i += w[0].length; continue; }
    push(out, '', ch); i++;
  }
  return out;
}
function cssLine(line: string): HighlightSpan[] {
  const out: HighlightSpan[] = [];
  if (/^\s*\/\*/.test(line)) return [{ c: 'c', x: line }];
  const m = /^([^{:;]*)(\{.*)?$/.exec(line);
  if (m && line.includes('{')) { push(out, 'k', m[1]); push(out, '', m[2] || ''); return out; }
  const p = /^(\s*)([\w-]+)(\s*:)(.*)$/.exec(line);
  if (p) { push(out, '', p[1]); push(out, 'm', p[2]); push(out, '', p[3]); push(out, 's', p[4]); return out; }
  return [{ c: '', x: line }];
}
function htmlLine(line: string): HighlightSpan[] {
  const out: HighlightSpan[] = [];
  for (let i = 0; i < line.length;) {
    if (line.startsWith('<!--', i)) { const e = line.indexOf('-->', i), j = e < 0 ? line.length : e + 3; push(out, 'c', line.slice(i, j)); i = j; continue; }
    if (line[i] === '<') {
      const e = line.indexOf('>', i), j = e < 0 ? line.length : e + 1, tag = line.slice(i, j);
      for (const part of tag.split(/("[^"]*"|'[^']*')/)) push(out, /^["']/.test(part) ? 's' : 'k', part);
      i = j; continue;
    }
    const e = line.indexOf('<', i), j = e < 0 ? line.length : e; push(out, '', line.slice(i, j)); i = j;
  }
  return out;
}
// shortcut: the JS / CSS / HTML highlighters read one line at a time, so a block comment or a template string over several lines is coloured line by line
export function highlight(text: unknown, mode: DevEditorMode | string): HighlightSpan[][] {
  if (mode === 'spd') return highlightLines(text);
  const fn = mode === 'js' ? jsLine : mode === 'css' ? cssLine : mode === 'html' ? htmlLine : (l: string) => [{ c: '', x: l }];
  let inScript = false;
  return String(text).split('\n').map((line) => {
    if (mode !== 'html') return fn(line);
    // an HTML file: the lines inside <script> are JS, inside <style> CSS
    if (/<\/script>/i.test(line)) { inScript = false; return htmlLine(line); }
    if (inScript) return jsLine(line);
    if (/<script\b[^>]*>\s*$/i.test(line)) { inScript = true; return htmlLine(line); }
    return htmlLine(line);
  });
}

const sigOf = (r: any) => '(' + (r.args || []).map((a: any) => a.name + (a.optional ? '?' : '')).join(', ') + ')';
function members(rows: Record<string, any>, prefix: string): EditorCompletion[] {
  const out = new Map<string, EditorCompletion>();
  for (const [k, r] of Object.entries(rows)) {
    if (!k.startsWith(prefix)) continue;
    const rest = k.slice(prefix.length), dot = rest.indexOf('.');
    if (dot < 0) out.set(rest, { label: rest, insert: rest + '(', detail: prefix + rest + sigOf(r) + ' -> ' + r.returns, desc: r.summary + (r.scope ? ' Scope: ' + r.scope + '.' : ''), kind: 'method' });
    else if (!out.has(rest.slice(0, dot))) out.set(rest.slice(0, dot), { label: rest.slice(0, dot), insert: rest.slice(0, dot) + '.', detail: prefix + rest.slice(0, dot), desc: '', kind: 'namespace' });
  }
  return [...out.values()];
}
export function completeAt(text: unknown, offset: number, mode: DevEditorMode | string, limit = 14): EditorCompletion[] {
  if (mode === 'spd') return spdCompletions(text, offset, limit).map((c: any) => ({ label: c.label, insert: c.kind === 'command' ? c.label + ' ()' : c.label + ' : ', detail: c.detail, desc: c.desc || '', kind: c.kind }));
  if (mode !== 'js' && mode !== 'html') return [];
  const m = /\b(sol|tx)((?:\.[A-Za-z_$][\w$]*)*)\.([A-Za-z_$]*)$/.exec(String(text).slice(0, offset));
  if (!m) return [];
  const path = m[2] ? m[2].slice(1) + '.' : '', typed = m[3];
  let list = m[1] === 'tx' ? members(TX_METHODS, 'tx.' + path) : members(METHODS, path);
  if (m[1] === 'sol' && !path) list = [...list, { label: 'on', insert: "on('", detail: 'sol.on(event, fn) -> unsubscribe', desc: 'Events: ' + EVENTS.join(', '), kind: 'method' }, { label: 'theme', insert: 'theme', detail: 'sol.theme', desc: 'The theme tokens of the app.', kind: 'namespace' }];
  return list.filter((c) => c.label.startsWith(typed)).sort((a, b) => a.label.localeCompare(b.label)).slice(0, limit).map((c) => ({ ...c, insert: c.insert.slice(typed.length) }));
}

const PAIRS: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
export function lint(text: string, mode: DevEditorMode | string, path = 'file'): EditorLintDiagnostic[] {
  if (mode === 'spd') { try { return diagnose(text, {}).map((d: any) => ({ line: d.line, severity: d.severity, message: d.message })); } catch { return []; } }
  const out: EditorLintDiagnostic[] = [], lines = String(text).split('\n');
  if (mode === 'js' || mode === 'css') {
    const stack: Array<[string, number]> = [];
    lines.forEach((l, i) => {
      const code = l.replace(/\/\/.*$|\/\*.*?\*\/|"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|`(?:\\.|[^`])*`/g, '');
      for (const ch of code) {
        if (PAIRS[ch]) stack.push([ch, i + 1]);
        else if (')]}'.includes(ch)) { const t = stack.pop(); if (!t || PAIRS[t[0]] !== ch) out.push({ line: i + 1, severity: 'error', message: 'unexpected ' + ch }); }
      }
    });
    for (const [ch, ln] of stack) out.push({ line: ln, severity: 'error', message: ch + ' is never closed' });
  }
  if (mode === 'js' || mode === 'html') {
    lines.forEach((l, i) => { for (const [re, rule] of SCAN_RULES) if (re.test(l)) out.push({ line: i + 1, severity: 'error', message: rule + ': Create version refuses it (' + path + ')' }); });
  }
  if (mode === 'json') { try { JSON.parse(text); } catch (e: any) { out.push({ line: 1, severity: 'error', message: 'not valid JSON: ' + e.message }); } }
  return out.sort((a, b) => a.line - b.line);
}
