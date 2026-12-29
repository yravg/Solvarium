// Shared browser download (CODE-17): one file save for every screen. Text exports carry the source stamp (analysis/parity/stamp.ts: the
// revision, its parity status and the calculation profile) unless `stamp: false`; binary data and Blobs are saved as they are.
// A no-op outside the DOM (node suites, workers). Every save lands in the audit log as an 'export' row (projects/auditLog.ts), which F159 Export
// center and F160 Activity log read; `audit: { project, version }` names the schedule, `audit: false` skips the row.
import { stamped } from '../analysis/parity/stamp.ts';
import { logAudit } from '../projects/auditLog.ts';

export interface DownloadAudit {
  project?: string | null;
  version?: string | null;
  [key: string]: unknown;
}

export interface DownloadOpts {
  stamp?: boolean;
  audit?: DownloadAudit | false;
}

export type DownloadData = string | Uint8Array | ArrayBuffer | Blob;

/** the audit row of one written file (also for the print-to-PDF path, which saves nothing itself) */
export const logExport = (name: string, bytes: number, audit: DownloadAudit = {}) => logAudit('export', { ...audit, subject: name, message: (String(name).match(/\.(\w+)$/) || ['', ''])[1].toUpperCase(), bytes });

/** name: file name; data: string | Uint8Array | ArrayBuffer | Blob; type: MIME (default octet-stream); opts: { stamp = true, audit = {} } */
export function downloadFile(name?: string | null, data?: DownloadData, type?: string, { stamp = true, audit = {} }: DownloadOpts = {}): void {
  if (typeof document === 'undefined' || data == null) return;
  const fileName = name || 'download';
  const payload: BlobPart = data instanceof Blob ? data : (stamp ? stamped(fileName, data as string) : data) as BlobPart;
  const blob = data instanceof Blob ? data : new Blob([payload], { type: type || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  if (audit) logExport(fileName, blob.size, audit);
}
