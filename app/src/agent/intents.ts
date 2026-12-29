// Shared contract between the eval set (autoresearch) and the agent / what-if implementation.
// Names and intent shapes only — no logic. Both sides import from here so the eval never drifts
// from what the agent produces.

export type EditKind = 'multiply_duration' | 'add_duration_days' | 'set_duration' | 'delay_start' | 'add_lag_after' | 'add_lag_before' | 'set_resource' | 'set_constraint';

/** Edit kinds the rule parser produces today (agent.js resolveEditIntent). */
export const EDIT_KINDS: readonly EditKind[] = ['multiply_duration', 'add_duration_days', 'set_duration', 'delay_start', 'add_lag_after', 'add_lag_before', 'set_resource', 'set_constraint'];

/** The agent answers with a question instead of an edit (no scope, ambiguous value, two readings). */
export const CLARIFY_KIND = 'clarify' as const;

export type GenerativeKind = 'add_resource' | 'scale_resource' | 'resequence' | 'swap_order' | 'parallelise' | 'change_method' | 'weather_downtime' | 'compare' | 'generate' | 'mc_what_if';

/**
 * PlanLab / ALICE-style generative what-ifs. Each kind's intent object (what `scoreCase` compares):
 *   add_resource     { kind, name, cap, like }        another PLV / a second piling rig: a new resource row, `like` = resource id copied
 *   scale_resource   { kind, res, cap }               capacity of an existing resource set to `cap` (two crews in parallel = cap 2)
 *   resequence       { kind, ids, scope }             `ids` in the order they must run (FS chain), `scope` = the WBS / name they came from
 *   swap_order       { kind, a, b }                   b before a: the FS link a→b is reversed (jackets before topsides)
 *   parallelise      { kind, ids }                    drop the FS links between `ids` so they can overlap (resources permitting)
 *   change_method    { kind, ids, mode, scope? }      another method on the activities (`mode`: free text normalised lower-case); FEAT-15 `scope` =
 *                                                    the methods.js scope the sentence named (WBS 1.2, a code, a resource, a field, a saved filter)
 *   weather_downtime { kind, pct, res, cal }          productivity loss of `pct` % on a calendar (`cal`) or on a resource (`res`)
 *   compare          { kind, whatIfs }                 whatIfs = array of the intents above (or plain labels) to run side by side
 *   mc_what_if       { kind, pct, shape, scope, text } duration uncertainty of `pct` % (T-04-08): min 0, most likely pct, max 2 x pct of the affected durations
 *                                                      (`shape` tri | pert | uni), `scope` 'overall' | a WBS / activity label | 'res:<id>'; answered by a Monte Carlo
 *                                                      run on a COPY (P50 / P80 / P90 finish vs the deterministic finish), never an edit, so no Accept
 *   generate         { kind, vary, n, groups }          strategy generation; vary 'order' = order-only (durations, methods, vessel counts
 *                                                      as planned), n = how many, groups = explicit WBS / id tokens or null (GEN-016)
 */
export const GENERATIVE_KINDS: readonly GenerativeKind[] = ['add_resource', 'scale_resource', 'resequence', 'swap_order', 'parallelise', 'change_method', 'weather_downtime', 'compare', 'generate', 'mc_what_if'];

/** Fields compared per generative kind (order matters for `ids` and `whatIfs`). */
export const GENERATIVE_FIELDS: Record<GenerativeKind, readonly string[]> = {
  add_resource: ['name', 'cap', 'like'], scale_resource: ['res', 'cap'], resequence: ['ids', 'scope'], swap_order: ['a', 'b'],
  parallelise: ['ids'], change_method: ['ids', 'mode'], weather_downtime: ['pct', 'res', 'cal'], compare: ['whatIfs'], generate: ['vary', 'n', 'groups'], mc_what_if: ['pct', 'shape', 'scope'],
};

export type DashToolName = 'create_from_template' | 'add_widget' | 'remove_widget' | 'move_widget' | 'resize_widget' | 'set_query' | 'set_filters' | 'explain_widget' | 'format_widget' | 'paint_format' | 'set_page_style';

/**
 * DSH-030: the dashboard tools (dashboard/tools.js runDashTool). The chat (agent/dashChat.js) and later the solv CLI, MCP and WebMCP doors call
 * them by these names with arguments that passed normalizeDashArgs. Each returns { ok, proposal } (nothing changes before Accept) or, for
 * explain_widget, { ok, text }. format_widget (DFS-010) merges a format patch (dashboard/format.js) into one widget; paint_format (DFS-009) copies one tile's look onto the tiles of a page; set_page_style (DFS-020) sets a page's style, skin or light / dark. DASH_REFUSE: a request for a code tile (DSH-032), answered with the add-in path, never run.
 */
export const DASH_TOOLS: readonly DashToolName[] = ['create_from_template', 'add_widget', 'remove_widget', 'move_widget', 'resize_widget', 'set_query', 'set_filters', 'explain_widget', 'format_widget', 'paint_format', 'set_page_style'];
export const DASH_REFUSE = 'refuse_code' as const;
