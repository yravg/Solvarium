// F38 Documentation hub: the data behind the page. Evidence tags, the register of sources, the project schema with its Spider counterpart, requirement -> help page -> test
// coverage, the formulas the help pages quote and the scope map from Spider MVP / v1 / v2 to SchedMate S1 .. S4. Pure: node tests check every reference against the repo
// (help guides, docs files, package.json scripts) and the schema against the demo project, so a page that points at nothing fails a test.
import { GUIDE_IDS } from '../../help/guides.js';
import { PAYLOAD_SCHEMA } from '../../projects/schema.js';
import { printPage, escHtml } from '../../analysis/forensics/print.js';

// ---- evidence tags (SP-00-01): a compatibility fact carries one; an untagged statement is read as a requirement
export const TAGS = [
  { id: 'APP', strength: 4, ex: '76 live-demo screenshots' },
  { id: 'RUN', strength: 4, ex: '82 wd, R$ 502,094.40' },
  { id: 'DOC', strength: 3, ex: '364 script commands' },
  { id: 'BOOK', strength: 2, ex: 'Possi, 4th ed.' },
  { id: 'INF', strength: 1, ex: 'Hammock minimum default 0' },
  { id: 'OURS', strength: 0, ex: 'MC target 10,000 iterations in 60 s' },
];
const TAG_RE = /\[(APP|RUN|DOC|BOOK|INF|OURS)\]/g;
/** tag use in a Markdown file: counts per tag and the "## " sections that carry none. Tags are written in brackets: [RUN], [DOC], [INF]. */
export function tagAudit(md) {
  const counts = { APP: 0, RUN: 0, DOC: 0, BOOK: 0, INF: 0, OURS: 0 };
  const secs = []; let cur = null;
  for (const line of String(md || '').split(/\r?\n/)) {
    const h = /^##\s+(.+)$/.exec(line);
    if (h) secs.push(cur = { title: h[1].trim(), tags: 0 });
    for (const m of line.matchAll(TAG_RE)) { counts[m[1]]++; if (cur) cur.tags++; }
  }
  const untagged = secs.filter(s => !s.tags).map(s => s.title);
  return { counts, sections: secs.length, untagged, ok: untagged.length === 0 };
}

// ---- source register (SP-AE-01): the eleven Spider sources of Appendix E are held outside the repo, the rest live in it
const S = (tag, name, loc, outside) => ({ tag, name, loc, outside: !!outside });
export const SOURCES = [
  S('DOC', 'Product page, data sheet, price lists, demo', 'raw/page_*, raw/pdf/', 1),
  S('DOC', 'Help sp_eng.chm v26.10.034, 800 topics', 'raw/help/', 1),
  S('DOC', 'import_e data-structure description', 'raw/help/import_e_*', 1),
  S('DOC', 'Script command reference (364 commands)', 'raw/script_commands*', 1),
  S('DOC', '"What\'s new" changelog', 'raw/whats_new_en.txt', 1),
  S('DOC', 'Russian manual (969 pp.), vendor papers', 'raw/pdf/', 1),
  S('APP', 'Live v26.10.034 demo UI: 76 screenshots', 'shots/, ui-notes.md', 1),
  S('RUN', 'Sample exports: 31 projects x 77 tables', 'samples/, samples_export/', 1),
  S('RUN', 'Rebuilt workbook exercises and logs', 'recreated/', 1),
  S('RUN', 'Academic Edition 23.08.006 study', 'academy/', 1),
  S('BOOK', 'Possi, Methodology and Quality, 4th ed.', 'training/', 1),
  S('RUN', 'Five 1km_road Spider exports', 'app/public/uploads/spider-demo', 0),
  S('DOC', 'Spider Gantt parity PRD and map', 'docs/plans/, docs/references/', 0),
  S('OURS', 'Decisions and session history', 'HANDOFF.md, CHANGELOG.md', 0),
  S('RUN', 'Client P6 / Excel fixtures', 'AIRL_P6_DIR (outside the repo)', 1),
];
export const sourceCounts = (rows = SOURCES) => ({ all: rows.length, outside: rows.filter(r => r.outside).length, inRepo: rows.filter(r => !r.outside).length });
/** the repo paths a source names (comma separated, trailing glob or slash allowed): used by the node test to check they exist */
export const repoPaths = (s) => (s.outside ? [] : s.loc.split(',').map(x => x.trim()).filter(Boolean));

// ---- canonical project schema (SP-05-03): entity -> fields, with unit, default and the Spider field each maps to (null = unmapped)
const F = (f, type, unit, def, spider, o = {}) => ({ f, type, unit, def, spider, ...o });
export const SCHEMA_VERSION = PAYLOAD_SCHEMA; // the version every saved payload carries (projects/schema.js)
export const SCHEMA = {
  Project: [F('name', 'string', '', 'required', 'project.Name'), F('unit', 'enum', '', 'wd', null), F('horizon', 'int', 'days', '220', null), F('defaultCal', 'string', '', 'first calendar', 'calendars[Main]'),
    F('deadlineWd', 'int', 'days (wd)', 'none', 'project.DirTime', { opt: true }), F('penaltyPerDay', 'number', 'currency / day', '0', null, { opt: true }), F('dayCost', 'number', 'currency / day', '0', null, { opt: true }), F('currency', 'string', '', '', null)],
  Calendar: [F('id', 'string', '', 'required', 'calendars.Code'), F('name', 'string', '', '', 'calendars.Name'), F('week', 'int[7]', 'work flag per weekday', '1,1,1,1,1,0,0', 'calendars.Mon..Sun'), F('day0', 'int', 'weekday of day 0', '0', null)],
  Activity: [F('id', 'string', '', 'required', 'activities.Code'), F('name', 'string', '', '', 'activities.Name'), F('dur', 'int', 'days (wd)', '1', 'DurPlan (h) / MeanWorkDay'), F('kind', 'enum', '', 'work', 'activities.DPH', { opt: true }),
    F('cal', 'string', '', 'project default', 'activities.Calen'), F('wbs', 'string', '', '', 'wbsObjects.ObjCode / ParentCode'), F('cstr', 'constraint', 'day index', 'none', 'activities.StartDir', { opt: true }), F('crash', 'object', 'days, currency', 'none', null)],
  Link: [F('id', 'string', '', 'required', 'links.PredCode'), F('type', 'enum', '', 'FS', 'links.TypeSF'), F('lag', 'int', 'days (wd)', '0', 'links.Lag + LagUnit')],
  Resource: [F('id', 'string', '', 'required', 'resources.Code'), F('name', 'string', '', '', 'resources.Name'), F('cap', 'int', 'units', '1', 'resources.Number'), F('rate', 'number', 'currency / day', '0', 'resourcesCosts.Hour x hours per day'), F('color', 'string', '', '', null)],
  Assignment: [F('req', 'map', 'crew units per resource', '{}', 'assigns.Number')],
  Cost: [F('rate', 'number', 'currency / day', '0', 'resourcesCosts.Hour x hours per day'), F('dayCost', 'number', 'currency / day', '0', null)],
  WBS: [F('wbs', 'string', 'path of node names', '', 'wbsCont.Name / Level')],
};
export const RESERVED = ['Material', 'Funding', 'Time x Location', 'Switch / Trigger'];
/** where each entity lives on a day-grid project: the object the fields are read from */
const SAMPLE = {
  Project: (p) => p, Calendar: (p) => p.calendars && Object.values(p.calendars)[0], Activity: (p) => (p.activities || [])[1],
  Link: (p) => { const a = (p.activities || []).find(x => x.preds && x.preds.length); return a && a.preds[0]; }, Resource: (p) => (p.resources || [])[0],
  Assignment: (p) => (p.activities || []).find(a => a.req && Object.keys(a.req).length), Cost: (p) => (p.resources || [])[0], WBS: (p) => (p.activities || [])[1],
};
/** fields of the schema that a real project lacks (non-optional ones), and the entities no sample object was found for. Empty = the schema describes the project. */
export function schemaCheck(project) {
  const missing = [], noSample = [];
  for (const [ent, fields] of Object.entries(SCHEMA)) {
    const o = SAMPLE[ent](project);
    if (!o) { noSample.push(ent); continue; }
    for (const fl of fields) if (!fl.opt && !(fl.f in o) && !(ent === 'Cost' && fl.f === 'dayCost' && 'dayCost' in project)) missing.push(ent + '.' + fl.f);
  }
  return { missing, noSample, ok: !missing.length && !noSample.length };
}
export const schemaStats = () => {
  const all = Object.values(SCHEMA).flat();
  return { entities: Object.keys(SCHEMA).length, fields: all.length, unmapped: all.filter(x => x.spider == null).length, reserved: RESERVED.length };
};

// ---- requirement coverage (SP-19-16 / NFR-016): requirement -> help page -> test. help = a guide id or a docs file, test = a package.json script; null = none yet.
export const HELP_PAGES = [...GUIDE_IDS.map(id => 'help/' + id), 'docs/ARCHITECTURE.md', 'docs/TESTS.md', 'docs/RELEASE.md', 'docs/WORKSPACE.md', 'src/io/README-spider.md', 'src/io/README-xer.md', 'src/io/README-xlsx.md'];
export const TEST_SUITES = ['test:engine', 'test:agent', 'test:xer', 'test:spider', 'test:xlsx', 'test:help', 'test:cpm-float-calendars', 'test:spider-minute-cpm', 'test:spider-rsc', 'test:singlefile-size', 'test:ws-c10', 'test:timeline', 'test:projects'];
const R = (id, title, help, test, planned) => ({ id, title, help, test, planned: !!planned });
export const REQUIREMENTS = [
  R('R-IMP-01', 'Import a P6 XER file', 'help/import-xer', 'test:xer'),
  R('R-IMP-02', 'Import a Spider Project JSON file', 'help/import-spider', 'test:spider'),
  R('R-IMP-03', 'Import an Excel schedule', 'help/import-excel', 'test:xlsx'),
  R('R-LVL-01', 'Level resources with the AIRL search', 'help/airl-search', 'test:engine'),
  R('R-QA-01', 'DCMA schedule health checks', 'help/dcma', 'test:agent'),
  R('R-AGT-01', 'Agent query templates', 'help/agent-templates', 'test:agent'),
  R('R-CPM-01', 'Total float in working days of the activity calendar', 'docs/ARCHITECTURE.md', 'test:cpm-float-calendars'),
  R('R-SPD-01', 'Spider minute CPM', 'src/io/README-spider.md', 'test:spider-minute-cpm'),
  R('R-SPD-02', 'Spider resource-constrained scheduling', 'docs/ARCHITECTURE.md', 'test:spider-rsc'),
  R('R-REL-01', 'Single-file size budget', 'docs/RELEASE.md', 'test:singlefile-size'),
  R('NFR-016', 'Documentation covers every requirement', 'docs/TESTS.md', 'test:help'),
  R('R-WS-01', 'Workspace windows are tested', 'docs/WORKSPACE.md', 'test:ws-c10'),
  R('R-TL-01', 'Timeline keeps its two looks', null, 'test:timeline'),
  R('R-PRJ-01', 'Projects and versions', null, 'test:projects'),
  R('R-ACC-01', 'Levelling bound of the s2 acceptance case', null, null, true),
];
/** state of one row: ok (help page and test), gap (a help page without a test, or a test without help), missing (neither), planned (flagged so, nothing yet) */
export const reqState = (r) => (r.planned && !r.help && !r.test ? 'planned' : r.help && r.test ? 'ok' : r.help || r.test ? 'gap' : 'missing');
/** coverage: rows with a help page over all rows, whole percent, plus the rows that lack one */
export function coverage(rows = REQUIREMENTS) {
  const withHelp = rows.filter(r => r.help).length;
  return { total: rows.length, withHelp, pct: rows.length ? Math.round(withHelp / rows.length * 100) : 0, noHelp: rows.filter(r => !r.help), noTest: rows.filter(r => !r.test) };
}

// ---- formulas the help pages quote (each with one worked example computed here, not typed)
export const FORMULAS = [
  { id: 'cpm', lines: ['ES = max(pred EF + lag)', 'LF = min(succ LS - lag)', 'TF = LS - ES'], links: ['levelling', 'costs'] },
  { id: 'levelling', lines: ['serial placement', 'first day every crew fits', 'order by priority rule (LST)'], links: ['cpm', 'costs'] },
  { id: 'costs', lines: ['cost = dur x sum(units x rate per day)'], links: ['levelling', 'eva'] },
  { id: 'eva', lines: ['SPI = BCWP / BCWS', 'CPI = BCWP / ACWP'], links: ['costs', 'cpm'] },
];
/** cost of one activity: duration x the sum of units x day rate. req = { RES: units }, rates = { RES: rate per day } */
export const activityCost = (dur, req, rates) => dur * Object.entries(req || {}).reduce((s, [r, u]) => s + u * ((rates && rates[r]) || 0), 0);
const r2 = (x) => Math.round(x * 100) / 100;
/** earned-value indexes; null when the divisor is 0 */
export const evaIndexes = ({ bcwp, bcws, acwp }) => ({ spi: bcws ? r2(bcwp / bcws) : null, cpi: acwp ? r2(bcwp / acwp) : null });
/** the first activity of the project that has a link and a crew, as a worked example of CPM and costs; cpm = { ES, EF, TF } maps */
export function workedExample(project, cpm) {
  const rates = Object.fromEntries(((project && project.resources) || []).map(r => [r.id, r.rate || 0]));
  const a = ((project && project.activities) || []).find(x => x.dur > 0 && x.preds && x.preds.length && x.req && Object.keys(x.req).length);
  if (!a) return null;
  return { id: a.id, name: a.name, dur: a.dur, req: a.req, es: cpm && cpm.ES ? cpm.ES[a.id] : null, ef: cpm && cpm.EF ? cpm.EF[a.id] : null, tf: cpm && cpm.TF ? cpm.TF[a.id] : null, cost: activityCost(a.dur, a.req, rates) };
}

// ---- scope map (SP-03-01..04): Spider MVP / v1 / v2 -> SchedMate S1..S4; Spider P0 / P1 / P2 = Must / Should / Could
export const PHASES = [{ id: 'S1', note: 'near' }, { id: 'S2', note: 'new' }, { id: 'S3', note: '' }, { id: 'S4', note: '' }];
const I = (id, name, phase, status, at) => ({ id, name, phase, status, at: at || '' });
export const SCOPE = {
  MVP: { prio: 'P0', moscow: 'Must', items: [
    I('cf', 'Casa Feliz s1 fixture', 'S1', 'partial', 'AT-001..006'), I('tmd', 'tmd001 and switch', 'S1', 'partial', 'AT-010..013'), I('links', 'Links and lags', 'S1', 'built', 'AT-020..023'),
    I('fragnet', 'Fragnet scaling', 'S1', 'partial', 'AT-030'), I('tsv', 'TSV round trip', 'S1', 'partial', 'CF-s1'), I('cpm', 'Calendars and CPM', 'S1', 'built'), I('drag', 'DRAG and Gantt', 'S1', 'built'), I('proj', 'Projects and versions', 'S1', 'built')] },
  v1: { prio: 'P1', moscow: 'Should', items: [
    I('import', 'MSP XML, XER, Excel', 'S1', 'built'), I('rcs', 'RCS levelling', 'S2', 'partial', 'AT-040..046'), I('control', 'Control and progress', 'S3', 'partial', 'AT-060..072'), I('mat', 'Materials and funding (NPV, IRR)', 'S2', 'missing'),
    I('cost', 'Cost model', 'S2', 'partial', 'AT-050..056'), I('sdpm', 'SDPM', 'S3', 'missing', 'AT-080..083')] },
  v2: { prio: 'P2', moscow: 'Could', items: [I('mc', 'Monte Carlo and tornado', 'S3', 'partial'), I('port', 'Portfolio, access rights, API', 'S4', 'partial')] },
};
export const scopeCounts = (key) => {
  const it = SCOPE[key].items, c = { total: it.length, built: 0, partial: 0, missing: 0 };
  it.forEach(i => c[i.status]++);
  return c;
};
/** items of a Spider scope that land in a SchedMate phase */
export const inPhase = (key, phase) => SCOPE[key].items.filter(i => i.phase === phase);
/** the exit criterion of each scope, as the sentence shown with its counts (v2 has none in the Spider PRD) */
export const EXIT = { MVP: 'Casa Feliz s1 reproduces 82 wd, 01/06/2009 to 22/09/2009, R$ 502,094.40', v1: 'AT-040..046 within tolerance; AT-050..056, AT-060..072, AT-080..083 pass', v2: null };

// ---- hub entries and search
export const HUB = [
  { id: 'tags', k: 'tags' }, { id: 'sources', k: 'sources' }, { id: 'schema', k: 'schema' }, { id: 'coverage', k: 'coverage' }, { id: 'formulas', k: 'formulas' }, { id: 'scope', k: 'scope' },
];
export const FORMAT_PAGES = [['README-spider.md', 'src/io/README-spider.md'], ['README-xer.md', 'src/io/README-xer.md'], ['README-xlsx.md', 'src/io/README-xlsx.md']];
export const ENGINE_PAGES = [['ARCHITECTURE.md', 'docs/ARCHITECTURE.md'], ['TESTS.md', 'docs/TESTS.md'], ['RELEASE.md', 'docs/RELEASE.md'], ['WORKSPACE.md', 'docs/WORKSPACE.md']];
/** words of the query must all appear in an entry; returns [{ sec, id, text }] across tags, sources, schema, requirements, formulas and scope items */
export function searchDocs(q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const pool = [];
  TAGS.forEach(t => pool.push({ sec: 'tags', id: t.id, text: t.id + ' ' + t.ex }));
  SOURCES.forEach((s, i) => pool.push({ sec: 'sources', id: 'src' + i, text: s.tag + ' ' + s.name + ' ' + s.loc }));
  Object.entries(SCHEMA).forEach(([e, fl]) => fl.forEach(f => pool.push({ sec: 'schema', id: e + '.' + f.f, text: e + ' ' + f.f + ' ' + f.type + ' ' + f.unit + ' ' + (f.spider || '') })));
  REQUIREMENTS.forEach(r => pool.push({ sec: 'coverage', id: r.id, text: r.id + ' ' + r.title + ' ' + (r.help || '') + ' ' + (r.test || '') }));
  FORMULAS.forEach(f => pool.push({ sec: 'formulas', id: f.id, text: f.id + ' ' + f.lines.join(' ') }));
  Object.entries(SCOPE).forEach(([k, s]) => s.items.forEach(i => pool.push({ sec: 'scope', id: k + '.' + i.id, text: k + ' ' + i.name + ' ' + i.at + ' ' + i.phase })));
  return pool.filter(p => words.every(w => p.text.toLowerCase().includes(w)));
}

/** the hub as Markdown (Markdown button) */
export function hubMarkdown() {
  const cv = coverage(), sc = schemaStats();
  return ['# Documentation hub', '', '## Evidence tags', ...TAGS.map(t => `- ${t.id}: ${t.ex}`), '', '## Source register', '', '| Tag | Source | Location |', '|---|---|---|',
    ...SOURCES.map(s => `| ${s.tag} | ${s.name} | ${s.outside ? 'held outside the repo: ' : ''}${s.loc} |`), '',
    `## Project schema (v${SCHEMA_VERSION}, ${sc.entities} entities, ${sc.fields} fields, ${sc.unmapped} unmapped)`, '',
    ...Object.entries(SCHEMA).flatMap(([e, fl]) => [`### ${e}`, ...fl.map(f => `- ${f.f} (${f.type}${f.unit ? ', ' + f.unit : ''}, default ${f.def || '-'}) = Spider ${f.spider || 'unmapped'}`)]), '',
    `## Requirement coverage: ${cv.withHelp} of ${cv.total} (${cv.pct} %)`, '', '| Requirement | Help page | Test | State |', '|---|---|---|---|',
    ...REQUIREMENTS.map(r => `| ${r.id} ${r.title} | ${r.help || 'missing'} | ${r.test || 'none yet'} | ${reqState(r)} |`), '',
    '## Formulas', ...FORMULAS.flatMap(f => ['### ' + f.id, ...f.lines.map(l => '- ' + l)]), '',
    '## Scope map', ...Object.entries(SCOPE).flatMap(([k, s]) => { const c = scopeCounts(k); return [`### ${k} (${s.prio} ${s.moscow}): ${c.built} built, ${c.partial} partial, ${c.missing} missing`, ...s.items.map(i => `- ${i.name} ${i.at} -> ${i.phase} (${i.status})`)]; })].join('\n');
}

/** the hub as a print-to-PDF page (the browser's Print dialog saves it as PDF): the Markdown text, escaped, under the title and the schema version */
export const hubPrintHtml = () => printPage('Solvarium documentation hub', `<h1>Solvarium documentation hub</h1><p class="stats"><span>schema v${SCHEMA_VERSION}</span></p><pre style="white-space:pre-wrap;font:11px/1.5 ui-monospace,monospace">${escHtml(hubMarkdown())}</pre>`, 'Solvarium documentation hub, schema v' + SCHEMA_VERSION);
