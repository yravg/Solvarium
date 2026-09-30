// F38 "Rewrite with model": the configured model rewords each narrative finding; wording only.
// A rewritten finding is accepted only when it keeps every figure and activity ID of the original and adds none, and
// its citation is copied from the original, never from the model. Anything else keeps the drafted sentence.
// chat: (system, messages) → { text } | string, the model store's chat call (agent/models.js). Nothing is saved here:
// the result is a draft that still goes through Mark reviewed and Issue.

const FIG = /[A-Za-z]{0,4}\d+(?:[.,:/]\d+)*/g;
const figures = (s) => new Set((String(s).match(FIG) || []).map(x => x.toLowerCase()));

export const REWRITE_SYSTEM = [
  'You reword schedule-analysis findings for an executive summary.',
  'Rules: change the wording only. Keep every number, date, percentage, activity ID and module name exactly as written; add none.',
  'Do not merge, drop, reorder or add findings. Do not assign responsibility or blame. One sentence per finding.',
  'Reply with JSON only: [{"id":"f1","text":"..."}] with one entry per finding.',
].join(' ');

// narrative() shape { title, sections: [{ label, lines: [{ text, cite }] }] } → findings with ids in reading order
export function findingsOf(nar) {
  const out = [];
  for (const s of nar.sections) for (const l of s.lines) out.push({ id: 'f' + (out.length + 1), section: s.label, text: l.text, cite: l.cite });
  return out;
}
export const rewriteMessages = (nar) => [{ role: 'user', content: 'Reword these findings.\n' + JSON.stringify(findingsOf(nar).map(f => ({ id: f.id, section: f.section, text: f.text, source: f.cite }))) }];

function parseReply(reply) {
  const raw = String(reply && reply.text != null ? reply.text : reply || '');
  const m = /\[[\s\S]*\]/.exec(raw);
  if (!m) throw new Error('The model did not return a list of findings');
  const list = JSON.parse(m[0]);
  if (!Array.isArray(list)) throw new Error('The model did not return a list of findings');
  return list;
}

// → { nar, changed: [id], kept: [id] } with citations and section order untouched
export function applyRewrite(nar, reply) {
  const byId = new Map(parseReply(reply).filter(r => r && typeof r.text === 'string').map(r => [String(r.id), r.text.trim()]));
  const changed = [], kept = [];
  let n = 0;
  const sections = nar.sections.map(s => ({ ...s, lines: s.lines.map(l => {
    const id = 'f' + (++n), t = byId.get(id);
    const a = figures(l.text), b = t ? figures(t) : null;
    if (t && t !== l.text.trim() && a.size === b.size && [...a].every(x => b.has(x))) { changed.push(id); return { ...l, text: t }; }
    kept.push(id);
    return l;
  }) }));
  return { nar: { ...nar, sections }, changed, kept };
}

export async function rewriteNarrative(nar, chat) {
  if (!chat) throw new Error('No model is connected');
  return applyRewrite(nar, await chat(REWRITE_SYSTEM, rewriteMessages(nar)));
}
