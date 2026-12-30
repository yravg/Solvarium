import { requireIoWasm, wasmXerAddUserFields } from '../engine/ioWasmBridge.ts';

export function addUserFields(text: string, project: Record<string, any>): string {
  return requireIoWasm('addUserFields', wasmXerAddUserFields(text, {
    activities: (project?.activities || []).map((a: Record<string, any>) => ({ id: String(a.id ?? ''), uf: a.uf || {} })),
    f16: (project?.ext && project.ext.F16) || project?.f16 || null,
  }));
}
