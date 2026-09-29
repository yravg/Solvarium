// F41 demo inputs as Projects-store records beside a version (T-22-05 stored shape).
// One record kind per input group; every row keeps demo: true and every generated number keeps its
// { value, unit, demo: true } wrapper, so a stored value still shows the "demo value" tag.
//   demo.rates       one row, id 'money': seed, project, rev, dataDate, money, ldFrom, contract milestones
//   demo.revisions   rev 01..07, id = rev: data date, progress, M060, parity result
//   demo.eot         EoT register rows (EOT-01 …)
//   demo.crash       crash limits per activity: maxCutWd, slope
//   demo.risks       risk register rows (R01 …)
//   demo.threePoint  min / most likely / max per activity
export const INPUT_KINDS = ['rates', 'revisions', 'eot', 'crash', 'risks', 'threePoint'];
export const kindOf = (k) => 'demo.' + k;

/** generateDemoInputs() result → { [group]: rows[] } in the stored shape. */
export function toRecords(inp) {
  return {
    rates: [{ id: 'money', seed: inp.seed, project: inp.project, rev: inp.rev, dataDate: inp.dataDate, money: inp.money, ldFrom: inp.contract.ldFrom, milestones: inp.contract.milestones, demo: true }],
    revisions: inp.revisions.map(r => ({ ...r, id: r.rev })),
    eot: inp.contract.eot, crash: inp.crash, risks: inp.riskRegister, threePoint: inp.threePoint,
  };
}

/** Stored rows → the generateDemoInputs() shape, or null when no demo inputs are stored. */
export function fromRecords(recs) {
  const m = (recs.rates || [])[0];
  if (!m) return null;
  return {
    seed: m.seed, project: m.project, rev: m.rev, dataDate: m.dataDate,
    revisions: (recs.revisions || []).map(({ id, ...r }) => r),
    contract: { milestones: m.milestones, eot: recs.eot || [], ldFrom: m.ldFrom },
    money: m.money, crash: recs.crash || [], threePoint: recs.threePoint || [], riskRegister: recs.risks || [],
  };
}
