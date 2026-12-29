// Structured disruption spec (ALR-012, ALR-013, ALR-014): the alert text becomes { kind, value, targets } through the chat agent's own rule
// parser (agent/agent.js), plus two kinds the agent has no word for: an access date ("until 2025-10-01" = SNET constraint) and a resource
// limit ("only 2 jacking sets" = capacity). The text never guesses targets: no activity found = a question, not a spec.
// The do-nothing scenario is the live project with the spec's edits applied (applyEdits keeps calendars; nothing else changes).
import * as Agent from '../agent/agent.js';

export interface DisruptionSpec {
  text?: string;
  kind: string;
  value: number;
  targets: string[];
  source: string;
  day?: number;
  date?: string;
  resourceId?: string;
}

export type ParseDisruptionResult =
  | { ok: true; spec: DisruptionSpec }
  | { ok: false; question: string };

export const KINDS: string[] = [...Agent.EDIT_OPS, 'snet', 'set_capacity'];
const DAY = 86400000;
const norm = (s: unknown): string => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).map(w => w.replace(/s$/, '')).join(' ');
const dayOf = (iso: string, startDate: string): number => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.parse(String(startDate).slice(0, 10) + 'T00:00:00Z')) / DAY);

function resourceIn(project: any, text: string): any {
  const t = ' ' + norm(text) + ' ';
  return (project.resources || []).find((r: any) => t.includes(' ' + norm(r.name) + ' ') || t.includes(' ' + norm(r.id) + ' ')) || null;
}

const byId = (project: any): Map<string, any> => new Map(project.activities.map((a: any) => [a.id, a]));
const q = (text: string): ParseDisruptionResult => ({ ok: false, question: text });
const NEED_TARGET = 'Which activities does this affect? I found none that match. Name a WBS phase, crew or activity (use #), for example "#Concrete".';
const NEED_CHANGE = 'What changes? Say what happens to the work: a duration increase in %, a delay in days, access only from a date, or a limit on a resource.';

export function parseDisruption(project: any, text: string, { startDate = '2024-07-15' }: { startDate?: string } = {}): ParseDisruptionResult {
  const t = String(text || '').trim();
  if (!t) return q(NEED_CHANGE);
  const mk = (kind: string, value: number, targets: string[], extra: Partial<DisruptionSpec> = {}): ParseDisruptionResult => ({ ok: true, spec: { text: t, kind, value, targets, source: 'rules', ...extra } });
  const date = /\buntil\s+(\d{4}-\d{2}-\d{2})\b/i.exec(t);
  if (date) {
    const day = dayOf(date[1], startDate);
    const rest = t.replace(date[0], ' ');
    const filt = Agent.chipsToFilter(Agent.collectChips(project, rest));
    const targets = Agent.filterIsEmpty(filt) ? [] : Agent.filterActivities(project, filt).filter((a: any) => a.status !== 'Complete').map((a: any) => a.id);
    return targets.length ? mk('snet', day, targets, { day, date: date[1] }) : q(NEED_TARGET);
  }
  const cap = /\bonly\s+(\d+)\b/i.exec(t) || /\b(?:reduced|cut|limited)\s+to\s+(\d+)\b/i.exec(t);
  const res = cap && resourceIn(project, t);
  if (cap && res) return mk('set_capacity', +cap[1], [], { resourceId: res.id });
  const r = Agent.resolveEditIntent(project, t);
  if (r.kind === 'unknown') return q(NEED_CHANGE);
  if (!r.targets.length) return q(NEED_TARGET);
  const crew = r.kind === 'set_resource' ? Agent.parseCrewIntent(project, t) : null;
  return mk(r.kind, r.value, r.targets, crew ? { resourceId: crew.resource.id } : {});
}

export function specEdits(project: any, spec: DisruptionSpec | null | undefined): any[] {
  if (!spec) return [];
  const map = byId(project);
  const acts = spec.targets.map(id => map.get(id)).filter(Boolean);
  if (spec.kind === 'snet') {
    return acts.filter(a => !(a.cstr && a.cstr.type === 'SNET' && a.cstr.day >= spec.value))
      .map(a => ({ activityId: a.id, activityName: a.name, field: 'constraint', before: a.cstr ? a.cstr.day : null, after: { type: 'SNET', day: spec.value } }));
  }
  if (spec.kind === 'set_capacity') {
    const r = (project.resources || []).find((x: any) => x.id === spec.resourceId);
    return r && r.cap !== spec.value ? [{ activityId: null, activityName: r.name, field: 'capacity', before: r.cap, after: spec.value, relatedId: r.id }] : [];
  }
  const rs = spec.resourceId && (project.resources || []).find((x: any) => x.id === spec.resourceId);
  return Agent.buildEdits(project, acts, { kind: spec.kind, value: spec.value, resourceId: spec.resourceId, resourceName: rs ? rs.name : spec.resourceId });
}

export function applyAll(project: any, edits: readonly any[]) {
  const std = edits.filter(e => e.field !== 'constraint' && e.field !== 'capacity');
  let p = Agent.applyEdits(project, std);
  const cons = edits.filter(e => e.field === 'constraint'), caps = edits.filter(e => e.field === 'capacity');
  if (cons.length) {
    const hit = new Map(cons.map(e => [e.activityId, e.after]));
    p = { ...p, activities: p.activities.map((a: any) => {
      const c = hit.get(a.id);
      if (!c) return a;
      return !a.cstr || a.cstr.type === c.type ? { ...a, cstr: { ...c } } : { ...a, cstr2: { ...c } };
    }) };
  }
  if (caps.length) {
    const hit = new Map(caps.map(e => [e.relatedId, e.after]));
    p = { ...p, resources: p.resources.map((r: any) => (hit.has(r.id) ? { ...r, cap: hit.get(r.id) } : { ...r })) };
  }
  return p;
}

export const applySpec = (project: any, spec: DisruptionSpec | null | undefined) => applyAll(project, specEdits(project, spec));

export function editSpec(project: any, spec: DisruptionSpec | null | undefined, patch: Partial<DisruptionSpec>): { ok: true; spec: DisruptionSpec } | { ok: false; error: string } {
  const next = { ...spec, ...patch, source: 'user' } as DisruptionSpec;
  if (!KINDS.includes(next.kind)) return { ok: false, error: 'Unknown edit type ' + next.kind };
  if (!Number.isFinite(+next.value)) return { ok: false, error: 'The value must be a number.' };
  next.value = +next.value;
  const known = new Set(project.activities.map((a: any) => a.id));
  next.targets = (next.targets || []).filter(id => known.has(id));
  if (next.kind === 'snet') next.day = next.value;
  if (next.kind !== 'set_capacity' && !next.targets.length) return { ok: false, error: 'Name at least one target activity.' };
  if (next.kind === 'set_capacity' && !(project.resources || []).some((r: any) => r.id === next.resourceId)) return { ok: false, error: 'Pick a resource of the project.' };
  if (!specEdits(project, next).length) return { ok: false, error: 'This changes nothing in the schedule.' };
  return { ok: true, spec: next };
}

export function specLine(project: any, spec: DisruptionSpec | null | undefined): string {
  if (!spec) return '';
  const names = spec.targets.slice(0, 3).join(', ') + (spec.targets.length > 3 ? ' +' + (spec.targets.length - 3) : '');
  switch (spec.kind) {
    case 'multiply_duration': return 'Duration x' + Math.round(spec.value * 1000) / 1000 + ' on ' + names;
    case 'add_duration_days': return 'Duration +' + spec.value + ' d on ' + names;
    case 'set_duration': return 'Duration set to ' + spec.value + ' d on ' + names;
    case 'delay_start': return 'Start delayed ' + spec.value + ' d on ' + names;
    case 'snet': return 'No start before day ' + spec.value + (spec.date ? ' (' + spec.date + ')' : '') + ' on ' + names;
    case 'set_capacity': return 'Capacity of ' + spec.resourceId + ' limited to ' + spec.value;
    case 'set_resource': return 'Crew demand ' + spec.resourceId + ' = ' + spec.value + ' on ' + names;
    default: return spec.kind + ' ' + spec.value + ' on ' + names;
  }
}
