// COM-004: "Ask the community" from inside the app (PRD 7.3). Each place that can ask (the calc log, a window's error boundary, the DCMA
// result, the Spider parity card, an extension that stopped) opens the composer F176 with the channel, the post type, a title and body that
// name what happened, and the repro pack ticked when the question is about numbers. The composer adds the app version, engine, calc
// profile and stamp itself (it has the app). Pure: `t` is the i18n function, node tests pass their own.
export const ASK_SOURCES = ['calc', 'error', 'dcma', 'parity', 'extension'];
const ROUTE = { calc: ['cpm-qa', 'calc', true], error: ['bug-reports', 'bug', false], dcma: ['cpm-qa', 'question', true], parity: ['parity', 'calc', true], extension: ['extensions-api', 'bug', false] };
const cut = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

/** The draft the composer opens with, or null for an unknown source. info: what the place knows ({ name, message, score, state, key, status, fails, summary }). */
export function askDraft(from, info = {}, t) {
  const r = ROUTE[from];
  if (!r) return null;
  const vals = { name: cut(info.name, 80), message: cut(info.message, 600), score: info.score ?? '', state: cut(info.state, 40), key: cut(info.key, 80),
    status: cut(info.status, 40), fails: info.fails ?? 0, summary: cut(info.summary, 200), mode: cut(info.mode, 20) };
  return { from, channel: r[0], type: r[1], repro: r[2], title: t('ws.com.ask_t_' + from, vals), body: t('ws.com.ask_b_' + from, vals), info: vals };
}
