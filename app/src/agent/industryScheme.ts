import { DEFAULT_SCHEME, defOf, editableScheme } from '../analysis/quality/metrics.js';
import { schemeLabel } from './dcma.js';
import { packById } from './industry/index.ts';
import { requireAgentWasm, wasmAgentIndustryScheme } from '../engine/agentWasmBridge.ts';

export function industryScheme(packId: string | null | undefined, base: Record<string, any> = DEFAULT_SCHEME): Record<string, any> {
  const pack = packById(packId);
  const o = (pack || {}).dcma || {};
  if (!(o.criticalDensityMax || o.highFloatDays || o.longDurationDays)) return base;
  const defs = Object.fromEntries((base.metrics || []).map((e: Record<string, any>) => [e.code, defOf(e, base.custom)]));
  const res = requireAgentWasm(
    'industryScheme',
    wasmAgentIndustryScheme<Record<string, any>>({
      packLabel: pack!.label,
      overrides: o,
      base: { ...editableScheme(base), name: schemeLabel(base) },
      defs,
    }),
  );
  return { ...editableScheme(base), ...res };
}
