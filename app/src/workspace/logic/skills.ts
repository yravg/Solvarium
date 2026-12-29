// Skills as wiki pages (SKL-001, 004, 006, 010, 011, 012). A skill page has five sections (When to use, Not for, What it decides, Scoring, Configuration)
// and carries code, config, a trigger, versions, sharing and a run log. The agent reads the page before it acts (agentReads). A skill the agent proposes
// is held as pending until a person approves it. Code runs only in the sandbox (skillSandbox.js). Pure logic over the wiki store (wiki.js).
import { addPage, editPage, getPage } from './wiki.js';
import { dueNow } from './routines.ts';

export interface SkillActor {
  type: 'human' | 'agent' | 'system' | string;
  name: string;
}

export interface SkillAuditRow {
  id: string;
  title: string;
  scope: 'My Skills' | 'Skills';
  version: number;
  trigger: string;
  engines: string[];
  scheduleCalls: string[];
  reads: boolean;
  proposes: boolean;
  commitRequests: boolean;
  network: false;
  shared: string[];
  runs: number;
}

export const SECTIONS: readonly string[] = ['When to use', 'Not for', 'What it decides', 'Scoring', 'Configuration'];
export const TRIGGER_KINDS: readonly string[] = ['chat', 'schedule-update', 'email', 'cadence'];

export const buildBody = (s: Record<string, string>): string => SECTIONS.map(k => `## ${k}\n${(s[k] || '').trim()}`).join('\n\n');
export function parseSections(body: unknown): Record<string, string> {
  const out: Record<string, string> = {}; let cur: string | null = null;
  for (const line of String(body || '').split(/\r?\n/)) {
    const m = /^##\s+(.+?)\s*$/.exec(line);
    if (m) { cur = m[1]; out[cur] = ''; } else if (cur) out[cur] += (out[cur] ? '\n' : '') + line;
  }
  for (const k of Object.keys(out)) out[k] = out[k].trim();
  return out;
}
export function validateSkill(page: any): string[] {
  const e: string[] = [], s = parseSections(page.body);
  for (const k of SECTIONS) if (!s[k]) e.push(`section "${k}" is missing or empty`);
  const sk = page.skill;
  if (!sk || typeof sk.code !== 'string' || !sk.code.trim()) e.push('the skill has no code');
  if (sk && sk.trigger && !TRIGGER_KINDS.includes(sk.trigger.kind)) e.push('trigger kind is one of ' + TRIGGER_KINDS.join(', '));
  if (sk && sk.config != null && (typeof sk.config !== 'object' || Array.isArray(sk.config))) e.push('config is an object');
  return e;
}

const actorOf = (a?: SkillActor | null): SkillActor => a || { type: 'human', name: 'user' };
const mk = (d: any): any => ({ code: d.code, config: d.config || {}, trigger: d.trigger || { kind: 'chat' }, version: 1, versions: [{ v: 1, code: d.code, config: d.config || {}, by: null as string | null, at: null as any }], shared: [] as string[], runs: [] as any[] });

/** A person's skill is saved at once; an agent's is held pending (SKL-012). Returns { page } or { pending }. */
export function createSkill(w: any, d: any, actor?: SkillActor | null, now?: any): { page?: any; pending?: any } {
  const a = actorOf(actor), body = d.body || buildBody(d.sections || {});
  const draft: any = { space: d.space || 'workspace', title: d.title, body, kind: 'skill', skill: mk(d) };
  draft.skill.versions[0].by = a.name; draft.skill.versions[0].at = now;
  const e = validateSkill({ body, skill: draft.skill }); if (e.length) throw new Error(e.join('; '));
  if (a.type === 'agent') { const p = { id: 'pend' + (++w.seq), draft, proposedBy: a.name, at: now }; w.pending.push(p); return { pending: p }; }
  draft.parent = parentFolder(w, draft.space);
  return { page: addPage(w, draft, a, now) };
}
const parentFolder = (w: any, space: string): string | null => { const f = w.pages.find((p: any) => p.space === space && p.kind === 'folder' && /skills$/i.test(p.title)); return f ? f.id : null; };
export function approveSkill(w: any, pendingId: string, actor?: SkillActor | null, now?: any): any {
  const a = actorOf(actor); if (a.type !== 'human') throw new Error('only a person approves a skill');
  const i = w.pending.findIndex((p: any) => p.id === pendingId); if (i < 0) throw new Error('pending skill not found');
  const [p] = w.pending.splice(i, 1);
  p.draft.parent = parentFolder(w, p.draft.space);
  return addPage(w, p.draft, { type: 'human', name: p.proposedBy + ' (approved by ' + a.name + ')' }, now);
}
export const rejectSkill = (w: any, pendingId: string): boolean => { const n = w.pending.length; w.pending = w.pending.filter((p: any) => p.id !== pendingId); return n !== w.pending.length; };

export const skills = (w: any, { space, projectId }: { space?: string; projectId?: string } = {}): any[] => w.pages.filter((p: any) => p.kind === 'skill' && (!space || p.space === space) && (!projectId || !p.skill.shared.length || p.skill.shared.includes('workspace') || p.skill.shared.includes(projectId) || p.space === 'personal'));

/** Saves new code/config as the next version; the old versions stay (SKL-011). */
export function saveSkillVersion(w: any, id: string, patch: any, actor?: SkillActor | null, now?: any): any {
  const p = getPage(w, id); if (!p || p.kind !== 'skill') throw new Error('skill not found');
  const code = patch.code != null ? patch.code : p.skill.code, config = patch.config != null ? patch.config : p.skill.config;
  const e = validateSkill({ body: patch.body != null ? patch.body : p.body, skill: { ...p.skill, code, config } }); if (e.length) throw new Error(e.join('; '));
  editPage(w, id, patch.body != null ? { body: patch.body } : {}, actor, now);
  p.skill.version++; p.skill.code = code; p.skill.config = config;
  if (patch.trigger) p.skill.trigger = patch.trigger;
  p.skill.versions.push({ v: p.skill.version, code, config, by: actorOf(actor).name, at: now });
  return p;
}
export function shareSkill(w: any, id: string, targets: string[]): any { // ['workspace'] or project ids
  const p = getPage(w, id); if (!p || p.kind !== 'skill') throw new Error('skill not found');
  if (p.space === 'personal' && targets.includes('workspace')) throw new Error('a personal skill is moved to the workspace first');
  p.skill.shared = [...new Set(targets)]; return p;
}
export function logRun(w: any, id: string, run: any, now?: any): any {
  const p = getPage(w, id); if (!p) throw new Error('skill not found');
  const r = { id: p.skill.runs.length + 1, at: now, version: p.skill.version, by: run.by || 'user', project: run.project || null, status: run.status, ms: run.ms | 0, budgetMs: run.budgetMs | 0, total: run.total ?? null, engine: run.engine || null, proposals: run.proposals | 0 };
  p.skill.runs.push(r); return r;
}

// ---------------------------------------------------------------- the agent reads the page before acting (SKL-001) and triggers (SKL-010)
const quoted = (s: unknown): string[] => [...String(s || '').matchAll(/["“]([^"”]{6,})["”]/g)].map(m => m[1].toLowerCase());
const words = (s: unknown): Set<string> => new Set(String(s).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(t => t.length > 2));
const overlap = (msg: string, phrase: string): number => { const a = words(msg), b = words(phrase); if (!b.size) return 0; let n = 0; for (const t of b) if (a.has(t)) n++; return n / b.size; };
/** Best chat-triggered skill for a message, or null. A skill whose "Not for" phrases fit the message better than its "When to use" ones is skipped. */
export function matchChat(w: any, message: string, scope: { space?: string; projectId?: string } = {}): { page: any; score: number } | null {
  let best: { page: any; score: number } | null = null;
  for (const p of skills(w, scope)) {
    if ((p.skill.trigger || {}).kind !== 'chat') continue;
    const s = parseSections(p.body), use = Math.max(0, ...quoted(s['When to use']).map(q => overlap(message, q))), not = Math.max(0, ...quoted(s['Not for']).map(q => overlap(message, q)));
    if (use >= 0.6 && use > not && (!best || use > best.score)) best = { page: p, score: use };
  }
  return best;
}
/** What the agent reads of a skill page before acting: the five sections as one text block. */
export function agentReads(page: any): string {
  const s = parseSections(page.body);
  return `Skill page "${page.title}" (rev ${page.rev}, skill version ${page.skill.version}):\n` + SECTIONS.map(k => `${k}: ${s[k] || ''}`).join('\n');
}
/** Whether a skill's trigger fires for an event: { kind:'chat', text } | { kind:'schedule-update' } | { kind:'email' } | { kind:'cadence', nowMs, lastRunMs }. */
export function matchTrigger(page: any, ev: any): boolean {
  const t = page.skill && page.skill.trigger; if (!t || t.kind !== ev.kind) return false;
  if (t.kind === 'cadence') return dueNow({ id: '', name: '', trigger: 'cadence', cadence: t.cadence || 'daily', steps: [], maxTier: 'T1', enabled: true }, ev.lastRunMs ?? null, ev.nowMs);
  if (t.kind === 'email') return !t.from || String(ev.from || '').toLowerCase().includes(String(t.from).toLowerCase());
  return true;
}

// ---------------------------------------------------------------- project facts belong in config (SKL-004)
/** Findings where skill code spells out an activity id or name of the project instead of reading it from ctx.config. */
export function lintHardCoded(code: unknown, project: any): Array<{ id: string; what: string; hint: string }> {
  const out: Array<{ id: string; what: string; hint: string }> = [], src = String(code || '');
  for (const a of project.activities) {
    const esc = (s: unknown): string => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp('["\'`]' + esc(a.id) + '["\'`]').test(src)) out.push({ id: a.id, what: 'activity id', hint: 'read the id from ctx.config instead' });
    else if (a.name && a.name.length > 5 && src.includes(a.name)) out.push({ id: a.id, what: 'activity name', hint: 'read the name from ctx.config instead' });
  }
  return out;
}

// ---------------------------------------------------------------- capability audit (SKL-006)
/** One row per skill: what it can do, read from its code and trigger (not from what it says about itself). */
export function capabilityAudit(w: any): SkillAuditRow[] {
  return w.pages.filter((p: any) => p.kind === 'skill').map((p: any) => {
    const c: string = p.skill.code, engines = [...c.matchAll(/ctx\.engines\.([a-z_]+)/g)].map(m => m[1]);
    const calls = [...new Set([...c.matchAll(/ctx\.schedule\.([a-z]+)/g)].map(m => m[1]))];
    return { id: p.id, title: p.title, scope: p.space === 'personal' ? 'My Skills' as const : 'Skills' as const, version: p.skill.version, trigger: (p.skill.trigger || {}).kind || 'chat', engines: [...new Set(engines)], scheduleCalls: calls,
      reads: calls.some(x => ['read', 'cpm', 'airl'].includes(x)) || engines.length > 0, proposes: calls.includes('propose') || engines.length > 0, commitRequests: calls.includes('commit'), network: false as const, shared: p.skill.shared.slice(), runs: p.skill.runs.length };
  });
}

// ---------------------------------------------------------------- the example skill shipped in the library
export const EXAMPLE_CODE = `// Sequence annealer skill: all structure and money comes from ctx.config. Anytime: the engine reports the best order as it goes.
const out = ctx.engines.sequence_annealer({});
ctx.log('candidates tried: ' + out.stats.evals);
return out;`;
export const EXAMPLE_CONFIG = { seed: 12, runningCostPerDay: 1000, hire: [], softCaps: {}, deadlineWd: null, delayPerDay: 0 };
export function seedExampleSkill(w: any, now?: any): any {
  if (w.pages.some((p: any) => p.kind === 'skill' && p.title === 'Sequence optimiser (example)')) return null;
  return createSkill(w, { title: 'Sequence optimiser (example)', space: 'workspace', code: EXAMPLE_CODE, config: EXAMPLE_CONFIG, trigger: { kind: 'chat' }, sections: {
    'When to use': 'Questions such as "what is the cheapest order to do this work in" or "re-optimise this, we have updated progress".',
    'Not for': 'A plain resource-levelling question such as "level the schedule" (that is the Level button and airl_optimize).',
    'What it decides': 'The priority order of all activities (which work goes first when resources compete). It never edits durations or logic.',
    'Scoring': 'A candidate order is scored by actually rescheduling it with AIRL, then pricing running costs, hire, soft resource caps and delay from the configuration.',
    'Configuration': 'runningCostPerDay, hire [{label, ids, ratePerDay}], softCaps {RES: {cap, perUnitDay}}, deadlineWd, delayPerDay. The engine has no project facts in it.',
  } }, { type: 'system', name: 'Solvarium' }, now).page;
}
