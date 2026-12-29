import { requireIoWasm, wasmSpiderOrgProgramme } from '../engine/ioWasmBridge.ts';

export type SpiderTableRow = Record<string, unknown>;
export type SpiderExport = Record<string, unknown>;

export interface SpiderOrgResult {
  org: Record<string, any>;
  warnings: string[];
}

export interface SpiderProgrammeResult {
  prog: Record<string, any>;
  warnings: string[];
}

export function spiderOrg(sp: SpiderExport, project: { name?: string }): SpiderOrgResult | null {
  const w = requireIoWasm('spiderOrg', wasmSpiderOrgProgramme<{ ok: boolean; org?: SpiderOrgResult | null }>(sp, project?.name || ''));
  if (!w.org) return null;
  if (Array.isArray(w.org.org?.areas)) {
    w.org.org.areas = w.org.org.areas.map((a: any) => ({
      code: a.code,
      name: a.name,
      conds: (a.conds || []).map((c: any) => ({ field: c.field, cond: c.cond, bound: c.bound })),
    }));
  }
  return w.org;
}

export function spiderProgramme(sp: SpiderExport, project: { name?: string }): SpiderProgrammeResult | null {
  const w = requireIoWasm('spiderProgramme', wasmSpiderOrgProgramme<{ ok: boolean; prog?: SpiderProgrammeResult | null }>(sp, project?.name || ''));
  return w.prog ?? null;
}
