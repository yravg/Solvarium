// WF-T20 "first days, hand-over and review rounds": the chat answers of the people workflows (WORK-12..WORK-20). This file is the pure part:
// the wording of each route and the answer texts; agent/peopleApp.js is the app glue (reads the chat, the activity log, the team comments,
// the accepted review notes and the Spider source), loaded on demand by state/agentChat.js agentSend. Nothing here edits the schedule:
// a change a note or comment states becomes a proposal through agent.js resolveEditIntent, applied only by the planner's Accept.
//
// Contract
//   PEOPLE_ROUTES  [{ key, tool, test(msg) -> bool }]   checked in order, the first match wins; `tool` is the agent/tiers.js tool the turn gates on
//   routePeople(msg) -> key | null                       pure, wording only (the glue may still answer null: nothing to answer from); routeOf(key) -> route
//   pendingProposals(msgs) -> [{ t, summary, edits, at, delta, unit, mode, ids }]   the chat's cards still pending (oldest first; a Plan card,
//       planOnly, is review only and left out); at = 'YYYY-MM-DD HH:MM' in UTC of the card's time stamp; delta / unit = the card's own impact
//   queueText(pending, decided) -> markdown                decided = activity log rows [{ at, user, message }] (normalizeRow shape), newest last
//   p6Lookup(msg, menus) -> [{ path, sc, s, n, ids }]      the P6 menu rows the message names (menus = workspace/p6mode/menu.js MENUS), best first
//   termLookup(msg, terms) -> [term]                       glossary rows (workspace/logic/glossary.js TERMS + EXTRA_TERMS) a term question names
//   vocabText(msg, { rows, terms, clash }) -> { text, opens: [{ feature }] } | null
//   commentsText({ rows, project, scope }) -> { text, open: [root], ids }   rows = server/collab.mjs comments ({ id, target, author, body, at,
//       parentId }); an open comment is a root with no reply (the server has no resolved flag; ASSUMED: a reply answers it)
//   notesText(notes, project) -> { text, ids }            notes = ext.F65.notes ({ activityId: [{ text, by, at }] }), the notes accepted in Publish
//   spiderText({ name, cpm, rsc, only, warnings }) -> markdown   cpm = spiderParity, rsc = spiderParityRsc (or null), only = fidelity.js spiderOnly
//   SHARE_TEXT(version) -> markdown                       the read-only page path (F65 Publish) and the way notes come back
// Units: impact deltas in the unit of the card (working days on the day grid); parity tolerance in hours (spiderParity tolH).
// Refusals: nothing throws; a message no route knows gives null.

export interface PeopleRouteSpec {
  key: 'spider' | 'queue' | 'notes' | 'comments' | 'share' | 'vocab';
  tool: string;
  test: (m: string) => boolean;
}

export interface PendingProposalSummary {
  t: number;
  summary: string;
  edits: number;
  at: string;
  delta: number | null;
  unit: string;
  mode: string;
  ids: string[];
}

export interface P6MenuLookupRow {
  path: string;
  sc: string;
  s: string;
  n: string;
  ids: string[];
}

export interface GlossaryTermEntry {
  id: string;
  spider: string | null;
  p6: string | null;
  msp: string | null;
  sm?: string;
  field?: string;
  status: string;
  story?: string;
  words?: string[];
}

const ASK_FOR = /^\s*(?:how\s+(?:do|can|to)|which\s+(?:screen|window|tab|menu))\b/i; // "how do I approve" is the catalogue's
const SPIDER_MATCH = /\b(?:match(?:es)?|same\s+as|agree\w*|parity|reproduc\w*)\b[^?.!]{0,40}\bspider\b|\bspider\b[^?.!]{0,40}\b(?:match(?:es)?|parity|fidelity|agree\w*|stored\s+values?)\b|\b(?:what|which)\b[^?.!]{0,20}\b(?:did\s+not|didn'?t|not)\s+(?:carry|come\s+over|import|survive)\b/i;
const QUEUE = /\b(?:approval\s+queue|waiting\s+for\s+(?:my\s+|an?\s+|the\s+)?(?:approval|decision|sign[- ]?off)|send\b[^?.!]{0,30}\bfor\s+approval|for\s+(?:my\s+|lead'?s?\s+)?approval)\b|\bpending\s+(?:proposals?|changes|edits)\b|\b(?:who|when)\b[^?.!]{0,20}\b(?:approved|accepted)\b|\bproposals?\b[^?.!]{0,20}\b(?:pending|waiting|open|to\s+approve)\b/i;
const NOTES = /\b(?:review(?:er)?'?s?\s+|client'?s?\s+)?notes?\b[^?.!]{0,30}\b(?:came\s+back|come\s+back|returned|received|back\s+from)\b|\bsummar\w*\b[^?.!]{0,25}\b(?:review(?:er)?'?s?\s+|client'?s?\s+)?notes\b|\b(?:review|reviewer'?s?)\s+notes\b/i;
const COMMENTS = /\b(?:open|unresolved|unanswered|outstanding)\s+comments?\b|\bcomments?\b[^?.!]{0,30}\b(?:still\s+open|open|unanswered|unresolved)\b|\bapply\b[^?.!]{0,40}\bcomment\b/i;
const SHARE = /\bshare\b[^?.!]{0,50}\b(?:review|read[- ]only|client|link|view|pm|owner|reviewer)\b|\bread[- ]only\s+(?:view|page|link|copy|version)\b|\bwithout\s+(?:a\s+)?(?:licen[cs]e|p6|software)\b|\bpublish\b[^?.!]{0,40}\b(?:for\s+review|to\s+the\s+client|read[- ]only)\b/i;
const P6 = /\b(?:p6|primavera)\b/i, SPIDER = /\bspider(?:\s+project)?\b/i;
const CUE = (w: string): RegExp => new RegExp('\\b(?:in|from|like|as\\s+in|with|than)\\s+(?:' + w + ')\\b|\\b(?:' + w + ")(?:'s|\\s+(?:term|word|calls?|called|menu|mode|shortcut|command|name|users?))\\b", 'i');
const P6_CUE = CUE('p6|primavera'), SPIDER_CUE = CUE('spider(?:\\s+project)?');
const MENU_PATH = /\b([A-Z][A-Za-z]+)\s*>\s*([A-Za-z][A-Za-z .]{1,40})/;
const P6_KEY = /\b(?:shift|ctrl|alt)\+f\d{1,2}\b|\b[a-z]{3,}\s+f[1-9]\b(?![\d.])/i; // "Schedule F9", "Shift+F9"; a bare "F12" is the feature F12 (the catalogue's)
const VOCAB_ASK = /\b(?:where|what|which|how|is\s+there|do\s+you\s+have|i'?d|i\s+would|equivalent|called|mean|di\s*mana|apa)\b/i;
const NOT_VOCAB = /#|\b(?:export|import|convert|save|send|upload)\b/i; // "TF of #A12" is a data question; "how do I export to P6" is the catalogue's / the export route's
const TERM_Q = /^\s*(?:what(?:'s|\s+is|\s+are|\s+does)|where(?:'s|\s+is|\s+are|\s+do\s+i\s+find)|explain)\s+(?:the\s+|a\s+|an\s+)?([a-z][a-z .'/-]{1,30}?)\s*(?:\s+(?:mean|in\s+solvarium|here|in\s+this\s+app|called\s+here))?\s*\??\s*$/i;

// terms the glossary (F27) leaves out or states too coarsely for a chat answer; each place checked in this repository
export const EXTRA_TERMS: readonly GlossaryTermEntry[] = [
  { id: 'tf', spider: 'Reserve', p6: 'Total Float', msp: 'Total slack', sm: 'Total float (TF): late start minus early start, in working days of the activity\'s calendar. It is the TF column of the Gantt; ask "what is the total float of #<id>?" in the chat', field: 'TF = LS − ES', status: 'built', words: ['tf', 'total float', 'float', 'reserve', 'slack'] },
  { id: 'ff', spider: 'Free reserve', p6: 'Free Float', msp: 'Free slack', sm: 'Free float (FF): what an activity can slip before it moves a successor; on a Spider project the Spider engine computes it in hours', field: 'FF', status: 'built', words: ['ff', 'free float', 'free reserve', 'free slack'] },
  { id: 'wbs', spider: 'Phase / structure', p6: 'WBS', msp: 'Outline / summary task', sm: 'The WBS: each activity carries its WBS path; the Gantt groups and rolls up by it (Project > WBS in P6 Mode opens the WBS tree)', field: 'activity.wbs', status: 'built', words: ['wbs', 'work breakdown structure', 'work breakdown'] },
  { id: 'volume_lag', spider: 'Volume lag', p6: null, msp: null, sm: 'A volume lag of a Spider file is kept on the Spider engine: the lag is a share of the reference activity\'s volume and scales with its current duration (io/spider.js import, Spider Mode). The day-grid engine and P6 files have whole-day lags only, so an XER export writes no volume lag', field: 'Spider link lag in volume', status: 'partial', words: ['volume lag', 'volume lags', 'lag in volume'] },
  { id: 'volume', spider: 'Volume, Unit of vol', p6: 'Quantity (UDF)', msp: null, sm: 'Volumes come in and go out with Spider JSON and the Spider tables (TSV) and the Spider engine schedules with them; XER and P6 XML carry no volume (F45 Interchange fidelity lists it as lost there)', field: 'Spider source volumes', status: 'partial', words: ['volume', 'volumes', 'unit of volume'] },
  { id: 'loe', spider: 'Hammock', p6: 'Level of Effort', msp: null, sm: 'Level of effort (LOE): an activity of kind LOE spans its predecessors and successors; a Spider hammock is scheduled by the Spider engine', field: "kind: 'LOE'", status: 'partial', words: ['loe', 'level of effort', 'hammock'] },
];
const EXTRA_WORDS = new Set(EXTRA_TERMS.flatMap((t) => t.words || []));

const vocabTest = (m: string): boolean => {
  if (NOT_VOCAB.test(m)) return false;
  if ((P6_CUE.test(m) || SPIDER_CUE.test(m) || MENU_PATH.test(m) || P6_KEY.test(m)) && VOCAB_ASK.test(m)) return true;
  const g = TERM_Q.exec(m);
  return !!g && EXTRA_WORDS.has(g[1].trim().toLowerCase().replace(/\s+/g, ' '));
};

export const PEOPLE_ROUTES: readonly PeopleRouteSpec[] = [
  { key: 'spider', tool: 'q', test: (m) => SPIDER_MATCH.test(m) && !ASK_FOR.test(m) },
  { key: 'queue', tool: 'q', test: (m) => QUEUE.test(m) && !ASK_FOR.test(m) },
  { key: 'notes', tool: 'q', test: (m) => NOTES.test(m) && !ASK_FOR.test(m) },
  { key: 'comments', tool: 'q', test: (m) => COMMENTS.test(m) && !ASK_FOR.test(m) && !/\b(?:answer|respond|reply)\b[^?.!]{0,20}\b(?:these|this|the)\s+comments?\b/i.test(m) }, // "answer these comments" is the attached register's (draftChat.js)
  { key: 'share', tool: 'help', test: (m) => SHARE.test(m) && !/\bshare\s+of\b/i.test(m) },
  { key: 'vocab', tool: 'kb_answer', test: vocabTest },
];
export const routeOf = (key: string): PeopleRouteSpec | null => PEOPLE_ROUTES.find((r) => r.key === key) || null;
export const routePeople = (msg: string): PeopleRouteSpec['key'] | null => { const m = String(msg || ''); return (PEOPLE_ROUTES.find((r) => r.test(m)) || {} as Partial<PeopleRouteSpec>).key || null; };

// ------------------------------------------------------------------ WORK-14 approvals: the chat's pending cards and who decided
const stamp = (t: unknown): string => { const d = new Date(Math.floor(Number(t) || 0)); return Number.isFinite(d.getTime()) && t ? d.toISOString().slice(0, 16).replace('T', ' ') : ''; };
export function pendingProposals(msgs: ReadonlyArray<Record<string, any>> | null | undefined): PendingProposalSummary[] {
  return (msgs || []).filter((m) => m && m.proposal && m.proposal.status === 'pending' && !m.proposal.planOnly).map((m) => {
    const p = m.proposal, im = p.impact || null, edits: Array<Record<string, any>> = p.edits || p.rows || [];
    return { t: m.t, summary: String(p.summary || 'Proposal').replace(/\.\s*$/, ''), edits: p.editCount != null ? p.editCount : edits.filter((e) => e.field !== 'warning').length, at: stamp(m.t),
      delta: im && typeof im.delta === 'number' ? im.delta : null, unit: (im && im.unit) || 'd', mode: m.mode || 'rules',
      ids: [...new Set<string>(edits.map((e) => e.activityId).filter((id) => id && id !== '—'))] };
  });
}
const sgn = (n: number): string => (n > 0 ? '+' + n : String(n));
const who = (mode: string): string => (/^llm:/.test(mode) ? 'Skedy (' + mode.slice(4) + ')' : 'Skedy (rules)');
export function queueText(pending: ReadonlyArray<PendingProposalSummary | Record<string, any>>, decided: ReadonlyArray<Record<string, any>> = []): string {
  const out: string[] = [];
  if (!pending.length) out.push('No proposal is waiting for a decision in this chat.');
  else {
    out.push('**' + pending.length + ' proposal' + (pending.length === 1 ? '** waits' : 's** wait') + ' for a decision in this chat (oldest first):');
    pending.forEach((p, i) => out.push((i + 1) + '. ' + p.summary + ' · ' + p.edits + ' edit' + (p.edits === 1 ? '' : 's') + (p.delta != null ? ' · finish ' + (p.delta ? sgn(p.delta) + ' ' + p.unit : 'unchanged') + ' if accepted alone' : '') + ' · proposed ' + (p.at ? p.at + ' UTC ' : '') + 'by ' + who(p.mode)));
    if (pending.length > 1) out.push('Each impact is measured alone against the schedule as it is now; together they are not the sum. Accept one, then ask again: the next card is measured on the changed schedule when you open it.');
  }
  const d = (decided || []).slice(-5);
  if (d.length) { out.push('', 'Last decisions in the activity log (F160):'); for (const r of d) out.push('- ' + String(r.at || '').slice(0, 16).replace('T', ' ') + ' ' + (r.user || 'local user') + ': ' + (r.message || r.subject || r.action)); }
  out.push('', 'Accept or Reject on each card decides it; Accept applies the edits as one undo step and the activity log records who accepted it and when (the signed-in name, else "local user").',
    'Sending a card to another person\'s queue is not built yet: proposals live in this browser\'s chat, so the lead approves them here. Source: the cards of this chat, impact from the engine CPM; decisions from the activity log.');
  return out.join('\n');
}

// ------------------------------------------------------------------ WORK-20 / 17 / 18 vocabulary: a P6 or Spider word answered with the Solvarium place
const STOP = new Set(['p6', 'primavera', 'spider', 'project', 'where', 'what', 'which', 'how', 'is', 'it', 'its', 'are', 'the', 'a', 'an', 'in', 'here', 'do', 'does', 'did', 'id', 'would', 'i', 'you', 'have', 'there', 'this', 'that', 'app', 'solvarium', 'find', 'can', 'use', 'menu', 'equivalent', 'called', 'mean', 'means', 'to', 'of', 'for', 'and', 'on', 'my', 'we', 'me', 'open', 'go', 'run', 'get', 'now', 'way', 'same', 'like', 'thing', 'option', 'command', 'button', 'function', 'feature', 'tool', 'dialog', 'screen', 'window', 'tab']);
const words = (s: unknown): string[] => String(s || '').toLowerCase().replace(/\.{3}/g, '').split(/[^a-z0-9+]+/).filter((w) => w.length > 1 && !STOP.has(w));
const fids = (s: unknown): string[] => [...new Set(String(s || '').match(/\bF\d{2,3}\b/g) || [])];
export function p6Lookup(msg: string, menus: ReadonlyArray<Record<string, any>> | null | undefined): P6MenuLookupRow[] {
  const m = String(msg || ''), path = MENU_PATH.exec(m), key = ((/(?:shift|ctrl|alt)\+f\d{1,2}\b|\bf(?:1[0-2]|[1-9])\b/i.exec((P6_KEY.exec(m) || [''])[0]) || [''])[0]).toLowerCase(), q = words(m).filter((w) => w !== key);
  const rows: Array<{ path: string; menu: string; cap: string; sc: string; s: string; n: string }> = [];
  const walk = (items: ReadonlyArray<Record<string, any>> | undefined, at: string, menu: string): void => {
    for (const x of items || []) {
      const p = at + ' > ' + x.cap;
      rows.push({ path: p, menu, cap: String(x.cap || '').replace(/\.{3}$/, ''), sc: x.sc || '', s: (x.gap && x.gap.s) || 'none', n: (x.gap && x.gap.n) || '' });
      walk(x.kids, p, menu);
    }
  };
  for (const M of menus || []) walk(M.items, M.name, M.name);
  const scored = rows.map((r) => {
    const cw = words(r.cap), hit = q.filter((w) => cw.some((c) => c === w || (w.length > 3 && c.startsWith(w.slice(0, -1))))).length;
    let s = cw.length ? hit / Math.max(cw.length, 1) + hit : 0;
    if (key && r.sc && r.sc.toLowerCase() === key) s += 3;
    if (path && r.menu.toLowerCase() === path[1].toLowerCase() && words(path[2]).some((w) => cw.some((c) => c.startsWith(w.slice(0, 4))))) s += 3;
    return { ...r, score: s };
  }).filter((r) => r.score >= 1).sort((a, b) => b.score - a.score || a.path.length - b.path.length || a.path.localeCompare(b.path));
  return scored.slice(0, scored.length && scored[0].score >= 3 ? 1 : 3).map(({ path: p, sc, s, n }) => ({ path: p, sc, s, n, ids: fids(n) }));
}
export function termLookup(msg: string, terms: ReadonlyArray<GlossaryTermEntry> | null | undefined): GlossaryTermEntry[] {
  const m = ' ' + String(msg || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ') + ' ';
  const has = (w: string | null | undefined): boolean => !!w && m.includes(' ' + String(w).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ');
  const extra = EXTRA_TERMS.filter((t) => (t.words || []).some(has)).sort((a, b) => Math.max(...(b.words || []).filter(has).map((w) => w.length)) - Math.max(...(a.words || []).filter(has).map((w) => w.length)));
  if (extra.length) return extra.slice(0, 1);
  const parts = (s: string | null | undefined): string[] => String(s || '').split(/[/,()·]+/).map((x) => x.trim()).filter((x) => x.length > 2);
  return (terms || []).filter((t) => [t.spider, t.p6, t.msp].flatMap(parts).some(has)).slice(0, 2);
}
const STATUS: Record<string, string> = { built: 'Solvarium has it', partial: 'Solvarium has part of it', na: 'Solvarium does not have it yet' };
const P6S: Record<string, string> = { yes: 'here', partly: 'partly here', no: 'not in Solvarium', none: 'not mapped yet' };
export function vocabText(
  msg: string,
  { rows = [], terms = [], clash = [] }: { rows?: ReadonlyArray<P6MenuLookupRow>; terms?: ReadonlyArray<GlossaryTermEntry>; clash?: ReadonlyArray<{ key: string; solv: string }> } = {},
): { text: string; opens: Array<{ feature: string }> } | null {
  const out: string[] = [], opens = new Set<string>();
  for (const r of rows) {
    out.push('**P6 ' + r.path.replace(/\s*\.{3}/g, '') + (r.sc ? ' (' + r.sc + ')' : '') + '**: ' + P6S[r.s] + (r.n ? '. ' + r.n : '') + '.');
    r.ids.forEach((id) => opens.add(id));
    const c = r.sc && (clash || []).find((x) => x.key.toLowerCase() === r.sc.toLowerCase());
    if (c) out.push('  The P6 shortcut ' + c.key + ' does something else here: ' + c.solv + '.');
  }
  for (const t of terms) {
    const from = [t.spider && 'Spider "' + t.spider + '"', t.p6 && 'P6 "' + t.p6 + '"', t.msp && 'MS Project "' + t.msp + '"'].filter(Boolean).join(', ');
    out.push('**' + (from || t.id) + '**: ' + (t.sm ? t.sm + (t.field ? ' (field ' + t.field + ')' : '') + '. ' : '') + STATUS[t.status] + (t.status === 'na' && t.story ? ' (story ' + t.story + ')' : '') + '.');
  }
  if (!out.length) return null;
  const p6 = rows.length || P6.test(msg), sp = SPIDER.test(msg);
  out.push('', (p6 ? 'Mode > Classic Layout puts the classic menu bar and shortcuts on top of Solvarium. ' : '') + (sp ? 'Mode > SDPM Layout puts the SDPM windows and menus on top. ' : '')
    + 'Source: ' + [rows.length && 'the P6 25.12 menu map (workspace/p6mode/menu.js)', terms.some((t) => !EXTRA_TERMS.includes(t)) && 'the term glossary (F27)', terms.some((t) => EXTRA_TERMS.includes(t)) && 'Skedy\'s term list (agent/peopleChat.js EXTRA_TERMS, each place checked in the app)'].filter(Boolean).join(' and ') + '.');
  return { text: out.join('\n'), opens: [...opens].map((feature) => ({ feature })) };
}

// ------------------------------------------------------------------ WORK-13 review round: open comments on activities (team server, F74)
const actOf = (target: unknown): string | null => (/^activity:(.+)$/.exec(String(target || '')) || [])[1] || null;
export function commentsText({ rows = [], project, scope = '' }: { rows?: ReadonlyArray<Record<string, any>>; project?: Record<string, any> | null; scope?: string }): { text: string; open: Array<Record<string, any>>; ids: string[] } {
  const acts: Array<Record<string, any>> = (project && project.activities) || [], byId = new Map(acts.map((a) => [String(a.id).replace(/[^\w.:-]/g, '_').slice(0, 80), a]));
  const roots = rows.filter((c) => c && c.parentId == null), replied = new Set(rows.filter((c) => c && c.parentId != null).map((c) => c.parentId));
  const sc = String(scope || '').toLowerCase().trim();
  const inScope = (c: Record<string, any>): boolean => { if (!sc) return true; const aid = actOf(c.target); const a = aid ? byId.get(aid) : null; const ph = (/^phase:(.+)$/.exec(c.target || '') || [])[1]; return Boolean((a && (String(a.wbs || '').toLowerCase().includes(sc) || String(a.id).toLowerCase() === sc)) || (ph && ph.toLowerCase().includes(sc))); };
  const open = roots.filter((c) => !replied.has(c.id) && inScope(c));
  const where = (c: Record<string, any>): string => { const aid = actOf(c.target); const a = aid ? byId.get(aid) : null; return a ? (a.name || a.id) + ' (' + a.id + ')' : c.target === 'schedule' ? 'the schedule' : String(c.target || '').replace(':', ' '); };
  const head = open.length ? '**' + open.length + ' open comment' + (open.length === 1 ? '' : 's') + '**' + (sc ? ' on ' + scope : '') + ' (no reply yet), of ' + roots.length + ' in all:' : 'No open comment' + (sc ? ' on ' + scope : '') + ': every one of the ' + roots.length + ' comments has a reply.';
  const list = open.slice(0, 20).map((c) => '- ' + (c.author || '?') + ', ' + String(c.at || '').slice(0, 10) + ', on ' + where(c) + ': ' + String(c.body || '').slice(0, 160));
  const ids = [...new Set(open.map((c) => { const aid = actOf(c.target); return aid ? byId.get(aid) : null; }).filter((a): a is Record<string, any> => Boolean(a)).map((a) => a.id as string))];
  return { text: [head, ...list, ...(open.length > 20 ? ['... ' + (open.length - 20) + ' more in Team (F74).'] : []), '', 'Source: the team comments of this schedule (F74 Team, server comments). Open = a comment nobody has replied to.'].join('\n'), open, ids };
}

// ------------------------------------------------------------------ WORK-12 share a read-only view; notes back
export const SHARE_TEXT = (version: string): string => ['**Publish (F65)** makes a read-only copy of ' + version + ' that opens in any browser, no licence: the Gantt pages, the activity table, the digest and a notes form, as one HTML page or an offline ZIP.',
  '1. Publish: pick the pack and the plan (CPM or levelled), then Download page (or ZIP) and send the file.',
  '2. For a link: add a hosting target in Publish (a plain web address you control) and Upload; the link is that address. Without one, there is no link: send the file.',
  '3. The reviewer writes notes per activity and sends the notes file back. In Publish, Notes back: load it and Accept notes (an activity id that is not in the schedule is listed, not added).',
  '4. Then ask me "summarise the review notes": I count them and turn each note that states a change (a duration, a date, a link) into a proposal with Accept / Reject. Nothing changes before your Accept.'].join('\n');
export function notesText(notes: Record<string, ReadonlyArray<Record<string, any>>> | null | undefined, project: Record<string, any> | null | undefined): { text: string; ids: string[]; rows: Array<Record<string, any>> } {
  const acts = new Map<string, Record<string, any>>(((project && project.activities) || []).map((a: any) => [a.id, a])), rows: Array<Record<string, any>> = [];
  for (const [id, list] of Object.entries(notes || {})) for (const n of list || []) rows.push({ id, ...n });
  rows.sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')) || String(a.id).localeCompare(String(b.id)));
  const by = [...new Set(rows.map((r) => r.by).filter(Boolean))], ids = [...new Set(rows.map((r) => r.id as string))].filter((id) => acts.has(id));
  if (!rows.length) return { text: 'No review notes are on this schedule yet. Notes come back through Publish (F65), Notes back: load the reviewer\'s notes file and Accept notes, then ask again.', ids: [], rows };
  const head = '**' + rows.length + ' review note' + (rows.length === 1 ? '' : 's') + '** on ' + ids.length + ' activit' + (ids.length === 1 ? 'y' : 'ies') + (by.length ? ' from ' + by.join(', ') : '') + ':';
  const list = rows.slice(0, 20).map((r) => '- ' + (acts.has(r.id) ? (acts.get(r.id)!.name || r.id) + ' (' + r.id + ')' : r.id) + (r.by ? ', ' + r.by : '') + (r.at ? ', ' + r.at : '') + ': ' + String(r.text).slice(0, 160));
  return { text: [head, ...list, ...(rows.length > 20 ? ['... ' + (rows.length - 20) + ' more in Publish, Notes.'] : [])].join('\n'), ids, rows };
}

// ------------------------------------------------------------------ WORK-18 a Spider file: does Solvarium reproduce what Spider stored?
const when = (t: number): string => { const d = new Date(t); return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 16).replace('T', ' ') : 'n/a'; };
const STATE: Record<string, string> = { passed: 'matches', failed: 'does not match', edited: 'cannot be judged: the schedule was edited after the import, so the stored values describe the file before the edits', stale: 'cannot be judged: the Spider source no longer describes the schedule', nothing: 'cannot be judged: the file carries no values Spider calculated' };
export function spiderText({ name = 'the schedule', cpm = null, rsc = null, only = null, warnings = [] }: { name?: string; cpm?: Record<string, any> | null; rsc?: Record<string, any> | null; only?: { list?: Array<Record<string, any>> } | null; warnings?: readonly string[] }): string {
  if (!cpm) return 'The open schedule has no Spider source, so there is nothing Spider calculated to compare with. Open the Spider file (.sprj, Spider JSON or the Spider tables) in Projects, Open file, then ask again.';
  const out: string[] = [], fin = (cpm.project || []).find((x: any) => x.f === 'finish'), rf = rsc && (rsc.project || []).find((x: any) => x.f === 'finish');
  out.push('**' + name + '**, the Spider calculation of Solvarium against the values Spider stored in the file (tolerance ' + cpm.tolH + ' h):');
  out.push('- Without levelling: ' + STATE[cpm.state] + (cpm.rows.length ? '; ' + cpm.activities[0] + ' of ' + cpm.activities[1] + ' activities within the tolerance (' + cpm.pct + ' %)' : '') + '.');
  if (fin) out.push('- Project finish: Solvarium ' + when(fin.live) + ', Spider ' + when(fin.exp) + (fin.ok ? ' (equal within the tolerance).' : ' (' + Math.round(fin.d * 10) / 10 + ' h apart).'));
  if (rsc) out.push('- With resource levelling (RCS): ' + STATE[rsc.state] + '; ' + rsc.activities[0] + ' of ' + rsc.activities[1] + ' activities' + (rf ? ', finish Solvarium ' + when(rf.live) + ' against Spider ' + when(rf.exp) : '') + (rsc.options && rsc.options.field ? ' (priority ' + rsc.options.field + ' ' + (rsc.options.direction || '') + ')' : '') + '.');
  if (cpm.staleExport) out.push('- The stored dates predate the file\'s own data date (exported at another data date), which explains the misses.');
  const miss = cpm.rows.filter((r: any) => !r.ok).slice(0, 5);
  if (miss.length) out.push('- First differences: ' + miss.map((r: any) => r.code + ' ' + r.misses.map((c: any) => c.f + (c.kind === 'flag' ? '' : ' ' + Math.round(c.d * 10) / 10 + ' h')).join(', ')).join('; ') + '.');
  const kept = only && only.list ? only.list : [];
  if (kept.length) out.push('- Carried, not scheduled (kept and written back on export): ' + kept.slice(0, 8).map((x: any) => x.label || x.name || x.id || String(x)).join(', ') + (kept.length > 8 ? ' and ' + (kept.length - 8) + ' more' : '') + '.');
  if ((warnings || []).length) out.push('- Import notes (' + warnings.length + '): ' + warnings.slice(0, 3).join('; ') + (warnings.length > 3 ? '; ...' : '') + '.');
  out.push('', 'Source: the in-app Spider parity check (analysis/parity/spiderParity.js) and the interchange fidelity list (F45). Every format and what it carries: Interchange fidelity (F45).');
  return out.join('\n');
}
