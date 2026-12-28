// Source stamp for text exports (F01/F02 acceptance): every analysis file that leaves the app names the revision it
// was computed on and whether that revision passed P6 parity. The Shell publishes the open revision on each render;
// the download helpers of the analysis areas call `stamped`. XLSX and other binary files are not touched.

export interface ExportStampMeta {
  name?: string;
  rev?: string;
  dataDate?: string;
}

export interface ExportStampParity {
  state?: string;
  mismatches?: number | null;
}

export interface ExportStampState {
  meta: ExportStampMeta;
  parity: ExportStampParity | null | undefined;
}

export type ParityWord = 'passed' | 'failed' | 'not checked';

export interface EngineRuleRef {
  key: string;
  id: string;
  version: string;
  hash: string;
  fallback?: boolean;
  point?: string;
}

export interface RuleStampItem {
  ref: string;
  state: 'ok' | 'fallback' | 'missing' | 'unverified';
}

let cur: ExportStampState | null = null;

export const setExportStamp = (meta: ExportStampMeta | null | undefined, parity?: ExportStampParity | null): void => {
  cur = meta ? { meta, parity } : null;
};
// the calculation profile of the open project (state/spider.js calcStamp): what drove the dates of everything that is exported
let calc = '';
export const setCalcStamp = (text: unknown): void => { calc = text ? String(text) : ''; };

/** passed | failed | not checked (rejected files, logic loops and unknown all count as not checked). */
export const parityWord = (p: ExportStampParity | null | undefined): ParityWord =>
  (p && p.state === 'passed' ? 'passed' : p && p.state === 'failed' ? 'failed' : 'not checked');

export function stampLine(s: ExportStampState | null = cur): string {
  if (!s) return '';
  const { meta, parity } = s, w = parityWord(parity);
  return [meta.name, meta.rev, meta.dataDate && 'DD ' + meta.dataDate, 'parity ' + w + (w !== 'not checked' && parity && parity.mismatches != null ? ' · ' + parity.mismatches + ' mismatches' : ''), calc].filter(Boolean).join(' · ');
}

/** CSV gets a `# ` first line, Markdown a quote line; a file that already names its parity status is left as is. */
export function stamped<T>(name: string, data: T): T | string {
  if (typeof data !== 'string' || !cur || /parity/i.test(data.slice(0, 600))) return data;
  const line = stampLine();
  return /\.csv$/i.test(name) ? '# ' + line + '\r\n' + data : /\.md$/i.test(name) ? '> ' + line + '\n\n' + data : data;
}

// PLG-033: the engine rules behind the plan, for the calc stamp. order = the priority rule that made the order on screen ({ key, id, version,
// hash, fallback }); used = the rules recorded on the version (project.ext.PLG.engine); missing = those not installed here. One item per rule:
// { ref: 'x:<key>/<id>@<version>#<hash>', state: 'ok' | 'fallback' | 'missing' | 'unverified' }. missing = null: the registry has not booted yet.
export const ruleRef = (r: EngineRuleRef): string => 'x:' + r.key + '/' + r.id + '@' + r.version + '#' + r.hash;
export function ruleStampItems(order: EngineRuleRef | null | undefined, used: EngineRuleRef[] = [], missing: EngineRuleRef[] | null = []): RuleStampItem[] {
  const out: RuleStampItem[] = [], seen = new Set<string>();
  const add = (r: EngineRuleRef, state: RuleStampItem['state']): void => { const ref = ruleRef(r); if (!seen.has(ref)) { seen.add(ref); out.push({ ref, state }); } };
  if (order) add(order, order.fallback ? 'fallback' : 'ok');
  for (const u of used) if (!missing) add(u, 'unverified'); else if (missing.includes(u)) add(u, 'missing'); else if (u.point !== 'priority.rule') add(u, 'ok'); // a recorded priority rule shows only while its order is on screen
  return out;
}
