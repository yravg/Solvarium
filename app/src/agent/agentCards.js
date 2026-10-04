// Agent tab cards (AST-009 question cards, AST-011 feedback; key outputs are in keyOutputs.js, loaded on demand). Pure helpers the Agent tab and the chat state share; no React.

// ---------------------------------------------------------------- AST-009: radio question card with a recommended option and a Send button
/** d: { id, question, options: [{ id, label, recommended? }], ...extra }. At least two options; at most one recommended. */
export function makeQuestionCard(d) {
  if (!d || !String(d.question || '').trim()) throw new Error('a question card needs a question');
  const opts = (d.options || []).filter(o => o && o.id != null && String(o.label || '').trim());
  if (opts.length < 2) throw new Error('a question card needs at least two options');
  if (new Set(opts.map(o => o.id)).size !== opts.length) throw new Error('option ids must be unique');
  if (opts.filter(o => o.recommended).length > 1) throw new Error('only one option can be recommended');
  return { ...d, options: opts.map(o => ({ ...o, recommended: !!o.recommended })), answered: null, selected: (opts.find(o => o.recommended) || {}).id ?? null };
}
/** The option a card starts on: the recommended one, else none (Send stays off until one is picked). */
export const defaultChoice = (card) => (card.options.find(o => o.recommended) || {}).id ?? null;
/** Sending: returns { card (answered, locked), text } or null when nothing is chosen, the option is unknown, or it was already answered. */
export function answerCard(card, optionId) {
  if (!card || card.answered != null) return null;
  const o = card.options.find(x => x.id === optionId); if (!o) return null;
  return { card: { ...card, answered: o.id, selected: o.id }, option: o, text: o.label };
}

// ---------------------------------------------------------------- AST-011: thumbs up / down, stored on the message (and so with the thread)
/** vote 'up' | 'down'; the same vote again clears it. Matches the message by its key (its timestamp). */
export function setFeedback(msgs, key, vote) {
  if (vote !== 'up' && vote !== 'down') return msgs;
  return msgs.map(m => (m.role === 'agent' && (m.t === key || String(m.t) === String(key)) ? { ...m, feedback: m.feedback === vote ? null : vote } : m));
}
