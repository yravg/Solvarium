import { riskState } from '../risk/runState.ts';
import { projectRevisions } from '../forensics/revisions.ts';
import type { PrintProject, PrintRiskOverride, PrintScenarioCard } from './context.ts';

export interface PrintCutoffEntry {
  id: string;
  cutoff_date: string;
  ver: number;
}

export interface PrintSourcesApp {
  project?: PrintProject;
  projApi?: unknown;
  projActive?: () => { project?: { cutoffs?: PrintCutoffEntry[]; [key: string]: unknown }; cutoff?: PrintCutoffEntry } | null;
  renderVals: () => unknown;
  analysisCtx: (vals: unknown) => { project?: PrintProject; [key: string]: unknown };
}

export interface PrintSourcesInput {
  app?: PrintSourcesApp;
  project?: PrintProject;
  cards?: PrintScenarioCard[];
  startISO?: string;
  start?: string;
  [key: string]: unknown;
}

export interface PrintHistoryResult {
  revisions: unknown[];
  omitted?: number;
}

export interface PrintSourcesResult extends Omit<PrintSourcesInput, 'app'> {
  loadHistory?: () => Promise<PrintHistoryResult>;
  riskFor?: () => PrintRiskOverride | undefined;
}

export function printSources(source: PrintSourcesInput): PrintSourcesResult {
  const { app, ...data } = source;
  const project = data.project || data.cards?.[0]?.project;
  if (!app || !project || app.project !== project) return data;
  const active = app.projActive?.(), startDate = data.startISO || data.start;
  let history: Promise<PrintHistoryResult> | undefined;
  const loadHistory = (): Promise<PrintHistoryResult> => {
    if (!active?.project?.cutoffs?.length || !app.projApi || !active.cutoff) return Promise.resolve({ revisions: [] });
    if (!history) {
      const curCut = active.cutoff;
      const cuts = active.project.cutoffs
        .filter(c => c.cutoff_date < curCut.cutoff_date || (c.cutoff_date === curCut.cutoff_date && c.ver <= curCut.ver))
        .sort((a, b) => a.cutoff_date.localeCompare(b.cutoff_date) || a.ver - b.ver);
      history = projectRevisions(
        app.projApi as Parameters<typeof projectRevisions>[0],
        { ...active.project, cutoffs: cuts.slice(-24) } as Parameters<typeof projectRevisions>[1],
        curCut.id,
        { project, startDate } as Parameters<typeof projectRevisions>[3],
        startDate || '',
      ).then(({ revs }) => {
        const revisions = revs.filter(r => !(r as { tia?: unknown }).tia);
        return { revisions, omitted: cuts.length - revisions.length };
      });
    }
    return history;
  };
  const riskFor = (): PrintRiskOverride | undefined => {
    if (app.project !== project || app.projActive?.()?.cutoff?.id !== active?.cutoff?.id) throw Error('Reopen Print Studio for the active project version.');
    const ctx = app.analysisCtx(app.renderVals());
    if (ctx.project !== project) return undefined;
    const { inputs, register, groups } = riskState(ctx) as { inputs?: Record<string, Record<string, unknown>>; register?: Array<Record<string, unknown>>; groups?: unknown[] };
    return { inputs: Object.keys(inputs || {}).length ? inputs : undefined, register: register?.length ? register : undefined, groups: groups?.length ? groups : undefined };
  };
  return { ...data, loadHistory, riskFor };
}
