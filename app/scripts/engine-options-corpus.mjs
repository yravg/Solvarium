// Corpus for the engine-options clash check (F18 / F57): PSPLIB j30 + j120 instances (when the folder exists) and the repo's own fixtures.
// Shared by test-engine-options-clash.mjs. No client data.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { buildOffshore } from './fixture-offshore.mjs';

export const PSPLIB_DIR = (process.env.AIRL_PSPLIB_DIR || 'C:/Users/Enrico D. Marlon/OneDrive/(88) NexPlan Solutions/P6/(0) All P6/planlabai_dataset/').split(String.fromCharCode(92)).join('/').replace(/[/]?$/, '/');
export const RULES = ['LST', 'LFT', 'SLK', 'MTS'];
export const SAMPLE = 30, HEADLINE = 'j120/j12051_2.sm';

// Folders are '<set> xer.tgz/' holding jNNNN_K.sm (+ .sm.xer). Never committed: the dataset stays outside the repo.
const setDir = (set) => [PSPLIB_DIR + set + ' xer.tgz/', PSPLIB_DIR + set + '.sm/'].find(existsSync);
// The same PSPLIB instances ship in public/uploads (the j120 set split in two folders): the fallback for named keys.
const UP = fileURLToPath(new URL('../public/uploads/', import.meta.url));
const REPO_DIRS = { j30: ['j30.sm'], j60: ['j60.sm'], j120: ['j1201_j12050', 'j12051-j1260'] };
const smPath = (set, f) => [setDir(set), ...(REPO_DIRS[set] || []).map(d => UP + d + '/')].filter(Boolean).map(d => d + f).find(existsSync);
const seeded = (arr, n, seed) => { const r = E.mulberry32(seed), a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n).sort(); };

/** [{ key, group, project }] in a fixed order. group = 'j30' | 'j60' | 'j120' | 'fixture'. PSPLIB part: j12051_2 + a seeded sample of 30 per set (seed 12),
 *  or with `keys` (e.g. a baseline's keys) exactly those 'set/file.sm' instances, read from PSPLIB_DIR or else the repo copy; a key found nowhere is left out. */
export function corpus({ psplib = true, keys = null } = {}) {
  const out = [];
  for (const [k, f] of Object.entries({ construction: E.buildConstruction, j30: E.buildJ30, j120: E.buildJ120, dragFig1: E.buildDragFig1, dragReverse: E.buildDragReverse, dragCalendar: E.buildDragCalendar, offshore: buildOffshore })) out.push({ key: 'fixture:' + k, group: 'fixture', project: f() });
  if (psplib && keys) for (const key of keys.filter(k => !k.startsWith('fixture:'))) {
    const [set, f] = key.split('/'), path = smPath(set, f);
    if (path) out.push({ key, group: set, project: E.buildFromSMText(readFileSync(path, 'utf8'), f) });
  }
  else if (psplib) for (const set of ['j30', 'j60', 'j120']) {
    const dir = setDir(set);
    if (!dir) continue;
    const files = readdirSync(dir).filter(x => /^j[0-9]+_[0-9]+[.]sm$/.test(x));
    const pick = seeded(files, SAMPLE, 12);
    if (set === 'j120' && files.includes('j12051_2.sm') && !pick.includes('j12051_2.sm')) pick.unshift('j12051_2.sm');
    for (const f of pick) out.push({ key: set + '/' + f, group: set, project: E.buildFromSMText(readFileSync(dir + f, 'utf8'), f) });
  }
  return out;
}

/** FNV-1a over id:start:finish in activity order: one short string per levelled result */
export function resultHash(project, res) {
  let h = 0x811c9dc5;
  const mix = (s) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } };
  for (const a of project.activities) mix(a.id + ':' + res.S[a.id] + ':' + res.F[a.id] + ';');
  return h.toString(16);
}
