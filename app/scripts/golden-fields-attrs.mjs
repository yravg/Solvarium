// RS-FLD.6 golden cases of the attribute fields (spiderFields/attrs.js) for engine-rs/golden/fields-attrs.json (gen-engine-golden.mjs):
// each case is attrsInput(...) of a synthetic or demo project and the rows attrsRows gives on it. Synthetic only, never client data.
import * as E from '../src/engine/engine.js';
import { attrsInput, attrsRows } from '../src/workspace/logic/spiderFields/attrs.js';
import { daygridAnalysis } from '../src/workspace/logic/reserveView.js';
import { openExport } from './spider-fields-golden-lib.mjs';
import { build, act, link } from './spider-synth.mjs';

// the catalog's helpers (tableEngine.js): done / remaining days and hours per day
const done = (a) => (a.status === 'Complete' ? a.dur : a.status === 'Active' ? Math.max(0, a.dur - (a.remain != null ? a.remain : a.dur)) : 0);
const rem = (a) => (a.status === 'Complete' ? 0 : a.status === 'Active' ? (a.remain != null ? a.remain : a.dur) : a.dur);
const hpdOf = (p, a) => ((p.calendars || {})[a.cal || p.defaultCal] || {}).hoursPerDay || 8;
const one = (label, project, ctx) => {
  const input = attrsInput(project, ctx, { cpm: ctx.cpm || {}, done, rem, hpdOf }), rows = attrsRows(input);
  return { label, input: JSON.parse(JSON.stringify(input)), rows };
};

export function attrsGolden() {
  const cases = [];
  // a Spider file (test-fld-attrs.mjs section 1): file cells, a broken link, Finish [Latest] behind a lagged FS link, with and without super float
  {
    const syn = build({
      acts: [act('A', 16, { Type: 'drl', f_UniId: '256', f_CodeIdent: 'X1', Folder: 'C:/docs', f_AutoMileStone: 'Yes' }), act('B', 8, { f_UniId: '257' }), act('C', 8, { f_UniId: '258', f_CompStatus: 'Differs in baseline' }),
        act('D', 8), act('E', 8), act('F', 8), act('G', 4), act('M', 0)],
      links: [{ ...link('A', 'B'), f_BrokenLink: 'Yes' }, link('D', 'E', 'FS', 8), link('F', 'G', 'FS', 8), link('G', 'M')],
    });
    const ex = openExport(syn);
    if (ex.error) throw new Error('attrs golden: the synthetic Spider file does not open: ' + ex.error);
    cases.push(one('spider/synthetic', ex.project, ex.ctx));
    cases.push(one('spider/no-sp', ex.project, { ...ex.ctx, sp: null }));
  }
  // a day-grid project (test-fld-attrs.mjs section 2): stages, references, locations, centre, payments, notices, baseline, compared, a report
  const wk5 = [0, 1, 1, 1, 1, 1, 0], H = 60, day0 = Date.UTC(2024, 6, 15);
  const p = { key: 'x', name: 'T', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', 'c', wk5, 1, H), c7: E.makeCalendarWithExceptions('c7', 'c7', [1, 1, 1, 1, 1, 1, 1], 1, H, [2, 3], []) }, resources: [{ id: 'R', name: 'Crew', cap: 2 }, { id: 'Q', name: 'Q', cap: 3 }], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '',
    activities: [
      { id: 'A', name: 'Dig', dur: 3, preds: [], req: { R: 2, Q: 1.5 }, load: { Q: 50 }, p6: { taskId: 1001 }, intr: { stages: [{ pct: 50, lag: 1 }, { pct: 50, lag: 0 }], workDur: 2 }, blStart: 0, blFinish: 3,
        refs: [{ kind: 'document', target: 'https://x.test/doc' }, { kind: 'activity', target: 'B' }, { kind: 'document', target: 7 }] },
      { id: 'B', name: 'Pour', dur: 2, preds: [{ id: 'A', type: 'FS', lag: 0 }], req: { R: 0, Q: -1 }, intr: { split: true, minChunk: 2.5 }, blStart: 4, blFinish: 6, sw: { mode: 'manual' } },
      { id: 'C', name: 'Sign', dur: 1, preds: [], sw: { mode: 'formula' }, intr: { minChunk: 0 } },
      { id: 'D', name: 'Mark', dur: 0, preds: [{ id: 'C', type: 'FS', lag: 0 }], blStart: null },
      { id: 'E', name: 'Late', dur: 4, preds: [], cal: 'c7', req: { R: 1 }, load: { R: 0 }, blFinish: 2 }],
    ext: { F17: { centres: [{ id: 'K', name: 'Crews', members: ['R'] }, { id: 'L', name: 'Q', members: ['Q', 'R'], simpleSum: true }] }, F72: { fields: { xs: { values: { A: 10, B: 2.75 } }, xf: { values: { A: 25 } } } },
      F73: { generated: [{ id: 'C', kind: 'advance' }, { id: 'A', kind: 'final' }, { id: 'A', kind: 'advance' }] }, F74: { org: { notices: [{ activity: 'A', status: 'sent' }, { activity: 'B', status: 'pending' }] } } } };
  const cpm = E.solveCPM(p), dg = daygridAnalysis(p, '2024-07-15'), sp = dg.ok ? (id) => dg.a.byCode.get(id) : null;
  const viol = [{ id: 'B', type: 'MSO', msg: 'B: mandatory start day 2 is before logic allows (3)' }, { id: 'B', type: 'SNET', msg: '' }, { id: 'C', type: 'X', msg: 12 }];
  cases.push(one('daygrid/features', p, { cpm: { ...cpm, violations: viol }, day0, compared: { S: { A: 0, B: 4, D: null }, F: { A: 3, B: 6 } }, sp }));
  { const p2 = { ...p, activities: p.activities.map(a => (a.id === 'B' ? { ...a, status: 'Active', remain: 1 } : a.id === 'C' ? { ...a, status: 'Complete', actStart: 0 } : a)) };
    cases.push(one('daygrid/out-of-sequence', p2, { cpm: E.solveCPM(p2), day0, sp })); }
  cases.push(one('daygrid/no-schedule', p, { day0 }));
  cases.push(one('daygrid/no-centre-no-ext', { ...p, ext: {} }, { cpm, sp }));
  // the demo projects with their own float rows
  for (const [key, mk] of [['construction', E.buildConstruction], ['j30', E.buildJ30], ['dragCalendar', E.buildDragCalendar]]) {
    const q = mk(), c = E.solveCPM(q), g = daygridAnalysis(q, '2024-07-15');
    cases.push(one('demo/' + key, q, { cpm: c, day0, sp: g.ok ? (id) => g.a.byCode.get(id) : null }));
  }
  return { keys: 'ATTR_KEYS of attrs.js', cases };
}
