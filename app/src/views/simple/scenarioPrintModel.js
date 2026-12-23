import { solveCPM } from '../../engine/engine.js';
import { actStartDay, actFinishDay } from '../../util/finishDay.js';
import { isoOf } from '../../workspace/logic/projectProps.js';

function printCard(card, origin) {
  const plan = solveCPM(card.project);
  if (!plan.ok) throw Error('Resolve schedule logic before printing.');
  const rows = card.project.activities.map(activity => {
    const { id, name } = activity;
    const start = isoOf(actStartDay(activity, plan.S[id]), origin);
    const finish = activity.dur === 0 && activity.kind !== 'LOE' ? start : isoOf(actFinishDay(activity, Math.ceil(plan.F[id])), origin);
    return { id, name, start, finish, milestone: activity.dur === 0 && activity.kind !== 'LOE', critical: plan.critical.has(id) };
  });
  return { ...card, rows };
}

export function printModel(result) {
  return { ...result, cards: result.cards.map(card => printCard(card, result.start)) };
}
