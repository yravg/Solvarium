import { solveCPM } from '../../engine/engine.js';
import { actStartDay, actFinishDay } from '../../util/finishDay.js';
import { isoOf } from '../../workspace/logic/projectProps.js';
import type { ScheduleActivity, ScheduleProject } from './scenarioTypes.ts';

export interface PrintRow {
  id: string;
  name: string | undefined;
  start: string;
  finish: string;
  milestone: boolean;
  critical: boolean;
}

export interface PrintCardInput {
  project: ScheduleProject;
  title?: string;
  end?: string;
  target?: string;
  done?: number;
  total?: number;
  dataDate?: string;
  probability?: number | null;
  p50?: string;
  p80?: string;
  driver?: string | null;
  name?: string;
  run?: unknown;
  milestones?: Array<{ id: string; name?: string; date: string }>;
  [key: string]: unknown;
}

export interface PrintCardModel extends PrintCardInput {
  rows: PrintRow[];
}

export interface PrintResultInput {
  start: string;
  name?: string;
  version?: string;
  method?: string;
  linked?: boolean;
  theme?: string;
  skin?: string;
  cards: PrintCardInput[];
  [key: string]: unknown;
}

export interface PrintResultModel extends Omit<PrintResultInput, 'cards'> {
  cards: PrintCardModel[];
}

function printCard(card: PrintCardInput, origin: string): PrintCardModel {
  const plan = solveCPM(card.project) as {
    ok: boolean;
    S: Record<string, number>;
    F: Record<string, number>;
    critical: Set<string>;
  };
  if (!plan.ok) throw Error('Resolve schedule logic before printing.');
  const rows: PrintRow[] = card.project.activities.map((activity: ScheduleActivity) => {
    const { id, name } = activity;
    const start = isoOf(actStartDay(activity, plan.S[id]), origin) as string;
    const finish = activity.dur === 0 && activity.kind !== 'LOE'
      ? start
      : (isoOf(actFinishDay(activity, Math.ceil(plan.F[id])), origin) as string);
    return { id, name, start, finish, milestone: activity.dur === 0 && activity.kind !== 'LOE', critical: plan.critical.has(id) };
  });
  return { ...card, rows };
}

export function printModel(result: PrintResultInput): PrintResultModel {
  return { ...result, cards: result.cards.map((card) => printCard(card, result.start)) };
}
