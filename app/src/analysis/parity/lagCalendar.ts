import {
  requireAnalysisWasm,
  wasmParityElapsedAddBatch,
  wasmParityElapsedIdxBatch,
} from '../../engine/analysisWasmBridge.ts';

type LagOptions = { lagCal?: string; lagCalendar?: string };
type Project = { ext?: { F19?: { p6?: LagOptions } }; schedOptions?: LagOptions };

export function projectLagCalendar(project: Project): string {
  const file = project.schedOptions;
  return project.ext?.F19?.p6?.lagCal || file?.lagCal || file?.lagCalendar || 'rcal_Predecessor';
}

export function needsLagCalendar(project: Project): boolean {
  return ['rcal_24hr', 'rcal_Successor', 'rcal_Project'].includes(projectLagCalendar(project));
}

export function elapsedCalendar(unit = 60000) {
  const idx = (t: number) => Math.floor(t / unit);
  return {
    idx,
    add: (t: number, n: number) => (idx(t) + n) * unit,
    idxBatch: (ts: Float64Array) => requireAnalysisWasm('elapsedCalendar.idxBatch', wasmParityElapsedIdxBatch(ts, unit), new Float64Array(0)),
    addBatch: (ts: Float64Array, ns: Float64Array) =>
      requireAnalysisWasm('elapsedCalendar.addBatch', wasmParityElapsedAddBatch(ts, ns, unit), new Float64Array(0)),
  };
}
