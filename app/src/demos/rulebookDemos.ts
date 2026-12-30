// Registry and dispatcher for the 5 clean-room Rule-Book Demo Projects on the Demos shelf.
// Every project is built deterministically in < 200 ms directly from PR #292's epccRulebook.json / rulebookEngine.ts.

import type { CatalogEntry } from '../projects/store.ts';
import type { RulebookDemoKey } from './rulebookDemoGeometry.ts';
import {
  buildSphereTanksDemo,
  buildMarineJettyDemo,
  buildOffshorePlatformsDemo,
  buildFpuEpccRiskDemo,
  buildSeparatorPipingDeckDemo,
} from './rulebookDemoBuilders.ts';

export const RULEBOOK_DEMO_KEYS: readonly RulebookDemoKey[] = [
  'rb-sphere-tanks',
  'rb-epcc-jetty',
  'rb-offshore-platforms',
  'rb-fpu-epcc-risk',
  'rb-separator-piping-deck',
] as const;

export const RULEBOOK_DEMO_CATALOG: CatalogEntry[] = [
  {
    key: 'rb-sphere-tanks',
    code: 'RB-SPH',
    name: 'Sphere Storage Tanks EPCC',
    shelf: 'demos',
    industry: 'EPCC · Rule Book · 4D',
    desc: '3 sphere tanks (SP-101A/B/C) + Common Area, L1-L6 WBS preserved, WELD_CRW 14 m2/day/crew across 2 shared crews, sphere shell rule of credit (10/40/30/5/15), MTO quantities & 100% 3D/4D reconciliation.',
    rulebook: 'rb-sphere-tanks',
    location: 'Rule Book Demo',
  },
  {
    key: 'rb-epcc-jetty',
    code: 'RB-JET',
    name: 'EPCC Marine Jetty',
    shelf: 'demos',
    industry: 'Marine · Rule Book · 4D',
    desc: 'L1-L8 WBS (CTJ.*), Axes 19-24 piling driven by PILE_SPD (2 piles/day, 5 piles -> 3 d), 14-person marine piling spread, 12 h/d JET_SITE calendar, IFA->IFC engineering & 160 d crane/unloader cycle.',
    rulebook: 'rb-epcc-jetty',
    location: 'Rule Book Demo',
  },
  {
    key: 'rb-offshore-platforms',
    code: 'RB-PLT',
    name: 'Offshore Platforms & Bridge',
    shelf: 'demos',
    industry: 'Offshore · Rule Book · 4D',
    desc: 'Platform X (5 decks) + Platform Y + 45 m Bridge (PXY.*), deck-by-deck yard construction, Platform Y lift FS +3 d after Platform X, Bridge closure & system-by-system offshore commissioning.',
    rulebook: 'rb-offshore-platforms',
    location: 'Rule Book Demo',
  },
  {
    key: 'rb-fpu-epcc-risk',
    code: 'RB-FPU',
    name: 'FPU EPCC + Monte Carlo Risk',
    shelf: 'demos',
    industry: 'Offshore · Rule Book · Risk & 4D',
    desc: 'Hull + 4 parallel topside modules (UT, PR, CO, PL) converging at KM-0070, all 13 key milestones (KM-0010..KM-0130), and Rule Book Monte Carlo Risk Template (8 triangular ranges + 4 discrete risk events) pre-loaded.',
    rulebook: 'rb-fpu-epcc-risk',
    location: 'Rule Book Demo',
  },
  {
    key: 'rb-separator-piping-deck',
    code: 'RB-SPD',
    name: 'Separator & Piping Deck Sequence',
    shelf: 'demos',
    industry: 'Offshore · Rule Book · 4D',
    desc: 'Short offshore deck sequence from Rule Book fragnets: spool fabrication (SF-01..07), separator lift before deck closure (SI-01..07), pig traps & flare vessel (PT-01..07), and commissioning (SC-01..04).',
    rulebook: 'rb-separator-piping-deck',
    location: 'Rule Book Demo',
  },
];

export function buildRulebookDemo(key: RulebookDemoKey | string, E: any): Record<string, any> {
  switch (key) {
    case 'rb-sphere-tanks':
      return buildSphereTanksDemo(E);
    case 'rb-epcc-jetty':
      return buildMarineJettyDemo(E);
    case 'rb-offshore-platforms':
      return buildOffshorePlatformsDemo(E);
    case 'rb-fpu-epcc-risk':
      return buildFpuEpccRiskDemo(E);
    case 'rb-separator-piping-deck':
      return buildSeparatorPipingDeckDemo(E);
    default:
      throw new Error(`Unknown Rule-Book demo key: ${key}`);
  }
}

export function rulebookDemoRiskOverrides(project: Record<string, any>): {
  inputs: Record<string, any>;
  risks: Array<Record<string, any>>;
} | null {
  const f66 = project?.ext?.F66;
  if (!f66 || f66.base !== 'manual' || !f66.inputs || !Object.keys(f66.inputs).length) return null;
  const risks = (Array.isArray(f66.events) ? f66.events : []).map((ev: Record<string, any>) => ({
    id: String(ev.id || 'RISK'),
    title: String(ev.name || ev.id || 'Risk event'),
    acts: Array.isArray(ev.acts) ? ev.acts : [],
    prob: Number(ev.prob) || 25,
    postProb: Number(ev.postProb) || Math.max(10, Math.round((Number(ev.prob) || 25) * 0.5)),
    o: Number(ev.o) || 5,
    ml: Number(ev.ml) || 10,
    p: Number(ev.p) || 20,
    cost: Number(ev.cost) || 0,
    mitigationCost: 0,
    category: 'Duration',
    owner: 'EPCC Risk Lead',
    due: '—',
    mitigation: 'Rule Book mitigation allowance',
    source: 'rulebook',
    status: 'accepted',
  }));
  return { inputs: f66.inputs, risks };
}
