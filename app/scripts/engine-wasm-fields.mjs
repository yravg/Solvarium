// RS-FLD.6: the Spider field families ported to Rust (solvarium-wasm fields_*) through engineApi against their JS rules, for test-engine-wasm.mjs:
// every golden case (engine-rs/golden/fields-*.json) and, with the owner's exports (AIRL_SPIDER_DIR + AIRL_SPIDER_MAP; SKIP without), every activity
// of every export. Equal = deepStrictEqual (Object.is per value: -0, null and '' kept apart); the export data stays in memory, nothing is written.
import { readFileSync, existsSync } from 'node:fs';
import { deepStrictEqual } from 'node:assert/strict';
import { attrsInput, attrsRows } from '../src/workspace/logic/spiderFields/attrs.js';

const done = (a) => (a.status === 'Complete' ? a.dur : a.status === 'Active' ? Math.max(0, a.dur - (a.remain != null ? a.remain : a.dur)) : 0);
const rem = (a) => (a.status === 'Complete' ? 0 : a.status === 'Active' ? (a.remain != null ? a.remain : a.dur) : a.dur);
const hpdOf = (p, a) => ((p.calendars || {})[a.cal || p.defaultCal] || {}).hoursPerDay || 8;

// every export the map names (a mapped value is a file under AIRL_SPIDER_DIR or an absolute path)
export function exportFiles() {
  const dir = (process.env.AIRL_SPIDER_DIR || '').replace(/\\/g, '/').replace(/\/?$/, '/'), mapFile = process.env.AIRL_SPIDER_MAP;
  if (!process.env.AIRL_SPIDER_DIR || !mapFile || !existsSync(mapFile)) return [];
  const names = Object.values(JSON.parse(readFileSync(mapFile, 'utf8'))).filter(v => typeof v === 'string');
  return [...new Set(names.map(v => (/^([a-z]:)?\//i.test(v) ? v : dir + v)))].filter(f => /\.json$/i.test(f) && existsSync(f));
}

export async function checkFields({ ok, engineApi, goldenDir }) {
  const through = (label, input, js) => {
    const want = js(input), got = engineApi.fieldsAttrs(input, js);
    ok(engineApi.lastEngine === 'wasm', `${label}: ran ${engineApi.lastEngine} (${engineApi.lastFallbackReason})`);
    try { deepStrictEqual(got, want); } catch (e) { ok(false, `${label}: ${e.message.split('\n').slice(0, 8).join(' ')}`); return 0; }
    ok(true, label);
    return want.reduce((s, r) => s + r.length, 0);
  };
  const g = JSON.parse(readFileSync(goldenDir + '/fields-attrs.json', 'utf8')).cases;
  for (const c of g) through(`attrs golden ${c.label}`, c.input, attrsRows);
  // a refusal (a demand given as text) answers with the JS rules
  const bad = { day0: 0, spider: false, baseline: false, compared: false, hasS: false, members: ['R'], viol: [], pay: [], notices: [], cals: {}, dcals: {}, acts: [{ id: 'A', cells: {}, refs: [], started: false, req: { R: '2' }, work: 1, hpd: 8 }] };
  const r = engineApi.fieldsAttrs(bad, attrsRows);
  ok(engineApi.lastEngine === 'js' && /demand or load that is not a number/.test(engineApi.lastFallbackReason || '') && r[0][29] === 2, `attrs refusal: ${engineApi.lastEngine} ${engineApi.lastFallbackReason}`);
  engineApi.fieldsAttrs({ ...bad, day0: NaN }, attrsRows);
  ok(engineApi.lastEngine === 'js' && /not finite \(day0\)/.test(engineApi.lastFallbackReason || ''), `attrs NaN input: ${engineApi.lastFallbackReason}`);

  const files = exportFiles();
  if (!files.length) { console.log('SKIP  fields on the owner\'s exports (set AIRL_SPIDER_DIR and AIRL_SPIDER_MAP)'); return { golden: g.length }; }
  const { openExport } = await import('./spider-fields-golden-lib.mjs');
  let cells = 0, opened = 0;
  for (const f of files) {
    const e = openExport(f); if (e.error) continue;
    opened++;
    cells += through(`attrs export #${opened}`, attrsInput(e.project, e.ctx, { cpm: e.ctx.cpm || {}, done, rem, hpdOf }), attrsRows);
  }
  console.log(`fields  attrs: ${opened} exports, ${cells} cells JS = Rust`);
  return { golden: g.length, exports: opened, cells };
}
