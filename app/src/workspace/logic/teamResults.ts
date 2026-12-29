// Teams in the levelling result (board L-13, F18): which methods honour teams, and what the last Spider run gave each team.
//   teamsByMethod(profile, teamsOn)  [{ method, honoured, why }]  honoured = the run of that method reads the teams (opts.teams reaches the Standard / Advanced / Previous run
//                                    and the dispatch variants of Optimization alike, levelRun.js); why when it is not: 'day' (day-grid profile), 'off' (option not ticked), 'none' (no engine run)
//   teamAllocations(project, run)    { defined, rows: [{ act, name, team, members: [{ res, units }], start, finish, load, cap, over }] } from run.res.teams (crews.js levelledTeams)
// ASSUMED: Spider documents no layout for team results. load = the member units the team books (Number x Load / 100), cap = the capacity of those member resources;
// over = load above cap (the activity needs more than the members can give). Start / finish are the team's own dates in the run (UTC wall clock), null when its lag reaches the finish.
import { RCS_METHODS, rcsMethod } from './calcOptions.ts';
import { readTeams, levelledTeams } from './crews.js';

export interface TeamMethodRow {
  method: string;
  honoured: boolean;
  why: 'day' | 'off' | 'none' | null;
}

export interface TeamAllocationRow {
  act: string;
  name: string;
  team: string;
  members: Array<{ res: string; units: number }>;
  start: unknown;
  finish: unknown;
  load: number;
  cap: number;
  over: boolean;
}

export interface TeamAllocationsResult {
  defined: number;
  rows: TeamAllocationRow[];
}

export function teamsByMethod(profile: string, teamsOn?: boolean): TeamMethodRow[] {
  return (RCS_METHODS as string[]).map(method => {
    const run = rcsMethod(method, profile, { previous: true }).run, spider = profile === 'spider';
    const honoured = spider && !!teamsOn && (run === 'spider-advance' || run === 'spider-variants');
    return { method, honoured, why: honoured ? null : !spider ? 'day' : !teamsOn ? 'off' : 'none' };
  });
}

export function teamAllocations(project: unknown, run: unknown): TeamAllocationsResult {
  const proj = project as { resources?: Array<{ id: string; cap?: number | string }>; activities: Array<{ id: string; name?: string }> };
  const caps = new Map((proj.resources || []).map(r => [r.id, Number(r.cap) || 0])), rows: TeamAllocationRow[] = [];
  let defined = 0;
  for (const a of proj.activities) {
    const teams = readTeams(project, a.id) as Array<{ id: string; rows: Array<{ code: string; number: number; load: number }> }>;
    if (!teams.length) continue;
    defined++;
    const lev = levelledTeams(run, a.id) as Array<{ id: string; start: unknown; finish: unknown }> | null;
    if (!lev) continue;
    for (const x of lev) {
      const t = teams.find(q => q.id === x.id);
      if (!t) continue;
      const members = t.rows.map(r => ({ res: r.code, units: r.number * r.load / 100 })), load = members.reduce((s, m) => s + m.units, 0), cap = members.reduce((s, m) => s + (caps.get(m.res) || 0), 0);
      rows.push({ act: a.id, name: a.name || a.id, team: x.id, members, start: x.start, finish: x.finish, load, cap, over: load > cap + 1e-9 });
    }
  }
  return { defined, rows };
}
