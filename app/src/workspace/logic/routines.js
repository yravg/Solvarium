// Routines (AGT-005): a cadence or an event trigger, a list of tool steps, and an approval boundary. A routine runs unattended, so it may only use tools up to
// its approval tier; a step above it is BLOCKED and becomes a confirmation card the planner answers in the app. Pure logic; the window and the host
// supply exec(tool, args). Tiers here cover the tools a routine can name (read, propose, commit, export / send); the interactive agent's own tiers are F35's.
export const TIERS = ['T0', 'T1', 'T2', 'T3'];
export const TIER_LABEL = { T0: 'read', T1: 'propose', T2: 'commit', T3: 'export or send' };
export const TOOL_TIER = {
  read: 'T0', cpm: 'T0', query: 'T0', health_check: 'T0', kb_answer: 'T0',
  run_skill: 'T1', propose: 'T1', report_draft: 'T1',
  commit: 'T2', apply_changes: 'T2',
  export_xer: 'T3', export_report: 'T3', send_email: 'T3', share_link: 'T3', delete_version: 'T3',
};
export const tierOf = (tool) => TOOL_TIER[tool] || 'T3'; // an unknown tool is treated as the most dangerous
export const tierRank = (t) => Math.max(0, TIERS.indexOf(t));

export const CADENCES = ['hourly', 'daily', 'weekly', 'monthly'];
export const TRIGGERS = ['cadence', 'schedule-update', 'email'];

export function validateRoutine(r) {
  const e = [];
  if (!r || !String(r.name || '').trim()) e.push('name missing');
  if (!r || !TRIGGERS.includes(r.trigger)) e.push('trigger is one of ' + TRIGGERS.join(', '));
  if (r && r.trigger === 'cadence' && !CADENCES.includes(r.cadence)) e.push('cadence is one of ' + CADENCES.join(', '));
  if (!r || !Array.isArray(r.steps) || !r.steps.length) e.push('a routine needs at least one step');
  else if (r.steps.some(s => !s || !s.tool)) e.push('every step names a tool');
  if (r && r.maxTier && !TIERS.includes(r.maxTier)) e.push('maxTier is one of ' + TIERS.join(', '));
  return e;
}
export const makeRoutine = (d) => {
  const e = validateRoutine(d); if (e.length) throw new Error(e.join('; '));
  return { id: d.id, name: d.name.trim(), trigger: d.trigger, cadence: d.cadence || null, steps: d.steps.map(s => ({ tool: s.tool, args: s.args || {} })), maxTier: d.maxTier || 'T1', enabled: d.enabled !== false };
};

const HOUR = 3600e3, STEP = { hourly: HOUR, daily: 24 * HOUR, weekly: 7 * 24 * HOUR };
/** Next due time (ms) of a cadence routine after its last run; the first run is due at once. Monthly = same day next month (clamped). */
export function nextDue(r, lastRunMs) {
  if (r.trigger !== 'cadence' || !r.enabled) return null;
  if (lastRunMs == null) return 0;
  if (r.cadence === 'monthly') { const d = new Date(lastRunMs); const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 0)).getUTCDate(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, Math.min(d.getUTCDate(), m), d.getUTCHours(), d.getUTCMinutes()); }
  return lastRunMs + STEP[r.cadence];
}
export const dueNow = (r, lastRunMs, nowMs) => { const d = nextDue(r, lastRunMs); return d != null && nowMs >= d; };
/** Routines to run for an event ({ kind: 'schedule-update' | 'email' }) or, with no event, the cadence ones that are due. */
export function dueRoutines(list, nowMs, lastRuns = {}, event = null) {
  return list.filter(r => r.enabled && (event ? r.trigger === event.kind : dueNow(r, lastRuns[r.id] ?? null, nowMs)));
}

/**
 * Runs the steps in order with exec(tool, args) -> result. A step above routine.maxTier is not run: it returns a confirm card and the routine stops
 * there ('awaiting-approval'); the steps before it have run, the steps after it have not. Nothing above the boundary ever runs from a routine.
 */
export async function runRoutine(r, exec) {
  const steps = [];
  for (const s of r.steps) {
    const tier = tierOf(s.tool);
    if (tierRank(tier) > tierRank(r.maxTier)) {
      steps.push({ tool: s.tool, tier, status: 'blocked', card: confirmCard(r, s, tier) });
      return { status: 'awaiting-approval', steps };
    }
    try { steps.push({ tool: s.tool, tier, status: 'ran', result: await exec(s.tool, s.args) }); } catch (e) { steps.push({ tool: s.tool, tier, status: 'failed', error: String((e && e.message) || e) }); return { status: 'failed', steps }; }
  }
  return { status: 'done', steps };
}
export const confirmCard = (r, s, tier) => ({
  id: 'routine:' + r.id + ':' + s.tool, question: `The routine "${r.name}" wants to ${s.tool.replace(/_/g, ' ')} (${tier}, ${TIER_LABEL[tier]}). Routines may only go up to ${r.maxTier}. Confirm here in the app to run it once.`,
  options: [{ id: 'confirm', label: 'Confirm and run it now', recommended: false }, { id: 'skip', label: 'Skip this step', recommended: true }], routine: r.id, tool: s.tool,
});
