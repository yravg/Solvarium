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
ok(atlas.ux.bottom.snapsPercent.includes(50) && atlas.navigation.flows.length >= 4, 'ux bottom snaps and navigation flows');
ok(atlas.ux.copyStyle.defaultTokens.accent && atlas.navigation.actVocabulary.some(a => a.do === 'open'), 'style tokens and act vocabulary');
ok(sum.features === atlas.features.total && (sum.navigationFlows || []).length >= 4, 'summary exposes feature count and flows');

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
