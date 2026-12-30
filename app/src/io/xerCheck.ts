import { requireIoWasm, wasmXerCheckExport } from '../engine/ioWasmBridge.ts';

export interface ExportFinding {
  code: string;
  ids: string[];
  text: string;
}

export interface ExportCheckResult {
  carries: {
    activities: number;
    links: number;
    calendars: number;
    resources: number;
  };
  warnings: ExportFinding[];
  errors: ExportFinding[];
  ok: boolean;
}

export function checkExport(project: Record<string, any> | null | undefined, { hoursPerDay = 8 }: { hoursPerDay?: number } = {}): ExportCheckResult {
  return requireIoWasm('checkExport', wasmXerCheckExport<ExportCheckResult>(project || {}, hoursPerDay));
}
