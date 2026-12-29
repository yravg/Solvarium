// Plain-language import errors (F04): empty, unsupported, malformed XML and activity-free files.
// Each check returns a message or null; the import handler shows it as "<file name>: <message>".
import { tr } from '../i18n/index.ts';

const OPENS: readonly string[] = ['slv', 'yrm', 'sprj', 'xer', 'xml', 'p6xml', 'ifc', 'xlsx', 'xlsm', 'csv', 'json', 'sm', 'txt', 'mpp'];

/** Before any reader runs: an empty file, or one whose extension and content match no reader. */
export function precheck(bytes: Uint8Array, name = ''): string | null {
  const ext = (/\.([^.]+)$/.exec(name) || [])[1];
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
  if (!bytes.length || (bytes.length <= 4096 && !head.trim())) return tr('parity.import_empty');
  const known = /^\s*(ERMHDR|ISO-10303-21|<|\{|\[)/.test(head) || (bytes[0] === 0x50 && bytes[1] === 0x4B);
  if (ext && !OPENS.includes(ext.toLowerCase()) && !known) return tr('parity.import_unsupported', { ext: '.' + ext.toLowerCase() });
  return null;
}

/** XML that stops before its root element closes (a cut-off download or a hand-edited file). */
export function xmlProblem(text: unknown): string | null {
  const body = String(text).replace(/^\uFEFF/, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '').trim();
  const m = /^<([A-Za-z_][\w.:-]*)/.exec(body);
  if (!m) return tr('parity.import_xml_malformed', { detail: tr('parity.import_xml_no_root') });
  if (!new RegExp('</' + m[1].replace(/[.]/g, '\\.') + '\\s*>\\s*$').test(body) && !/\/>\s*$/.test(body)) return tr('parity.import_xml_malformed', { detail: tr('parity.import_xml_not_closed', { root: m[1] }) });
  return null;
}

/** After reading: a project with nothing to schedule. */
export function noActivities(project: { activities?: unknown[] } | null | undefined): string | null {
  return !project || !(project.activities || []).length ? tr('parity.import_no_activities') : null;
}
