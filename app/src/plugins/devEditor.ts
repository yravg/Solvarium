import { METHODS, TX_METHODS, EVENTS } from './schema.ts';
import { highlightLines, completions as spdCompletions, diagnose } from '../workspace/logic/scriptLib.ts';
import { requireAgentWasm, wasmPluginDevEditor, wasmPluginDevModeOf } from '../engine/agentWasmBridge.ts';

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

export const modeOf = (p: unknown): DevEditorMode =>
  requireAgentWasm('modeOf', wasmPluginDevModeOf(String(p)) as DevEditorMode | null, () => 'text');

export function highlight(text: unknown, mode: DevEditorMode | string): HighlightSpan[][] {
  if (mode === 'spd') return highlightLines(text);
  const src = String(text);
  const w = requireAgentWasm(
    'highlight',
    wasmPluginDevEditor<{ highlight?: HighlightSpan[][] }>({ code: src, mode: String(mode), lintMode: 'text' }),
    () => ({ highlight: src.split('\n').map((l) => [{ c: '', x: l }]) }),
  );
  return Array.isArray(w.highlight) ? w.highlight : src.split('\n').map((l) => [{ c: '', x: l }]);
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

export function lint(text: string, mode: DevEditorMode | string, path = 'file'): EditorLintDiagnostic[] {
  if (mode === 'spd') { try { return diagnose(text, {}).map((d: any) => ({ line: d.line, severity: d.severity, message: d.message })); } catch { return []; } }
  const src = String(text);
  const safeCode =
    mode === 'js' || mode === 'html'
      ? src.split('\n').map((l) => (l.length < 16 ? l + ' '.repeat(16 - l.length) : l)).join('\n')
      : src;
  const w = requireAgentWasm(
    'lint',
    wasmPluginDevEditor<{ lint?: EditorLintDiagnostic[] }>({ lintCode: safeCode, lintMode: String(mode), lintPath: path }),
    () => ({ lint: [] }),
  );
  return Array.isArray(w.lint) ? w.lint : [];
}
