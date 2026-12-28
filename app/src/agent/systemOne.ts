// TypeSafe Jev "System One": POST {baseUrl}/systemone with typed questions (choice / noul) over a small `state`; it answers with a choice and
// its confidence, or the probability that a statement is true. It decides; it cannot write text. Wire layer only (no models.js import:
// models.js imports this). Errors read as instructions. Docs: typesafe.ai.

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

const trimUrl = (u: unknown): string => String(u || '').replace(/\/+$/, '');

/** choice question: `criteria` = { option: what it means }. Jev leans to the first option, so callers list none_of_these first. */
export const choiceQ = (instructions: string, criteria: Record<string, string>): ChoiceQuestion => ({ type: 'choice', instructions, criteria });
/** noul question: the probability (0-1) that the statement holds for `state`. */
export const noulQ = (instructions: string): NoulQuestion => ({ type: 'noul', instructions });

/** The wire request for one System One call. */
export function systemOneRequest(p: SystemOneProviderConfig, state: unknown, questions: Record<string, SystemOneQuestion>): SystemOneRequestPayload {
  return {
    url: trimUrl(p.baseUrl) + '/systemone',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (p.apiKey || '') },
    body: { model: p.model || 'jev-latest', state, questions },
  };
}

const WHY: Record<number, string> = {
  401: 'Key rejected (HTTP 401). Create a new TypeSafe key and paste it.',
  429: 'Rate limited by TypeSafe (HTTP 429). Retry later.',
  529: 'TypeSafe is overloaded (HTTP 529). Retry later.',
};

/** One call -> { answers, model, usage }. 529 is retried once after `wait` ms; no key stops before any request. */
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
    throw new Error(WHY[r.status] || 'TypeSafe HTTP ' + r.status + (detail ? ': ' + detail.slice(0, 200) : ''));
  }
}
