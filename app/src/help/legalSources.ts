// Legal Markdown bundled into the app (works in the single-file build).
import type { LegalSourcesByLocale } from './legal.ts';
import enTerms from './legal/en/terms.md?raw';
import enPrivacy from './legal/en/privacy.md?raw';
import enLicence from './legal/en/licence.md?raw';
import idTerms from './legal/id/terms.md?raw';
import idPrivacy from './legal/id/privacy.md?raw';
import idLicence from './legal/id/licence.md?raw';

const legalSources: LegalSourcesByLocale = {
  en: { terms: enTerms, privacy: enPrivacy, licence: enLicence },
  id: { terms: idTerms, privacy: idPrivacy, licence: idLicence },
};

export default legalSources;
