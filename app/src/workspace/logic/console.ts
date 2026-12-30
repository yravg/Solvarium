// Console of the bottom panel (U05): a small read-and-navigate command line over the open schedule. It answers from the same numbers
// the Gantt and the KPI strip show (the caller supplies them), and returns an effect (select, goto, undo) for the panel to perform;
// it never edits the schedule. Pure: node tests run it on a stub context.
export const COMMANDS: ReadonlyArray<readonly [string, string]> = [
  ['help', 'help'],
  ['finish', 'finish'],
  ['critical', 'critical [n]'],
  ['float', 'float <id>'],
  ['find', 'find <text>'],
  ['select', 'select <id> [id ...]'],
  ['problems', 'problems'],
  ['goto', 'goto <view>'],
  ['undo', 'undo'],
  ['clear', 'clear'],
];

const VIEWS = ['projects', 'dash', 'gantt', 'data', 'agent', 'models', 'assurance', 'forensics', 'risk', 'timecost', 'reports', 'sim', 'how', 'drag', 'valid'];
export const VIEW_ALIAS: Record<string, string> = { dashboard: 'dash', activities: 'gantt', validation: 'valid', 'time-cost': 'timecost', 'time–cost': 'timecost' };

export type ConsoleEffect =
  | { do: 'clear' }
  | { do: 'select'; ids: string[] }
  | { do: 'goto'; tab: string }
  | { do: 'undo' };

export interface ConsoleResult {
  ok: boolean;
  text: string;
  effect?: ConsoleEffect;
}

export interface ConsoleContext {
  project?: { activities?: Array<{ id: string; name: string }> } | null;
  finish: () => string;
  critical: () => string[];
  facts: (id: string) => { start?: unknown; finish?: unknown; tf: number | string; critical?: boolean } | null;
  problems: () => { error: number; warn: number };
  over: () => number;
  canUndo: () => boolean;
  views?: string[];
}

// ctx: { project, finish(): string, critical(): ids, facts(id): { start, finish, tf, critical } | null, problems(): { error, warn },
//        over(): number, canUndo(): bool, views?: allowed view keys }
export function runCommand(line: unknown, ctx: ConsoleContext): ConsoleResult {
  const raw = String(line == null ? '' : line).trim();
  if (!raw) return { ok: true, text: '' };
  const [cmd0, ...args] = raw.split(/\s+/), cmd = cmd0.toLowerCase();
  const acts = (ctx.project && ctx.project.activities) || [];
  const byId = (id: string): { id: string; name: string } | undefined => acts.find(a => a.id.toLowerCase() === String(id).toLowerCase());
  if (cmd === 'help') return { ok: true, text: COMMANDS.map(c => c[1]).join('\n') };
  if (cmd === 'clear') return { ok: true, text: '', effect: { do: 'clear' } };
  if (cmd === 'finish') return { ok: true, text: ctx.finish() };
  if (cmd === 'critical') {
    const n = args[0] == null ? 10 : parseInt(args[0], 10);
    if (!(n >= 1 && n <= 200)) return { ok: false, text: 'critical: n must be 1 to 200' };
    const ids = ctx.critical();
    return { ok: true, text: ids.length + ' critical activities' + (ids.length ? ': ' + ids.slice(0, n).join(', ') + (ids.length > n ? ' (+' + (ids.length - n) + ' more)' : '') : '') };
  }
  if (cmd === 'float') {
    const a = args[0] ? byId(args[0]) : undefined;
    if (!a) return { ok: false, text: args[0] ? 'no activity ' + args[0] : 'float <id>' };
    const f = ctx.facts(a.id);
    return { ok: true, text: a.id + ' ' + a.name + ': total float ' + (f ? f.tf : '—') + (f && f.critical ? ' (critical)' : '') };
  }
  if (cmd === 'find') {
    const q = args.join(' ').toLowerCase();
    if (!q) return { ok: false, text: 'find <text>' };
    const hits = acts.filter(a => a.id.toLowerCase().includes(q) || a.name.toLowerCase().includes(q));
    return { ok: true, text: hits.length ? hits.slice(0, 15).map(a => a.id + ' ' + a.name).join('\n') + (hits.length > 15 ? '\n+' + (hits.length - 15) + ' more' : '') : 'nothing found' };
  }
  if (cmd === 'select') {
    const found = args.map(byId).filter((a): a is { id: string; name: string } => !!a);
    if (!args.length || found.length !== args.length) return { ok: false, text: args.length ? 'no activity ' + args.find(x => !byId(x)) : 'select <id> [id ...]' };
    return { ok: true, text: 'selected ' + found.map(a => a.id).join(', '), effect: { do: 'select', ids: found.map(a => a.id) } };
  }
  if (cmd === 'problems') { const p = ctx.problems(); return { ok: true, text: p.error + ' errors, ' + p.warn + ' warnings, ' + ctx.over() + ' overloaded res-days' }; }
  if (cmd === 'goto') {
    const k = String(args[0] || '').toLowerCase(), v = VIEW_ALIAS[k] || k;
    if (!(ctx.views || VIEWS).includes(v)) return { ok: false, text: 'goto <view>: ' + (ctx.views || VIEWS).join(', ') };
    return { ok: true, text: 'opened ' + v, effect: { do: 'goto', tab: v } };
  }
  if (cmd === 'undo') return ctx.canUndo() ? { ok: true, text: 'undone', effect: { do: 'undo' } } : { ok: false, text: 'nothing to undo' };
  return { ok: false, text: 'unknown command "' + cmd0 + '". Type help.' };
}
