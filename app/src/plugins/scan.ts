import { instrument } from './wasmRule.ts';
import { requireAgentWasm, wasmPluginScanPackage } from '../engine/agentWasmBridge.ts';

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

const textOf = (b: Uint8Array | string): string => (typeof b === 'string' ? b : new TextDecoder().decode(b));

export function scanPackage(manifest: Record<string, any> | null | undefined, files: Record<string, Uint8Array | string> = {}): ScanPackageResult {
  const m = manifest || {};
  const textFiles: Record<string, string> = {};
  const wasmPaths: string[] = [];
  for (const p of Object.keys(files).sort()) {
    if (/\.wasm$/i.test(p)) wasmPaths.push(p);
    else {
      const s = textOf(files[p]);
      textFiles[p] = s.length < 16 ? s + ' '.repeat(16 - s.length) : s;
    }
  }
  const base = requireAgentWasm(
    'scanPackage',
    wasmPluginScanPackage<ScanPackageResult>({ manifest: m, files: textFiles }),
    () => ({ ok: true, findings: [], scanned: 0 }),
  );
  if (!wasmPaths.length) return base;
  const run = new Set<string>([...(m.windows || []).map((w: any) => w.entry), ...(m.commands || []).filter((c: any) => c.kind === 'js').map((c: any) => c.file), ...(m.engine || []).map((r: any) => r.file)]);
  const findings = [...base.findings];
  let scanned = base.scanned;
  for (const p of wasmPaths) {
    if (run.has(p)) {
      scanned++;
      const w = instrument(files[p] as Uint8Array);
      if (!w.ok) findings.push({ file: p, line: 0, rule: w.error || 'invalid wasm' });
    }
  }
  return { ok: findings.length === 0, findings, scanned };
}
