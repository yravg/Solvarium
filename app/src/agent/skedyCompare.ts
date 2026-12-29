import { airl, auditSchedule, makeOrder, solveCPM } from '../engine/engine.js';
import { solveRcpspRlJs } from '../engine/rcpspRl.js';

const weights = [-0.7988825730223476, -0.05401001012401314, 0.2169475274969566, -0.026788738858670842, 0.23297537215471256, -0.07748602461457035, 0.4442939211268086, 0.2310995255717447];

function learnedOrder(p: any, c: any) {
  const acts = p.activities;
  const children = new Map<any, any>(acts.map((a: any) => [a.id, [] as any[]]));
  for (const a of acts) for (const pred of a.preds) children.get(pred.id).push(a.id);
  const pressure = p.resources.map((r: any) => acts.reduce((sum: any, a: any) => sum + (a.req?.[r.id] || 0) * a.dur / r.cap, 0) / Math.max(1, c.makespan));
  const rows = acts.map((a: any) => {
    const direct = children.get(a.id), queue = [...direct], seen = new Set<any>();
    while (queue.length) {
      const id = queue.pop();
      if (!seen.has(id)) { seen.add(id); queue.push(...children.get(id)); }
    }
    const demand = p.resources.map((r: any) => (a.req?.[r.id] || 0) / r.cap);
    return { id: a.id, x: [c.LF[a.id], c.TF[a.id], a.dur, direct.length, Math.max(0, ...demand), demand.reduce((s: any, v: any) => s + v, 0), seen.size, demand.reduce((s: any, v: any, i: any) => s + v * pressure[i], 0)] };
  });
  const scale = weights.map((_, i) => Math.max(1e-6, ...rows.map((row: any) => row.x[i])));
  for (const row of rows) row.score = row.x.reduce((s: any, v: any, i: any) => s + v / scale[i] * weights[i], 0);
  return rows.sort((a: any, b: any) => b.score - a.score || c.ES[a.id] - c.ES[b.id] || String(a.id).localeCompare(String(b.id))).map((row: any) => row.id);
}

export function compareSchedules(project: any, order: any) {
  const acts = project.activities, ids = new Set(acts.map((a: any) => a.id));
  const fail = (summary: any) => ({ ok: false, summary, sources: [] });
  if (!acts.length || acts.length > 150 || project.resources.length > 60) return fail('Quick comparison supports 1–150 activities and up to 60 resources. Use the full leveling workspace for larger projects.');
  if (ids.size !== acts.length || acts.some((a: any) => a.preds.some((pred: any) => !ids.has(pred.id)))) return fail('Resolve missing links or duplicate activity IDs before comparing.');
  if (project.resources.some((r: any) => !(r.cap > 0)) || acts.some((a: any) => Object.keys(a.req || {}).some(id => !project.resources.some((r: any) => r.id === id)))) return fail('Check resource assignments and capacities before comparing.');
  const c = solveCPM(project);
  if (!c.ok) return fail('Resolve schedule logic errors before comparing.');
  const ranked: any[] = [];
  function add(label: any, priority: any) {
    if (!Array.isArray(priority) || priority.length !== ids.size || new Set(priority).size !== ids.size || priority.some(id => !ids.has(id))) return;
    const res: any = airl(project, priority);
    if (!res.ok || !Number.isFinite(res.makespan) || res.violations?.length || res.overloads?.length) return;
    if (acts.some((a: any) => !Number.isFinite(res.S[a.id]) || !Number.isFinite(res.F[a.id]) || (a.actStart != null && res.S[a.id] !== a.actStart) || (a.actFinish != null && res.F[a.id] !== a.actFinish))) return;
    if (!auditSchedule(project, res).ok) return;
    const moved = acts.filter((a: any) => c.S[a.id] !== res.S[a.id]);
    ranked.push({ label, days: res.makespan, moved: moved.length, sources: moved.slice(0, 6).map((a: any) => a.id) });
  }
  add('Current priority', order);
  add('Latest finish', makeOrder(project, 'LFT', 1, c));
  add('Latest start', makeOrder(project, 'LST', 1, c));
  add('Most successors', makeOrder(project, 'MTS', 1, c));
  const eligible = !project.dataDate && acts.every((a: any) => !a.actStart && !a.actFinish && !a.pct && (!a.status || a.status === 'NotStart') && a.kind !== 'LOE' && !a.cstr?.type && !a.cstr2?.type && a.preds.every((p: any) => (!p.type || p.type === 'FS') && !p.lag));
  if (eligible && project.resources.length) {
    add('Learned priority', learnedOrder(project, c));
    if (acts.length <= 64 && acts.some((a: any) => a.dur > 0 && Object.keys(a.req || {}).length)) {
      const rl = solveRcpspRlJs(project, { seed: 12, schedules: 100 });
      if (rl.ok && rl.verified) add('RL search', rl.order);
    }
  }
  ranked.sort((a, b) => a.days - b.days || a.moved - b.moved);
  if (!ranked.length) return fail('No candidate passed the schedule checks. Review actual dates, constraints and resource limits. Nothing changed.');
  const best = ranked[0];
  const lines = ranked.map(x => `${x.label}: day ${x.days}`).join(' · ');
  return { ok: true, ranked, sources: best.sources, summary: `Best checked: ${best.label}, finish day ${best.days}. ${best.moved} starts differ from CPM. ${lines}. No changes applied.` };
}
