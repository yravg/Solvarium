// Unit & contract tests for Wave C: Calendar-Week Crew Mitigation (SMW58..SMW60),
// 1-Page Status Pack & S-Curve (SMW61..SMW63), and F218/F219 Simple Mode integration (SMW64).
import * as E from '../src/engine/engine.js';
import { SIMPLE_BLUEPRINTS, buildBlueprint, blueprintStartDate } from '../src/data/simpleBlueprints.js';
import { buildCalendarWeekLoad, compareMitigations } from '../src/workspace/logic/simpleMitigation.js';
import { computeStatusPack, buildStatusPackTsv, buildExecutiveBriefHtml } from '../src/analysis/reports/simpleBrief.js';
import { runHealth } from '../src/agent/dcma.js';
import * as SM from '../src/workspace/logic/simpleMode.js';

let pass = 0;
let fail = 0;
const ok = (cond, msg) => {
  if (cond) { pass++; console.log('PASS ', msg); }
  else { fail++; console.error('FAIL ', msg); }
};

const schedule = {
  cpm: (p) => E.solveCPM(p),
  levelAsync: async (ord, p) => E.airl(p, ord || E.makeOrder(p, 'LST')),
};

// 1. Simple Mode tab registry integration for Wave B (F218 & F219)
ok(SM.KINDS.progress && SM.fullTarget('progress').window === 'F218', 'SM.KINDS.progress maps to F218');
ok(SM.KINDS.whatif && SM.fullTarget('whatif').window === 'F219', 'SM.KINDS.whatif maps to F219');
let smState = SM.initial(true);
smState = SM.openTab(smState, 'progress', 'user');
ok(smState.active === 'progress' && SM.tabOf(smState, 'progress') !== null, 'Opening progress tab activates F218 in Simple Mode');
smState = SM.openTab(smState, 'whatif', 'user');
ok(smState.active === 'whatif' && SM.tabOf(smState, 'whatif') !== null, 'Opening whatif tab activates F219 in Simple Mode');

// 2. Calendar-Week Resource Load & Bottleneck Detection across all 4 blueprints (SMW58..SMW59)
for (const bp of SIMPLE_BLUEPRINTS) {
  const proj = buildBlueprint(bp.key);
  const startISO = blueprintStartDate(bp.key);
  const cpm = E.solveCPM(proj);
  const load = buildCalendarWeekLoad(proj, cpm, startISO);
  ok(load.byResource.length > 0, `${bp.key}: calendar-week load computed for ${load.byResource.length} resource(s)`);
  const firstRes = load.byResource[0];
  ok(
    firstRes.weeks.every((w) => /^Wk \d+ \(\d{2}-[A-Z][a-z]{2}\)$/.test(w.label)),
    `${bp.key}: real calendar-week labels (no abstract P1..P8): ${firstRes.weeks[0]?.label}`,
  );
  ok(load.bottlenecks.length > 0 && /overloaded \d+%/.test(load.topBottleneck.callout), `${bp.key}: plain-English bottleneck callout: ${load.topBottleneck?.callout}`);
}

// 3. Mitigation Trade-Off Compare: Add +N Crew vs Level via Rust/WASM (SMW60)
const epci = buildBlueprint('epci-ti');
const epciStart = blueprintStartDate('epci-ti');
const epciCpm = E.solveCPM(epci);
const epciLoad = buildCalendarWeekLoad(epci, epciCpm, epciStart);
const topBn = epciLoad.topBottleneck;
const beforeCap = epci.resources.find((r) => r.id === topBn.resId).cap;

const cmp = await compareMitigations(epci, epciCpm, schedule, topBn.resId, topBn.suggestedAdd, epciStart, E.makeOrder(epci, 'LST'));
ok(cmp && cmp.resId === topBn.resId, 'compareMitigations targets top overloaded resource');
ok(epci.resources.find((r) => r.id === topBn.resId).cap === beforeCap, 'compareMitigations never mutates live project');
ok(cmp.optionAddCrew.nextCap === beforeCap + topBn.suggestedAdd && cmp.optionAddCrew.resOverWeeksAfter === 0, 'Add Crew option clears calendar-week overloads for target resource');
ok(cmp.optionAddCrew.slipDays === 0 && cmp.optionAddCrew.estCostDelta > 0, 'Add Crew option preserves finish date with positive cost delta');
ok(cmp.optionLevel.leveledCpm && cmp.optionLevel.leveledCpm.ok, 'Level option returns valid leveled CPM');
ok(cmp.optionLevel.overloadsAfter <= cmp.overloadsBefore, `Level option reduces overloads (${cmp.overloadsBefore} -> ${cmp.optionLevel.overloadsAfter})`);

// 4. 1-Page Boss/Client Weekly Status Pack (SMW61..SMW63)
const health = runHealth(epci, epciCpm) || [];
const pack = computeStatusPack(epci, epciCpm, health, epciStart);
ok(['On Track', 'At Risk', 'Late'].includes(pack.rag.status), `Status pack computes valid RAG (${pack.rag.status})`);
ok(pack.topRisks.length > 0 && pack.topRisks.length <= 3, `Status pack lists Top 3 Risks (${pack.topRisks.length})`);
ok(pack.milestones.length > 0, `Status pack lists Key Milestones (${pack.milestones.length})`);
ok(pack.lookahead3W.length > 0, `Status pack includes 3W Field Look-Ahead (${pack.lookahead3W.length})`);
ok(pack.scurve.length >= 8 && pack.scurve.at(-1).plannedPct === 100, 'Status pack computes time-phased S-Curve reaching 100% planned');

const tsv = buildStatusPackTsv(pack, epci);
ok(tsv.includes('\t') && tsv.includes('Health (RAG)') && tsv.includes('Milestone'), 'Status pack TSV ready for Excel/Email clipboard');
const html = buildExecutiveBriefHtml(epci, epciCpm, health, epciStart);
ok(html.includes('Executive Status Brief') && html.includes('Top 3 Critical Risks') && html.includes('Key Milestones Variance') && html.includes('<svg '), 'Status pack HTML renders full 1-page boss/client brief with inline SVG S-Curve');

console.log(`simple-mitigation-status: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
