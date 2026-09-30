// Terms, Privacy and Licence (T-13-05). DRAFT placeholders until Enrico has them reviewed (decision D10):
// an agent never publishes legal text. Same file shape as the help guides plus a version and effective
// date; checkout records the versions the buyer accepted.
import { parseGuide } from './guides.js';

export const LEGAL_IDS = ['terms', 'privacy', 'licence'];

export function parseLegal(id, md) {
  const g = parseGuide(id, md);
  const meta = (k) => ((new RegExp('^' + k + ':\\s*(\\S+)', 'm').exec(String(md)) || [])[1] || null);
  return { ...g, version: meta('version'), effective: meta('effective'), draft: /draft/i.test(meta('version') || '') };
}

// Per document, falling back to English when a translation is missing. The version always comes from
// English: a translation is the same document, not a second version to accept.
export function loadLegal(sources, locale = 'en') {
  return LEGAL_IDS.map(id => {
    const en = parseLegal(id, sources.en[id]);
    const loc = sources[locale] && sources[locale][id] ? parseLegal(id, sources[locale][id]) : en;
    return { ...loc, version: en.version, effective: en.effective, draft: en.draft };
  });
}

// What checkout records: "terms@0.1-draft privacy@0.1-draft licence@0.1-draft".
export const acceptance = (docs) => docs.map(d => d.id + '@' + d.version).join(' ');
