// CPA plugin 1, Fragnet and EOT kit (docs/plans/community-plugins-agent.prd.md 5): one core that every door calls (the in-app agent, the
// bridge tool solv.cpa.fragnet for MCP and the CLI, WebMCP cpa_fragnet), so the same input gives the same answer everywhere.
// It wraps the chat answer of agent/analysisLive.js (draftFragnet, fragnetAnswer) and the TIA impact; pure, writes nothing.
//   cpaEnv(project, E, { startDate, rev }) -> the env the agent answers read
//   cpaFragnet({ event, days, before | after }, env) -> { ok, finish, shiftWd, ties, notice, proposal, text } | { ok: false, need }
import { draftFragnet, fragnetAnswer } from '../agent/analysisLive.ts';
import { impact } from '../analysis/forensics/tia.ts';
import { milestoneIds, dmy } from '../analysis/forensics/rev.ts';
import { scheduleApi } from '../agent/scheduleApi.ts';

export interface CpaEnvMeta {
  rev: string;
  startDate: string;
}

export interface CpaEnv {
  project: Record<string, any>;
  meta: CpaEnvMeta;
  schedule: ReturnType<typeof scheduleApi>;
}

export interface CpaEnvOptions {
  startDate?: string;
  rev?: string;
}

export interface CpaFragnetInput {
  event?: string;
  days?: number;
  before?: string | number | null;
  after?: string | number | null;
}

export interface CpaFragnetNeedResult {
  ok: false;
  need: string[];
  reason?: string;
}

export interface CpaFragnetOkResult {
  ok: true;
  event: string;
  days: number;
  host: string;
  side: 'before' | 'after';
  finish: { before: unknown; after: unknown };
  shiftWd: number;
  ties: string;
  notice: string;
  proposal: { via: 'chat'; text: string };
  text: string;
}

export type CpaFragnetResult = CpaFragnetOkResult | CpaFragnetNeedResult;

export const flatText = (a: { text?: Array<string | { b: string }> }): string =>
  (a.text || []).map((x) => (typeof x === 'string' ? x : x.b)).join('');

export function cpaEnv(project: Record<string, any>, E: unknown, { startDate = '2024-07-15', rev = 'rev 1' }: CpaEnvOptions = {}): CpaEnv {
  return { project, meta: { rev, startDate }, schedule: scheduleApi({ E, project }) };
}

const need = (list: string[]): CpaFragnetNeedResult => ({ ok: false, need: list });

export function cpaFragnet({ event, days, before, after }: CpaFragnetInput = {}, env: CpaEnv): CpaFragnetResult {
  if (before != null && after != null) return { ok: false, need: [], reason: 'give before or after, not both' };
  const p = env.project, host = before ?? after;
  const miss = [...(Number.isInteger(days) && (days as number) > 0 ? [] : ['the delay in working days']), ...(host != null && p.activities.some((a: any) => String(a.id) === String(host)) ? [] : ['the activity it holds up'])];
  if (miss.length) return need(miss);
  const title = String(event || '').trim() || 'Delay event';
  const sentence = `fragnet: ${title}, ${days} days ${before != null ? 'before' : 'after'} ${host}`;
  const dr: any = draftFragnet(sentence, p, env.meta.startDate);
  if (dr.need) return need(dr.need);
  const a: any = fragnetAnswer(sentence, env);
  if (a.state === 'unavailable') return { ok: false, need: [], reason: flatText(a) };
  const { finish: finish0 } = impact({ label: env.meta.rev, startDate: env.meta.startDate, project: p }, dr.ev, milestoneIds({ project: p }));
  const finish = finish0!;
  const name = (p.activities.find((x: any) => String(x.id) === String(host)) || {}).name || host;
  const notice = [
    'DRAFT FOR REVIEW — not a notice until you edit and send it.',
    `Subject: Notice of delay event — ${title}`,
    `The event "${title}" holds up ${host} ${name}.`,
    `On the current programme (${env.meta.rev}) the prospective impact is ${finish.days} working days to completion (${dmy(finish.before)} → ${dmy(finish.after)}).`,
    'Method: prospective TIA (MIP 3.6/3.7). Liability is not assessed.',
    '[Contract clause and wording: yours]',
  ].join('\n');
  return {
    ok: true, event: title, days: days as number, host: String(host), side: before != null ? 'before' : 'after',
    finish: { before: finish.before, after: finish.after }, shiftWd: finish.days ?? 0,
    ties: dr.ev.fragnet.ties.map((t: any) => t.from + '>' + t.to).join(','),
    // the optimiser recovery line runs on a wall-clock budget, so it can differ between machines; every door must answer the same
    notice, proposal: { via: 'chat', text: sentence }, text: flatText(a).replace(/\n\*\*Recovery by optimiser\*\*[^\n]*/, ''),
  };
}
