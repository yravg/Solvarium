import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PLANNER_GUIDES,
  SCREEN_GUIDE_MAP,
  normalizeFNumber,
  getGuideById,
  getGuideForScreen,
  openGuideForScreen,
  searchPlannerGuides,
  parseGuideMarkdown,
} from '../src/help/plannerGuidesMap.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const GUIDE_DIR = path.join(ROOT, 'docs', 'user-guide');
const IMG_DIR = path.join(GUIDE_DIR, 'images');

let pass = 0;
let fail = 0;
const ok = (cond, msg) => {
  if (cond) { pass++; console.log('PASS ', msg); }
  else { fail++; console.error('FAIL ', msg); }
};

ok(PLANNER_GUIDES.length === 10, 'PLANNER_GUIDES has all 10 task-based guides');

const rawById = {};
for (const g of PLANNER_GUIDES) {
  const mdPath = path.join(GUIDE_DIR, g.file);
  const imgPath = path.join(IMG_DIR, g.screenshot);
  ok(existsSync(mdPath), `${g.file} exists`);
  ok(existsSync(imgPath), `${g.screenshot} exists`);
  const md = readFileSync(mdPath, 'utf8');
  rawById[g.id] = md;
  const parsed = parseGuideMarkdown(md);
  ok(parsed.title.length > 5, `${g.id} has H1 title`);
  ok(md.includes('## Goal'), `${g.id} has Goal section`);
  ok(md.includes('## Common problems'), `${g.id} has Common problems section`);
  ok(parsed.blocks.length >= 4, `${g.id} parses into structured blocks (${parsed.blocks.length})`);
}

ok(normalizeFNumber('f3') === 'F03', 'normalizeFNumber("f3") -> F03');
ok(normalizeFNumber(218) === 'F218', 'normalizeFNumber(218) -> F218');
ok(normalizeFNumber('F209') === 'F209', 'normalizeFNumber("F209") -> F209');
ok(normalizeFNumber('bad') === null, 'normalizeFNumber("bad") -> null');

const g218 = getGuideForScreen('F218');
ok(g218 && g218.guideId === 'weekly-progress-lookahead' && g218.openProps.guide === 'weekly-progress-lookahead', 'getGuideForScreen("F218") -> weekly-progress-lookahead');
const g209 = getGuideForScreen(209);
ok(g209 && g209.guideId === 'baselines-and-compare', 'getGuideForScreen(209) -> baselines-and-compare');
const g03 = getGuideForScreen('3');
ok(g03 && g03.guideId === 'build-schedule-from-scratch', 'getGuideForScreen("3") -> build-schedule-from-scratch');
const g219 = getGuideForScreen('f219');
ok(g219 && g219.guideId === 'recovery-and-delay-tia', 'getGuideForScreen("f219") -> recovery-and-delay-tia');
const g16 = getGuideForScreen('F16');
ok(g16 && g16.guideId === 'import-schedules', 'getGuideForScreen("F16") -> import-schedules');
ok(getGuideForScreen('F9999') === null, 'getGuideForScreen("F9999") -> null');
ok(Object.keys(SCREEN_GUIDE_MAP).length >= 45, `SCREEN_GUIDE_MAP covers >= 45 screens (${Object.keys(SCREEN_GUIDE_MAP).length})`);

let openedArgs = null;
const mockApp = { wsOpen: (id, props) => { openedArgs = { id, props }; } };
ok(openGuideForScreen(mockApp, 'F209') === true && openedArgs.id === 'F220' && openedArgs.props.guide === 'baselines-and-compare', 'openGuideForScreen opens F220 with matching guide');

const sXer = searchPlannerGuides('XER', rawById);
ok(sXer.length > 0 && sXer[0].guide.id === 'import-schedules', 'search "XER" ranks import-schedules first');
const sF218 = searchPlannerGuides('F218', rawById);
ok(sF218.length > 0 && sF218[0].guide.id === 'weekly-progress-lookahead', 'search "F218" ranks weekly-progress-lookahead first');
const sSlack = searchPlannerGuides('Total Slack', rawById);
ok(sSlack.some((x) => x.guide.id === 'planner-glossary'), 'search "Total Slack" matches planner-glossary');
ok(searchPlannerGuides('zzzz-no-match-999', rawById).length === 0, 'search nonsense returns empty');
ok(getGuideById('planner-glossary')?.docsUrl === '/docs/19-planner-glossary.html', 'getGuideById docsUrl matches /docs slug');

console.log(`\nplanner-guides: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
