import data from './presets.json' with { type: 'json' };
// Task presets: one-click instructions pointed at real entities of the open project.
// {wbs} = first WBS phase (or first activity id when the project has no WBS),
// {act} = id of the longest activity, {actName} = its name.
export const PRESETS = data.PRESETS;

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
