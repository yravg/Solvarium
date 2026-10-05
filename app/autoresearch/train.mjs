// autoresearch/train.mjs — THE ONE FILE THE EXPERIMENT AGENT EDITS.
// Everything the scheduling agent reads from here is additive: with the tables below empty the
// agent behaves exactly as agent.js alone (that is the baseline the loop scores first).
// Browser-safe: no node imports; agent.js, models.js and the Models tab bundle this file.
//
// Edit between runs, then `node autoresearch/loop.mjs --step` (read program.md). Keep EXPERIMENT
// to one line that says what this version tries; the loop copies it into results.tsv.
export const EXPERIMENT = 'simplify: one typo table instead of four rows';

// ------------------------------------------------------------------ rules path
// rewrites: ordered text substitutions applied to the planner's message BEFORE the rule parser
// (agent.js resolveEditIntent, models.js normalizeArgs). #mentions are masked while rewriting, so
// `#A7` / `#"Steel frame A"` can never be altered. `to` may be a string ($1 groups) or a function.
// Keep each entry narrow: a rewrite that fires on ordinary English is how a passing case is lost.
export const rulePatch = {
  rewrites: [
    // iteration 1: abbreviations and typos → canonical units / verbs (value and unit stay as typed)
    { re: /(\d+(?:\.\d+)?)\s*d\b(?!ay)/gi, to: '$1 days', note: '3d / 7d' },
    { re: /(\d+(?:\.\d+)?)\s*(?:w|wk|wks)\b/gi, to: '$1 weeks', note: '2w / 1 wk / 2 wks' },
    { re: /\bdur\b/gi, to: 'duration', note: 'dur' },
    { re: /\b(durtion|durration|duraton|dys|dayz|daies|extned|dealy)\b/gi, to: (m, w) => ({ dys: 'days', dayz: 'days', daies: 'days', extned: 'extend', dealy: 'delay' })[w.toLowerCase()] || 'duration', note: 'typos' },
    // iteration 2: Indonesian → the English the parser knows (units first, then verbs; word order "verb #X N hari" → "verb #X by N days")
    { re: /\bhari\b/gi, to: 'days', note: 'ID unit' },
    { re: /\bminggu\b/gi, to: 'weeks', note: 'ID unit' },
    { re: /\bdurasi\b/gi, to: 'duration', note: 'ID noun' },
    { re: /\b(?:tambahkan|tambah)\s+lag\s+(\d+(?:\.\d+)?)\s*(days|weeks)\s+(?:setelah|sesudah)\b/gi, to: 'add $1 $2 lag after', note: 'ID lag after' },
    { re: /\b(?:beri|berikan|tambah)\s+(?:jeda|lag|buffer)\s+(\d+(?:\.\d+)?)\s*(days|weeks)\s+(?:sebelum)\b/gi, to: 'add $1 $2 lag before', note: 'ID lag before' },
    { re: /\b(?:tambahkan|tambah)\s+(\d+(?:\.\d+)?)\s*(days|weeks)\s+(?:ke|pada|untuk)\s+(?:duration\s+)?/gi, to: 'add $1 $2 to ', note: 'ID add N days to' },
    { re: /\b(?:perpanjang|panjangkan)\s+(\S+)\s+(\d+(?:\.\d+)?)\s*(days|weeks)\b/gi, to: 'extend $1 by $2 $3', note: 'ID extend' },
    { re: /\b(?:tunda|undur|mundurkan|geser)\s+(\S+)\s+(\d+(?:\.\d+)?)\s*(days|weeks)\b/gi, to: 'delay $1 by $2 $3', note: 'ID delay' },
    { re: /\b(?:percepat)\s+(\S+)\s+(\d+(?:\.\d+)?)\s*(days|weeks)\b/gi, to: 'shorten $1 by $2 $3', note: 'ID shorten' },
    { re: /\b(?:potong|kurangi)\s+(\d+(?:\.\d+)?)\s*(days|weeks)\s+dari\s+(\S+)/gi, to: 'cut $1 $2 off $3', note: 'ID cut N days off' },
    { re: /\b(?:kurangi|turunkan)\s+duration\s+(\S+)\s+(\d+(?:\.\d+)?)\s*%/gi, to: 'reduce the duration of $1 by $2%', note: 'ID reduce %' },
    { re: /\b(?:naikkan|tambah|tingkatkan)\s+duration\s+(\S+)\s+(\d+(?:\.\d+)?)\s*%/gi, to: 'increase the duration of $1 by $2%', note: 'ID increase %' },
    { re: /\b(?:ubah\s+)?duration\s+(\S+)\s+(?:jadi|menjadi)\s+(\d+(?:\.\d+)?)\s*days\b/gi, to: 'set the duration of $1 to $2 days', note: 'ID set duration' },
    { re: /\bgandakan\s+duration\s+(\S+)/gi, to: 'double the duration of $1', note: 'ID double' },
    { re: /\bbutuh\b/gi, to: 'needs', note: 'ID crew' },
    // iteration 3: relative dates and number words (day grid: week 7, fortnight 14, month 30)
    { re: /\b(?:a|one)\s+week\s+and\s+a\s+half\b/gi, to: '10.5 days', note: 'week and a half' },
    { re: /\b(?:to|until|into)\s+next\s+month\b/gi, to: 'by 30 days', note: 'next month' },
    { re: /\bby\s+(?:a|one)\s+month\b/gi, to: 'by 30 days', note: 'a month' },
    { re: /\b(?:by\s+)?(?:a|one)\s+fortnight\b/gi, to: 'by 14 days', note: 'fortnight' },
    { re: /\b(?:back|out|later)\s+(?:a|one)\s+week\b/gi, to: 'back by 1 week', note: 'back a week' },
    { re: /\b(one|two|three|four|five|six|seven|eight|nine|ten)\s+(days?|weeks?)\b/gi, to: (m, n, u) => ({ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 })[n.toLowerCase()] + ' ' + u, note: 'number words' },
    // iteration 5: offshore T&I wording → the engine's operations
    { re: /\bweather\s+standby\s+of\s+(\d+(?:\.\d+)?)\s*(days|weeks)\s+before\s+/gi, to: 'delay by $1 $2 ', note: 'weather standby before X = delay X' },
    { re: /\b(?:allow|add|insert)\s+(\d+(?:\.\d+)?)\s*(days|weeks)\s+(?:wow|waiting\s+on\s+weather|standby)\s+after\b/gi, to: 'add $1 $2 lag after', note: 'WOW after X = lag after' },
    { re: /\b(?:hook-?up|tie-?in|installation|pipelay|lift)\s+of\s+(\S+)\s+(?:takes|lasts)\s+(\d+(?:\.\d+)?)\s*(days|weeks)\b/gi, to: '$1 should take $2 $3', note: 'hook-up of X takes N' },
    { re: /\b(?:mob\/demob|mob|demob|mobilisation|mobilization|demobilisation|hook-?up|tie-?in)\s+adds\s+(\d+(?:\.\d+)?)\s*(days|weeks)\s+to\s+/gi, to: 'add $1 $2 to ', note: 'mob/demob adds N days to X' },
    { re: /\b(?:lay\s+rate|productivity|progress\s+rate)\s+on\s+(\S+)\s+improves\s+(?:by\s+)?(\d+(?:\.\d+)?)\s*%/gi, to: 'speed up $1 by $2%', note: 'lay rate improves' },
    { re: /\b(?:heavy\s+lift|hlv|vessel|weather)\s+window\s+slips\s+(\S+)\s+by\s+/gi, to: 'slip $1 by ', note: 'window slips X by' },
    // iteration 6: terse forms: "+3d on #X", "-2d on #X", "#X dur 5 days", "Shorten #X 2 days", and the standby rewrite's "delay by N days #X"
    { re: /^\s*\+\s*(\d+(?:\.\d+)?)\s*(days|weeks)\s+(?:on|to|for)\s+/i, to: 'add $1 $2 to ', note: '+3d on X' },
    { re: /^\s*[-\u2212]\s*(\d+(?:\.\d+)?)\s*(days|weeks)\s+(?:on|from|for)\s+/i, to: 'cut $1 $2 off ', note: '-2d on X' },
    { re: /^(\S+)\s+duration\s+(\d+(?:\.\d+)?)\s*days\s*$/i, to: 'set the duration of $1 to $2 days', note: '#X dur 5 days' },
    { re: /\b(shorten|extend|delay|crash|postpone|slip)\s+(\S+)\s+(\d+(?:\.\d+)?)\s*(days|weeks)\b/gi, to: '$1 $2 by $3 $4', note: 'verb X N days (missing "by")' },
    { re: /\bdelay\s+by\s+(\d+(?:\.\d+)?)\s*(days|weeks)\s+(\S+)/gi, to: 'delay $3 by $1 $2', note: 'delay by N days X' },
    // iteration 7: crew wording as a resource scope: "every excavator activity" / "all piling rig work" → the resource name the chip finder knows
    { re: /\bevery\s+excavator\s+(?:activity|activities|work)\b/gi, to: 'every activity using Excavators', note: 'excavator work = EXC scope' },
    { re: /\ball\s+piling\s+rig\s+work\s+slips\s+by\s+/gi, to: 'slip all Piling rig activities by ', note: 'piling rig work slips' },
  ],
  // clarify: guards that turn a would-be edit into a clarifying question. Each `test(ctx)` returns a
  // reason string (shown to the planner as the warning) or a falsy value. ctx = { raw, message, kind,
  // value, chips, targets, project }. A wrong edit is worse than a question, so guards may be strict,
  // but a guard that fires on a clear request drops a passing case and the loop discards the change.
  clarify: [
    // iteration 4: ambiguity guards — two values, two operations, hedged numbers → ask
    { test: ({ raw }) => /\b\d+(?:\.\d+)?\s*%?\s+or\s+\d+(?:\.\d+)?\s*%?/i.test(raw) && 'Two values were given — which one applies?', note: 'N or M' },
    { test: ({ raw }) => /\b(?:or\s+so|maybe|roughly|approximately|about|around|perhaps|kira-kira|sekitar)\b/i.test(raw) && /\d/.test(raw) && 'The number is hedged — give one exact value.', note: 'hedged value' },
    { test: ({ raw }) => /\bor\s+(?:delay|extend|shorten|crash|postpone|push)\b|\bwhichever\b/i.test(raw) && 'Two different edits were offered — which one?', note: 'edit A or edit B' },
    { test: ({ raw }) => /\b(?:and|then|dan)\s+(?:shorten|extend|reduce|delay|cut|crash|postpone|lengthen)\b/i.test(raw) && /\b(?:add|extend|shorten|reduce|delay|cut|crash|postpone|lengthen)\b.*\d.*\b(?:and|then|dan)\b.*\d/i.test(raw) && 'Two edits in one request — send them one at a time.', note: 'edit A and edit B' },
  ],
};

// ------------------------------------------------------------------ model path
// Used only when a provider is connected (models.js buildGrounding). systemExtra is appended to the
// system prompt, examples are extra few-shot lines under HOW TO ANSWER (same JSON shape as the
// built-in ones), maxLessons caps the "EARLIER ON THIS SCOPE" references, schemaNote is appended
// after the examples. All empty = the prompt the app shipped with.
export const promptPatch = {
  systemExtra: '',
  examples: [
  ],
  maxLessons: 5,
  schemaNote: '',
};

// ================================================================== mechanism (do not edit below)
const MENTION = /#(?:"[^"]+"|[A-Za-z0-9][\w&./-]*)/g;
const MASK = (i) => '\uE000' + i + '\uE001';

/** The message with every rewrite applied outside its #mentions. Identity when rewrites is empty. */
export function normalizeMessage(message, project) {
  const s = String(message == null ? '' : message);
  if (!rulePatch.rewrites.length) return s;
  const kept = [];
  let text = s.replace(MENTION, (m) => { kept.push(m); return MASK(kept.length - 1); });
  for (const r of rulePatch.rewrites) {
    const re = r.re.global ? r.re : new RegExp(r.re.source, r.re.flags + 'g');
    text = typeof r.to === 'function' ? text.replace(re, (...a) => r.to(...a, project)) : text.replace(re, r.to);
  }
  return text.replace(/\uE000(\d+)\uE001/g, (_, i) => kept[+i]);
}

/** First clarify reason that applies, else ''. */
export function clarifyReason(ctx) {
  for (const g of rulePatch.clarify) { const r = g.test(ctx); if (r) return typeof r === 'string' ? r : 'Please make the request more specific.'; }
  return '';
}

/** Prompt additions for buildGrounding: { guideExtra, systemExtra, maxLessons }. Empty strings at baseline. */
export function promptAdditions() {
  const ex = promptPatch.examples.filter(Boolean);
  return {
    guideExtra: [ex.length ? ex.join('\n') : '', promptPatch.schemaNote].filter(Boolean).join('\n'),
    systemExtra: promptPatch.systemExtra || '',
    maxLessons: Number.isFinite(promptPatch.maxLessons) ? promptPatch.maxLessons : 5,
  };
}
