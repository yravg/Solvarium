// BRG-18: solv.catalog.* over docs/registry/features.json + surface.json (UI regions + feature map).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { workspace, BridgeError, BRIDGE_VERSION } from '../../server/bridge/core.mjs';
import { solvBridge } from '../../server/bridge/index.mjs';
import { createMcpHandler } from '../../server/bridge/mcp.mjs';
import { REGIONS, regionOf, catalogIndex, resetCatalogIndex, OPENXER_COVERAGE_DOMAINS } from '../../server/bridge/catalog.mjs';
import { P6_CRUD_TOOL_NAMES } from '../../server/bridge/p6CrudTools.mjs';
import { MULTI_FORMAT_SKILLS, multiFormatSkillPack, renderMultiFormatSkillsMarkdown } from '../src/views/skilllab/multiFormatSkills.js';
import { PRESETS } from '../src/agent/presets.js';
import { allSkills, healthReport, autoPick } from '../src/workspace/logic/skillGroups.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };
const code = async (f) => { try { await f(); return 'none'; } catch (e) { return e instanceof BridgeError ? e.code : 'thrown: ' + e.message; } };

const dir = mkdtempSync(join(tmpdir(), 'solv-cat-'));
const b = solvBridge({ ws: workspace(join(dir, 'ws')), log: join(dir, 'bridge.log') });
const L = { write: false, remote: false };
const call = (t, a = {}, c = L) => b.call(t, a, c);

console.log('— region taxonomy —');
ok(regionOf('File > Open') === 'menu_ribbon', 'File menu path is menu_ribbon');
ok(regionOf('tab hdr-group-schedule > Gantt') === 'menu_ribbon', 'header group path is menu_ribbon');
ok(regionOf('dock nav-tab-wbs') === 'left_panel', 'nav dock is left_panel');
ok(regionOf('dock insp-tab-props') === 'right_panel', 'inspector dock is right_panel');
ok(regionOf('dock bp-tab-assign') === 'bottom_panel', 'bottom dock is bottom_panel');
ok(regionOf('screen gantt > bar') === 'screen', 'screen path is screen');
ok(regionOf('window F01 > Apply') === 'window', 'window path is window');
ok(regionOf('right-click row > Clear') === 'context_menu', 'right-click is context_menu');
ok(regionOf('switcher') === 'switcher', 'switcher path is switcher');
ok(regionOf('something else') === 'other', 'unknown path is other');
ok(REGIONS.includes('menu_ribbon') && REGIONS.length === 9, 'nine region ids');

console.log('— catalog tools —');
{
  resetCatalogIndex();
  const sum = await call('solv.catalog.summary');
  ok(sum.bridgeVersion === BRIDGE_VERSION && sum.features >= 400 && sum.controls >= 5000, 'summary: bridge version, hundreds of features, thousands of controls');
  ok(sum.byRegion.menu_ribbon > 0 && sum.byRegion.left_panel > 0 && sum.byRegion.right_panel > 0 && sum.byRegion.bottom_panel > 0, 'summary: menu, left, right and bottom regions have controls');
  ok(sum.withSurface > 0 && sum.withProof > 0, 'summary: some features have surface paths and proof suites');

  const reg = await call('solv.catalog.regions');
  ok(reg.regions.length === 9 && reg.regions.every(r => typeof r.controls === 'number'), 'regions: nine rows with counts');
  ok(Array.isArray(reg.shell.headerGroups) && reg.shell.headerGroups.some(g => g.id === 'schedule'), 'regions: shell has header groups including schedule');
  ok(reg.shell.leftPanelTabs.includes('wbs') && reg.shell.rightPanelPanes.includes('props') && reg.shell.bottomPanelTabs.includes('assign'), 'regions: left/right/bottom tab lists');
  ok(Array.isArray(reg.shell.menuGroups) && reg.shell.menuGroups.includes('project') && Array.isArray(reg.shell.railSlots) && reg.shell.railSlots.includes('nav'), 'regions: shell includes menu groups and rail slots');

  const shellSum = await call('solv.catalog.shell', { section: 'summary' });
  ok(shellSum.section === 'summary' && shellSum.atlas.menuGroups.length === 11 && shellSum.atlas.dockZones.includes('left'), 'shell summary: 11 menus and dock zones');
  const shellPanels = await call('solv.catalog.shell', { section: 'panels' });
  ok(shellPanels.atlas.left.tabs.includes('wbs') && shellPanels.atlas.right.panes.includes('agent') && shellPanels.atlas.bottom.tabs.includes('pred'), 'shell panels: left/right/bottom details');
  const shellMenu = await call('solv.catalog.shell', { section: 'menu' });
  ok(shellMenu.atlas.groups.some(g => g.id === 'view' && g.items.some(i => i.key === 'p:nav')), 'shell menu: View menu toggles left nav');
  const shellRib = await call('solv.catalog.shell', { section: 'ribbon' });
  ok(shellRib.atlas.extraByGroup.schedule && shellRib.atlas.extraByGroup.schedule.clusters.some(c => c.id === 'calc'), 'shell ribbon: schedule calc cluster');
  const shellUx = await call('solv.catalog.shell', { section: 'ux' });
  ok(shellUx.atlas.left && shellUx.atlas.right && shellUx.atlas.top && shellUx.atlas.bottom, 'shell ux: left/top/right/bottom');
  ok(shellUx.atlas.left.favourites && shellUx.atlas.left.favourites.testid === 'ws-favs' && shellUx.atlas.left.navigator.contentFixed, 'shell ux: favourites + fixed Navigator contract');
  ok(shellUx.atlas.clausarium && shellUx.atlas.clausarium.navigator.contentScopedByMain && shellUx.atlas.clausarium.navigator.codePattern === 'N<n>', 'shell ux: clausarium Navigation N<code> scoped by main');
  ok(shellUx.atlas.left.leftDock?.chrome?.titleButtons?.length >= 5 && shellUx.atlas.right.chrome?.openColumn?.resize?.testid === 'insp-split', 'shell ux: left-dock title chrome + insp-split');
  ok(shellUx.atlas.clausarium.parityWithSolvarium?.agentRule && shellUx.atlas.right.icons?.standard, 'shell ux: clausarium parity rule + coloured icons');
  ok(shellUx.atlas.alwaysVisible?.leftRail && shellUx.atlas.home?.workPane?.testid === 'ws-dock-home' && shellUx.atlas.home?.sessionRail?.testid === 'srail', 'shell ux: alwaysVisible + home work pane + session rail');
  ok(shellUx.atlas.settings?.chrome?.host?.testid === 'settings-page' && /Orca/i.test(shellUx.atlas.settings?.pattern || '') && shellUx.atlas.settings?.nav?.pageIds?.includes('accounts'), 'shell ux: settings Orca-pattern page');
  ok(shellUx.atlas.clausarium?.threeConcepts?.favourite?.keepMainPage && shellUx.atlas.clausarium?.threeConcepts?.navigationFavourite?.clausariumOnly && shellUx.atlas.clausarium?.traps?.some(t => t.id === 'fav-as-main-jump'), 'shell ux: threeConcepts Favourite keep-main + NavFav');
  ok(shellUx.atlas.clausarium?.coding?.mainPage === 'C<n> (e.g. C73)' && shellUx.atlas.clausarium?.favourites?.copySolvarium === true, 'shell ux: C/N coding + Favourite copy Solvarium');
  ok(shellUx.atlas.right?.threeConcepts?.screenInspector?.code === 'R<n>' && shellUx.atlas.right?.threeConcepts?.sessionRail && shellUx.atlas.right?.traps?.some(t => t.id === 'nav-tree-on-right'), 'shell ux: right R<code> + sessionRail + traps');
  ok(shellUx.atlas.right.paneRoles && shellUx.atlas.right.paneRoles.props && shellUx.atlas.right.rule, 'shell ux: right pane roles and independence rule');
  const shellNav = await call('solv.catalog.shell', { section: 'navigation' });
  ok(shellNav.atlas.flows.length >= 6 && shellNav.atlas.actVocabulary.some(a => a.do === 'open'), 'shell navigation flows and acts');
  ok(shellNav.atlas.flows.some(f => /favourites/i.test(f.name)) && shellNav.atlas.clausariumNotes.length >= 3, 'shell navigation: favourites flow + clausarium notes');
  const shellFeat = await call('solv.catalog.shell', { section: 'features' });
  ok(shellFeat.atlas.total >= 400 && shellFeat.atlas.items.some(f => f.id === 'F01'), 'shell features: hundreds including F01');
  const shellStyle = await call('solv.catalog.shell', { section: 'style' });
  ok(shellStyle.atlas.defaultTokens && shellStyle.atlas.defaultTokens.accent, 'shell style tokens');

  const hit = await call('solv.catalog.search', { q: 'Activity properties', what: 'features', limit: 5 });
  ok(hit.features.total >= 1 && hit.features.items.some(f => f.id === 'F01'), 'search: finds F01 Activity properties');
  const left = await call('solv.catalog.search', { region: 'left_panel', what: 'controls', limit: 10 });
  ok(left.controls.total > 0 && left.controls.items.every(c => c.region === 'left_panel'), 'search: left_panel filter returns only that region');
  const page2 = await call('solv.catalog.search', { what: 'features', limit: 5, offset: 5 });
  ok(page2.features.items.length <= 5 && page2.features.offset === 5, 'search: pagination offset');

  const one = await call('solv.catalog.get', { id: 'F01' });
  ok(one.feature && one.feature.id === 'F01' && Array.isArray(one.feature.tests), 'get: feature F01 with tests');
  const ctrlId = (await call('solv.catalog.search', { region: 'bottom_panel', what: 'controls', limit: 1 })).controls.items[0].id;
  const ctl = await call('solv.catalog.get', { id: ctrlId });
  ok(ctl.control && ctl.control.region === 'bottom_panel', 'get: control by testid');
  ok(await code(() => call('solv.catalog.get', { id: 'NO-SUCH-FEATURE-XYZ' })) === 'not_found', 'get: unknown id is not_found');

  ok(b.list({ toolsets: ['catalog'] }).map(t => t.name).filter(n => n.startsWith('solv.catalog.')).length === 5, 'toolsets [catalog] exposes the five catalog tools');
  ok(await code(() => call('solv.catalog.summary', {}, { toolsets: ['plan'] })) === 'forbidden', 'catalog tools are outside the plan toolset');
}

console.log('— MCP resources and prompt —');
{
  const h = createMcpHandler(b, L);
  await h.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  const listed = await h.handle({ jsonrpc: '2.0', id: 2, method: 'resources/list' });
  const uris = listed.result.resources.map(r => r.uri);
  ok(uris.includes('solv://catalog/summary') && uris.includes('solv://catalog/regions') && uris.includes('solv://catalog/shell'), 'resources/list includes catalog URIs');
  const rs = await h.handle({ jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: 'solv://catalog/summary' } });
  const body = JSON.parse(rs.result.contents[0].text);
  ok(body.features === (await call('solv.catalog.summary')).features, 'resources/read catalog/summary matches the tool');
  const sh = await h.handle({ jsonrpc: '2.0', id: 6, method: 'resources/read', params: { uri: 'solv://catalog/shell' } });
  const shellBody = JSON.parse(sh.result.contents[0].text);
  ok(shellBody.atlas && shellBody.atlas.menuGroups && shellBody.atlas.menuGroups.length === 11, 'resources/read catalog/shell returns menu groups');
  const pr = await h.handle({ jsonrpc: '2.0', id: 4, method: 'prompts/list' });
  ok(pr.result.prompts.some(p => p.name === 'product-catalog'), 'prompts/list includes product-catalog');
  const tools = (await h.handle({ jsonrpc: '2.0', id: 5, method: 'tools/list' })).result.tools;
  ok(tools.some(t => t.name === 'solv.catalog.search' && t.inputSchema && t.outputSchema), 'tools/list includes solv.catalog.search with schemas');
  ok(tools.some(t => t.name === 'solv.catalog.shell'), 'tools/list includes solv.catalog.shell');
  const ix = catalogIndex();
  ok(ix.features.length === body.features && Object.keys(ix.byRegion).length === 9, 'in-memory index matches summary');
}

console.log('— OpenXER COVERAGE.md 100% App-to-CLI/MCP coverage gate (SLV-48) —');
{
  const required = [...P6_CRUD_TOOL_NAMES, 'solv.changes.apply', 'solv.playbook.list', 'solv.playbook.get'];
  const allTools = b.list(L);
  const byName = new Map(allTools.map(t => [t.name, t]));
  const missing = required.filter(n => !byName.has(n));
  ok(missing.length === 0 && required.length >= 92, 'Universal CRUD bridge coverage 100% (' + required.length + '/' + required.length + ' tools registered)' + (missing.length ? ' missing: ' + missing.join(', ') : ''));
  const badSchemas = required.filter(n => {
    const t = byName.get(n);
    return !t || !t.inputSchema || t.inputSchema.type !== 'object' || t.inputSchema.additionalProperties !== false || !t.outputSchema || t.outputSchema.type !== 'object';
  });
  ok(badSchemas.length === 0, 'all ' + required.length + ' CRUD / changeset / playbook / export tools return valid inputSchema and outputSchema');
  const domainNames = Object.keys(OPENXER_COVERAGE_DOMAINS);
  const missingByDomain = [];
  for (const d of domainNames) {
    for (const toolName of OPENXER_COVERAGE_DOMAINS[d]) {
      if (!byName.has(toolName)) missingByDomain.push(d + ':' + toolName);
    }
  }
  ok(domainNames.length === 18 && missingByDomain.length === 0, 'all 18 OpenXER COVERAGE.md domains mapped 100% to registered solv.* tools');
  const pbs = await call('solv.playbook.list', {});
  ok(pbs.count >= 14 && pbs.playbooks.some(p => p.id === 'slv-roundtrip') && pbs.playbooks.some(p => p.id === 'enterprise-dictionaries') && pbs.playbooks.some(p => p.id === 'registers-thresholds'), 'playbooks include format-universal .slv, dictionaries, and thresholds recipes (' + pbs.count + ' total)');
}

console.log('— Clean-room multi-format F206 skills gate (SLV-47) —');
{
  const ownPack = multiFormatSkillPack();
  const combined = allSkills(PRESETS, ownPack);
  const h = healthReport(combined, { mode: 'auto', off: [], groups: [], used: ownPack.map(s => ({ id: s.id, at: new Date().toISOString() })) }, Date.now());
  ok(MULTI_FORMAT_SKILLS.length === 5 && h.sameName.length === 0 && h.alike.length === 0 && h.broken.length === 0, 'all 5 clean-room multi-format F206 skills pass healthReport (0 same-name, 0 alike, 0 broken)');
  const pickSlv = autoPick('round-trip slv sprj xer SourceEnvelope interchange', combined);
  const pickBatch = autoPick('atomic solvarium-changes batch dry-run provenance rollback', combined);
  ok(pickSlv.load.includes('slv-roundtrip-interchange') && pickBatch.load.includes('slv-atomic-batch-recipes'), 'F206 autoPick selects multi-format skills accurately');
  const allBridgeNames = new Set(b.list(L).map(t => t.name));
  const missingSkillTools = MULTI_FORMAT_SKILLS.flatMap(s => s.tools).filter(n => !allBridgeNames.has(n));
  ok(missingSkillTools.length === 0, 'every solv.* tool referenced by F206 multi-format skills is registered in the bridge');
  const md = renderMultiFormatSkillsMarkdown();
  ok(md.includes('slv-roundtrip-interchange') && !/openxer/i.test(md), 'multi-format skills markdown is 100% clean-room');
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
