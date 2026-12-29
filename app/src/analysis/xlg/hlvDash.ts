// HLV book, Dashboard (canvas row 8, board 40, cards XLG-76, XLG-77). Pure; moments in minutes (fieldTime.js), hours decimal.
import { DAY, round } from './fieldTime.ts';
import { wasmHlvVesselTime } from '../../engine/analysisWasmBridge.ts';

export type HlvTimeClass = 'Productive' | 'Transit' | 'Standby Operator' | 'Standby Contractor' | 'WOW' | 'Equipment' | 'Mob / Demob';

export interface HlvVesselTimeRow {
  cls: HlvTimeClass | string;
  start: number;
  end: number;
}

export interface HlvWbsRow {
  id: string;
  weight: number;
  progress: number;
  plan: number;
  source?: string;
}

export interface HlvTile {
  id: string;
  value: string;
  sub: string;
  source: { sheet: string; rows: string };
  readOnly: true;
}

export const TIME_CLASSES: HlvTimeClass[] = ['Productive', 'Transit', 'Standby Operator', 'Standby Contractor', 'WOW', 'Equipment', 'Mob / Demob'];

const TIME_CLASS_IDX = new Map<string, number>(TIME_CLASSES.map((c, i) => [c, i]));

export function vesselTime({ rows, cutoff }: { rows: HlvVesselTimeRow[]; cutoff: number }) {
  const n = rows.length;
  if (n > 0) {
    const clsIds = new Uint8Array(n);
    const starts = new Float64Array(n);
    const ends = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const r = rows[i];
      const idx = TIME_CLASS_IDX.get(r.cls);
      if (idx === undefined) throw new Error(`hlvDash: unknown time class ${r.cls}`);
      clsIds[i] = idx;
      starts[i] = r.start;
      ends[i] = r.end;
    }
    const raw = wasmHlvVesselTime(clsIds, starts, ends, cutoff);
    if (raw) {
      return {
        rows: TIME_CLASSES.map((c, i) => ({
          cls: c,
          toDate: raw[i * 3],
          pct: raw[i * 3 + 1],
          last24: raw[i * 3 + 2],
        })),
        total: raw[21],
        last24: raw[22],
        utilisation: raw[23],
      };
    }
  }
  const clip = (r: HlvVesselTimeRow, a: number, b: number): number => Math.max(0, Math.min(r.end, b) - Math.max(r.start, a));
  const by = new Map<string, { toDate: number; last24: number }>(TIME_CLASSES.map((c) => [c, { toDate: 0, last24: 0 }]));
  for (const r of rows) {
    if (!by.has(r.cls)) throw new Error(`hlvDash: unknown time class ${r.cls}`);
    const b = by.get(r.cls)!; b.toDate += clip(r, -Infinity, cutoff); b.last24 += clip(r, cutoff - DAY, cutoff);
  }
  const total = [...by.values()].reduce((s, b) => s + b.toDate, 0), t24 = [...by.values()].reduce((s, b) => s + b.last24, 0);
  return {
    rows: TIME_CLASSES.map((c) => ({ cls: c, toDate: round(by.get(c)!.toDate / 60, 1), pct: total ? round(100 * by.get(c)!.toDate / total, 1) : 0, last24: round(by.get(c)!.last24 / 60, 1) })),
    total: round(total / 60, 1), last24: round(t24 / 60, 1), utilisation: total ? round(100 * by.get('Productive')!.toDate / total, 1) : 0,
  };
}

export const JACKET_TEMPLATE: Array<[string, number]> = [['Launch', 0.036], ['Upend', 0.06], ['Set-down', 0.04], ['Pile stab', 0.06], ['Piling', 0.352], ['Grouting', 0.152], ['Pile cut', 0.036], ['Boatlanding', 0.02], ['Jacket survey', 0.02]];
export const TOPSIDE_TEMPLATE: Array<[string, number]> = [['Lift', 0.112], ['Hook-up', 0.08], ['Post-survey', 0.016], ['Weigh anchors', 0.016]];

export function wbsRows({ platforms = [], current }: {
  platforms?: Array<{ id: string; weight: number; complete?: boolean }>;
  current?: { id: string; weight: number; actual: Record<string, number>; plan: Record<string, number>; hookup?: { done: number; total: number } | null } | null;
}): HlvWbsRow[] {
  const rows: HlvWbsRow[] = platforms.map((p) => ({ id: p.id + ' jacket + topside', weight: p.weight, progress: p.complete ? 1 : 0, plan: 1, source: 'tracker' }));
  if (current) {
    for (const [part, tpl] of [['jacket', JACKET_TEMPLATE], ['topside', TOPSIDE_TEMPLATE]] as Array<[string, Array<[string, number]>]>) {
      for (const [step, f] of tpl) {
        const hook = step === 'Hook-up' && current.hookup;
        rows.push({
          id: `${current.id} ${part} · ${step}`, weight: current.weight * f,
          progress: hook ? (current.hookup!.total ? current.hookup!.done / current.hookup!.total : 0) : (current.actual[step] || 0),
          plan: current.plan[step] || 0,
          source: hook ? 'Hook-up Tracker' : step === 'Lift' ? 'Lift Register' : step === 'Piling' ? 'Pile Log' : 'Gantt',
        });
      }
    }
  }
  return rows;
}

export function weightedProgress(rows: HlvWbsRow[]) {
  const sum = rows.reduce((s, r) => s + r.weight, 0);
  if (round(sum, 3) !== 1) throw new Error(`hlvDash: weights sum to ${round(sum, 3)}, not 1.000`);
  const earned = rows.reduce((s, r) => s + r.weight * r.progress, 0), planned = rows.reduce((s, r) => s + r.weight * r.plan, 0);
  return {
    rows: rows.map((r) => ({ ...r, weight: round(r.weight, 3), earned: round(r.weight * r.progress, 3), planned: round(r.weight * r.plan, 3), pct: round(100 * r.progress) })),
    weights: round(sum, 3), overall: round(100 * earned, 1), plan: round(100 * planned, 1), spi: planned ? round(earned / planned, 3) : null,
  };
}

export function hlvTiles({ wbs, hookup, lifts, piles, time, finish, punch }: {
  wbs: { overall: number; plan: number; spi: number | null };
  hookup: { pct: number; done: number; total: number; late: number; platform: string };
  lifts: { lifts: number; dryT: number; lifted: number; total: number; hPerPile: number };
  piles: { platformsDone: number; platforms: number; driven: number; total: number };
  time: { utilisation: number; total: number };
  finish: { varDays: number; forecast: string; base: string };
  punch: { open: number; a: number; b: number };
}): HlvTile[] {
  const t = (id: string, value: string, sub: string, sheet: string, rows: string): HlvTile => ({ id, value, sub, source: { sheet, rows }, readOnly: true });
  return [
    t('structures', `${piles.platformsDone} / ${piles.platforms}`, `piles ${piles.driven} / ${piles.total}`, 'Pile Log', 'all'),
    t('overall', `${wbs.overall} %`, `plan ${wbs.plan} % · SPI ${wbs.spi}`, 'Dashboard', 'weighted progress'),
    t('finish', `${finish.varDays >= 0 ? '+' : ''}${finish.varDays} d`, `forecast ${finish.forecast} · base ${finish.base}`, 'Aurora-Sch.', 'forecast finish'),
    t('hookup', `${hookup.pct} %`, `${hookup.done} / ${hookup.total} steps · ${hookup.late} past target`, 'Hook-up Tracker', hookup.platform),
    t('lifts', `${lifts.lifts} · ${lifts.dryT} t`, `${lifts.lifted} of ${lifts.total} lifts · ${lifts.hPerPile} h per pile`, 'Lift Register', 'DPR period'),
    t('punch', `${punch.open} open`, `A ${punch.a} · B ${punch.b}`, 'Punch List', 'open'),
    t('time', `${time.utilisation} %`, `${time.total} h to date`, 'Logbook', 'all'),
  ];
}
