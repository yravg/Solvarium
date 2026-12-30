// COM-004: "Ask the community" from inside the app (PRD 7.3). Each place that can ask (the calc log, a window's error boundary, the DCMA
// result, the Spider parity card, an extension that stopped) opens the composer F176 with the channel, the post type, a title and body that
// name what happened, and the repro pack ticked when the question is about numbers. The composer adds the app version, engine, calc
// profile and stamp itself (it has the app). Pure: `t` is the i18n function, node tests pass their own.
export type AskSource = 'calc' | 'error' | 'dcma' | 'parity' | 'extension';

export interface AskInfo {
  name?: unknown;
  message?: unknown;
  score?: string | number;
  state?: unknown;
  key?: unknown;
  status?: unknown;
  fails?: number;
  summary?: unknown;
  mode?: unknown;
}

export interface AskDraft {
  from: AskSource;
  channel: string;
  type: string;
  repro: boolean;
  title: string;
  body: string;
  info: Record<string, string | number>;
}

export const ASK_SOURCES: readonly AskSource[] = ['calc', 'error', 'dcma', 'parity', 'extension'];
const ROUTE: Record<AskSource, [string, string, boolean]> = { calc: ['cpm-qa', 'calc', true], error: ['bug-reports', 'bug', false], dcma: ['cpm-qa', 'question', true], parity: ['parity', 'calc', true], extension: ['extensions-api', 'bug', false] };
const cut = (v: unknown, n: number): string => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

export function askDraft(from: string, info: AskInfo = {}, t: (key: string, vals?: Record<string, unknown>) => string): AskDraft | null {
  const r = (ROUTE as Record<string, [string, string, boolean] | undefined>)[from];
  if (!r) return null;
  const vals = { name: cut(info.name, 80), message: cut(info.message, 600), score: info.score ?? '', state: cut(info.state, 40), key: cut(info.key, 80),
    status: cut(info.status, 40), fails: info.fails ?? 0, summary: cut(info.summary, 200), mode: cut(info.mode, 20) };
  return { from: from as AskSource, channel: r[0], type: r[1], repro: r[2], title: t('ws.com.ask_t_' + from, vals), body: t('ws.com.ask_b_' + from, vals), info: vals };
}
