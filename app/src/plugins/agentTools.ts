// PLG-052 (PRD 6.14): extension agent tools. A manifest's agentTools[] ({ id, tier, command, description }) names one of its commands; boot.js keeps
// the started records that have some in app._xTools (key -> record). The chat agent lists them in its grounding (agent/models.js buildGrounding
// `xTools`) and calls one when the wording names it (`agentExtTurn`, the one hook in state/agentChat.js); the MCP relay offers the same tools to
// an outside agent (plugins/mcpRelay.js). Every run is a caller 'agent:<name>' behind plugins/guard.js, so it reads (T0) or proposes (T1, a
// card the planner accepts) and never commits. A tool whose tier is above what the caller may do is not run: the reply is a card naming the
// command for the planner to run from the palette. Loaded lazily: with no extension installed nothing of this reaches the chat.
//
//   extTools(app)                       -> [{ name: 'ext_<key>_<id>', key, id, command, tier, description, inputSchema, run(args, { by }) }]
//   pickTool(tools, message)            -> the tool the wording names, or null (its id, or three words of its description, or two and one of its id)
//   agentExtTurn(app, message, { by })  -> agent reply | null
import { runJsCommand } from './jsCommand.ts';
import { dryRun } from './cmdRun.ts';
import { createHost } from './host.ts';
import { guardHost } from './guard.ts';
import { tierRank, callerMax, TIER_LABEL } from '../agent/tiers.ts';
import { commandId } from './commands.ts';

export interface ExtAgentTool {
  name: string;
  key: string;
  id: string;
  command: string;
  kind: string;
  tier: string;
  extName: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run: (args?: Record<string, unknown>, opts?: { by?: string }) => Promise<any>;
}

const slug = (s: unknown): string => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const STOP = new Set(['what', 'which', 'when', 'where', 'with', 'from', 'that', 'this', 'there', 'their', 'have', 'into', 'over', 'list', 'show', 'tell', 'next', 'every', 'each', 'about', 'the', 'and', 'for']);
const words = (s: unknown): string[] => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !STOP.has(w));

export function extTools(app: any): ExtAgentTool[] {
  const out: ExtAgentTool[] = [];
  for (const r of (app && app._xTools ? app._xTools.values() : [])) {
    const m = r.manifest;
    for (const t of m.agentTools || []) {
      const cmd = (m.commands || []).find((c: any) => c.id === t.command);
      if (!cmd) continue;
      out.push({
        name: ('ext_' + slug(m.key) + '_' + slug(t.id)).slice(0, 64), key: m.key, id: t.id, command: t.command, kind: cmd.kind, tier: t.tier, extName: m.name,
        description: String(t.description || cmd.name || m.name + ': ' + t.id).slice(0, 300),
        inputSchema: { type: 'object', properties: { activity: { type: 'string', description: 'an activity id, when the tool works on one' } }, additionalProperties: true },
        run: (args = {}, { by = 'agent:chat' } = {}) => runTool(app, r, cmd, args, by),
      });
    }
  }
  return out;
}

async function runTool(app: any, record: any, cmd: any, args: Record<string, unknown>, by: string) {
  if (cmd.kind === 'js') {
    const o = await runJsCommand(app, record, cmd.id, { by, args } as any).promise as any;
    return o.ok ? { ok: true, data: o.result === undefined ? null : o.result } : { ok: false, error: { code: String(o.status || 'error').toUpperCase(), message: o.error || o.status } };
  }
  const g = guardHost(createHost(app, record, {}), record, { app, by } as any);
  const r = dryRun({ E: app.E, project: app.project, startDate: app.state && app.state.startDate, role: 'planner', record, command: cmd.id, args } as any) as any;
  if (!r.ok) return { ok: false, error: { code: 'SCRIPT', message: r.error || 'the script stopped with exit ' + r.exit } };
  if (!r.changes.length) return { ok: true, data: { log: r.log } };
  const edits = r.changes.filter((c: any) => c.what === 'duration').map((c: any) => ({ activityId: c.id, field: 'duration', after: Number(c.to) }));
  if (!edits.length) return { ok: true, data: { log: r.log, changes: r.changes } };
  return g.call({ v: 1, id: 'ap', method: 'changes.propose', args: [{ label: record.manifest.name + ': ' + cmd.id, edits }] } as any);
}

const named = (msg: string, id: string): boolean => new RegExp('(^|[^a-z0-9])' + id.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z0-9]|$)').test(msg);

export function pickTool(tools: readonly ExtAgentTool[], message: string): ExtAgentTool | null {
  const msg = String(message || '').toLowerCase(), mw = new Set(words(msg));
  let best: ExtAgentTool | null = null, score = 0;
  for (const t of tools) {
    if (named(msg, t.id) || named(msg, t.id.replace(/[_-]+/g, ' '))) return t;
    const dw = [...new Set(words(t.description))].filter(w => mw.has(w)).length, iw = words(t.id.replace(/[_-]+/g, ' ')).filter(w => mw.has(w)).length;
    const s = dw >= 3 || (dw >= 2 && iw >= 1) ? dw + iw : 0;
    if (s > score) { best = t; score = s; }
  }
  return best;
}

const show = (x: unknown): string => { if (x == null) return 'done.'; if (typeof x !== 'object') return String(x); try { return '```json\n' + JSON.stringify(x, null, 1).slice(0, 4000) + '\n```'; } catch { return String(x); } };

export async function agentExtTurn(app: any, message: string, { by = 'planner' }: { by?: string } = {}) {
  const t = pickTool(extTools(app), message);
  if (!t) return null;
  const caller = by === 'planner' ? 'agent:chat' : by;
  const max = callerMax(caller);
  if (tierRank(t.tier as any) > tierRank(max as any)) {
    return { role: 'agent', warn: true, chips: [], mode: 'extension:' + t.key, text: `${t.extName} offers "${t.id}", a ${(TIER_LABEL as Record<string, string>)[t.tier]} step (${t.tier}). The chat agent goes no further than ${(TIER_LABEL as Record<string, string>)[max]} (${max}), so it did not run it. Run the command "${t.command}" yourself from the palette (${commandId(t.key, t.command)}).` };
  }
  const act = (app.project && app.project.activities || []).find((a: any) => new RegExp('(^|[^\\w])#?' + a.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^\\w]|$)').test(message));
  const out = await t.run(act ? { activity: act.id } : {}, { by: caller });
  if (!out || out.ok === false) return { role: 'agent', warn: true, chips: [], mode: 'extension:' + t.key, text: `${t.extName} (${t.id}) could not answer: ${(out && out.error && out.error.message) || 'no answer'}` };
  if (out.data && out.data.proposed) return { role: 'agent', chips: [], mode: 'extension:' + t.key, text: `${t.extName} (${t.id}) proposed a change; the card above has it for you to accept or reject.` };
  return { role: 'agent', chips: [], mode: 'extension:' + t.key, text: `${t.extName} (${t.id}, ${t.tier}):\n${show(out.data)}` };
}
