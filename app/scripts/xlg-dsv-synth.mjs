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
  ['PB-03 riser clamp rectification', 'PB-03 riser clamp rectification and survey', 'auto'],
  ['Leak test SL-02 spool 6 (Operator)', 'Leak test SL-02 spool 6 (Operator B)', 'auto'],
  ['Bolt tensioning SL-01 spool 3 flange', 'Bolt tensioning SL-01 spool 3 flanges', 'auto'],
  ['CP reading SL-03 PB-03 riser', 'CP reading SL-03 PB-03 riser base', 'confirmed'],
  ['Metrology PB-02 riser flange', 'Metrology PB-02 riser flange (ROV)', 'confirmed'],
  ['Spool 2 removal clamp fabrication', 'Fabricate spool 2 clamp on deck', 'wait'],
  ['Remove temporary brace, blind flange SL-03', 'Remove temporary brace SL-03', 'wait'],
  ['Survey PLEM-B approach and landing', 'PLEM-B landing survey', 'wait'],
  ['Transfer spool baskets to AHT Tern', 'Spool basket transfer to AHT Tern', 'wait'],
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
