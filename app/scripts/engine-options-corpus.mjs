// Corpus for the engine-options clash check (F18 / F57): PSPLIB j30 + j120 instances (when the folder exists) and the repo's own fixtures.
// Shared by test-engine-options-clash.mjs. No client data.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { buildOffshore } from './fixture-offshore.mjs';

export const PSPLIB_DIR = (process.env.AIRL_PSPLIB_DIR || 'E:/devSchedule/planlab.ai/PSPLIB Single Mode Data Sets (SM)/').replace(/\\/g, '/').replace(/\/?$/, '/');
export const RULES = ['LST', 'LFT', 'SLK', 'MTS'];

const natural = (a, b) => { const n = (s) => +(s.match(/(\d+)_(\d+)/) || [0, 0, 0]).slice(1).join('') ; return n(a) - n(b) || (a < b ? -1 : 1); };

/** [{ key, group, project }] in a fixed order. group = 'j30' | 'j120' | 'fixture' */
export function corpus({ psplib = true } = {}) {
  const out = [];
  for (const [k, f] of Object.entries({ construction: E.buildConstruction, j30: E.buildJ30, j120: E.buildJ120, dragFig1: E.buildDragFig1, dragReverse: E.buildDragReverse, dragCalendar: E.buildDragCalendar, offshore: buildOffshore })) out.push({ key: 'fixture:' + k, group: 'fixture', project: f() });
  if (psplib) for (const set of ['j30', 'j120']) {
    const dir = PSPLIB_DIR + set + '.sm/';
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter(x => x.endsWith('.sm')).sort(natural)) out.push({ key: set + '/' + f, group: set, project: E.buildFromSMText(readFileSync(dir + f, 'utf8'), f) });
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
