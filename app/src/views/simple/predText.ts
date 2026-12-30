export type PredType = 'FS' | 'SS' | 'FF' | 'SF';

export interface PredLink {
  id: string;
  type: PredType;
  lag: number;
}

function parseLag(s: string | undefined): number {
  if (s == null || s === '') return 0;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

/** Parse one predecessor token: `A1`, `A1:SS+2`, `A1FF-1`, `A1010 SS 3`. */
export function parsePredToken(raw: string): PredLink | null {
  const t = String(raw || '').trim();
  if (!t) return null;
  let rest = t;
  let lag = 0;
  const lagM = rest.match(/([+-]\d+)\s*$/);
  if (lagM && lagM.index != null && lagM.index > 0) {
    lag = parseLag(lagM[1]);
    rest = rest.slice(0, lagM.index).trim();
  } else {
    const spacedLag = rest.match(/^(.*?)\s+([+-]?\d+)\s*$/);
    if (spacedLag && /(?:FS|SS|FF|SF)$/i.test(spacedLag[1].trim())) {
      lag = parseLag(spacedLag[2]);
      rest = spacedLag[1].trim();
    }
  }
  let type: PredType = 'FS';
  const colon = rest.match(/^(.*?)\s*[:\s](FS|SS|FF|SF)\s*$/i);
  if (colon && colon[1].trim()) {
    rest = colon[1].trim();
    type = colon[2].toUpperCase() as PredType;
  } else {
    const suf = rest.match(/^(.*?)(FS|SS|FF|SF)\s*$/i);
    if (suf && suf[1] && /[A-Za-z0-9._-]$/.test(suf[1])) {
      rest = suf[1].trim();
      type = suf[2].toUpperCase() as PredType;
    }
  }
  const id = rest.replace(/[,;]+$/g, '').trim();
  if (!id) return null;
  return { id, type, lag };
}

export function parsePredText(raw: string, validIds?: Set<string>, selfId?: string): PredLink[] {
  const parts = String(raw || '').split(/[,;]+/);
  const out: PredLink[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const link = parsePredToken(part);
    if (!link) continue;
    if (selfId && link.id === selfId) continue;
    if (validIds && !validIds.has(link.id)) continue;
    if (seen.has(link.id)) continue;
    seen.add(link.id);
    out.push(link);
  }
  return out;
}

export function formatPredText(preds: Array<{ id?: string; type?: string; lag?: number }> | null | undefined): string {
  return (preds || []).map((p) => {
    const id = String(p.id || '').trim();
    if (!id) return '';
    const tyRaw = String(p.type || 'FS').toUpperCase();
    const ty = tyRaw && tyRaw !== 'FS' ? ':' + tyRaw : '';
    const lagN = Number(p.lag) || 0;
    const lag = lagN ? (lagN > 0 ? '+' + lagN : String(lagN)) : '';
    return `${id}${ty}${lag}`;
  }).filter(Boolean).join(', ');
}
