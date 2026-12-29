// PLG-061: the Solvarium adapter of the shared runtime (core.js): the sol.* methods of plugins/schema.js run through plugins/host.js
// createHost, which keeps its own checks (scope, role, project, one undo step per write). The core adds nothing Solvarium-specific.
import { createHost } from '../../host.ts';
import { METHODS } from '../../schema.ts';
import { SCOPES } from '../../manifest.ts';

export function solvariumAdapter(app: any, record: any, opts: Record<string, any> = {}) {
  const host = createHost(app, record, opts);
  return {
    app: 'solvarium',
    scopes: SCOPES,
    methods: Object.fromEntries(Object.entries(METHODS).map(([k, r]) => [k, { scope: (r as any).scope || null }])),
    async run(method: string, args: unknown[]) {
      const r = await host.call({ v: 1, id: 0, method, args } as any);
      if (!r.ok) throw r.error;
      return r.data;
    },
  };
}
