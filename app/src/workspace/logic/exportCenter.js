// F159 Export center (XLG-235, board 24): every writer the add-in has in one list, what each writes, when it last ran, and the recent files. Pure.
// Nothing is re-implemented: a writer is the app's own export (exportMenuItems key `menu`), a report format of F116 (`report`), or the window that
// writes the file (`feature`, opened with `cmd`). Runs are the audit log's 'export' rows (util/download.js logs every saved file, projects/auditLog.js);
// a file name is matched to its writer by `match`, first match wins, so the specific patterns come first.
//   WRITERS                    [{ key, group: 'workbook' | 'documents' | 'data' | 'field', menu? | report? | feature?, cmd?, match }]
//   exportRuns(rows, now, { project, days })   'export' rows of the last `days` (90) for this schedule (rows without a project count), newest first
//   writerOf(name)            the writer whose pattern matches the file name, or null
//   lastRuns(runs)            Map writer key -> newest run
//   sizeText(bytes)           '41 KB' | '3.1 MB' | ''
//   whenText(ms)              '19 Oct 14:06'
export const KEEP_DAYS = 90;
export const GROUPS = ['workbook', 'documents', 'data', 'field'];

export const WRITERS = [
  { key: 'writeback', group: 'workbook', feature: 'F114', cmd: 'push', match: /-solvarium\.xlsm$/i },
  { key: 'xlsx', group: 'workbook', menu: 'xlsx', match: /-(schedmate\.xlsm|gantt\.xlsx)$/i },
  { key: 'scenbook', group: 'workbook', feature: 'F80', match: /-scenarios\.xls[xm]$/i },
  { key: 'docx', group: 'documents', report: 'docx', match: /\.docx$/i },
  { key: 'pdf', group: 'documents', report: 'pdf', match: /\.pdf$/i },
  { key: 'pptx', group: 'documents', report: 'pptx', match: /\.pptx$/i },
  { key: 'csv', group: 'data', menu: 'csv', match: /-(cpm|leveled)\.csv$/i },
  { key: 'xer', group: 'data', menu: 'xer', match: /\.xer$/i },
  { key: 'msp', group: 'data', menu: 'msp', match: /-msp\.xml$/i },
  { key: 'p6xml', group: 'data', menu: 'p6xml', match: /\.xml$/i },
  { key: 'spj', group: 'data', menu: 'spj', match: /\.spider\.json$/i },
  { key: 'spt', group: 'data', menu: 'spt', match: /-(OPER|LINK)\.txt$/i },
  { key: 'sm', group: 'data', menu: 'sm', match: /\.sm$/i },
  { key: 'zip', group: 'data', menu: 'zip', match: /-offline\.zip$/i },
  { key: 'repro', group: 'data', menu: 'repro', match: /-repro-[\d-]+\.json$/i },
  { key: 'dialog', group: 'data', feature: 'F12', match: null },
  { key: 'publish', group: 'data', feature: 'F65', match: null },
  { key: 'charter', group: 'field', feature: 'F119', cmd: 'charter', match: /^Charter summary\.xlsx$/i },
  { key: 'scurve', group: 'field', feature: 'F120', cmd: 'scurve', match: /^S-Curve\.xlsx$/i },
  { key: 'bookrep', group: 'field', feature: 'F121', match: /^Solvarium Report\.xlsx$/i },
  { key: 'cdreg', group: 'field', feature: 'F130', cmd: 'cdreg', match: /-CD-register\.xlsx$/i },
  { key: 'lookahead', group: 'field', feature: 'F133', cmd: 'excla', match: /-look-ahead\.xlsx$/i },
  { key: 'profile', group: 'field', feature: 'F140', cmd: 'vessels', match: /-profile\.json$/i },
  { key: 'ntp', group: 'field', feature: 'F149', cmd: 'ntp', match: /-ntp\.csv$/i },
  { key: 'solstd', group: 'data', feature: 'F137', cmd: 'library', match: /\.solstd$/i },
  { key: 'sbook', group: 'data', feature: 'F154', cmd: 'sbook', match: /-scenarios\.xls[xm]$/i },
];

export const writerOf = (name) => WRITERS.find(w => w.match && w.match.test(String(name || ''))) || null;

const msOf = (at) => (typeof at === 'number' ? at : Date.parse(at));
export function exportRuns(rows, now = Date.now(), { project = null, days = KEEP_DAYS } = {}) {
  const from = now - days * 86400000;
  return (rows || []).filter(r => r && r.action === 'export' && r.subject && msOf(r.at) >= from && (!project || !r.project || r.project === project))
    .map(r => ({ at: msOf(r.at), user: r.user || '', name: r.subject, format: r.message || '', bytes: (r.detail && r.detail.bytes) ?? null, project: r.project || null, version: r.version || null, writer: (writerOf(r.subject) || {}).key || null }))
    .sort((a, b) => b.at - a.at);
}

export function lastRuns(runs) {
  const out = new Map();
  for (const r of runs) if (r.writer && !out.has(r.writer)) out.set(r.writer, r);
  return out;
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], two = (v) => String(v).padStart(2, '0');
/** '19 Oct 14:06' in local time (F159 and F160 rows) */
export const whenText = (ms) => { const d = new Date(ms); return two(d.getDate()) + ' ' + MON[d.getMonth()] + ' ' + two(d.getHours()) + ':' + two(d.getMinutes()); };

export const sizeText = (b) => (b == null ? '' : b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
