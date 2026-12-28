export type BarExtrasModule = typeof import('./barExtras.ts');

let mod: BarExtrasModule | null = null;
let p: Promise<BarExtrasModule> | null = null;

export const barExtras = (): BarExtrasModule | null => mod;
export const loadBarExtras = (): Promise<BarExtrasModule> =>
  (p = p || import('./barExtras.ts').then((m) => (mod = m)));
