import {actStartDay,actFinishDay} from '../../util/finishDay.js';
import {isoOf} from './projectProps.ts';
export interface PairTimelineBar {
  left: number;
  right: number;
  ms: boolean;
  label: string;
}

export interface PairTimelineRow {
  id: string;
  name: string;
  bars: [PairTimelineBar | null, PairTimelineBar | null];
  moved: boolean;
}

export interface PairTimelineResult {
  data: PairTimelineRow[];
  min: number;
  span: number;
  ticks: string[];
}

export interface PairEntry {
  project?: {
    startDate?: string;
    activities: Array<{ id: string; name: string; dur?: number; [key: string]: unknown }>;
  };
}

export interface PairPlanLike {
  S?: Record<string, number>;
  F?: Record<string, number>;
}

export const pairLabels = { title: 'Scenario overlay', diff: 'Changed only', filter: 'Activity ID or name', prev: 'Previous', next: 'Next', empty: 'No matching activities' } as const;
export function pairTimeline(pair: unknown[], plans: unknown, origin?: string | number | null): PairTimelineResult {
  const planList = plans as PairPlanLike[];
  const originStr = origin == null ? '' : String(origin);
  const rows = new Map<string, { id: string; name: string; bars: [PairTimelineBar | null, PairTimelineBar | null] }>();
  let min = Infinity, max = -Infinity;
  (pair as PairEntry[]).forEach(({ project }, i) => {
    if (!project) return;
    const start = project.startDate || originStr, cp = planList[i];
    const offset = Number.isFinite(Date.parse(start)) && Number.isFinite(Date.parse(originStr)) ? Math.round((Date.parse(start) - Date.parse(originStr)) / 86400000) : 0;
    for (const a of project.activities) {
      const s = actStartDay(a, cp.S?.[a.id]), f = actFinishDay(a, cp.F?.[a.id]);
      if (!Number.isFinite(s) || !Number.isFinite(f)) continue;
      if (!rows.has(a.id)) rows.set(a.id, { id: a.id, name: a.name, bars: [null, null] });
      const left = offset + s, right = offset + f;
      rows.get(a.id)!.bars[i] = { left, right, ms: a.dur === 0, label: [s, f].map(d => isoOf(d, start) || `D${d}`).join(' / ') };
      min = Math.min(min, left); max = Math.max(max, right);
    }
  });
  const span = Math.max(1, max - min + 1);
  const data: PairTimelineRow[] = Array.from(rows.values(), r => { const [a, b] = r.bars; return { ...r, moved: !a || !b || a.left !== b.left || a.right !== b.right || a.ms !== b.ms }; });
  return { data, min, span, ticks: !data.length ? [] : Array.from({ length: 5 }, (_, i) => { const d = Math.round(min + i * (span - 1) / 4); return isoOf(d, origin) || `D${d}`; }) };
}
