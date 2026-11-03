// CPA plugin 4, Field progress capture (docs/plans/community-plugins-agent.prd.md 5): a field sheet (CSV or xlsx) -> a progress preview, the
// same on every door (in-app agent, solv.cpa.progress, WebMCP cpa_progress). Wraps agent/progressAttach.js and the chat progress preview;
// pure, nothing is committed (the planner accepts "commit progress ..." in the app).
//   cpaProgress({ csv | base64, name }, env) -> { ok, statusDate, matched, refused, changes, text } | { ok: false, reason }
import { progressFromAttachment } from '../agent/progressAttach.js';
import { parseProgress, progressAnswer } from '../agent/analysisLive.js';
import { statusUpdate } from '../analysis/progress/status.js';
import { addDaysIso } from '../analysis/forensics/rev.js';
import { flatText } from './fragnet.js';

const bytesOf = ({ csv, base64 }) => (csv != null ? new TextEncoder().encode(String(csv)) : Uint8Array.from(atob(String(base64 || '')), c => c.charCodeAt(0)));

export function cpaProgress({ csv, base64, name = 'return.csv' } = {}, env) {
  if ((csv == null) === (base64 == null)) return { ok: false, reason: 'give exactly one of csv or base64' };
  let bytes;
  try { bytes = bytesOf({ csv, base64 }); } catch { return { ok: false, reason: 'base64 is not valid base64' }; }
  const r = progressFromAttachment(bytes, name);
  if (!r.ok) return { ok: false, reason: r.reason };
  const p = env.project, pr = parseProgress(r.request, p, env.meta.startDate);
  const a = progressAnswer(r.request, env);
  if (a.state === 'unavailable' || pr.statusDay == null) return { ok: false, reason: flatText(a) };
  const u = statusUpdate(p, pr.rows, { mode: 'partial', statusDay: pr.statusDay });
  if (!u.ok) return { ok: false, reason: u.error };
  return {
    ok: true, statusDate: addDaysIso(env.meta.startDate, pr.statusDay), rows: r.rows.length,
    matched: new Set(u.changes.map(c => c.id)).size, refused: u.refused.map(x => ({ id: String(x.row.id), reason: x.reason })),
    changes: u.changes.map(c => ({ id: c.id, field: c.field, from: c.from ?? null, to: c.to ?? null })), text: flatText(a),
  };
}
