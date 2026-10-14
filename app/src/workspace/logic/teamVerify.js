// Verify a levelled plan against the teams (board L-13, F18): a run of its own, apart from Level / Optimize. It re-checks the plan on screen with the same
// feasibility check the Optimization pass ends with (spiderOptimize.js verifySpiderSchedule: calendars, links, floors, capacity per working segment, pool members) BUT with the teams of
// the project switched on, whatever the run read: members of the teams must be booked, the shared volume split must be the F51 rule's. Pure.
//
//   verifyTeams(project, run) -> { status, read, problems, unread, checked }
//     status: 'no-teams' (no activity has teams the leveller can read) | 'no-run' (no Spider RSC plan on screen) | 'ok' | 'fail' (the check found problems, or an activity with teams has no team booking: levelled without teams)
//     read:   the run itself read the teams (opts.teams); false = the plan was levelled without them, so a fail is expected and says so
//     problems: the messages of the check (at most MAX), unread: activities with teams the run did not give any team allocation
//     checked: number of activities with teams
//   Verify reads the teams on the Spider profile only (the day grid has no team model); logic/teamResults.js teamsByMethod says the same for the levelling methods.
// ASSUMED: Spider documents no Verify command; this is Solvarium's, and a plan levelled without teams failing it is the intended answer, not an error.
import { teamsForEngine, levelledTeams } from './crews.js';
import { verifySpiderSchedule } from '../../analysis/parity/spiderOptimize.js';

export const MAX_PROBLEMS = 20;

export function verifyTeams(project, run) {
  const teams = teamsForEngine(project), checked = teams ? Object.keys(teams).length : 0;
  if (!teams) return { status: 'no-teams', read: false, problems: [], unread: [], checked: 0 };
  if (!run || !run.ok) return { status: 'no-run', read: false, problems: [], unread: [], checked };
  const read = !!(run.res.options && run.res.options.teams);
  const v = verifySpiderSchedule(run.net, run.model, { ...run.res, options: { ...run.res.options, teams } });
  const unread = Object.keys(teams).filter(a => !levelledTeams(run, a));
  return { status: v.ok && !unread.length ? 'ok' : 'fail', read, problems: v.problems.slice(0, MAX_PROBLEMS), unread, checked };
}
