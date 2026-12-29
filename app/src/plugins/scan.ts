// PLG-041: the static scan a version gets when it is created (PRD 6.13): the skill-sandbox scan, extended for extension packages. Pure, so the
// server (server/extensions.mjs refuses the version) and Dev Tools (PLG-023, before Create version) give the same findings.
//
//   scanPackage(manifest, files) -> { ok, findings: [{ file, line, rule }], scanned }   files: { path: Uint8Array | string }
// What is scanned: every code file (.js / .mjs / .html / .htm / .css) and the files the manifest runs (window entries, JS commands, engine
// rules); an .svg must hold no script or on* handler; every text file is also checked for base64 blobs over 50 KB. Spider scripts (.spd) and JSON data are data, not code.
// shortcut: a pattern scan, not a parser, so a comment naming eval is refused too; the frame CSP and the worker lockdown are the real wall.
import { instrument } from './wasmRule.ts';
import { wasmPluginScanPackage } from '../engine/agentWasmBridge.ts';

export interface ScanFinding {
  file: string;
  line: number;
  rule: string;
}

export interface ScanPackageResult {
  ok: boolean;
  findings: ScanFinding[];
  scanned: number;
}

export const SCAN_RULES: Array<[RegExp, string]> = [
  [/\bimport\s*\(/, 'dynamic import'],
  [/\bimportScripts\b/, 'importScripts'],
  [/\beval\s*\(/, 'eval'],
  [/\bnew\s+Function\b|(?<![\w$.])Function\s*\(/, 'Function constructor'],
  [/\.\s*constructor\s*[.(]|\[\s*['"`]constructor['"`]\s*\]|\b__proto__\b/, 'constructor trick'],
  // a local variable named parent (DOM code) stays allowed; reaching the host window through it does not
  [/(?<![\w$.])(parent|top|opener)\s*\.\s*(postMessage|document|location|frames|window|opener|parent|top)\b|\b(window|self|globalThis|frames)\s*\.\s*(parent|top|opener|frameElement)\b/, 'parent / top access'],
  [/\bdocument\s*\.\s*domain\b/, 'document.domain'],
  // indirect forms: (0, eval)(...), Reflect.construct(Function, ...), setTimeout("code"), names built from strings (w["par" + "ent"])
  [/(?<![\w$.])(eval|Function)\s*[,)\];]/, 'indirect eval / Function'],
  [/\bReflect\s*\.\s*construct\b/, 'Reflect.construct'],
  [/\bset(Timeout|Interval)\s*\(\s*['"`]/, 'string timer'],
  [/\[\s*['"`][^'"`\]]*['"`]\s*\+/, 'computed name from strings'],
];
const SVG_SCRIPT = /<script\b|\son[a-z]+\s*=/i;
const BLOB_CHARS = Math.ceil(50 * 1024 / 3) * 4; // 50 KB of decoded bytes
const CODE = /\.(m?js|html?|css)$/i, TEXT = /\.(m?js|html?|css|json|md|txt|svg|spd|csv)$/i;

const lineAt = (text: string, i: number): number => text.slice(0, i).split('\n').length;
const textOf = (b: Uint8Array | string): string => (typeof b === 'string' ? b : new TextDecoder().decode(b));

export function scanPackage(manifest: Record<string, any> | null | undefined, files: Record<string, Uint8Array | string> = {}): ScanPackageResult {
  const hasWasm = Object.keys(files).some(p => /\.wasm$/i.test(p));
  if (!hasWasm) {
    const textFiles: Record<string, string> = {};
    for (const [k, v] of Object.entries(files)) textFiles[k] = textOf(v);
    const w = wasmPluginScanPackage<ScanPackageResult>({ manifest: manifest || {}, files: textFiles });
    if (w && typeof w.ok === 'boolean' && Array.isArray(w.findings)) return w;
  }
  const m = manifest || {}, run = new Set<string>([...(m.windows || []).map((w: any) => w.entry), ...(m.commands || []).filter((c: any) => c.kind === 'js').map((c: any) => c.file), ...(m.engine || []).map((r: any) => r.file)]);
  const findings: ScanFinding[] = [];
  let scanned = 0;
  for (const p of Object.keys(files).sort()) {
    if (/\.wasm$/i.test(p)) { // PLG-062: a binary rule is checked as a module (no import, known opcodes), never as text
      if (run.has(p)) { scanned++; const w = instrument(files[p] as Uint8Array); if (!w.ok) findings.push({ file: p, line: 0, rule: w.error || 'invalid wasm' }); }
      continue;
    }
    const code = CODE.test(p) || run.has(p);
    if (!code && !TEXT.test(p)) continue;
    const text = textOf(files[p]);
    scanned++;
    if (code) for (const [re, rule] of SCAN_RULES) { const hit = re.exec(text); if (hit) findings.push({ file: p, line: lineAt(text, hit.index), rule }); }
    const svg = /\.svg$/i.test(p) && SVG_SCRIPT.exec(text);
    if (svg) findings.push({ file: p, line: lineAt(text, svg.index), rule: 'script in svg' });
    const blob = /[A-Za-z0-9+/]{1000,}={0,2}/g;
    for (let b: RegExpExecArray | null; (b = blob.exec(text));) if (b[0].length >= BLOB_CHARS) { findings.push({ file: p, line: lineAt(text, b.index), rule: 'base64 blob over 50 KB' }); break; }
  }
  return { ok: findings.length === 0, findings, scanned };
}
