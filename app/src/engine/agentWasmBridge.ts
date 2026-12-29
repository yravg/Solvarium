// Strict TypeScript WASM bridge for Wave 1-5 Rust agent, plugin, state, and engine modules in solvarium-wasm.
// Wires into engineApi's sync Node WASM auto-load (PR #279) while respecting SOLV_ENGINE=js / ?engine=js opt-out.
import { engineApi } from './engineApi.js';

interface WasmRawResult {
  ok: boolean;
  fallback: boolean;
  value: unknown;
}

interface WasmEngineDoor {
  enabled: () => boolean;
  isIoLoaded: () => boolean;
  load: (mod?: unknown) => Promise<boolean>;
  loadNodeSync: () => boolean;
  ioRawCall: (fnName: string, args: unknown[]) => WasmRawResult;
}

const door: WasmEngineDoor = {
  enabled: () => (engineApi as unknown as WasmEngineDoor).enabled(),
  isIoLoaded: () => (engineApi as unknown as WasmEngineDoor).isIoLoaded(),
  load: (mod) => (engineApi as unknown as WasmEngineDoor).load(mod),
  loadNodeSync: () => (engineApi as unknown as WasmEngineDoor).loadNodeSync(),
  ioRawCall: (fnName, args) =>
    (engineApi as unknown as WasmEngineDoor).ioRawCall(fnName, args),
};

export function ensureAgentWasm(): boolean {
  if (!door.enabled()) return false;
  if (door.isIoLoaded()) return true;
  return door.loadNodeSync();
}

export function preloadAgentWasm(): Promise<boolean> {
  if (!door.enabled()) return Promise.resolve(false);
  if (door.isIoLoaded() || door.loadNodeSync()) return Promise.resolve(true);
  return door.load();
}

export function requireAgentWasm<T>(op: string, result: T | null, preBootFallback?: () => T): T {
  if (result !== null) return result;
  if (!door.enabled()) {
    throw new Error(`[agentWasm] ${op} requires Rust/WASM (disabled via SOLV_ENGINE=js or ?engine=js)`);
  }
  if (typeof globalThis.window !== 'undefined' && !door.isIoLoaded() && typeof preBootFallback === 'function') {
    void door.load();
    return preBootFallback();
  }
  throw new Error(`[agentWasm] ${op} requires solvarium-wasm (run: node scripts/build-engine-wasm.mjs)`);
}

export function requireAgentWasmNullable<T>(
  op: string,
  result: T | null,
  preBootFallback?: () => T | null,
): T | null {
  if (result !== null) return result;
  if (!door.enabled()) {
    throw new Error(`[agentWasm] ${op} requires Rust/WASM (disabled via SOLV_ENGINE=js or ?engine=js)`);
  }
  if (ensureAgentWasm()) return null;
  if (typeof globalThis.window !== 'undefined' && typeof preBootFallback === 'function') {
    void door.load();
    return preBootFallback();
  }
  throw new Error(`[agentWasm] ${op} requires solvarium-wasm (run: node scripts/build-engine-wasm.mjs)`);
}

export function isAgentWasmEnabled(): boolean {
  return door.enabled();
}

export function isAgentWasmReady(): boolean {
  if (!ensureAgentWasm()) return false;
  const res = door.ioRawCall('agent_tier_of', ['read']);
  return res.ok && res.value === 'T0';
}

function callJson<T>(fnName: string, args: unknown[]): T | null {
  if (!ensureAgentWasm()) return null;
  const res = door.ioRawCall(fnName, args);
  if (!res.ok || typeof res.value !== 'string' || !res.value) return null;
  try {
    return JSON.parse(res.value) as T;
  } catch {
    return null;
  }
}

function callPayload<T>(fnName: string, payload: unknown): T | null {
  if (!ensureAgentWasm()) return null;
  let encoded: string;
  try {
    encoded = JSON.stringify(payload ?? {});
  } catch {
    return null;
  }
  return callJson<T>(fnName, [encoded]);
}

function callString(fnName: string, args: unknown[]): string | null {
  if (!ensureAgentWasm()) return null;
  const res = door.ioRawCall(fnName, args);
  if (!res.ok || typeof res.value !== 'string') return null;
  return res.value;
}

function callNumber(fnName: string, args: unknown[]): number | null {
  if (!ensureAgentWasm()) return null;
  const res = door.ioRawCall(fnName, args);
  if (!res.ok || typeof res.value !== 'number') return null;
  return res.value;
}

function callBool(fnName: string, args: unknown[]): boolean | null {
  if (!ensureAgentWasm()) return null;
  const res = door.ioRawCall(fnName, args);
  if (!res.ok || typeof res.value !== 'boolean') return null;
  return res.value;
}

export function wasmAgentDispatch<T = unknown>(op: string, payload: unknown): T | null {
  return callPayload<T>('agent_wasm_dispatch', { op, payload });
}

export function wasmAgentBatch<T = unknown>(
  items: Array<{ op: string; payload: unknown }>,
): T[] | null {
  return callPayload<T[]>('agent_wasm_batch', items);
}

export function wasmAgentBenchBatch(
  items: Array<{ op: string; payload: unknown }>,
  iters: number,
): number | null {
  if (!door.enabled()) return null;
  let encoded: string;
  try {
    encoded = JSON.stringify(items);
  } catch {
    return null;
  }
  return callNumber('agent_wasm_bench_batch', [encoded, iters]);
}

export const wasmValidateProject = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_validate_project', p);
export const wasmValidateDiff = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_validate_diff', p);
export const wasmFindCycle = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_find_cycle', p);
export const wasmHasResourceDemand = <T = boolean>(p: unknown): T | null => callPayload<T>('agent_has_resource_demand', p);
export const wasmPluginManifestParse = <T = unknown>(p: unknown): T | null => callPayload<T>('plugin_manifest_parse', p);
export const wasmPluginManifestValidate = <T = unknown>(p: unknown): T | null => callPayload<T>('plugin_manifest_validate', p);
export const wasmPluginManifestHelpers = <T = unknown>(p: unknown): T | null => callPayload<T>('plugin_manifest_helpers', p);
export const wasmPluginPolicyEval = <T = unknown>(p: unknown): T | null => callPayload<T>('plugin_policy_eval', p);
export const wasmPluginScanPackage = <T = unknown>(p: unknown): T | null => callPayload<T>('plugin_scan_package', p);
export const wasmPluginViewTree = <T = unknown>(p: unknown): T | null => callPayload<T>('plugin_view_tree', p);
export const wasmPluginSolverContract = <T = unknown>(p: unknown): T | null => callPayload<T>('plugin_solver_contract', p);
export const wasmAgentTiers = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_tiers', p);
export const wasmAgentSanitize = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_sanitize', p);
export const wasmAgentMentions = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_mentions', p);
export const wasmAgentMemorySimilarity = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_memory_similarity', p);
export const wasmAgentMemoryRecall = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_memory_recall', p);

export const wasmPluginRulePoints = <T = unknown>(p: unknown): T | null => callPayload<T>('plugin_rule_points', p);
export const wasmPluginEngineRuleScan = <T = unknown>(p: unknown): T | null => callPayload<T>('plugin_engine_rule_scan', p);
export const wasmPluginCmdDiff = <T = unknown>(p: unknown): T | null => callPayload<T>('plugin_cmd_diff', p);
export const wasmPluginSharedCore = <T = unknown>(p: unknown): T | null => callPayload<T>('plugin_shared_core', p);
export const wasmPluginCommands = <T = unknown>(p: unknown): T | null => callPayload<T>('plugin_commands', p);
export const wasmEngineViewUrl = <T = unknown>(p: unknown): T | null => callPayload<T>('engine_view_url', p);
export const wasmAgentBrain = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_brain', p);
export const wasmAgentWording = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_wording', p);
export const wasmAgentShorthand = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_shorthand', p);
export const wasmAgentIntents = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_intents', p);
export const wasmAgentSummary = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_summary', p);
export const wasmAgentExploreDeep = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_explore_deep', p);
export const wasmAgentDocsBlock = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_docs_block', p);
export const wasmAgentPlannerPolicy = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_planner_policy', p);
export const wasmAgentKeyOutputs = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_key_outputs', p);
export const wasmAgentFollowUp = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_follow_up', p);

export const wasmPluginMakeMod = <T = unknown>(p: unknown): T | null => callPayload<T>('plugin_make_mod', p);
export const wasmPluginGuard = <T = unknown>(p: unknown): T | null => callPayload<T>('plugin_guard', p);
export const wasmPluginWasmRule = <T = unknown>(p: unknown): T | null => callPayload<T>('plugin_wasm_rule', p);
export const wasmPluginExtEdits = <T = unknown>(p: unknown): T | null => callPayload<T>('plugin_ext_edits', p);
export const wasmPluginDevEditor = <T = unknown>(p: unknown): T | null => callPayload<T>('plugin_dev_editor', p);
export const wasmEngineArcl = <T = unknown>(p: unknown): T | null => callPayload<T>('engine_arcl', p);
export const wasmAgentSystemOne = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_system_one', p);
export const wasmAgentBuilderScore = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_builder_score', p);
export const wasmAgentJevEdit = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_jev_edit', p);
export const wasmAgentCompareDrop = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_compare_drop', p);
export const wasmAgentProgressAttach = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_progress_attach', p);
export const wasmAgentCostActuals = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_cost_actuals', p);
export const wasmAgentFileRole = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_file_role', p);
export const wasmAgentDocRisks = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_doc_risks', p);
export const wasmAgentFirstLook = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_first_look', p);
export const wasmAgentPeriodUpdate = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_period_update', p);
export const wasmAgentSteps = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_steps', p);
export const wasmAgentSubMerge = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_sub_merge', p);
export const wasmAgentSpiderAnswers = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_spider_answers', p);
export const wasmAgentPlannerChecks = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_planner_checks', p);

export const wasmAgentNamedActs = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_named_acts', p);
export const wasmAgentIndustryScheme = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_industry_scheme', p);
export const wasmAgentCheckReply = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_check_reply', p);
export const wasmAgentSkedyCompare = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_skedy_compare', p);
export const wasmAgentScheduleApi = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_schedule_api', p);
export const wasmAgentInsights = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_insights', p);
export const wasmAgentSkillEval = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_skill_eval', p);
export const wasmAgentProgressFiles = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_progress_files', p);
export const wasmAgentContextRead = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_context_read', p);
export const wasmAgentDelayEvents = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_delay_events', p);
export const wasmAgentCatalogue = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_catalogue', p);
export const wasmAgentSources = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_sources', p);
export const wasmAgentScheduleBuilder = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_schedule_builder', p);
export const wasmAgentAnswers = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_answers', p);
export const wasmAgentExplore = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_explore', p);
export const wasmAgentSimplePlaybooks = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_simple_playbooks', p);
export const wasmAgentCostControl = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_cost_control', p);
export const wasmAgentControlAnswers = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_control_answers', p);
export const wasmAgentAnalysisLive = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_analysis_live', p);

export const wasmAgentScenarioRun = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_scenario_run', p);
export const wasmAgentPlannerCadence = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_planner_cadence', p);
export const wasmAgentTemplates = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_templates', p);
export const wasmAgentClaims = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_claims', p);
export const wasmAgentAnalysisTools = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_analysis_tools', p);
export const wasmAgentCore = <T = unknown>(p: unknown): T | null => callPayload<T>('agent_core', p);

export const wasmTierOf = (tool: string): string | null => callString('agent_tier_of', [tool]);
export const wasmTierRank = (tier: string): number | null => callNumber('agent_tier_rank', [tier]);
export const wasmCallerMax = (caller: string): string | null => callString('agent_caller_max', [caller]);
export const wasmToolGate = <T = unknown>(tool: string, caller: string): T | null => callJson<T>('agent_tool_gate_call', [tool, caller]);
export const wasmSanitizeText = <T = unknown>(text: string): T | null => callJson<T>('agent_sanitize_text', [text]);
export const wasmFindViolations = <T = unknown>(text: string): T | null => callJson<T>('agent_find_violations_json', [text]);
export const wasmExpandShorthand = (text: string): string | null => callString('agent_expand_shorthand_text', [text]);
export const wasmPhraseScope = <T = unknown>(project: unknown, text: string): T | null => callJson<T>('agent_phrase_scope_json', [JSON.stringify(project ?? null), text]);
export const wasmDetectAnalysisIntent = <T = unknown>(text: string): T | null => callJson<T>('agent_detect_analysis_intent_json', [text]);
export const wasmPresetQuestion = (template: string, project?: unknown): string | null => callString('agent_preset_question_text', [template, project ? JSON.stringify(project) : '']);
export const wasmParseSegments = <T = unknown>(text: string): T | null => callJson<T>('agent_parse_segments_json', [text]);
export const wasmTrailingQuery = <T = unknown>(text: string): T | null => callJson<T>('agent_trailing_query_json', [text]);
export const wasmAtQuery = <T = unknown>(text: string): T | null => callJson<T>('agent_at_query_json', [text]);
export const wasmSplitAtMentions = <T = unknown>(text: string, roster: string[]): T | null => callJson<T>('agent_split_at_mentions_json', [text, JSON.stringify(roster)]);
export const wasmAgentMentionsList = <T = unknown>(text: string, roster: string[]): T | null => callJson<T>('agent_mentions_list_json', [text, JSON.stringify(roster)]);
export const wasmStripAgentMentions = (text: string, roster: string[]): string | null => callString('agent_strip_mentions_text', [text, JSON.stringify(roster)]);
export const wasmTokenize = <T = string[]>(text: string): T | null => callJson<T>('agent_tokenize_json', [text]);
export const wasmGuessOp = (text: string): string | null => callString('agent_guess_op_text', [text]);
export const wasmCsvCell = (val: string): string | null => callString('agent_csv_cell_text', [val]);
export const wasmLastAnswerKey = (messages: unknown[]): string | null => callString('agent_last_answer_key_text', [JSON.stringify(messages)]);
export const wasmCarryRoute = (lastKey: string, text: string): string | null => callString('agent_carry_route_text', [lastKey, text]);
export const wasmAnswerKey = (messages: unknown[], msg: string): string | null => callString('agent_answer_key_text', [JSON.stringify(messages), msg]);
export const wasmSheetKind = (grid: unknown[][]): string | null => callString('agent_sheet_kind_text', [JSON.stringify(grid)]);
export const wasmClassifyQuery = <T = unknown>(text: string, ctx?: unknown): T | null => callJson<T>('agent_classify_query_json', [text, ctx ? JSON.stringify(ctx) : '']);
export const wasmClaimRoute = (text: string): string | null => callString('agent_claim_route_text', [text]);
export const wasmClaimModule = (key: string): string | null => callString('agent_claim_module_text', [key]);
export const wasmClaimHorizon = <T = unknown>(text: string): T | null => callJson<T>('agent_claim_horizon_json', [text]);
export const wasmCoreDetectIntent = <T = unknown>(text: string): T | null => callJson<T>('agent_core_detect_intent_json', [text]);
export const wasmPluginIsKey = (k: string): boolean | null => callBool('plugin_is_key_bool', [k]);
export const wasmPluginIsSemver = (v: string): boolean | null => callBool('plugin_is_semver_bool', [v]);
export const wasmPluginSemverCmp = (a: string, b: string): number | null => callNumber('plugin_semver_cmp_i32', [a, b]);
export const wasmPluginScopeTier = (scope: string): string | null => callString('plugin_scope_tier_text', [scope]);
export const wasmPluginPathError = (path: string): string | null => callString('plugin_path_error_text', [path]);
export const wasmPluginCanonHotkey = (hk: string): string | null => callString('plugin_canon_hotkey_text', [hk]);
export const wasmPluginCommandId = (pluginId: string, name: string): string | null => callString('plugin_command_id_text', [pluginId, name]);
export const wasmPluginScanRuleCode = <T = unknown>(code: string): T | null => callJson<T>('plugin_scan_rule_code_json', [code]);
export const wasmPluginDevModeOf = (filename: string): string | null => callString('plugin_dev_mode_of_text', [filename]);
