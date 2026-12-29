// IMP-005 OPC (Oracle Primavera Cloud) connector: the contract and an in-memory stub. A real connector needs an OPC tenant, OAuth credentials and
// the OPC REST API, none of which exist in this repo, so only the interface, the permission mapping and the stub that proves the flow are built.
// The stub carries `demo: true` and its data is labelled synthetic; nothing here talks to a network.
//
//   OPC_METHODS                       the four calls a connector implements
//   validateConnector(c)              [] or the list of missing methods
//   mapPermissions(opcPerms)          'viewer' | 'planner' | 'admin' from OPC privileges (the highest one granted; unknown = viewer)
//   pullAll(c, ref)                   { schedule, risks, role }, the role inherited from OPC, never above what OPC gave
//   pushChanges(c, ref, items)        refused (not sent) unless the inherited role is planner or admin; items come from scenarioOps.changeSet
//   createOpcStub(fixture)            in-memory connector with { demo: true }
export const OPC_METHODS = ['pullSchedule', 'pullRisk', 'pushChanges', 'permissions'];

export const validateConnector = (c?: any) => OPC_METHODS.filter((m?: any) => !c || typeof c[m] !== 'function');

const ADMIN = ['admin', 'project.admin', 'manage'], WRITE = ['edit', 'write', 'schedule.edit', 'project.edit'];
export function mapPermissions(perms?: any) {
  const l = (Array.isArray(perms) ? perms : []).map((p?: any) => String(p).toLowerCase());
  if (l.some((p?: any) => ADMIN.includes(p))) return 'admin';
  if (l.some((p?: any) => WRITE.includes(p))) return 'planner';
  return 'viewer';
}

export async function pullAll(c?: any, ref?: any) {
  const miss = validateConnector(c); if (miss.length) throw new Error('connector lacks ' + miss.join(', '));
  const [schedule, risks, perms] = await Promise.all([c.pullSchedule(ref), c.pullRisk(ref), c.permissions(ref)]);
  return { schedule, risks, role: mapPermissions(perms), demo: !!c.demo };
}
export async function pushChanges(c?: any, ref?: any, items?: any) {
  const role = mapPermissions(await c.permissions(ref));
  if (role === 'viewer') return { ok: false, reason: 'read-only in OPC', sent: 0 };
  const res = await c.pushChanges(ref, items);
  return { ok: true, sent: items.length, ...res };
}

export function createOpcStub(fixture: any = {}) {
  const log: any[] = [];
  return {
    demo: true, label: 'Synthetic OPC stub (no connection to Oracle)',
    log,
    async pullSchedule() { return fixture.schedule || { activities: [] }; },
    async pullRisk() { return fixture.risks || []; },
    async permissions() { return fixture.permissions || ['view']; },
    async pushChanges(ref?: any, items?: any) { log.push({ ref, n: items.length }); return { accepted: items.length }; },
  };
}
