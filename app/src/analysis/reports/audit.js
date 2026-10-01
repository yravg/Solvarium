// Report exports go into the audit trail (PRD "Audit Trail"): who exported which report of which revision, in what format.
// The trail helper is projects/auditLog.js logAudit(kind, detail): 'export' rows carry { project, version, subject: report file,
// message: format }. It is looked up at call time, so a build without it still exports; an audit failure never blocks an export.
import * as trail from '../../projects/auditLog.js';

export const AUDIT_KIND = 'export';
// x: { report, name, format ('html' | 'xlsx' | 'pdf' | 'zip' | 'svg'), project, revision, via? ('server' | 'print' | 'download') }
// → true when a trail helper took the row.
export function auditReport(x, log = trail.logAudit) {
  try {
    if (typeof log !== 'function') return false;
    log(AUDIT_KIND, { project: x.project, version: x.revision, subject: x.name || x.report, message: x.format + (x.via ? ' · ' + x.via : ''), report: x.report, format: x.format });
    return true;
  } catch { return false; }
}
