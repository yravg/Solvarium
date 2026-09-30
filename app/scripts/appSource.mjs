// App.jsx plus its src/state/ modules as one text, for the source checks that read App.jsx alone before the split (T-08-01).
import { readFileSync, readdirSync } from 'fs';
const dir = new URL('../src/', import.meta.url);
export const appSource = () => [readFileSync(new URL('App.jsx', dir), 'utf8'),
  ...readdirSync(new URL('state/', dir)).sort().map(f => readFileSync(new URL('state/' + f, dir), 'utf8'))].join('\n');
