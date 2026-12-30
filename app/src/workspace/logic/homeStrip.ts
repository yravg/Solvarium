export const STRIP_TABS: string[] = ['recent', 'ms', 'props', 'demos']; // Contract: docs/architecture/home-opendesign-cores.md#homestripjs

export type StripTabId = 'recent' | 'ms' | 'props' | 'demos';

export interface MilestoneRow {
  id: string;
  name: string;
  day: number;
  date: string;
  tf: number | null;
  crit: boolean;
}

export interface HealthRow {
  pass: number;
  warn: number;
  fail: number;
  scored: number;
  tone: 'bad' | 'warn' | 'ok';
}

export interface PendingProposalRow {
  t: unknown;
  summary: string;
  edits: number;
  dash: boolean;
}

export interface DemoCatalogItem {
  key: string;
  code?: string;
  name?: string;
  shelf?: string;
  desc?: string;
}

export interface DemoRow {
  key: string;
  code: string;
  name: string;
  shelf: string;
  desc: string;
}

export interface StripCountsInput {
  recent?: unknown[];
  project?: { activities?: Array<{ id: string; name?: string; dur?: number } | null> } | null;
  cpm?: { ES?: Record<string, number>; TF?: Record<string, number> } | null;
  findings?: Array<{ status?: string } | null> | null;
  msgs?: Array<{ role?: string; t?: unknown; proposal?: { status?: string; summary?: unknown; editCount?: number; edits?: unknown[]; dash?: unknown } } | null> | null;
  catalog?: Array<DemoCatalogItem | null> | null;
}

export interface StripCounts {
  recent: number | null;
  ms: number;
  props: number;
  demos: number;
  [key: string]: number | null;
}

export const stripTab = (stored: unknown): StripTabId => (STRIP_TABS.includes(stored as StripTabId) ? (stored as StripTabId) : 'recent');

export function milestoneRows(
  project: { activities?: Array<{ id: string; name?: string; dur?: number } | null> } | null | undefined,
  cpm: { ES?: Record<string, number>; TF?: Record<string, number> } | null | undefined,
  isoOfDay: ((day: number) => string) | null | undefined,
  limit = 5,
): MilestoneRow[] {
  const acts = (project && Array.isArray(project.activities)) ? project.activities : [];
  if (!cpm || !cpm.ES) return [];
  const es = cpm.ES;
  return acts
    .filter((a): a is { id: string; name?: string; dur?: number } => !!a && a.dur === 0 && es[a.id] != null)
    .map(a => {
      const tf = cpm.TF ? cpm.TF[a.id] : null;
      return { id: a.id, name: a.name || a.id, day: es[a.id], date: isoOfDay ? isoOfDay(es[a.id]) : '', tf: tf == null ? null : tf, crit: tf != null && tf <= 0 };
    })
    .sort((x, y) => x.day - y.day || String(x.id).localeCompare(String(y.id)))
    .slice(0, Math.max(0, limit));
}

export function healthRow(findings: Array<{ status?: string } | null> | null | undefined): HealthRow | null {
  if (!Array.isArray(findings) || !findings.length) return null;
  const c = { pass: 0, warn: 0, fail: 0 };
  let scored = 0;
  for (const f of findings) if (f && (f.status === 'pass' || f.status === 'warn' || f.status === 'fail')) { c[f.status]++; scored++; }
  return { ...c, scored, tone: c.fail ? 'bad' : c.warn ? 'warn' : 'ok' };
}

export function pendingProposals(
  msgs: Array<{ role?: string; t?: unknown; proposal?: { status?: string; summary?: unknown; editCount?: number; edits?: unknown[]; dash?: unknown } } | null> | null | undefined,
): PendingProposalRow[] {
  return (Array.isArray(msgs) ? msgs : [])
    .filter((m): m is { role: 'agent'; t?: unknown; proposal: { status: 'pending'; summary?: unknown; editCount?: number; edits?: unknown[]; dash?: unknown } } => !!m && m.role === 'agent' && !!m.proposal && m.proposal.status === 'pending')
    .map(m => ({ t: m.t, summary: String(m.proposal.summary || ''), edits: m.proposal.editCount ?? (Array.isArray(m.proposal.edits) ? m.proposal.edits.length : 0), dash: !!m.proposal.dash }))
    .reverse();
}

export function demoRows(catalog: Array<DemoCatalogItem | null> | null | undefined, limit = Infinity): DemoRow[] {
  const list = Array.isArray(catalog) ? catalog : [];
  const demos = list.filter((c): c is DemoCatalogItem & { shelf: string } => !!c && c.shelf === 'demos');
  const templates = list.filter((c): c is DemoCatalogItem & { shelf: string } => !!c && c.shelf === 'templates');
  return [...demos.slice(0, limit), ...templates.slice(0, limit)].map(c => ({ key: c.key, code: c.code || '', name: c.name || c.key, shelf: c.shelf, desc: c.desc || '' }));
}

export function stripCounts({ recent, project, cpm, findings, msgs, catalog }: StripCountsInput = {}): StripCounts {
  return {
    recent: Array.isArray(recent) ? recent.length : null,
    ms: milestoneRows(project, cpm, null, Infinity).length + (healthRow(findings) ? 1 : 0),
    props: pendingProposals(msgs).length,
    demos: (Array.isArray(catalog) ? catalog : []).filter(c => !!c && c.shelf === 'demos').length,
  };
}
