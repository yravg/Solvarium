import rawRoster from './roster.json' with { type: 'json' };
// Agent roster: the named specialists a planner can @mention in the chat composer.
// Pure data, JSX-free, no secrets, no personal paths, no personal Hermes host bots.
// kind 'team' : in-app specialist under Skedy backed by real chat tools and any connected model.
// kind 'app'  : in-app specialist with a bundled knowledge pack + any connected model.
import { PACK_INFO } from './knowledge/info.ts';
import { tierOf, tierRank } from './tiers.ts';

function hydrate(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(hydrate);
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.__re) && o.__re.length === 2 && Object.keys(o).length === 1) {
      return new RegExp(String(o.__re[0]), String(o.__re[1]));
    }
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(o)) out[k] = hydrate(val);
    return out;
  }
  return v;
}
const rosterData = hydrate(rawRoster) as any;
export const LEAD = rosterData.LEAD;
export const FORBIDDEN_PERSONAL_BOT_IDS: string[] = rosterData.FORBIDDEN_PERSONAL_BOT_IDS;
export const ROSTER: any[] = rosterData.ROSTER;

export const rosterById = (id: any) => ROSTER.find(a => a.id === String(id || '').toLowerCase()) || null;
export const packInfo = (id: any) => PACK_INFO[id] || null;
/** The specialist behind a finished turn, from its wording and its classified template; null when none fits (help, cost, a plain reply stays Skedy's alone). */
export function workerFor(text: any, template: any) {
  const teamList = ROSTER.filter(a => a.kind === 'team');
  const hit = teamList.find(a => a.cue && a.cue.test(text || '')) || (template && (teamList.find(a => (a.ids || []).includes(template.id)) || teamList.find(a => (a.works || []).includes(template.category))));
  return hit ? hit.id : null;
}
/** What a specialist may reach, from the tier table every chat turn is gated by: 'T1' or 'T0–T2'. */
export function tierRange(agent: any) {
  const r = (agent.tools || []).map(tierOf).sort((x: any, y: any) => tierRank(x) - tierRank(y)), lo = r[0], hi = r[r.length - 1];
  return lo === hi ? lo : lo + '–' + hi;
}
/** Localised field of an entry ({en,id} object); falls back to English. */
export const rosterText = (v: any, lang: any) => (v && typeof v === 'object' ? (v[lang] || v.en) : v) || '';
