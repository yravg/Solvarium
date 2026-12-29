// Pre-export validator for the P6 .xer export (F03). Lists what the file will carry and every value that
// cannot be written exactly. Warnings let the planner continue; errors block the export.
// Each finding: { code, ids, text }. Codes are stable so the dialog can translate them.
import { findLoops } from '../analysis/quality/integrity.ts';

import { wasmXerCheckExport } from '../engine/ioWasmBridge.ts';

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

const LINK_TYPES = new Set(['FS', 'SS', 'FF', 'SF']);
const CODE_MAX = 40; // P6 task_code length

export function checkExport(project: Record<string, any> | null | undefined, { hoursPerDay = 8 }: { hoursPerDay?: number } = {}): ExportCheckResult {
  if (project) {
    const w = wasmXerCheckExport<ExportCheckResult>(project, hoursPerDay);
    if (w) return w;
  }
  const acts: Record<string, any>[] = (project && project.activities) || [];
  const cals = Object.keys((project && project.calendars) || {});
  const res = new Set<string>(((project && project.resources) || []).map((r: Record<string, any>) => r.id));
  const warnings: ExportFinding[] = [], errors: ExportFinding[] = [];
  const add = (list: ExportFinding[], code: string, ids: string[], text: string) => { if (ids.length) list.push({ code, ids, text: `${text} (${ids.length}): ${ids.slice(0, 10).join(', ')}${ids.length > 10 ? ', …' : ''}` }); };
  const ids: string[] = acts.map(a => a.id), idSet = new Set(ids);

  if (!acts.length) errors.push({ code: 'no-activities', ids: [], text: 'The version has no activities' });
  add(errors, 'duplicate-id', [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))], 'Duplicate activity IDs');
  add(errors, 'bad-duration', acts.filter(a => !Number.isFinite(a.dur) || a.dur < 0).map(a => a.id), 'Missing or negative durations');
  const loop: string[] | null = acts.length ? findLoops(project)[0] : null;
  if (loop) errors.push({ code: 'loop', ids: loop, text: 'Circular logic ' + [...loop, loop[0]].join(' → ') });

  const links: Record<string, any>[] = acts.flatMap(a => (a.preds || []).map((p: Record<string, any>) => ({ to: a.id, ...p })));
  add(warnings, 'link-type', links.filter(l => !LINK_TYPES.has(l.type || 'FS')).map(l => l.to), 'Unsupported link types, written as FS');
  add(warnings, 'dangling-link', links.filter(l => !idSet.has(l.id)).map(l => l.to), 'Links to missing activities, left out');
  const subHour = (h: number) => Math.abs(h - Math.round(h)) > 1e-9;
  add(warnings, 'sub-hour', acts.filter(a => Number.isFinite(a.dur) && subHour(a.dur * hoursPerDay)).map(a => a.id), 'Sub-hour durations, rounded');
  add(warnings, 'sub-hour-lag', links.filter(l => subHour((l.lag || 0) * hoursPerDay)).map(l => l.to), 'Sub-hour lags, rounded');
  add(warnings, 'missing-calendar', acts.filter(a => a.cal && !cals.includes(a.cal)).map(a => a.id), 'Calendars not in the version, default calendar used');
  add(warnings, 'missing-resource', acts.filter(a => Object.keys(a.req || {}).some(r => a.req[r] && !res.has(r))).map(a => a.id), 'Resources not in the version, assignment left out');
  add(warnings, 'code-length', ids.filter(id => String(id).length > CODE_MAX), `Activity IDs longer than ${CODE_MAX} characters`);
  add(warnings, 'text-cleaned', acts.filter(a => /[\t\r\n]/.test(String(a.name || '') + String(a.id))).map(a => a.id), 'Tabs or line breaks in names, replaced by spaces');

  return {
    carries: { activities: acts.length, links: links.filter(l => idSet.has(l.id)).length, calendars: cals.length, resources: res.size },
    warnings, errors, ok: errors.length === 0,
  };
}
