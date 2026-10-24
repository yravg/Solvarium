// PLG-061: the Solvarium adapter of the shared runtime (core.js): the sol.* methods of plugins/schema.js run through plugins/host.js
// createHost, which keeps its own checks (scope, role, project, one undo step per write). The core adds nothing Solvarium-specific.
import { createHost } from '../../host.js';
import { METHODS } from '../../schema.js';
import { SCOPES } from '../../manifest.js';

export function solvariumAdapter(app, record, opts = {}) {
  const host = createHost(app, record, opts);
  return {
    app: 'solvarium',
    scopes: SCOPES, // shortcut: connectors:<name> (server-run commands, PLG-063) is not in the list; add a pattern check when a shared-runtime package needs it
    methods: Object.fromEntries(Object.entries(METHODS).map(([k, r]) => [k, { scope: r.scope || null }])),
    async run(method, args) {
      const r = await host.call({ v: 1, id: 0, method, args });
      if (!r.ok) throw r.error;
      return r.data;
    },
  };
}
