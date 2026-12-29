// SchedGen chat door (rules only, no model): "generate a realistic 18-month hospital schedule starting 3 Feb 2027" -> a generate spec;
// "make this schedule realistic" -> enrich. The sentence never edits anything: agent/planApp.js answers with a proposal the planner accepts.
// Pure; a model's tool arguments never reach SchedGen (the spec is read from the words here).
//
// Contract
//   schedgenIntent(msg) -> null | { kind: 'generate', spec: { industry, size?, months?, start?, brief }, quote } | { kind: 'enrich', quote }
import { industryOf, INDUSTRIES } from './knowledge.ts';

export interface SchedgenGenerateSpec {
  industry: string;
  size?: number;
  months?: number;
  start?: string;
  brief: string;
}

export type SchedgenIntent =
  | { kind: 'generate'; spec: SchedgenGenerateSpec; quote: string }
  | { kind: 'enrich'; quote: string };

const GEN = /\b(?:generate|create|build|make|draft|give\s+me)\b[^.?!]{0,60}\brealistic\b[^.?!]{0,80}\b(?:schedule|programme|program|plan|project)\b/i;
const ENRICH = /\bmake\b[^.?!]{0,25}\b(?:this|the|my|our|it)\b[^.?!]{0,25}\b(?:schedule|programme|project|plan)?\b[^.?!]{0,10}\b(?:realistic|more\s+realistic)\b|\b(?:add|fill\s+in)\s+realistic\s+detail\b|\benrich\b[^.?!]{0,20}\b(?:schedule|programme|project|plan)\b/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON = '(jan\\w*|feb\\w*|mar\\w*|apr\\w*|may|jun\\w*|jul\\w*|aug\\w*|sep\\w*|oct\\w*|nov\\w*|dec\\w*)';
const DATE = new RegExp('\\b(\\d{4})-(\\d{2})-(\\d{2})\\b|\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+' + MON + '\\.?,?\\s+(\\d{4})\\b|\\b' + MON + '\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b', 'i');
const iso = (y: number, m: number, d: number): string | null => { const s = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; return m >= 1 && m <= 12 && !Number.isNaN(Date.parse(s)) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s ? s : null; };
const mon = (w: string): number => MONTHS.indexOf(w.slice(0, 3).toLowerCase()) + 1;
function startOf(s: string): string | null {
  const m = DATE.exec(s);
  return !m ? null : m[1] ? iso(+m[1], +m[2], +m[3]) : m[4] ? iso(+m[6], mon(m[5]), +m[4]) : iso(+m[9], mon(m[7]), +m[8]);
}
const UNIT = /(\d+(?:[.,]\d+)?)\s*-?\s*(floors?|storeys?|stories|levels?|km|kilomet\w*|mwp|mw|wards?|modules?|spans?|units?|mtpa|packages?)\b/i;

export function schedgenIntent(msg: unknown): SchedgenIntent | null {
  const s = String(msg || ''), quote = s.replace(/\s+/g, ' ').trim().slice(0, 160);
  if (GEN.test(s)) {
    const industry = industryOf(s), u = UNIT.exec(s), months = /(\d{1,3})\s*-?\s*months?\b/i.exec(s), spec: SchedgenGenerateSpec = { industry, brief: quote };
    if (u) { const v = Number(u[1].replace(',', '.')), d = INDUSTRIES[industry].driver; if (v >= d.min && v <= d.max) spec.size = v; }
    if (months && +months[1] > 0) spec.months = +months[1];
    const st = startOf(s); if (st) spec.start = st;
    return { kind: 'generate', spec, quote };
  }
  if (ENRICH.test(s)) return { kind: 'enrich', quote };
  return null;
}
