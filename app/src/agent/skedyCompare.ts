import { detachedSchedule } from './scheduleApi.ts';
import { requireAgentWasm, wasmAgentSkedyCompare } from '../engine/agentWasmBridge.ts';

function learnedOrder(p: any, c: any): string[] {
  return requireAgentWasm(
    'learnedOrder',
    wasmAgentSkedyCompare<string[]>({
      fn: 'learned_order',
      project: { activities: p.activities, resources: p.resources },
      cpm: { makespan: c.makespan, ES: c.ES, LF: c.LF, TF: c.TF },
    }),
  );
}

export function compareSchedules(project: any, order: any) {
  const acts = project.activities, ids = new Set(acts.map((a: any) => a.id));
  const fail = (summary: any) => ({ ok: false, summary, sources: [] });
  const val = requireAgentWasm(
    'validateCompareInputs',
    wasmAgentSkedyCompare<{ ok: boolean; error?: string }>({ fn: 'validate_compare_inputs', project: { activities: acts, resources: project.resources } }),
  );
  if (!val.ok) return fail(val.error || 'Invalid project for comparison.');
  const c = detachedSchedule.cpm(project);
  if (!c.ok) return fail('Resolve schedule logic errors before comparing.');
  const ranked: any[] = [];
  function add(label: any, priority: any) {
    if (!Array.isArray(priority) || priority.length !== ids.size || new Set(priority).size !== ids.size || priority.some(id => !ids.has(id))) return;
    const res: any = detachedSchedule.level(project, priority);
    if (!res.ok || !Number.isFinite(res.makespan) || res.violations?.length || res.overloads?.length) return;
    if (acts.some((a: any) => !Number.isFinite(res.S[a.id]) || !Number.isFinite(res.F[a.id]) || (a.actStart != null && res.S[a.id] !== a.actStart) || (a.actFinish != null && res.F[a.id] !== a.actFinish))) return;
    if (!detachedSchedule.audit(project, res).ok) return;
    const moved = acts.filter((a: any) => c.S[a.id] !== res.S[a.id]);
    ranked.push({ label, days: res.makespan, moved: moved.length, sources: moved.slice(0, 6).map((a: any) => a.id) });
  }
  add('Current priority', order);
  add('Latest finish', detachedSchedule.order(project, 'LFT', 1, c));
  add('Latest start', detachedSchedule.order(project, 'LST', 1, c));
  add('Most successors', detachedSchedule.order(project, 'MTS', 1, c));
  const eligible = !project.dataDate && acts.every((a: any) => !a.actStart && !a.actFinish && !a.pct && (!a.status || a.status === 'NotStart') && a.kind !== 'LOE' && !a.cstr?.type && !a.cstr2?.type && a.preds.every((p: any) => (!p.type || p.type === 'FS') && !p.lag));
  if (eligible && project.resources.length) {
    add('Learned priority', learnedOrder(project, c));
    if (acts.length <= 64 && acts.some((a: any) => a.dur > 0 && Object.keys(a.req || {}).length)) {
      const rl = detachedSchedule.searchPriority(project, { seed: 12, schedules: 100 });
      if (rl.ok && rl.verified) add('RL search', rl.order);
    }
  }
  return requireAgentWasm(
    'rankScheduleCandidates',
    wasmAgentSkedyCompare<Record<string, any>>({ fn: 'rank_schedule_candidates', candidates: ranked }),
  );
}
