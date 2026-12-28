// AI review of generated logic. The model may remove or add links; everything it says is validated here
// (known ids, no self links, no loops, no duplicates) so a bad answer can only be ignored, never break the network.
import { generateLogic, applyLogic, scoreLogic } from './generate.ts';
import * as E from '../../engine/engine.js';

export type LogicLinkType = 'FS' | 'SS' | 'FF' | 'SF';

export interface CandidateLogicLink {
  from: string;
  to: string;
  type: LogicLinkType | string;
  lag?: number;
  rule: string;
  confidence: number;
  reason?: string;
}

export interface LogicReviewProject {
  activities: Array<{ id: string; name?: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

export interface LogicReviewPrompt {
  system: string;
  user: string;
}

export interface ApplyReviewResult {
  links: CandidateLogicLink[];
  rejected: number;
  removed: number;
  added: number;
}

export interface LogicScoreResult {
  ok: boolean;
  score: number;
  openStarts: number;
  openEnds: number;
  [key: string]: unknown;
}

export interface RepairPassResult {
  pass: number;
  depth: number;
  links: CandidateLogicLink[];
  checks: unknown;
  reviewed: boolean;
  review: ApplyReviewResult | null;
  note: string;
  score: LogicScoreResult;
}

export type ReviewChatFn = (system: string, messages: Array<{ role: 'user'; content: string }>) => Promise<string | null | undefined>;

export interface RunRepairOptions {
  depth?: number;
  passes?: number;
  dates?: unknown;
  chat?: ReviewChatFn | null;
  onPass?: ((res: RepairPassResult, all: RepairPassResult[]) => void) | null;
  isCancelled?: (() => boolean) | null;
}

export interface RunRepairResult {
  passes: RepairPassResult[];
  best: number;
}

export function reviewPrompt(project: LogicReviewProject, links: CandidateLogicLink[]): LogicReviewPrompt {
  const name = new Map(project.activities.map(a => [a.id, a.name]));
  const lines = links.slice(0, 400).map(l => `${l.from}>${l.to} ${l.type} [${l.rule}, ${Math.round(l.confidence * 100)}%] ${name.get(l.from)} -> ${name.get(l.to)}`);
  return {
    system: 'You review schedule logic generated from resource sharing and dates, in the style of P6 / SDPM Layout CPM. Remove links that are technically wrong (e.g. unrelated trades chained only by a shared crew when a different order is clear from the names). Add missing finish-to-start links only when the work sequence is obvious. Reply with JSON only: {"remove":["A>B"],"add":[{"from":"A","to":"B","type":"FS","reason":"..."}]}',
    user: `Activities: ${project.activities.length}. Candidate links (from>to type [rule, confidence] names):\n${lines.join('\n')}`,
  };
}

function parseJson(text: unknown): { remove?: unknown; add?: unknown } | null {
  if (!text) return null;
  const m = String(text).match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]) as { remove?: unknown; add?: unknown }; } catch { return null; }
}

export function applyReview(project: LogicReviewProject, links: CandidateLogicLink[], reply: unknown): ApplyReviewResult {
  const j = parseJson(reply);
  if (!j) return { links, rejected: 0, removed: 0, added: 0 };
  const ids = new Set(project.activities.map(a => a.id));
  const drop = new Set((Array.isArray(j.remove) ? j.remove : []).map(String));
  let out = links.filter(l => !drop.has(l.from + '>' + l.to));
  const removed = links.length - out.length;
  let rejected = [...drop].filter(k => !links.some(l => l.from + '>' + l.to === k)).length, added = 0;
  for (const a of (Array.isArray(j.add) ? j.add : []) as Array<{ from?: string; to?: string; type?: string; reason?: unknown } | null>) {
    const type: LogicLinkType = a && (a.type === 'FS' || a.type === 'SS' || a.type === 'FF' || a.type === 'SF') ? a.type : 'FS';
    if (!a || !a.from || !a.to || !ids.has(a.from) || !ids.has(a.to) || a.from === a.to || out.some(l => l.from === a.from && l.to === a.to)) { rejected++; continue; }
    const next: CandidateLogicLink[] = [...out, { from: a.from, to: a.to, type, lag: 0, rule: 'ai', confidence: 0.6, reason: a.reason ? String(a.reason).slice(0, 200) : '' }];
    if (!E.solveCPM(applyLogic(project, next)).ok) { rejected++; continue; }
    out = next; added++;
  }
  return { links: out, rejected, removed, added };
}

// passes = how many generation attempts; depth = how far each looks (1..3). Every pass starts from the
// project's real links (they are never touched) and is scored the same way; `best` is the lowest score.
export async function runRepair(
  project: LogicReviewProject,
  { depth = 1, passes = 1, dates = null, chat = null, onPass = null, isCancelled = null }: RunRepairOptions = {},
): Promise<RunRepairResult> {
  const results: RepairPassResult[] = [];
  for (let k = 0; k < passes; k++) {
    if (isCancelled && isCancelled()) break;
    const gen = (generateLogic as (p: LogicReviewProject, opts: Record<string, unknown>) => { links: CandidateLogicLink[]; checks: unknown })(project, { depth, dates, pass: k });
    let links = gen.links, reviewed = false, note = '', review: ApplyReviewResult | null = null;
    if (chat) {
      try {
        const pr = reviewPrompt(project, links);
        review = applyReview(project, links, await chat(pr.system, [{ role: 'user', content: pr.user }]));
        links = review.links; reviewed = true;
      } catch (e) { note = 'AI review skipped: ' + (e && typeof e === 'object' && 'message' in e && (e as { message: unknown }).message ? String((e as { message: unknown }).message) : String(e)); }
    }
    const applied = applyLogic(project, links);
    let score = scoreLogic(applied) as LogicScoreResult;
    if (!score.ok) { links = gen.links; score = scoreLogic(applyLogic(project, links)) as LogicScoreResult; note = note || 'AI changes made a loop; rules result kept'; }
    const res: RepairPassResult = { pass: k, depth, links, checks: gen.checks, reviewed, review, note, score };
    results.push(res);
    if (onPass) onPass(res, results);
  }
  let best = -1;
  results.forEach((r, i) => { if (best < 0 || r.score.score < results[best].score.score) best = i; });
  return { passes: results, best };
}
