// The synthetic DSV tie-in book of the XLG-20..59 suites and the sample book of windows F118-F121 (boards 26-35): DSV Petrel, Package 1 (field PFBB, platforms PB-01..06, sealines
// SL-01..05), Operator B, Contractor A. Every number a card's "Done when" names is built in here on purpose, so a core that reads it must
// find exactly that number. Synthetic only; the owner's real book never enters the repo.
import { tmin } from './dsvTime.ts';
import { sheetStats } from './dsvRevisions.ts';

export interface DsvCutoff {
  dataDate: number;
  sheet: string;
  tasks: number;
  done: number;
  finish: number;
}

export type DsvRenameEntry = [string, string, 'auto' | 'confirmed' | 'wait'];

export interface DsvChainActivity {
  key: string;
  text: string;
  text2?: string;
  renameAt?: number;
  decision?: 'auto' | 'confirmed' | 'wait';
  loc: string;
  b: number;
  d: number;
  c: number;
  code11: number | null;
  code8: number | null;
  active: boolean;
  shiftDone: number;
  isDemob?: boolean;
  fixFin?: number;
  dur: number;
  fin11: number;
  fin: number[];
}

export interface DsvChain {
  acts: DsvChainActivity[];
  addedCount: number;
}

export interface DsvChainRow {
  key: string;
  no: number;
  row: number;
  text: string;
  loc: string;
  progress: number;
  start: number;
  end: number;
  startF?: string;
  endF?: string;
}

export interface DsvGanttSheetsResult {
  cur: DsvChainRow[];
  old: DsvChainRow[];
  typedOver: Set<string>;
  open: Set<string>;
}

export interface DsvFolderSheet {
  name: string;
  scroll?: number;
  stats: ReturnType<typeof sheetStats>;
  rows: DsvChainRow[];
  hidden?: boolean;
}

export interface DsvFolderFile {
  name: string;
  saved: number;
  active: string;
  sheets: DsvFolderSheet[];
}

export interface DsvLogType {
  type: string;
  category: string;
  account: string;
}

interface InternalLogRow {
  s: number;
  e: number;
  type: string;
  desc: string;
  fixed?: boolean;
  cont?: boolean;
  endRef?: number;
  note?: string;
  platform?: string;
  sealine?: string;
  spool?: string;
  act?: number;
  tail?: boolean;
}

export interface DsvLogRow {
  start: number;
  type: string;
  desc: string;
  sealine: string;
  platform: string;
  spool: string;
  act: number | null;
  note: string;
  endRef: number;
}

export interface DsvCleanLogRow extends DsvLogRow {
  cont: boolean;
}

export interface DsvLogResult {
  rows: DsvLogRow[];
  clean: DsvCleanLogRow[];
  end: number;
  onHire: number;
  lookup: DsvLogType[];
  acts: Record<number, { plannedMin: number }>;
}

export interface DsvSealine {
  id: string;
  name: string;
  shutdown: string;
  pipe: string;
}

export interface DsvStep {
  sealine: string;
  code: string;
  desc: string;
  spool: string | null;
  weight: number;
  prog10: number;
  prog14: number;
  shutdown: string;
  pStart: number;
  pFinish: number;
  aStart: number | null;
  aFinish: number | null;
  fStart: number | null;
  fFinish: number | null;
}

export interface DsvSpoolEvent {
  at: number;
  text: string;
  forecast?: boolean;
}

export interface DsvSpool {
  id: string;
  sealine: string;
  name: string;
  from: string;
  to: string;
  up: string;
  down: string;
  dry: number | null;
  fab: string;
  kind: 'new' | 'removal';
  side?: 'export' | 'receiving';
  events?: DsvSpoolEvent[];
}

export interface DsvSpoolMention {
  sheet: string;
  cell?: string;
  sealine: string;
  text: string;
  rows: number;
  register?: boolean;
}

export interface DsvPunchItem {
  no: string;
  topic: string;
  related: string;
  desc: string;
  action: string;
  by: string;
  date: number;
  owner: string;
  due: number;
  status: string;
  ganttRow?: number;
}

export interface DsvCertificate {
  sealine: string;
  state: string;
  at?: number;
}

export interface DsvFragnet {
  sheet: string;
  attachRow: number;
  range: string;
  inFrom: string;
  inLagH: number;
  outTo: string;
  steps: [string, number, string?][];
  predecessorFinish: number;
}

export interface DsvDeliverable {
  item: string;
  format: string;
  scope: string;
  due: number;
  received: number | null;
}

export interface DsvDashCell {
  v: number | string;
  f?: string;
}

export interface DsvBookSheet {
  name: string;
  rows: unknown[][];
  shapes?: string[];
  hidden?: boolean;
  validations?: { range: string; list: string }[];
  cf?: { range: string; formula: string }[];
}

export interface DsvBook {
  sheets: DsvBookSheet[];
  names: { name: string; ref: string }[];
  links: { target: string; found: boolean }[];
  pivots: { sheet: string; name: string; cacheRows: number }[];
  charts: { sheet: string; title: string }[];
}

const H = 60;
export const CAMPAIGN_START: number = tmin('2025-10-12 06:00');
// the 12 cut-offs: data date, sheet name as the planner typed it, tasks, done, forecast finish (board 27)
export const CUTOFFS: DsvCutoff[] = ([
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
] as [string, string, number, number, string][]).map(([dd, sheet, tasks, done, finish]) => ({ dataDate: tmin(dd), sheet, tasks, done, finish: tmin(finish) }));
export const SCROLL: number[] = [54, 62, 69, 74, 83, 90, 98, 104, 108, 117, 121, 125];

function rng(seed: number): () => number { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

const SL = ['SL-01', 'SL-02', 'SL-03', 'SL-04', 'SL-05'] as const;
const PB_OF: Record<string, string> = { 'SL-01': 'PB-01', 'SL-02': 'PB-02', 'SL-03': 'PB-03', 'SL-04': 'PB-04', 'SL-05': 'PB-05' };
const VERBS = ['Diver survey', 'Metrology', 'Install', 'Bolt tensioning', 'Leak test', 'Remove marine growth', 'Fit blind flange', 'Rig lift frame',
  'Lower and align', 'Recover rigging', 'Bell run', 'CP reading', 'Post-lay survey', 'Clamp install', 'Seabed prep'];
export const RENAMES: DsvRenameEntry[] = [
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

export function dsvChain(): DsvChain {
  const r = rng(26);
  const acts: DsvChainActivity[] = [];
  const add = (o: Partial<DsvChainActivity> & { text: string; loc: string; b: number }): DsvChainActivity => {
    const a: DsvChainActivity = {
      key: 'K' + String(acts.length + 1).padStart(3, '0'),
      d: 12, c: 12, code11: null, code8: null, active: false, shiftDone: 0,
      dur: 0, fin11: 0, fin: [],
      ...o,
    };
    acts.push(a);
    return a;
  };
  const demob = add({ text: 'Demob to base', loc: 'PB-05', b: 0, isDemob: true });
  const births = [91, 14, 8, 17, 15, 12, 9, 5, 4];
  const dying = new Set<number>();
  let n = 0;
  const pool: number[] = [];
  births.forEach((k, b) => { for (let i = 0; i < k; i++) pool.push(b); });
  for (const b of pool) {
    const sl = SL[Math.min(4, Math.floor((n / 175) * 5))], pb = PB_OF[sl];
    const text = `${VERBS[n % VERBS.length]} ${sl} item ${String(n + 1).padStart(3, '0')}`;
    add({ text, loc: pb, b });
    n++;
  }
  const doneAt = CUTOFFS.map((c) => c.done);
  const dyingIdx: number[] = [];
  for (let i = 175; dyingIdx.length < 14; i -= 4) dyingIdx.push(i);
  dyingIdx.forEach((i, k) => { acts[i].d = k < 3 ? 9 : k < 8 ? 10 : 11; dying.add(i); });
  const matched = acts.map((_a, i) => i).filter((i) => i > 0 && !dying.has(i));
  let k = 0;
  for (let ci = 0; ci <= 8; ci++) for (; k < doneAt[ci]; k++) acts[matched[k]].c = ci;
  for (const [ci, cnt] of [[9, 25], [10, 8], [11, 4]] as [number, number][]) for (let j = 0; j < cnt; j++, k++) acts[matched[k]].c = ci;
  const rest = matched.slice(k);
  if (rest.length !== 14) throw new Error('chain: matched not-done must be 14, got ' + rest.length);
  acts[rest[0]].active = true;
  const codes = [1e-5, 1e-5, 1e-5, 2e-5, 2e-5, 2e-5, 2e-5, 3e-5, 3e-5, 3e-5, 3e-5, 3e-5];
  codes.forEach((cv, j) => { const a = acts[rest[1 + j]]; a.code11 = cv; a.code8 = j < 9 ? cv : null; });
  acts[rest[1 + 3]].text = 'PB-05 shutdown window (SD)';
  acts[rest[1 + 3]].loc = 'PB-05';
  for (let j = 0; j < 9; j++) acts[matched[60 + j * 5]].shiftDone = 2 * H;
  RENAMES.forEach(([o, nw, dec], j) => { const a = acts[matched[120 + j * 2]]; a.text = o; a.text2 = nw; a.renameAt = 9 + (j % 3); a.decision = dec; });
  const move1 = acts[matched[107]]; move1.text = MOVE; move1.loc = 'PB-04'; move1.fixFin = tmin('2026-01-29 16:00');
  acts[matched[95]].text = MOVE; acts[matched[95]].loc = 'PB-04';
  const move3 = acts[rest[13]]; move3.text = MOVE; move3.loc = 'PB-04'; move3.fixFin = tmin('2026-02-16 02:00');
  const addedAt: DsvChainActivity[] = [];
  for (let j = 0; j < 20; j++) addedAt.push(add({ text: `Added 06-FEB work ${j + 1}`, loc: 'PB-04', b: 9, c: j < 15 ? 9 : 10 }));
  for (let j = 0; j < 8; j++) addedAt.push(add({ text: `Added 10-FEB work ${j + 1}`, loc: 'PB-05', b: 10, c: 10 }));
  for (let j = 0; j < 15; j++) addedAt.push(add({ text: `Added 14-FEB work ${j + 1}`, loc: 'PB-05', b: 11, c: j < 13 ? 11 : 12 }));
  const dd = CUTOFFS.map((c) => c.dataDate);
  const byBucket = new Map<number, DsvChainActivity[]>();
  for (const a of acts) { const key = a.c; if (!byBucket.has(key)) byBucket.set(key, []); byBucket.get(key)!.push(a); }
  for (const [c, list] of byBucket) {
    const lo = c === 0 ? CAMPAIGN_START + 13 * 1440 : c === 12 ? dd[11] : dd[c - 1], hi = c === 12 ? CUTOFFS[11].finish - 2 * H : dd[c];
    list.forEach((a, j) => {
      const fin = Math.floor((lo + ((hi - lo) * (j + 1)) / (list.length + 1)) / 60) * 60;
      a.dur = [8, 12, 16, 6, 10, 4][j % 6] * H;
      a.fin11 = a.fixFin || fin;
    });
  }
  for (const a of acts) {
    a.fin = [];
    for (let i = 0; i < 12; i++) {
      let f = a.c <= i ? a.fin11 - (i < 11 ? a.shiftDone : 0) : a.fin11 - (11 - i) * 2 * H;
      if (a.isDemob) f = CUTOFFS[i].finish;
      else f = Math.min(f, CUTOFFS[i].finish - H);
      a.fin[i] = f;
    }
  }
  for (const i of dying) { const a = acts[i]; for (let x = 0; x < 12; x++) a.fin[x] = Math.min(CUTOFFS[x].finish - 2 * H, dd[x] + (3 + (i % 5)) * 1440); }
  const orderKey = (a: DsvChainActivity): number => (a.isDemob ? Infinity : a.d < 12 ? a.fin[8] : a.fin11);
  acts.sort((x, y) => orderKey(x) - orderKey(y) || (x.key < y.key ? -1 : 1));
  void r; void demob;
  return { acts, addedCount: addedAt.length };
}

const textAt = (a: DsvChainActivity, i: number): string => (a.text2 && a.renameAt != null && i >= a.renameAt ? a.text2 : a.text);

export function chainSheet(chain: DsvChain, i: number): DsvChainRow[] {
  const alive = chain.acts.filter((a) => a.b <= i && i < a.d);
  return alive.map((a, j) => {
    let progress = a.c <= i ? 1 : 0;
    if (i === 11 && a.active) progress = 0.33;
    if (i === 11 && a.code11) progress = a.code11;
    if (i === 8 && a.code8) progress = a.code8;
    return { key: a.key, no: j, row: 34 + j, text: textAt(a, i), loc: a.loc, progress, start: a.fin[i] - a.dur, end: a.fin[i] };
  });
}

export function dsvGanttSheets(chain: DsvChain = dsvChain()): DsvGanttSheetsResult {
  const cur = chainSheet(chain, 11), old = chainSheet(chain, 8);
  const oldByKey = new Map(old.map((r) => [r.key, r])), curByKey = new Map(cur.map((r) => [r.key, r]));
  const isPlain = (r: DsvChainRow): boolean => { const a = chain.acts.find((x) => x.key === r.key); return !a?.text2; };
  old.forEach((r, j) => { if (j) r.startF = `=O${r.row - 1}`; r.endF = `=N${r.row}+K${r.row}/24`; });
  const typedOver = new Set<string>();
  for (const r of cur) {
    if (typedOver.size >= 31) break;
    const o = oldByKey.get(r.key);
    if (!o || o.no === 0 || !isPlain(r)) continue;
    const above = old[o.no - 1], aboveCur = curByKey.get(above.key);
    if (aboveCur && isPlain(aboveCur) && r.text !== MOVE && above.text !== MOVE && r.no % 4 === 2) typedOver.add(r.key);
  }
  const open = new Set<string>([cur[0].key]);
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

export function dsvFolder(sheets: DsvChainRow[][] = CUTOFFS.map((_, i) => chainSheet(dsvChain(), i))): DsvFolderFile[] {
  const STAMP = ['251205', '251213_1850', '251220', '251227', '260103', '260110', '260116', '260124'];
  const sheetOf = (i: number, rows: DsvChainRow[] = sheets[i]): DsvFolderSheet => ({ name: CUTOFFS[i].sheet, scroll: SCROLL[i], stats: sheetStats(rows, CUTOFFS[i].dataDate), rows });
  const files: DsvFolderFile[] = [];
  const file = (name: string, saved: number | string, active: string, sh: DsvFolderSheet[]): number => files.push({ name, saved: typeof saved === 'number' ? saved : tmin(saved), active, sheets: sh });
  const extra: Record<number, number> = { 1: 1, 3: 1, 5: 1 };
  for (let i = 0; i < 8; i++) {
    file(`DSV_Petrel_Sch_${STAMP[i]}.xlsx`, CUTOFFS[i].dataDate + 120, CUTOFFS[i].sheet, [sheetOf(i)]);
    if (extra[i]) file(`DSV_Petrel_Sch_${STAMP[i].slice(0, 6)} (1).xlsx`, CUTOFFS[i].dataDate + 60, CUTOFFS[i].sheet, [sheetOf(i)]);
  }
  const s9 = sheets[9], st = (n: number): DsvFolderSheet => sheetOf(9, s9.slice(0, n));
  file('DSV_Petrel_Sch_260206.xlsx', '2026-02-06 09:00', 'DSV-Sch. 06-FEB', [st(187)]);
  file('DSV_Petrel_Sch_260206 (2).xlsx', '2026-02-06 11:40', 'DSV-Sch. 06-FEB', [st(187)]);
  file('DSV_Petrel_Sch_260206 (7).xlsx', '2026-02-07 15:05', 'DSV-Sch. 06-FEB', [st(190)]);
  file('DSV_Petrel_Sch_260206 (12).xlsx', '2026-02-08 10:30', 'DSV-Sch. 06-FEB', [st(193)]);
  file('DSV_Petrel_Sch_260206 (19).xlsx', '2026-02-10 08:12', 'DSV-Sch. 06-FEB', [st(193)]);
  file('DSV_Petrel_Sch_260210.xlsx', '2026-02-10 09:30', 'DSV-Sch. 10-FEB', [sheetOf(10)]);
  file('DSV_Petrel_Sch_260214.xlsx', '2026-02-14 08:00', 'DSV-Sch. 14-FEB', [sheetOf(11)]);
  file('DSV_Petrel_Sch_260214 (1).xlsx', '2026-02-14 07:10', 'DSV-Sch. 14-FEB', [sheetOf(11)]);
  const tpl = (name: string, a: number, b: number): DsvFolderSheet => ({ name, stats: sheetStats(sheets[0].slice(a, b), 0), rows: sheets[0].slice(a, b) });
  file('Tie-in templates.xlsx', '2026-01-05 10:00', 'Mech. Connector', [tpl('Mech. Connector', 0, 5), tpl('Post-PSD', 5, 9)]);
  file('Mech_Connector_template.xlsx', '2026-01-04 10:00', 'Mech. Connector', [tpl('Mech. Connector', 0, 5)]);
  file('Post-PSD_template.xlsx', '2026-01-04 11:00', 'Post-PSD', [tpl('Post-PSD', 5, 9)]);
  file('DSV_Petrel_Sch_260214_final.xlsx', '2026-02-14 09:20', 'DSV-Sch. 14-FEB',
    [{ ...sheetOf(8), hidden: true }, { ...st(193), hidden: true }, { ...sheetOf(10), hidden: true }, sheetOf(11)]);
  return files;
}

export const CATEGORIES: [string, number][] = [['Operational', 1], ['Weather', 0.9], ['Standby (Operator)', 0.85], ['Standby (Contractor)', 0], ['Breakdown', 1], ['Mob/Demob', 1]];
const OP_TYPES = ['Spool tie-in - Divers', 'Metrology - Divers', 'Bolt tensioning - Divers', 'Spool removal - Divers', 'Riser clamp install', 'Seabed preparation',
  'ROV survey', 'Diver survey', 'Marine growth removal', 'Lift and lower spool', 'Rigging and deck prep', 'Bell run', 'Decompression', 'Spool fabrication on deck',
  'CP survey', 'Flooding and gauging', 'Pre-commissioning support', 'Leak test - Operator scope', 'Valve operation - CPY witness', 'Work boat transfer - divers'];
export const LOG_TYPES: DsvLogType[] = ([
  ...OP_TYPES.map((t): [string, string] => [t, 'Operational']), ['Intra-field transit', 'Operational'] as [string, string],
  ['WOW', 'Weather'] as [string, string], ['Weather standby at location', 'Weather'] as [string, string],
  ...['Waiting on permit - CPY', 'Waiting on Operator instruction', 'Platform shutdown delay', 'Operator SIMOPS hold', 'Waiting on Operator materials', 'Grey area'].map((t): [string, string] => [t, 'Standby (Operator)']),
  ...['Waiting on equipment - CTR', 'Waiting on crew - CTR', 'Waiting on spares - CTR'].map((t): [string, string] => [t, 'Standby (Contractor)']),
  ...['Breakdown - Diving (CTR)', 'Breakdown - Vessel DP', 'Breakdown - Crane', 'Breakdown - ROV'].map((t): [string, string] => [t, 'Breakdown']),
  ['Mobilisation', 'Mob/Demob'] as [string, string], ['Jetty trip', 'Mob/Demob'] as [string, string],
]).map(([type, category]) => ({ type, category, account: category === 'Standby (Contractor)' ? 'Contractor A' : 'Operator B' }));
export const LOG_START: number = tmin('2025-10-25 00:00'), LOG_END: number = tmin('2026-02-16 00:00');
const DAY = 1440;
const MONTH_H: Record<string, number[]> = { Operational: [82, 546, 484, 524, 254], Weather: [0, 66, 118, 96, 32], 'Standby (Operator)': [14, 52, 70, 64, 36], 'Standby (Contractor)': [0, 22, 36, 28, 12],
  Breakdown: [0, 18, 20, 16, 10], 'Mob/Demob': [72, 16, 16, 16, 16] };
const TRANSIT_H = [6, 18, 18, 21, 15];
const PLATFORM_H: [string, number][] = [['PB-01', 276], ['PB-02', 336], ['PB-03', 228], ['PB-04', 432], ['PB-06', 168], ['PB-05', 372]];
const SL_OF: Record<string, string> = { 'PB-01': 'SL-01', 'PB-02': 'SL-02', 'PB-03': 'SL-03', 'PB-04': 'SL-04', 'PB-05': 'SL-05', 'PB-06': 'SL-05' };
const monthOf = (t: number): number => { const d = new Date(t * 60000); return (d.getUTCFullYear() - 2025) * 12 + d.getUTCMonth() - 9; };
const CAT_OF: Record<string, string> = Object.fromEntries(LOG_TYPES.map((t) => [t.type, t.category]));

function fixedLogRows(): InternalLogRow[] {
  const f: InternalLogRow[] = [];
  const fx = (s: string, e: string, type: string, desc: string, x: Partial<InternalLogRow> = {}): number => f.push({ s: tmin(s), e: tmin(e), type, desc, fixed: true, ...x });
  fx('2025-10-25 00:00', '2025-10-26 00:00', 'Mobilisation', 'Mobilise DSV Petrel at base, sea trials');
  fx('2025-10-26 00:00', '2025-10-27 00:00', 'Mobilisation', 'Load spools and baskets, saturation system checks');
  fx('2025-10-27 00:00', '2025-10-28 00:00', 'Mobilisation', 'Transit base to field PFBB');
  for (const [d, pre, x, type] of [['2025-11-08', 2, 1.5, 'WOW'], ['2025-11-21', 2, 2.5, 'WOW'], ['2025-11-29', 3, 2, 'Waiting on Operator instruction'],
    ['2025-12-12', 2, 3.5, 'WOW'], ['2025-12-24', 2, 1, 'Waiting on equipment - CTR'], ['2026-01-06', 2, 3, 'WOW'], ['2026-01-19', 2, 2.5, 'Waiting on Operator instruction']] as [string, number, number, string][]) {
    const mid = tmin(d + ' 00:00') + DAY, desc = type === 'WOW' ? 'Hs above the dive limit' : 'Holding for the next instruction';
    f.push({ s: mid - pre * H, e: mid, type, desc, fixed: true });
    f.push({ s: mid, e: mid + x * H, type, desc, fixed: true, cont: true });
  }
  fx('2025-11-03 10:00', '2025-11-03 13:00', 'Diver survey', 'As-found survey PB-01 riser base', { endRef: 2 });
  fx('2025-11-03 13:00', '2025-11-03 14:30', 'Waiting on spares - CTR', 'Waiting on HPU seal kit');
  for (const d of ['2025-11-18 08:00', '2025-12-15 14:00', '2026-02-10 09:00']) {
    const s = tmin(d);
    f.push({ s, e: s + 2 * H, type: 'Rigging and deck prep', desc: 'Rig lift frame on deck', fixed: true, endRef: 2 });
    f.push({ s: s + 2 * H, e: s + 2 * H, type: 'Work boat transfer - divers', desc: 'Crew change by work boat, logged at the same time', fixed: true });
  }
  fx('2025-11-14 09:00', '2025-11-14 11:00', 'Grey area', 'Operator radio silence during platform drill', { note: 'Agreed as Operator standby, MoM 15-Nov' });
  fx('2025-12-02 15:00', '2025-12-02 16:30', 'Grey area', 'Crane crossing waiting on platform', { note: 'Operator instruction by email' });
  fx('2025-12-20 07:00', '2025-12-20 08:00', 'Grey area', 'Holding for SIMOPS clearance', { note: 'SIMOPS log ref 44' });
  fx('2026-01-07 14:00', '2026-01-07 15:30', 'Grey area', 'Waiting at PB-03 for access', { platform: 'PB-03', note: '' });
  fx('2026-01-29 03:00', '2026-01-29 05:00', 'Grey area', 'Holding at PB-05 for line-up', { platform: 'PB-05', note: '' });
  fx('2026-02-05 11:00', '2026-02-05 12:30', 'Grey area', 'Operator permit query', { note: 'Permit office confirmed delay' });
  const tl = (s: string, e: string, type: string, desc: string, x?: Partial<InternalLogRow>): number => fx(s, e, type, desc, { sealine: 'SL-04', platform: 'PB-05', tail: true, ...x });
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
export function dsvLog(): DsvLogResult {
  const fixed = fixedLogRows();
  const days = (LOG_END - LOG_START) / DAY;
  const CHUNK: Record<string, number> = { Weather: 4, 'Standby (Operator)': 2, 'Standby (Contractor)': 2, Breakdown: 2, 'Mob/Demob': 4, Transit: 3 };
  const TYPE_OF: Record<string, string[]> = { Weather: ['WOW', 'Weather standby at location'], 'Standby (Operator)': ['Waiting on permit - CPY', 'Waiting on Operator instruction', 'Platform shutdown delay', 'Operator SIMOPS hold', 'Waiting on Operator materials'],
    'Standby (Contractor)': ['Waiting on equipment - CTR', 'Waiting on crew - CTR', 'Waiting on spares - CTR'], Breakdown: ['Breakdown - Vessel DP', 'Breakdown - Crane', 'Breakdown - ROV', 'Breakdown - Diving (CTR)'],
    'Mob/Demob': ['Jetty trip'], Transit: ['Intra-field transit'] };
  const left: Record<string, number[]> = {};
  for (const [c] of CATEGORIES) if (c !== 'Operational') left[c] = MONTH_H[c].map((h) => h * H);
  left.Transit = TRANSIT_H.map((h) => h * H);
  for (const r of fixed) {
    const c = r.type === 'Intra-field transit' ? 'Transit' : CAT_OF[r.type];
    if (c !== 'Operational') left[c][monthOf(r.s)] -= r.e - r.s;
  }
  const free: [number, number][][] = [];
  for (let d = 0; d < days; d++) {
    const a = LOG_START + d * DAY, b = a + DAY, iv: [number, number][] = [];
    let t = a;
    for (const r of fixed) if (r.e > a && r.s < b && r.e > r.s) { if (r.s > t) iv.push([t, r.s]); t = Math.max(t, r.e); }
    if (t < b) iv.push([t, b]);
    free.push(iv);
  }
  const cap = free.map((iv) => iv.reduce((s, [a, b]) => s + b - a, 0));
  const chunks: { c: string; len: number; type: string }[][] = free.map(() => []);
  for (const c of Object.keys(left)) left[c].forEach((m, mi) => {
    if (m < 0) throw new Error(`log synth: fixed rows exceed ${c} in month ${mi}`);
    const dd: number[] = [];
    for (let d = 0; d < days; d++) if (monthOf(LOG_START + d * DAY) === mi && cap[d] >= 8 * H) dd.push(d);
    const size = CHUNK[c] * H, n = Math.ceil(m / size);
    for (let j = 0; j < n; j++) {
      const len = Math.min(size, m - j * size);
      let at = Math.floor(((j + 0.5) * dd.length) / n), tries = 0;
      while (chunks[dd[at]].reduce((s, x) => s + x.len, 0) + len > cap[dd[at]] - 4 * H) { at = (at + 1) % dd.length; if (++tries > dd.length) throw new Error('log synth: month full'); }
      chunks[dd[at]].push({ c, len, type: TYPE_OF[c][j % TYPE_OF[c].length] });
    }
  });
  const rows: InternalLogRow[] = fixed.map((r) => ({ ...r }));
  let opN = 0;
  for (let d = 0; d < days; d++) {
    if (!cap[d]) continue;
    const cs = chunks[d], opTotal = cap[d] - cs.reduce((s, x) => s + x.len, 0);
    const base = Math.floor(opTotal / (cs.length + 1) / 30) * 30;
    const pieces: { c: string; len: number; type?: string }[] = [{ c: 'Operational', len: opTotal - base * cs.length }];
    for (const x of cs) pieces.push(x, { c: 'Operational', len: base });
    let iv = 0, t = free[d][0][0];
    for (const p of pieces) {
      let rem = p.len;
      const type = p.c === 'Operational' ? OP_TYPES[opN++ % 17] : (p.type ?? '');
      while (rem > 0) {
        if (t >= free[d][iv][1]) { iv++; t = free[d][iv][0]; }
        const len = Math.min(rem, free[d][iv][1] - t, 6 * H);
        rows.push({ s: t, e: t + len, type, desc: p.c === 'Transit' ? 'Move to next platform' : type === 'Jetty trip' ? 'Jetty trip for crew change and stores' : 'Work at platform' });
        t += len; rem -= len;
      }
    }
  }
  rows.sort((a, b) => a.s - b.s || a.e - b.e);
  const bounds: [string, number][] = [];
  { let acc = 0; for (const [p, h] of PLATFORM_H) { acc += h * H; bounds.push([p, acc]); } }
  bounds[bounds.length - 1][1] -= 43.5 * H;
  const out: InternalLogRow[] = [];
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
  const greyAt = [tmin('2026-01-07 14:00'), tmin('2026-01-29 03:00')];
  const seg = (lo: number, hi: number, want: number): void => {
    for (;;) {
      const idx: number[] = [];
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
  let linked = 0;
  for (const r of out) if (!r.tail && !r.cont && CAT_OF[r.type] === 'Operational' && linked < 1401) { r.act = 1 + Math.floor((linked * 168) / 1401); linked++; }
  const clean: DsvCleanLogRow[] = out.map((r) => ({ start: r.s, type: r.type, desc: r.desc, sealine: r.sealine ?? SL_OF[r.platform ?? ''] ?? '', platform: r.platform ?? '', spool: r.spool || '', act: r.act ?? null,
    note: r.note ?? '', endRef: r.endRef || 1, cont: !!r.cont }));
  const typed: DsvLogRow[] = clean.filter((r) => !r.cont).map(({ cont: _cont, ...r }) => r);
  return { rows: typed, clean, end: LOG_END, onHire: LOG_START, lookup: LOG_TYPES, acts: { 170: { plannedMin: 12 * H } } };
}

export const DATA_DATE: number = tmin('2026-02-14 06:00'), PREV_DATE: number = tmin('2026-02-10 06:00');
export const SEALINES: DsvSealine[] = [
  { id: 'SL-01', name: 'PB-01 riser to PLEM-A', shutdown: 'PB-01 SD', pipe: '406 mm OD x 15.9 mm WT X65' },
  { id: 'SL-02', name: 'PB-02 riser to PLEM-C', shutdown: 'PB-02 SD', pipe: '406 mm OD x 15.9 mm WT X65' },
  { id: 'SL-03', name: 'PB-03 to PLEM-B', shutdown: 'No SD', pipe: '323 mm OD x 12.7 mm WT X52' },
  { id: 'SL-04', name: 'PB-04 riser to PLEM-B', shutdown: 'PB-04 SD', pipe: '457 mm OD x 17.5 mm WT X65' },
  { id: 'SL-05', name: 'PB-05 riser to PB-06 riser', shutdown: 'PB-06 SD', pipe: '273 mm OD x 12.7 mm WT X52' },
];
type StepSpec = [string, string, number, (string | null)?, number?, number?, string?];
const STEPS: Record<string, StepSpec[]> = {
  'SL-01': [['Step-1', 'Metrology PB-01 riser flange', 1.5], ...[1, 2, 3, 4, 5, 6].map((k): StepSpec => [`Step-${k + 1}`, `Install Spool ${k}`, 2, `SP-01-0${k}`]),
    ['Remove-1', 'Recover existing spool R-01-1', 1, 'R-01-1'], ['Step-8', 'Leak test SL-01', 1.5], ['Step-9', 'CP survey SL-01', 1], ['Step-10', 'As-left survey SL-01', 1], ['Final', 'Handover SL-01', 0.5]],
  'SL-02': [['Step-1', 'Metrology PB-02 riser flange', 1.5], ['Remove-1', 'Recover existing spool R-02-1', 1, 'R-02-1'], ['Remove-2', 'Recover existing spool R-02-2', 1, 'R-02-2'],
    ...[1, 2, 3, 4, 5, 6, 7].map((k): StepSpec => [`Step-${k + 1}`, `Install Spool ${k}`, 2, `SP-02-0${k}`]), ['Step-9', 'Mech. Connector repair Spool 4', 2], ['Step-10', 'Leak test SL-02', 1], ['Final', 'Handover SL-02', 0.5]],
  'SL-03': [['Step-1', 'Metrology PB-03 flange', 1.5], ...[1, 2, 3, 4, 5].map((k): StepSpec => [`Step-${k + 1}`, `Install Spool ${k}`, 2.5, `SP-03-0${k}`]),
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
const PLAN_KNOTS: [number, string][] = [[0, '2025-10-28 00:00'], [16.65, '2025-12-01 00:00'], [54.1125, '2026-01-01 00:00'], [85.1, '2026-02-01 00:00'], [89.8175, '2026-02-14 06:00'], [92.5, '2026-02-22 19:00']];
const ACT_SPAN: Record<string, [string, string]> = { 'SL-01': ['2025-10-28 00:00', '2025-12-25 00:00'], 'SL-02': ['2025-12-01 00:00', '2025-12-31 00:00'], 'SL-03': ['2026-01-01 00:00', '2026-01-30 00:00'],
  'SL-05': ['2026-01-16 00:00', '2026-01-31 00:00'] };
const ACT_FIXED: Record<string, [string, string | null]> = {
  'SL-04/Remove-1': ['2026-01-03 06:00', '2026-01-04 02:00'], 'SL-04/Remove-2': ['2026-01-05 10:00', null], 'SL-04/Step-1': ['2026-01-08 06:00', '2026-01-08 20:00'],
  'SL-04/Step-2': ['2026-01-14 06:00', '2026-01-15 18:00'], 'SL-04/Step-3': ['2026-01-19 02:00', '2026-01-20 14:00'], 'SL-04/Step-4': ['2026-01-24 06:00', '2026-01-25 22:00'],
  'SL-04/Step-5': ['2026-01-29 10:00', '2026-01-31 02:00'], 'SL-04/Step-6': ['2026-02-03 06:00', '2026-02-04 20:00'], 'SL-04/Step-7': ['2026-02-08 02:00', '2026-02-09 06:00'],
  'SL-04/Step-8': ['2026-02-12 06:00', null], 'SL-03/Step-9': ['2026-02-12 18:00', null],
  'SL-05/Step-4': ['2026-02-05 06:00', '2026-02-11 12:00'], 'SL-05/Step-5': ['2026-02-10 08:00', '2026-02-11 20:00'], 'SL-05/Step-6': ['2026-02-12 00:00', '2026-02-12 18:00'],
  'SL-05/Step-7': ['2026-02-12 18:00', '2026-02-13 12:00'], 'SL-05/Step-8': ['2026-02-13 20:00', null],
};
const FC: Record<string, [string, string]> = { 'SL-04/Remove-2': ['2026-02-21 06:00', '2026-02-22 06:00'], 'SL-04/Step-8': ['2026-02-12 06:00', '2026-02-15 18:00'], 'SL-04/Final': ['2026-02-24 06:00', '2026-02-26 14:00'],
  'SL-03/Step-9': ['2026-02-12 18:00', '2026-02-16 12:00'], 'SL-05/Step-8': ['2026-02-13 20:00', '2026-02-17 06:00'], 'SL-05/Step-9': ['2026-02-17 06:00', '2026-02-19 18:00'],
  'SL-05/Remove-1': ['2026-02-19 18:00', '2026-02-21 06:00'], 'SL-05/Step-10': ['2026-02-26 14:00', '2026-02-27 18:00'], 'SL-05/Final': ['2026-02-27 18:00', '2026-02-28 10:00'] };

/** the 58 spool steps as the 14-FEB Gantt rows read them: { sealine, code, desc, spool, weight, prog10, prog14, shutdown, pStart, pFinish, aStart, aFinish, fStart, fFinish } */
export function dsvSteps(): DsvStep[] {
  const steps: DsvStep[] = [];
  for (const sl of SEALINES) for (const [code, desc, weight, spool = null, p10 = 100, p14 = 100, sd] of STEPS[sl.id])
    steps.push({ sealine: sl.id, code, desc, spool, weight, prog10: p10, prog14: p14, shutdown: sd || (/Install|Recover|Closing|Spool/.test(desc) ? sl.shutdown : 'No SD'), pStart: 0, pFinish: 0, aStart: null, aFinish: null, fStart: null, fFinish: null });
  const kn: [number, number][] = PLAN_KNOTS.map(([v, t]) => [v, tmin(t)]);
  let c = 0, t = kn[0][1];
  for (const s of steps) {
    const [v, T] = kn.find(([kv]) => kv > c + 1e-9)!;
    s.pStart = Math.round(t); t += (s.weight * (T - t)) / (v - c); c += s.weight; s.pFinish = Math.round(t);
  }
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
    const f = FC[`${s.sealine}/${s.code}`];
    s.fStart = f ? tmin(f[0]) : s.aStart; s.fFinish = f ? tmin(f[1]) : s.aFinish;
  }
  return steps;
}

const END_SPEC: Record<string, [number, number, number, number, number]> = {
  'SL-01': [9, 2, 1, 3, 1], 'SL-02': [10, 2, 1, 3, 2], 'SL-03': [7, 0, 0, 2, 1], 'SL-05': [5, 2, 2, 0, 3] };
const PLEM_OF: Record<string, string> = { 'SL-01': 'PLEM-A', 'SL-02': 'PLEM-C', 'SL-03': 'PLEM-B', 'SL-04': 'PLEM-B' };
const RISER_OF: Record<string, string[]> = { 'SL-01': ['PB-01'], 'SL-02': ['PB-02'], 'SL-04': ['PB-04'], 'SL-05': ['PB-05', 'PB-06'] };

export function dsvSpools(steps: DsvStep[] = dsvSteps()): DsvSpool[] {
  void steps;
  const sp: DsvSpool[] = [];
  const W = '18" WN 1500#', S9 = '18" SW 900#', N9 = '18" WN 900#';
  const sl4: [string, string, string, string, string, string, number, string][] = [['SP-04-01', 'Spool 1 (riser)', 'PB-04', '04-02', W, W, 21.4, 'Onshore'], ['SP-04-02', 'Spool 2 (CS)', '04-01', '04-03', W, S9, 15.8, 'Onshore'],
    ['SP-04-03', 'Spool 3', '04-02', '04-04', S9, S9, 14.2, 'Onshore'], ['SP-04-04', 'Spool 4', '04-03', '04-05', S9, 'weld', 12.9, 'GN'], ['SP-04-05', 'Spool 5', '04-04', '04-06', 'weld', S9, 13.6, 'GN'],
    ['SP-04-06', 'Spool 6', '04-05', '04-07', S9, S9, 11.1, 'Onshore'], ['SP-04-07', 'Spool 7 (MC side)', '04-06', '04-08', S9, 'mech. conn.', 9.8, 'Onshore'],
    ['SP-04-08', 'Closing spool 8', '04-07', 'PLEM-B', S9, N9, 10.4, 'Closing']];
  for (const [id, name, from, to, up, down, dry, fab] of sl4) sp.push({ id, sealine: 'SL-04', name, from, to, up, down, dry, fab, kind: 'new', side: id === 'SP-04-01' ? 'export' : 'receiving' });
  sp.push({ id: 'R-04-1', sealine: 'SL-04', name: 'Removal 1', from: 'PB-04', to: 'old', up: 'existing', down: 'existing', dry: 8.6, fab: 'Removal', kind: 'removal' });
  sp.push({ id: 'R-04-2', sealine: 'SL-04', name: 'Removal 2', from: 'old', to: 'PLEM-B', up: 'existing', down: 'existing', dry: null, fab: 'Removal', kind: 'removal',
    events: [{ at: tmin('2026-01-05 10:00'), text: 'Cut free and wet stored at KP 0.4, weight TBC' }, { at: tmin('2026-02-22 06:00'), text: 'Recover to Barge B-01 (punch P-03)', forecast: true }] });
  const nNew: Record<string, number> = { 'SL-01': 6, 'SL-02': 7, 'SL-03': 5, 'SL-05': 4 };
  const nRem: Record<string, number> = { 'SL-01': 1, 'SL-02': 2, 'SL-03': 0, 'SL-05': 1 };
  const exportN: Record<string, number> = { 'SL-01': 1, 'SL-02': 2, 'SL-03': 1, 'SL-05': 1 };
  for (const sl of ['SL-01', 'SL-02', 'SL-03', 'SL-05']) {
    const [flanged, r71, ris, plem, ex] = END_SPEC[sl], n = nNew[sl], ends: { flange: string; to: string }[] = [];
    const tos: string[] = [...(RISER_OF[sl] || []).slice(0, ris), ...Array<string>(plem).fill(PLEM_OF[sl]), ...Array<string>(ex).fill('existing')];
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

export const SPOOL_MENTIONS: DsvSpoolMention[] = [
  { sheet: 'Spools', cell: 'D6', sealine: 'SL-04', text: 'Spool 2 (CS)', rows: 1, register: true },
  { sheet: 'DSV-Sch. 14-FEB', sealine: 'SL-04', text: 'CS SPOOL 2', rows: 4 },
  { sheet: 'Logbook', sealine: 'SL-04', text: 'Spool#2', rows: 31 },
  { sheet: 'Logbook', sealine: 'SL-04', text: 'Spool #2', rows: 12 },
  { sheet: 'Logbook', sealine: 'SL-04', text: 'Spool 2 (CS) ', rows: 3 },
  { sheet: 'Punch List', cell: 'C4', sealine: 'SL-04', text: 'Sp-2 CS', rows: 1 },
  { sheet: 'Logbook', sealine: 'SL-02', text: 'Spool#2', rows: 18 },
];
export const PUNCH: DsvPunchItem[] = [
  { no: 'P-01', topic: 'PLEM-B mudmat gap', related: 'SL-03', desc: '40 mm gap under SE corner', action: 'Grout bag, re-survey level', by: 'R-1', date: tmin('2026-02-06'), owner: 'Contractor A div.', due: tmin('2026-02-20'), status: 'OPEN' },
  { no: 'P-02', topic: 'Valve indicators', related: 'SL-02 PB-02', desc: 'Position plates unreadable', action: 'Replace indicator plates', by: 'R-2', date: tmin('2026-02-08'), owner: 'Operator B', due: tmin('2026-02-24'), status: 'OPEN' },
  { no: 'P-03', topic: 'Recover existing spool', related: 'SL-04 R-04-2', desc: 'Wet stored at KP 0.4 since 05 Jan', action: 'Recover to Barge B-01', by: 'R-1', date: tmin('2026-02-09'), owner: 'Contractor A div.', due: tmin('2026-02-22'), status: 'OPEN', ganttRow: 171 },
  { no: 'P-04', topic: 'CP re-measurement', related: 'SL-01 PB-01', desc: 'CP reading at tie-in out of range', action: 'Re-measure with SS-1 spread', by: 'R-2', date: tmin('2026-02-11'), owner: 'Surveyor D', due: tmin('2026-02-26'), status: 'OPEN' },
  { no: 'P-05', topic: 'Freespan #10', related: 'SL-05 KP 2.4', desc: 'Span 1.8 m over allowable', action: 'Grout bag supports (2)', by: 'R-2', date: tmin('2026-02-12'), owner: 'Contractor A div.', due: tmin('2026-02-27'), status: 'OPEN' },
];
export const CERTIFICATES: DsvCertificate[] = [{ sealine: 'SL-03', state: 'issued', at: tmin('2026-02-12') }, { sealine: 'SL-01', state: 'draft' }, { sealine: 'SL-04', state: 'after closing spool 8' }];
export const FRAGNET: DsvFragnet = {
  sheet: 'Mech. Connector', attachRow: 96, range: 'B33:Q59', inFrom: 'Recover Spool 4', inLagH: 2, outTo: 'Install SL-02 Spool 5',
  steps: [['Set up lift frame, lift spool', 6], ['Diamond-wire cut', 6], ['Concrete coating removal', 8], ['Bare-metal clean', 5], ['Bevel pipe end', 4], ['Ovality check', 3],
    ['UT wall thickness', 3], ['Mark insertion depth', 3], ['Connector vendor V mobilisation', 43, 'SS'], ['On-deck connector check', 4], ['Lower and align', 6],
    ['Diver push to insertion depth', 4], ['Bolt install and tension', 8], ['Leak test, as-left survey', 5]],
  predecessorFinish: tmin('2025-12-27 22:00'),
};

export function dsvDeliverables(): DsvDeliverable[] {
  const kinds = ['Inspection report', 'As-built drawing', 'Survey video', 'Dive log', 'Test certificate', 'Material certificate', 'Photo log', 'Daily report'];
  const fmts = ['PDF', 'DWG', 'MP4', 'PDF', 'PDF', 'PDF', 'JPG', 'XLSX'];
  return Array.from({ length: 64 }, (_, i) => ({ item: `${kinds[i % 8]} ${String(Math.floor(i / 8) + 1).padStart(2, '0')}`, format: fmts[i % 8], scope: `Scope ${1 + (i % 4)}`,
    due: tmin('2024-03-01') + (i % 20) * 1440 * 7, received: i === 17 ? tmin('2024-04-02') : null }));
}

export const SNAPSHOT_PCT: number[] = [15.7, 25.0, 40.0, 56.0, 61.9, 70.0, 76.0, 81.5, 86.38, 86.54];

export function dsvDashSheet(steps: DsvStep[] = dsvSteps()): Map<string, DsvDashCell> {
  const m = new Map<string, DsvDashCell>(), sl4 = steps.filter((s) => s.sealine === 'SL-04');
  m.set('M2', { f: '=TODAY()-1', v: tmin('2026-02-15') });
  m.set('AB2', { v: 114 });
  m.set('AB4', { v: '25-Oct-2025 to 15-Feb-2026 (114 Days)' });
  const off: Record<string, number> = { M8: 120, N8: 30, N10: -180, M11: 90, M12: -600, M13: 60, N13: -240, M14: 120, N15: -840, M16: 180, N16: -360 };
  sl4.forEach((s, k) => {
    const r = 8 + k;
    if (s.aStart != null) m.set('M' + r, { v: s.aStart + (off['M' + r] || 0) });
    if (s.aFinish != null) m.set('N' + r, { v: s.aFinish + (off['N' + r] || 0) });
  });
  m.set('R21', { f: '=AVERAGE(AVERAGE(R8:R9),AVERAGE(R10:R18))', v: 86.0 });
  m.set('AF8', { v: 'Receiving Done 5 / 6' });
  return m;
}

export function dsvBook(): DsvBook {
  const steps = dsvSteps(), spools = dsvSpools(steps), L = dsvLog(), cur = chainSheet(dsvChain(), 11);
  const blank = (n: number): unknown[][] => Array.from({ length: n }, () => []);
  const g = blank(32), hd: unknown[] = [];
  ([[1, 'No'], [2, 'Task'], [3, 'Location'], [10, 'Dur h'], [13, 'Start'], [14, 'Finish'], [15, 'Progress'], [16, 'Actual start']] as [number, string][]).forEach(([c, t]) => { hd[c] = t; });
  g.push(hd);
  let noAct = 0, zeroAct = 0;
  cur.forEach((r, j) => {
    const row: unknown[] = [];
    row[1] = { v: j + 1, f: j % 4 === 3 ? '=ROW()-34' : '=ROW()-33' };
    row[2] = r.text; row[3] = r.loc; row[10] = (r.end - r.start) / H; row[13] = r.start; row[14] = r.end; row[15] = r.progress;
    let a: number | null = r.progress > 0 ? r.start : null;
    if (a != null && j >= 10 && noAct < 3 && j % 5 === 0) { a = null; noAct++; } else if (a == null && zeroAct < 2) { a = r.start; zeroAct++; }
    row[16] = a;
    g.push(row);
  });
  const shapes = ['Shutdown (01 - 03 Dec 2025)', 'Shutdown (10 - 12 Jan 2026)', 'Shutdown (05 - 06 Feb 2026)', 'Shutdown (24 - 26 Feb 2026)', 'Legend: fc = forecast'];
  const lg: unknown[][] = [['P1 · DSV Petrel · Logbook · 1,880 rows'], [], ['Date', 'Start', 'End', 'Dur h', 'Activity type', 'Work description', 'Sealine', 'Platform', 'Spool No.', 'Schedule payment', 'Note']];
  const na = new Set(L.rows.map((_r, i) => i).filter((i) => i && L.rows[i].type === 'Decompression' && L.rows[i - 1].type === 'Decompression' && L.rows[i - 1].platform === L.rows[i].platform)
    .filter((_, k) => k % 8 === 3).slice(0, 6));
  L.rows.forEach((r, i) => {
    const R = 4 + i;
    lg.push([Math.floor(r.start / 1440) * 1440, r.start, { v: null, f: `=B${R + r.endRef}` }, null, na.has(i) ? { v: '#N/A', f: `=VLOOKUP(E${R},Pivot!$Y$9:$Z$46,2,FALSE)` } : r.type,
      r.desc, r.sealine, r.platform, r.spool, null, r.note]);
  });
  lg.push(['Last Row', L.end]);
  const sp: unknown[][] = [['Spools register'], [], ['ID', 'Sealine', 'Name', 'From', 'To', 'Up', 'Down', 'Dry t', 'Fab'],
    ...spools.map((s) => [s.id, s.sealine, s.name, s.from, s.to, s.up, s.down, s.dry, s.fab]), [], ['Total Tie-in Points = 44']];
  const db = blank(20), dbRow = (r: number, t: string): void => { db[r][7] = t; };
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
