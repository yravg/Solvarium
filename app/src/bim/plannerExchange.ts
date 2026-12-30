import type { PlannerModelMetadata } from './plannerFlow.ts';

export interface PlannerModelSnapshot {
  format: string;
  sourceSha256: string;
  sourceFile: string;
  elements: PlannerModelMetadata[];
}

interface PlannerExchange {
  detectModelFormat: (bytes: Uint8Array, filename: string) => string;
  importIfcOrIfcx: (bytes: Uint8Array, filename: string) => {
    ok: boolean;
    model?: PlannerModelSnapshot;
    errors: string[];
    format: string;
    sourceSha256: string;
    sourceBytesBase64?: string;
  };
  modelSnapshotToWorkerResult: (snapshot: PlannerModelSnapshot) => Record<string, unknown>;
  recoverModelSource: (project: Record<string, unknown>) => { bytes: Uint8Array; filename: string } | null;
}

const modules = import.meta.glob('../io/ifcExchange.ts', { eager: false }) as Record<string, () => Promise<PlannerExchange>>;

export const hasPlannerExchange = Boolean(modules['../io/ifcExchange.ts']);

export async function loadPlannerExchange() {
  const load = modules['../io/ifcExchange.ts'];
  if (!load) throw new Error('This build does not include IFC and IFCX archive exchange.');
  return load();
}
