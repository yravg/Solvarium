// PLG-061: the reference adapter of the shared runtime (core.js) for a small milestone tracker, the shape the Milestone app implements.
// In-memory; the real app hands its own store. Methods: milestones.list (milestones:read), milestones.add and milestones.complete
// (milestones:write). Errors use the core codes.
export interface MilestoneItem {
  id: string;
  name: string;
  date: string;
  done: boolean;
}

export function milestoneAdapter(store: { items: MilestoneItem[] } = { items: [] }) {
  const fail = (code: string, message: string): never => { throw { code, message }; };
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const RUN: Record<string, (...args: any[]) => any> = {
    'milestones.list': () => store.items.map(x => ({ ...x })),
    'milestones.add': (m: any) => {
      if (!m || typeof m.name !== 'string' || !m.name.trim() || m.name.length > 120 || !ISO.test(m.date || '')) fail('VALIDATION', 'a milestone is { name, date: yyyy-mm-dd }');
      const x: MilestoneItem = { id: 'M' + (store.items.length + 1), name: m.name.trim(), date: m.date, done: false };
      store.items.push(x); return { ...x };
    },
    'milestones.complete': (id: string) => { const x = store.items.find(i => i.id === id); if (!x) return fail('NOT_FOUND', 'no milestone ' + id); x.done = true; return { ...x }; },
  };
  return {
    app: 'milestone',
    scopes: ['milestones:read', 'milestones:write'],
    methods: { 'milestones.list': { scope: 'milestones:read' }, 'milestones.add': { scope: 'milestones:write' }, 'milestones.complete': { scope: 'milestones:write' } },
    run: (method: string, args: unknown[]) => RUN[method](...args),
  };
}
