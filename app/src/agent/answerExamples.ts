import data from './answerExamples.json' with { type: 'json' };
// Help examples, split out of answers.js so state/agentChat.ts (in the entry chunk) does not carry the answer route tables; answers.js re-exports them.
const isMs = (a: Record<string, any>): boolean => a.dur === 0 && a.kind !== 'LOE' && a.kind !== 'WBS';

export function examplesFor(project: Record<string, any> | null | undefined, cpm?: Record<string, any> | null): string[] {
  const acts: Record<string, any>[] = (project && project.activities) || [];
  const work = acts.filter(a => a.dur > 0 && a.kind !== 'LOE' && a.kind !== 'WBS' && a.status !== 'Complete');
  const crit = cpm && cpm.critical instanceof Set ? work.find(a => cpm.critical.has(a.id)) : null;
  const a = crit || work[0], ms = acts.filter(isMs), m = cpm && cpm.F ? ms.slice().sort((x, y) => (cpm.F[y.id] || 0) - (cpm.F[x.id] || 0))[0] : ms[ms.length - 1];
  // the first example is an edit: agentSend quotes examples[0] when an edit needs a clearer scope
  return [a && `Double the duration of #${a.id}`, 'Analyze this schedule', m && `When does #${m.id} finish?`, a && `What is the total float of #${a.id}?`, 'How many activities are critical?', 'What is the finish date?', 'What is the CPI?', 'What changed since last update?',
    'Show the 3-week look-ahead', 'Which activities slipped against the baseline?', 'Run DCMA checks', 'Fix open ends', 'Level the schedule'].filter((x): x is string => Boolean(x));
}

// the construction demo's own examples (its WBS and codes), as state/agentChat.ts agentExamples listed them
export const CONSTRUCTION_EXAMPLES: string[] = data.CONSTRUCTION_EXAMPLES;
