// Switch and Trigger activities (Spider DPH Switch / Trigger, SCH-010): which links are taken and which activities are cancelled.
// One pure function shared by the Spider minute CPM (network.js), the Spider import (io/spider.js) and the day-grid editor (F61), so the three
// always agree on the same branch decision.
//
//   switch    zero-duration decision with a state Yes | No (f_SwitchState; a formula sets it in the editor). An outgoing link carries a condition
//             (f_LinkCondition) Yes | No | Always: a Yes link is taken when the state is Yes, a No link when it is No, an Always link always.
//   trigger   zero-duration risk event with an occurrence probability (f_TriggerProb, %). Its outgoing links are taken when it occurs; an Always
//             link is always taken. The deterministic schedule treats a trigger as not occurring unless its probability is 100 %; the CPM option
//             "Select most likely schedule" (source.schedmate.mostLikely = { on, rule: 'most_likely' | 'threshold', threshold }) makes it occur when
//             its probability is above 50 % (most likely branch) or at least the threshold (probability threshold). A Monte Carlo iteration
//             forces the outcome per trigger (`forced`).
//   cancelled an activity with at least one incoming link of which none is taken or all come from cancelled activities; it drops out of the
//             schedule, cost and resources (a common successor reached by any taken link is the join and stays).
//
// branchState({ acts: [{ code, dph, state, prob }], links: [{ from, to, cond }], mostLikely, forced }) -> { taken(link), cancelled: Set, states: Map }

import { wasmParityBranchState } from '../../engine/analysisWasmBridge.ts';

export interface MostLikelyRule {
  on?: boolean;
  rule?: 'most_likely' | 'threshold' | string;
  threshold?: number | string;
}

export interface BranchActivity {
  code: string;
  dph?: string;
  state?: string;
  prob?: number | string;
}

export interface BranchLink {
  from: string;
  to: string;
  cond?: string;
}

export interface BranchStateResult {
  taken: (link: BranchLink) => boolean;
  cancelled: Set<string>;
  states: Map<string, 'Yes' | 'No' | 'occurs' | 'not'>;
}

export function triggerOccurs(prob: number | string | null | undefined, ml?: MostLikelyRule | null): boolean {
  const p = Number(prob) || 0;
  if (p >= 100) return true;
  if (!ml || !ml.on) return false;
  return ml.rule === 'threshold' ? p >= (Number(ml.threshold) || 50) : p > 50;
}

export function branchState({ acts, links, mostLikely = null, forced = null }: {
  acts: BranchActivity[];
  links: BranchLink[];
  mostLikely?: MostLikelyRule | null;
  forced?: Record<string, unknown> | null;
}): BranchStateResult {
  const byCode = new Map(acts.map((a) => [a.code, a])), states = new Map<string, 'Yes' | 'No' | 'occurs' | 'not'>();
  const idxOf = new Map(acts.map((a, i) => [a.code, i]));
  const na = acts.length;
  const dphKind = new Uint8Array(na), swNo = new Uint8Array(na), trigProb = new Float64Array(na), forcedSt = new Uint8Array(na);
  for (let i = 0; i < na; i++) {
    const a = acts[i];
    if (a.dph === 'Switch') { dphKind[i] = 1; swNo[i] = String(a.state || 'Yes') === 'No' ? 1 : 0; }
    else if (a.dph === 'Trigger') {
      dphKind[i] = 2; trigProb[i] = Number(a.prob) || 0;
      forcedSt[i] = forced && a.code in forced ? (forced[a.code] ? 2 : 1) : 0;
    }
  }
  const validLinks = links.filter((l) => idxOf.has(l.from) && idxOf.has(l.to));
  const nl = validLinks.length;
  const lFrom = new Uint32Array(nl), lTo = new Uint32Array(nl), lCond = new Uint8Array(nl);
  for (let k = 0; k < nl; k++) {
    const l = validLinks[k];
    lFrom[k] = idxOf.get(l.from)!; lTo[k] = idxOf.get(l.to)!;
    const c = String(l.cond || '');
    lCond[k] = /^always$/i.test(c) ? 1 : /^yes$/i.test(c) ? 2 : /^no$/i.test(c) ? 3 : 0;
  }
  const wBr = wasmParityBranchState(
    dphKind, swNo, trigProb, forcedSt,
    mostLikely && mostLikely.on ? 1 : 0,
    mostLikely && mostLikely.rule === 'threshold' ? 1 : 0,
    Number(mostLikely?.threshold) || 50,
    lFrom, lTo, lCond,
  );
  if (wBr) {
    const stNames: Array<'Yes' | 'No' | 'occurs' | 'not'> = ['Yes', 'No', 'occurs', 'not'];
    const cancelled = new Set<string>();
    for (let i = 0; i < na; i++) {
      if (wBr[i] > 0) states.set(acts[i].code, stNames[wBr[i] - 1]);
      if (wBr[na + i] !== 0) cancelled.add(acts[i].code);
    }
    const taken = (l: BranchLink): boolean => {
      const st = states.get(l.from); if (st == null) return true;
      const cond = String(l.cond || '');
      if (/^always$/i.test(cond)) return true;
      if (byCode.get(l.from)!.dph === 'Trigger') return /^no$/i.test(cond) ? st === 'not' : st === 'occurs';
      return /^yes$/i.test(cond) ? st === 'Yes' : /^no$/i.test(cond) ? st === 'No' : true;
    };
    return { taken, cancelled, states };
  }
  for (const a of acts) {
    if (a.dph === 'Switch') states.set(a.code, String(a.state || 'Yes') === 'No' ? 'No' : 'Yes');
    else if (a.dph === 'Trigger') states.set(a.code, (forced && a.code in forced ? !!forced[a.code] : triggerOccurs(a.prob, mostLikely)) ? 'occurs' : 'not');
  }
  // a link out of a switch without a condition is Always; out of a trigger it is the branch that fires (taken when the event occurs, 'No' when not)
  const taken = (l: BranchLink): boolean => {
    const st = states.get(l.from); if (st == null) return true;
    const cond = String(l.cond || '');
    if (/^always$/i.test(cond)) return true;
    if (byCode.get(l.from)!.dph === 'Trigger') return /^no$/i.test(cond) ? st === 'not' : st === 'occurs';
    return /^yes$/i.test(cond) ? st === 'Yes' : /^no$/i.test(cond) ? st === 'No' : true;
  };
  const into = new Map<string, BranchLink[]>();
  for (const l of links) { if (!byCode.has(l.from) || !byCode.has(l.to)) continue; (into.get(l.to) || into.set(l.to, []).get(l.to)!).push(l); }
  const cancelled = new Set<string>();
  for (let changed = true; changed;) {
    changed = false;
    for (const [code, inc] of into) {
      if (cancelled.has(code) || !inc.length) continue;
      if (inc.every((l) => !taken(l) || cancelled.has(l.from))) { cancelled.add(code); changed = true; }
    }
  }
  return { taken, cancelled, states };
}
// a link schedules when it is taken and neither end is cancelled
export const linkLive = (bs: BranchStateResult, l: BranchLink): boolean => bs.taken(l) && !bs.cancelled.has(l.from) && !bs.cancelled.has(l.to);
