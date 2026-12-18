import rawGlossaryMd from '../../../docs/user-guide/19-planner-glossary.md?raw';
import {
  parsePlannerGlossaryMarkdown,
  GLOSSARY_DRAWER_EVENT,
  openGlossaryDrawer,
  closeGlossaryDrawer,
} from './plannerGlossaryCore.js';

const PARSED = parsePlannerGlossaryMarkdown(rawGlossaryMd);

export const GLOSSARY_SECTIONS = PARSED.sections;
export const GLOSSARY_ENTRIES = PARSED.entries;
export { GLOSSARY_DRAWER_EVENT, openGlossaryDrawer, closeGlossaryDrawer };
