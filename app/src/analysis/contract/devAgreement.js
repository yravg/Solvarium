// Contract tab (CT-08) · attach a synthetic agreement to a Development folder project, so every scenario opens with a contract standard.
// input : devAgreement(item, startDate)  item = a devFolder item ({ kind:'benchmark'|'pack'|'cycle', key }); startDate 'YYYY-MM-DD'
// output: a CT01 record from seed.js (form = the pack's first library contract, labelled sample); withDevAgreement(project, item, startDate) returns the project with it under ext.F189 (kept if one is already there).
// units : dates 'YYYY-MM-DD'; synthetic data only. The offshore scenarios use the offshore pack, the 1 km road the road pack.
import { makeAgreement } from './seed.js';
import { isoAddDays } from '../../util/dates.js';

const packOf = (item) => item.kind === 'pack' ? String(item.key).slice(5) : item.kind === 'cycle' ? 'road' : 'offshore-oil-gas';

export function devAgreement(item, startDate) {
  const rec = makeAgreement({ packId: packOf(item) });
  if (startDate) { // dates follow the project start; completion one year on (a sample, the planner edits it)
    rec.agreement = { ...rec.agreement, signedDate: isoAddDays(startDate, -30), commencementDate: startDate };
    rec.milestones = rec.milestones.map((m) => ({ ...m, contractDate: isoAddDays(startDate, 365) }));
  }
  return rec;
}

export const withDevAgreement = (project, item, startDate) => (project.ext && project.ext.F189 ? project : { ...project, ext: { ...(project.ext || {}), F189: devAgreement(item, startDate) } });
