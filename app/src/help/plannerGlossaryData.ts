import rawGlossaryMd from '../../../docs/user-guide/19-planner-glossary.md?raw';
import {
  parsePlannerGlossaryMarkdown,
  GLOSSARY_DRAWER_EVENT,
  openGlossaryDrawer,
  closeGlossaryDrawer,
} from './plannerGlossaryCore.js';

export interface GlossaryScreenRef {
  id: string;
  label: string;
  openable: boolean;
}

export interface GlossaryEntry {
  id: string;
  section: string;
  concept: string;
  p6?: string;
  msp?: string;
  spider?: string;
  screens: GlossaryScreenRef[];
}

const PARSED = parsePlannerGlossaryMarkdown(rawGlossaryMd) as { entries: GlossaryEntry[] };

export const GLOSSARY_ENTRIES: GlossaryEntry[] = PARSED.entries;
export { GLOSSARY_DRAWER_EVENT, openGlossaryDrawer, closeGlossaryDrawer };
