// AUTO-DASH step 5 (AD-20): the model drafts a new template as JSON in the grammar shape of templateGen.ts. A draft is used only after
// schema -> coercion (allowed forms, catalogue ids; the source always comes from the catalogue row) -> fill -> gatePage. A rejected draft
// goes back to the model with the reasons for MAX_REPAIRS bounded repair tries; then the user sees the reasons. The result is a pending
// dashboard proposal (the dashTurn shape): nothing reaches the board before Accept. The model is an injected async function, so tests
// pass a recorded one and no model call happens there.
//
//   draft: { name, question?, audience?, kind?, slots: [{ catalogue: 'C38', form?, label, period?, target?, vs? }] }  (7-9 slots, status first)
import { CATALOGUE } from './catalogue.ts';
import { normalizeDescription, FORM_KEYS, PERIODS } from './describe.js';
import { gatePage } from './gate.ts';
import type { GateResult } from './gate.ts';
import { fillTile, AUDIENCES, KINDS } from './templateGen.ts';
import { boardsOf, newPage } from './board.ts';
import type { BoardPage, WidgetLayout } from './board.ts';
import { dashHash } from './tools.js';

export interface DraftSlot {
  catalogue: string;
  form: string;
  label: string;
  layout?: WidgetLayout;
  period?: string;
  target?: number;
  vs?: string;
}

export interface CheckedDraft {
  name: string;
  question: string;
  audience: string;
  kind: string;
  slots: DraftSlot[];
}

export type CheckDraftResult = { ok: true; draft: CheckedDraft } | { ok: false; reasons: string[] };

export const MAX_REPAIRS = 1, MAX_PAGES = 20; // MAX_PAGES = board.ts / tools.js keep 20 pages
const CAT: Record<string, any> = Object.fromEntries(CATALOGUE.map(c => [c.id, c.description]));
const STATUS = new Set(['kpi', 'kpispark', 'bullet']);
const UNSAFE = /[<>]|javascript:|\bon\w+\s*=|[\u0000-\u001f]/i; // a label is plain text; markup or a handler is refused, not escaped
const lc = (x: unknown): string => String(x == null ? '' : x).toLowerCase().trim();

/** model text or object -> { ok, draft } | { ok: false, reasons } (unknown keys dropped, every field checked) */
export function checkDraft(input: unknown, { min = 7, max = 9 }: { min?: number; max?: number } = {}): CheckDraftResult { // recreate (recreate.ts) keeps the source's tile count: min 1, max 12
  let d: any = input;
  if (typeof d === 'string') { try { d = JSON.parse(d.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { return { ok: false, reasons: ['the draft is not JSON'] }; } }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return { ok: false, reasons: ['the draft must be one JSON object'] };
  const reasons: string[] = [], text = (x: unknown, what: string, cap: number): string => {
    if (typeof x !== 'string' || !x.trim()) { reasons.push(what + ' is missing'); return ''; }
    if (UNSAFE.test(x)) { reasons.push(what + ' holds markup or script; use plain words'); return ''; }
    return x.trim().slice(0, cap);
  };
  const name = text(d.name, 'name', 120);
  const audience = d.audience == null ? 'planner' : AUDIENCES.some(a => a.id === lc(d.audience)) ? lc(d.audience) : (reasons.push('unknown audience ' + JSON.stringify(String(d.audience).slice(0, 40))), '');
  const kind = d.kind == null ? 'building' : KINDS.some(k => k.id === lc(d.kind)) ? lc(d.kind) : (reasons.push('unknown kind ' + JSON.stringify(String(d.kind).slice(0, 40))), '');
  if (!Array.isArray(d.slots) || d.slots.length < min || d.slots.length > max) return { ok: false, reasons: [...reasons, 'slots must be a list of ' + min + '-' + max + ' tiles'] };
  const slots = d.slots.map((s: any, i: number): DraftSlot | null => {
    const at = 'tile ' + (i + 1);
    if (!s || typeof s !== 'object') { reasons.push(at + ' is not an object'); return null; }
    const cat = String(s.catalogue || '').toUpperCase();
    if (!CAT[cat]) { reasons.push(at + ': unknown catalogue id ' + JSON.stringify(String(s.catalogue).slice(0, 20))); return null; }
    const form = s.form == null ? CAT[cat].form : lc(s.form);
    if (!FORM_KEYS.includes(form)) { reasons.push(at + ': unknown form ' + JSON.stringify(String(s.form).slice(0, 30))); return null; }
    if (s.period != null && !PERIODS.includes(lc(s.period))) { reasons.push(at + ': unknown period ' + JSON.stringify(String(s.period).slice(0, 20))); return null; }
    const label = text(s.label, at + ' label', 40); if (!label) return null;
    const vs = s.vs == null ? undefined : text(s.vs, at + ' vs', 20) || undefined;
    const L = s.layout, lay = L && ['x', 'y', 'w', 'h'].every(k => Number.isInteger(L[k]) && L[k] >= 0 && L[k] <= 48) && L.w >= 1 && L.h >= 1 && L.x + L.w <= 12 ? { x: L.x, y: L.y, w: L.w, h: L.h } : null;
    return { catalogue: cat, form, label, ...(lay ? { layout: lay } : {}), ...(s.period != null ? { period: lc(s.period) } : {}), ...(Number.isFinite(+s.target) && s.target !== null && s.target !== '' ? { target: +s.target } : {}), ...(vs ? { vs } : {}) };
  });
  if (reasons.length) return { ok: false, reasons };
  return { ok: true, draft: { name, question: text(d.question, 'question', 200) || name, audience, kind, slots: slots as DraftSlot[] } };
}

// status tiles share row 0, the rest go two to a row
function layoutOf(slots: DraftSlot[]): WidgetLayout[] {
  const top = slots.filter(s => STATUS.has(s.form)).length || 1;
  let k = 0;
  return slots.map((s, i) => (i < top && STATUS.has(s.form) ? { x: i * 12 / top, y: 0, w: 12 / top, h: 2 } : { x: (k % 2) * 6, y: 2 + 4 * Math.floor(k++ / 2), w: 6, h: 4 }));
}

/** a checked draft -> { page, gate, reasons } (reasons = what the model must fix; empty when the page passes) */
export function fillDraft(draft: CheckedDraft, project: any, schedule: any, ctx: Record<string, any> = {}): { page: BoardPage; gate: GateResult; reasons: string[] } {
  const L = layoutOf(draft.slots), widgets: any[] = [], reasons: string[] = [];
  draft.slots.forEach((s, i) => {
    const d = CAT[s.catalogue], r: any = normalizeDescription({ ...d, id: 'w' + (i + 1), title: s.label, form: s.form, query: { ...d.query, ...(s.period ? { period: s.period } : {}) }, layout: s.layout || L[i] });
    if (!r.ok) { reasons.push('tile ' + (i + 1) + ': ' + r.error); return; }
    const { w, title, failures: f } = fillTile(r.value, s.label, s, project, schedule, ctx);
    if (!title) reasons.push('tile ' + (i + 1) + ' (' + s.label + '): no value to state on this project');
    f.forEach(x => reasons.push('tile ' + (i + 1) + ' ' + x.rule + ': ' + x.why + ' - ' + x.fix));
    widgets.push(w);
  });
  const page: BoardPage = { id: 'page-draft', title: draft.name, filters: { wbs: 'All', phase: 'All', responsible: 'All', period: 'week' }, widgets,
    gen: { template: 'draft', question: draft.question, audience: draft.audience, kind: draft.kind, source: 'Drafted by Skedy' } };
  const gate = gatePage(page, project, schedule, ctx);
  for (const f of gate.failures) { const m = (f.tile ? f.tile + ' ' : '') + f.rule + ': ' + f.why + ' - ' + f.fix; if (!reasons.some(r => r.endsWith(f.why + ' - ' + f.fix))) reasons.push(m); }
  return { page, gate, reasons: gate.pass && !reasons.length ? [] : reasons };
}

const PROMPT = (ask: string): string => ['Draft one dashboard page as JSON only, no prose. Shape: { "name", "question", "audience" (' + AUDIENCES.map(a => a.id).join(', ') + '), "kind" (' + KINDS.map(k => k.id).join(', ') + '),',
  '"slots": 7-9 of { "catalogue": id, "form", "label", "period"?, "target"?, "vs"? } }. Order: KPI status tiles first, then cause charts, then action tables.',
  'Labels are short plain words; the value is added from data. Catalogue: ' + CATALOGUE.map(c => c.id + ' ' + c.description.title + ' (' + c.description.form + ')').join('; ') + '.',
  'Question: ' + ask].join('\n');

/** ask -> the model drafts -> checked, filled, gated; one bounded repair loop. -> { ok, reply, tries } (reply = a chat message; a proposal when ok) */
export async function draftTemplate(env: any, ask: unknown, model: (msgs: any[]) => Promise<any>, maxRepairs = MAX_REPAIRS): Promise<{ ok: boolean; tries: number; reasons?: string[]; reply: any }> {
  const msgs = [{ role: 'user', content: PROMPT(String(ask).slice(0, 500)) }];
  let reasons: string[] = [], tries = 0;
  while (tries <= maxRepairs) {
    tries++;
    let out: any; try { out = await model(msgs); } catch (e: any) { reasons = ['the model did not answer: ' + String((e && e.message) || e).slice(0, 120)]; break; }
    const c = checkDraft(out);
    if (c.ok) {
      const f = fillDraft(c.draft, env.project, env.schedule, env.ctx || {});
      if (!f.reasons.length) { const reply = proposalOf(env, f.page); return { ok: !!reply.proposal, tries, reply }; }
      reasons = f.reasons;
    } else reasons = c.reasons;
    msgs.push({ role: 'assistant', content: typeof out === 'string' ? out : JSON.stringify(out) }, { role: 'user', content: 'The draft was refused:\n- ' + reasons.join('\n- ') + '\nSend the corrected JSON only.' });
  }
  return { ok: false, tries, reasons, reply: { role: 'agent', mode: 'rules', chips: [], warn: true, text: 'The drafted page did not pass the quality gate:\n- ' + reasons.join('\n- ') } };
}

// the pending proposal of dashTurn / dashApp: Accept writes `after` (if the board still hashes to `before`); nothing before that. A full board
// (MAX_PAGES) gets a refusal, not a proposal that boardsOf would cut.
export function proposalOf(env: any, page: BoardPage, by = 'drafted by Skedy'): any {
  const pages = boardsOf(env.dash).pages;
  if (pages.length >= MAX_PAGES) return { role: 'agent', mode: 'rules', chips: [], warn: true, text: 'The dashboard has ' + MAX_PAGES + ' pages, the most it keeps. Remove one first.' };
  const id = newPage(pages, '').id, pg = { ...page, id };
  const p = { tool: 'create_from_template', title: 'Create page "' + pg.title + '" ' + by, label: 'Dashboard: create page ' + pg.title, page: id,
    diff: ['+ page "' + pg.title + '" ' + by + ', passed the quality gate, ' + pg.widgets.length + ' widgets', ...pg.widgets.map(w => '+ ' + w.title + ' · ' + w.form)],
    before: env.dash == null ? null : env.dash, after: { ...(env.dash || {}), boards: { pages: [...pages, pg] } } };
  return { role: 'agent', mode: 'rules', chips: [], text: p.title + '. Nothing changes before Accept.',
    proposal: { status: 'pending', summary: p.title, scenarioName: 'Dashboard', editCount: 0, dash: { ...p, call: { tool: 'create_from_template', args: {} }, words: {}, hash: dashHash(p.after) } } };
}
