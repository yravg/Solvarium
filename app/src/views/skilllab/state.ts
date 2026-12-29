// Glue of the Skill Lab pages: the lab document in localStorage (agent/skillLab.js), the demo project, the connected chat models and the
// model pipeline used for a "Two models" eval (the same path as the Accuracy benchmark's pipeline: model tool args, normalizeArgs, then
// resolveEditIntent; a reply with no tool call falls back to the rule path). The model never edits: the result is scored, never applied.
import { useCallback, useMemo, useRef, useState } from 'react';
import * as E from '../../engine/engine.js';
import * as Agent from '../../agent/agent.ts';
import { loadLab, saveLab } from '../../agent/skillLab.ts';
import { rulesRoute } from '../../agent/skillEval.ts';
import { buildGrounding, normalizeArgs, providerFor, providerReady, readModelConfig, isDecisionProvider, PROVIDER_PRESETS } from '../../agent/models.js';
import { lsStore } from './kit.tsx';
import { bestEffort } from '../../util/safe.ts';

export type TranslateFn = (key: string, vars?: Record<string, unknown>) => string;
export type OnOpenPage = (page: string, detail?: Record<string, unknown>) => void;

export interface LabProject {
  name?: string;
  activities?: Array<{ id?: string; wbs?: string; [k: string]: unknown }>;
  [k: string]: unknown;
}

export interface LabModelPreset {
  id: string;
  name: string;
  kind?: string;
  model?: string;
  needsKey?: boolean;
  keySet?: boolean;
  keyHint?: string;
  [k: string]: unknown;
}

export interface LabModelStore {
  chat: (
    providerId: string,
    model: string | undefined,
    system: string,
    messages: Array<{ role: string; content: string }>,
  ) => Promise<{ toolArgs?: Record<string, unknown> | null; [k: string]: unknown }>;
}

export interface LabAppRef {
  modelStore?: LabModelStore | null;
  modelPresets?: () => LabModelPreset[];
  agentModelSet?: (patch: Record<string, unknown>) => void;
  state?: {
    agent?: {
      model?: Record<string, unknown>;
      modelMode?: string | null;
      aiUsage?: Record<string, unknown> | null;
      modelTests?: Record<string, { ok?: boolean; [k: string]: unknown }>;
      msgs?: unknown[];
      [k: string]: unknown;
    };
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface LabApi {
  t?: (key: string, vars?: Record<string, unknown>) => string;
  project?: () => LabProject | null;
  role?: () => string;
  app?: LabAppRef | null;
}

export interface LabDoc {
  skills?: Record<string, unknown>;
  runs: Array<{
    id: string;
    at: number;
    skill: string;
    name: string;
    version: number | null;
    examples: number;
    pass: number | null;
    total: number | null;
    credits: number;
  }>;
  settings: {
    useChats: boolean;
    shareOrg: boolean;
    retentionMonths: number;
    jev: boolean;
    shareText: boolean;
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export type LabUpdater = (fn: (doc: LabDoc) => LabDoc) => Error | null;
export type LabStateTuple = readonly [LabDoc, LabUpdater];

export interface ChatModelSummary {
  id: string;
  name: string;
  model?: string;
}

export interface ModelRouteResult {
  route: string;
  kind?: string;
  value?: unknown;
  ids?: string[];
  summary?: string;
  steps?: unknown[];
  [k: string]: unknown;
}

/** The lab document and a writer: update(fn) applies fn(doc) → doc at once, saves, re-renders and returns null; a throw in fn is
 * returned (nothing changes). Synchronous, so a caller can read what fn produced right after. */
export function useLab(): LabStateTuple {
  const [doc, setDoc] = useState<LabDoc>(() => loadLab(lsStore()) as LabDoc);
  const ref = useRef<LabDoc>(doc);
  const update = useCallback<LabUpdater>((fn) => {
    let n: LabDoc;
    try { n = fn(ref.current); } catch (e) { return e instanceof Error ? e : new Error(String(e)); }
    ref.current = n; saveLab(lsStore(), n); setDoc(n);
    return null;
  }, []);
  return [doc, update];
}

let demo: LabProject | null = null;
/** The Riverside Depot demo (built once). */
export const demoProject = (): LabProject => demo || (demo = E.buildConstruction() as LabProject);

/** Projects a Try or eval may use: the demo, and the open project when there is one. */
export function sampleProjects(api?: LabApi | null): Array<[string, LabProject]> {
  let open: LabProject | null = null;
  try { open = api && api.project ? api.project() : null; } catch { open = null; }
  return [['demo', demoProject()], ...(open && open.activities && open.activities.length ? [['open', open] as [string, LabProject]] : [])];
}

export const wbsOf = (p: LabProject | null | undefined): string[] => [
  ...new Set(((p && p.activities) || []).map(a => a.wbs).filter((w): w is string => Boolean(w))),
];

/** Chat models that are connected (a decision model cannot chat). Offline or no app: []. */
export function chatModels(api?: LabApi | null): ChatModelSummary[] {
  try {
    const app = api && api.app, cfg = (app && app.state && app.state.agent && app.state.agent.model) || readModelConfig({ getItem: () => null });
    const presets: LabModelPreset[] = app && app.modelPresets ? app.modelPresets() : (PROVIDER_PRESETS as LabModelPreset[]);
    return presets
      .filter(x => !isDecisionProvider(x))
      .map(x => providerFor(cfg, x.id) as LabModelPreset)
      .filter(p => Boolean(providerReady(p)))
      .map(p => ({ id: p.id, name: p.name, model: p.model }));
  } catch { return []; }
}

/** answer(text) for runSkillEval through a connected model's pipeline; null when the app cannot reach a model store. */
export function modelAnswer(
  api: LabApi | null | undefined,
  providerId: string,
  project: LabProject,
): ((text: string) => Promise<ModelRouteResult>) | null {
  const app = api && api.app;
  if (!app || !app.modelStore) return null;
  const store = app.modelStore;
  const cfg = (app.state && app.state.agent && app.state.agent.model) || readModelConfig({ getItem: () => null });
  const prov = providerFor(cfg, providerId) as LabModelPreset;
  const cpm = E.solveCPM(project);
  return async (text: string): Promise<ModelRouteResult> => {
    const g = buildGrounding({ project, message: text, projectCode: 'CONSTRUCTION', cpm });
    const out = await store.chat(prov.id, prov.model, g.system, [{ role: 'user', content: text }]);
    if (!out || !out.toolArgs) return rulesRoute(project, text) as ModelRouteResult;
    const n = normalizeArgs(project, out.toolArgs, text);
    const r = Agent.resolveEditIntent(project, text, n.filter, n) as {
      ok?: boolean;
      kind?: string;
      value?: unknown;
      proposal?: { edits: Array<{ activityId: string }>; summary?: string };
    } | null;
    if (!r || r.kind === 'unknown' || !r.ok || !r.proposal) return rulesRoute(project, text) as ModelRouteResult;
    return {
      route: 'edit',
      kind: r.kind,
      value: r.value,
      ids: [...new Set(r.proposal.edits.map(e => e.activityId))].sort(),
      summary: r.proposal.summary || r.kind,
      steps: [],
    };
  };
}

/** Opens another Settings page: the mounting Settings page passes onOpen(page, detail); without it a window event carries the request. */
export function openPage(onOpen: OnOpenPage | null | undefined, page: string, detail: Record<string, unknown> = {}): unknown {
  if (typeof onOpen === 'function') return onOpen(page, detail);
  try { globalThis.dispatchEvent(new CustomEvent('solv:settings-open', { detail: { page, ...detail } })); } catch (e) { bestEffort('no window (tests)')(e); }
  return undefined;
}

export const useT = (api: LabApi | null | undefined, area: string): TranslateFn =>
  useMemo(() => (k: string, v?: Record<string, unknown>) => (api && api.t ? api.t('ws.' + area + '.' + k, v) : k), [api, area]);
