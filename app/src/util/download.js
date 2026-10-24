// Shared browser download (CODE-17): one file save for every screen. Text exports carry the source stamp (analysis/parity/stamp.js: the
// revision, its parity status and the calculation profile) unless `stamp: false`; binary data and Blobs are saved as they are.
// A no-op outside the DOM (node suites, workers). Every save lands in the audit log as an 'export' row (projects/auditLog.js), which F159 Export
// center and F160 Activity log read; `audit: { project, version }` names the schedule, `audit: false` skips the row.
import { stamped } from '../analysis/parity/stamp.js';
import { logAudit } from '../projects/auditLog.js';

/** the audit row of one written file (also for the print-to-PDF path, which saves nothing itself) */
export const logExport = (name, bytes, audit = {}) => logAudit('export', { ...audit, subject: name, message: (String(name).match(/\.(\w+)$/) || ['', ''])[1].toUpperCase(), bytes });

/** name: file name; data: string | Uint8Array | ArrayBuffer | Blob; type: MIME (default octet-stream); opts: { stamp = true, audit = {} } */
export function downloadFile(name, data, type, { stamp = true, audit = {} } = {}) {
  if (typeof document === 'undefined') return;
  const blob = data instanceof Blob ? data : new Blob([stamp ? stamped(name, data) : data], { type: type || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  if (audit) logExport(name, blob.size, audit);
}
