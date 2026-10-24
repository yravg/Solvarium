// The synthetic DSV tie-in book of the XLG-20..59 suites and the sample book of windows F118-F121 (boards 26-35): DSV Petrel, Package 1 (field PFBB, platforms PB-01..06, sealines
// SL-01..05), Operator B, Contractor A. Every number a card's "Done when" names is built in here on purpose, so a core that reads it must
// find exactly that number. Synthetic only; the owner's real book never enters the repo.
import { tmin } from './dsvTime.js';
import { sheetStats } from './dsvRevisions.js';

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

// the folder of board 27: 23 files (12 cut-offs, 06-FEB in 6 files with 3 states, the final file holding 4 cut-offs, 2 template fragments)
export function dsvFolder(sheets = CUTOFFS.map((_, i) => chainSheet(dsvChain(), i))) {
  const STAMP = ['251205', '251213_1850', '251220', '251227', '260103', '260110', '260116', '260124'];
  const sheetOf = (i, rows = sheets[i]) => ({ name: CUTOFFS[i].sheet, scroll: SCROLL[i], stats: sheetStats(rows, CUTOFFS[i].dataDate), rows });
  const files = [];
  const file = (name, saved, active, sh) => files.push({ name, saved: typeof saved === 'number' ? saved : tmin(saved), active, sheets: sh });
  // held counts per cut-off: 1,2,1,2,1,2,1,1,1,6,2,3; 31-JAN lives only in the final file
  const extra = { 1: 1, 3: 1, 5: 1 };
  for (let i = 0; i < 8; i++) {
    file(`DSV_Petrel_Sch_${STAMP[i]}.xlsx`, CUTOFFS[i].dataDate + 120, CUTOFFS[i].sheet, [sheetOf(i)]);
    if (extra[i]) file(`DSV_Petrel_Sch_${STAMP[i].slice(0, 6)} (1).xlsx`, CUTOFFS[i].dataDate + 60, CUTOFFS[i].sheet, [sheetOf(i)]);
  }
  const s9 = sheets[9], st = (n) => sheetOf(9, s9.slice(0, n));
  file('DSV_Petrel_Sch_260206.xlsx', '2026-02-06 09:00', 'DSV-Sch. 06-FEB', [st(187)]);
  file('DSV_Petrel_Sch_260206 (2).xlsx', '2026-02-06 11:40', 'DSV-Sch. 06-FEB', [st(187)]);
  file('DSV_Petrel_Sch_260206 (7).xlsx', '2026-02-07 15:05', 'DSV-Sch. 06-FEB', [st(190)]);
  file('DSV_Petrel_Sch_260206 (12).xlsx', '2026-02-08 10:30', 'DSV-Sch. 06-FEB', [st(193)]);
  file('DSV_Petrel_Sch_260206 (19).xlsx', '2026-02-10 08:12', 'DSV-Sch. 06-FEB', [st(193)]);
  file('DSV_Petrel_Sch_260210.xlsx', '2026-02-10 09:30', 'DSV-Sch. 10-FEB', [sheetOf(10)]);
  file('DSV_Petrel_Sch_260214.xlsx', '2026-02-14 08:00', 'DSV-Sch. 14-FEB', [sheetOf(11)]);
  file('DSV_Petrel_Sch_260214 (1).xlsx', '2026-02-14 07:10', 'DSV-Sch. 14-FEB', [sheetOf(11)]);
  const tpl = (name, a, b) => ({ name, stats: sheetStats(sheets[0].slice(a, b), 0), rows: sheets[0].slice(a, b) });
  file('Tie-in templates.xlsx', '2026-01-05 10:00', 'Mech. Connector', [tpl('Mech. Connector', 0, 5), tpl('Post-PSD', 5, 9)]);
  file('Mech_Connector_template.xlsx', '2026-01-04 10:00', 'Mech. Connector', [tpl('Mech. Connector', 0, 5)]);
  file('Post-PSD_template.xlsx', '2026-01-04 11:00', 'Post-PSD', [tpl('Post-PSD', 5, 9)]);
  // the final book: 31-JAN, 06-FEB, 10-FEB hidden behind the active 14-FEB
  file('DSV_Petrel_Sch_260214_final.xlsx', '2026-02-14 09:20', 'DSV-Sch. 14-FEB',
    [{ ...sheetOf(8), hidden: true }, { ...st(193), hidden: true }, { ...sheetOf(10), hidden: true }, sheetOf(11)]);
  return files;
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

// ---- spool steps, the Spools register, the Punch List, the Mech. Connector fragnet and the leftover deliverables (boards 31-34)
export const DATA_DATE = tmin('2026-02-14 06:00'), PREV_DATE = tmin('2026-02-10 06:00');
export const SEALINES = [
  { id: 'SL-01', name: 'PB-01 riser to PLEM-A', shutdown: 'PB-01 SD', pipe: '406 mm OD x 15.9 mm WT X65' },
  { id: 'SL-02', name: 'PB-02 riser to PLEM-C', shutdown: 'PB-02 SD', pipe: '406 mm OD x 15.9 mm WT X65' },
  { id: 'SL-03', name: 'PB-03 to PLEM-B', shutdown: 'No SD', pipe: '323 mm OD x 12.7 mm WT X52' },
  { id: 'SL-04', name: 'PB-04 riser to PLEM-B', shutdown: 'PB-04 SD', pipe: '457 mm OD x 17.5 mm WT X65' },
  { id: 'SL-05', name: 'PB-05 riser to PB-06 riser', shutdown: 'PB-06 SD', pipe: '273 mm OD x 12.7 mm WT X52' },
];
// [code, description, weight (planned work days), spool id, progress at 10-Feb, at 14-Feb, shutdown]
const STEPS = {
  'SL-01': [['Step-1', 'Metrology PB-01 riser flange', 1.5], ...[1, 2, 3, 4, 5, 6].map((k) => [`Step-${k + 1}`, `Install Spool ${k}`, 2, `SP-01-0${k}`]),
    ['Remove-1', 'Recover existing spool R-01-1', 1, 'R-01-1'], ['Step-8', 'Leak test SL-01', 1.5], ['Step-9', 'CP survey SL-01', 1], ['Step-10', 'As-left survey SL-01', 1], ['Final', 'Handover SL-01', 0.5]],
  'SL-02': [['Step-1', 'Metrology PB-02 riser flange', 1.5], ['Remove-1', 'Recover existing spool R-02-1', 1, 'R-02-1'], ['Remove-2', 'Recover existing spool R-02-2', 1, 'R-02-2'],
    ...[1, 2, 3, 4, 5, 6, 7].map((k) => [`Step-${k + 1}`, `Install Spool ${k}`, 2, `SP-02-0${k}`]), ['Step-9', 'Mech. Connector repair Spool 4', 2], ['Step-10', 'Leak test SL-02', 1], ['Final', 'Handover SL-02', 0.5]],
  'SL-03': [['Step-1', 'Metrology PB-03 flange', 1.5], ...[1, 2, 3, 4, 5].map((k) => [`Step-${k + 1}`, `Install Spool ${k}`, 2.5, `SP-03-0${k}`]),
    ['Step-7', 'Leak test SL-03', 1], ['Step-8', 'CP survey SL-03', 1], ['Final', 'Handover SL-03', 0.5], ['Step-9', 'As-left survey SL-03', 1, null, 0, 30]],
  'SL-04': [['Remove-1', 'Recover existing spool R-04-1', 1, 'R-04-1'], ['Remove-2', 'Recover R-04-2 (wet stored 05 Jan)', 1, 'R-04-2', 50, 50],
    ['Step-1', 'Metrology PB-04 riser flange', 1.5], ['Step-2', 'Install Spool 1 (riser)', 2.5, 'SP-04-01'], ['Step-3', 'Install Spool 2 (CS)', 2.5, 'SP-04-02'],
    ['Step-4', 'Install Spool 3', 2.5, 'SP-04-03'], ['Step-5', 'Install Spool 4', 2.5, 'SP-04-04'], ['Step-6', 'Install Spool 5', 2.5, 'SP-04-05'], ['Step-7', 'Install Spool 6', 1, 'SP-04-06'],
    ['Step-8', 'Spool 7, mech. connector side', 2.5, 'SP-04-07', 50, 80], ['Final', 'Closing spool 8 to PLEM-B', 2.5, 'SP-04-08', 0, 0, 'PLEM-B SD']],
  'SL-05': [['Step-1', 'Metrology PB-05 riser flange', 1.5], ['Step-2', 'Shutdown preparation PB-06', 3], ['Step-3', 'Install Spool 1', 1, 'SP-05-01'],
    ['Step-4', 'Fit blind flange PB-06', 1, null, 90, 100], ['Step-5', 'Install Spool 2', 1, 'SP-05-02', 0, 100], ['Step-6', 'Survey SL-05', 1, null, 0, 100], ['Step-7', 'CP survey SL-05', 1, null, 0, 100],
    ['Step-8', 'Install Spool 3', 1, 'SP-05-03', 0, 8.5], ['Step-9', 'Install Spool 4', 1, 'SP-05-04', 0, 0], ['Remove-1', 'Recover existing spool R-05-1', 1, 'R-05-1', 0, 0],
    ['Step-10', 'Leak test SL-05', 0.5, null, 0, 0], ['Final', 'Handover SL-05', 0.5, null, 0, 0]],
};
// the baseline (05-DEC) planned curve passes through these points: weight done (d) at a moment (board 32)
const PLAN_KNOTS = [[0, '2025-10-28 00:00'], [16.65, '2025-12-01 00:00'], [54.1125, '2026-01-01 00:00'], [85.1, '2026-02-01 00:00'], [89.8175, '2026-02-14 06:00'], [92.5, '2026-02-22 19:00']];
// actual windows of the complete steps: each sealine's done steps spread over its span, by weight
const ACT_SPAN = { 'SL-01': ['2025-10-28 00:00', '2025-12-25 00:00'], 'SL-02': ['2025-12-01 00:00', '2025-12-31 00:00'], 'SL-03': ['2026-01-01 00:00', '2026-01-30 00:00'],
  'SL-05': ['2026-01-16 00:00', '2026-01-31 00:00'] };
// SL-04 as on board 31; SL-05 work after 10-Feb
const ACT_FIXED = {
  'SL-04/Remove-1': ['2026-01-03 06:00', '2026-01-04 02:00'], 'SL-04/Remove-2': ['2026-01-05 10:00', null], 'SL-04/Step-1': ['2026-01-08 06:00', '2026-01-08 20:00'],
  'SL-04/Step-2': ['2026-01-14 06:00', '2026-01-15 18:00'], 'SL-04/Step-3': ['2026-01-19 02:00', '2026-01-20 14:00'], 'SL-04/Step-4': ['2026-01-24 06:00', '2026-01-25 22:00'],
  'SL-04/Step-5': ['2026-01-29 10:00', '2026-01-31 02:00'], 'SL-04/Step-6': ['2026-02-03 06:00', '2026-02-04 20:00'], 'SL-04/Step-7': ['2026-02-08 02:00', '2026-02-09 06:00'],
  'SL-04/Step-8': ['2026-02-12 06:00', null], 'SL-03/Step-9': ['2026-02-12 18:00', null],
  'SL-05/Step-4': ['2026-02-05 06:00', '2026-02-11 12:00'], 'SL-05/Step-5': ['2026-02-10 08:00', '2026-02-11 20:00'], 'SL-05/Step-6': ['2026-02-12 00:00', '2026-02-12 18:00'],
  'SL-05/Step-7': ['2026-02-12 18:00', '2026-02-13 12:00'], 'SL-05/Step-8': ['2026-02-13 20:00', null],
};
// forecast of the open steps from the 14-FEB cut-off: [start, finish]
const FC = { 'SL-04/Remove-2': ['2026-02-21 06:00', '2026-02-22 06:00'], 'SL-04/Step-8': ['2026-02-12 06:00', '2026-02-15 18:00'], 'SL-04/Final': ['2026-02-24 06:00', '2026-02-26 14:00'],
  'SL-03/Step-9': ['2026-02-12 18:00', '2026-02-16 12:00'], 'SL-05/Step-8': ['2026-02-13 20:00', '2026-02-17 06:00'], 'SL-05/Step-9': ['2026-02-17 06:00', '2026-02-19 18:00'],
  'SL-05/Remove-1': ['2026-02-19 18:00', '2026-02-21 06:00'], 'SL-05/Step-10': ['2026-02-26 14:00', '2026-02-27 18:00'], 'SL-05/Final': ['2026-02-27 18:00', '2026-02-28 10:00'] };

/** the 58 spool steps as the 14-FEB Gantt rows read them: { sealine, code, desc, spool, weight, prog10, prog14, shutdown, pStart, pFinish, aStart, aFinish, fStart, fFinish } */
export function dsvSteps() {
  const steps = [];
  for (const sl of SEALINES) for (const [code, desc, weight, spool = null, p10 = 100, p14 = 100, sd] of STEPS[sl.id])
    steps.push({ sealine: sl.id, code, desc, spool, weight, prog10: p10, prog14: p14, shutdown: sd || (/Install|Recover|Closing|Spool/.test(desc) ? sl.shutdown : 'No SD') });
  // planned windows: each step heads for the next knot, so a step that straddles a knot still passes through it
  const kn = PLAN_KNOTS.map(([v, t]) => [v, tmin(t)]);
  let c = 0, t = kn[0][1];
  for (const s of steps) {
    const [v, T] = kn.find(([kv]) => kv > c + 1e-9);
    s.pStart = Math.round(t); t += (s.weight * (T - t)) / (v - c); c += s.weight; s.pFinish = Math.round(t);
  }
  // actual windows
  for (const sl of SEALINES) {
    const own = steps.filter((s) => s.sealine === sl.id);
    for (const s of own) { const f = ACT_FIXED[`${sl.id}/${s.code}`]; if (f) { s.aStart = tmin(f[0]); s.aFinish = f[1] ? tmin(f[1]) : null; } }
    const span = ACT_SPAN[sl.id];
    if (span) {
      const done = own.filter((s) => s.aStart == null && s.prog14 === 100), a = tmin(span[0]), b = tmin(span[1]), w = done.reduce((x, s) => x + s.weight, 0);
      let cw = 0;
      for (const s of done) { s.aStart = Math.round((a + ((b - a) * cw) / w) / 60) * 60; cw += s.weight; s.aFinish = Math.round((a + ((b - a) * cw) / w) / 60) * 60; }
    }
  }
  for (const s of steps) {
    if (s.aStart === undefined) { s.aStart = null; s.aFinish = null; }
    const f = FC[`${s.sealine}/${s.code}`];
    s.fStart = f ? tmin(f[0]) : s.aStart; s.fFinish = f ? tmin(f[1]) : s.aFinish;
  }
  return steps;
}

// the register: 30 new + 6 removal spools. Ends: flange text and what it connects to (riser / PLEM / existing / spool)
const END_SPEC = { // ends with a flange, R71 (1500#), to risers, to PLEMs, to existing flanges
  'SL-01': [9, 2, 1, 3, 1], 'SL-02': [10, 2, 1, 3, 2], 'SL-03': [7, 0, 0, 2, 1], 'SL-05': [5, 2, 2, 0, 3] };
const PLEM_OF = { 'SL-01': 'PLEM-A', 'SL-02': 'PLEM-C', 'SL-03': 'PLEM-B', 'SL-04': 'PLEM-B' };
const RISER_OF = { 'SL-01': ['PB-01'], 'SL-02': ['PB-02'], 'SL-04': ['PB-04'], 'SL-05': ['PB-05', 'PB-06'] };
export function dsvSpools(steps = dsvSteps()) {
  const sp = [];
  const W = '18" WN 1500#', S9 = '18" SW 900#', N9 = '18" WN 900#';
  // SL-04 as on board 33
  const sl4 = [['SP-04-01', 'Spool 1 (riser)', 'PB-04', '04-02', W, W, 21.4, 'Onshore'], ['SP-04-02', 'Spool 2 (CS)', '04-01', '04-03', W, S9, 15.8, 'Onshore'],
    ['SP-04-03', 'Spool 3', '04-02', '04-04', S9, S9, 14.2, 'Onshore'], ['SP-04-04', 'Spool 4', '04-03', '04-05', S9, 'weld', 12.9, 'GN'], ['SP-04-05', 'Spool 5', '04-04', '04-06', 'weld', S9, 13.6, 'GN'],
    ['SP-04-06', 'Spool 6', '04-05', '04-07', S9, S9, 11.1, 'Onshore'], ['SP-04-07', 'Spool 7 (MC side)', '04-06', '04-08', S9, 'mech. conn.', 9.8, 'Onshore'],
    ['SP-04-08', 'Closing spool 8', '04-07', 'PLEM-B', S9, N9, 10.4, 'Closing']];
  for (const [id, name, from, to, up, down, dry, fab] of sl4) sp.push({ id, sealine: 'SL-04', name, from, to, up, down, dry, fab, kind: 'new', side: id === 'SP-04-01' ? 'export' : 'receiving' });
  sp.push({ id: 'R-04-1', sealine: 'SL-04', name: 'Removal 1', from: 'PB-04', to: 'old', up: 'existing', down: 'existing', dry: 8.6, fab: 'Removal', kind: 'removal' });
  sp.push({ id: 'R-04-2', sealine: 'SL-04', name: 'Removal 2', from: 'old', to: 'PLEM-B', up: 'existing', down: 'existing', dry: null, fab: 'Removal', kind: 'removal',
    events: [{ at: tmin('2026-01-05 10:00'), text: 'Cut free and wet stored at KP 0.4, weight TBC' }, { at: tmin('2026-02-22 06:00'), text: 'Recover to Barge B-01 (punch P-03)', forecast: true }] });
  // the other sealines: ends in chain order, the first flanged ends to the riser / PLEM / existing flanges, then spool joints
  const nNew = { 'SL-01': 6, 'SL-02': 7, 'SL-03': 5, 'SL-05': 4 }, nRem = { 'SL-01': 1, 'SL-02': 2, 'SL-03': 0, 'SL-05': 1 }, exportN = { 'SL-01': 1, 'SL-02': 2, 'SL-03': 1, 'SL-05': 1 };
  for (const sl of ['SL-01', 'SL-02', 'SL-03', 'SL-05']) {
    const [flanged, r71, ris, plem, ex] = END_SPEC[sl], n = nNew[sl], ends = [];
    const tos = [...(RISER_OF[sl] || []).slice(0, ris), ...Array(plem).fill(PLEM_OF[sl]), ...Array(ex).fill('existing')];
    for (let e = 0; e < 2 * n; e++) {
      const flange = e < flanged, to = e < tos.length ? tos[e] : 'spool';
      ends.push({ flange: !flange ? 'weld' : e < r71 ? W : S9, to });
    }
    const k = sl.slice(3);
    for (let j = 0; j < n; j++) {
      const id = `SP-${k}-0${j + 1}`, u = ends[2 * j], d = ends[2 * j + 1];
      sp.push({ id, sealine: sl, name: `Spool ${j + 1}`, from: u.to === 'spool' ? `${k}-0${j}` : u.to, to: d.to === 'spool' ? `${k}-0${j + 2}` : d.to, up: u.flange, down: d.flange,
        dry: 6 + ((j * 37) % 90) / 10, fab: j === n - 1 && sl !== 'SL-05' ? 'Closing' : 'Onshore', kind: 'new', side: j < exportN[sl] ? 'export' : 'receiving' });
    }
    for (let j = 0; j < nRem[sl]; j++) sp.push({ id: `R-${k}-${j + 1}`, sealine: sl, name: `Removal ${j + 1}`, from: 'old', to: 'old', up: 'existing', down: 'existing',
      dry: sl === 'SL-05' ? null : 5.2 + j, fab: 'Removal', kind: 'removal' });
  }
  return sp;
}
// the spellings of one spool across the book (board 33): the register ID they belong to is decided by the sealine column
export const SPOOL_MENTIONS = [
  { sheet: 'Spools', cell: 'D6', sealine: 'SL-04', text: 'Spool 2 (CS)', rows: 1, register: true },
  { sheet: 'DSV-Sch. 14-FEB', sealine: 'SL-04', text: 'CS SPOOL 2', rows: 4 },
  { sheet: 'Logbook', sealine: 'SL-04', text: 'Spool#2', rows: 31 },
  { sheet: 'Logbook', sealine: 'SL-04', text: 'Spool #2', rows: 12 },
  { sheet: 'Logbook', sealine: 'SL-04', text: 'Spool 2 (CS) ', rows: 3 },
  { sheet: 'Punch List', cell: 'C4', sealine: 'SL-04', text: 'Sp-2 CS', rows: 1 },
  { sheet: 'Logbook', sealine: 'SL-02', text: 'Spool#2', rows: 18 },
];
export const PUNCH = [
  { no: 'P-01', topic: 'PLEM-B mudmat gap', related: 'SL-03', desc: '40 mm gap under SE corner', action: 'Grout bag, re-survey level', by: 'R-1', date: tmin('2026-02-06'), owner: 'Contractor A div.', due: tmin('2026-02-20'), status: 'OPEN' },
  { no: 'P-02', topic: 'Valve indicators', related: 'SL-02 PB-02', desc: 'Position plates unreadable', action: 'Replace indicator plates', by: 'R-2', date: tmin('2026-02-08'), owner: 'Operator B', due: tmin('2026-02-24'), status: 'OPEN' },
  { no: 'P-03', topic: 'Recover existing spool', related: 'SL-04 R-04-2', desc: 'Wet stored at KP 0.4 since 05 Jan', action: 'Recover to Barge B-01', by: 'R-1', date: tmin('2026-02-09'), owner: 'Contractor A div.', due: tmin('2026-02-22'), status: 'OPEN', ganttRow: 171 },
  { no: 'P-04', topic: 'CP re-measurement', related: 'SL-01 PB-01', desc: 'CP reading at tie-in out of range', action: 'Re-measure with SS-1 spread', by: 'R-2', date: tmin('2026-02-11'), owner: 'Surveyor D', due: tmin('2026-02-26'), status: 'OPEN' },
  { no: 'P-05', topic: 'Freespan #10', related: 'SL-05 KP 2.4', desc: 'Span 1.8 m over allowable', action: 'Grout bag supports (2)', by: 'R-2', date: tmin('2026-02-12'), owner: 'Contractor A div.', due: tmin('2026-02-27'), status: 'OPEN' },
];
export const CERTIFICATES = [{ sealine: 'SL-03', state: 'issued', at: tmin('2026-02-12') }, { sealine: 'SL-01', state: 'draft' }, { sealine: 'SL-04', state: 'after closing spool 8' }];
// the Mech. Connector hidden sheet: SL-02 Spool 4 repair at PB-02, 14 steps in hours; step 9 starts with the summary (SS)
export const FRAGNET = {
  sheet: 'Mech. Connector', attachRow: 96, range: 'B33:Q59', inFrom: 'Recover Spool 4', inLagH: 2, outTo: 'Install SL-02 Spool 5',
  steps: [['Set up lift frame, lift spool', 6], ['Diamond-wire cut', 6], ['Concrete coating removal', 8], ['Bare-metal clean', 5], ['Bevel pipe end', 4], ['Ovality check', 3],
    ['UT wall thickness', 3], ['Mark insertion depth', 3], ['Connector vendor V mobilisation', 43, 'SS'], ['On-deck connector check', 4], ['Lower and align', 6],
    ['Diver push to insertion depth', 4], ['Bolt install and tension', 8], ['Leak test, as-left survey', 5]],
  predecessorFinish: tmin('2025-12-27 22:00'),
};
// the hidden Final Deliverables sheet left from the inspection template: 64 rows, 1 received
export function dsvDeliverables() {
  const kinds = ['Inspection report', 'As-built drawing', 'Survey video', 'Dive log', 'Test certificate', 'Material certificate', 'Photo log', 'Daily report'];
  const fmts = ['PDF', 'DWG', 'MP4', 'PDF', 'PDF', 'PDF', 'JPG', 'XLSX'];
  return Array.from({ length: 64 }, (_, i) => ({ item: `${kinds[i % 8]} ${String(Math.floor(i / 8) + 1).padStart(2, '0')}`, format: fmts[i % 8], scope: `Scope ${1 + (i % 4)}`,
    due: tmin('2024-03-01') + (i % 20) * 1440 * 7, received: i === 17 ? tmin('2024-04-02') : null }));
}

// ---- the Dashboard and S-curve inputs (boards 31 / 32)
// weighted % of the first 10 cut-off snapshots (05-DEC .. 06-FEB); 10-FEB and 14-FEB are read from the steps (prog10 / prog14)
export const SNAPSHOT_PCT = [15.7, 25.0, 40.0, 56.0, 61.9, 70.0, 76.0, 81.5, 86.38, 86.54];
// the Dashboard sheet as typed (board 31): Map(ref -> { v, f? }); dates as minutes. Prev / Today, the spool counts and the DPR block are empty.
export function dsvDashSheet(steps = dsvSteps()) {
  const m = new Map(), sl4 = steps.filter((s) => s.sealine === 'SL-04');
  m.set('M2', { f: '=TODAY()-1', v: tmin('2026-02-15') });
  m.set('AB2', { v: 114 });
  m.set('AB4', { v: '25-Oct-2025 to 15-Feb-2026 (114 Days)' });
  // typed copies of the Gantt dates: 9 are more than 1 h off, N8 (+30 min) and M13 (+60 min) are within the tolerance
  const off = { M8: 120, N8: 30, N10: -180, M11: 90, M12: -600, M13: 60, N13: -240, M14: 120, N15: -840, M16: 180, N16: -360 };
  sl4.forEach((s, k) => {
    const r = 8 + k;
    if (s.aStart != null) m.set('M' + r, { v: s.aStart + (off['M' + r] || 0) });
    if (s.aFinish != null) m.set('N' + r, { v: s.aFinish + (off['N' + r] || 0) });
  });
  m.set('R21', { f: '=AVERAGE(AVERAGE(R8:R9),AVERAGE(R10:R18))', v: 86.0 });
  m.set('AF8', { v: 'Receiving Done 5 / 6' });
  return m;
}

// ---- the whole book as the xlsx reader models it (board 35): every table at its anchor, and the 12 problems of the health check built in
export function dsvBook() {
  const steps = dsvSteps(), spools = dsvSpools(steps), L = dsvLog(), cur = chainSheet(dsvChain(), 11);
  const blank = (n) => Array.from({ length: n }, () => []);
  // the 14-FEB activity table: header at row 33; 3 rows with progress and no actual start, 2 with an actual start at 0 %
  const g = blank(32), hd = [];
  [[1, 'No'], [2, 'Task'], [3, 'Location'], [10, 'Dur h'], [13, 'Start'], [14, 'Finish'], [15, 'Progress'], [16, 'Actual start']].forEach(([c, t]) => { hd[c] = t; });
  g.push(hd);
  let noAct = 0, zeroAct = 0;
  cur.forEach((r, j) => {
    const row = [];
    row[1] = { v: j + 1, f: j % 4 === 3 ? '=ROW()-34' : '=ROW()-33' };
    row[2] = r.text; row[3] = r.loc; row[10] = (r.end - r.start) / H; row[13] = r.start; row[14] = r.end; row[15] = r.progress;
    let a = r.progress > 0 ? r.start : null;
    if (a != null && j >= 10 && noAct < 3 && j % 5 === 0) { a = null; noAct++; } else if (a == null && zeroAct < 2) { a = r.start; zeroAct++; }
    row[16] = a;
    g.push(row);
  });
  const shapes = ['Shutdown (01 - 03 Dec 2025)', 'Shutdown (10 - 12 Jan 2026)', 'Shutdown (05 - 06 Feb 2026)', 'Shutdown (24 - 26 Feb 2026)', 'Legend: fc = forecast'];
  // the Logbook: header A3, 1,880 rows, the Last Row sentinel; 6 activity types show #N/A (the drop-down list points to #REF)
  const lg = [['P1 · DSV Petrel · Logbook · 1,880 rows'], [], ['Date', 'Start', 'End', 'Dur h', 'Activity type', 'Work description', 'Sealine', 'Platform', 'Spool No.', 'Schedule payment', 'Note']];
  const na = new Set(L.rows.map((r, i) => i).filter((i) => i && L.rows[i].type === 'Decompression' && L.rows[i - 1].type === 'Decompression' && L.rows[i - 1].platform === L.rows[i].platform)
    .filter((_, k) => k % 8 === 3).slice(0, 6));
  L.rows.forEach((r, i) => {
    const R = 4 + i;
    lg.push([Math.floor(r.start / 1440) * 1440, r.start, { v: null, f: `=B${R + r.endRef}` }, null, na.has(i) ? { v: '#N/A', f: `=VLOOKUP(E${R},Pivot!$Y$9:$Z$46,2,FALSE)` } : r.type,
      r.desc, r.sealine, r.platform, r.spool, null, r.note]);
  });
  lg.push(['Last Row', L.end]);
  // Spools: header row 3, 36 rows, the totals line; 2 broken CF rules on E43:E49 (one #REF, one on the empty row 63)
  const sp = [['Spools register'], [], ['ID', 'Sealine', 'Name', 'From', 'To', 'Up', 'Down', 'Dry t', 'Fab'],
    ...spools.map((s) => [s.id, s.sealine, s.name, s.from, s.to, s.up, s.down, s.dry, s.fab]), [], ['Total Tie-in Points = 44']];
  const db = blank(20), dbRow = (r, t) => { db[r][7] = t; };
  ['SL-01', 'SL-02', 'SL-03', 'SL-04'].forEach((s, k) => dbRow(3 + k, s));
  steps.filter((s) => s.sealine === 'SL-04').forEach((s, k) => dbRow(7 + k, s.code));
  dbRow(18, 'SL-05'); dbRow(19, 'DSV Petrel overall progress');
  const pv = blank(46);
  pv[0][0] = '2023-24 charter rates (old contract)';
  pv[7][24] = 'Category Drop Down List.';
  L.lookup.forEach((t, k) => { pv[8 + k][24] = t.type; pv[8 + k][25] = t.category; });
  const names = [
    ...Array.from({ length: 120 }, (_, k) => ({ name: `_n__123Graph${k + 1}`, ref: '#REF!' })), ...Array.from({ length: 100 }, (_, k) => ({ name: `BURD#${k + 1}`, ref: '#REF!$A$1' })),
    ...Array.from({ length: 100 }, (_, k) => ({ name: `PAGE#${k + 1}`, ref: '#REF!$B$2' })), ...Array.from({ length: 98 }, (_, k) => ({ name: `print#${k + 1}`, ref: '#REF!$A$1:$Q$60' })),
    ...Array.from({ length: 210 }, (_, k) => ({ name: `Sched_${k + 1}`, ref: `'DSV-Sch. 14-FEB'!$B$${34 + (k % 205)}` })),
  ];
  return {
    sheets: [
      { name: 'DSV-Sch. 14-FEB', rows: g, shapes },
      { name: 'Dashboard', rows: db },
      { name: 'S-Curve', rows: [['S-Curve'], ['Week', 'Actual %']] },
      { name: 'Logbook', rows: lg, validations: [{ range: 'E4:E1883', list: '#REF!' }] },
      { name: 'Spools', rows: sp, cf: [{ range: 'E43:E49', formula: '=#REF!>0' }, { range: 'E43:E49', formula: '=$A63="TBC"' }, { range: 'H4:H39', formula: '=$H4=""' }] },
      { name: 'Punch List', rows: [['No', 'Topic', 'Related', 'Description', 'Action', 'By', 'Date', 'Owner', 'Due', 'Status'],
        ...PUNCH.map((p) => [p.no, p.topic, p.related, p.desc, p.action, p.by, p.date, p.owner, p.due, p.status])] },
      { name: 'DSV-Sch. 31-JAN', hidden: true, rows: [] }, { name: 'DSV-Sch. 16-JAN', hidden: true, rows: [] }, { name: 'DSV-Sch. (20-Dec)', hidden: true, rows: [] },
      { name: 'Mech. Connector', hidden: true, rows: [] }, { name: 'Pivot', hidden: true, rows: pv },
      { name: 'Final Deliverables', hidden: true, rows: dsvDeliverables().map((d) => [d.item, d.format, d.scope, d.due, d.received]) },
    ],
    names,
    links: [...Array.from({ length: 10 }, (_, k) => ({ target: `Firm C cash-flow ${k + 1}.xlsx`, found: false })),
      ...Array.from({ length: 5 }, (_, k) => ({ target: `Legacy project L-1 DPR ${k + 1}.xlsx`, found: false })), { target: 'Rates.xlsx', found: true }],
    pivots: [{ sheet: 'Pivot', name: 'PivotTable1', cacheRows: 12 }, { sheet: 'Pivot', name: 'PivotTable2', cacheRows: 9 }],
    charts: [{ sheet: 'Dashboard', title: 'Progress by sealine' }, { sheet: 'S-Curve', title: 'Inspection chart 3' }, { sheet: 'S-Curve', title: 'Inspection chart 4' }],
  };
}
