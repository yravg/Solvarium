// The agent's DCMA answer on an XER: Acumen Fuse's DCMA 14 Point next to SchedMate's health checks. Loaded on demand (state/agent.js), so the
// Fuse library stays in the Assurance chunk.
import { fuseRowsFromXer, evalMetrics, fuseFormat, FUSE_LIBRARY } from '../analysis/quality/fuse.js';
import { fuseMetrics } from './scheduleApi.js';
import { parseXER } from '../io/xer.js';

export interface FuseBaselineRef {
  name: string;
  xer: unknown;
}

/** Acumen Fuse's DCMA 14 Point (fuse.js: Fuse's own definitions on the dates and floats P6 stored in the XER) as one line, each value as the Fuse
 *  screen shows it. baseline = the { name, xer } the Fuse screen loaded; Fuse filters every DCMA check on Baseline Duration, so without one the line says so. */
export function fuseDcma14Line(xerText: string, baseline?: FuseBaselineRef | null): string {
  const g = FUSE_LIBRARY.find((x: Record<string, any>) => x.name === 'DCMA 14 Point');
  const { rows, project } = fuseRowsFromXer(parseXER(xerText), { baseline: (baseline ? baseline.xer : null) as any });
  if (!g || !rows.length) return '';
  const res = fuseMetrics({ metrics: g.metrics, rows, project, vars: { floatcriticality: 30 } }, evalMetrics); // ASSUMED: Fuse's default Float Criticality, as on the Fuse screen
  const parts = g.metrics.map((m: Record<string, any>, i: number) => {
    const r = res[i];
    const na = r.error || r.primary == null;
    const p = fuseFormat(m.formulaFormat, r.primary), sec = m.usePercentFormula ? fuseFormat(m.percentFormulaFormat || '{0:0%}', r.secondary) : '';
    return m.name.trim() + ' ' + (na ? 'N/A' : p + (sec ? ' (' + sec + ')' : ''));
  });
  return 'Acumen Fuse DCMA 14 Point (Fuse definitions on the dates and floats P6 stored in the file, ' + (baseline ? 'baseline ' + baseline.name : 'no baseline loaded: every check filters on Baseline Duration, load one under Assurance › Fuse › Baseline…') + '): ' + parts.join(' · ');
}
