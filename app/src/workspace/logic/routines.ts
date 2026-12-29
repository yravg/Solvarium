// Routines (AGT-005): a cadence or an event trigger, a list of tool steps, and an approval boundary. A routine runs unattended, so it may only use tools up to
// its approval tier; a step above it is BLOCKED and becomes a confirmation card the planner answers in the app. Pure logic; the window and the host
// supply exec(tool, args). The tier table (agent/tiers.js) is shared with the chat agent.
import { TIERS, TIER_LABEL, tierOf, tierRank } from '../../agent/tiers.ts';
export { TIERS, TIER_LABEL, TOOL_TIER, tierOf, tierRank } from '../../agent/tiers.ts'; // one table for routines and the chat agent (AGT-002)

export type RoutineCadence = 'hourly' | 'daily' | 'weekly' | 'monthly';
export type RoutineTrigger = 'cadence' | 'schedule-update' | 'email';

export interface RoutineStep {
  tool: string;
  args: Record<string, any>;
}

export interface Routine {
  id: string;
  name?: string;
  trigger: RoutineTrigger | string;
  cadence?: RoutineCadence | string | null;
  steps: RoutineStep[];
  maxTier: string;
  enabled: boolean;
  [k: string]: any;
}

export interface RoutineConfirmCard {
  id: string;
  question: string;
  options: Array<{ id: string; label: string; recommended: boolean }>;
  routine: string;
  tool: string;
}

export interface RoutineRunStep {
  tool: string;
  tier: string;
  status: 'blocked' | 'ran' | 'failed';
  card?: RoutineConfirmCard;
  result?: any;
  error?: string;
}

export interface RoutineRunResult {
  status: 'awaiting-approval' | 'failed' | 'done';
  steps: RoutineRunStep[];
}

export interface RoutineEvent {
  id?: string;
  kind: string;
}

export const CADENCES: readonly string[] = ['hourly', 'daily', 'weekly', 'monthly'];
export const TRIGGERS: readonly string[] = ['cadence', 'schedule-update', 'email'];

export function validateRoutine(r: any): string[] {
  const e: string[] = [];
  if (!r || !String(r.name || '').trim()) e.push('name missing');
  if (!r || !TRIGGERS.includes(r.trigger)) e.push('trigger is one of ' + TRIGGERS.join(', '));
  if (r && r.trigger === 'cadence' && !CADENCES.includes(r.cadence)) e.push('cadence is one of ' + CADENCES.join(', '));
  if (!r || !Array.isArray(r.steps) || !r.steps.length) e.push('a routine needs at least one step');
  else if (r.steps.some((s: any) => !s || !s.tool)) e.push('every step names a tool');
  if (r && r.maxTier && !TIERS.includes(r.maxTier)) e.push('maxTier is one of ' + TIERS.join(', '));
  return e;
}
export const makeRoutine = (d: any): Routine => {
  const e = validateRoutine(d); if (e.length) throw new Error(e.join('; '));
  return { id: d.id, name: d.name.trim(), trigger: d.trigger, cadence: d.cadence || null, steps: d.steps.map((s: any) => ({ tool: s.tool, args: s.args || {} })), maxTier: d.maxTier || 'T1', enabled: d.enabled !== false };
};

const HOUR = 3600e3, STEP: Record<string, number> = { hourly: HOUR, daily: 24 * HOUR, weekly: 7 * 24 * HOUR };
/** Next due time (ms) of a cadence routine after its last run; the first run is due at once. Monthly = same day next month (clamped). */
export function nextDue(r: Routine, lastRunMs: number | null | undefined): number | null {
  if (r.trigger !== 'cadence' || !r.enabled) return null;
  if (lastRunMs == null) return 0;
  if (r.cadence === 'monthly') { const d = new Date(lastRunMs); const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 0)).getUTCDate(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, Math.min(d.getUTCDate(), m), d.getUTCHours(), d.getUTCMinutes()); }
  return lastRunMs + STEP[r.cadence || 'daily'];
}
export const dueNow = (r: Routine, lastRunMs: number | null | undefined, nowMs: number): boolean => { const d = nextDue(r, lastRunMs); return d != null && nowMs >= d; };
/** Routines to run for an event ({ kind: 'schedule-update' | 'email' }) or, with no event, the cadence ones that are due. */
export function dueRoutines(list: Routine[], nowMs: number, lastRuns: Record<string, number> = {}, event: RoutineEvent | null = null): Routine[] {
  return list.filter(r => r.enabled && (event ? r.trigger === event.kind : dueNow(r, lastRuns[r.id] ?? null, nowMs)));
}

/**
 * Runs the steps in order with exec(tool, args) -> result. A step above routine.maxTier is not run: it returns a confirm card and the routine stops
 * there ('awaiting-approval'); the steps before it have run, the steps after it have not. Nothing above the boundary ever runs from a routine.
 */
export async function runRoutine(r: Routine, exec: (tool: string, args: Record<string, any>) => any): Promise<RoutineRunResult> {
  const steps: RoutineRunStep[] = [];
  for (const s of r.steps) {
    const tier = tierOf(s.tool);
    if (tierRank(tier) > tierRank(r.maxTier as any)) {
      steps.push({ tool: s.tool, tier, status: 'blocked', card: confirmCard(r, s, tier) });
      return { status: 'awaiting-approval', steps };
    }
    try { steps.push({ tool: s.tool, tier, status: 'ran', result: await exec(s.tool, s.args) }); } catch (e: any) { steps.push({ tool: s.tool, tier, status: 'failed', error: String((e && e.message) || e) }); return { status: 'failed', steps }; }
  }
  return { status: 'done', steps };
}
/** ENG-004: the waiting trigger events -> the routines to start. One run per routine per kind, whatever the number of events of that kind (three mails make one
 *  run, the routine reads the inbox itself). Cadence events only count for cadence routines that are due, so a host that fires hourly cannot make a weekly routine
 *  run hourly. -> { run: [routine], ids: [event ids to take] } */
export function routinesForEvents(list: any[], events: RoutineEvent[], lastRuns: Record<string, number> = {}, nowMs = Date.now()): { run: any[]; ids: any[] } {
  const kinds = [...new Set(events.map(e => e.kind))], run: Routine[] = [];
  for (const k of kinds) for (const r of dueRoutines(list, nowMs, lastRuns, k === 'cadence' ? null : { kind: k })) if (!run.includes(r) && (k !== 'cadence' || r.trigger === 'cadence')) run.push(r);
  return { run, ids: events.map(e => e.id) };
}
export const confirmCard = (r: Routine, s: RoutineStep, tier: string): RoutineConfirmCard => ({
  id: 'routine:' + r.id + ':' + s.tool, question: `The routine "${r.name}" wants to ${s.tool.replace(/_/g, ' ')} (${tier}, ${(TIER_LABEL as Record<string, string>)[tier]}). Routines may only go up to ${r.maxTier}. Confirm here in the app to run it once.`,
  options: [{ id: 'confirm', label: 'Confirm and run it now', recommended: false }, { id: 'skip', label: 'Skip this step', recommended: true }], routine: r.id, tool: s.tool,
});
