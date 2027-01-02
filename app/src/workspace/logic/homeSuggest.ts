// Home suggestions (owner feedback 2026-11-09): beside the Home chat, a short list of what to do with the schedule that was dropped (waiting in
// the import check) or is open: questions for Skedy and the analysis screens (Assure = the Acumen Fuse / DCMA side, Risk = Acumen Risk,
// Forensics, Time–Cost), picked from the file type and what the schedule holds. Pure: no React, no DOM, no storage.
//
// Contract
//   facts(project, kind) -> { kind, activities, links, resources, costed, p6 }   kind: 'XER' | 'XML' | 'XLSX' | … (import kinds) or null;
//       p6 = kind is XER or XML (a P6 / MS Project file: the parity check applies); costed = a day cost, a
//       late penalty or a resource rate (engine computeCosts), so the crash curve has money in it
//   suggest(f) -> { ask: [item], open: [item] }   item = { id, label, why, act }   label / why are ws.home.sg_* keys;
//       act = { ask: '<question>' } (sent from the composer) | { tab, sub } (an analysis screen)
//   With no activities both lists are empty (nothing to analyse yet).
// Refusals: nothing throws; missing input gives empty lists.

export interface HomeSuggestFacts {
  kind: string | null;
  activities: number;
  links: number;
  resources: number;
  costed: boolean;
  p6: boolean;
}

export type HomeSuggestAction = { ask: string } | { tab: string; sub: string };

export interface HomeSuggestItem {
  id: string;
  label: string;
  why: string;
  act: HomeSuggestAction;
}

export interface HomeSuggestResult {
  ask: HomeSuggestItem[];
  open: HomeSuggestItem[];
}

const K = (id: string): { label: string; why: string } => ({ label: 'ws.home.sg_' + id, why: 'ws.home.sg_' + id + '_why' });
const item = (id: string, act: HomeSuggestAction): HomeSuggestItem => ({ id, ...K(id), act });

export function facts(
  project: { activities?: Array<{ preds?: unknown[] } | null>; resources?: Array<{ rate?: unknown } | null>; dayCost?: unknown; penaltyPerDay?: unknown; name?: string; [key: string]: unknown } | null | undefined,
  kind?: string | null,
): HomeSuggestFacts {
  const acts = (project && project.activities) || [];
  const k = kind ? String(kind).toUpperCase() : null;
  return {
    kind: k, activities: acts.length, links: acts.reduce((n, a) => n + ((a && a.preds) ? a.preds.length : 0), 0),
    resources: ((project && project.resources) || []).length,
    costed: Number(project && project.dayCost) > 0 || Number(project && project.penaltyPerDay) > 0 || ((project && project.resources) || []).some(r => Number(r && r.rate) > 0),
    p6: k === 'XER' || k === 'XML',
  };
}

// The word surfaces speak about the file's OWN format (house rule, same as the newschedule seam WF-T21): identity by
// extension, never the parser-family label an internal workbook conversion stamped. A file named *.csv always announces
// CSV, whatever reader family converted its rows.
export function announcedKind(kind?: string | null, fileName?: string | null): string | null {
  if (!kind) return null;
  const k = String(kind).toUpperCase();
  return /\.csv$/i.test(String(fileName || '')) ? 'CSV' : k;
}

export function suggest(f: Partial<HomeSuggestFacts> | null | undefined): HomeSuggestResult {
  if (!f || !((f.activities || 0) > 0)) return { ask: [], open: [] };
  const ask: HomeSuggestItem[] = [
    item('overview', { ask: 'Analyze this schedule' }),
    item('critical', { ask: 'Which activities are critical?' }),
    item('drag', { ask: 'Which activity is causing the most delay?' }),
    ...((f.resources || 0) > 0 ? [item('overload', { ask: 'How many overloaded resource-days are there?' })] : []),
  ];
  const open: HomeSuggestItem[] = [
    item('dcma', { tab: 'assurance', sub: 'quality' }),
    item('scorecard', { tab: 'assurance', sub: 'scorecard' }),
    item('fuse', { tab: 'assurance', sub: 'fuse' }),
    ...(f.p6 ? [item('parity', { tab: 'assurance', sub: 'parity' })] : []),
    item('acumen', { tab: 'risk', sub: 'acumen' }),
    ...(f.p6 ? [item('compare', { tab: 'forensics', sub: 'compare' })] : []),
    ...(f.costed ? [item('crash', { tab: 'timecost', sub: 'crash' })] : []),
  ];
  return { ask, open };
}
