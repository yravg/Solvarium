import { filterRunnableSpecialists } from './f215Model.ts';

export interface PlaybookItem {
  id: string;
  command?: string;
  name: string;
  kind?: string;
  source?: string;
  description?: string;
  request?: string;
}

export interface ChatActivityLike {
  id: string | number;
  name?: string;
  dur?: number | string;
  duration?: number | string;
  preds?: ReadonlyArray<string | { id?: string; pred?: string; type?: string; lag?: number | string }>;
}

export interface ChatCalendarLike {
  id?: string;
  name?: string;
  day0?: number;
  horizon?: number;
  week?: boolean[];
}

export interface ChatProjectLike {
  name?: string;
  horizon?: number;
  defaultCal?: string;
  activities?: ReadonlyArray<ChatActivityLike>;
  calendars?: ReadonlyArray<ChatCalendarLike>;
}

export type MarkdownBlock =
  | { type: 'text'; text: string }
  | { type: 'table'; headers: string[]; rows: string[][] };

export interface AutocompleteItem {
  kind: 'playbook' | 'specialist' | 'activity';
  id: string;
  label: string;
  sub: string;
  insert: string;
}

export interface AutocompleteResult {
  trigger: '/' | '@';
  token: string;
  items: AutocompleteItem[];
}

export type DryRunOp =
  | { op: 'set_duration'; activityId: string; dur: number }
  | { op: 'scale_duration'; activityId: string; percent: number };

export interface RustCpmProjectPayload {
  name: string;
  horizon: number;
  defaultCal: string;
  activities: Array<{
    id: string;
    name: string;
    dur: number;
    preds: Array<{ id: string; type: string; lag: number }>;
  }>;
  resources: unknown[];
  calendars: Array<{
    id: string;
    name: string;
    day0: number;
    horizon: number;
    week: boolean[];
  }>;
}

export interface SseParsedEvent {
  event: string;
  data: unknown;
}

export const FALLBACK_PLAYBOOKS: PlaybookItem[] = [
  { id: 'logic-health-check', command: '/logic-health-check', name: 'Logic health check', kind: 'Check', source: 'Built-in', description: 'Checks open ends, lags, constraints, and float.', request: 'Run a logic health check on the active schedule.' },
  { id: 'critical-path-explained', command: '/critical-path-explained', name: 'Critical path explained', kind: 'Check', source: 'Built-in', description: 'Explains the driving chain into finish.', request: 'Explain the critical path and driving predecessors.' },
  { id: 'driving-predecessors', command: '/driving-predecessors', name: 'Driving predecessors', kind: 'Check', source: 'Built-in', description: 'Lists driving predecessors for the selected activity.', request: 'Show driving predecessors for the selected activity in a table.' },
  { id: 'float-and-constraint-review', command: '/float-and-constraint-review', name: 'Float and constraint review', kind: 'Check', source: 'Built-in', description: 'Finds negative float and hard constraints.', request: 'Review negative float and hard constraints.' },
  { id: 'what-if-options', command: '/what-if-options', name: 'What-if options', kind: 'Workflow', source: 'Built-in', description: 'Tests recovery levers on a dry-run copy.', request: 'Run a what-if recovery analysis on a dry-run copy.' },
  { id: 'time-impact-of-a-change', command: '/time-impact-of-a-change', name: 'Time impact of a change', kind: 'Workflow', source: 'Built-in', description: 'Evaluates a delay event or fragnet via TIA.', request: 'Evaluate the time impact of a change on the schedule.' },
  { id: 'build-schedule-from-scope', command: '/build-schedule-from-scope', name: 'Build a schedule from a scope', kind: 'Workflow', source: 'Built-in', description: 'Staged interview to build a CPM schedule.', request: 'Help me build a schedule from a scope statement.' },
];

export function estimateTokens(text: string | null | undefined, includeContext: boolean, project?: ChatProjectLike | null): number {
  const base = Math.ceil(String(text || '').length / 4);
  if (!includeContext || !project) return base;
  const acts = Array.isArray(project.activities) ? project.activities.length : 0;
  return base + 120 + Math.min(acts * 12, 18000);
}

export function formatTokenCount(n: number): string {
  if (n >= 1000) return '~' + (n / 1000).toFixed(1) + 'k tokens';
  return '~' + Math.max(0, Math.round(n)) + ' tokens';
}

export function parseMarkdownBlocks(md: string | null | undefined): MarkdownBlock[] {
  const lines = String(md || '').split(/\r?\n/);
  const blocks: MarkdownBlock[] = [];
  let textBuf: string[] = [];
  let i = 0;
  const flushText = (): void => {
    if (textBuf.length) {
      blocks.push({ type: 'text', text: textBuf.join('\n') });
      textBuf = [];
    }
  };
  while (i < lines.length) {
    const line = lines[i];
    const next = lines[i + 1] || '';
    if (line.includes('|') && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(next)) {
      flushText();
      const splitRow = (r: string): string[] => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      const headers = splitRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        rows.push(splitRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }
    textBuf.push(line);
    i += 1;
  }
  flushText();
  return blocks;
}

export function tableToTsv(headers: ReadonlyArray<unknown>, rows?: ReadonlyArray<ReadonlyArray<unknown>> | null): string {
  const clean = (s: unknown): string => String(s ?? '').replace(/[\t\r\n]+/g, ' ').trim();
  const out = [headers.map(clean).join('\t')];
  for (const r of rows || []) out.push(r.map(clean).join('\t'));
  return out.join('\n');
}

export function extractActivityIds(text: string | null | undefined, project?: ChatProjectLike | null): string[] {
  const known = new Set((project && Array.isArray(project.activities) ? project.activities : []).map((a) => String(a.id)));
  const found: string[] = [];
  const seen = new Set<string>();
  const re = /\b([A-Z]{1,6}(?:-[A-Z0-9]{1,8}){1,3}|[A-Z]\d{2,6})\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(text || ''))) !== null) {
    const id = m[1];
    if (seen.has(id)) continue;
    if (known.size === 0 || known.has(id)) {
      seen.add(id);
      found.push(id);
    }
  }
  return found;
}

export function buildAutocomplete(
  input: string | null | undefined,
  playbooks?: ReadonlyArray<PlaybookItem> | null,
  project?: ChatProjectLike | null,
): AutocompleteResult | null {
  const val = String(input || '');
  const slashMatch = /(?:^|\s)\/([a-zA-Z0-9_-]*)$/.exec(val);
  if (slashMatch) {
    const q = slashMatch[1].toLowerCase();
    const list: AutocompleteItem[] = (Array.isArray(playbooks) && playbooks.length ? playbooks : FALLBACK_PLAYBOOKS)
      .filter((p) => !q || p.id.toLowerCase().includes(q) || (p.name || '').toLowerCase().includes(q))
      .slice(0, 10)
      .map((p) => ({
        kind: 'playbook',
        id: p.id,
        label: '/' + p.id,
        sub: p.name + ' · ' + (p.kind || 'Check'),
        insert: '/' + p.id + ' ',
      }));
    return { trigger: '/', token: '/' + slashMatch[1], items: list };
  }
  const atMatch = /(?:^|\s)@([a-zA-Z0-9_-]*)$/.exec(val);
  if (atMatch) {
    const q = atMatch[1].toLowerCase();
    const specs: AutocompleteItem[] = filterRunnableSpecialists()
      .filter((s) => !q || s.id.toLowerCase().includes(q) || s.name.toLowerCase().includes(q))
      .slice(0, 5)
      .map((s) => ({
        kind: 'specialist',
        id: s.id,
        label: '@' + s.id,
        sub: s.name,
        insert: '@' + s.id + ' ',
      }));
    const acts: AutocompleteItem[] = (project && Array.isArray(project.activities) ? project.activities : [])
      .filter((a) => !q || String(a.id).toLowerCase().includes(q) || String(a.name || '').toLowerCase().includes(q))
      .slice(0, 6)
      .map((a) => ({
        kind: 'activity',
        id: String(a.id),
        label: '@' + a.id,
        sub: a.name || '',
        insert: '@' + a.id + ' ',
      }));
    return { trigger: '@', token: '@' + atMatch[1], items: [...acts, ...specs] };
  }
  return null;
}

export function inferDryRunOps(message: string, project?: ChatProjectLike | null, selectedId?: string | null): DryRunOp[] {
  const acts = project && Array.isArray(project.activities) ? project.activities : [];
  if (!acts.length) return [];
  const low = String(message || '').toLowerCase();
  const mentioned = extractActivityIds(message, project);
  const targetId = mentioned[0] || (selectedId && acts.some((a) => String(a.id) === String(selectedId)) ? String(selectedId) : String(acts[0].id));
  const target = acts.find((a) => String(a.id) === targetId) || acts[0];
  const curDur = Number(target.dur ?? target.duration ?? 5);

  const setM = /(?:set|change|update)\s+duration(?:\s+of\s+\S+)?\s+(?:to\s+)?(\d+)/i.exec(message);
  if (setM) return [{ op: 'set_duration', activityId: String(target.id), dur: Number(setM[1]) }];

  const crashM = /(?:crash|reduce(?:\s+duration)?)\b.*?(?:by\s+|\s-?)(\d+)\s*d\b/i.exec(message);
  if (crashM) return [{ op: 'set_duration', activityId: String(target.id), dur: Math.max(1, curDur - Number(crashM[1])) }];

  const addPctM = /add\s+(\d+)%/i.exec(message);
  if (addPctM) return [{ op: 'scale_duration', activityId: String(target.id), percent: Number(addPctM[1]) }];

  if (low.includes('crash') || low.includes('reduce duration')) {
    return [{ op: 'set_duration', activityId: String(target.id), dur: Math.max(1, curDur - 2) }];
  }
  if (low.includes('increase duration') || low.includes('double the duration')) {
    return [{ op: 'set_duration', activityId: String(target.id), dur: Math.max(1, curDur + 3) }];
  }
  return [];
}

export function normalizeProjectForRustCpm(project?: ChatProjectLike | null): RustCpmProjectPayload | null {
  if (!project || !Array.isArray(project.activities) || !project.activities.length) return null;
  const horizon = Number(project.horizon) || 365;
  const defaultCal = project.defaultCal || 'default';
  const acts = project.activities.map((a) => ({
    id: String(a.id),
    name: String(a.name || a.id),
    dur: Math.max(0, Math.round(Number(a.dur ?? a.duration ?? 0) || 0)),
    preds: Array.isArray(a.preds)
      ? a.preds
          .map((p: string | { id?: string; pred?: string; type?: string; lag?: number | string }) =>
            typeof p === 'string'
              ? { id: p, type: 'FS', lag: 0 }
              : { id: String(p.id || p.pred || ''), type: String(p.type || 'FS'), lag: Math.round(Number(p.lag || 0) || 0) },
          )
          .filter((p: { id: string }) => p.id)
      : [],
  }));
  const calendars = Array.isArray(project.calendars) && project.calendars.length
    ? project.calendars.map((c) => ({
        id: String(c.id || defaultCal),
        name: String(c.name || '7-day'),
        day0: Number(c.day0) || 0,
        horizon: Number(c.horizon) || horizon,
        week: Array.isArray(c.week) && c.week.length === 7 ? c.week : [true, true, true, true, true, true, true],
      }))
    : [{ id: defaultCal, name: '7-day', day0: 0, horizon, week: [true, true, true, true, true, true, true] }];
  return {
    name: String(project.name || 'Schedule'),
    horizon,
    defaultCal,
    activities: acts,
    resources: [],
    calendars,
  };
}

export function parseSseChunk(buffer: string): { events: SseParsedEvent[]; rest: string } {
  const events: SseParsedEvent[] = [];
  const parts = buffer.split(/\n\n/);
  const rest = parts.pop() || '';
  for (const part of parts) {
    let ev = 'message';
    const dataLines: string[] = [];
    for (const line of part.split(/\r?\n/)) {
      if (line.startsWith('event:')) ev = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length) {
      const raw = dataLines.join('\n');
      try {
        events.push({ event: ev, data: JSON.parse(raw) });
      } catch {
        events.push({ event: ev, data: { raw } });
      }
    }
  }
  return { events, rest };
}
