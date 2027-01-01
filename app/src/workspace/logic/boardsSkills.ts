// S27 Skill lab and the S08 project summary. Pure. The lab turns a described workflow into a checks skill by fixed rules, not a model: a clause it cannot map is asked back, never guessed.
//   IDEAS                         the idea cards: key, and the text that fills Describe
//   mapWorkflow(text)             -> [{ text, rule: 'max_dur' | 'open_ends' | 'neg_float' | null, value }]   rule null = a question, Deploy waits
//   configOf(steps) / CHECK_CODE  the skill: its limits live in the config, the code holds no project facts
//   sectionsOf(text, steps)       the five sections a skill page needs
//   summaryOf(facts)              -> Markdown of the S08 project summary; every number comes in through facts
import { dcmaTally } from '../../agent/dcma.js';

export type SkillRuleName = 'max_dur' | 'open_ends' | 'neg_float';

export interface WorkflowStep {
  text: string;
  rule?: unknown;
  value?: number | null;
}

export interface ProjectSummaryFacts {
  name: string;
  activities: number;
  resources: number;
  finish: string | number;
  critical: number;
  // UX-003 tally family: every bucket in full, so the one canonical clause below always sums to the stated total.
  health?: { pass?: number; warn?: number; fail?: number; na?: number; info?: number };
  alerts: number;
  risks: number;
}

export const IDEAS: string[] = ['contract', 'progress', 'training', 'logistics', 'template', 'enterprise', 'timespace'];

const RULES: ReadonlyArray<readonly [RegExp, SkillRuleName]> = [
  [/(?:no activity (?:over|longer than|above)|duration\s*(?:≤|<=|under|at most))\s*(\d+)/i, 'max_dur'],
  [/no open ends?|open ends?\s*=\s*0/i, 'open_ends'],
  [/no negative float|negative float\s*=\s*0/i, 'neg_float'],
];

export function mapWorkflow(text: unknown): WorkflowStep[] {
  return String(text || '').split(/[.;\n]|,\s+|:\s+/).map(s => s.trim()).filter(s => s.length > 3).map(clause => {
    for (const [re, rule] of RULES) { const m = re.exec(clause); if (m) return { text: clause, rule, value: m[1] ? +m[1] : null }; }
    return { text: clause, rule: null, value: null };
  });
}

export const configOf = (steps: WorkflowStep[]): Record<string, number | boolean> =>
  Object.fromEntries(steps.filter((s): s is WorkflowStep & { rule: string } => typeof s.rule === 'string' && !!s.rule).map(s => [s.rule, s.value == null ? true : s.value]));

// runs in the sandbox: only ctx.schedule and ctx.config
export const CHECK_CODE = `// Contract checks: every limit comes from ctx.config.
const s = ctx.schedule.read(), c = ctx.config, findings = [];
if (c.max_dur != null) for (const a of s.activities) if (a.dur > c.max_dur) findings.push({ id: a.id, rule: 'max_dur', text: a.name + ': ' + a.dur + ' d, limit ' + c.max_dur });
if (c.open_ends) { const has = new Set(); for (const a of s.activities) for (const p of a.preds) has.add(p.id); const ends = s.activities.filter(a => !has.has(a.id)); for (const a of ends.slice(1)) findings.push({ id: a.id, rule: 'open_ends', text: a.name + ': no successor' }); }
if (c.neg_float) { const r = ctx.schedule.cpm(); if (r.ok) for (const a of s.activities) if (r.TF[a.id] < 0) findings.push({ id: a.id, rule: 'neg_float', text: a.name + ': float ' + r.TF[a.id] }); }
return { findings };`;

export const sectionsOf = (text: string, steps: WorkflowStep[]): Record<string, string> => ({
  'When to use': text.trim(),
  'Not for': 'Changing the schedule: this skill only reads and reports.',
  'What it decides': 'Nothing. It lists findings for a person.',
  'Scoring': 'One finding per activity that breaks a rule. Rules: ' + steps.filter(s => s.rule).map(s => s.rule).join(', ') + '.',
  'Configuration': JSON.stringify(configOf(steps)),
});

export function summaryOf(f: ProjectSummaryFacts): string {
  // UX-003 tally family: the cell quotes the one canonical clause (every bucket listed, buckets sum to the stated total)
  // instead of an "X of Y" ratio whose denominator silently dropped N/A and informational checks.
  const h = f.health || {}, scored = (h.pass || 0) + (h.warn || 0) + (h.fail || 0);
  const lines = ['**' + f.name + '**: ' + f.activities + ' activities, ' + f.resources + ' resources. Finish ' + f.finish + '.', '', '| Measure | Value |', '|---|---|', '| Critical activities | ' + f.critical + ' |', '| Schedule checks | ' + (scored ? dcmaTally(h) : 'no DCMA check could be scored on this version') + ' |', '| Open alerts | ' + f.alerts + ' |', '| Risks | ' + f.risks + ' |'];
  return lines.join('\n');
}
