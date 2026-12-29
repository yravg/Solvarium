// The approval check of the windows that sign something off (COL-002): F54 change request Accept, F86 skill approval. The organisation is the one
// kept on the project by F74 (ext.F74.org); the person is the signed-in member, else the user picked as "acting as" in F74 (logic/access.js approvalCheck).
import { addStrings } from '../../i18n/index.ts';
import strings from '../../i18n/ws/pl3c.json' with { type: 'json' };
import { auditUser } from '../../projects/auditLog.ts';
import { approvalCheck } from './access.ts';
addStrings(strings);

export interface ApprovalApiLike {
  ext: (id: string) => { org?: unknown } | null | undefined;
  prefs: (id: string) => { get: (k: string, def?: string) => string };
  t: (key: string, params?: Record<string, unknown>) => string;
}

/** null when the person may approve these WBS nodes, else the sentence the window shows instead of approving. */
export function approvalError(api: ApprovalApiLike, nodes?: string[]): string | null {
  const ext = api.ext('F74'), r = approvalCheck(ext && ext.org, { email: auditUser(), id: api.prefs('F74').get('by', '') }, nodes);
  return r.ok ? null : api.t('ws.pl3c.no_approve', { u: r.user, n: r.node === '*' ? api.t('ws.pl3c.all_nodes') : r.node || '-' });
}
