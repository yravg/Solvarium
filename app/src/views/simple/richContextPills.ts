import { ROSTER } from '../../agent/roster.ts';
import { parseSegments, pillText } from '../../agent/mentions.js';
import type {
  ChatActionBlock,
  ContextPillKind,
  ParsedContextPill,
  RichAtCandidate,
  RichMentionEntity,
  RichMentionGroups,
} from './chatBlockTypes.ts';

const AT_TOKEN_RE = /(^|[\s([{])@([A-Za-z0-9][A-Za-z0-9:_.-]{0,60})(?=$|[\s.,;:!?)\]}])/g;
const TRAILING_AT_RE = /(?:^|[\s([{])@([A-Za-z0-9:_.-]{0,60})$/;

export function slugifyRef(raw: string): string {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'item';
}

export function buildSimpleMentionGroups(project: any): RichMentionGroups {
  const activities = Array.isArray(project?.activities) ? project.activities : [];
  const resources = Array.isArray(project?.resources) ? project.resources : [];
  const actList: RichMentionEntity[] = activities.slice(0, 80).map((a: any) => ({
    key: 'act:' + a.id,
    kind: 'activity',
    insert: pillText(String(a.id)),
    label: `${a.id} ${a.name || ''}`.trim(),
    title: String(a.id),
    detail: `${a.name || ''}${a.dur != null ? ` · ${a.dur}d` : ''}`.trim(),
  }));

  const wbsMap = new Map<string, number>();
  for (const a of activities) {
    const w = String(a.wbs || '').trim();
    if (w) wbsMap.set(w, (wbsMap.get(w) || 0) + 1);
  }
  const wbsList: RichMentionEntity[] = [...wbsMap.entries()].map(([w, count]) => ({
    key: 'wbs:' + w,
    kind: 'wbs',
    insert: pillText(w),
    label: w,
    title: w,
    detail: `${count} activit${count === 1 ? 'y' : 'ies'}`,
  }));

  const resList: RichMentionEntity[] = resources.map((r: any) => ({
    key: 'res:' + r.id,
    kind: 'resource',
    insert: pillText(String(r.id)),
    label: `${r.id} ${r.name || ''}`.trim(),
    title: String(r.id),
    detail: `${r.name || r.id} · cap ${r.cap ?? r.limit ?? '—'}/d`,
  }));

  const codeSet = new Set<string>();
  for (const a of activities) {
    if (a.code) codeSet.add(String(a.code));
    if (a.codes && typeof a.codes === 'object') {
      for (const v of Object.values(a.codes)) {
        if (v) codeSet.add(String(v));
      }
    }
  }
  const codeList: RichMentionEntity[] = [...codeSet].slice(0, 40).map((c) => ({
    key: 'code:' + c,
    kind: 'code',
    insert: pillText(c),
    label: c,
    title: c,
    detail: 'Activity code',
  }));

  return { activity: actList, wbs: wbsList, resource: resList, code: codeList };
}

export function buildScenarioAtItems(scenarios: any[] = []): RichAtCandidate[] {
  const seen = new Set<string>();
  const out: RichAtCandidate[] = [];
  for (const sc of scenarios || []) {
    if (!sc) continue;
    const rawId = sc.id ? String(sc.id) : slugifyRef(sc.name || 'scenario');
    const tokenId = 'scenario:' + slugifyRef(rawId);
    if (seen.has(tokenId)) continue;
    seen.add(tokenId);
    const finishInfo = sc.valueEval?.finishWd != null ? `${sc.valueEval.finishWd} wd` : (sc.dataDate || 'Scenario');
    out.push({
      id: tokenId,
      name: String(sc.name || rawId),
      domain: `Scenario · ${finishInfo}`,
      kind: 'scenario',
      pillKind: 'scenario',
      inApp: true,
      badge: 'Scenario',
      token: '@' + tokenId,
    });
  }
  return out;
}

export function buildRunAtItems(blocks: ChatActionBlock[] = []): RichAtCandidate[] {
  const out: RichAtCandidate[] = [];
  const seen = new Set<string>();
  const recent = [...(blocks || [])].slice(-12).reverse();
  for (const b of recent) {
    if (!b || !b.id) continue;
    const shortId = String(b.id).replace(/[^A-Za-z0-9_-]/g, '').slice(-10) || 'run';
    const tokenId = 'run:' + shortId;
    if (seen.has(tokenId)) continue;
    seen.add(tokenId);
    out.push({
      id: tokenId,
      name: b.title || b.inputSummary || shortId,
      domain: `Previous run · ${b.status}`,
      kind: 'run',
      pillKind: 'run',
      inApp: true,
      badge: 'Run',
      token: '@' + tokenId,
    });
  }
  return out;
}

export function buildRichAtCandidates(opts: {
  query?: string;
  roster?: any[];
  scenarios?: any[];
  blocks?: ChatActionBlock[];
}): RichAtCandidate[] {
  const f = String(opts.query || '').toLowerCase().trim();
  const roster = Array.isArray(opts.roster) ? opts.roster : ROSTER;
  const specialists: RichAtCandidate[] = roster.map((a: any) => ({
    id: String(a.id),
    name: String(a.name || a.id),
    domain: String(a.domain || ''),
    kind: a.kind === 'app' ? 'app' : 'team',
    pillKind: 'specialist',
    inApp: a.inApp !== false,
    badge: 'Specialist',
    token: '@' + a.id,
  }));
  const scenarios = buildScenarioAtItems(opts.scenarios || []);
  const runs = buildRunAtItems(opts.blocks || []);
  const all = [...specialists, ...scenarios, ...runs];
  if (!f) return all;
  return all.filter((item) =>
    item.id.toLowerCase().includes(f) ||
    item.name.toLowerCase().includes(f) ||
    item.domain.toLowerCase().includes(f) ||
    item.pillKind.includes(f)
  );
}

export function richAtQuery(value: string): string | null {
  const m = String(value || '').match(TRAILING_AT_RE);
  return m ? m[1] : null;
}

export function applyRichAtPick(value: string, id: string): string {
  return String(value || '').replace(/(^|[\s([{])@([A-Za-z0-9:_.-]{0,60})$/, (_, pre) => `${pre}@${id} `);
}

export function classifyHashToken(rawVal: string, project: any): ContextPillKind {
  const val = String(rawVal || '').trim().toLowerCase();
  const acts = Array.isArray(project?.activities) ? project.activities : [];
  if (acts.some((a: any) => String(a.id || '').toLowerCase() === val)) return 'activity';
  const resources = Array.isArray(project?.resources) ? project.resources : [];
  if (resources.some((r: any) => String(r.id || '').toLowerCase() === val || String(r.name || '').toLowerCase() === val)) {
    return 'resource';
  }
  if (acts.some((a: any) => String(a.wbs || '').toLowerCase() === val)) return 'wbs';
  return 'code';
}

export function classifyAtToken(rawId: string, roster = ROSTER): ContextPillKind | null {
  const id = String(rawId || '').toLowerCase();
  if (id.startsWith('scenario:')) return 'scenario';
  if (id.startsWith('run:')) return 'run';
  if (roster.some((a: any) => String(a.id).toLowerCase() === id)) return 'specialist';
  return null;
}

export function splitRichAtMentions(
  text: string,
  extraIds: Iterable<string> = [],
  roster = ROSTER
): Array<{ type: 'text' | 'agent'; value: string; pillKind?: 'specialist' | 'scenario' | 'run' }> {
  const s = String(text || '');
  const known = new Set<string>(roster.map((a: any) => String(a.id).toLowerCase()));
  for (const id of extraIds) known.add(String(id).toLowerCase());
  const out: Array<{ type: 'text' | 'agent'; value: string; pillKind?: 'specialist' | 'scenario' | 'run' }> = [];
  const pushText = (v: string) => {
    if (!v) return;
    const prev = out[out.length - 1];
    if (prev && prev.type === 'text') prev.value += v;
    else out.push({ type: 'text', value: v });
  };
  let last = 0;
  let m: RegExpExecArray | null;
  AT_TOKEN_RE.lastIndex = 0;
  while ((m = AT_TOKEN_RE.exec(s))) {
    const at = m.index + m[1].length;
    const raw = m[2];
    const lc = raw.toLowerCase();
    const isDynamic = lc.startsWith('scenario:') || lc.startsWith('run:');
    const isEnd = at + 1 + raw.length === s.length;
    if ((!known.has(lc) && !isDynamic) || isEnd) continue;
    pushText(s.slice(last, at));
    const pillKind: 'specialist' | 'scenario' | 'run' = lc.startsWith('scenario:')
      ? 'scenario'
      : (lc.startsWith('run:') ? 'run' : 'specialist');
    out.push({ type: 'agent', value: raw, pillKind });
    last = at + 1 + raw.length;
  }
  pushText(s.slice(last));
  return out.filter((x) => x.value !== '');
}

export function extractRichPills(
  text: string,
  opts: { project?: any; scenarios?: any[]; blocks?: ChatActionBlock[]; roster?: any[] } = {}
): ParsedContextPill[] {
  const roster = Array.isArray(opts.roster) ? opts.roster : ROSTER;
  const pills: ParsedContextPill[] = [];
  const seen = new Set<string>();
  const add = (pill: ParsedContextPill) => {
    const key = `${pill.kind}:${pill.id.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    pills.push(pill);
  };

  for (const seg of parseSegments(text + ' ')) {
    if (seg.type === 'mention') {
      const kind = classifyHashToken(seg.value, opts.project);
      add({ kind, token: pillText(seg.value), id: seg.value, label: '#' + seg.value });
    }
  }

  AT_TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  const src = String(text || '');
  while ((m = AT_TOKEN_RE.exec(src))) {
    const id = m[2];
    const kind = classifyAtToken(id, roster);
    if (!kind) continue;
    add({ kind, token: '@' + id, id: id.toLowerCase(), label: '@' + id });
  }

  return pills;
}

export function extractSpecialistIds(text: string, roster = ROSTER): string[] {
  const pills = extractRichPills(text, { roster });
  return pills.filter((p) => p.kind === 'specialist').map((p) => p.id);
}

export interface ResolvedPromptContext {
  cleanPrompt: string;
  pills: ParsedContextPill[];
  activities: any[];
  wbsNames: string[];
  resources: any[];
  scenarios: any[];
  runs: ChatActionBlock[];
  specialistIds: string[];
  contextSummaryLines: string[];
  sourceIds: string[];
}

export function resolvePromptContext(
  rawText: string,
  opts: { project?: any; scenarios?: any[]; blocks?: ChatActionBlock[]; roster?: any[] } = {}
): ResolvedPromptContext {
  const pills = extractRichPills(rawText, opts);
  const project = opts.project || {};
  const allActs = Array.isArray(project.activities) ? project.activities : [];
  const allRes = Array.isArray(project.resources) ? project.resources : [];
  const allScens = Array.isArray(opts.scenarios) ? opts.scenarios : [];
  const allBlocks = Array.isArray(opts.blocks) ? opts.blocks : [];

  const activities: any[] = [];
  const wbsNames: string[] = [];
  const resources: any[] = [];
  const scenarios: any[] = [];
  const runs: ChatActionBlock[] = [];
  const specialistIds: string[] = [];
  const lines: string[] = [];
  const sourceIds: string[] = [];

  for (const p of pills) {
    if (p.kind === 'activity') {
      const a = allActs.find((x: any) => String(x.id).toLowerCase() === p.id.toLowerCase());
      if (a) {
        activities.push(a);
        sourceIds.push(String(a.id));
        lines.push(`${a.id} ${a.name} · ${a.dur ?? 0}d · ${a.pct ?? 0}%`);
      }
    } else if (p.kind === 'wbs') {
      wbsNames.push(p.id);
      const matched = allActs.filter((x: any) => String(x.wbs || '').toLowerCase() === p.id.toLowerCase());
      for (const a of matched.slice(0, 6)) sourceIds.push(String(a.id));
      lines.push(`WBS ${p.id} (${matched.length} activities)`);
    } else if (p.kind === 'resource') {
      const r = allRes.find((x: any) => String(x.id).toLowerCase() === p.id.toLowerCase() || String(x.name || '').toLowerCase() === p.id.toLowerCase());
      if (r) {
        resources.push(r);
        lines.push(`Resource ${r.id} (${r.name || r.id}, cap ${r.cap ?? r.limit ?? '—'}/d)`);
      }
    } else if (p.kind === 'scenario') {
      const slug = p.id.replace(/^scenario:/, '');
      const sc = allScens.find((x: any) => slugifyRef(x.id || x.name || '') === slug || slugifyRef(x.name || '') === slug);
      if (sc) {
        scenarios.push(sc);
        lines.push(`Scenario ${sc.name}${sc.valueEval?.finishWd != null ? ` (${sc.valueEval.finishWd} wd)` : ''}`);
      } else {
        lines.push(`Scenario @${p.id}`);
      }
    } else if (p.kind === 'run') {
      const ref = p.id.replace(/^run:/, '');
      const blk = allBlocks.find((b) => String(b.id).toLowerCase().endsWith(ref) || String(b.id).toLowerCase() === ref);
      if (blk) {
        runs.push(blk);
        lines.push(`Run ${blk.title}: ${blk.summary.slice(0, 90)}`);
      }
    } else if (p.kind === 'specialist') {
      specialistIds.push(p.id);
    }
  }

  let cleanPrompt = String(rawText || '');
  for (const p of pills) {
    if (p.kind === 'specialist' || p.kind === 'scenario' || p.kind === 'run' || p.kind === 'activity' || p.kind === 'wbs' || p.kind === 'resource') {
      const esc = p.token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      cleanPrompt = cleanPrompt.replace(new RegExp(`(^|[\\s([{])${esc}(?=$|[\\s.,;:!?)\\]}])`, 'gi'), '$1');
    }
  }
  cleanPrompt = cleanPrompt.replace(/[ \t]{2,}/g, ' ').replace(/^[\s,:;-]+/, '').trim();

  return {
    cleanPrompt,
    pills,
    activities,
    wbsNames,
    resources,
    scenarios,
    runs,
    specialistIds,
    contextSummaryLines: lines,
    sourceIds: [...new Set(sourceIds)],
  };
}
