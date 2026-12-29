// CLAIMS-15 (WF-T16): a client's risk register workbook with its own column names, read into the risk fields of Risk · Register (register.js
// row shape: id, title, prob 0..100, o / ml / p working days, acts, owner, ...). The Register's own Import (register.js registerFromXlsx /
// registerFromCsv) needs the literal app headers; this module finds the header row and maps each column by what its name says, then maps the
// "affected activities" cell to activities of the open schedule by id, else by name. Pure: no storage, no engine, no clock.
//
// Contract
//   mapRegister(sheets, project) -> { ok: false, reason } | { ok: true, sheet, headerRow (1-based), mapping: [{ field, header }],
//     rows: [{ line, id, title, description?, prob, o, ml, p, acts: [ids], owner?, category?, mitigation?, fixedImpact?: true,
//              matched: [{ text, id, by: 'id' | 'name' }], unmatched: [text], problems: [text] }], scale: 'percent' | 'fraction' | null }
//     sheets: [{ name, rows: [[cell text]] }] (workspace/logic/chatRefs.js ref.sheets). The first sheet with a header row naming a risk title
//     (or id) and a probability column wins. reason: 'no-header' (no such sheet) | 'no-rows' (header found, no risk row under it).
//     prob: a percent cell ("40", "40%") stays percent; when every probability cell of the sheet is 0..1 they are read as fractions (x 100,
//     scale 'fraction'). A word ("High") is not read: the row gets a problem. Impact: numbers of working days; "2 w" / "2 weeks" = weeks x 5
//     working days (stated in the answer). One impact column only (no min / max): O = ML = P, fixedImpact: true.
//   rowProblems are the reasons a row cannot enter the register as it is (register.js validateRisk wording); a row with problems is listed
//     as a question, never entered.
//   WEEK_WD = 5

import { wasmRegisterMapEvalRows } from '../../engine/analysisWasmBridge.ts';

export type RegisterMapField = 'id' | 'prob' | 'o' | 'p' | 'ml' | 'impact' | 'acts' | 'owner' | 'category' | 'mitigation' | 'description' | 'title';

export interface RegisterMapSheet {
  name: string;
  rows?: unknown[][];
  grid?: unknown[][];
}

export interface RegisterMapProject {
  activities?: Array<{ id: string; name?: string }>;
}

export interface MatchedActivity {
  text: string;
  id: string;
  by: 'id' | 'name';
}

export interface MatchActsResult {
  matched: MatchedActivity[];
  unmatched: string[];
}

export interface MappedRegisterRow {
  line: number;
  id: string;
  title: string;
  prob: number | null;
  o: number | null;
  ml: number | null;
  p: number | null;
  acts: string[];
  matched: MatchedActivity[];
  unmatched: string[];
  problems: string[];
  description?: string;
  owner?: string;
  category?: string;
  mitigation?: string;
  fixedImpact?: true;
}

export type MapRegisterResult =
  | {
      ok: true;
      sheet: string;
      headerRow: number;
      mapping: Array<{ field: string; header: string }>;
      rows: MappedRegisterRow[];
      scale: 'percent' | 'fraction' | null;
      weekWd: number;
    }
  | {
      ok: false;
      reason: 'no-header' | 'no-rows';
      sheet?: string;
    };

export interface RegisterImportRow {
  id: string;
  title: string;
  prob: number | null;
  o: number | null;
  ml: number | null;
  p: number | null;
  acts: string[];
  status: 'accepted';
  source: string;
  description?: string;
  owner?: string;
  category?: string;
  mitigation?: string;
}

const norm = (h: unknown): string => String(h == null ? '' : h).toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
export const WEEK_WD = 5;

// column -> field, first test that matches wins; a header naming post / residual figures is left out (the pre-mitigation model is read)
const POST = /\b(?:post|residual|after|mitigated|target)\b/;
const FIELDS: Array<[RegisterMapField, (h: string) => boolean]> = [
  ['id', (h) => /^(?:risk\s+)?(?:id|ref|reference|no|number|#)$|^risk\s+(?:id|ref|no|number|code)\b|^id\b/.test(h)],
  ['prob', (h) => /\b(?:likelihood|probability|prob|chance)\b/.test(h) && !POST.test(h)],
  ['o', (h) => /\b(?:min|minimum|optimistic|best(?:\s+case)?|low)\b/.test(h) && !POST.test(h)],
  ['p', (h) => /\b(?:max|maximum|pessimistic|worst(?:\s+case)?|high)\b/.test(h) && !POST.test(h)],
  ['ml', (h) => /\b(?:most\s+likely|ml|likely|mode)\b/.test(h) && !/likelihood/.test(h) && !POST.test(h)],
  ['impact', (h) => /\b(?:impact|delay|days|duration)\b/.test(h) && !/\b(?:cost|money|usd|eur|gbp|\$)\b/.test(h) && !POST.test(h)],
  ['acts', (h) => /\b(?:activit\w*|tasks?|affect\w*|linked|schedule\s+link)\b/.test(h)],
  ['owner', (h) => /\bowner\b|\bresponsible\b|\bassigned\b/.test(h)],
  ['category', (h) => /\b(?:category|type|class)\b/.test(h)],
  ['mitigation', (h) => /\b(?:mitigation|response|action)\b/.test(h)],
  ['description', (h) => /\b(?:description|cause|details?|effect)\b/.test(h)],
  ['title', (h) => /\b(?:title|name|risk|event)\b/.test(h)],
];
function headerMap(row: unknown[] | null | undefined): Partial<Record<RegisterMapField, number>> {
  const out: Partial<Record<RegisterMapField, number>> = {};
  (row || []).forEach((c, j) => { const h = norm(c); if (!h) return; for (const [f, t] of FIELDS) if (out[f] == null && t(h)) { out[f] = j; break; } });
  if (out.title == null && out.description != null) { out.title = out.description; delete out.description; } // "Risk description" is the title when no title column
  return out;
}
const isHeader = (m: Partial<Record<RegisterMapField, number>>): boolean => (m.title != null || m.id != null) && m.prob != null;

const num = (v: unknown): { n: number; u: string } | null => { const m = /^\s*(-?\d+(?:[.,]\d+)?)\s*(%|d|days?|wd|w|wks?|weeks?)?\s*$/i.exec(String(v == null ? '' : v)); return m ? { n: +m[1].replace(',', '.'), u: (m[2] || '').toLowerCase() } : null; };
const days = (v: unknown): number | null => { const x = num(v); return !x || x.u === '%' ? null : /^w/.test(x.u) ? x.n * WEEK_WD : x.n; };

// the activities a cell names: each piece (split on , ; / | new line) is an activity id (any case), else a full activity name, else the one
// activity whose name holds the piece; a piece with spaces that is none of those is tried word by word as ids
export function matchActs(cell: unknown, project: RegisterMapProject | null | undefined): MatchActsResult {
  const acts = (project && project.activities) || [], byId = new Map(acts.map(a => [String(a.id).toLowerCase(), a]));
  const byName = new Map(acts.map(a => [String(a.name || '').toLowerCase().trim(), a]));
  const matched: MatchedActivity[] = [], unmatched: string[] = [];
  for (const raw of String(cell == null ? '' : cell).split(/[,;|/\n]+/)) {
    const t = raw.trim().replace(/^#/, ''), lo = t.toLowerCase();
    if (!t) continue;
    if (byId.has(lo)) { matched.push({ text: t, id: byId.get(lo)!.id, by: 'id' }); continue; }
    if (byName.has(lo)) { matched.push({ text: t, id: byName.get(lo)!.id, by: 'name' }); continue; }
    const part = lo.length > 3 ? acts.filter(a => String(a.name || '').toLowerCase().includes(lo)) : [];
    if (part.length === 1) { matched.push({ text: t, id: part[0].id, by: 'name' }); continue; }
    const words = lo.split(/\s+/).filter(w => byId.has(w));
    if (words.length && words.length === lo.split(/\s+/).length) { for (const w of words) matched.push({ text: w, id: byId.get(w)!.id, by: 'id' }); continue; }
    unmatched.push(t);
  }
  return { matched, unmatched };
}

export function mapRegister(sheets: RegisterMapSheet[] | null | undefined, project: RegisterMapProject | null | undefined): MapRegisterResult {
  for (const s of sheets || []) {
    const grid = s.rows || s.grid || [];
    for (let i = 0; i < Math.min(grid.length, 30); i++) {
      const m = headerMap(grid[i]);
      if (!isHeader(m)) continue;
      const body = grid.slice(i + 1).map((r, k) => ({ r, line: i + k + 2 })).filter(x => (x.r || []).some(c => String(c == null ? '' : c).trim()));
      if (!body.length) return { ok: false, reason: 'no-rows', sheet: s.name };
      const cell = (r: unknown[], f: RegisterMapField): string => (m[f] == null ? '' : String(r[m[f]!] == null ? '' : r[m[f]!]).trim());
      const ranged = m.o != null || m.p != null || m.ml != null;
      const nRows = body.length;
      const probVal = new Float64Array(nRows);
      const probIsPct = new Uint8Array(nRows);
      const hasTitle = new Uint8Array(nRows);
      const hasProbText = new Uint8Array(nRows);
      const oVal = new Float64Array(nRows);
      const mlVal = new Float64Array(nRows);
      const pVal = new Float64Array(nRows);
      const hasMlText = new Uint8Array(nRows);
      const hasActs = new Uint8Array(nRows);
      const actResults: MatchActsResult[] = new Array(nRows);
      const actLists: string[][] = new Array(nRows);
      for (let idx = 0; idx < nRows; idx++) {
        const { r } = body[idx];
        hasTitle[idx] = cell(r, 'title') ? 1 : 0;
        const pTxt = cell(r, 'prob');
        hasProbText[idx] = pTxt ? 1 : 0;
        const pv = num(pTxt);
        probVal[idx] = pv ? pv.n : NaN;
        probIsPct[idx] = pv && pv.u === '%' ? 1 : 0;
        if (ranged) {
          const ov = days(cell(r, 'o')), mv = days(cell(r, 'ml')), pv2 = days(cell(r, 'p'));
          oVal[idx] = ov ?? NaN; mlVal[idx] = mv ?? NaN; pVal[idx] = pv2 ?? NaN;
          hasMlText[idx] = cell(r, 'ml') ? 1 : 0;
        } else {
          const imp = days(cell(r, 'impact'));
          oVal[idx] = NaN; mlVal[idx] = imp ?? NaN; pVal[idx] = NaN;
          hasMlText[idx] = cell(r, 'impact') ? 1 : 0;
        }
        const a = matchActs(cell(r, 'acts'), project);
        actResults[idx] = a;
        const ids = [...new Set(a.matched.map(x => x.id))];
        actLists[idx] = ids;
        hasActs[idx] = ids.length ? 1 : 0;
      }
      const w = wasmRegisterMapEvalRows(probVal, probIsPct, hasTitle, hasProbText, oVal, mlVal, pVal, hasMlText, hasActs, ranged);
      const head = grid[i], mapping = Object.entries(m).filter(([f]) => f !== 'impact' || !ranged).map(([field, j]) => ({ field: field === 'impact' ? 'ml' : field, header: String(head[j as number]) }));
      if (w) {
        const scale: 'percent' | 'fraction' | null = w[0] === 2 ? 'fraction' : w[0] === 1 ? 'percent' : null;
        const rows: MappedRegisterRow[] = body.map(({ r, line }, idx) => {
          const base = 1 + idx * 6;
          const prob = Number.isNaN(w[base]) ? null : w[base];
          const o = Number.isNaN(w[base + 1]) ? null : w[base + 1];
          const ml = Number.isNaN(w[base + 2]) ? null : w[base + 2];
          const p = Number.isNaN(w[base + 3]) ? null : w[base + 3];
          const fixedImpact = w[base + 4] !== 0;
          const bits = w[base + 5] | 0;
          const problems: string[] = [];
          if (bits & 1) problems.push('no title');
          if (bits & 2) problems.push(`probability "${cell(r, 'prob')}" is not a number`);
          if (bits & 4) problems.push('no probability');
          if (bits & 8) problems.push(`probability ${prob}% is outside 0-100%`);
          if (bits & 16) problems.push('no most likely impact');
          if (bits & 32) problems.push('the impact is not a number of days');
          if (bits & 64) problems.push('no impact in days');
          if (bits & 128) problems.push('impact needs min <= most likely <= max');
          if (bits & 256) {
            const a = actResults[idx];
            problems.push(a.unmatched.length ? 'no activity of the open schedule matches ' + a.unmatched.map(x => '"' + x + '"').join(', ') : 'no affected activity');
          }
          const out: MappedRegisterRow = {
            line, id: cell(r, 'id') || 'row ' + line, title: cell(r, 'title'),
            prob, o, ml, p, acts: actLists[idx], matched: actResults[idx].matched, unmatched: actResults[idx].unmatched, problems,
          };
          for (const f of ['description', 'owner', 'category', 'mitigation'] as const) if (cell(r, f)) out[f] = cell(r, f);
          if (fixedImpact) out.fixedImpact = true;
          return out;
        });
        return { ok: true, sheet: s.name, headerRow: i + 1, mapping, rows, scale, weekWd: WEEK_WD };
      }
      const probs = body.map(x => num(cell(x.r, 'prob'))).filter((x): x is { n: number; u: string } => Boolean(x));
      const fraction = probs.length > 0 && probs.every(x => x.u !== '%' && x.n >= 0 && x.n <= 1) && probs.some(x => x.n < 1);
      const rows: MappedRegisterRow[] = body.map(({ r, line }) => {
        const problems: string[] = [], id = cell(r, 'id') || 'row ' + line, title = cell(r, 'title');
        const pv = num(cell(r, 'prob')), prob = pv ? Math.round((fraction ? pv.n * 100 : pv.n) * 100) / 100 : null;
        if (!title) problems.push('no title');
        if (prob == null) problems.push(cell(r, 'prob') ? `probability "${cell(r, 'prob')}" is not a number` : 'no probability');
        else if (prob < 0 || prob > 100) problems.push(`probability ${prob}% is outside 0-100%`);
        let o: number | null, ml: number | null, p: number | null, fixedImpact = false;
        if (ranged) { o = days(cell(r, 'o')); ml = days(cell(r, 'ml')); p = days(cell(r, 'p')); if (ml == null && o != null && p != null) problems.push('no most likely impact'); }
        else { o = ml = p = days(cell(r, 'impact')); fixedImpact = ml != null; }
        if (ml == null && !problems.includes('no most likely impact')) problems.push(cell(r, ranged ? 'ml' : 'impact') ? 'the impact is not a number of days' : 'no impact in days');
        else if (ml != null && !(o != null && p != null && o <= ml && ml <= p)) problems.push('impact needs min <= most likely <= max');
        const a = matchActs(cell(r, 'acts'), project), acts = [...new Set(a.matched.map(x => x.id))];
        if (!acts.length) problems.push(a.unmatched.length ? 'no activity of the open schedule matches ' + a.unmatched.map(x => '"' + x + '"').join(', ') : 'no affected activity');
        const out: MappedRegisterRow = { line, id, title, prob, o, ml, p, acts, matched: a.matched, unmatched: a.unmatched, problems };
        for (const f of ['description', 'owner', 'category', 'mitigation'] as const) if (cell(r, f)) out[f] = cell(r, f);
        if (fixedImpact) out.fixedImpact = true;
        return out;
      });
      return { ok: true, sheet: s.name, headerRow: i + 1, mapping, rows, scale: probs.length ? (fraction ? 'fraction' : 'percent') : null, weekWd: WEEK_WD };
    }
  }
  return { ok: false, reason: 'no-header' };
}

// the register row a mapped row becomes (register.js shape); status 'accepted' so the Monte Carlo samples it (runState.js buildCfg)
export const registerRow = (x: MappedRegisterRow, file: string): RegisterImportRow => ({
  id: x.id, title: x.title, prob: x.prob, o: x.o, ml: x.ml, p: x.p, acts: x.acts, status: 'accepted', source: 'Imported from ' + file + ' (chat)',
  ...(x.description ? { description: x.description } : {}), ...(x.owner ? { owner: x.owner } : {}), ...(x.category ? { category: x.category } : {}), ...(x.mitigation ? { mitigation: x.mitigation } : {}),
});
