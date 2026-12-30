import data from './packs.json' with { type: 'json' };

export const PACKS = data.PACKS as Record<string, string>;
