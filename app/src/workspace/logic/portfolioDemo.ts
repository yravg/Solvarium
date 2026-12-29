// Demo data of F75: the "Riverside programme" built from the engine's own sample projects (no client data), with one member whose version file cannot be read.
//   Depot       E.buildConstruction()   30 activities, 129 days, starts 2024-07-15, 6 resources
//   Road works  E.buildDragFig1()       A3 B5 C2 D4 (B and D overlap), 10 days, starts 2024-09-02, laborers 4 on every activity
//   Landscape   E.buildDragReverse()    A10 B5 C10 with FF / SS links, 15 days, starts 2024-11-04 (the link to the Depot handover pushes it later), one laborer pool
//   Utilities   (missing)               its version file cannot be read: a failed-read row
import { newProgramme, addNode, assignMember, addLink, setPriority } from './portfolio.js';

export interface PortfolioDemoSpec {
  id: string;
  name: string;
  src: 'depot' | 'road' | 'land' | 'missing' | string;
  version: string;
  dataDate: string;
  start: string;
  progress: number;
  node: string;
  prevScore?: number;
  rounds?: [number, number];
}

export interface DemoEngineLike {
  buildConstruction: () => Record<string, any>;
  buildDragFig1: () => Record<string, any>;
  buildDragReverse: () => Record<string, any>;
}

export const DEMO_SPECS: PortfolioDemoSpec[] = [
  { id: 'depot', name: 'Riverside Depot', src: 'depot', version: 'Update 3', dataDate: '2024-08-12', start: '2024-07-15', progress: 22, node: 'bld', prevScore: 88.5, rounds: [3, 3] },
  { id: 'road', name: 'Riverside Road works', src: 'road', version: 'Update 2', dataDate: '2024-09-09', start: '2024-09-02', progress: 40, node: 'civ', prevScore: 70, rounds: [2, 3] },
  { id: 'land', name: 'Riverside Landscape', src: 'land', version: 'Update 1', dataDate: '2024-11-04', start: '2024-11-04', progress: 0, node: 'pub', prevScore: 95, rounds: [1, 2] },
  { id: 'util', name: 'Riverside Utilities', src: 'missing', version: 'Update 4', dataDate: '2024-10-01', start: '2024-10-01', progress: 0, node: 'civ' },
];
export function demoLoader(E: any): (spec: Partial<PortfolioDemoSpec> & Record<string, any>) => Record<string, any> {
  return (spec: Partial<PortfolioDemoSpec> & Record<string, any>) => {
    if (spec.src === 'depot') return { ...E.buildConstruction(), startDate: spec.start };
    if (spec.src === 'road' || spec.src === 'land') {
      const p = spec.src === 'road' ? E.buildDragFig1() : E.buildDragReverse();
      p.resources = [{ id: 'LAB', name: 'Laborers', cap: 8, rate: 220 }];
      p.activities = p.activities.map((a: Record<string, unknown>) => ({ ...a, req: { LAB: spec.src === 'road' ? 4 : 2 } }));
      return { ...p, startDate: spec.start, dayCost: 1000 };
    }
    throw new Error('version file ' + spec.version + ' could not be read (checksum mismatch)');
  };
}
export function demoProgramme(): any {
  let p: any = newProgramme('Riverside programme');
  const must = (r: { ok: boolean; prog?: any; error?: string }) => { if (!r.ok) throw new Error(r.error); return r.prog; };
  p = must(addNode(p, { id: 'root', name: 'Riverside quarter', parent: null }));
  p = must(addNode(p, { id: 'civ', name: 'Civil works', parent: 'root' }));
  p = must(addNode(p, { id: 'bld', name: 'Buildings', parent: 'root' }));
  p = must(addNode(p, { id: 'pub', name: 'Public realm', parent: 'root' }));
  p = { ...p, members: DEMO_SPECS.map(s => ({ id: s.id, name: s.name, src: s.src, version: s.version, dataDate: s.dataDate, start: s.start, progress: s.progress, node: null, prevScore: s.prevScore, rounds: s.rounds })) };
  for (const s of DEMO_SPECS) p = must(assignMember(p, s.id, s.node));
  p = setPriority(setPriority(setPriority(p, 'depot', 1), 'road', 2), 'land', 3);
  const l = addLink(p, { id: 'L1', from: { member: 'depot', activity: 'A30' }, to: { member: 'land', activity: 'A' }, type: 'FS', lag: 0 });
  return l.ok ? l.prog : p;
}
