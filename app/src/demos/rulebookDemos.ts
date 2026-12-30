// Registry and dispatcher for the 5 clean-room Rule-Book Demo Projects on the Demos shelf.
// Every project is built deterministically in < 200 ms directly from PR #292's epccRulebook.json / rulebookEngine.ts.

import type { RulebookDemoKey } from './rulebookDemoGeometry.ts';
import {
  buildSphereTanksDemo,
  buildMarineJettyDemo,
  buildOffshorePlatformsDemo,
  buildFpuEpccRiskDemo,
  buildSeparatorPipingDeckDemo,
} from './rulebookDemoBuilders.ts';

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
  if (project.ext.F187?.rulebookModel === 'rb-fpu-epcc-risk') {
    risks.push({
      id: 'FPU-RISK-05',
      title: 'Hull design review identifies late changes',
      acts: ['FPU-E-HL'],
      prob: 30,
      postProb: 15,
      o: 2,
      ml: 6,
      p: 12,
      cost: 0,
      mitigationCost: 0,
      category: 'Schedule logic',
      owner: 'Hull engineering lead',
      due: '—',
      mitigation: 'Review design changes before releasing the steel order',
      source: 'demo',
      status: 'proposed',
    });
  }
  return { inputs: f66.inputs, risks };
}
