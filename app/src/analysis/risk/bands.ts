// Impact band of a most-likely delay (working days). Own file: the engine worker reaches it through projectProps without register.js (zip + i18n).
export type ImpactBandLevel = 0 | 1 | 2 | 3 | 4;

export const impactBand = (ml: number): ImpactBandLevel => {
  const v = Math.abs(ml);
  return v < 2 ? 0 : v < 5 ? 1 : v < 10 ? 2 : v < 20 ? 3 : 4;
};
