// AUTO-DASH step 6 (AD-40): the repeatable lessons of the stress run (scripts/stress-dash.mjs), worded by data profile only, never by file.
// A row = a primary tile that fell back on every template of every file with that profile. addDashLessons puts them in the agent's
// lessons store (agent/brain.js createLessons) once, keyed `dash:<catalogue row>:<cause>`, so Skedy can read them before it proposes.
import { CATALOGUE } from './catalogue.ts';

export interface DashLessonEntry {
  key: string;
  project: string;
  request: string;
  impact: string;
  nodes: string[];
}

const ROWS: [string, string, string][] = [
  ['C49', 'no-baseline', 'needs a baseline: without one it always falls back'],
  ['C26', 'no-baseline', 'needs a baseline: without one it always falls back'],
  ['C38', 'no-baseline', 'needs a baseline: without one it always falls back'],
  ['C50', 'no-actual-cost', 'needs actual cost to date: without it it always falls back'],
  ['C51', 'no-funding', 'needs funding tranches: without them it always falls back'],
  ['C52', 'no-register', 'needs a register (project.ext.REG): without one it always falls back'],
  ['C17', 'no-funding', 'needs funding tranches: without them it always falls back'],
  ['C22', 'no-versions', 'needs 2 stored versions: without them it always falls back'],
  ['C29', 'no-risk-run', 'needs a Monte Carlo run: without one it always falls back'],
  ['C32', 'no-risk-run', 'needs a Monte Carlo run: without one it always falls back'],
  ['C40', 'board-only', 'is filled by the board, not by a generated page: on a template it always falls back'],
  ['C54', 'no-versions', 'needs 2 stored versions: without them it always falls back'],
];

export const DASH_LESSONS: DashLessonEntry[] = ROWS.map(([cat, cause, impact]) => ({ key: 'dash:' + cat + ':' + cause, project: 'Dashboards', request: (CATALOGUE.find(c => c.id === cat)?.description.title || cat) + ' (' + cat + ')', impact, nodes: ['n:dashboard'] }));

/** add the stress-run lessons the store does not hold yet (by key); lessons = createLessons(...) */
export function addDashLessons(lessons: { list: () => Array<{ key: string }>; add: (l: DashLessonEntry) => void }): void {
  const have = new Set(lessons.list().map(l => l.key));
  for (const l of DASH_LESSONS) if (!have.has(l.key)) lessons.add(l);
}
