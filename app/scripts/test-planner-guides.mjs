import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PLANNER_GUIDES,
  TASK_GUIDES,
  SECONDARY_SCREEN_GUIDES,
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

ok(TASK_GUIDES.length === 10, 'TASK_GUIDES has all 10 task-based guides');
ok(SECONDARY_SCREEN_GUIDES.length >= 105, `SECONDARY_SCREEN_GUIDES has >= 105 dedicated screen guides (${SECONDARY_SCREEN_GUIDES.length})`);
ok(PLANNER_GUIDES.length === TASK_GUIDES.length + SECONDARY_SCREEN_GUIDES.length, `PLANNER_GUIDES combines task + screen guides (${PLANNER_GUIDES.length})`);

const rawById = {};
for (const g of PLANNER_GUIDES) {
  const mdPath = path.join(GUIDE_DIR, g.file);
  ok(existsSync(mdPath), `${g.file} exists`);
  if (g.screenshot) {
    const imgPath = path.join(IMG_DIR, g.screenshot);
    ok(existsSync(imgPath), `${g.screenshot} exists`);
  }
  const md = readFileSync(mdPath, 'utf8');
  rawById[g.id] = md;
  const parsed = parseGuideMarkdown(md);
  ok(parsed.title.length > 5, `${g.id} has H1 title`);
  if (g.kind === 'screen') {
    ok(md.includes('## What it is for'), `${g.id} has What it is for section`);
    ok(md.includes('## When a planner uses it'), `${g.id} has When a planner uses it section`);
    ok(md.includes('## Step-by-step'), `${g.id} has Step-by-step section`);
    ok(md.includes('## P6 / MS Project / Spider equivalent'), `${g.id} has P6 / MS Project / Spider equivalent section`);
    ok(md.includes('## Common problems'), `${g.id} has Common problems section`);
    ok(parsed.blocks.length >= 5, `${g.id} parses into structured blocks (${parsed.blocks.length})`);
  } else {
    ok(md.includes('## Goal'), `${g.id} has Goal section`);
    ok(md.includes('## Common problems'), `${g.id} has Common problems section`);
    ok(parsed.blocks.length >= 4, `${g.id} parses into structured blocks (${parsed.blocks.length})`);
  }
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
ok(Object.keys(SCREEN_GUIDE_MAP).length >= 170, `SCREEN_GUIDE_MAP covers >= 170 screens (${Object.keys(SCREEN_GUIDE_MAP).length})`);
const g46 = getGuideForScreen('F46');
ok(g46 && g46.guideId === 'screen-f46-earned-value' && g46.docsUrl === '/docs/screen-f46-earned-value.html', 'getGuideForScreen("F46") -> screen-f46-earned-value');
const g19 = getGuideForScreen(19);
ok(g19 && g19.guideId === 'screen-f19-scheduling-options', 'getGuideForScreen(19) -> screen-f19-scheduling-options');
const g117 = getGuideForScreen('F117');
ok(g117 && g117.guideId === 'screen-f117-vessel-movement' && g117.docsUrl === '/docs/screen-f117-vessel-movement.html', 'getGuideForScreen("F117") -> screen-f117-vessel-movement');
const g189 = getGuideForScreen(189);
ok(g189 && g189.guideId === 'screen-f189-contract', 'getGuideForScreen(189) -> screen-f189-contract');
const g216 = getGuideForScreen('f216');
ok(g216 && g216.guideId === 'screen-f216-check-setup', 'getGuideForScreen("f216") -> screen-f216-check-setup');

let openedArgs = null;
const mockApp = { wsOpen: (id, props) => { openedArgs = { id, props }; } };
ok(openGuideForScreen(mockApp, 'F209') === true && openedArgs.id === 'F220' && openedArgs.props.guide === 'baselines-and-compare', 'openGuideForScreen opens F220 with matching guide');

const sXer = searchPlannerGuides('XER', rawById);
ok(sXer.length > 0 && sXer[0].guide.id === 'import-schedules', 'search "XER" ranks import-schedules first');
const sF218 = searchPlannerGuides('F218', rawById);
ok(sF218.length > 0 && sF218[0].guide.id === 'weekly-progress-lookahead', 'search "F218" ranks weekly-progress-lookahead first');
const sF72 = searchPlannerGuides('F72', rawById);
ok(sF72.length > 0 && sF72[0].guide.id === 'screen-f72-time-location', 'search "F72" ranks screen-f72-time-location first');
const sEv = searchPlannerGuides('Earned Value', rawById);
ok(sEv.length > 0 && sEv[0].guide.id === 'screen-f46-earned-value', 'search "Earned Value" ranks screen-f46-earned-value first');
const sSimops = searchPlannerGuides('SIMOPS', rawById);
ok(sSimops.length > 0 && sSimops[0].guide.id === 'screen-f157-simops-board', 'search "SIMOPS" ranks screen-f157-simops-board first');
const sF187 = searchPlannerGuides('F187', rawById);
ok(sF187.length > 0 && sF187[0].guide.id === 'screen-f187-bim-workspace', 'search "F187" ranks screen-f187-bim-workspace first');
const sSlack = searchPlannerGuides('Total Slack', rawById);
ok(sSlack.some((x) => x.guide.id === 'planner-glossary'), 'search "Total Slack" matches planner-glossary');
ok(searchPlannerGuides('zzzz-no-match-999', rawById).length === 0, 'search nonsense returns empty');
ok(getGuideById('planner-glossary')?.docsUrl === '/docs/19-planner-glossary.html', 'getGuideById docsUrl matches /docs slug');

console.log(`\nplanner-guides: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
