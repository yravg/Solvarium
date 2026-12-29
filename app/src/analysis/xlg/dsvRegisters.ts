// XLG-50..57 the DSV book registers (boards 33 / 34): the Spools register linked to the Gantt by spool ID, the flange-class gasket rule and
// computed tie-in counts, removal spools and their events, the spool name-variant merge, the chain per sealine and the lift check, the Punch
// List, the Mech. Connector repair as a fragnet, and the leftover deliverables sheet. Pure; moments are integer minutes (dsvTime.js).
import { placeHours } from './dsvGantt.ts';
import {
  wasmDsvLiftCheck,
  wasmDsvPunchSummary,
  wasmDsvSpoolStatus,
  wasmDsvTieinCounts,
} from '../../engine/analysisWasmBridge.ts';

export interface DsvSpoolRecord {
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
  side?: 'export' | 'receiving' | string;
  events?: Array<{ at: number; [key: string]: unknown }>;
  [key: string]: unknown;
}

export interface DsvSpoolStep {
  sealine: string;
  code: string;
  desc?: string;
  spool?: string;
  weight: number;
  prog10?: number;
  prog14: number;
  aStart?: number | null;
  aFinish?: number | null;
  fStart?: number | null;
  fFinish?: number | null;
}

export interface DsvSpoolStatus {
  status: 'installed' | 'in progress' | 'planned' | 'recovered' | 'wet stored' | 'no step';
  pct: number | null;
  date: number | null;
  steps: string[];
}

export interface DsvLineBucket {
  scope: number;
  done: number;
  export: [number, number];
  receiving: [number, number];
  removals: [number, number];
  remaining?: number;
  pct?: number;
}

export interface DsvPunchItem {
  no: string | number;
  status: string;
  due?: number | null;
  related: string;
  [key: string]: unknown;
}

export interface DsvMention {
  sheet: string;
  text: string;
  sealine: string;
  rows: number;
  register?: boolean;
}

export const GASKET_RULES: Array<[string, string]> = [['900#', 'R70'], ['1500#', 'R71']];

export function spoolStatus(spools: DsvSpoolRecord[], steps: DsvSpoolStep[]): Map<string, DsvSpoolStatus> {
  if (spools.length) {
    const idMap = new Map<string, number>();
    const kinds = new Uint8Array(spools.length);
    const stepLists: string[][] = Array.from({ length: spools.length }, () => []);
    for (let i = 0; i < spools.length; i++) {
      idMap.set(spools[i].id, i);
      kinds[i] = spools[i].kind === 'removal' ? 1 : 0;
    }
    const sIds = new Int32Array(steps.length);
    const sW = new Float64Array(steps.length);
    const sP = new Float64Array(steps.length);
    const sA = new Float64Array(steps.length);
    const sF = new Float64Array(steps.length);
    for (let k = 0; k < steps.length; k++) {
      const s = steps[k];
      const idx = s.spool != null ? idMap.get(s.spool) : undefined;
      sIds[k] = idx === undefined ? -1 : idx;
      if (idx !== undefined) stepLists[idx].push(`${s.sealine}/${s.code}`);
      sW[k] = s.weight;
      sP[k] = s.prog14;
      sA[k] = s.aFinish == null ? NaN : s.aFinish;
      sF[k] = s.fFinish == null ? NaN : s.fFinish;
    }
    const wr = wasmDsvSpoolStatus(kinds, sIds, sW, sP, sA, sF, spools.length);
    if (wr) {
      const ST: DsvSpoolStatus['status'][] = ['no step', 'installed', 'in progress', 'planned', 'recovered', 'wet stored'];
      const out = new Map<string, DsvSpoolStatus>();
      for (let i = 0; i < spools.length; i++) {
        const o = i * 3;
        const pct = Number.isNaN(wr[o + 1]) ? null : wr[o + 1];
        const date = Number.isNaN(wr[o + 2]) ? null : wr[o + 2];
        out.set(spools[i].id, { status: ST[wr[o]] ?? 'no step', pct, date, steps: stepLists[i] });
      }
      return out;
    }
  }
  const out = new Map<string, DsvSpoolStatus>();
  for (const sp of spools) {
    const st = steps.filter((s) => s.spool === sp.id);
    if (!st.length) { out.set(sp.id, { status: 'no step', pct: null, date: null, steps: [] }); continue; }
    const w = st.reduce((a, s) => a + s.weight, 0), pct = Math.round((st.reduce((a, s) => a + s.weight * s.prog14, 0) / w) * 10) / 10;
    const done = pct >= 100, date = done ? Math.max(...st.map((s) => s.aFinish ?? -Infinity)) : Math.max(...st.map((s) => s.fFinish ?? -Infinity));
    const status: DsvSpoolStatus['status'] = sp.kind === 'removal' ? (done ? 'recovered' : pct > 0 ? 'wet stored' : 'planned') : done ? 'installed' : pct > 0 ? 'in progress' : 'planned';
    out.set(sp.id, { status, pct, date: Number.isFinite(date) ? date : null, steps: st.map((s) => `${s.sealine}/${s.code}`) });
  }
  return out;
}

export function gasketOf(flange: unknown, rules: Array<[string, string]> = GASKET_RULES): string | null {
  const f = String(flange ?? '').trim();
  if (!f || /^(weld|existing|mech\.? ?conn\.?|-)$/i.test(f)) return null;
  for (const [has, g] of rules) if (f.includes(has)) return g;
  return 'CHECK';
}

export function register(spools: DsvSpoolRecord[], steps: DsvSpoolStep[], rules: Array<[string, string]> = GASKET_RULES) {
  const st = spoolStatus(spools, steps);
  const rows = spools.map((sp) => ({
    ...sp, gskUp: gasketOf(sp.up, rules), gskDown: gasketOf(sp.down, rules), ...st.get(sp.id)!,
    style: sp.kind === 'removal' ? 'removal' : /closing/i.test(sp.fab) ? 'closing' : /^GN$/i.test(sp.fab) ? 'gn' : 'new',
  }));
  const byLine = new Map<string, DsvLineBucket>();
  for (const r of rows) {
    const b: DsvLineBucket = byLine.get(r.sealine) || { scope: 0, done: 0, export: [0, 0], receiving: [0, 0], removals: [0, 0] };
    if (r.kind === 'removal') { b.removals[1]++; if (r.status === 'recovered') b.removals[0]++; }
    else { const d = r.status === 'installed'; b.scope++; if (d) b.done++; const s = r.side === 'export' ? b.export : r.side === 'receiving' ? b.receiving : null; if (s) { s[1]++; if (d) s[0]++; } }
    byLine.set(r.sealine, b);
  }
  const total: DsvLineBucket = { scope: 0, done: 0, export: [0, 0], receiving: [0, 0], removals: [0, 0] };
  for (const b of byLine.values()) for (const k of ['export', 'receiving', 'removals'] as const) { total[k][0] += b[k][0]; total[k][1] += b[k][1]; }
  for (const b of byLine.values()) { total.scope += b.scope; total.done += b.done; }
  for (const b of [...byLine.values(), total]) { b.remaining = b.scope - b.done; b.pct = b.scope ? Math.round((b.done / b.scope) * 100) : 0; }
  return { rows, byLine, total };
}

const kindOf = (to: string): string => (/^PB-\d+/.test(to) ? 'riser' : /^PLEM/.test(to) ? 'plem' : /^existing|^old/.test(to) ? 'existing' : 'spool');
export function tieInCounts(spools: DsvSpoolRecord[], rules: Array<[string, string]> = GASKET_RULES) {
  if (spools.length && rules === GASKET_RULES) {
    const kinds = new Uint8Array(spools.length);
    const lineIds = new Uint32Array(spools.length);
    const upGsk = new Uint8Array(spools.length);
    const upKind = new Uint8Array(spools.length);
    const downGsk = new Uint8Array(spools.length);
    const downKind = new Uint8Array(spools.length);
    const lines: string[] = [];
    const lineMap = new Map<string, number>();
    const gCode = (g: string | null): number => (g == null ? 0 : g === 'R70' ? 1 : g === 'R71' ? 2 : 3);
    const kCode = (to: string): number => { const k = kindOf(to); return k === 'riser' ? 1 : k === 'plem' ? 2 : k === 'existing' ? 3 : 0; };
    for (let i = 0; i < spools.length; i++) {
      const sp = spools[i];
      kinds[i] = sp.kind === 'new' ? 0 : 1;
      if (sp.kind !== 'new') continue;
      let li = lineMap.get(sp.sealine);
      if (li === undefined) { li = lines.length; lines.push(sp.sealine); lineMap.set(sp.sealine, li); }
      lineIds[i] = li;
      upGsk[i] = gCode(gasketOf(sp.up, rules));
      upKind[i] = kCode(sp.from);
      downGsk[i] = gCode(gasketOf(sp.down, rules));
      downKind[i] = kCode(sp.to);
    }
    const wr = wasmDsvTieinCounts(kinds, lineIds, upGsk, upKind, downGsk, downKind, lines.length);
    if (wr) {
      const bySealine: Record<string, number> = {};
      for (let i = 0; i < lines.length; i++) if (wr[8 + i] > 0) bySealine[lines[i]] = wr[8 + i];
      return { total: wr[0], newFlanges: wr[1], existing: wr[2], R70: wr[3], R71: wr[4], CHECK: wr[5], risers: wr[6], plems: wr[7], bySealine } as { total: number; newFlanges: number; existing: number; R70: number; R71: number; CHECK: number; risers: number; plems: number; bySealine: Record<string, number>; [key: string]: any };
    }
  }
  const c: { total: number; newFlanges: number; existing: number; R70: number; R71: number; CHECK: number; risers: number; plems: number; bySealine: Record<string, number>; [key: string]: any } = {
    total: 0, newFlanges: 0, existing: 0, R70: 0, R71: 0, CHECK: 0, risers: 0, plems: 0, bySealine: {},
  };
  for (const sp of spools) {
    if (sp.kind !== 'new') continue;
    for (const [fl, to] of [[sp.up, sp.from], [sp.down, sp.to]] as Array<[string, string]>) {
      const g = gasketOf(fl, rules);
      if (!g) continue;
      c.total++; c[g] = (c[g] || 0) + 1; c.bySealine[sp.sealine] = (c.bySealine[sp.sealine] || 0) + 1;
      const k = kindOf(to);
      if (k === 'existing') c.existing++; else c.newFlanges++;
      if (k === 'riser') c.risers++;
      if (k === 'plem') c.plems++;
    }
  }
  return c;
}

export function removalLog(spool: DsvSpoolRecord): { events: Array<{ at: number; [key: string]: unknown }>; weightTbc: boolean } {
  return { events: (spool.events || []).slice().sort((a, b) => a.at - b.at), weightTbc: spool.kind === 'removal' && spool.dry == null };
}

const spoolNo = (text: unknown): number | null => {
  const t = String(text).toLowerCase().replace(/\bcs\b|\(cs\)/g, ' ').replace(/[#\-_().]/g, ' ').replace(/\s+/g, ' ').trim();
  const m = /^(?:spool|sp)\s*0*(\d+)$/.exec(t) || /^0*(\d+)\s*(?:spool|sp)$/.exec(t) || /^(?:spool|sp)?\s*0*(\d+)\s*(?:spool)?$/.exec(t);
  return m ? +m[1] : null;
};

export function mergeVariants(mentions: DsvMention[], spools: DsvSpoolRecord[]): { bySpool: Map<string, { spellings: Array<{ sheet: string; text: string; rows: number; register: boolean }>; rows: number }>; unmatched: DsvMention[] } {
  const out = new Map<string, { spellings: Array<{ sheet: string; text: string; rows: number; register: boolean }>; rows: number }>(), unmatched: DsvMention[] = [];
  for (const m of mentions) {
    const n = spoolNo(m.text);
    const sp = n == null ? null : spools.find((s) => s.kind === 'new' && s.sealine === m.sealine && spoolNo(s.name) === n);
    if (!sp) { unmatched.push(m); continue; }
    const e = out.get(sp.id) || { spellings: [], rows: 0 };
    e.spellings.push({ sheet: m.sheet, text: m.text, rows: m.rows, register: !!m.register }); if (!m.register) e.rows += m.rows;
    out.set(sp.id, e);
  }
  return { bySpool: out, unmatched };
}

export function spoolChain(spools: DsvSpoolRecord[], sealine: string): Array<{ id: string; from: string; to: string; up: string; down: string }> {
  const line = spools.filter((s) => s.sealine === sealine && s.kind === 'new');
  const code = (s: DsvSpoolRecord): string => s.id.replace(/^SP-/, '');
  const byCode = new Map(line.map((s) => [code(s), s]));
  let cur: DsvSpoolRecord | undefined = line.find((s) => !byCode.has(s.from)) || line[0];
  const out: Array<{ id: string; from: string; to: string; up: string; down: string }> = [], seen = new Set<string>();
  while (cur) {
    if (seen.has(cur.id)) throw new Error(`spool chain ${sealine} loops at ${cur.id}`);
    seen.add(cur.id); out.push({ id: cur.id, from: cur.from, to: cur.to, up: cur.up, down: cur.down });
    cur = byCode.get(cur.to);
  }
  return out;
}

export function liftCheck(spools: DsvSpoolRecord[], { swl }: { swl: number }): { heaviest: string | null; dry: number | null; pct: number | null; tbc: string[] } {
  if (spools.length) {
    const kinds = new Uint8Array(spools.length);
    const drys = new Float64Array(spools.length);
    const tbc: string[] = [];
    for (let i = 0; i < spools.length; i++) {
      kinds[i] = spools[i].kind === 'new' ? 0 : 1;
      drys[i] = spools[i].dry == null ? NaN : (spools[i].dry as number);
      if (spools[i].dry == null) tbc.push(spools[i].id);
    }
    const wr = wasmDsvLiftCheck(kinds, drys, swl);
    if (wr) {
      const idx = wr[0];
      return { heaviest: idx < 0 ? null : spools[idx].id, dry: idx < 0 ? null : wr[1], pct: idx < 0 ? null : wr[2], tbc };
    }
  }
  const neu = spools.filter((s) => s.kind === 'new' && s.dry != null);
  const h = neu.reduce<DsvSpoolRecord | null>((a, s) => (!a || (s.dry as number) > (a.dry as number) ? s : a), null);
  return { heaviest: h && h.id, dry: h && h.dry, pct: h ? Math.round(((h.dry as number) / swl) * 100) : null, tbc: spools.filter((s) => s.dry == null).map((s) => s.id) };
}

export function punchSummary(items: DsvPunchItem[], { dueBy }: { dueBy: number }): { open: number; closed: number; dueBy: Array<string | number> } {
  if (items.length) {
    const closedFlags = new Uint8Array(items.length);
    const dueDates = new Float64Array(items.length);
    for (let i = 0; i < items.length; i++) {
      closedFlags[i] = items[i].status === 'CLOSED' ? 1 : 0;
      dueDates[i] = items[i].due == null ? NaN : (items[i].due as number);
    }
    const wr = wasmDsvPunchSummary(closedFlags, dueDates, dueBy);
    if (wr && wr.length >= 3) {
      const dueList: Array<string | number> = [];
      for (let k = 0; k < wr[2]; k++) dueList.push(items[wr[3 + k]].no);
      return { open: wr[0], closed: wr[1], dueBy: dueList };
    }
  }
  const open = items.filter((p) => p.status !== 'CLOSED');
  return { open: open.length, closed: items.length - open.length, dueBy: open.filter((p) => p.due != null && p.due <= dueBy).map((p) => p.no) };
}

export function closePunch<T extends DsvPunchItem>(item: T, { evidence, by, at }: { evidence?: string; by?: string; at: number }): T & { status: 'CLOSED'; evidence: string; closedBy: string; closedAt: number } {
  if (!String(evidence || '').trim()) throw new Error(`${item.no}: closing needs evidence (photo or survey)`);
  if (!String(by || '').trim()) throw new Error(`${item.no}: closing needs the name of who closed it`);
  if (!Number.isFinite(at)) throw new Error(`${item.no}: closing needs a date`);
  return { ...item, status: 'CLOSED', evidence: evidence!, closedBy: by!, closedAt: at };
}

export function certificates<T extends { sealine: string }>(items: DsvPunchItem[], certs: T[]): Array<T & { carries: Array<string | number> }> {
  return certs.map((c) => ({ ...c, carries: items.filter((p) => p.status !== 'CLOSED' && p.related.split(' ')[0] === c.sealine).map((p) => p.no) }));
}

export function fragnet(
  def: { inLagH?: number; steps: Array<[string, number, string?]> },
  { predecessorFinish }: { predecessorFinish: number },
): { steps: Array<{ no: number; text: string; start: number; finish: number; float: number }>; summary: { start: number; finish: number; hours: number } } {
  const H = 60, start = predecessorFinish + (def.inLagH || 0) * H;
  const tasks = def.steps.map(([text, h], i) => ({ id: i + 1, text, dur: h * H, ...(i === 0 ? { snet: start } : {}) }));
  const links: Array<{ from: number; to: number; type: string; lagMin: number }> = [];
  def.steps.forEach(([, , rel], i) => {
    if (i === 0) return;
    if (rel === 'SS') { links.push({ from: 1, to: i + 1, type: 'SS', lagMin: 0 }); return; }
    links.push({ from: i, to: i + 1, type: 'FS', lagMin: 0 });
    if (def.steps[i - 1][2] === 'SS' && i >= 2) links.push({ from: i - 1, to: i + 1, type: 'FS', lagMin: 0 });
  });
  const placed = placeHours({ tasks, links }) as Array<{ start: number; finish: number; float: number }>;
  const steps = placed.map((p, i) => ({ no: i + 1, text: tasks[i].text, start: p.start, finish: p.finish, float: p.float }));
  const s = Math.min(...steps.map((x) => x.start)), f = Math.max(...steps.map((x) => x.finish));
  return { steps, summary: { start: s, finish: f, hours: (f - s) / H } };
}

export function deliverables<T extends { received?: unknown }>(rows: T[]): { rows: Array<T & { state: 'received' | 'open' }>; received: number } {
  return { rows: rows.map((r) => ({ ...r, state: r.received != null ? 'received' : 'open' })), received: rows.filter((r) => r.received != null).length };
}
export const archiveSheet = (sheet: string): Array<{ op: 'hide'; sheet: string; state: 'hidden' }> => [{ op: 'hide', sheet, state: 'hidden' }];
