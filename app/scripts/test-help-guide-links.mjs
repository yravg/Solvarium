import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PLANNER_GUIDES,
  getGuideById,
  resolveGuideTargetForScreen,
  openGuideForScreen,
  openGuideById,
} from '../src/help/plannerGuidesMap.js';
import { START_HERE_STEPS } from '../src/onboarding/plannerOnboarding.js';
import { GUIDED_TOURS } from '../src/onboarding/guidedTours.js';
import { searchCommands } from '../src/workspace/logic/commands.js';
import { decodeView } from '../src/workspace/logic/viewState.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const fidLock = JSON.parse(readFileSync(path.join(HERE, 'fid-lock.json'), 'utf8'));
const registeredFids = Object.keys(fidLock.fids);
const guideIds = new Set(PLANNER_GUIDES.map(g => g.id));

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('  ✓ ' + name);
}

console.log('help-guide-links & GWF-01/GWF-02 unit tests');

test(`every registered F-number (${registeredFids.length}) maps to a valid guide or explicitly to the index`, () => {
  assert.ok(registeredFids.length >= 190, `expected >=190 registered F-numbers, got ${registeredFids.length}`);
  let mappedCount = 0;
  let indexCount = 0;
  for (const fid of registeredFids) {
    const target = resolveGuideTargetForScreen(fid);
    assert.ok(target && (target.kind === 'guide' || target.kind === 'index'), `${fid}: invalid target kind`);
    if (target.kind === 'guide') {
      assert.ok(guideIds.has(target.guideId), `${fid}: unknown guideId ${target.guideId}`);
      assert.equal(target.openProps.guide, target.guideId, `${fid}: openProps.guide mismatch`);
      assert.equal(target.openProps.fromScreen, fid, `${fid}: openProps.fromScreen mismatch`);
      mappedCount += 1;
    } else {
      assert.equal(target.guideId, null, `${fid}: index target must have null guideId`);
      assert.equal(target.openProps.index, true, `${fid}: index target must set openProps.index = true`);
      assert.equal(target.openProps.fromScreen, fid, `${fid}: index target must carry fromScreen`);
      indexCount += 1;
    }
  }
  assert.ok(mappedCount >= 170, `expected >=170 mapped screens, got ${mappedCount}`);
  assert.ok(indexCount > 0, `expected unmapped screens to fall back to index, got ${indexCount}`);
  console.log(`    (${mappedCount} mapped to specific guides, ${indexCount} explicit index fallback)`);
});

test('openGuideForScreen opens F220 to exact guide for mapped screens and index for unmapped screens', () => {
  const opened = [];
  const mockApp = { wsOpen: (id, props) => opened.push({ id, props }) };

  for (const [fid, expectedGuide] of [
    ['F209', 'baselines-and-compare'],
    ['F218', 'weekly-progress-lookahead'],
    ['F24', 'schedule-f9-critical-path'],
    ['F20', 'build-schedule-from-scratch'],
    ['F202', 'getting-started'],
    ['F19', 'screen-f19-scheduling-options'],
    ['F46', 'screen-f46-earned-value'],
    ['F43', 'screen-f43-analyze-risks'],
    ['F49', 'screen-f49-user-fields-formulas'],
    ['F51', 'screen-f51-crews-skills-teams'],
    ['F72', 'screen-f72-time-location'],
    ['F191', 'screen-f191-logic-review'],
    ['F207', 'screen-f207-pipeline'],
    ['F117', 'screen-f117-vessel-movement'],
    ['F130', 'screen-f130-contract-dates'],
    ['F144', 'screen-f144-solvarium-for-excel'],
    ['F155', 'screen-f155-weather-windows'],
    ['F187', 'screen-f187-bim-workspace'],
    ['F189', 'screen-f189-contract'],
    ['F194', 'screen-f194-schedule-generator'],
    ['F200', 'screen-f200-reviews-signoff'],
    ['F216', 'screen-f216-check-setup'],
  ]) {
    assert.equal(openGuideForScreen(mockApp, fid), true);
    const last = opened.at(-1);
    assert.equal(last.id, 'F220');
    assert.equal(last.props.guide, expectedGuide);
    assert.equal(last.props.fromScreen, fid);
  }

  const unmappedFid = registeredFids.find(fid => resolveGuideTargetForScreen(fid).kind === 'index');
  assert.ok(unmappedFid, 'expected at least one unmapped registered F-number');
  assert.equal(openGuideForScreen(mockApp, unmappedFid), true);
  assert.equal(opened.at(-1).id, 'F220');
  assert.equal(opened.at(-1).props.index, true);
  assert.equal(opened.at(-1).props.fromScreen, unmappedFid);

  assert.equal(openGuideForScreen(mockApp, 'U01'), true);
  assert.equal(opened.at(-1).id, 'F220');
  assert.equal(opened.at(-1).props.index, true);
});

test('every Start here checklist step links to a valid planner guide', () => {
  const opened = [];
  const mockApp = { wsOpen: (id, props) => opened.push({ id, props }) };
  for (const step of START_HERE_STEPS) {
    assert.ok(step.guideId && getGuideById(step.guideId), `step ${step.id} missing valid guideId`);
    assert.equal(openGuideById(mockApp, step.guideId), true);
    assert.equal(opened.at(-1).id, 'F220');
    assert.equal(opened.at(-1).props.guide, step.guideId);
  }
});

test('every Guided Tour links its last step to a valid planner guide', () => {
  const opened = [];
  const mockApp = { wsOpen: (id, props) => opened.push({ id, props }) };
  for (const tour of GUIDED_TOURS) {
    assert.ok(tour.guideId && getGuideById(tour.guideId), `tour ${tour.id} missing valid guideId`);
    assert.equal(openGuideById(mockApp, tour.guideId), true);
    assert.equal(opened.at(-1).id, 'F220');
    assert.equal(opened.at(-1).props.guide, tour.guideId);
  }
});

test('GWF-01: Command Palette ranks exact F-number (F17, F3) above longer prefix matches (F174, F36)', () => {
  const sampleCmds = [
    { id: 'open:F174', kind: 'feature', featureId: 'F174', label: 'Community', groupLabel: 'Screens', keywords: ['F174', 'community'], keys: [] },
    { id: 'open:F17', kind: 'feature', featureId: 'F17', label: 'Resource master table', groupLabel: 'Screens', keywords: ['F17', 'resources'], keys: [] },
    { id: 'open:F36', kind: 'feature', featureId: 'F36', label: 'Compare', groupLabel: 'Screens', keywords: ['F36', 'compare'], keys: [] },
    { id: 'open:F03', kind: 'feature', featureId: 'F03', label: 'Calendars and shifts', groupLabel: 'Screens', keywords: ['F03', 'calendars'], keys: [] },
  ];
  const f17Hits = searchCommands(sampleCmds, 'F17');
  assert.ok(f17Hits.length >= 1, 'expected hits for F17');
  assert.equal(f17Hits[0].cmd.featureId, 'F17', `expected F17 first, got ${f17Hits[0].cmd.featureId}`);

  const f3Hits = searchCommands(sampleCmds, 'F3');
  assert.ok(f3Hits.length >= 1, 'expected hits for F3');
  assert.equal(f3Hits[0].cmd.featureId, 'F03', `expected F03 first, got ${f3Hits[0].cmd.featureId}`);
});

test('GWF-02: decodeView normalizes unpadded single-digit ?r=3 and ?r=7 to F03 and F07', () => {
  assert.equal(decodeView('', '?r=3').right, 'F03');
  assert.equal(decodeView('', '?r=7').right, 'F07');
  assert.equal(decodeView('', '?r=F3').right, 'F03');
  assert.equal(decodeView('#r=3').right, 'F03');
  assert.equal(decodeView('', '?r=03').right, 'F03');
  assert.equal(decodeView('', '?r=16').right, 'F16');
  assert.equal(decodeView('', '?r=209').right, 'F209');
});

console.log(`✓ help-guide-links unit suite passed (${passed} tests)`);
