// Emoji reactions on posts and replies (owner 2026-11-04, zzTakeoff style).
export type EmojiKind = 'thumbs' | 'heart' | 'laugh' | 'party' | 'eyes' | 'rocket';

export const EMOJI: Array<[EmojiKind, string, string]> = [
  ['thumbs', '\u{1F44D}', 'Thumbs up'],
  ['heart', '❤️', 'Love'],
  ['laugh', '\u{1F604}', 'Funny'],
  ['party', '\u{1F389}', 'Celebrate'],
  ['eyes', '\u{1F440}', 'Watching'],
  ['rocket', '\u{1F680}', 'Ship it'],
];
export const EMOJI_KINDS: EmojiKind[] = EMOJI.map((e) => e[0]);
export const faceOf = (k: string): string => (EMOJI.find((e) => e[0] === k) || [])[1] || '';
export const emojiCounts = (re: Record<string, unknown> | null | undefined): Record<string, number> =>
  Object.fromEntries(EMOJI_KINDS.filter((k) => re && Number(re[k]) > 0).map((k) => [k, Number(re![k])]));
