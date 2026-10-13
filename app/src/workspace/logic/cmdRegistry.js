// F35 command registry (SP-AB-01, SP-15-06, SP-AB-19): every script command of Spider Project (the 364 rows of PRD Appendix B, cmdAll.js) as data with a name,
// family, functional group, parameter schema, effect text, script status and role policy; plus the SchedMate extension commands (prefix SM_), which close
// the GUI-only gaps and carry what an Agent proposal needs. Pure.
//
//   registry()            -> [entry]  in Appendix order (PROJDELETEGROUPS twice, `overload` 1 / 2)
//   entryOf(name, n = 0)  -> entry | null     (names are case-insensitive)
//   FAMILY_IDS            -> ['PROJ', 'DOC', 'CREATE', 'OTHER', 'SET']  (OPEN / CLOSE / DELETE / DIAGRAM / SAVEALL are 'OTHER')
//   familyCounts() / statusCounts() / PRIORITY_21
//   complete(prefix, limit) -> entries whose name starts with the prefix (editor completion)
//   checkArgs(entry, stmt)  -> { errors: [], warnings: [] }   unknown KEY, extra arguments, Y/N values
//   policyOf(entry, ctx)    -> null | { status: 403 | 402 | 404, reason }   role, archived / read-only, hidden node
//   argDigest(entry, stmt)  -> 16 hex characters, the audit digest of the arguments
//
// entry: { name, overload, family, group, groupLabel, signature, description, params, style, status, statusNote, ui, minRole, effect, audit, priority, ext }
//   status: 'implemented' (the script runs it) | 'stub' (runs a shortened version, the run says so) | 'unsupported' (stops the run: exit 2, or exit 1 with --skip-unsupported)
//   effect: 'read' | 'write' | 'admin'  ->  minRole viewer | planner | admin  (the registry roles of workspace/registry.js)
import { ROWS } from './cmdAll.js';
import { commandByName as refByName } from './cmdRef.js';
import { REGB_BOUND } from './cmdRegBStatus.js';
import { WHY_A } from './cmdWhyA.js';

// one-line reasons of the commands that stay unsupported (regA: A..M); a command not listed keeps the generic note
const WHY = { ...WHY_A };

export const FAMILY_IDS = ['PROJ', 'DOC', 'CREATE', 'OTHER', 'SET'];
const familyOf = (n) => (n.startsWith('PROJ') ? 'PROJ' : n.startsWith('DOC') ? 'DOC' : n.startsWith('CREATE') ? 'CREATE' : n.startsWith('SET') ? 'SET' : 'OTHER');

// functional group (the family reference of 15.2 and the Spider group of the detail drawer): first match wins
export const GROUPS = [
  ['OPEN', 'Open, create, save and close', /^(OPEN|CLOSE|CREATE|DELETE|SAVEALL|PROJSAVE|PROJOPENPROJ|PROJCLOSE|PROJADDPROJ)/],
  ['SCHED', 'Settings', /^(SET(FILEEXPIMP|CURR|DISTR|COPY|PROJMERGE)|PROJSET(?!RISK|COMPARE|SPEND|TREND|EVAREP|MONITOR|GANTT))/],
  ['CALC', 'Core calculation', /^PROJ(CALC(?!RISK|PROB)|SCHEDSTATISTIC|CRITICAL|TRANSFERDATA)/],
  ['RISK', 'Risk and probability', /^PROJ(CALC(RISK|PROB)|SETRISK|SETPROBPROJ|SETOPTPROJ|SETPESSPROJ|DELRISK|DELPROB|RECREATETREND(PROB|PROBMC))/],
  ['MON', 'Monitoring and performance input', /^PROJ(MONITOR|SETMONITOR|IMPORTFACT|SYNCACTUAL)/],
  ['STRUCT', 'Phases, structures and portfolios', /^PROJ(COPYPHASE|INSPROJ|DISTRIBUTE|CONSOLIDATE|TRUNCATE|UPDATEPHASE|UPDATECONTENT|STRUCT|SETSTRUCT|PORTFOLIO|SETPORTFOLIO|CREATEPAYMENT|MOVE|EXCLUDE|FOLD)/],
  ['EXPORT', 'Export', /^(PROJ(TAB)?(FILE|JSON|MSPXML|EXCEL|HTML|TEXT)?EXPORT|PROJSETP3EEXPORT|DOC(FILE|JSON|EXCEL|HTML|TEXT)EXPORT|PROJTABUPLOADTOWEB|PROJTABDOCCOPY)/],
  ['REPORT', 'Reports and trends', /^PROJ(MAKE|SET(SPEND|TREND|EVAREP)|RECREATETREND|CREATESTANDARDDOC)/],
  ['COMPARE', 'Comparison and baselines', /^PROJ(COMPARE|SETCOMPARE|DELCOMPARE|SETBASEPROJ)/],
  ['VIEW', 'Tables, Gantt and diagrams', /^(PROJ(TAB|GANTT|SETGANTT|DELETEGROUPS)|DIAGRAM)/],
  ['REF', 'Reference books', /^PROJ(APPLYREF|UPDATEREF)/],
  ['DOC', 'Documents', /^(DOC|OPENDOC)/],
];
const groupOf = (n) => { const g = GROUPS.find(x => x[2].test(n)); return g ? g[0] : 'OTHER'; };
export const groupLabel = (id) => (GROUPS.find(g => g[0] === id) || [0, 'Other'])[1];

// the 21 commands the verified House A scripts use (PRD 15.1), first to implement
export const PRIORITY_21 = ['SETFILEEXPIMP', 'CREATEPROJFILE', 'PROJCALCSCHED', 'PROJCALCCOST', 'PROJSETCALCRES', 'PROJCALCRES', 'PROJSAVEAS', 'PROJFILEEXPORT', 'CLOSEALL',
  'PROJSETSCHED', 'PROJSETSCHEDRESALL', 'PROJCALCSCHEDRES', 'OPENFILE', 'PROJSETPROP', 'PROJSETBASEPROJ', 'PROJMONITORINCLUDE', 'PROJMONITORFILEEXPORT',
  'PROJMONITORFILEIMPORT', 'PROJMONITORAPPLY', 'PROJCALCEVA', 'PROJRECREATETRENDVAR'];

// ---------------------------------------------------------------- script status of the commands the headless session binds (cmdSession.js has the handlers)
// [status, note]. A command not listed here takes the status of the c07 document / export runner (cmdRef.js), else it is unsupported.
export const BOUND = {
  ...REGB_BOUND,
  SETFILEEXPIMP: ['implemented', 'TEXT, MONITOR, DELIMITER and DATEORDER are used; every other key of the 29 is kept in the session and reported'],
  CREATEPROJFILE: ['implemented', 'reads the Spider tables of the TEXT folder (project and Spider source)'],
  OPENFILE: ['implemented', 'opens a Solvarium project file (.sprj.json) written by PROJSAVEAS, or a Spider JSON / tables export; a binary .sprj opens from Projects, Open file'],
  PROJSAVEAS: ['implemented', 'writes <code>.<ver>.sprj.json to the storage folder; the file reopens with OPENFILE'],
  PROJSAVE: ['implemented', 'saves under the code and version the project already has'],
  PROJSAVEWITHOUTCOSTS: ['implemented', 'writes <code>.<ver>.sprj.json without any cost data (rates, cost records, prices); refuses the open version, which keeps its costs'],
  CLOSE: ['implemented', 'closes the current project; the session keeps the files it wrote'],
  CLOSEALL: ['implemented', 'SAVE : Y saves first, N discards'],
  PROJCLOSE: ['implemented', 'same as CLOSE'],
  PROJSETSCHED: ['implemented', 'TYPE STANDARD | ADVANCED | OPTIM | OPTIMPLUS | PREVVER(SION), DIRFORW, PRIOR (default AlapStart, as the Spider doc), ORDERASC, and on the Spider profile PRIORPHASE, PRIOROPER (N ignores the Prior column), COST or TOTALCOST (funding limits), MAT, STRUCT, reach the levelling, OPTIMPLUS included; Y / N and WORKMINDUR are checked; MINPARALL Y is accepted but not applied (a warning names the F18 option). TYPE PREVVER starts from the preceding version named by PROJSETPRECPROJ. ASSUMED: ADVANCED is the STANDARD pass, OPTIMPLUS adds the local search (day grid: four times the memetic iterations), PRIOROPER : Y lets the propagated Prior outrank the priority field (priorityModel.first, as the F18 box; N wins), COST and MAT are Y when the key is absent, PREVVER without PROJSETPRECPROJ uses the latest PROJCALCSCHEDRES of the session. SPLITDIS (Y = interruptions off), WORKMIN, WORKMINDUR and WORKMINDAY set the F69 interruption option (ASSUMED: WORKMINDAY left out = hours). Switches without an engine (WITHOUTFLOAT, DETAIL, IGNFACTLINK, pool priority) are kept and the run warns when they are on'],
  PROJSETSCHEDRESALL: ['implemented', 'all resources take part in levelling'],
  PROJSETSCHEDRES: ['implemented', 'the listed resources take part in levelling'],
  PROJSETCALCRES: ['implemented', 'ALL : Y peak workload of every resource'],
  PROJCALCSCHED: ['implemented', 'CPM on the profile of the project (Spider minute CPM with a Spider source, else the day grid)'],
  PROJCALCSCHEDRES: ['implemented', 'Spider RSC (OPTIM = the best of the priority variants, Solvarium stand-in) or AIRL on the day grid; reports the best order for the day grid'],
  PROJCALCRES: ['implemented', 'peak workload per resource of the latest plan'],
  PROJCALCCOST: ['implemented', 'engine costs; with a Spider source also the roll-up of the file'],
  PROJCALCEVA: ['implemented', 'earned value (BAC, BCWS, BCWP, ACWP, SV, CV, SPI, CPI, EAC, VAC) at the data date against the PROJSETBASEPROJ baseline (else the project itself); TYPEEVA COMMON / COST / COSTCENT and PF from PROJSETCOST; no actual cost = CPI and EAC not defined (warning)'],
  PROJSETPROP: ['implemented', 'CODE, VER, NAME, NOTES, CURTIME (data date, working day or date), DIRFIN (target finish: a number of working days or a date dd/mm/yyyy [hh:mm:ss])'],
  PROJSETPRECPROJ: ['implemented', 'the preceding version for TYPE : PREVVER of PROJSETSCHED: a project file written by PROJSAVEAS, which keeps the levelling of the session; a version saved before any levelling is levelled with the default options (ASSUMED)'],
  PROJSETBASEPROJ: ['implemented', 'the baseline is a project file written by PROJSAVEAS; its finish is kept for the slip figures'],
  PROJMONITORINCLUDE: ['implemented', 'START, FINISH, SCHEDULING, PERIOD choose the activities of the performance input table'],
  PROJMONITORFILEEXPORT: ['implemented', 'writes <path><code>_monit.txt: one row per activity (Level, Code, VolPlan, VolDone, VolRest, DurDone, DurRest, Fin)'],
  PROJMONITORFILEIMPORT: ['implemented', 'reads the filled <path><code>_monit.txt'],
  PROJMONITORAPPLY: ['implemented', 'progress by the F34 rules (Duration: volume done + actual finish, DurDone / WorkLoadDone ignored and flagged; Productivity: volume done and remaining, remaining duration from the remaining volume); the data date is not moved'],
  PROJMONITORDISTRIBUTE: ['implemented', 'writes the text form, see PROJMONITORDISTRIBUTEFILES'],
  PROJMONITORDISTRIBUTEFILES: ['implemented', 'writes <path><code>_<manager>_<phase>_monit.txt for each phase manager (F67) that has activities in the performance input table; file names ASSUMED'],
  PROJMONITORDISTRIBUTEJSON: ['implemented', 'the same files as .json: manager, period and rows'],
  PROJMONITORCONSOLIDATE: ['implemented', 'reads the text form, see PROJMONITORCONSOLIDATEFILES'],
  PROJMONITORCONSOLIDATEFILES: ['implemented', 'reads the returned <path><code>_M#_..._monit.txt files in name order into the performance input table; first return kept, differing repeats reported as conflicts, rows outside the manager phase or table, unknown or non-numeric refused, managers with no return named (merge rule ASSUMED); PROJMONITORAPPLY then applies'],
  PROJMONITORCONSOLIDATEJSON: ['implemented', 'the same for the .json files'],
  PROJRECREATETRENDVAR: ['implemented', 'finish variance (working days against the previous and the first version) of the saved versions <code>.<ver>.sprj.json in storage plus the open one; the report carries the rows, no document is produced'],
  PROJFILEEXPORT: ['implemented', 'Spider tables <prefix><table>.txt'],
  PROJSETRISK: ['implemented', 'PROBOPT Y/N (plan = optimistic or most likely version), USEDIRFIN Y/N (apply the project target finish, set by PROJSETPROP DIRFIN as working days or a date), MODEL spider | tri | pert | uniform (SchedMate extension) kept for PROJCALCPROB; PROBOPT, USEDIRFIN feed PROJCALCPROB and PROJCALCPROBMC'],
  PROJSETRISKMC: ['implemented', 'NUMBER of iterations, SCHEDULING, DISTRIBUTION, COST kept for the Monte Carlo run'],
  PROJCALCRISKMC: ['implemented', 'seeded Monte Carlo on the activity three-point durations: P50 / P80 finish'],
  PROJCALCPROB: ['implemented', 'success probabilities from the three F60 versions (optimistic, most likely, pessimistic): the probability of the plan finish and of the project target finish (USEDIRFIN), the 75 % finish and cost values, per WBS phase; the curve is the Spider-calibrated one of the F43 window unless PROJSETRISK MODEL names tri, pert or uniform (SchedMate extension); no F60 versions is an error'],
  PROJCALCPROBMC: ['implemented', 'Monte Carlo (NUMBER iterations of PROJSETRISKMC, session seed) on the F60 three-point durations: the share of runs that finish by the target finish (or the plan finish) and by the plan finish; whole-day durations; cost probability is PROJCALCPROB'],
  PROJCALCLOADOPER: ['implemented', 'workload per activity of the latest plan'],
  PROJCALCIRR: ['implemented', 'IRR of the F73 cash flows (cost model, payments, typed or textbook source) with the options of PROJSETCOST; no root, several roots or no sign change are reported, not guessed'],
  PROJCALCMIRR: ['implemented', 'MIRR of the same cash flows: finance rate of the investment component, reinvestment rate of the capitalised one'],
  PROJCALCPAYBACK: ['implemented', 'simple and discounted payback of the same cash flows, first or last date (PROJSETPAYBACK)'],
  PROJSETNPV: ['stub', 'type COST selects a cost component of the NPV cash flow by code; the PRD lists only COMMON of the other types, so those (COMMON, COSTCENT, MAT, MATCENT, MATSET) are kept and reported as not applied'],
  PROJSETPAYBACK: ['stub', 'moment Y = first date the cumulative flow reaches zero, N = last; code with type COST = the component the payback runs on, * = the net of all; other types are kept, not applied'],
  PROJSCHEDSTATISTIC: ['implemented', 'activity, link and resource counts and the finish of the latest plan'],
  PROJCRITICAL: ['implemented', 'the critical activities of the latest plan'],
  PROJSETCALCRESRES: ['implemented', 'resources whose peak is calculated'],
  PROJSETCOST: ['implemented', 'validated and kept (PERIOD MON | QUAR | YEAR, TYPEEVA / TYPEMIRR COMMON | COST | COSTCENT, Y/N switches, PF above zero); PF, DEFPF, TYPEEVA, CODEEVA feed PROJCALCEVA; PERIOD, USEDISCOUNT, SIMPLE, END, CODEMIRR, TYPEMIRR also set the F73 investment settings that PROJCALCIRR / MIRR / PAYBACK read'],
  PROJTRUNCATE: ['implemented', 'start, finish (dates): keeps the activities that overlap the period, links from removed work become start-no-earlier-than at the start; the copy <code>_TRUNC becomes the current project (the name is ASSUMED)'],
  PROJDISTRIBUTEPHASE: ['implemented', '(phasecode, strcode): the phase of the main WBS (outline code or name; other structures are refused) becomes the project file <code>-<phase code>.<ver>.sprj.json (ASSUMED name) with its activities and the links between them; SETDISTRPROJ RES / CALEN drop the unused resources / calendars, MAT / COST / OPTIONS Y are not applied (said as a warning); the file keeps the split-time snapshot the merge compares with'],
  PROJCONSOLIDATEPHASE: ['implemented', '(phasecode, strcode): three-way merge of the edited phase file back into the open project (changes, new and deleted activities, links); a value changed on both sides keeps the master value and is a warning; SETPROJMERGEOPTIONS OBJECT picks MERGE (default, ASSUMED), EXIST (add new objects only) or NEW (changed activities are added as new ones, named <id>_2, ASSUMED)'],
  PROJCREATEPAYMENTPHASE: ['implemented', '(phasecode1, ..., phasecodeN, strcode): the F73 payment generator in phase mode for the listed phases of the main WBS, one payment milestone per phase at its finish, weighted by its planned resource cost; contract, delay and advance come from the F73 window (ASSUMED: no contract = the phase costs, no advance); a re-run replaces only its own milestones'],
  SETDISTRPROJ: ['implemented', 'RES, MAT, COST, CALEN, OPTIONS (Y/N): what the sub-projects of PROJDISTRIBUTEPHASE keep; RES and CALEN are applied, MAT, COST and OPTIONS Y are not (the sub-project keeps the whole model)'],
  SETPROJMERGEOPTIONS: ['implemented', 'OBJECT : MERGE | EXIST | NEW, how PROJCONSOLIDATEPHASE treats an object (activity) that exists in the master'],
  PROJSETSCHEDCOST: ['implemented', 'sets the use-in-scheduling flag of the F32 cost components: the funding limits of the Level window draw from the selected components'],
  PROJSETSCHEDCOSTCENT: ['implemented', 'the same flag, for the components of the listed F58 cost centres (a derived centre counts its parts)'],
  PROJSETSCHEDMAT: ['implemented', 'only the listed materials take part in the material limits of the levelling (ASSUMED: the last of MAT / MATCENT / MATSET replaces the selection)'],
  PROJSETSCHEDMATCENT: ['implemented', 'the same, for the materials of the listed F59 material centres'],
  PROJSETSCHEDMATSET: ['implemented', 'the same, for the materials of the listed F59 material sets'],
  SETCURRPROJ: ['implemented', 'selects an open project of the session by code'],
  CREATEPORTFOLIONEW: ['implemented', 'starts an empty portfolio in the session'],
  CREATEPROJNEW: ['implemented', 'an empty plan (one root milestone, as the New project step of F23) with day 0 = today becomes the current project; the storage name is used when it is saved'],
  DELETEPROJ: ['implemented', 'deletes <storage>/<code>.<ver>.sprj.json (admin only; a dry run deletes nothing); an open copy stays in the session'],
  CREATEPORTFOLIOJSON: ['implemented', 'reopens a portfolio file written by PROJPORTFOLIOCONSOLIDATE: code, version and the members, read again from the storage folder (ASSUMED folder)'],
  PROJADDPROJ: ['implemented', 'reads <code>.<ver>.sprj.json from the storage folder; a file that cannot be read stays as a failed row (warning), the portfolio never changes the project'],
  PROJPORTFOLIOCONSOLIDATE: ['implemented', 'reports span and cost of the members read and writes the portfolio file; the members are not changed'],
  PROJPORTFOLIOCONSOLIDATENEW: ['implemented', 'same, as the next portfolio version'],
  PROJPORTFOLIODISTRIBUTECURR: ['implemented', 'with PROJSETSCHED PORTFOLIO : Y the members share their resource pools (F75 shared levelling) and each member that starts later gets a start-no-earlier-than at that offset on its first activities and is written back as the current version (ASSUMED reading of "distribute"); without it no member moves and the run says so'],
  PROJPORTFOLIODISTRIBUTENEW: ['implemented', 'same, every readable member written as its next version; the old version stays'],
};

// SchedMate extension commands: gaps Spider has no script command for (SP-15-09) and the edits an Agent proposal makes (SP-15-15). Same grammar, prefix SM_.
export const EXTENSIONS = [
  ['SM_CREATERESDEPS', '', 'create the finish-to-start resource dependencies of the latest resource-constrained run as links (Spider has no script switch for this)', 'implemented'],
  ['SM_FIXSKILLS', '', 'report the skill pools of the project that no resource can serve (an empty pool, a member that is not a resource)', 'implemented'],
  ['SM_FIXSKILLSBYWBS', 'level', 'fix the skills of the Spider levelled plan by WBS (Spider has a GUI option but no script switch for it, so the SM_ name is ours): within a phase (the first level nodes of the WBS; none: the saved level, else 0 = each activity keeps its pick) every activity takes the resource the earliest one got', 'implemented'],
  ['SM_SETDUR', 'code, days', 'set the duration of an activity in working days', 'implemented'],
  ['SM_DELAY', 'code, days', 'delay an activity: add working days to the lag of its incoming links (no incoming link: add the lag to a start-no-earlier-than)', 'implemented'],
  ['SM_SETLAG', 'pred, succ, days', 'set the lag of the link pred to succ in working days', 'implemented'],
  ['SM_SETDEMAND', 'code, resource, units', 'set the units of a resource on an activity', 'implemented'],
  ['SM_NOTIFY', 'subject, body', 'send a notification to the users of the organisation (F74 previews it, lists who has no e-mail and logs it; no mail is sent without the mail contract)', 'unsupported'],
];

const ROLE_OF = { read: 'viewer', write: 'planner', admin: 'admin' };
// effect of a command on stored data (default: write). Calculations, opening and exporting leave nothing behind; deleting from storage is admin.
const READ = [/^(OPEN|CLOSE)/, /^PROJ(CLOSE|OPENPROJ)$/, /^CREATEPROJ(FILE|JSON|MSPXML|PRMXER)$/, /^PROJCALC/, /^PROJ(TAB)?(FILE|JSON|MSPXML|EXCEL|HTML|TEXT)?EXPORT$/, /^PROJTAB(FILE|JSON|EXCEL|HTML|TEXT)EXPORT$/, /^DOC(FILE|JSON|EXCEL|HTML|TEXT)EXPORT$/,
  /^SET(FILEEXPIMP|CURRPROJ|CURRDOC|DISTRPROJ|COPYPROJ|PROJMERGEOPTIONS)$/, /^PROJMAKE/, /^PROJTABPRINT$/, /^DOCPRINT$/, /^DIAGRAM$/, /^PROJ(SCHEDSTATISTIC|CRITICAL)$/, /^PROJMONITOR(FILE|JSON|DOC)EXPORT$/, /^SM_FIXSKILLS$/];
const ADMIN = [/^DELETE(PROJ|DOC)$/];
export const effectOf = (name) => (ADMIN.some(r => r.test(name)) ? 'admin' : READ.some(r => r.test(name)) ? 'read' : 'write');

// ---------------------------------------------------------------- parameters
/** 'a, b' | 'KEY : x, KEY2 : y' | 'code1, ..., codeN' -> { style, variadic, params: [{ name, key?, type }] } ; Y/N parameters are found in the effect text ('save - Y/N - ...') */
export function parseParams(signature, description = '') {
  const sig = String(signature || '').trim();
  if (!sig) return { style: 'none', variadic: false, params: [] };
  const parts = sig.split(',').map(s => s.trim()).filter(Boolean);
  const variadic = parts.includes('...');
  const params = [];
  for (const p of parts) {
    if (p === '...') continue;
    const m = /^([A-Za-z][A-Za-z0-9_]*)\s*:\s*([A-Za-z0-9_]*)$/.exec(p);
    const alias = m ? m[2] : p, name = m ? m[1].toUpperCase() : p;
    const yn = alias && new RegExp('\\b' + alias.replace(/[^A-Za-z0-9_]/g, '') + '\\s+-\\s+Y/N', 'i').test(description);
    const num = alias && new RegExp('\\b' + alias.replace(/[^A-Za-z0-9_]/g, '') + '\\s+-\\s+(number|numeric|integer)', 'i').test(description);
    params.push({ name, ...(m ? { key: true } : {}), alias, type: yn ? 'yn' : num ? 'num' : 'text' });
  }
  const keyed = params.some(p => p.key);
  return { style: keyed ? 'options' : 'positional', variadic, params };
}

let CACHE = null;
function build() {
  const seen = {}, out = [];
  for (const [name, signature, description] of ROWS) {
    seen[name] = (seen[name] || 0) + 1;
    const ref = refByName(name), b = BOUND[name];
    const pp = parseParams(signature, description), effect = effectOf(name), group = groupOf(name);
    let status = 'unsupported', statusNote = 'no script binding yet';
    if (b) { status = b[0]; statusNote = b[1]; }
    else if (ref && ref.runnable) { status = ref.status === 'stub' ? 'stub' : 'implemented'; statusNote = ref.ui.label + ' (' + ref.ui.feature + ')'; }
    else if (WHY[name]) statusNote = WHY[name];
    else if (ref) statusNote = ref.status === 'unsupported' ? 'not supported: use ' + ref.ui.label + ' (' + ref.ui.feature + ')' : 'done in ' + ref.ui.label + ' (' + ref.ui.feature + '), no script binding yet';
    out.push({ name, overload: 1, family: familyOf(name), group, groupLabel: groupLabel(group), signature, description, ...pp, status, statusNote, ui: ref ? ref.ui : null,
      effect, minRole: ROLE_OF[effect], audit: effect !== 'read', priority: PRIORITY_21.includes(name), ext: false });
    out[out.length - 1].overload = seen[name];
  }
  for (const [name, signature, description, status] of EXTENSIONS) {
    const pp = parseParams(signature, description), effect = effectOf(name);
    out.push({ name, overload: 1, family: 'EXT', group: 'EXT', groupLabel: 'Solvarium extensions', signature, description, ...pp, status, statusNote: 'Solvarium extension, not in Spider', ui: null,
      effect: name === 'SM_NOTIFY' ? 'write' : effect, minRole: ROLE_OF[name === 'SM_NOTIFY' ? 'write' : effect], audit: effect !== 'read', priority: false, ext: true });
  }
  return out;
}
/** the 364 Appendix B commands followed by the SchedMate extensions */
export const registry = () => CACHE || (CACHE = build());
export const entryOf = (name, n = 0) => { const k = String(name || '').toUpperCase(); const all = registry().filter(e => e.name === k); return all[n] || null; };
export const appendixEntries = () => registry().filter(e => !e.ext);

export function familyCounts() { const c = Object.fromEntries(FAMILY_IDS.map(f => [f, 0])); for (const e of appendixEntries()) c[e.family]++; return c; }
export function statusCounts(list = registry()) { const c = { implemented: 0, stub: 0, unsupported: 0 }; for (const e of list) c[e.status]++; return c; }

/** entries whose name starts with the prefix, extensions last; the editor completion */
export function complete(prefix, limit = 12) {
  const p = String(prefix || '').toUpperCase(); if (!p) return [];
  const seen = new Set(), out = [];
  for (const e of registry()) { if (e.name.startsWith(p) && !seen.has(e.name)) { seen.add(e.name); out.push(e); if (out.length >= limit) break; } }
  return out;
}

/** { errors, warnings } of one statement against the schema: tolerant keys (unknown KEY, extra arguments) are warnings, a Y/N value that is neither is an error */
export function checkArgs(entry, st) {
  const errors = [], warnings = [];
  const keys = new Set(entry.params.filter(p => p.key).map(p => p.name));
  for (const k of Object.keys(st.opts || {})) {
    const p = entry.params.find(x => x.name === k);
    if (!p && entry.style !== 'none' && !(EXTRA_KEYS[entry.name] || []).includes(k)) warnings.push('unknown key ' + k + ' ignored');
    else if (!p && entry.style === 'none') warnings.push('unknown key ' + k + ' ignored (the command takes no arguments)');
    else if (p && p.type === 'yn' && !/^[YN]$/i.test(st.opts[k])) errors.push(k + ' must be Y or N, not "' + st.opts[k] + '"');
  }
  if (!keys.size && !entry.variadic && entry.style === 'positional' && (st.pos || []).length > entry.params.length) warnings.push((st.pos.length - entry.params.length) + ' extra argument(s) ignored');
  if (entry.style === 'none' && (st.pos || []).length) warnings.push('the command takes no arguments: ' + st.pos.length + ' ignored');
  if (entry.style === 'positional') entry.params.forEach((p, i) => { if (p.type === 'yn' && st.pos && st.pos[i] != null && !/^[YN]$/i.test(st.pos[i])) errors.push(p.name + ' must be Y or N, not "' + st.pos[i] + '"'); });
  return { errors, warnings };
}
// keys SchedMate adds to a Spider command (not in its signature); accepted without a warning
const EXTRA_KEYS = { SETFILEEXPIMP: ['DATEORDER'], PROJSETRISK: ['MODEL'] };

/**
 * Refusal of a command for the role and project state, or null. ctx: { role: 'viewer' | 'planner' | 'admin', readOnly, archived, hidden: (code) => bool }.
 * Order: hidden node 404 (the node does not exist for this role), viewer 403, archived / read-only project 402.
 */
export function policyOf(entry, ctx = {}, st = null) {
  const hid = ctx.hidden;
  if (hid && st) for (const v of [...(st.pos || []), ...Object.values(st.opts || {})]) if (v && hid(v)) return { status: 404, reason: 'node ' + v + ' does not exist' };
  const rank = { viewer: 0, planner: 1, admin: 2 };
  const role = ctx.role || 'admin';
  if (rank[role] < rank[entry.minRole]) return { status: 403, reason: entry.name + ' needs the ' + entry.minRole + ' role, you are ' + role };
  if ((ctx.readOnly || ctx.archived) && entry.effect !== 'read') return { status: 402, reason: 'the project is ' + (ctx.archived ? 'archived' : 'read-only') + ': ' + entry.name + ' writes' };
  return null;
}

/** FNV-1a (two 32-bit lanes) of NAME(pos | KEY=value): short, stable, not reversible by eye; the audit row carries the digest, never the arguments */
export { argDigest } from './argDigest.js'; // T-08-11: its own module so access.js does not pull the whole command table
