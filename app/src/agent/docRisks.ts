// Risks from documents (RSK-002). The knowledge base turns a document into cited facts ("Key: value" lines, wiki.js ingestDocument); a risk is a
// block of those facts that starts at "Risk: <title>" and runs over the lines Activities / Probability / Impact (O / ML / P in working days) /
// Owner / Mitigation / Category that follow it. A block that names a register row ("Risk: R-03 ...", or the same title) updates that row, any
// other block creates one. Every estimate keeps the citation of the line it was read from (refs); an estimate the document does not state, or
// states in words the rules cannot read, is never guessed: it is flagged (ask) and returned as a question. Pure; nothing is written until the
// planner accepts a row (applyDocRisks).
//
// ponytail: rules, not a language model; a block must name an activity of the open schedule (or a register row), so the documents of another
// project stay silent. Only the latest ingested revision of a document is read.
import { acceptProposal, validateRisk } from '../analysis/risk/register.ts';
import { STORAGE_KEYS } from '../ids.ts';
import { requireAgentWasm, wasmAgentDocRisks } from '../engine/agentWasmBridge.ts';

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

export function kbFacts(): WikiFact[] {
  try {
    const raw = globalThis.localStorage.getItem(STORAGE_KEYS.wiki);
    return (raw ? JSON.parse(raw).facts : null) || [];
  } catch { return []; }
}

export function docRisks(
  facts: ReadonlyArray<WikiFact> | null | undefined,
  { project, register = [] }: { project: { activities: Array<{ id: string; [k: string]: unknown }> }; register?: Array<Record<string, any>> },
): { rows: DocRiskRow[]; questions: DocRiskQuestion[] } {
  return requireAgentWasm(
    'docRisks',
    wasmAgentDocRisks<{ rows: DocRiskRow[]; questions: DocRiskQuestion[] }>({
      facts: facts || [],
      actIds: (project.activities || []).map((a) => a.id),
      register,
    }),
    () => ({ rows: [], questions: [] }),
  );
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
