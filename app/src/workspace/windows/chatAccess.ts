import { savedOrg } from '../../projects/account.ts';
import { canEdit, useRole } from '../../projects/role.ts';
import { fetchJsonSafe } from './f215Model.ts';

export function useChatAccess() {
  const editable = canEdit(useRole());
  const org = savedOrg(globalThis.localStorage);
  const scope = org ? '?org=' + encodeURIComponent(org) : '';
  return {
    editable,
    execute: '/api/chat/execute' + scope,
    async resolve(diffId: string, action: 'apply' | 'discard') {
      if (action === 'apply' && !editable) return false;
      const result = await fetchJsonSafe('/api/chat/apply-diff' + scope, {
        method: 'POST',
        body: JSON.stringify({ diffId, action }),
      });
      return result.ok === true && result[action === 'apply' ? 'applied' : 'discarded'] === true;
    },
  };
}
