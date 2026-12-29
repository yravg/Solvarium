import { requireAgentWasm, requireAgentWasmNullable, wasmPluginMakeMod } from '../engine/agentWasmBridge.ts';

export type ModPlan =
  | { template: 'band'; metric: 'finish' | 'critical'; threshold: number }
  | { template: 'slash'; name: string; filter: 'critical' | 'longest' | 'float'; limit: number }
  | { template: 'panel'; filter: 'critical' | 'longest' | 'float'; limit: number };

export interface ModDraft {
  plan: ModPlan;
  manifest: Record<string, any>;
  code: Record<string, string>;
  flow: Array<{ key: string; vals: Record<string, any> }>;
  scopes: string[];
  tier: string;
  points: string[];
}

export const TEMPLATES = ['band', 'slash', 'panel'];
export const METRICS = ['finish', 'critical'];
export const FILTERS = ['critical', 'longest', 'float'];
export const READ_SCOPES = ['project:read', 'schedule:read', 'storage:device'];

export const MODEL_PROMPT = 'You fill one template of a Solvarium mod. Answer with JSON only, one of: '
  + '{"template":"band","metric":"finish"|"critical","threshold":<0-365 working days>} | '
  + '{"template":"slash","name":"<a-z0-9->","filter":"critical"|"longest"|"float","limit":<1-50>} | '
  + '{"template":"panel","filter":"critical"|"longest"|"float","limit":<1-50>}. No code, no other keys.';

export const wantsMakeMod = (text: unknown): boolean =>
  requireAgentWasm('wantsMakeMod', wasmPluginMakeMod<boolean>({ fn: 'wants_make_mod', text: String(text || '') }), () => false);

export function coercePlan(x: unknown): { ok: true; plan: ModPlan } | { ok: false; code: 'bad_plan'; errors: string[] } {
  return requireAgentWasm(
    'coercePlan',
    wasmPluginMakeMod<{ ok: true; plan: ModPlan } | { ok: false; code: 'bad_plan'; errors: string[] }>({ fn: 'coerce_plan', plan: x ?? null }),
  );
}

export function planFromText(text: unknown): { ok: true; plan: ModPlan } | { ok: false; code: 'not_make' | 'kind' | 'writes' | 'bad_plan'; errors?: string[] } {
  return requireAgentWasm(
    'planFromText',
    wasmPluginMakeMod<{ ok: true; plan: ModPlan } | { ok: false; code: 'not_make' | 'kind' | 'writes' | 'bad_plan'; errors?: string[] }>({ fn: 'plan_from_text', text: String(text || '') }),
  );
}

export function planFromModel(raw: unknown): ModPlan | null {
  return requireAgentWasmNullable(
    'planFromModel',
    wasmPluginMakeMod<ModPlan | null>({ fn: 'plan_from_model', raw: String(raw || '') }),
    () => null,
  );
}

export function draftOf(plan: ModPlan): ModDraft {
  return requireAgentWasm('draftOf', wasmPluginMakeMod<ModDraft>({ fn: 'draft_of', plan }));
}

export const filesOf = (draft: ModDraft): Record<string, Uint8Array> =>
  Object.fromEntries(Object.entries(draft.code).map(([k, v]) => [k, new TextEncoder().encode(v)]));

export function checkDraft(draft: ModDraft): { ok: boolean; errors: string[] } {
  return requireAgentWasm('checkDraft', wasmPluginMakeMod<{ ok: boolean; errors: string[] }>({ fn: 'check_draft', draft }));
}

export function previewOf(draft: ModDraft, data: any) {
  return requireAgentWasm('previewOf', wasmPluginMakeMod<Record<string, any>>({ fn: 'preview_of', draft, data: data ?? null }));
}
