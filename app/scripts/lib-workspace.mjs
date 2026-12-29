// Node-side loader of the workspace feature descriptors (src/workspace/features/*.js): Vite uses import.meta.glob, node reads the folder.
import { readdirSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';

export const FEATURES_DIR = fileURLToPath(new URL('../src/workspace/features/', import.meta.url));
export async function loadFeatures() {
  const files = (existsSync(FEATURES_DIR) ? readdirSync(FEATURES_DIR) : []).filter(f => /^[FU]\d{2,3}\.(js|ts)$/.test(f)).sort();
  const out = [];
  for (const f of files) out.push({ file: f, d: (await import(pathToFileURL(join(FEATURES_DIR, f)).href)).default });
  return out;
}
export const windowFile = (name) => join(fileURLToPath(new URL('../src/workspace/windows/', import.meta.url)), name);
export const exists = existsSync;
