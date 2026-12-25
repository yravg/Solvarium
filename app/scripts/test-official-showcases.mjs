// Official Updates & Live Interactive Feature Showcases gate (PRD: MAIN-SHOWCASE, RCPSP-RL, F222).
// Verifies:
//   1. December 2026 release waves and all 8 shipped entries in whatsNew.js + lazy loader parity.
//   2. Auto-resurfacing waveSignature / buildShowcaseDigest contract whenever a new wave or unseen feature merges to main.
//   3. Deterministic, auditSchedule-verified Live rcpsp-rl vs Greedy LFT showcase cases (PSPLIB j301_1 & Refinery Turnaround).
//   4. Full + Simple Mode top-bar badges, Home showcase strips, F102 showcase deck, releases.json, v1.3.0.md & CHANGELOG sync.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RELEASES as current, findEntry } from '../src/workspace/logic/whatsNew.js';
import {
  RCPSP_RL_SHOWCASE_CASES,
  SHOWCASE_DISMISS_KEY,
  buildShowcaseDigest,
  readDismissedWave,
  runRcpspRlShowcase,
  waveSignature,
  writeDismissedWave,
} from '../src/workspace/logic/officialShowcases.js';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(SCRIPT_DIR, '..');
const REPO_DIR = path.resolve(APP_DIR, '..');

let pass = 0;
function check(cond, msg) {
  assert.ok(cond, msg);
  pass += 1;
  console.log(`PASS  ${msg}`);
}

// 1. Release wave registry coverage
const RELEASES = current.slice(current.findIndex(r => r.id === 'vbp-sdpm-rl-2026-12-19'));
const latest = buildShowcaseDigest({ releases: current, seen: new Set(), dismissedSig: '' });
check(latest.visible && latest.latestRelease.id === current[0].id && latest.cards[0].id === current[0].entries[0].id, 'latest feature heads the live showcase');
check(waveSignature(current,new Set()).startsWith([current[0].id,current[0].date,current[0].entries[0].id].join('|')), 'latest wave signature tracks the current release');
check(Array.isArray(RELEASES) && RELEASES.length >= 2, 'RELEASES has top December 2026 official waves');
check(RELEASES[0].id === 'vbp-sdpm-rl-2026-12-19' && RELEASES[0].date === '2026-12-19', 'top wave is vbp-sdpm-rl-2026-12-19 (2026-12-19)');
check(RELEASES[1].id === 'core-screens-import-glossary-2026-12-18' && RELEASES[1].date === '2026-12-18', 'second wave is core-screens-import-glossary-2026-12-18 (2026-12-18)');

const expectedIds = [
  'RCPSP-RL',
  'F222',
  'P6BP-VBP',
  'SDV-WHATIF',
  'MAIN-SHOWCASE',
  'UI-MODE-WF',
  'IMP-CLEAR-01',
  'GLOSS-LVL-01',
];
for (const id of expectedIds) {
  const entry = findEntry(id);
  check(Boolean(entry && entry.steps && entry.steps.length >= 1), `whatsNew entry ${id} is registered with interactive tour steps`);
}

// 2. Dismiss storage & auto-resurfacing waveSignature contract
check(SHOWCASE_DISMISS_KEY === 'solvarium.showcase.dismissed.v1', 'SHOWCASE_DISMISS_KEY is stable');
const memStore = (() => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
})();
check(readDismissedWave(memStore) === '', 'empty storage returns blank dismissed wave signature');
const sig0 = waveSignature(RELEASES, new Set());
check(sig0.startsWith('vbp-sdpm-rl-2026-12-19|2026-12-19|RCPSP-RL'), 'waveSignature encodes release id, date, and unseen entry ids');
writeDismissedWave(sig0, memStore);
check(readDismissedWave(memStore) === sig0, 'writeDismissedWave round-trips signature into storage');
writeDismissedWave('', memStore);
check(readDismissedWave(memStore) === '', 'writeDismissedWave("") clears dismissed wave');

const brokenStore = {
  getItem() { throw new Error('blocked'); },
  setItem() { throw new Error('blocked'); },
  removeItem() { throw new Error('blocked'); },
};
check(readDismissedWave(brokenStore) === '', 'readDismissedWave never throws when storage is blocked');
check(writeDismissedWave('sig', brokenStore) === 'sig', 'writeDismissedWave never throws when storage is blocked');

// Empty refusal check
const emptyDigest = buildShowcaseDigest({ releases: [] });
check(emptyDigest.ok === false && emptyDigest.visible === false, 'buildShowcaseDigest refuses empty releases cleanly without throwing');

// Fresh merge to main -> visible with version + commit stamp and 6 VBP playbooks
const dFresh = buildShowcaseDigest({
  releases: RELEASES,
  seen: new Set(),
  dismissedSig: '',
  appVersion: '1.3.0',
  appCommit: '1e3285399abcdef',
  limit: 5,
});
check(dFresh.ok && dFresh.visible === true, 'fresh official wave on main is immediately visible');
check(dFresh.versionStamp === 'v1.3.0 · 1e32853', 'buildShowcaseDigest formats APP_VERSION + 7-char APP_COMMIT stamp');
check(dFresh.cards.length === 5 && dFresh.cards[0].id === 'RCPSP-RL' && dFresh.cards[0].hasLiveRlDemo === true, 'top showcase card exposes Live rcpsp-rl Solver Lab');
check(Array.isArray(dFresh.vbpPlaybooks) && dFresh.vbpPlaybooks.length === 6, 'digest surfaces all 6 Skedy SDPM Value Playbooks');

// User dismisses current wave -> hidden for this wave
const dDismissed = buildShowcaseDigest({
  releases: RELEASES,
  seen: new Set(),
  dismissedSig: dFresh.signature,
  appVersion: '1.3.0',
  appCommit: '1e3285399abcdef',
});
check(dDismissed.ok && dDismissed.visible === false, 'dismissed wave stays collapsed while main has no newer wave');

// Next official update merges and pushes to main -> automatically resurfaces!
const nextMainWave = [
  {
    id: 'next-main-merge-2026-12-20',
    date: '2026-12-20',
    title: 'Next Official Merge on Main',
    entries: [
      { id: 'NEXT-01', status: 'new', windowId: 'F102', title: 'New Main Feature', summary: 'Shipped on main.', steps: [{ open: 'F102', target: 'wn-showcase-deck', title: 'T', body: 'B' }] },
    ],
  },
  ...RELEASES,
];
const dResurfaced = buildShowcaseDigest({
  releases: nextMainWave,
  seen: new Set(),
  dismissedSig: dFresh.signature,
  appVersion: '1.3.0',
  appCommit: '9a8b7c6d5e4f',
});
check(dResurfaced.ok && dResurfaced.visible === true && dResurfaced.latestRelease.id === 'next-main-merge-2026-12-20', 'merging a new official wave to main automatically re-surfaces the showcase strip');

// Adding a new unseen entry to the existing top wave also re-surfaces automatically
const expandedSameWave = [
  {
    ...RELEASES[0],
    entries: [
      ...RELEASES[0].entries,
      { id: 'HOTFIX-SHOW-02', status: 'new', windowId: 'F102', title: 'Added Feature in Wave', summary: 'Merged to main.', steps: [{ open: 'F102', target: 'wn-showcase-deck', title: 'T', body: 'B' }] },
    ],
  },
  ...RELEASES.slice(1),
];
const dExpanded = buildShowcaseDigest({
  releases: expandedSameWave,
  seen: new Set(),
  dismissedSig: dFresh.signature,
});
check(dExpanded.ok && dExpanded.visible === true, 'adding a new unseen feature entry to the active wave also re-surfaces the showcase strip');

// 3. Live rcpsp-rl vs Greedy LFT interactive showcase solver verification
check(RCPSP_RL_SHOWCASE_CASES.length === 2, 'RCPSP_RL_SHOWCASE_CASES ships PSPLIB j301_1 and Refinery Unit Turnaround cases');

const j30a = runRcpspRlShowcase('psplib-j301-1', { seed: 12, schedules: 250 });
const j30b = runRcpspRlShowcase('psplib-j301-1', { seed: 12, schedules: 250 });
check(j30a.ok && j30a.verified === true, 'PSPLIB j301_1 showcase passes independent auditSchedule verification');
check(j30a.cpmMakespan === 38 && j30a.lftMakespan === 49 && j30a.lstMakespan === 47, `PSPLIB j301_1 baselines exact (CPM=${j30a.cpmMakespan}d, LFT=${j30a.lftMakespan}d, LST=${j30a.lstMakespan}d)`);
check(j30a.rlMakespan <= 43 && j30a.savedDays >= 6, `PSPLIB j301_1 rcpsp-rl reaches ${j30a.rlMakespan}d (-${j30a.savedDays}d vs Greedy LFT)`);
check(j30a.rlMakespan === j30b.rlMakespan && JSON.stringify(j30a.shiftedActivities) === JSON.stringify(j30b.shiftedActivities), 'PSPLIB j301_1 showcase is deterministic across repeated seeded runs');

const turn = runRcpspRlShowcase('turnaround-crew-16', { seed: 12, schedules: 250 });
check(turn.ok && turn.verified === true, 'Refinery Turnaround 16-task showcase passes independent auditSchedule verification');
check(turn.cpmMakespan === 22 && turn.lftMakespan === 32 && turn.lstMakespan === 33, `Refinery Turnaround baselines exact (CPM=${turn.cpmMakespan}d, LFT=${turn.lftMakespan}d, LST=${turn.lstMakespan}d)`);
check(turn.rlMakespan <= 30 && turn.savedDays >= 2 && turn.shiftedCount > 0, `Refinery Turnaround rcpsp-rl reaches ${turn.rlMakespan}d (-${turn.savedDays}d vs Greedy LFT, ${turn.shiftedCount} shifted tasks)`);

// 4. UI surface & server release sync checks
const readText = (rel) => fs.readFileSync(path.join(REPO_DIR, rel), 'utf8');
check(readText('app/src/views/Header.jsx').includes('WhatsNewHeaderButton'), 'Full Mode Header wires WhatsNewHeaderButton (flat + grouped)');
check(readText('app/src/views/HomeTab.jsx').includes('<OfficialUpdatesShowcase'), 'Full Mode HomeTab renders OfficialUpdatesShowcase');
check(readText('app/src/views/simple/SimpleTopBar.jsx').includes('smw-whatsnew-btn') && readText('app/src/views/simple/SimpleTopBar.jsx').includes('smw-whatsnew-pop'), 'Simple Mode top bar renders What\'s New button + popover');
check(readText('app/src/views/simple/SimpleHomeTab.jsx').includes('<OfficialUpdatesShowcase'), 'Simple Mode HomeTab renders OfficialUpdatesShowcase');
check(readText('app/src/workspace/windows/F102Window.jsx').includes('wn-showcase-deck') && readText('app/src/workspace/windows/F102Window.jsx').includes('<RcpspRlLiveShowcase'), 'F102 What\'s New window embeds Official Release Showcase Deck + Live rcpsp-rl lab');

const serverReleases = JSON.parse(readText('engine-rs/crates/solvarium-server/data/releases.json'));
const serverRelList = Array.isArray(serverReleases) ? serverReleases : serverReleases.releases;
check(Array.isArray(serverRelList) && serverRelList[0] && serverRelList[0].id === current[0].id && serverRelList.some(r => r.id === RELEASES[0].id), 'Rust server data/releases.json is synced with latest and historical waves');
check(readText('app/release-notes/v1.3.0.md').includes('Official Updates & Live Feature Showcases on main.'), 'app/release-notes/v1.3.0.md documents Official Updates & Live Feature Showcases');
check(readText('CHANGELOG.md').includes('MAIN-SHOWCASE'), 'CHANGELOG.md records MAIN-SHOWCASE under Unreleased');

console.log(`\ntest-official-showcases: all ${pass} checks passed`);
