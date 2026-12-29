// Risks from documents (RSK-002). The knowledge base turns a document into cited facts ("Key: value" lines, wiki.js ingestDocument); a risk is a
// block of those facts that starts at "Risk: <title>" and runs over the lines Activities / Probability / Impact (O / ML / P in working days) /
// Owner / Mitigation / Category that follow it. A block that names a register row ("Risk: R-03 ...", or the same title) updates that row, any
// other block creates one. Every estimate keeps the citation of the line it was read from (refs); an estimate the document does not state, or
// states in words the rules cannot read, is never guessed: it is flagged (ask) and returned as a question. Pure; nothing is written until the
// planner accepts a row (applyDocRisks).
//
// ponytail: rules, not a language model; a block must name an activity of the open schedule (or a register row), so the documents of another
// project stay silent. Only the latest ingested revision of a document is read.
import { acceptProposal, validateRisk } from '../analysis/risk/register.js';
import { STORAGE_KEYS } from '../ids.js';

export interface WikiFactCite {
  doc: string;
  revision: string | number;
  loc: string;
}

export interface WikiFact {
  key: string;
  value: string;
  cite: WikiFactCite;
}

export interface DocRiskQuestion {
  row: string;
  field: string;
  cite: string;
  text: string;
}

export interface DocRiskRow {
  id: string;
  origin: 'document';
  kind: 'document';
  status: 'proposed';
  state: 'update' | 'new';
  inRegister?: string;
  patch?: Record<string, unknown> | null;
  acts: string[];
  title: string;
  prob?: number;
  o?: number;
  ml?: number;
  p?: number;
  owner?: string;
  mitigation?: string;
  category?: string;
  text: string;
  refs: Record<string, string>;
  ask: string[];
  evidence: Array<{ kind: string; label: string }>;
  weight: number;
}

export interface ApplyDocRisksResult {
  register: Array<Record<string, any>>;
  accepted: string[];
  updated: string[];
  refused: Array<{ id: string; error: string }>;
}

const norm = (s: unknown): string => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const FIELD: Record<string, string> = { activities: 'acts', activity: 'acts', probability: 'prob', impact: 'impact', owner: 'owner', mitigation: 'mitigation', category: 'category' };
const cite = (f: WikiFact): string => `${f.cite.doc} rev ${f.cite.revision}, ${f.cite.loc}`;
const LABEL: Record<string, string> = { prob: 'probability (%)', impact: 'impact as optimistic / most likely / pessimistic working days' };

/** The facts of the user's knowledge base ([] outside a browser or without one). */
export function kbFacts(): WikiFact[] {
  try {
    const raw = globalThis.localStorage.getItem(STORAGE_KEYS.wiki);
    return (raw ? JSON.parse(raw).facts : null) || [];
  } catch { return []; }
}

/** facts: wiki facts in ingest order. → { rows, questions: [{ row, field, text, cite }] } */
export function docRisks(
  facts: ReadonlyArray<WikiFact> | null | undefined,
  { project, register = [] }: { project: { activities: Array<{ id: string; [k: string]: unknown }> }; register?: Array<Record<string, any>> },
): { rows: DocRiskRow[]; questions: DocRiskQuestion[] } {
  const live = new Map(project.activities.map((a) => [a.id.toLowerCase(), a.id]));
  const last = new Map<string, string | number>();
  for (const f of facts || []) last.set(f.cite.doc, f.cite.revision);
  const blocks: Array<{ doc: string; head: WikiFact; f: Record<string, WikiFact> }> = [];
  let cur: { doc: string; head: WikiFact; f: Record<string, WikiFact> } | null = null;
  for (const f of facts || []) {
    if (last.get(f.cite.doc) !== f.cite.revision) continue;
    if (f.key === 'risk') { blocks.push(cur = { doc: f.cite.doc, head: f, f: {} }); continue; }
    const k = FIELD[f.key];
    if (!k || !cur || cur.doc !== f.cite.doc) { cur = null; continue; }
    if (!cur.f[k]) cur.f[k] = f;
  }
  const rows: DocRiskRow[] = [], questions: DocRiskQuestion[] = [];
  for (const b of blocks) {
    const m = /^(R-\d+)\b[\s:.-]*(.*)$/i.exec(b.head.value), title = (m ? m[2] : b.head.value).trim();
    const reg = register.find((r) => r.status !== 'closed' && (m ? String(r.id).toLowerCase() === m[1].toLowerCase() : norm(r.title) === norm(title)));
    const acts = b.f.acts ? [...new Set(b.f.acts.value.split(/[\s,;]+/).map((x) => live.get(x.toLowerCase())).filter((x): x is string => Boolean(x)))] : [];
    if (!reg && !acts.length) continue;
    const id = 'D-' + String(rows.length + 1).padStart(2, '0'), est: Record<string, any> = {}, refs: Record<string, string> = { risk: cite(b.head) }, ask: string[] = [];
    const pm = b.f.prob && /(\d+(?:\.\d+)?)\s*%/.exec(b.f.prob.value), im = b.f.impact && b.f.impact.value.match(/\d+(?:\.\d+)?/g);
    if (pm && +pm[1] <= 100) { est.prob = +pm[1]; refs.prob = cite(b.f.prob); } else if (b.f.prob || !reg) ask.push('prob');
    if (im && im.length === 3 && +im[0] <= +im[1] && +im[1] <= +im[2]) { Object.assign(est, { o: +im[0], ml: +im[1], p: +im[2] }); refs.impact = cite(b.f.impact); } else if (b.f.impact || !reg) ask.push('impact');
    for (const k of ['owner', 'mitigation', 'category']) if (b.f[k]) est[k] = b.f[k].value;
    if (reg && acts.length) est.acts = acts;
    const patch = reg ? Object.fromEntries(Object.entries(est).filter(([k, v]) => JSON.stringify(reg[k]) !== JSON.stringify(v))) : null;
    if (reg && !Object.keys(patch!).length && !ask.length) continue; // the register already says what the document says
    for (const k of ask) questions.push({ row: id, field: k, cite: cite(b.f[k] || b.head), text: `${reg ? reg.id + ' ' : ''}${title || reg?.title}: what is the ${LABEL[k]}? ${b.f[k] ? `"${b.f[k].value}" cannot be read as a figure` : 'Not stated'} in ${cite(b.f[k] || b.head)}.` });
    const said = [est.prob != null ? `Probability ${est.prob}% (${refs.prob}).` : '', est.ml != null ? `Impact ${est.o} / ${est.ml} / ${est.p} wd (${refs.impact}).` : ''].filter(Boolean).join(' ');
    rows.push({
      id, origin: 'document', kind: 'document', status: 'proposed', state: reg ? 'update' : 'new',
      ...(reg ? { inRegister: reg.id, patch, acts: est.acts || reg.acts, title: reg.title } : { ...est, acts, title }),
      text: `${reg ? 'Update ' + reg.id : title} · from ${refs.risk}.${said ? ' ' + said : ''}`, refs, ask, evidence: [{ kind: 'document', label: refs.risk }], weight: 0,
    });
  }
  return { rows, questions };
}

/** The write path: document rows into the register. answers = { [row id]: { prob, o, ml, p } } settles a question; an unanswered estimate takes the
 *  register's editable placeholder and stays flagged on the row (ask). → { register, accepted, updated, refused: [{ id, error }] }; input untouched. */
export function applyDocRisks(
  register: Array<Record<string, any>>,
  rows: ReadonlyArray<DocRiskRow | Record<string, any>>,
  { actIds = null, answers = {} }: { actIds?: Set<string> | string[] | null; answers?: Record<string, Record<string, any>> } = {},
): ApplyDocRisksResult {
  let reg = register;
  const accepted: string[] = [], updated: string[] = [], refused: Array<{ id: string; error: string }> = [];
  for (const r of rows) {
    const a = answers[r.id] || {}, ask = (r.ask || []).filter((k: string) => (k === 'prob' ? a.prob == null : a.ml == null));
    const old = r.inRegister ? reg.find((x) => x.id === r.inRegister) : null;
    if (r.inRegister && !old) { refused.push({ id: r.id, error: `${r.inRegister} is not in the register` }); continue; }
    const next = old ? reg : acceptProposal(reg, { ...r, ...a }), base = old || next[next.length - 1];
    const row = { ...base, ...(old ? { ...r.patch, ...a, description: [old.description, r.text].filter(Boolean).join('\n') } : { owner: r.owner || '', mitigation: r.mitigation || '' }), refs: { ...base.refs, ...r.refs }, ask };
    const err = validateRisk(row, actIds);
    if (err) { refused.push({ id: r.id, error: err }); continue; }
    reg = old ? reg.map((x) => (x === old ? row : x)) : [...reg, row];
    (old ? updated : accepted).push(row.id);
  }
  return { register: reg, accepted, updated, refused };
}
