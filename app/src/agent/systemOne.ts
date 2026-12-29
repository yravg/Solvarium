// TypeSafe Jev "System One": POST {baseUrl}/systemone with typed questions (choice / noul) over a small `state`; it answers with a choice and
// its confidence, or the probability that a statement is true. It decides; it cannot write text. Wire layer only (no models.js import:
// models.js imports this). Errors read as instructions. Docs: typesafe.ai.

import { requireAgentWasm, wasmAgentSystemOne } from '../engine/agentWasmBridge.ts';

export interface ChoiceQuestion {
  type: 'choice';
  instructions: string;
  criteria: Record<string, string>;
}

export interface NoulQuestion {
  type: 'noul';
  instructions: string;
}

export type SystemOneQuestion = ChoiceQuestion | NoulQuestion;

export interface SystemOneProviderConfig {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
}

export interface SystemOneRequestPayload {
  url: string;
  headers: {
    'Content-Type': 'application/json';
    Authorization: string;
  };
  body: {
    model: string;
    state: unknown;
    questions: Record<string, SystemOneQuestion>;
  };
}

export interface SystemOneResponse {
  answers: Record<string, unknown>;
  model: string;
  usage: Record<string, unknown>;
}

export interface AskSystemOneOptions {
  wait?: number;
}

export const choiceQ = (instructions: string, criteria: Record<string, string>): ChoiceQuestion => {
  const res = requireAgentWasm('choiceQ', wasmAgentSystemOne<ChoiceQuestion>({ fn: 'choice_q', instructions, criteria }));
  const ordered: Record<string, string> = {};
  for (const k of Object.keys(criteria || {})) {
    if (Object.prototype.hasOwnProperty.call(res.criteria, k)) ordered[k] = res.criteria[k];
  }
  for (const [k, v] of Object.entries(res.criteria || {})) {
    if (!Object.prototype.hasOwnProperty.call(ordered, k)) ordered[k] = v;
  }
  return { ...res, criteria: ordered };
};

export const noulQ = (instructions: string): NoulQuestion =>
  requireAgentWasm('noulQ', wasmAgentSystemOne<NoulQuestion>({ fn: 'noul_q', instructions }));

export function systemOneRequest(p: SystemOneProviderConfig, state: unknown, questions: Record<string, SystemOneQuestion>): SystemOneRequestPayload {
  const res = requireAgentWasm(
    'systemOneRequest',
    wasmAgentSystemOne<SystemOneRequestPayload>({ fn: 'system_one_request', provider: p, state, questions }),
  );
  return { ...res, body: { ...res.body, questions } };
}

export async function askSystemOne(
  p: SystemOneProviderConfig,
  state: unknown,
  questions: Record<string, SystemOneQuestion>,
  fetchImpl: typeof fetch = globalThis.fetch,
  { wait = 600 }: AskSystemOneOptions = {},
): Promise<SystemOneResponse> {
  if (!p.apiKey) throw new Error('Paste a TypeSafe API key on the Models tab, then Test.');
  const req = systemOneRequest(p, state, questions);
  for (let tries = 0; ; tries++) {
    const r = await fetchImpl(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify(req.body), signal: AbortSignal.timeout(20000) });
    if (r.ok) { const j = (await r.json()) as Partial<SystemOneResponse>; return { answers: j.answers || {}, model: j.model || req.body.model, usage: j.usage || {} }; }
    if (r.status === 529 && !tries) { await new Promise(res => setTimeout(res, wait)); continue; }
    let detail = ''; try { const j = (await r.json()) as { detail?: unknown; error?: unknown }; detail = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail || j.error || ''); } catch { /* no body */ }
    throw new Error(requireAgentWasm('httpErrorMessage', wasmAgentSystemOne<string>({ fn: 'http_error_message', status: r.status, detail })));
  }
}
