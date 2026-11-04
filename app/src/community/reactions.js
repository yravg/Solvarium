// Emoji reactions on posts and replies (owner 2026-11-04, zzTakeoff style): the kind travels as a slug, the face is drawn here.
// server/community.mjs imports EMOJI_KINDS to validate a reaction.
export const EMOJI = [['thumbs', '\u{1F44D}', 'Thumbs up'], ['heart', '❤️', 'Love'], ['laugh', '\u{1F604}', 'Funny'], ['party', '\u{1F389}', 'Celebrate'], ['eyes', '\u{1F440}', 'Watching'], ['rocket', '\u{1F680}', 'Ship it']];
export const EMOJI_KINDS = EMOJI.map(e => e[0]);
export const faceOf = (k) => (EMOJI.find(e => e[0] === k) || [])[1] || '';
/** server reactions object -> { slug: count } with only the emoji kinds that have a count */
export const emojiCounts = (re) => Object.fromEntries(EMOJI_KINDS.filter(k => re && re[k] > 0).map(k => [k, Number(re[k])]));
