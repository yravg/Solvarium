// The browser-side feature list (Vite collects every descriptor in ./features at build time). Descriptors are data;
// the windows they point to are lazy chunks, so this file stays small. Node tests do not import this file (no import.meta.glob).
import { collectFeatures } from './registry.js';

export const FEATURES = collectFeatures(import.meta.glob('./features/[FU][0-9][0-9]*.[jt]s', { eager: true }));
