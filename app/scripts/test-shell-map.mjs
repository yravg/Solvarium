// Shell atlas + committed docs/reference/solvarium-latest/shell.json (BRG-19).
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildShellAtlas, shellSummary, resetShellAtlas } from '../../server/bridge/shellMap.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };

resetShellAtlas();
const atlas = buildShellAtlas();
const sum = shellSummary(atlas);

console.log('— atlas shape —');
ok(atlas.menuBar.groups.length === 11 && atlas.menuBar.groupIds.includes('project'), '11 menu groups including project');
ok(atlas.panels.left.tabs.includes('wbs') && atlas.panels.right.panes.includes('props') && atlas.panels.bottom.tabs.includes('assign'), 'left/right/bottom tabs present');
ok(atlas.panels.rail.defaultItems.some(i => i.key === 'nav') && atlas.panels.rail.defaultItems.length >= 10, 'rail has nav + category slots');
ok(atlas.docks.zones.includes('left') && atlas.docks.zones.includes('home'), 'dock zones include left and home');
ok(Object.keys(atlas.ribbon.extraByGroup).includes('schedule') && atlas.ribbon.extraByGroup.schedule.clusters.length >= 2, 'ribbon EXTRA for schedule has clusters');
ok(atlas.ribbon.byGroup.schedule && !atlas.ribbon.byGroup.schedule.error, 'resolved schedule ribbon builds without error');
ok(sum.menuGroups.length === 11 && sum.railSlots.includes('nav'), 'shellSummary exposes menus and rail');
ok(Array.isArray(atlas.howToCopy) && atlas.howToCopy.length >= 5, 'howToCopy guidance present');

console.log('— features + UX —');
ok(atlas.features.total >= 400 && atlas.features.items.some(f => f.id === 'F01' && f.how.some(h => h.via === 'open')), 'features atlas includes F01 with open how');
ok(atlas.features.items.find(f => f.id === 'F01').hotkey === 'Alt+Enter', 'F01 hotkey from descriptor');
ok(atlas.ux.left.rail.maxSlots >= 10 && atlas.ux.right.panes.includes('agent') && atlas.ux.top.keyboard.goKeys.gantt === 'G', 'ux left/right/top behaviours');
ok(atlas.ux.left.favourites && atlas.ux.left.favourites.testid === 'ws-favs' && atlas.ux.left.favourites.behaviours.length >= 6, 'ux.left documents favourites strip and dock-left behaviours');
ok(atlas.ux.left.rule && /morph/i.test(atlas.ux.left.rule.doNot.join(' ')) && atlas.ux.left.navigator.contentFixed === true, 'ux.left rule: Navigator content stays fixed; favourites do not morph it');
ok(atlas.ux.left.leftDock && atlas.ux.left.leftDock.zone === 'left' && atlas.ux.right.rule && /not a mirror of left favourites/i.test(atlas.ux.right.rule.summary), 'left dock zone + right inspector independence documented');
ok(atlas.ux.clausarium?.threeConcepts?.favourite?.keepMainPage === true && atlas.ux.clausarium.threeConcepts.favourite.copySolvarium === '100%', 'ux.clausarium: Favourite keeps main + Solvarium 100%');
ok(atlas.ux.clausarium.threeConcepts.navigation?.code === 'N<n>' && atlas.ux.clausarium.threeConcepts.navigationFavourite?.clausariumOnly === true, 'ux.clausarium: Navigation N<n> + Navigation Favourite Clausarium-only');
ok(atlas.ux.clausarium.favourites?.copySolvarium === true && /dock-left/i.test(atlas.ux.clausarium.favourites.onClick.join(' ')), 'ux.clausarium favourites = Solvarium dock-left');
ok(atlas.ux.clausarium.eli5 && atlas.ux.clausarium.traps?.some(t => t.id === 'fav-as-main-jump') && atlas.ux.clausarium.coding?.navigation === 'N<n> for the same n (e.g. main C73 → Navigation body N73)', 'ux.clausarium: eli5 + fav-as-main-jump trap + C/N coding');
ok(atlas.ux.clausarium.vsSolvarium?.some(v => /SAME/i.test(v.clausarium)) && /LEFT-NAV/.test(atlas.ux.clausarium.agentDoc || ''), 'ux.clausarium vsSolvarium Favourite SAME + LEFT-NAV doc');
ok(atlas.ux.clausarium.navigator?.codePattern === 'N<n>' && atlas.ux.clausarium.acceptance.length >= 4, 'ux.clausarium navigator N<code> + acceptance');
ok(atlas.ux.left.leftDock && atlas.ux.left.leftDock.chrome && atlas.ux.left.leftDock.chrome.titleButtons.length >= 5, 'ux.left.leftDock documents WinFrame title chrome');
ok(atlas.ux.right.chrome && atlas.ux.right.chrome.iconRail.alwaysVisible && atlas.ux.right.chrome.openColumn.resize.testid === 'insp-split', 'ux.right.chrome: always-on icon rail + insp-split resize');
ok(atlas.ux.right.threeConcepts?.inspectorChrome?.copySolvarium === '100%' && atlas.ux.right.threeConcepts?.screenInspector?.code === 'R<n>' && atlas.ux.right.threeConcepts?.rightDock?.notInspector === true, 'ux.right.threeConcepts: chrome + R<n> + rightDock≠insp');
ok(atlas.ux.right.traps?.some(t => t.id === 'empty-right-when-closed') && /RIGHT-PANE/.test(atlas.ux.right.agentDoc || '') && atlas.ux.right.coding?.screenInspector, 'ux.right: traps + RIGHT-PANE doc + R coding');
ok(atlas.ux.right.icons && /p6i/i.test(atlas.ux.right.icons.standard) && atlas.ux.clausarium.parityWithSolvarium && atlas.ux.clausarium.parityWithSolvarium.copy100.length >= 3, 'coloured icons + clausarium parityWithSolvarium copy100');
ok(atlas.ux.windows && atlas.ux.windows.testids.left === 'ws-dock-left' && /100%/.test(atlas.ux.windows.clausariumParity || ''), 'ux.windows dock testids + clausariumParity');
ok(atlas.ux.alwaysVisible && atlas.ux.alwaysVisible.leftRail && atlas.ux.alwaysVisible.rightRail, 'ux.alwaysVisible left+right rails');
ok(atlas.ux.home && atlas.ux.home.workPane.testid === 'ws-dock-home' && atlas.ux.home.sessionRail.testid === 'srail', 'ux.home work pane + session rail');
ok(atlas.ux.settings && atlas.ux.settings.chrome.host.testid === 'settings-page' && atlas.ux.settings.nav.pageIds.includes('orch') && /Orca/i.test(atlas.ux.settings.pattern), 'ux.settings Orca-pattern page + orch nav');
ok(atlas.ux.settings.orcaParity && atlas.ux.settings.orcaParity.copy100.length >= 5 && atlas.ux.settings.updates.model.includes('updateDecision'), 'ux.settings orcaParity + updateDecision');
ok(atlas.ux.bottom.snapsPercent.includes(50) && atlas.navigation.flows.length >= 6, 'ux bottom snaps and navigation flows (incl. favourites)');
ok(atlas.navigation.flows.some(f => /Settings/i.test(f.name)), 'navigation has Settings (Orca-pattern) flow');
ok(atlas.navigation.flows.some(f => /favourites/i.test(f.name)) && Array.isArray(atlas.navigation.clausariumNotes) && atlas.navigation.clausariumNotes.length >= 3, 'navigation has favourites flow and clausarium notes');
ok(atlas.ux.copyStyle.defaultTokens.accent && atlas.navigation.actVocabulary.some(a => a.do === 'open'), 'style tokens and act vocabulary');
ok(sum.features === atlas.features.total && (sum.navigationFlows || []).length >= 6, 'summary exposes feature count and flows');

console.log('— committed reference —');
const jsonPath = join(REPO, 'docs', 'reference', 'solvarium-latest', 'shell.json');
const readmePath = join(REPO, 'docs', 'reference', 'solvarium-latest', 'README.md');
const htmlPath = join(REPO, 'docs', 'reference', 'solvarium-latest', 'shell-map.html');
const playbook = join(REPO, 'docs', 'reference', 'solvarium-latest', 'COPY-PLAYBOOK.md');
ok(existsSync(jsonPath) && existsSync(readmePath) && existsSync(htmlPath) && existsSync(playbook), 'solvarium-latest shell.json, README, shell-map.html, COPY-PLAYBOOK exist');
const check = spawnSync(process.execPath, [join(REPO, 'tools', 'shell-map.mjs'), '--check'], { encoding: 'utf8', cwd: REPO });
ok(check.status === 0, 'shell-map --check: committed shell.json matches modules' + (check.status ? ' — ' + (check.stderr || check.stdout).trim() : ''));
if (existsSync(jsonPath)) {
  const committed = JSON.parse(readFileSync(jsonPath, 'utf8'));
  ok(committed.menuBar.groups.length === atlas.menuBar.groups.length, 'committed menu count matches live atlas');
  ok(committed.panels.rail.systemKeys.length === atlas.panels.rail.systemKeys.length, 'committed rail keys match live atlas');
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
