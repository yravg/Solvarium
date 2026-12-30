// CPA plugin 4, Field progress capture (docs/plans/community-plugins-agent.prd.md 5): a field sheet (CSV or xlsx) -> a progress preview, the
// same on every door (in-app agent, solv.cpa.progress, WebMCP cpa_progress). Wraps agent/progressAttach.js and the chat progress preview;
// pure, nothing is committed (the planner accepts "commit progress ..." in the app).
//   cpaProgress({ csv | base64, name }, env) -> { ok, statusDate, matched, refused, changes, text } | { ok: false, reason }
import { progressFromAttachment } from '../agent/progressAttach.ts';
import { parseProgress, progressAnswer } from '../agent/analysisLive.ts';
import { statusUpdate } from '../analysis/progress/status.ts';
import { addDaysIso } from '../analysis/forensics/rev.ts';
import { flatText, type CpaEnv } from './fragnet.ts';

export interface CpaProgressInput {
  csv?: string | null;
  base64?: string | null;
  name?: string;
}

export interface CpaProgressRefused {
  id: string;
  reason: string;
}

export interface CpaProgressChange {
  id: string;
  field: string;
  from: unknown;
  to: unknown;
}

export type CpaProgressResult =
  | { ok: false; reason: string }
  | {
      ok: true;
      statusDate: string;
      rows: number;
      matched: number;
      refused: CpaProgressRefused[];
      changes: CpaProgressChange[];
      text: string;
    };

const bytesOf = ({ csv, base64 }: CpaProgressInput): Uint8Array =>
  (csv != null ? new TextEncoder().encode(String(csv)) : Uint8Array.from(atob(String(base64 || '')), (c) => c.charCodeAt(0)));

export function cpaProgress({ csv, base64, name = 'return.csv' }: CpaProgressInput = {}, env: CpaEnv): CpaProgressResult {
  if ((csv == null) === (base64 == null)) return { ok: false, reason: 'give exactly one of csv or base64' };
  let bytes: Uint8Array;
  try { bytes = bytesOf({ csv, base64 }); } catch { return { ok: false, reason: 'base64 is not valid base64' }; }
  const r: any = progressFromAttachment(bytes, name);
  if (!r.ok) return { ok: false, reason: r.reason };
  const p = env.project, pr: any = parseProgress(r.request, p, env.meta.startDate);
  const a: any = progressAnswer(r.request, env);
  if (a.state === 'unavailable' || pr.statusDay == null) return { ok: false, reason: flatText(a) };
  const u: any = statusUpdate(p, pr.rows, { mode: 'partial', statusDay: pr.statusDay });
  if (!u.ok) return { ok: false, reason: u.error };
  return {
    ok: true, statusDate: addDaysIso(env.meta.startDate, pr.statusDay), rows: r.rows.length,
    matched: new Set(u.changes.map((c: any) => c.id)).size, refused: u.refused.map((x: any) => ({ id: String(x.row.id), reason: x.reason })),
    changes: u.changes.map((c: any) => ({ id: c.id, field: c.field, from: c.from ?? null, to: c.to ?? null })), text: flatText(a),
  };
}
