// SchedGen enrichment Accept: apply an enrichProposal to a project in one pure step (the chat's plan_fix Accept commits it as one undo step).
// Kept apart from enrich.ts so the chat's Accept path loads no library. A field the project already holds is never overwritten: a crew lands only on
// an activity with no resource demand, a user field, formula, filter or script only when its code / name is new, a link only when its row is ticked.
//
// Contract
//   applyEnrichment(project, proposal, { links: [activity id] }) -> new project (resources appended, req of crew rows, preds of ticked link rows,
//     ext.SG / F49 / F108 / F24 / F71 merged)
import { wasmSchedgenApplyPlan } from '../../engine/analysisWasmBridge.ts';

export interface EnrichmentRow {
  id: string;
  name: string;
  field: 'type' | 'qty' | 'crew' | 'cost' | 'tp' | 'link';
  before: any;
  after: any;
  reason: string;
  apply: boolean;
}

export interface EnrichmentProposal {
  ok?: boolean;
  industry?: string;
  rows?: EnrichmentRow[];
  resources?: Array<{ id: string; name: string; cap: number; rate: number; kind?: string }>;
  ext?: Record<string, any>;
  flags?: string[];
  versions?: Array<{ no: number; dataDate: number; done: number; active: number }>;
  summary?: string;
  [k: string]: unknown;
}

export function applyEnrichment<P extends { activities: any[]; resources?: any[]; ext?: Record<string, any> }>(project: P, proposal: EnrichmentProposal, { links = [] }: { links?: string[] } = {}): P {
  const tick = new Set(links), rows = (proposal && proposal.rows) || [], ext = project.ext || {}, add = proposal.ext || {};
  const actIdx = new Map(project.activities.map((a: any, i: number) => [a.id, i]));
  const actHasReq = new Uint8Array(project.activities.map((a: any) => (Object.values(a.req || {}).some((n: any) => n > 0) ? 1 : 0)));
  const nr = rows.length;
  const rAct = new Int32Array(nr), rKind = new Uint8Array(nr), rApply = new Uint8Array(nr), rTick = new Uint8Array(nr), rDup = new Uint8Array(nr);
  for (let i = 0; i < nr; i++) {
    const r = rows[i], ai = actIdx.get(r.id);
    rAct[i] = ai == null ? -1 : ai;
    rKind[i] = r.field === 'crew' ? 1 : r.field === 'link' ? 2 : 0;
    rApply[i] = r.apply ? 1 : 0;
    rTick[i] = r.field === 'link' && tick.has(r.id) && r.after ? 1 : 0;
    rDup[i] = ai != null && r.field === 'link' && r.after && (project.activities[ai].preds || []).some((p: any) => p.id === r.after.id) ? 1 : 0;
  }
  const wPlan = nr ? wasmSchedgenApplyPlan(actHasReq, rAct, rKind, rApply, rTick, rDup) : null;
  const acts = project.activities.map((a: any, ai: number) => {
    if (wPlan) {
      let b: any = null;
      for (let i = 0; i < nr; i++) {
        if (rAct[i] !== ai || wPlan[i] === 0) continue;
        if (!b) b = { ...a, preds: [...(a.preds || [])], req: { ...(a.req || {}) } };
        if (wPlan[i] === 1) b.req = { ...rows[i].after };
        else if (wPlan[i] === 2 && !b.preds.some((p: any) => p.id === rows[i].after.id)) b.preds.push({ id: rows[i].after.id, type: rows[i].after.type || 'FS', lag: rows[i].after.lag || 0 });
      }
      return b || a;
    }
    const mine = rows.filter(r => r.id === a.id && (r.field === 'crew' ? r.apply : r.field === 'link' ? tick.has(a.id) && r.after : false));
    if (!mine.length) return a;
    const b = { ...a, preds: [...(a.preds || [])], req: { ...(a.req || {}) } };
    for (const r of mine) {
      if (r.field === 'crew' && !Object.values(a.req || {}).some((n: any) => n > 0)) b.req = { ...r.after };
      if (r.field === 'link' && !b.preds.some((p: any) => p.id === r.after.id)) b.preds.push({ id: r.after.id, type: r.after.type || 'FS', lag: r.after.lag || 0 });
    }
    return b;
  });
  const have = new Set((project.resources || []).map((r: any) => r.id)), used = new Set(acts.flatMap((a: any) => Object.keys(a.req || {})));
  const resources = [...(project.resources || []), ...(proposal.resources || []).filter(r => !have.has(r.id) && used.has(r.id))];
  const f49 = ext.F49 || { fields: [], values: {}, renames: {} }, codes = new Set((f49.fields || []).map((f: any) => f.code)), values: Record<string, any> = { ...(f49.values || {}) };
  for (const [id, v] of Object.entries((add.F49 || {}).values || {})) values[id] = { ...(v as Record<string, any>), ...(values[id] || {}) };
  const rows108: any[] = (ext.F108 && ext.F108.rows) || [], c108 = new Set(rows108.map(r => r.code)), nextId = rows108.reduce((m, r) => Math.max(m, r.id), 0);
  const saved: any[] = (ext.F24 && ext.F24.saved) || [], names = new Set(saved.map(s => s.name)), scripts: any[] = (ext.F71 && ext.F71.scripts) || [], sids = new Set(scripts.map(s => s.id));
  const sgOld = ext.SG || {}, sgActs: Record<string, any> = { ...((add.SG || {}).acts || {}) };
  for (const [id, x] of Object.entries(sgOld.acts || {})) sgActs[id] = { ...(sgActs[id] || {}), ...(x as Record<string, any>) };
  return {
    ...project, resources, activities: acts,
    ext: {
      ...ext,
      SG: { ...(add.SG || {}), ...sgOld, acts: sgActs },
      F49: { ...f49, fields: [...(f49.fields || []), ...((add.F49 || {}).fields || []).filter((f: any) => !codes.has(f.code))], values },
      F108: { ...(ext.F108 || {}), rows: [...rows108, ...((add.F108 || {}).rows || []).filter((r: any) => !c108.has(r.code)).map((r: any, i: number) => ({ ...r, id: nextId + i + 1 }))] },
      F24: { ...(ext.F24 || {}), saved: [...saved, ...((add.F24 || {}).saved || []).filter((s: any) => !names.has(s.name))] },
      F71: { ...(ext.F71 || {}), scripts: [...scripts, ...((add.F71 || {}).scripts || []).filter((s: any) => !sids.has(s.id))] },
    },
  };
}
