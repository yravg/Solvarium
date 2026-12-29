import { sCurve } from '../analysis/timecost/playback.ts';

type Plan = { code: string; centre: boolean; name: string; amounts: Record<string, number> };

export function spiderCosts(project: any, schedule: any, query: any) {
  const plans: Plan[] = project.ext?.SPMODES?.plans;
  if (!plans?.length || !query.raw?.series || !query.ids?.length || !['costCentre','component'].includes(query.split)) return null;
  const selected = query.ids.map((id: string) => plans.find(p => p.code === id));
  if (selected.some((p?: Plan) => !p)) return null;
  const series = selected.map(({ name, amounts, centre }: Plan) => {
    const sign = (Number(query.raw.diag?.Style) & 1024) ? -1 : 1;
    const per = Object.fromEntries(Object.entries(amounts).map(([id, td]) => [id, { td: sign * td }]));
    return { name, ...(centre && query.split === 'component' ? { dash: '4 3' } : {}), pts: sCurve(project, schedule, per, 0, Math.ceil(schedule.makespan)), agg: 'cum' };
  });
  return { series, unit: '' };
}
