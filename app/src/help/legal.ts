// Terms, Privacy and Licence (T-13-05). DRAFT placeholders until Enrico has them reviewed (decision D10):
// an agent never publishes legal text. Same file shape as the help guides plus a version and effective
// date; checkout records the versions the buyer accepted.
import { parseGuide } from './guides.js';

export type LegalDocId = 'terms' | 'privacy' | 'licence';

export interface GuideSection {
  id: string;
  title: string;
  body: string;
}

export interface LegalDocument {
  id: LegalDocId;
  title: string;
  sections: GuideSection[];
  version: string | null;
  effective: string | null;
  draft: boolean;
}

export type LegalSourcesByLocale = {
  en: Record<LegalDocId, string>;
} & Record<string, Partial<Record<LegalDocId, string>>>;

export const LEGAL_IDS: readonly LegalDocId[] = ['terms', 'privacy', 'licence'];

export function parseLegal(id: LegalDocId, md: string): LegalDocument {
  const g = parseGuide(id, md) as { id: LegalDocId; title: string; sections: GuideSection[] };
  const meta = (k: string): string | null =>
    (new RegExp('^' + k + ':\\s*(\\S+)', 'm').exec(String(md)) || [])[1] || null;
  const version = meta('version');
  return { ...g, version, effective: meta('effective'), draft: /draft/i.test(version || '') };
}

// Per document, falling back to English when a translation is missing. The version always comes from
// English: a translation is the same document, not a second version to accept.
export function loadLegal(sources: LegalSourcesByLocale, locale = 'en'): LegalDocument[] {
  return LEGAL_IDS.map((id) => {
    const en = parseLegal(id, sources.en[id]);
    const locMd = sources[locale]?.[id];
    const loc = locMd ? parseLegal(id, locMd) : en;
    return { ...loc, version: en.version, effective: en.effective, draft: en.draft };
  });
}

// What checkout records: "terms@0.2-draft privacy@0.2-draft licence@0.2-draft".
export const acceptance = (docs: readonly Pick<LegalDocument, 'id' | 'version'>[]): string =>
  docs.map((d) => d.id + '@' + d.version).join(' ');
