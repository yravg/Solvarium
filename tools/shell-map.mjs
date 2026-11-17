#!/usr/bin/env node
// Build the Solvarium workspace shell atlas + explorer.
//   node tools/shell-map.mjs           writes docs/reference/solvarium-latest/shell.json + shell-map.html
//   node tools/shell-map.mjs --check   fails when the committed shell.json is stale (structure drift)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildShellAtlas, shellSummary } from '../server/bridge/shellMap.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(REPO, 'docs', 'reference', 'solvarium-latest');
const OUT_JSON = join(OUT_DIR, 'shell.json');
const OUT_HTML = join(OUT_DIR, 'shell-map.html');
const OUT_README = join(OUT_DIR, 'README.md');
const TPL = join(REPO, 'tools', 'shell-map-template.html');

const check = process.argv.includes('--check');

function stable(atlas) {
  // Drop the generated date so --check compares structure, not the day stamp.
  const { generated: _g, ...rest } = atlas;
  return JSON.stringify(rest);
}

function readme(atlas) {
  const s = shellSummary(atlas);
  return `# Solvarium latest shell reference

Machine-readable workspace chrome **and UX** for copying Solvarium into another app: left/top/right/bottom behaviours, navigation acts, every feature with open paths, and style tokens.

Start here: **[COPY-PLAYBOOK.md](./COPY-PLAYBOOK.md)**.

## Sources

1. **Code** — \`shell.json\` from \`server/bridge/shellMap.mjs\` / \`solv.catalog.shell\` (shell modules + \`features.json\` + \`surface.json\` + descriptor hotkeys).
2. **Live captures** — PNGs / measured CSS from the newest desk (historically :33102) in \`captures/\`.

\`\`\`bash
node tools/shell-map.mjs
\`\`\`

Explorer: \`shell-map.html\`. MCP: \`solv.catalog.shell\` (\`section=ux|navigation|features|style|…\`).

## Snapshot

| Part | Count / ids |
|---|---|
| Features | ${s.features} |
| Header groups | ${s.headerGroups.map(g => g.id).join(', ')} |
| Menu groups | ${s.menuGroups.join(', ')} |
| Left / right / bottom | ${s.leftPanelTabs.join(', ')} · ${s.rightPanelPanes.length} panes · ${s.bottomPanelTabs.length} tabs |
| Rail | ${s.railSlots.join(', ')} |
| Nav flows | ${(s.navigationFlows || []).join('; ')} |

Generated ${atlas.generated}.
`;
}

function htmlPage(atlas) {
  const tpl = readFileSync(TPL, 'utf8');
  if (!tpl.includes('__SHELL_MAP_DATA__')) throw new Error('shell-map-template.html missing __SHELL_MAP_DATA__ marker');
  // Avoid nested ${} in the template: inject JSON as a single replacement.
  return tpl.replace('__SHELL_MAP_DATA__', JSON.stringify({
    generated: atlas.generated,
    summary: shellSummary(atlas),
    chrome: atlas.chrome,
    menuBar: {
      groupIds: atlas.menuBar.groupIds,
      groups: atlas.menuBar.groups.map(g => ({ id: g.id, label: g.label, n: g.items.length, items: g.items })),
      toolbar: atlas.menuBar.toolbar,
      dockMenu: atlas.menuBar.dockMenu,
    },
    ribbon: {
      extraByGroup: atlas.ribbon.extraByGroup,
      byGroup: Object.fromEntries(Object.entries(atlas.ribbon.byGroup).map(([k, v]) => [k, {
        id: v.id, kind: v.kind, error: v.error || null,
        clusters: (v.clusters || []).map(c => ({ id: c.id, label: c.label, n: (c.items || []).length, items: c.items })),
        bars: v.bars || null,
      }])),
      fuseStrip: atlas.ribbon.fuseStrip,
      assure: atlas.ribbon.assure,
    },
    panels: atlas.panels,
    docks: atlas.docks,
    ux: atlas.ux,
    navigation: atlas.navigation,
    features: {
      total: atlas.features.total,
      byKind: atlas.features.byKind,
      byStatus: atlas.features.byStatus,
      byCategory: Object.fromEntries(Object.entries(atlas.features.byCategory).map(([k, v]) => [k, v.count])),
      // Slim rows for the explorer (full how/reach stay in shell.json / MCP section=features)
      items: atlas.features.items.map(f => ({
        id: f.id, kind: f.kind, title: f.title, area: f.area, category: f.category,
        ribbonGroup: f.ribbonGroup, status: f.status, hotkey: f.hotkey,
        how: f.how, reachN: (f.reach || []).length, testsN: (f.tests || []).length,
      })),
    },
    howToCopy: atlas.howToCopy,
  }));
}

const atlas = buildShellAtlas();
mkdirSync(OUT_DIR, { recursive: true });

if (check) {
  if (!existsSync(OUT_JSON)) {
    console.error('FAIL  missing ' + OUT_JSON + ' — run: node tools/shell-map.mjs');
    process.exit(1);
  }
  const committed = JSON.parse(readFileSync(OUT_JSON, 'utf8'));
  if (stable(committed) !== stable(atlas)) {
    console.error('FAIL  docs/reference/solvarium-latest/shell.json is stale — run: node tools/shell-map.mjs');
    process.exit(1);
  }
  console.log('OK  shell.json matches shellMap.mjs');
  process.exit(0);
}

writeFileSync(OUT_JSON, JSON.stringify(atlas, null, 2) + '\n');
writeFileSync(OUT_README, readme(atlas));
writeFileSync(OUT_HTML, htmlPage(atlas));
console.log('wrote', OUT_JSON);
console.log('wrote', OUT_README);
console.log('wrote', OUT_HTML);
