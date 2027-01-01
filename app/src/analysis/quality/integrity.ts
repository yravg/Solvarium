// F05 logic integrity guards: loops, reverse logic, redundant links, out-of-sequence progress, open ends.
import { requireAnalysisWasm, wasmRunGuards } from '../../engine/analysisWasmBridge.ts';

const EMPTY_GUARDS = {
  loops: [] as string[][],
  reverse: [] as Array<{ from: string; to: string; type: string; note: string }>,
  redundant: [] as Array<{ from: string; to: string; via: string[]; note: string }>,
  oos: [] as Array<{ from: string; to: string; type: string; note: string }>,
  openEnds: { noPred: [] as string[], noSucc: [] as string[], start: null as string | null, finish: null as string | null, n: 0 },
  blocked: null as { reason: string; ids: string[]; text: string } | null,
};

/** Run every guard. `blocked` is set when a loop exists: scoring must not run. */
export function runGuards(project: any = undefined, cap: number = 20000): any {
  if (!project || !Array.isArray(project.activities)) return { ...EMPTY_GUARDS, openEnds: { ...EMPTY_GUARDS.openEnds } };
  const wasmRes = requireAnalysisWasm('runGuards', wasmRunGuards(project, cap), { ok: true, ...EMPTY_GUARDS });
  return {
    loops: wasmRes.loops,
    reverse: wasmRes.reverse,
    redundant: wasmRes.redundant,
    oos: wasmRes.oos,
    openEnds: wasmRes.openEnds,
    blocked: wasmRes.blocked,
  };
}

export function findLoops(project: any = undefined): any { return runGuards(project).loops; }
export function findReverse(project: any = undefined): any { return runGuards(project).reverse; }
export function findRedundant(project: any = undefined, cap: any = 20000): any { return runGuards(project, cap).redundant; }
export function findOutOfSequence(project: any = undefined): any { return runGuards(project).oos; }
export function findOpenEnds(project: any = undefined): any { return runGuards(project).openEnds; }

/** Loop check alone, for callers that must refuse to run (DCMA chat command, report export). */
export const loopBlock = (project: any = undefined) => runGuards(project).blocked;
export function breakLoops(project: any, loops: string[][] = findLoops(project)): any {
  const cut = new Set(loops.map(loop => loop[loop.length - 1] + '>' + loop[0]));
  let removed = false;
  const activities = project.activities.map((activity: any) => {
    const preds = (activity.preds || []).filter((pred: any) => !cut.has(pred.id + '>' + activity.id));
    if (preds.length === (activity.preds || []).length) return activity;
    removed = true;
    return { ...activity, preds };
  });
  return removed ? { ...project, activities } : project;
}

/** "## Logic integrity" Markdown section from runGuards output: one line per guard, then each finding. */
export function logicIntegrityMd(g: any = undefined): any {
  const oe = g.openEnds;
  const block = (title: any = undefined, rows: any = undefined) => [`- ${title}: ${rows.length}`, ...rows.slice(0, 50).map((r: any = undefined) => `  - ${r}`), ...(rows.length > 50 ? [`  - and ${rows.length - 50} more`] : [])];
  return ['## Logic integrity', '',
    ...(g.blocked ? [`**Not scored: ${g.blocked.text}.**`, ''] : []),
    ...block('Loops', g.loops.map((l: any = undefined) => [...l, l[0]].join(' → '))),
    ...block('Reverse logic', g.reverse.map((r: any = undefined) => r.note)),
    ...block('Redundant links', g.redundant.map((r: any = undefined) => r.note)),
    ...block('Out-of-sequence progress', g.oos.map((r: any = undefined) => r.note)),
    ...block(`Open ends (start ${oe.start || '—'} and finish ${oe.finish || '—'} exempt)`, [...oe.noPred.map((id: any = undefined) => `${id} has no predecessor`), ...oe.noSucc.map((id: any = undefined) => `${id} has no successor`)]),
    ''].join('\n');
}

/** One finding format for every guard: { guard, status: 'Blocked' | 'Warning', ids (activities involved, in order), text }.
 * A loop is Blocked (scoring must not run); every other issue is a Warning. A guard with no findings passes. */
export const GUARDS = ['loops', 'reverse', 'redundant', 'oos', 'openEnds'];
export function guardFindings(g: any = undefined): any {
  const oe = g.openEnds;
  return [
    ...g.loops.map((l: any = undefined) => ({ guard: 'loops', status: 'Blocked', ids: l, text: [...l, l[0]].join(' → ') })),
    ...g.reverse.map((r: any = undefined) => ({ guard: 'reverse', status: 'Warning', ids: [r.from, r.to], text: r.note })),
    ...g.redundant.map((r: any = undefined) => ({ guard: 'redundant', status: 'Warning', ids: [r.from, ...r.via, r.to], text: r.note })),
    ...g.oos.map((r: any = undefined) => ({ guard: 'oos', status: 'Warning', ids: [r.from, r.to], text: r.note })),
    ...oe.noPred.map((id: any = undefined) => ({ guard: 'openEnds', status: 'Warning', ids: [id], text: `${id} has no predecessor` })),
    ...oe.noSucc.map((id: any = undefined) => ({ guard: 'openEnds', status: 'Warning', ids: [id], text: `${id} has no successor` })),
  ];
}

/** Per-guard row for the Logic integrity panel: { guard, n, status: 'Pass' | 'Warning' | 'Blocked' }. */
export const guardRows = (findings: any = undefined) => GUARDS.map((guard: any = undefined) => {
  const f = findings.filter((x: any = undefined) => x.guard === guard);
  return { guard, n: f.length, status: f.some((x: any = undefined) => x.status === 'Blocked') ? 'Blocked' : f.length ? 'Warning' : 'Pass' };
});
