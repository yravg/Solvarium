// Task presets: one-click instructions pointed at real entities of the open project.
// {wbs} = first WBS phase (or first activity id when the project has no WBS),
// {act} = id of the longest activity, {actName} = its name.
export const PRESETS = [
  { id: 'delay', label: 'Delay impact', hint: 'Push one WBS phase and see where the finish lands', text: 'Delay {wbs} by 10 days' },
  { id: 'accelerate', label: 'Accelerate a milestone', hint: 'Which activities to compress to pull a target earlier', text: 'What activities do I need to accelerate to get {act} 2 weeks earlier?' },
  { id: 'weather', label: 'Weather / standby', hint: 'Five days of downtime on a scope', text: "What if there's weather downtime during {wbs}" },
  { id: 'weather-risk-mc', label: 'Weather risk (Monte Carlo)', hint: 'P50 / P80 / P90 finish with weather downtime as a risk', text: 'What if there is weather risk with about {pct}% downtime on the overall schedule, give P50/P80/P90' },
  { id: 'productivity', label: 'Productivity drop', hint: 'Crew output down, durations stretch', text: 'Productivity of all {wbs} is down 20%' },
  { id: 'insert', label: 'Insert activity', hint: 'Add an inspection after every activity in a scope', text: 'Add inspection activity 5 days after {wbs} activities' },
  { id: 'lookahead', label: 'Next-month lookahead', hint: 'What runs in a scope next month', text: 'Show me {wbs} activities for next month' },
  { id: 'why-late', label: 'Why is it late', hint: 'Driving predecessor of a late start', text: 'Why is the start of {actName} starting so late?' },
  { id: 'critical', label: 'Critical path review', hint: 'Zero-float chain and project finish', text: 'Show critical path' },
  { id: 'dcma', label: 'Schedule health (DCMA)', hint: '11 checks: logic, leads, lags, float, density', text: 'Run DCMA checks' },
  { id: 'fix-ends', label: 'Fix open ends', hint: 'Propose links for dangling activities', text: 'Fix open ends' },
  { id: 'level', label: 'Level & optimize', hint: 'AIRL leveling, then the ordering search', text: 'Level resources' },
  { id: 'summary', label: 'Schedule summary', hint: 'Counts, dates and critical chain in one card', text: 'Show schedule summary' },
  { id: 'compare', label: 'Compare critical path', hint: 'Baseline chain against the current one', text: 'Compare critical path' },
];

const hash = (s: any) => (/\s/.test(s) ? '#"' + s + '"' : '#' + s);

export function fillPreset(preset: any, project: any) {
  const acts = project.activities || [];
  const wbs = [...new Set(acts.map((a: any) => a.wbs).filter(Boolean))];
  const work = acts.find((a: any) => a.wbs && a.dur > 0); // a phase of milestones only gives a duration preset nothing to change
  const w = (work && work.wbs) || wbs[0] || (acts[0] ? acts[0].id : '');
  const target = acts.reduce((m: any, a: any) => (a.dur > (m ? m.dur : -1) ? a : m), null) || { id: '', name: '' };
  const refs: any[] = [];
  const text = preset.text
    .replace('{pct}', '10')
    .replace('{wbs}', () => { refs.push({ kind: wbs[0] ? 'wbs' : 'activity', id: w, label: w }); return hash(w); })
    .replace('{act}', () => { refs.push({ kind: 'activity', id: target.id, label: target.id + ' ' + target.name }); return hash(target.id); })
    .replace('{actName}', () => { refs.push({ kind: 'activity', id: target.id, label: target.id + ' ' + target.name }); return target.name; });
  return { text, refs };
}

export function buildPrompt({ summary = '', refs = [], lessons = [], text = '' }: any) {
  const block = (h: any, b: any) => (b ? `--- ${h} ---\n${b}\n\n` : '');
  return block('PROJECT', summary)
    + block('REFERENCES', refs.map((r: any) => `${r.kind}: ${r.label}`).join('\n'))
    + block('EARLIER ON THIS SCOPE', lessons.map((l: any) => `${new Date(l.when).toISOString().slice(0, 10)} · ${l.project} · ${l.request} → ${l.impact}`).join('\n'))
    + `--- REQUEST ---\n${text}\n`;
}
