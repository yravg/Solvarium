// Pre-export DCMA check (audit v2, W4): the strict DCMA 14 run on the project about to be written, split into the checks the file
// lets a reader score and the ones that will be N/A because data is missing (no baseline, no resources, no solved CPM ...).
// An N/A check is listed with its reason and never presented as a pass. Pure: the XER export dialog calls it on the project it writes.
import { runScheme, presetScheme } from './metrics.ts';
import { scheduleOf } from './schedule.ts';

/** { na: [{ no, code, name, status: 'n/c', why }], scored: [{ no, code, name, status, text }] } for the 14 DCMA checks; cpm = the solved CPM the export writes. */
export function preExportDcma(project: any = undefined, cpm: any = undefined): any {
  const run = runScheme(presetScheme('DCMA14'), scheduleOf(project, cpm));
  const rows = run.rows.filter((r: any = undefined) => r.def.group === 'dcma').map((r: any = undefined) => ({ no: r.def.no, code: r.def.code, name: r.def.name, status: r.result, text: r.text, why: r.why || null }));
  return { na: rows.filter((r: any = undefined) => r.status === 'n/c'), scored: rows.filter((r: any = undefined) => r.status !== 'n/c') };
}
