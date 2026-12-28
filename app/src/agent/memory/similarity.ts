// Agent memory, the pure parts: wording -> tokens, a project -> its class signature, how alike two classes are, and the KPI gain of an edit.
// Imports nothing (the memory modules stay light and can run in a worker). Docs: docs/superpowers/specs/2026-10-12-agent-memory-design.md.

export const TYPES = ['construction', 'offshore', 'surgery', 'manufacturing', 'software', 'generic', 'any'] as const;
export type ProjectTypeClass = (typeof TYPES)[number];

export const SIZES = ['xs', 's', 'm', 'l', 'xl', 'any'] as const;
export type ProjectSizeClass = (typeof SIZES)[number];

export const CALS = ['5d', '6d', '7d', 'mixed', 'any'] as const;
export type ProjectCalClass = (typeof CALS)[number];

export const ENGINES = ['airl', 'spider', 'none', 'any'] as const;
export type ProjectEngineClass = (typeof ENGINES)[number];

export interface ProjectClassSignature {
  type: ProjectTypeClass;
  size: ProjectSizeClass;
  cal: ProjectCalClass;
  eng: ProjectEngineClass;
}

export interface MemoryProjectLike {
  name?: string | null;
  domain?: { kind?: string } | null;
  activities?: ReadonlyArray<{ name?: string | null; wbs?: string | null; cal?: string | null }>;
  resources?: ReadonlyArray<{ name?: string | null }>;
  calendars?: Record<string, { week?: unknown[] } | undefined>;
  defaultCal?: string;
  spiderSource?: unknown;
}

export const OUTCOMES = ['accepted', 'rejected', 'undone'] as const;
export type MemoryOutcome = (typeof OUTCOMES)[number];

export type MemoryKpiKey = 'finish' | 'cost' | 'over' | 'critical' | 'float';
export type MemoryKpiSnapshot = Partial<Record<MemoryKpiKey, number>>;

// ---------------------------------------------------------------- tokens
const STOP = new Set(('the and for with from that this then than into onto over under all any are was has have not but you your our their its out per via too can will would should could please just make ' +
  'day days wd week weeks month months percent pct hour hours by to of in on at it is be as an or if so do we me my us ' +
  'dan yang untuk dengan dari ini itu ke di pada oleh atau hari minggu bulan persen tolong buat').split(' '));
const stem = (w: string): string => (w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);

/** Lower-case word stems of a text: stop words, units and one-letter words dropped, light plural stemming, unique, at most 24. */
export function tokenize(text: unknown): string[] {
  const out: string[] = [], seen = new Set<string>();
  for (const raw of String(text == null ? '' : text).slice(0, 2000).toLowerCase().match(/\p{L}[\p{L}\p{N}]*/gu) || []) {
    if (STOP.has(raw)) continue;
    const w = stem(raw);
    if (w.length < 3 || STOP.has(w) || seen.has(w)) continue;
    seen.add(w); out.push(w);
    if (out.length >= 24) break;
  }
  return out;
}

const OP_RULES: ReadonlyArray<readonly [string, RegExp]> = [ // first match wins; an op name the agent already uses (agent.js EDIT_OPS) or a generative kind (intents.js)
  ['split_activity', /\bsplit|divide|break (?:it )?(?:up|into)|\bphase(?:d)? the\b/],
  ['set_priority', /\bpriorit/], // before set_resource: "priority in the resource levelling" is about the priority
  ['set_resource', /\b(crew|crews|worker|workers|labou?r|gang|team|rig|crane|vessel|resource|capacity|shift|tenaga|kru)\b/],
  ['weather_downtime', /\b(weather|monsoon|rain|storm|downtime|sea state|cuaca)\b/],
  ['resequence', /\bre-?sequenc|\breorder|\bswap\b|\border of\b|\bsequence\b|\bparalleli[sz]/],
  ['add_lag_after', /\b(lag|lead|overlap|fast-?track|tumpang)\b/],
  ['delay_start', /\b(delay|postpone|push|defer|slip|later|tunda|mundur)\b/],
  ['multiply_duration', /\b(crash|accelerat|speed|shorten|reduce|faster|compress|cut|percepat|kurangi|productiv)/],
];
/** The edit op the wording points at ('' when it names none). Used to give a query an `op:` token, never to edit anything. */
export function guessOp(text: unknown): string {
  const t = String(text == null ? '' : text).toLowerCase();
  for (const [op, re] of OP_RULES) if (re.test(t)) return op;
  return '';
}

// ---------------------------------------------------------------- project class
const LEX: Record<Exclude<ProjectTypeClass, 'generic' | 'any'>, RegExp> = {
  construction: /\b(excavat|pil(?:e|ing)|foundation|concrete|rebar|formwork|slab|masonry|roof|faca?de|plaster|drainage|backfill|paving|asphalt|superstructure|groundwork|mep|handover|screed|brick|scaffold)/g,
  offshore: /\b(jacket|topside|pipeline|subsea|vessel|mobili[sz]|hook-?up|riser|spool|fpso|barge|platform|offshore|tow\b|sail|decommission)/g,
  software: /\b(sprint|epic|backend|frontend|deploy|release|bug|api\b|qa\b|unit test|code review|feature|backlog)/g,
  surgery: /\b(surg|patient|theat|anaesth|anesth|operating|ward\b|icu\b|recovery)/g,
  manufacturing: /\b(machine|changeover|assembly|weld|cnc|batch|tooling|lathe|milling|paint shop)/g,
};
const sizeOf = (n: number): Exclude<ProjectSizeClass, 'any'> => (n <= 30 ? 'xs' : n <= 150 ? 's' : n <= 600 ? 'm' : n <= 2500 ? 'l' : 'xl');

function typeOf(project: MemoryProjectLike): Exclude<ProjectTypeClass, 'any'> {
  const dk = project.domain && project.domain.kind; // ARCL domain datasets (engine/arcl.js): surgery, manufacturing
  if (dk === 'surgery' || dk === 'manufacturing') return dk;
  const acts = project.activities || [], step = Math.max(1, Math.floor(acts.length / 200));
  const text: Array<string | null | undefined> = [project.name, ...(project.resources || []).map(r => r.name)];
  for (let i = 0; i < acts.length; i += step) text.push(acts[i].name, acts[i].wbs);
  const t = text.filter(Boolean).join(' ').toLowerCase();
  let best: Exclude<ProjectTypeClass, 'any'> = 'generic', hits = 1, second = 0; // at least two hits, and clearly ahead of the runner-up
  for (const [k, re] of Object.entries(LEX) as Array<[Exclude<ProjectTypeClass, 'generic' | 'any'>, RegExp]>) {
    const n = (t.match(re) || []).length;
    if (n > hits) { second = hits; hits = n; best = k; } else if (n > second) second = n;
  }
  return best !== 'generic' && hits > second ? best : 'generic';
}

function calOf(project: MemoryProjectLike): Exclude<ProjectCalClass, 'any'> {
  const cals = project.calendars || {}, dflt = project.defaultCal || '';
  const used = new Set<string>((project.activities || []).map(a => a.cal || dflt));
  if (used.size > 1) return 'mixed';
  const cal = cals[[...used][0]] || cals[dflt], week = cal && cal.week;
  if (!Array.isArray(week)) return '5d';
  const n = week.filter(Boolean).length;
  return n === 7 ? '7d' : n === 6 ? '6d' : n === 5 ? '5d' : 'mixed';
}

const classCache = new WeakMap<object, { n: number; base: { type: ProjectTypeClass; size: ProjectSizeClass; cal: ProjectCalClass } }>(); // project object -> { n, base }; a project is replaced, not edited, by the app (the count guards the rest)
/**
 * The class signature of a project: { type, size, cal, eng }. eng = the levelling engine the numbers come from:
 * 'airl' (day grid, AIRL), 'spider' (Spider RSC), 'none'; `engine` wins, else a Spider source means spider, resources mean airl.
 * null when it is not a project.
 */
export function projectClass(project: MemoryProjectLike | null | undefined, { engine }: { engine?: string } = {}): ProjectClassSignature | null {
  if (!project || !Array.isArray(project.activities)) return null;
  let c = classCache.get(project);
  if (!c || c.n !== project.activities.length) { c = { n: project.activities.length, base: { type: typeOf(project), size: sizeOf(project.activities.length), cal: calOf(project) } }; classCache.set(project, c); }
  const eng: ProjectEngineClass = engine && (ENGINES as ReadonlyArray<string>).includes(engine) && engine !== 'any'
    ? (engine as ProjectEngineClass)
    : project.spiderSource ? 'spider' : (project.resources || []).length ? 'airl' : 'none';
  return { ...c.base, eng };
}

export const classKey = (c: ProjectClassSignature): string => c.type + '/' + c.size + '/' + c.cal + '/' + c.eng;

// related types: a worked example of one is a weak hint for the other
const AFFINITY: Record<string, number> = { 'construction|offshore': 0.55, 'manufacturing|surgery': 0.4, 'construction|manufacturing': 0.3, 'offshore|manufacturing': 0.3, 'construction|software': 0.15 };
const typeSim = (a: ProjectTypeClass, b: ProjectTypeClass): number => (a === b ? 1 : a === 'any' || b === 'any' ? 0.8 : a === 'generic' || b === 'generic' ? 0.4 : AFFINITY[a + '|' + b] || AFFINITY[b + '|' + a] || 0.1);
const sizeSim = (a: ProjectSizeClass, b: ProjectSizeClass): number => (a === b ? 1 : a === 'any' || b === 'any' ? 0.8 : 1 - Math.abs(SIZES.indexOf(a) - SIZES.indexOf(b)) / 4);
const calSim = (a: ProjectCalClass, b: ProjectCalClass): number => (a === b ? 1 : a === 'any' || b === 'any' ? 0.8 : a === 'mixed' || b === 'mixed' ? 0.5 : Math.abs(CALS.indexOf(a) - CALS.indexOf(b)) === 1 ? 0.7 : 0.4);
const engSim = (a: ProjectEngineClass, b: ProjectEngineClass): number => (a === b ? 1 : a === 'any' || b === 'any' ? 0.8 : a === 'none' || b === 'none' ? 0.55 : 0.45);

/** How alike two class signatures are, 0..1 (1 = same type, size, calendar and engine). Weights: type .4, engine .3, size .2, calendar .1. */
export const classSim = (a: ProjectClassSignature, b: ProjectClassSignature): number => Math.round((0.4 * typeSim(a.type, b.type) + 0.3 * engSim(a.eng, b.eng) + 0.2 * sizeSim(a.size, b.size) + 0.1 * calSim(a.cal, b.cal)) * 1e6) / 1e6;

// ---------------------------------------------------------------- outcome, gain
export const OUTCOME_W: Record<MemoryOutcome, number> = { accepted: 1, undone: 0.3, rejected: 0.12 };
export const SEED_W = 0.7; // a seed fits a class on paper; the planner's own accepted change on a similar project counts for more

const KPI_W: Record<MemoryKpiKey, number> = { finish: 0.6, cost: 0.15, over: 0.15, critical: 0.05, float: 0.05 };
export const KPI_KEYS: MemoryKpiKey[] = Object.keys(KPI_W) as MemoryKpiKey[];
/** The KPI gain of an edit in [-1, 1]: weighted relative change over the KPIs both sides have (finish, cost, over-capacity, critical count: lower is better; float: higher). 0.10 = a 10 % better finish. null with no KPI in common. */
export function gainOf(before: MemoryKpiSnapshot | null | undefined, after: MemoryKpiSnapshot | null | undefined): number | null {
  if (!before || !after) return null;
  let sum = 0, w = 0;
  for (const k of KPI_KEYS) {
    const b = before[k], a = after[k];
    if (b === undefined || a === undefined || !Number.isFinite(b) || !Number.isFinite(a)) continue;
    const den = Math.max(Math.abs(a), Math.abs(b));
    sum += KPI_W[k] * (den ? (k === 'float' ? a - b : b - a) / den : 0); w += KPI_W[k];
  }
  return w ? Math.round((sum / w) * 1e6) / 1e6 : null;
}
