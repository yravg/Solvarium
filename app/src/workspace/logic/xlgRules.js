// Standards as Rules in the app (F137-F139, XLG-187..206): the core manifest read from the installed engines, and the project state a standard is
// applied to (options, CDs, check results) worked out by the real cores: CDs by cdRegister.js cdBook with the standard's months, basis and
// adjustment catalogue, checks by rulesApply.evalChecks, options by the resolved bindings. Pure apart from the module imports; the windows keep
// the library in the tenant's storage (api.prefs) and the applied record on the project (api.setExt('F139')).
import { PROFILES } from '../../projects/spiderCalc.js';
import { LEVEL_FIELDS, LEVEL_DIRECTIONS, LEVEL_VARIANTS } from '../../analysis/parity/spiderLevel.js';
import { cdBook, forecastOf } from '../../analysis/xlg/cdRegister.js';
import { effectiveRules, effectiveBindings, catalogueOf, monthsOf, kmQty, runTests, chainTests, findStd } from '../../analysis/xlg/rulesStd.js';
import { resolveBindings, optionsOf, evalChecks, diffStates, applyStandard, runRows } from '../../analysis/xlg/rulesApply.js';
import { SCHEMES } from '../../analysis/xlg/rulesDemo.js';

export const CORE_VERSION = '2026.10';
const ORDER_RULES = ['LST', 'LFT', 'SLK', 'ES', 'MTS', 'RND']; // engine.js makeOrder

/** the engines and settings this build of Solvarium has; schemes = the Fuse metric sets (name -> metric names) */
export function buildCore(schemes = SCHEMES) {
  return {
    version: CORE_VERSION, schemes,
    engines: {
      'spider-cpm': { profile: PROFILES, calendar: ['effective', 'activity'], critical: ['tf<=0h'] },
      'spider-rsc': { field: LEVEL_FIELDS, direction: LEVEL_DIRECTIONS, variant: LEVEL_VARIANTS },
      p6: { critical: ['CT_TotFloat', 'CT_DrivPath'], progress: ['Retained logic', 'Progress override', 'Actual dates'], floatType: ['FT_FF', 'FT_SF', 'FT_Smallest'] },
      airl: { on: [true, false], rule: ORDER_RULES },
      register: { driver: ['latest approved DWTS', 'none'] },
      custom: { window: 'text' },
      risk: { p: 'number', iterations: 'number', seed: 'number', shape: ['tri', 'pert', 'uni', 'normal'], min: 'number', max: 'number', hindcast: 'text' },
      ld: { rate: 'number', cap: 'number', currency: 'text' },
      report: { format: ['cd-book', 'evidence', 'lookahead', 'dpr', 'mom', 'dsv-book', 'hlv-book', 'plv-book'], days: 'number' },
    },
  };
}

/** the contract as a standard reads it: base months per phase, the basis, pipeline quantities rounded by ADJ-01 */
export function contractFor(contract, rules, km = {}, strict = true) {
  const months = monthsOf(rules), basis = (rules.find((r) => r.id === 'CD-07') || {}).value;
  const day = (rules.find((r) => r.id === 'CD-04') || {}).value;
  if (strict && day && day !== 'calendar') throw new Error(`CD-04 = ${day}: the CD rule engine counts calendar days only`);
  return {
    ...contract, basis: basis === 'Option 1' ? 'opt1' : basis === 'Option 2' ? 'opt2' : contract.basis,
    phases: contract.phases.map((p) => (months[p.id] != null ? { ...p, months: months[p.id] } : p)),
    ntps: contract.ntps.map((n) => ({ ...n, platforms: n.platforms.map((pf) => (km[pf.id] == null ? pf : { ...pf, items: pf.items.map((it) => (it.code === 'P' ? { ...it, qty: kmQty(rules, km[pf.id]) } : it)) })) })),
  };
}

/** CD entries of the phases in `phases`: required = the standard's CDs when `applied`, else the book's stated CDs */
export function cdEntries(contract, rules, { phases, applied, driver = null, km = {} }) {
  const c = contractFor(contract, rules, km, applied), rows = []; // not applied: the stated CDs, the day count is not used
  const book = new Map(cdBook(contract).map((b) => [b.id, b])); // the stated CDs: the contract on its own terms, whatever the standard
  for (const b of cdBook(c, c.basis, catalogueOf(rules))) {
    if (phases && !phases.includes(b.phase)) continue;
    for (const cd of ['CD1', 'CD2']) {
      const key = `${b.id}/${cd}`, stated = cd === 'CD1' ? book.get(b.id).statedCd1 : book.get(b.id).statedCd2, meta = (c.cds || {})[key] || {};
      const ext = (c.lines || []).filter((l) => l.ntp === b.id && l.cd === cd && l.status === 'approved').map((l) => `${l.id} ${l.days > 0 ? '+' : ''}${l.days} d`).join(', ');
      rows.push({ key, required: applied ? (cd === 'CD1' ? b.cd1 : b.cd2) : stated, stated, effective: b.effective, statedEffective: b.stated,
        ...(meta.actual ? { actual: meta.actual } : {}), ...(!meta.actual && driver && forecastOf(c, key, driver) ? { forecast: forecastOf(c, key, driver) } : {}), ...(ext ? { extension: ext } : {}) });
    }
  }
  return rows;
}

/** everything a standard sets on one project version: rules, resolved bindings, options, CDs and check results */
export function stateUnder(lib, std, { contract, phases, sources, facts, core, km, applied = true, driverOff = false, driverId = null }) {
  const rules = effectiveRules(lib, std).rules, bindings = resolveBindings(effectiveBindings(lib, std), rules, core);
  const options = optionsOf(bindings.rows, sources);
  if (driverOff) options['register.driver'] = 'none';
  const drv = (sources || []).find((s) => (driverId ? s.id === driverId : s.label === options['register.driver']));
  if (drv && !driverOff) options['register.driver'] = drv.label;
  const cds = cdEntries(contract, rules, { phases, applied, driver: drv && !driverOff ? drv.id : null, km });
  const p6 = bindings.rows.find((b) => b.id === 'ENG-04' && b.status === 'resolved');
  return { rules, bindings, tests: runTests(rules, chainTests(lib, std)),
    state: { dataDate: contract.dataDate, options, cds, checks: evalChecks(rules, { cds, facts, dataDate: contract.dataDate }),
      stampOptions: p6 ? [p6.value.progress === 'Retained logic' ? 'retained logic' : p6.value.progress, p6.value.critical === 'CT_DrivPath' ? 'longest path' : 'total float'].join(' · ') : '' } };
}

/** the Apply dialog: the project's current state (its base standard, the book's stated CDs, no driver) against the standard */
export function previewApply(lib, std, ctx) {
  const base = findStd(lib, ctx.base.id, ctx.base.version);
  const before = stateUnder(lib, base, { ...ctx, applied: false, driverOff: true }).state;
  const after = stateUnder(lib, std, { ...ctx, applied: true });
  return { before, ...after, diff: diffStates(before, after.state) };
}
export function applyNow(lib, std, ctx, runAt) {
  const p = previewApply(lib, std, ctx);
  return { preview: p, ...applyStandard({ std, tests: p.tests, bindings: p.bindings, before: ctx.current || p.before, after: p.state, runAt, core: CORE_VERSION }) };
}

/** one standard over many sources: each source = a project version (phases, driver, facts) or one that cannot be solved */
export function runMany(lib, std, sources, ctx) {
  return runRows(lib, std, sources.map((s) => {
    if (s.field && s.field !== std.field) return s;
    if (s.calendar && !(s.calendars || []).includes(s.calendar)) return { ...s, error: `calendar "${s.calendar}" missing, CPM not solved` };
    const r = stateUnder(lib, std, { ...ctx, phases: s.phases, facts: s.facts || ctx.facts, driverId: s.driver });
    return { ...s, cds: r.state.cds.length, fail: r.state.checks.filter((c) => c.result === 'fail').length };
  }));
}
