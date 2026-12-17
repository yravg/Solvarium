// F171 Store (PRD 6.12): the listing model (plugins/storeModel.js) on the committed catalogue, a synthetic company store and an installed list:
// one card per key across the three sources, Installed / Company / Updates navs, the 13 categories, search, works-with, the three sorts, the
// update notice when the company deployed a newer version, "From a file" only for a key offered nowhere. Plus the window wiring the Playwright
// smoke relies on (testids, Discussion -> F175 with { listing, name }, Request install, public store switch) and the en + id strings.
//   node scripts/test-plg-store.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { listings, view, counts, kindOf, tierOf, CATEGORIES, WORKS_WITH, NAVS, SORTS, MAKERS, COMING, placesOf } from '../src/plugins/storeModel.js';
import strings from '../src/i18n/ws/plgstore.json' with { type: 'json' };
import rs from '../src/i18n/ws/research.json' with { type: 'json' };

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const APP = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(APP + p, 'utf8');
const catalogue = JSON.parse(read('public/extensions/index.json'));

ok(CATEGORIES.length === 13 && new Set(CATEGORIES).size === 13, 'the 13 tailored categories');
ok(NAVS.join() === 'all,installed,company,updates' && WORKS_WITH.join() === 'day,spider,p6' && SORTS[0] === 'popular', 'nav, works-with and sort lists');
ok(catalogue.length === 6 && catalogue.every(c => c.kind && c.tier && Array.isArray(c.scopes) && c.categories.length && c.categories.every(x => CATEGORIES.includes(x))), 'the catalogue carries kind, tier, scopes and known categories');
ok(catalogue.every(c => c.worksWith.every(w => WORKS_WITH.includes(w))), 'and known works-with values');
ok(kindOf({ windows: [{}] }) === 'window' && kindOf({ commands: [{}] }) === 'command' && kindOf({ engine: [{}] }) === 'engine' && kindOf({}) === 'pack', 'kindOf');
ok(tierOf({ scopes: [] }) === 'T0' && tierOf({ scopes: ['project:read', 'schedule:write'] }) === 'T2', 'tierOf takes the highest scope');

const LA = 'solvarium.lookahead', DC = 'solvarium.dcma-strict';
const company = [
  { key: LA, name: 'Three-week look-ahead', live: '1.2.0', liveAt: '2026-10-20T08:00:00Z' }, // deployed newer than the catalogue
  { key: 'acme.cost-codes', name: 'Acme Planning cost codes', live: '0.3.0', liveAt: '2026-10-22T08:00:00Z' },
  { key: 'acme.draft', name: 'Draft only', live: null },                                          // never deployed: not offered
  { key: 'acme.gone', name: 'Removed', live: '1.0.0', removedAt: '2026-10-01T00:00:00Z' },
];
const installed = [
  { key: LA, version: '1.0.0', enabled: true, manifest: { key: LA, name: 'Three-week look-ahead', version: '1.0.0', commands: [{ id: 'slip-week' }], scopes: ['project:read'] } },
  { key: 'acme.local', version: '0.1.0', enabled: false, manifest: { key: 'acme.local', name: 'Local trial', version: '0.1.0', windows: [{ id: 'w' }], scopes: [] } },
];
const all = listings({ catalogue, company, installed });
const by = (k) => all.find(e => e.key === k);
ok(all.length === 8, 'one card per key: 6 catalogue + 1 company + 1 file (draft and removed hidden), got ' + all.length);
ok(!by('acme.draft') && !by('acme.gone'), 'an undeployed or removed company package is not offered');
ok(by(LA).sources.has('solvarium') && by(LA).sources.has('company') && !by(LA).sources.has('file'), 'a catalogue key installed here is not "from a file"');
ok(by(LA).installed === '1.0.0' && by(LA).update === '1.2.0' && by(LA).version === '1.2.0', 'the company deployed a newer version: Updates offers it');
ok(by(LA).org && by(LA).org.live === '1.2.0' && by(LA).file, 'the card knows both the company version and the catalogue file');
ok(by('acme.local').sources.has('file') && by('acme.local').kind === 'window' && !by('acme.local').enabled, 'an installed file shows as From a file with its kind and switch');
ok(by(DC).verified && by(DC).categories.includes('quality'), 'first-party packs are verified and categorised');

const c = counts(all);
ok(c.all === 8 && c.installed === 2 && c.company === 2 && c.updates === 1 && c.quality === 1, 'counts: ' + JSON.stringify({ all: c.all, installed: c.installed, company: c.company, updates: c.updates }));
ok(view(all, { nav: 'installed' }).map(e => e.key).sort().join() === ['acme.local', LA].join(), 'Installed nav');
ok(view(all, { nav: 'company' }).map(e => e.key).sort().join() === ['acme.cost-codes', LA].join(), 'Company nav');
ok(view(all, { nav: 'updates' }).map(e => e.key).join() === LA, 'Updates nav');
ok(view(all, { category: 'quality' }).map(e => e.key).join() === DC, 'a category filters');
ok(view(all, { q: 'SLIPS one' }).map(e => e.key).join() === LA, 'search is case-blind, every word must match');
ok(!view(all, { q: 'nothing-like-this' }).length, 'a search with no match is empty');
const dayOnly = catalogue.filter(x => x.worksWith.length && !x.worksWith.includes('spider')).map(x => x.key);
ok(view(all, { works: 'spider' }).every(e => !dayOnly.includes(e.key)), 'works-with drops a listing that names other calculations only');
ok(view(all, { works: 'spider' }).some(e => e.key === 'acme.cost-codes'), 'a listing that names none is kept (unknown)');
ok(view(all, { sort: 'name' }).map(e => e.name).join('|') === all.map(e => e.name).sort((a, b) => a.localeCompare(b)).join('|'), 'Name sort');
ok(view(all, { sort: 'updated' })[0].key === 'acme.cost-codes', 'Recently updated sort');
const pop = listings({ catalogue: catalogue.map((x, i) => ({ ...x, installs: [5, 50, 1][i], rating: 4 })) });
ok(view(pop, { sort: 'popular' })[0].installs === 50, 'Popular sort by installs');
ok(listings({ catalogue: [], company: [], installed: [] }).length === 0, 'public store off and nothing else: an empty Store');

// the window wiring
const win = read('src/workspace/windows/F171Window.jsx');
for (const id of ['f171-nav-', 'f171-cat-', 'f171-search', 'f171-works', 'f171-sort', 'f171-open-', 'f171-detail', 'f171-dtab', 'f171-discuss', 'f171-request-', 'f171-public-off', 'f171-approval', 'f171-get-', 'f171-row-', 'f171-un-', 'f171-on-', 'f171-dlg-install', 'f171-dlg-terms', 'f171-file', 'f171-empty'])
  ok(win.includes("'" + id) || win.includes('"' + id), 'testid ' + id);
ok(/api\.open\('F175', \{ listing: c\.key, name: c\.name \}\)/.test(win), 'COM-006: Discussion opens the Community thread of the listing');
ok(/allows\(policy, 'install', \{ role \}\)/.test(win) && /allows\(policy, 'publicStore'\)/.test(win), 'admin approval and the public store switch are read from the policy');
ok(/refusal\(pkg\.manifest, policy/.test(win), 'every install is checked against the policy and kill list first');
ok(/props\.solx/.test(win), 'Dev Tools hands a built package to the Store');
ok(!/PENDING/.test(read('src/workspace/windows/F172Window.jsx')), 'F172 shows no switch as "not enforced" any more');

// CPA CP01: the Source filter (who made it) and the Coming rows (Follow, never Install)
{
  const cl = listings({ catalogue, coming: COMING }), cn = counts(cl);
  ok(cl.length === catalogue.length + 4 && cl.filter(e => e.coming).every(e => !e.file) && cl.filter(e => e.coming && e.maker === 'community').length === 3, 'the three later add-ins and Research are listed as Coming, with no file');
  ok(view(cl, { maker: 'community' }).map(e => e.key).sort().join() === ['community.monthly', 'community.productivity', 'community.weather', 'solvarium.cpa-fragnet', 'solvarium.cpa-progress'].join(), 'Source By Community: the five CPA add-ins');
  ok(cn.by_solvarium === 5 && cn.by_community === 5 && cn.by_company === 0 && MAKERS.every(m => ('by_' + m) in cn), 'Source counts come from the listing: 5 / 5 / 0');
  ok(listings({ catalogue, coming: [{ ...COMING[0], key: catalogue[0].key }] }).length === catalogue.length, 'a Coming entry never hides a built one with the same key');
  ok(/c\.coming/.test(win) && /f171-follow-/.test(win) && /f171-src-/.test(win), 'the window draws Follow for a Coming row and the Source filter');
}

// Shows on: an installed add-in says where it appears (a mod band is on Home, a window on its ribbon group, a data pack in its list)
{
  const man = (k) => JSON.parse(read('extensions/' + k + '/solvarium-extension.json'));
  const j = (m) => placesOf(m).map(p => p.k + (p.v ? ':' + p.v : '')).join();
  ok(j(man('cp-watcher')) === 'home_band', 'Critical path watcher shows on Home as a band: ' + j(man('cp-watcher')));
  ok(j(man('cpa-fragnet')) === 'ribbon:addins,palette', 'Fragnet shows on the Add-ins ribbon group and the palette: ' + j(man('cpa-fragnet')));
  ok(j(man('lookahead')) === 'gantt_menu,ribbon:schedule,palette,layouts', 'Look-ahead: row menu, Schedule ribbon, palette, layouts: ' + j(man('lookahead')));
  ok(j(man('offshore-calendars')) === 'calendars,wiki' && j(man('dcma-strict')) === 'checks', 'data packs name the list they add to');
  ok(j({ windows: [{ id: 'w' }] }) === 'palette' && j({}) === '', 'a window with no placement is in the palette; nothing gives nothing');
  ok(/placesOf/.test(win) && /f171-where-/.test(win), 'the window draws Shows on for an installed row');
  for (const k of ['home_band', 'home_panel', 'status', 'slash', 'home_menu', 'ribbon', 'gantt_menu', 'palette', 'tab', 'dock', 'calendars', 'checks', 'layouts', 'wiki', 'asset'])
    ok(strings.en['ws.plgstore.place_' + k] && strings.id['ws.plgstore.place_' + k], 'place string ' + k);
}

// CPA canvas v4 CP01 / CP13 (owner, 4 Nov 2026): the Add-ins tab is a focused page and an installed add-in opens inside it
{
  const { isFocusTab } = await import('../src/workspace/logic/focusTabs.js');
  ok(isFocusTab('addins') && isFocusTab('settings') && isFocusTab('models') && !isFocusTab('home') && !isFocusTab('gantt') && !isFocusTab(undefined), 'Add-ins, Settings and Models are focus tabs; home, gantt and no tab are not');
  const shell = ['src/views/Header.jsx', 'src/workspace/shell/LeftRail.jsx', 'src/workspace/WindowHost.jsx'].map(read).join('\n');
  ok((shell.match(/isFocusTab\(/g) || []).length >= 4, 'the ribbon, Navigator, bottom pane and right panel hide on a focus tab');
  ok(/f171-mine-/.test(win) && /f171-addin-/.test(win) && /f171-go-/.test(win) && /f171-popout-/.test(win) && /f171-only/.test(win), 'page mode: My add-ins, the add-in inside, Go there, Pop out, Installed only');
  const man = (k) => JSON.parse(read('extensions/' + k + '/solvarium-extension.json'));
  const { goTarget } = await import('../src/plugins/storeModel.js');
  ok(goTarget(man('cp-watcher')) === 'home' && goTarget(man('cpa-fragnet')) === null && goTarget(man('lookahead')) === 'gantt' && goTarget(man('offshore-calendars')) === null, 'Go there: a Home band goes Home, a ribbon command goes to the Gantt, a window opens here, a data pack has no Go there');
}

// T-UI-AUDIT F05: the Activity Details dock steps aside on a page screen (Agent, Contract ...) and comes back on a schedule screen;
// opening it on a page screen is the user's choice and is kept for that screen
{
  const { dockOnTab, dockChoice } = await import('../src/workspace/logic/focusTabs.js');
  const { sanitize } = await import('../src/workspace/logic/panels.js');
  const b = (o) => ({ open: true, away: false, pages: [], ...o });
  ok(JSON.stringify(dockOnTab(b(), 'agent')) === '{"open":false,"away":true}', 'arriving on Agent with the dock open folds it away');
  ok(dockOnTab(b(), 'gantt') === null && dockOnTab(b({ open: false }), 'agent') === null, 'a schedule screen, or a closed dock, changes nothing');
  ok(JSON.stringify(dockOnTab(b({ open: false, away: true }), 'gantt')) === '{"open":true,"away":false}', 'back on a schedule screen the folded dock comes back');
  ok(dockOnTab(b({ open: false, away: true }), 'contract') === null, 'page to page: it stays folded');
  ok(dockOnTab(b({ pages: ['agent'] }), 'agent') === null, 'a dock the user opened on Agent stays open there');
  ok(JSON.stringify(dockChoice(b(), 'agent', true)) === '{"pages":["agent"],"away":false}', 'opening it on Agent is remembered');
  ok(JSON.stringify(dockChoice(b({ open: false, pages: ['agent'] }), 'agent', false)) === '{"pages":[],"away":false}', 'closing it on Agent forgets it');
  ok(dockChoice(b({ open: false, away: true }), 'agent', false) === null && dockChoice(b(), 'gantt', true) === null, 'the automatic fold and a schedule screen are not a choice');
  const s = sanitize({ bottom: { away: 1, pages: ['agent', 'gantt', 'nope', 'agent'] } }).bottom;
  ok(s.away === true && JSON.stringify(s.pages) === '["agent"]', 'stored: away is a flag, pages keeps known page screens once');
}

// strings: every key used by the window, in en and id, none empty
const used = [...new Set([...win.matchAll(/\bs\('([a-z_]+)'/g)].map(m => m[1]))];
const dyn = [...CATEGORIES.map(x => 'cat_' + x), ...NAVS.map(x => 'nav_' + x), ...WORKS_WITH.map(x => 'works_' + x), ...SORTS.map(x => 'sort_' + x),
  ...['window', 'command', 'engine', 'pack'].map(x => 'kind_' + x), ...['solvarium', 'company', 'file'].map(x => 'src_' + x), ...MAKERS.map(x => 'by_' + x), ...['overview', 'permissions', 'versions', 'discussion', 'docs'].map(x => 'tab_' + x)];
const miss = [...used.filter(k => !k.endsWith('_')), ...dyn].filter(k => !strings.en['ws.plgstore.' + k] || !strings.id['ws.plgstore.' + k]);
ok(!miss.length, 'every Store string in en and id: missing ' + miss.join(', '));
ok(Object.keys(strings.en).join() === Object.keys(strings.id).join(), 'en and id have the same keys');

// Research add-in: a Coming row with no engine cards (owner 2026-11-09 dropped NSGA-II and DFPA), and no NSGA / DFPA wording anywhere in src
{
  const res = listings({ coming: COMING }).find(e => e.key === 'solvarium.research');
  ok(res && res.name === 'Research' && res.coming === 'soon' && res.maker === 'solvarium' && !res.file, 'Research is listed as Coming soon, by Solvarium, with nothing to install');
  ok(res && Array.isArray(res.engines) && res.engines.length === 0, 'Research: no engine cards (NSGA-II and DFPA dropped)');
  ok(rs.en['ws.research.plug'] && rs.id['ws.research.plug'], 'Research: the plug-in line in en and id');
  const win = read('src/workspace/windows/F171Window.jsx');
  ok(/f171-research/.test(win) && /f171-engine-/.test(win) && /coming_soon/.test(win), 'the Store detail draws the Research engine cards');
  const hits = [], walk = (d) => { for (const f of readdirSync(d, { withFileTypes: true })) { const q = d + f.name; if (f.isDirectory()) walk(q + '/'); else if (/\.(jsx?|md)$/.test(f.name) && !/fonts\.gen/.test(f.name) && /nsga|dfpa|flower pollination/i.test(readFileSync(q, 'utf8'))) hits.push(q); } };
  walk(APP + 'src/');
  ok(hits.length === 0, 'NSGA and DFPA appear nowhere in src: ' + hits.join(', '));
}

console.log(pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
