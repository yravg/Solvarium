// F38 findings collector: reads each module's latest saved result for one Projects-store version (cid) and turns
// it into cited narrative lines. Modules with nothing saved are listed in `missing`; nothing is re-run here.
import { RESULT_KIND } from '../risk/sensitivity.js';
import { HALFSTEP_KIND } from '../forensics/halfStep.js';
import { SNAPSHOT_KIND } from '../forensics/trend.js';
import { isoAdd, dmy } from './portfolio.js';

export const MODULES = ['Monte Carlo', 'Half-step', 'TIA', 'Trend'];
const newest = (rows) => rows.slice().sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')) || (a.id > b.id ? 1 : -1)).pop() || null;
const sg = (v) => (v > 0 ? '+' : '') + v;

// store: Projects store (sync loadRecords). → { found: [{ module, section, ranAt, lines: [{ text, cite }] }], missing: [module], ranAt: { module: ISO } }
export function collectFindings(store, cid, { rev, startDate } = {}) {
  const load = (kind) => { try { return store.loadRecords(cid, kind); } catch { return []; } };
  const found = [];
  const put = (module, section, ranAt, lines) => found.push({ module, section, ranAt: ranAt || null, lines: lines.map(text => ({ text, cite: module + ' · ' + rev })) });

  const mc = load(RESULT_KIND);
  const run = mc.find(r => r.id === 'post') || mc.find(r => r.id === 'pre');
  const row0 = run && run.confidence && run.confidence.rows && run.confidence.rows[0];
  if (row0) {
    const day = (t) => (startDate ? dmy(isoAdd(startDate, Math.max(0, t - 1))) : 'day ' + t);
    put('Monte Carlo', 'Risk', run.at, [`The saved ${run.id === 'post' ? 'post-mitigation' : 'pre-mitigation'} run gives P50 ${day(row0.p[50])}, P80 ${day(row0.p[80])}, P90 ${day(row0.p[90])} from ${run.confidence.iterations} iterations, seed ${run.confidence.seed}.`]);
  }
  const hs = newest(load(HALFSTEP_KIND));
  if (hs && hs.finish) put('Half-step', 'Progress and slip', hs.at, [`Half-step ${hs.baseline.label} → ${hs.current.label}: the finish moved ${sg(hs.finish.total)} wd, ${sg(hs.finish.progress)} from progress and ${sg(hs.finish.revision)} from revisions.`]);
  const tia = newest(load('tia-analysis'));
  if (tia) put('TIA', 'Progress and slip', tia.at, [`${tia.name}: ${tia.events.length} delay event${tia.events.length === 1 ? '' : 's'} add ${sg(tia.total)} wd to completion.`]);
  const snap = load(SNAPSHOT_KIND).find(x => x.v === 1);
  if (snap) put('Trend', 'Progress and slip', snap.at || null, [`${snap.complete} of ${snap.total} activities are complete and ${snap.critical.length} are critical.`]);

  return { found, missing: MODULES.filter(m => !found.some(f => f.module === m)), ranAt: Object.fromEntries(found.map(f => [f.module, f.ranAt])) };
}
