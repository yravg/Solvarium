// The synthetic DSV tie-in book of the XLG-20..59 suites (boards 26-35): DSV Petrel, Package 1 (field PFBB, platforms PB-01..06, sealines
// SL-01..05), Operator B, Contractor A. Every number a card's "Done when" names is built in here on purpose, so a core that reads it must
// find exactly that number. Synthetic only; the owner's real book never enters the repo.
import { tmin } from '../src/analysis/xlg/dsvTime.js';

const H = 60;
export const CAMPAIGN_START = tmin('2025-10-12 06:00');
// the 12 cut-offs: data date, sheet name as the planner typed it, tasks, done, forecast finish (board 27)
export const CUTOFFS = [
  ['2025-12-05 06:00', 'DSV-Sch.', 92, 9, '2026-02-22 19:00'],
  ['2025-12-13 18:50', 'DSV-Sch. 13-Dec', 106, 25, '2026-02-18 09:00'],
  ['2025-12-20 06:00', 'DSV-Sch. (20-Dec)', 114, 44, '2026-02-25 00:00'],
  ['2025-12-27 06:00', 'DSV-Sch. 27-Dec', 131, 58, '2026-03-02 22:00'],
  ['2026-01-03 06:00', 'DSV-Sch. 03-JAN', 146, 79, '2026-03-06 19:00'],
  ['2026-01-10 06:00', 'DSV-Sch. 10-JAN', 158, 92, '2026-03-04 16:00'],
  ['2026-01-16 06:00', 'DSV-Sch. 16-JAN', 167, 101, '2026-03-02 13:00'],
  ['2026-01-24 06:00', 'DSV-Sch. 24-JAN', 172, 106, '2026-02-27 18:00'],
  ['2026-01-31 06:00', 'DSV-Sch. 31-JAN', 176, 110, '2026-02-28 04:00'],
  ['2026-02-06 06:00', 'DSV-Sch. 06-FEB', 193, 150, '2026-02-26 17:00'],
  ['2026-02-10 06:00', 'DSV-Sch. 10-FEB', 196, 171, '2026-02-27 15:30'],
  ['2026-02-14 06:00', 'DSV-Sch. 14-FEB', 205, 188, '2026-02-28 10:00'],
].map(([dd, sheet, tasks, done, finish]) => ({ dataDate: tmin(dd), sheet, tasks, done, finish: tmin(finish) }));
export const SCROLL = [54, 62, 69, 74, 83, 90, 98, 104, 108, 117, 121, 125]; // scrolling_increment of each cut-off sheet (3 marked)

// deterministic LCG
function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

const SL = ['SL-01', 'SL-02', 'SL-03', 'SL-04', 'SL-05'];
const PB_OF = { 'SL-01': 'PB-01', 'SL-02': 'PB-02', 'SL-03': 'PB-03', 'SL-04': 'PB-04', 'SL-05': 'PB-05' };
const VERBS = ['Diver survey', 'Metrology', 'Install', 'Bolt tensioning', 'Leak test', 'Remove marine growth', 'Fit blind flange', 'Rig lift frame',
  'Lower and align', 'Recover rigging', 'Bell run', 'CP reading', 'Post-lay survey', 'Clamp install', 'Seabed prep'];
// the 9 renames between 31-JAN and 14-FEB: [old text, new text, decision] (decision: 'auto' = scores >= 0.85, 'confirmed' = stored, 'wait')
export const RENAMES = [
  ['PB-03 riser clamp rectification', 'PB-03 riser clamp rectifications', 'auto'],
  ['Leak test SL-02 spool 6 (Operator)', 'Leak test SL-02 spool 6 (Operator B)', 'auto'],
  ['Bolt tensioning SL-01 spool 3 flange', 'Bolt tensioning SL-01 spool 3 flanges', 'auto'],
  ['CP reading SL-03 PB-03 riser', 'CP reading at PB-03 riser base, SL-03', 'confirmed'],
  ['Metrology PB-02 riser flange', 'ROV metrology, PB-02 flange', 'confirmed'],
  ['Spool 2 removal clamp fabrication', 'Fabricate spool 2 clamp on deck', 'wait'],
  ['Remove temporary brace, blind flange SL-03', 'Remove temporary brace SL-03', 'wait'],
  ['Survey PLEM-B approach and landing', 'PLEM-B landing survey', 'wait'],
  ['Transfer spool baskets to AHT Tern', 'Backload spool baskets to AHT Tern', 'wait'],
];
const MOVE = 'Move to PB-04 (92.5m)';

// ---- the activity chain over the 12 cut-offs
// every activity: key, text by index, loc, birth b, death d (12 = alive at 14-FEB), completion c (12 = not done at 14-FEB),
// finish by index (minutes), progress at 14-FEB for the not-done ones, a code (status code fraction) at 14-FEB / 31-JAN
export function dsvChain() {
  const r = rng(26);
  const acts = [];
  const add = (o) => { const a = { key: 'K' + String(acts.length + 1).padStart(3, '0'), d: 12, c: 12, code11: null, code8: null, active: false, shiftDone: 0, ...o }; acts.push(a); return a; };
  // matched (alive at 31-JAN and 14-FEB): 162; births by index before 31-JAN
  // the demob lives from the first cut-off to the last and carries the forecast finish of each
  const demob = add({ text: 'Demob to base', loc: 'PB-05', b: 0, isDemob: true });
  const births = [91, 14, 8, 17, 15, 12, 9, 5, 4]; // + the demob = 176 alive at 31-JAN, 14 of them die later
  const dying = new Set();
  let n = 0;
  const pool = [];
  births.forEach((k, b) => { for (let i = 0; i < k; i++) pool.push(b); });
  // keep birth order = time order; mark 14 dying among the later-born not-done ones (chosen below)
  for (const b of pool) {
    const sl = SL[Math.min(4, Math.floor((n / 175) * 5))], pb = PB_OF[sl];
    const text = `${VERBS[n % VERBS.length]} ${sl} item ${String(n + 1).padStart(3, '0')}`;
    add({ text, loc: pb, b });
    n++;
  }
  // completion indices for the 176 matched-or-dying ones: targets of the done count at 0..8 (no added rows yet)
  const doneAt = CUTOFFS.map((c) => c.done);
  // the 14 dying ones: never done, die at 9 (3), 10 (5), 11 (6); pick them among the last-born 60
  const dyingIdx = [];
  for (let i = 175; dyingIdx.length < 14; i -= 4) dyingIdx.push(i); // acts[0] is the demob
  dyingIdx.forEach((i, k) => { acts[i].d = k < 3 ? 9 : k < 8 ? 10 : 11; dying.add(i); });
  // matched rows in time order; the first 110 complete at 0..8 following the targets; 37 more at 9 / 10 / 11 (25 / 8 / 4)
  const matched = acts.map((a, i) => i).filter((i) => i > 0 && !dying.has(i));
  let k = 0;
  for (let ci = 0; ci <= 8; ci++) for (; k < doneAt[ci]; k++) acts[matched[k]].c = ci;
  // birth must not be later than completion: births are in time order and cumulative births >= done targets, so the k-th matched row is born early enough
  for (const [ci, cnt] of [[9, 25], [10, 8], [11, 4]]) for (let j = 0; j < cnt; j++, k++) acts[matched[k]].c = ci;
  // 15 matched not done at 14-FEB: 1 active (33 %), 12 coded (3 fabrication, 4 shutdown incl. the PB-05 window, 5 operator), 1 planned + the demob
  const rest = matched.slice(k); // 161 - 147 = 14
  if (rest.length !== 14) throw new Error('chain: matched not-done must be 14, got ' + rest.length);
  acts[rest[0]].active = true;
  const codes = [1e-5, 1e-5, 1e-5, 2e-5, 2e-5, 2e-5, 2e-5, 3e-5, 3e-5, 3e-5, 3e-5, 3e-5];
  codes.forEach((cv, j) => { const a = acts[rest[1 + j]]; a.code11 = cv; a.code8 = j < 9 ? cv : null; }); // 3 rows get their code after 31-JAN
  acts[rest[1 + 3]].text = 'PB-05 shutdown window (SD)';
  acts[rest[1 + 3]].loc = 'PB-05';
  // 9 done-at-31-JAN rows get a corrected actual finish in 14-FEB (+2 h)
  for (let j = 0; j < 9; j++) acts[matched[60 + j * 5]].shiftDone = 2 * H;
  // the renames (text at 0..8 = old, 9..11 = new) on matched rows that are not done at 31-JAN
  RENAMES.forEach(([o, nw, dec], j) => { const a = acts[matched[120 + j * 2]]; a.text = o; a.text2 = nw; a.renameAt = 9 + (j % 3); a.decision = dec; });
  // "Move to PB-04 (92.5m)" three times: one done early, one done mid-January, one still to come
  const move1 = acts[matched[107]]; move1.text = MOVE; move1.loc = 'PB-04'; move1.fixFin = tmin('2026-01-29 16:00');
  acts[matched[95]].text = MOVE; acts[matched[95]].loc = 'PB-04';
  const move3 = acts[rest[13]]; move3.text = MOVE; move3.loc = 'PB-04'; move3.fixFin = tmin('2026-02-16 02:00');
  // 43 added after 31-JAN: born 9 (20), 10 (8), 11 (15); done 15 at 9, 5 + 8 at 10, 13 at 11; 2 planned
  const addedAt = [];
  for (let j = 0; j < 20; j++) addedAt.push(add({ text: `Added 06-FEB work ${j + 1}`, loc: 'PB-04', b: 9, c: j < 15 ? 9 : 10 }));
  for (let j = 0; j < 8; j++) addedAt.push(add({ text: `Added 10-FEB work ${j + 1}`, loc: 'PB-05', b: 10, c: 10 }));
  for (let j = 0; j < 15; j++) addedAt.push(add({ text: `Added 14-FEB work ${j + 1}`, loc: 'PB-05', b: 11, c: j < 13 ? 11 : 12 }));
  // ---- times: a done row finishes inside its completion bucket, a not-done row after the data date
  const dd = CUTOFFS.map((c) => c.dataDate);
  const byBucket = new Map();
  for (const a of acts) { const key = a.c; if (!byBucket.has(key)) byBucket.set(key, []); byBucket.get(key).push(a); }
  for (const [c, list] of byBucket) {
    const lo = c === 0 ? CAMPAIGN_START + 13 * 1440 : c === 12 ? dd[11] : dd[c - 1], hi = c === 12 ? CUTOFFS[11].finish - 2 * H : dd[c];
    list.forEach((a, j) => {
      const fin = Math.floor((lo + ((hi - lo) * (j + 1)) / (list.length + 1)) / 60) * 60;
      a.dur = [8, 12, 16, 6, 10, 4][j % 6] * H;
      a.fin11 = a.fixFin || fin;
    });
  }
  // finish at each index: not done yet -> the final finish minus 2 h per later cut-off (each cut-off slipped it 2 h); done -> frozen
  for (const a of acts) {
    a.fin = [];
    for (let i = 0; i < 12; i++) {
      let f = a.c <= i ? a.fin11 - (i < 11 ? a.shiftDone : 0) : a.fin11 - (11 - i) * 2 * H;
      if (a.isDemob) f = CUTOFFS[i].finish;
      else f = Math.min(f, CUTOFFS[i].finish - H);
      a.fin[i] = f;
    }
  }
  // the dying ones are future work at every cut-off they live in
  for (const i of dying) { const a = acts[i]; for (let x = 0; x < 12; x++) a.fin[x] = Math.min(CUTOFFS[x].finish - 2 * H, dd[x] + (3 + (i % 5)) * 1440); }
  // sheet order: by finish at 14-FEB (dying rows by their 31-JAN finish), demob last
  const orderKey = (a) => (a.isDemob ? Infinity : a.d < 12 ? a.fin[8] : a.fin11);
  acts.sort((x, y) => orderKey(x) - orderKey(y) || (x.key < y.key ? -1 : 1));
  void r; void demob;
  return { acts, addedCount: addedAt.length };
}

const textAt = (a, i) => (a.text2 && i >= a.renameAt ? a.text2 : a.text);
// the rows of cut-off i: { key, no, row, text, loc, progress, start, end }
export function chainSheet(chain, i) {
  const alive = chain.acts.filter((a) => a.b <= i && i < a.d);
  return alive.map((a, j) => {
    let progress = a.c <= i ? 1 : 0;
    if (i === 11 && a.active) progress = 0.33;
    if (i === 11 && a.code11) progress = a.code11;
    if (i === 8 && a.code8) progress = a.code8;
    return { key: a.key, no: j, row: 34 + j, text: textAt(a, i), loc: a.loc, progress, start: a.fin[i] - a.dur, end: a.fin[i] };
  });
}

// the 14-FEB sheet with its formulas, and 31-JAN as the older sheet: 168 formula / 31 older / 6 open, 211 links (FS 186, SS 21, FF 4)
export function dsvGanttSheets(chain = dsvChain()) {
  const cur = chainSheet(chain, 11), old = chainSheet(chain, 8);
  const oldByKey = new Map(old.map((r) => [r.key, r])), curByKey = new Map(cur.map((r) => [r.key, r]));
  const isPlain = (r) => { const a = chain.acts.find((x) => x.key === r.key); return !a.text2; };
  // older formulas: each 31-JAN row starts at the end of the row above (FS)
  old.forEach((r, j) => { if (j) r.startF = `=O${r.row - 1}`; r.endF = `=N${r.row}+K${r.row}/24`; });
  // 31 typed-over rows: plain text in both, their 31-JAN row above also in 14-FEB with the same text, not the first rows
  const typedOver = new Set();
  for (const r of cur) {
    if (typedOver.size >= 31) break;
    const o = oldByKey.get(r.key);
    if (!o || o.no === 0 || !isPlain(r)) continue;
    const above = old[o.no - 1], aboveCur = curByKey.get(above.key);
    if (aboveCur && isPlain(aboveCur) && r.text !== MOVE && above.text !== MOVE && r.no % 4 === 2) typedOver.add(r.key);
  }
  // 6 open: the first row and 5 added rows typed with no older sheet to fall back on
  const open = new Set([cur[0].key]);
  for (const r of cur) if (open.size < 6 && !oldByKey.has(r.key) && r.no % 3 === 0) open.add(r.key);
  let ss = 0, mx = 0, ff = 0;
  cur.forEach((r, j) => {
    r.endF = `=N${r.row}+K${r.row}/24`;
    if (typedOver.has(r.key) || open.has(r.key)) return;
    const p = cur[j - 1];
    if (ss < 21 && j % 7 === 3) { r.startF = `=N${p.row}+4/24`; ss++; }
    else if (mx < 8 && j % 11 === 5 && j > 2) { r.startF = `=MAX(O${p.row},O${cur[j - 2].row})`; mx++; }
    else r.startF = `=O${p.row}`;
    if (ff < 4 && j % 31 === 9) { r.endF = `=MAX(N${r.row}+K${r.row}/24,O${p.row})`; ff++; }
  });
  return { cur, old, typedOver, open };
}

// ---- the Logbook (boards 29 / 30): 1,880 start-only rows, 25-Oct-25 00:00 to 16-Feb-26 00:00, the contract's 38 activity types
export const CATEGORIES = [['Operational', 1], ['Weather', 0.9], ['Standby (Operator)', 0.85], ['Standby (Contractor)', 0], ['Breakdown', 1], ['Mob/Demob', 1]];
const OP_TYPES = ['Spool tie-in - Divers', 'Metrology - Divers', 'Bolt tensioning - Divers', 'Spool removal - Divers', 'Riser clamp install', 'Seabed preparation',
  'ROV survey', 'Diver survey', 'Marine growth removal', 'Lift and lower spool', 'Rigging and deck prep', 'Bell run', 'Decompression', 'Spool fabrication on deck',
  'CP survey', 'Flooding and gauging', 'Pre-commissioning support', 'Leak test - Operator scope', 'Valve operation - CPY witness', 'Work boat transfer - divers'];
export const LOG_TYPES = [
  ...OP_TYPES.map((t) => [t, 'Operational']), ['Intra-field transit', 'Operational'],
  ['WOW', 'Weather'], ['Weather standby at location', 'Weather'],
  ...['Waiting on permit - CPY', 'Waiting on Operator instruction', 'Platform shutdown delay', 'Operator SIMOPS hold', 'Waiting on Operator materials', 'Grey area'].map((t) => [t, 'Standby (Operator)']),
  ...['Waiting on equipment - CTR', 'Waiting on crew - CTR', 'Waiting on spares - CTR'].map((t) => [t, 'Standby (Contractor)']),
  ...['Breakdown - Diving (CTR)', 'Breakdown - Vessel DP', 'Breakdown - Crane', 'Breakdown - ROV'].map((t) => [t, 'Breakdown']),
  ['Mobilisation', 'Mob/Demob'], ['Jetty trip', 'Mob/Demob'],
].map(([type, category]) => ({ type, category, account: category === 'Standby (Contractor)' ? 'Contractor A' : 'Operator B' }));
export const LOG_START = tmin('2025-10-25 00:00'), LOG_END = tmin('2026-02-16 00:00');
const DAY = 1440;
// hours per month (Oct..Feb) and category (board 30)
const MONTH_H = { Operational: [82, 546, 484, 524, 254], Weather: [0, 66, 118, 96, 32], 'Standby (Operator)': [14, 52, 70, 64, 36], 'Standby (Contractor)': [0, 22, 36, 28, 12],
  Breakdown: [0, 18, 20, 16, 10], 'Mob/Demob': [72, 16, 16, 16, 16] };
const TRANSIT_H = [6, 18, 18, 21, 15]; // of Operational; Feb includes the 3 h of the last row
const PLATFORM_H = [['PB-01', 276], ['PB-02', 336], ['PB-03', 228], ['PB-04', 432], ['PB-06', 168], ['PB-05', 372]]; // work order of the Operational hours
const SL_OF = { 'PB-01': 'SL-01', 'PB-02': 'SL-02', 'PB-03': 'SL-03', 'PB-04': 'SL-04', 'PB-05': 'SL-05', 'PB-06': 'SL-05' };
const monthOf = (t) => { const d = new Date(t * 60000); return (d.getUTCFullYear() - 2025) * 12 + d.getUTCMonth() - 9; }; // Oct-25 = 0
const CAT_OF = Object.fromEntries(LOG_TYPES.map((t) => [t.type, t.category]));

// the fixed rows (clean log, with the 00:00 continuations)
function fixedLogRows() {
  const f = [];
  const fx = (s, e, type, desc, x = {}) => f.push({ s: tmin(s), e: tmin(e), type, desc, fixed: true, ...x });
  fx('2025-10-25 00:00', '2025-10-26 00:00', 'Mobilisation', 'Mobilise DSV Petrel at base, sea trials');
  fx('2025-10-26 00:00', '2025-10-27 00:00', 'Mobilisation', 'Load spools and baskets, saturation system checks');
  fx('2025-10-27 00:00', '2025-10-28 00:00', 'Mobilisation', 'Transit base to field PFBB');
  // 7 of the 8 days that end without a 00:00 split (the 8th is in the tail): [day, hours before midnight, hours after, type]
  for (const [d, pre, x, type] of [['2025-11-08', 2, 1.5, 'WOW'], ['2025-11-21', 2, 2.5, 'WOW'], ['2025-11-29', 3, 2, 'Waiting on Operator instruction'],
    ['2025-12-12', 2, 3.5, 'WOW'], ['2025-12-24', 2, 1, 'Waiting on equipment - CTR'], ['2026-01-06', 2, 3, 'WOW'], ['2026-01-19', 2, 2.5, 'Waiting on Operator instruction']]) {
    const mid = tmin(d + ' 00:00') + DAY, desc = type === 'WOW' ? 'Hs above the dive limit' : 'Holding for the next instruction';
    f.push({ s: mid - pre * H, e: mid, type, desc, fixed: true });
    f.push({ s: mid, e: mid + x * H, type, desc, fixed: true, cont: true });
  }
  // End two rows down: once where it adds 1.5 h (03-Nov), three times before a zero-duration row where it changes nothing
  fx('2025-11-03 10:00', '2025-11-03 13:00', 'Diver survey', 'As-found survey PB-01 riser base', { endRef: 2 });
  fx('2025-11-03 13:00', '2025-11-03 14:30', 'Waiting on spares - CTR', 'Waiting on HPU seal kit');
  for (const d of ['2025-11-18 08:00', '2025-12-15 14:00', '2026-02-10 09:00']) {
    const s = tmin(d);
    f.push({ s, e: s + 2 * H, type: 'Rigging and deck prep', desc: 'Rig lift frame on deck', fixed: true, endRef: 2 });
    f.push({ s: s + 2 * H, e: s + 2 * H, type: 'Work boat transfer - divers', desc: 'Crew change by work boat, logged at the same time', fixed: true });
  }
  // Grey area: 6 rows, 9.5 h, two without a note
  fx('2025-11-14 09:00', '2025-11-14 11:00', 'Grey area', 'Operator radio silence during platform drill', { note: 'Agreed as Operator standby, MoM 15-Nov' });
  fx('2025-12-02 15:00', '2025-12-02 16:30', 'Grey area', 'Crane crossing waiting on platform', { note: 'Operator instruction by email' });
  fx('2025-12-20 07:00', '2025-12-20 08:00', 'Grey area', 'Holding for SIMOPS clearance', { note: 'SIMOPS log ref 44' });
  fx('2026-01-07 14:00', '2026-01-07 15:30', 'Grey area', 'Waiting at PB-03 for access', { platform: 'PB-03', note: '' });
  fx('2026-01-29 03:00', '2026-01-29 05:00', 'Grey area', 'Holding at PB-05 for line-up', { platform: 'PB-05', note: '' });
  fx('2026-02-05 11:00', '2026-02-05 12:30', 'Grey area', 'Operator permit query', { note: 'Permit office confirmed delay' });
  // the last days as on board 29 (from 13-Feb 06:00)
  const tl = (s, e, type, desc, x) => fx(s, e, type, desc, { sealine: 'SL-04', platform: 'PB-05', tail: true, ...x });
  tl('2026-02-13 06:00', '2026-02-13 09:30', 'Spool tie-in - Divers', 'Install spool 3, rigging', { spool: 'Spool 3', act: 169 });
  tl('2026-02-13 09:30', '2026-02-13 10:00', 'WOW', 'Current building, divers to bell');
  tl('2026-02-13 10:00', '2026-02-13 14:00', 'WOW', 'Current above 1.5 kn, divers out');
  tl('2026-02-13 14:00', '2026-02-14 00:00', 'Spool tie-in - Divers', 'Install spool 3 (CS)', { spool: 'Spool 3', act: 169 });
  tl('2026-02-14 00:00', '2026-02-14 02:00', 'Spool tie-in - Divers', 'Install spool 3, flange 2 make-up', { spool: 'Spool 3', act: 169 });
  tl('2026-02-14 02:00', '2026-02-14 09:00', 'Spool tie-in - Divers', 'Bolt tensioning flange 1500# R71', { spool: 'Spool 3', act: 170 });
  tl('2026-02-14 09:00', '2026-02-14 11:00', 'Spool tie-in - Divers', 'Flange 2 gasket check before tensioning', { spool: 'Spool 3', act: 169 });
  tl('2026-02-14 11:00', '2026-02-14 13:00', 'Breakdown - Diving (CTR)', 'Dive system HPU fault, divers on surface', { spool: 'Spool 3', act: 170 });
  tl('2026-02-14 13:00', '2026-02-14 20:00', 'Spool tie-in - Divers', 'Bolt tensioning resumed at flange 2', { spool: 'Spool 3', act: 170 });
  tl('2026-02-14 20:00', '2026-02-15 00:00', 'Waiting on permit - CPY', 'PB-05 shutdown permit not issued', { sealine: '', act: 171 });
  tl('2026-02-15 00:00', '2026-02-15 04:00', 'Waiting on permit - CPY', 'PB-05 shutdown permit not issued', { sealine: '', act: 171, cont: true });
  tl('2026-02-15 04:00', '2026-02-15 09:00', 'WOW', 'Swell 2.6 m Hs above the dive limit', { sealine: '' });
  tl('2026-02-15 09:00', '2026-02-15 17:00', 'Leak test - Operator scope', 'Leak test SL-04 spool 3 at 1.25 x design', { spool: 'Spool 3', act: 173 });
  tl('2026-02-15 17:00', '2026-02-15 21:00', 'Valve operation - CPY witness', 'Valve line-up by Operator', { act: 174 });
  tl('2026-02-15 21:00', '2026-02-16 00:00', 'Intra-field transit', 'Move to PB-04 (92.5m)', { sealine: '', platform: 'PB-04', act: 175 });
  return f.sort((a, b) => a.s - b.s || a.e - b.e);
}

/** the typed Logbook: { rows: [{ start, type, desc, sealine, platform, spool, act, note, endRef }], clean (with the 8 splits), end, onHire, lookup } */
export function dsvLog() {
  const fixed = fixedLogRows();
  const days = (LOG_END - LOG_START) / DAY;
  // budgets in minutes per month: the other categories as chunks, Operational fills the rest
  const CHUNK = { Weather: 4, 'Standby (Operator)': 2, 'Standby (Contractor)': 2, Breakdown: 2, 'Mob/Demob': 4, Transit: 3 };
  const TYPE_OF = { Weather: ['WOW', 'Weather standby at location'], 'Standby (Operator)': ['Waiting on permit - CPY', 'Waiting on Operator instruction', 'Platform shutdown delay', 'Operator SIMOPS hold', 'Waiting on Operator materials'],
    'Standby (Contractor)': ['Waiting on equipment - CTR', 'Waiting on crew - CTR', 'Waiting on spares - CTR'], Breakdown: ['Breakdown - Vessel DP', 'Breakdown - Crane', 'Breakdown - ROV', 'Breakdown - Diving (CTR)'],
    'Mob/Demob': ['Jetty trip'], Transit: ['Intra-field transit'] };
  const left = {};
  for (const [c] of CATEGORIES) if (c !== 'Operational') left[c] = MONTH_H[c].map((h) => h * H);
  left.Transit = TRANSIT_H.map((h) => h * H);
  for (const r of fixed) {
    const c = r.type === 'Intra-field transit' ? 'Transit' : CAT_OF[r.type];
    if (c !== 'Operational') left[c][monthOf(r.s)] -= r.e - r.s;
  }
  // free time per day
  const free = [];
  for (let d = 0; d < days; d++) {
    const a = LOG_START + d * DAY, b = a + DAY, iv = [];
    let t = a;
    for (const r of fixed) if (r.e > a && r.s < b && r.e > r.s) { if (r.s > t) iv.push([t, r.s]); t = Math.max(t, r.e); }
    if (t < b) iv.push([t, b]);
    free.push(iv);
  }
  const cap = free.map((iv) => iv.reduce((s, [a, b]) => s + b - a, 0));
  // the chunks of each month on evenly spaced days with free time
  const chunks = free.map(() => []);
  for (const c of Object.keys(left)) left[c].forEach((m, mi) => {
    if (m < 0) throw new Error(`log synth: fixed rows exceed ${c} in month ${mi}`);
    const dd = [];
    for (let d = 0; d < days; d++) if (monthOf(LOG_START + d * DAY) === mi && cap[d] >= 8 * H) dd.push(d);
    const size = CHUNK[c] * H, n = Math.ceil(m / size);
    for (let j = 0; j < n; j++) {
      const len = Math.min(size, m - j * size);
      let at = Math.floor(((j + 0.5) * dd.length) / n), tries = 0;
      while (chunks[dd[at]].reduce((s, x) => s + x.len, 0) + len > cap[dd[at]] - 4 * H) { at = (at + 1) % dd.length; if (++tries > dd.length) throw new Error('log synth: month full'); }
      chunks[dd[at]].push({ c, len, type: TYPE_OF[c][j % TYPE_OF[c].length] });
    }
  });
  // lay out each day: Operational pieces between the chunks, poured into the free intervals
  const rows = fixed.map((r) => ({ ...r }));
  let opN = 0;
  for (let d = 0; d < days; d++) {
    if (!cap[d]) continue;
    const cs = chunks[d], opTotal = cap[d] - cs.reduce((s, x) => s + x.len, 0);
    const base = Math.floor(opTotal / (cs.length + 1) / 30) * 30;
    const pieces = [{ c: 'Operational', len: opTotal - base * cs.length }];
    for (const x of cs) pieces.push(x, { c: 'Operational', len: base });
    let iv = 0, t = free[d][0][0];
    for (const p of pieces) {
      let rem = p.len;
      const type = p.c === 'Operational' ? OP_TYPES[opN++ % 17] : p.type;
      while (rem > 0) {
        if (t >= free[d][iv][1]) { iv++; t = free[d][iv][0]; }
        const len = Math.min(rem, free[d][iv][1] - t, 6 * H);
        rows.push({ s: t, e: t + len, type, desc: p.c === 'Transit' ? 'Move to next platform' : type === 'Jetty trip' ? 'Jetty trip for crew change and stores' : 'Work at platform' });
        t += len; rem -= len;
      }
    }
  }
  rows.sort((a, b) => a.s - b.s || a.e - b.e);
  // platform by the order of the work hours (the tail is fixed), splitting a row that crosses a platform boundary
  const bounds = [];
  { let acc = 0; for (const [p, h] of PLATFORM_H) { acc += h * H; bounds.push([p, acc]); } }
  bounds[bounds.length - 1][1] -= 43.5 * H; // the PB-05 work of the tail is fixed
  const out = [];
  let run = 0, pi = 0;
  for (const r of rows) {
    const work = CAT_OF[r.type] === 'Operational' && r.type !== 'Intra-field transit' && !r.tail;
    if (work && pi < bounds.length - 1 && run + (r.e - r.s) > bounds[pi][1]) {
      if (r.fixed) throw new Error('log synth: a platform change falls in a fixed row: ' + r.desc);
      const cut = r.s + (bounds[pi][1] - run);
      if (cut > r.s) out.push({ ...r, e: cut, platform: bounds[pi][0] });
      pi++;
      out.push({ ...r, s: cut, platform: bounds[pi][0] });
      run += r.e - r.s;
      continue;
    }
    if (work) run += r.e - r.s;
    out.push({ ...r, platform: r.platform || bounds[pi][0] });
  }
  if (run !== bounds[bounds.length - 1][1]) throw new Error('log synth: platform hours ' + run / H);
  // row counts: split the longest free Operational rows until grey row 1 sits at index 1414, grey row 2 at 1658 and the log has 1,888 rows
  const greyAt = [tmin('2026-01-07 14:00'), tmin('2026-01-29 03:00')];
  const seg = (lo, hi, want) => {
    for (;;) {
      const idx = [];
      out.forEach((r, i) => { if (r.s >= lo && r.s < hi) idx.push(i); });
      if (idx.length === want) return;
      if (idx.length > want) throw new Error(`log synth: ${idx.length} rows, want ${want}`);
      const cand = idx.filter((i) => !out[i].fixed && CAT_OF[out[i].type] === 'Operational' && out[i].e - out[i].s >= H)
        .sort((a, b) => (out[b].e - out[b].s) - (out[a].e - out[a].s) || a - b);
      if (!cand.length) throw new Error('log synth: nothing left to split');
      const r = out[cand[0]], mid = r.s + Math.floor((r.e - r.s) / 60) * 30;
      out.splice(cand[0], 1, { ...r, e: mid }, { ...r, s: mid, desc: r.desc + ', continued' });
    }
  };
  seg(LOG_START, greyAt[0], 1414);
  seg(greyAt[0] + 1, greyAt[1], 1658 - 1414 - 1);
  seg(greyAt[1] + 1, LOG_END, 1888 - 1658 - 1);
  // activity links: the tail rows plus the first 1,401 other Operational rows
  let linked = 0;
  for (const r of out) if (!r.tail && !r.cont && CAT_OF[r.type] === 'Operational' && linked < 1401) { r.act = 1 + Math.floor((linked * 168) / 1401); linked++; }
  const clean = out.map((r) => ({ start: r.s, type: r.type, desc: r.desc, sealine: r.sealine ?? SL_OF[r.platform] ?? '', platform: r.platform, spool: r.spool || '', act: r.act ?? null,
    note: r.note ?? '', endRef: r.endRef || 1, cont: !!r.cont }));
  const typed = clean.filter((r) => !r.cont).map(({ cont, ...r }) => r);
  return { rows: typed, clean, end: LOG_END, onHire: LOG_START, lookup: LOG_TYPES, acts: { 170: { plannedMin: 12 * H } } };
}
