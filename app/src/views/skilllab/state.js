// Glue of the Skill Lab pages: the lab document in localStorage (agent/skillLab.js), the demo project, the connected chat models and the
// model pipeline used for a "Two models" eval (the same path as the Accuracy benchmark's pipeline: model tool args, normalizeArgs, then
// resolveEditIntent; a reply with no tool call falls back to the rule path). The model never edits: the result is scored, never applied.
import { useCallback, useMemo, useRef, useState } from 'react';
import * as E from '../../engine/engine.js';
import * as Agent from '../../agent/agent.js';
import { loadLab, saveLab } from '../../agent/skillLab.js';
import { rulesRoute } from '../../agent/skillEval.js';
import { buildGrounding, normalizeArgs, providerFor, providerReady, readModelConfig, isDecisionProvider, PROVIDER_PRESETS } from '../../agent/models.js';
import { lsStore } from './kit.jsx';
import { bestEffort } from '../../util/safe.js';

/** The lab document and a writer: update(fn) applies fn(doc) → doc at once, saves, re-renders and returns null; a throw in fn is
 * returned (nothing changes). Synchronous, so a caller can read what fn produced right after. */
export function useLab() {
  const [doc, setDoc] = useState(() => loadLab(lsStore()));
  const ref = useRef(doc);
  const update = useCallback((fn) => {
    let n;
    try { n = fn(ref.current); } catch (e) { return e; }
    ref.current = n; saveLab(lsStore(), n); setDoc(n);
    return null;
  }, []);
  return [doc, update];
}

let demo = null;
/** The Riverside Depot demo (built once). */
export const demoProject = () => demo || (demo = E.buildConstruction());
/** Projects a Try or eval may use: the demo, and the open project when there is one. */
export function sampleProjects(api) {
  let open = null;
  try { open = api && api.project ? api.project() : null; } catch { open = null; }
  return [['demo', demoProject()], ...(open && open.activities && open.activities.length ? [['open', open]] : [])];
}
export const wbsOf = (p) => [...new Set(((p && p.activities) || []).map(a => a.wbs).filter(Boolean))];

/** Chat models that are connected (a decision model cannot chat). Offline or no app: []. */
export function chatModels(api) {
  try {
    const app = api && api.app, cfg = (app && app.state && app.state.agent && app.state.agent.model) || readModelConfig({ getItem: () => null });
    const presets = app && app.modelPresets ? app.modelPresets() : PROVIDER_PRESETS;
    return presets.filter(x => !isDecisionProvider(x)).map(x => providerFor(cfg, x.id)).filter(providerReady).map(p => ({ id: p.id, name: p.name, model: p.model }));
  } catch { return []; }
}

/** answer(text) for runSkillEval through a connected model's pipeline; null when the app cannot reach a model store. */
export function modelAnswer(api, providerId, project) {
  const app = api && api.app;
  if (!app || !app.modelStore) return null;
  const cfg = (app.state && app.state.agent && app.state.agent.model) || readModelConfig({ getItem: () => null });
  const prov = providerFor(cfg, providerId);
  const cpm = E.solveCPM(project);
  return async (text) => {
    const g = buildGrounding({ project, message: text, projectCode: 'CONSTRUCTION', cpm });
    const out = await app.modelStore.chat(prov.id, prov.model, g.system, [{ role: 'user', content: text }]);
    if (!out || !out.toolArgs) return rulesRoute(project, text);
    const n = normalizeArgs(project, out.toolArgs, text);
    const r = Agent.resolveEditIntent(project, text, n.filter, n);
    if (!r || r.kind === 'unknown' || !r.ok) return rulesRoute(project, text);
    return { route: 'edit', kind: r.kind, value: r.value, ids: [...new Set(r.proposal.edits.map(e => e.activityId))].sort(), summary: r.proposal.summary || r.kind, steps: [] };
  };
}

/** Opens another Settings page: the mounting Settings page passes onOpen(page, detail); without it a window event carries the request. */
export function openPage(onOpen, page, detail = {}) {
  if (typeof onOpen === 'function') return onOpen(page, detail);
  try { globalThis.dispatchEvent(new CustomEvent('solv:settings-open', { detail: { page, ...detail } })); } catch (e) { bestEffort('no window (tests)')(e); }
  return undefined;
}

export const useT = (api, area) => useMemo(() => (k, v) => (api && api.t ? api.t('ws.' + area + '.' + k, v) : k), [api, area]);
