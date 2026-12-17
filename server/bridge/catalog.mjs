// Feature and UI surface catalog (BRG-18 / BRG-19): read-only MCP tools over docs/registry/features.json + surface.json,
// plus the workspace shell atlas (rail, menus, ribbon, left/right/bottom panels, docks) from shellMap.mjs.
// Same feature sources as app/scripts/feature-map.mjs. Region ids follow how the surface crawl labels paths.
// Other apps (Clausarium, connectors) query this instead of scraping the UI.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, BRIDGE_VERSION, fail } from './core.mjs';
import { obj, out, str, int, ann } from './tools.mjs';
import { shellSummary, shellSection, resetShellAtlas } from './shellMap.mjs';

export const REGIONS = Object.freeze([
  'menu_ribbon', 'left_panel', 'right_panel', 'bottom_panel', 'screen', 'window', 'context_menu', 'switcher', 'other',
]);

export const OPENXER_COVERAGE_DOMAINS = Object.freeze({
  activities: ['solv.activity.add', 'solv.activity.set', 'solv.activity.delete', 'solv.activity.dissolve'],
  relationships: ['solv.relationship.add', 'solv.relationship.set', 'solv.relationship.delete'],
  assignments: ['solv.assignment.add', 'solv.assignment.set', 'solv.assignment.remove'],
  steps: ['solv.step.add', 'solv.step.set', 'solv.step.delete', 'solv.steptemplate.add', 'solv.steptemplate.apply'],
  progress: ['solv.progress.update', 'solv.progress.applyactuals'],
  metadata: ['solv.code.set', 'solv.notebook.set', 'solv.udf.set', 'solv.feedback.set'],
  expenses: ['solv.expense.add', 'solv.expense.set', 'solv.expense.delete'],
  risks: ['solv.risk.add', 'solv.risk.set', 'solv.risk.delete', 'solv.risk.assign', 'solv.risk.unassign'],
  documents: ['solv.document.add', 'solv.document.set', 'solv.document.delete', 'solv.document.link', 'solv.document.unlink'],
  wbs: ['solv.wbs.add', 'solv.wbs.set', 'solv.wbs.shift', 'solv.wbs.rename', 'solv.wbs.ev.set', 'solv.wbs.notebook.set'],
  projectRegisters: ['solv.project.set', 'solv.funding.add', 'solv.funding.set', 'solv.funding.delete', 'solv.issue.add', 'solv.issue.set', 'solv.issue.delete', 'solv.threshold.add', 'solv.threshold.set', 'solv.threshold.delete', 'solv.threshold.monitor'],
  baselines: ['solv.baseline.list', 'solv.baseline.assign', 'solv.baseline.update', 'solv.baseline.add', 'solv.baseline.convert', 'solv.baseline.copy', 'solv.baseline.delete', 'solv.baseline.restore', 'solv.baseline.revert'],
  calendars: ['solv.calendar.day', 'solv.calendar.weekday', 'solv.calendar.add', 'solv.calendar.copy', 'solv.calendar.rename', 'solv.calendar.convert', 'solv.calendar.delete', 'solv.calendar.set'],
  resourcesAndRates: ['solv.resource.add', 'solv.resource.set', 'solv.resource.delete', 'solv.resource.merge', 'solv.resource.limit', 'solv.rate.set'],
  accountsAndPeriods: ['solv.account.add', 'solv.account.set', 'solv.account.delete', 'solv.period.delete'],
  globalChangeAndBatch: ['solv.globalchange.run', 'solv.changes.apply'],
  analysisAndExport: ['solv.costs.recalculate', 'solv.estimate.topdown', 'solv.paths.compute', 'solv.lookahead.get', 'solv.export.scurve', 'solv.export.earnedhours', 'solv.export.xlsx', 'solv.import.xlsx', 'solv.export.pdf', 'solv.export.slv'],
  playbooks: ['solv.playbook.list', 'solv.playbook.get'],
});

const REGION_OF = [
  [/^File\b/, 'menu_ribbon'],
  [/^All toolbars\b/, 'menu_ribbon'],
  [/^tab hdr-group-/, 'menu_ribbon'],
  [/^right-click ribbon\b/, 'menu_ribbon'],
  [/^dock nav-tab-/, 'left_panel'],
  [/^dock insp-tab-/, 'right_panel'],
  [/^dock bp-tab-/, 'bottom_panel'],
  [/^screen /, 'screen'],
  [/^window /, 'window'],
  [/^right-click /, 'context_menu'],
  [/^switcher\b/, 'switcher'],
];

export function regionOf(path) {
  const p = String(path || '');
  for (const [re, id] of REGION_OF) if (re.test(p)) return id;
  return 'other';
}

function loadJson(rel) {
  return JSON.parse(readFileSync(join(REPO, ...rel.split('/')), 'utf8'));
}

function featureHits(rec, controls) {
  const id = rec.id || rec.windowId || '';
  if (!id) return [];
  const hits = [];
  for (const c of controls) {
    const path = c.path;
    if (path.includes('window ' + id) || path.includes(id)) hits.push(c.id);
    if (hits.length >= 8) break;
  }
  return hits;
}

function buildIndex() {
  const featuresDoc = loadJson('docs/registry/features.json');
  const surfaceDoc = loadJson('docs/registry/surface.json');
  const controls = Object.entries(surfaceDoc.controls || {}).map(([id, path]) => ({
    id, path: String(path), region: regionOf(path),
  }));
  const byRegion = Object.fromEntries(REGIONS.map(r => [r, 0]));
  for (const c of controls) byRegion[c.region] = (byRegion[c.region] || 0) + 1;

  const controlById = new Map(controls.map(c => [c.id, c]));
  const features = (featuresDoc.records || []).map(rec => {
    const controlIds = featureHits(rec, controls);
    return {
      id: rec.id || rec.windowId || '',
      kind: rec.kind || null,
      title: rec.title || '',
      area: rec.area || null,
      status: rec.status || null,
      windowId: rec.windowId || null,
      code: Array.isArray(rec.code) ? rec.code : [],
      tests: Array.isArray(rec.tests) ? rec.tests.filter(Boolean) : [],
      spider_ref: rec.spider_ref ?? null,
      prd: Array.isArray(rec.prd) ? rec.prd : [],
      controlIds,
      reach: controlIds.map(cid => {
        const c = controlById.get(cid);
        return c ? c.id + ' (' + c.path + ')' : cid;
      }),
    };
  });

  const byId = new Map(features.map(f => [f.id, f]));
  const shell = shellSummary();

  const statusCounts = {};
  const kindCounts = {};
  const areaCounts = {};
  let withSurface = 0, withProof = 0;
  for (const f of features) {
    statusCounts[f.status || 'unknown'] = (statusCounts[f.status || 'unknown'] || 0) + 1;
    kindCounts[f.kind || 'unknown'] = (kindCounts[f.kind || 'unknown'] || 0) + 1;
    if (f.area) areaCounts[f.area] = (areaCounts[f.area] || 0) + 1;
    if (f.controlIds.length) withSurface++;
    if (f.tests.length) withProof++;
  }

  return {
    generated: featuresDoc.generated || null,
    features, byId, controls, controlById, byRegion,
    shell, statusCounts, kindCounts, areaCounts, withSurface, withProof,
    removed: Object.keys(surfaceDoc.removed || {}).length,
    offCrawl: Object.keys(surfaceDoc.offCrawl || {}).length,
  };
}

let INDEX = null;
export const catalogIndex = () => (INDEX ||= buildIndex());
export const resetCatalogIndex = () => { INDEX = null; resetShellAtlas(); };

const FEATURE_OUT = out({
  id: str('feature id'), kind: { type: ['string', 'null'] }, title: str('title'), area: { type: ['string', 'null'] },
  status: { type: ['string', 'null'] }, windowId: { type: ['string', 'null'] },
  code: arrStr('repo-relative source files'), tests: arrStr('npm script names that prove it'),
  spider_ref: { type: ['string', 'null'] }, prd: arrStr('requirement ids'),
  controlIds: arrStr('surface control testids'), reach: arrStr('how you reach it in the UI'),
}, ['id', 'title']);

function arrStr(description) {
  return { type: 'array', items: { type: 'string' }, description };
}

const CONTROL_OUT = out({
  id: str('data-testid'), path: str('crawl path'), region: str('UI region id'),
}, ['id', 'path', 'region']);

function page(items, limit, offset) {
  const total = items.length;
  const slice = items.slice(offset, offset + limit);
  return { total, offset, limit, truncated: Math.max(0, total - offset - slice.length), items: slice };
}

function matchQ(hay, q) {
  return !q || String(hay || '').toLowerCase().includes(q);
}

export const catalogTools = [
  {
    name: 'solv.catalog.summary', since: '1.5.0', title: 'Feature and UI catalog summary', annotations: ann.RO,
    description: 'Counts from the Solvarium feature registry and UI surface map: features by status/kind/area, controls by shell region (menu/ribbon, left/right/bottom panels, screens, windows), and how many features have a surface path or a proof suite. Read-only product knowledge for other apps and monitoring.',
    input: obj({}),
    output: out({
      bridgeVersion: str('bridge version that ships this catalog'),
      features: int('feature records'), controls: int('surface controls'),
      withSurface: int('features with at least one surface control'), withProof: int('features that name a test script'),
      byStatus: { type: 'object' }, byKind: { type: 'object' }, byArea: { type: 'object' }, byRegion: { type: 'object' },
      removed: int('controls moved to removed'), offCrawl: int('controls skipped by the crawl'),
      generated: { type: ['string', 'null'] },
    }, ['features', 'controls', 'byRegion']),
    run() {
      const ix = catalogIndex();
      return {
        bridgeVersion: BRIDGE_VERSION,
        features: ix.features.length, controls: ix.controls.length,
        withSurface: ix.withSurface, withProof: ix.withProof,
        byStatus: ix.statusCounts, byKind: ix.kindCounts, byArea: ix.areaCounts, byRegion: ix.byRegion,
        removed: ix.removed, offCrawl: ix.offCrawl, generated: ix.generated,
      };
    },
  },
  {
    name: 'solv.catalog.regions', since: '1.5.0', title: 'UI regions and shell layout', annotations: ann.RO,
    description: 'UI regions (menu_ribbon, left_panel, right_panel, bottom_panel, screen, window, context_menu, switcher, other) with control counts, plus the static shell layout: header groups, main/lab tabs, left/right/bottom panel tab lists and defaults. For apps that rebuild or mirror Solvarium chrome (for example Clausarium).',
    input: obj({}),
    output: out({
      regions: { type: 'array', items: out({ id: str('region id'), controls: int('control count'), samples: arrStr('sample control id (path)') }, ['id', 'controls']) },
      shell: { type: 'object' },
    }, ['regions', 'shell']),
    run() {
      const ix = catalogIndex();
      const regions = REGIONS.map(id => {
        const list = ix.controls.filter(c => c.region === id);
        return {
          id, controls: list.length,
          samples: list.slice(0, 5).map(c => c.id + ' (' + c.path + ')'),
        };
      });
      return { regions, shell: ix.shell };
    },
  },
  {
    name: 'solv.catalog.shell', since: '1.6.0', title: 'Workspace shell atlas', annotations: ann.RO,
    description: 'Solvarium workspace chrome + UX for copying into another app: left rail/nav, top header/ribbon/menus, right inspector, bottom dock, dock zones, navigation flows, every feature with how-to-open paths, and style tokens. Sections: summary | chrome | menu | ribbon | panels | docks | ux | navigation | features | style | full. Playbook: docs/reference/solvarium-latest/COPY-PLAYBOOK.md.',
    input: obj({
      section: {
        type: 'string',
        enum: ['summary', 'chrome', 'menu', 'ribbon', 'panels', 'docks', 'ux', 'navigation', 'features', 'style', 'full'],
        default: 'summary',
        description: 'Which slice of the shell atlas to return',
      },
    }),
    output: out({
      section: str('requested section'),
      atlas: { type: 'object', description: 'Shell atlas slice (shape depends on section)' },
    }, ['section', 'atlas']),
    run(a) {
      const section = a.section || 'summary';
      return { section, atlas: shellSection(section) };
    },
  },
  {
    name: 'solv.catalog.search', since: '1.5.0', title: 'Search features and controls', annotations: ann.RO,
    description: 'Search the feature registry and/or surface controls. Filter by free text (id, title, area, path), UI region, feature area, status or kind. Returns a page of matching features and controls.',
    input: obj({
      q: str('Free text over feature id/title/area and control id/path', { maxLength: 200 }),
      region: { type: 'string', enum: [...REGIONS], description: 'Only controls (and features that reach them) in this region' },
      area: str('Feature area (plan, resources, ...)', { maxLength: 64 }),
      status: { type: 'string', enum: ['done', 'partial', 'missing', 'planned'], description: 'Feature status' },
      kind: { type: 'string', enum: ['window', 'help-topic'], description: 'Feature kind' },
      what: { type: 'string', enum: ['features', 'controls', 'both'], default: 'both', description: 'Which lists to return' },
      limit: int('Page size', { minimum: 1, maximum: 200, default: 40 }),
      offset: int('Skip this many matches', { minimum: 0, default: 0 }),
    }),
    output: out({
      features: out({ total: int('match count'), offset: int('offset'), limit: int('limit'), truncated: int('left out'), items: { type: 'array', items: FEATURE_OUT } }, ['total', 'items']),
      controls: out({ total: int('match count'), offset: int('offset'), limit: int('limit'), truncated: int('left out'), items: { type: 'array', items: CONTROL_OUT } }, ['total', 'items']),
    }, ['features', 'controls']),
    run(a) {
      const ix = catalogIndex();
      const q = (a.q || '').trim().toLowerCase();
      const what = a.what || 'both';
      let features = [];
      let controls = [];
      if (what !== 'controls') {
        features = ix.features.filter(f => {
          if (a.area && f.area !== a.area) return false;
          if (a.status && f.status !== a.status) return false;
          if (a.kind && f.kind !== a.kind) return false;
          if (a.region) {
            const hit = f.controlIds.some(cid => (ix.controlById.get(cid) || {}).region === a.region);
            if (!hit) return false;
          }
          if (!q) return true;
          return matchQ(f.id, q) || matchQ(f.title, q) || matchQ(f.area, q) || matchQ(f.windowId, q)
            || f.reach.some(r => matchQ(r, q)) || f.tests.some(t => matchQ(t, q));
        });
      }
      if (what !== 'features') {
        controls = ix.controls.filter(c => {
          if (a.region && c.region !== a.region) return false;
          if (!q) return !a.area && !a.status && !a.kind;
          return matchQ(c.id, q) || matchQ(c.path, q);
        });
      }
      return {
        features: page(features, a.limit, a.offset),
        controls: page(controls, a.limit, a.offset),
      };
    },
  },
  {
    name: 'solv.catalog.get', since: '1.5.0', title: 'Get one feature or control', annotations: ann.RO,
    description: 'Look up one feature id (F01, HT-40, ...) or one surface control testid. Returns the feature with its reach paths and proof suites, and/or the control with its region.',
    input: obj({ id: str('Feature id or control data-testid', { minLength: 1, maxLength: 200 }) }, ['id']),
    output: out({
      id: str('requested id'),
      feature: { oneOf: [FEATURE_OUT, { type: 'null' }] },
      control: { oneOf: [CONTROL_OUT, { type: 'null' }] },
    }, ['id']),
    run(a) {
      const ix = catalogIndex();
      const feature = ix.byId.get(a.id) || null;
      const control = ix.controlById.get(a.id) || null;
      if (!feature && !control) fail('not_found', 'no feature or control ' + a.id);
      return { id: a.id, feature, control };
    },
  },
];
