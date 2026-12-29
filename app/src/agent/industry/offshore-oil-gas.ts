import type { IndustryPack } from './standards.ts';
import raw from './offshore-oil-gas.json' with { type: 'json' };

function hydrate(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(hydrate);
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.__re) && o.__re.length === 2 && Object.keys(o).length === 1) {
      return new RegExp(String(o.__re[0]), String(o.__re[1]));
    }
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(o)) out[k] = hydrate(val);
    return out;
  }
  return v;
}

const pack = hydrate(raw) as IndustryPack;
export default pack;
