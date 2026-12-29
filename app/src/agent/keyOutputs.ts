// Key outputs of an agent reply (AST-010). Loaded on demand (agentReply), so it stays out of the entry bundle.
// key outputs list (edits, views, project sources, documents), each Open / Download
import { csvCell } from '../util/csv.ts'; // one quoting rule (CODE-17): a CR is quoted too
import { wasmAgentKeyOutputs } from '../engine/agentWasmBridge.ts';
/** From one stored agent message: [{ kind, label, open: { tab?, sub?, feature?, props?, ids? } | null, download: { name, mime, text } | null }]. */
export interface KeyOutputMessage {
  role?: string;
  proposal?: { rows?: Array<Record<string, unknown>>; status?: string; matches?: any[] };
  matches?: any[];
  refs?: Array<{ kind?: string; to?: string[]; label?: string }>;
  sources?: Array<{ cite?: string; factId?: string; n?: number }>;
  skillRun?: { title?: string; open?: any; file?: string; markdown?: string };
  text?: string;
}

export function keyOutputs(m: KeyOutputMessage | null | undefined | any): any[] {
  if (!m || m.role !== 'agent') return [];
  const w = wasmAgentKeyOutputs<{ outputs?: any[] }>({ message: m, cells: [] });
  if (w && Array.isArray(w.outputs)) return w.outputs;
  const out = [];
  const p = m.proposal;
  if (p && Array.isArray(p.rows) && p.rows.length) {
    const rows = p.rows.filter((r: any) => r.field !== 'warning');
    out.push({ kind: 'edits', label: `${rows.length} edit${rows.length === 1 ? '' : 's'} (${p.status || 'pending'})`, open: { tab: 'gantt', ids: (p.matches || m.matches || []).slice(0, 1) },
      download: { name: 'agent-edits.csv', mime: 'text/csv', text: ['activity,field,before,after', ...rows.map((r: any) => [r.name || r.id || '', r.field, r.before, r.after].map(csvCell).join(','))].join('\n') } });
  }
  for (const r of m.refs || []) if (r.kind === 'screen' && r.to) out.push({ kind: 'views', label: r.label, open: { tab: r.to[0], sub: r.to[1] || null }, download: null });
  for (const s of m.sources || []) out.push({ kind: 'sources', label: s.cite, open: { feature: 'F87', props: { factId: s.factId } }, download: { name: 'source-' + s.n + '.txt', mime: 'text/plain', text: s.cite } });
  if (m.skillRun) out.push({ kind: 'documents', label: m.skillRun.title || 'Skill run report', open: m.skillRun.open || { feature: 'F86', props: { tab: 'run' } }, download: { name: m.skillRun.file || 'skill-run.md', mime: 'text/markdown', text: m.skillRun.markdown || '' } });
  if (m.text && m.text.length > 400) out.push({ kind: 'documents', label: 'Answer as a document', open: null, download: { name: 'agent-answer.md', mime: 'text/markdown', text: m.text } });
  return out;
}
