// Impact band of a most-likely delay (working days). Own file: the engine worker reaches it through projectProps without register.js (zip + i18n).
export const impactBand = ml => (ml < 2 ? 0 : ml < 5 ? 1 : ml < 10 ? 2 : ml < 20 ? 3 : 4);
