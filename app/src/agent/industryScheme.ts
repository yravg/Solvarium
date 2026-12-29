// G5 industry thresholds on the DCMA scheme. Split out of dcma.js so the 158 KB industry packs load only with the workflow runner, not with every health check.
import { DEFAULT_SCHEME, defOf, editableScheme } from '../analysis/quality/metrics.js';
import { schemeLabel } from './dcma.js';
import { packById } from './industry/index.js';

/** G5: the base scheme (default: the strict DCMA 14) with an industry pack's thresholds on the real checks: criticalDensityMax -> EX2 pass band, highFloatDays -> FL1 float days, longDurationDays -> DU1 duration days. No pack, or a pack with no override, returns the base unchanged. */
export function industryScheme(packId: string | null | undefined, base: Record<string, any> = DEFAULT_SCHEME): Record<string, any> {
  const pack = packById(packId);
  const o = (pack || {}).dcma || {};
  if (!(o.criticalDensityMax || o.highFloatDays || o.longDurationDays)) return base;
  const days = (e: Record<string, any>, re: RegExp, n: number) => ({ ...e, filter: defOf(e, base.custom).filter.replace(re, (_m: string, k: string) => k + n) });
  const metrics = base.metrics.map((e: Record<string, any>) => {
    if (e.code === 'EX2' && o.criticalDensityMax) { const b = defOf(e, base.custom).bands; return { ...e, bands: { ...b, pass: o.criticalDensityMax, warn: Math.max(b.warn, o.criticalDensityMax) } }; }
    if (e.code === 'FL1' && o.highFloatDays) return days(e, /(tf_wd > )[0-9]+/, o.highFloatDays);
    if (e.code === 'DU1' && o.longDurationDays) return days(e, /(rem > )[0-9]+/, o.longDurationDays);
    return e;
  });
  return { ...editableScheme(base), metrics, name: schemeLabel(base) + ' · ' + pack!.label.split(' (')[0] };
}
