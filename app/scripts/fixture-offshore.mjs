// Synthetic offshore T&I project shared by the generative suites (test-generative.mjs, test-generative-order.mjs) and the owner's demos:
// 3 wellhead platforms (GOWF / SUWF / WPWD), HLV (jackets / topsides), PLB (pipelay), DSV (diving), HUC crew; SIMOPS: one vessel at a
// platform at a time (ext.OPT.exclusion); levers and fast-track pipelay modes in ext.OPT. No client data.
import * as E from '../src/engine/engine.js';

export function buildOffshore() {
  const H = 400, acts = [], A = (id, name, dur, preds, req, wbs) => acts.push({ id, name, dur, preds, req, wbs, cal: 'all7' });
  A('M0', 'Sail-away', 0, [], {}, 'Campaign');
  for (const pf of ['GOWF', 'SUWF', 'WPWD']) {
    A(pf + '-JKT', pf + ' jacket installation', 6, [{ id: 'M0', type: 'FS', lag: 0 }], { HLV: 1 }, pf);
    A(pf + '-TOP', pf + ' topside installation', 4, [{ id: pf + '-JKT', type: 'FS', lag: 0 }], { HLV: 1 }, pf);
    A(pf + '-PL', pf + ' pipelay', 8, [{ id: 'M0', type: 'FS', lag: 0 }], { PLB: 1 }, pf);
    A(pf + '-DIV', pf + ' riser tie-in diving', 5, [{ id: pf + '-PL', type: 'FS', lag: 0 }, { id: pf + '-TOP', type: 'FS', lag: 0 }], { DSV: 1 }, pf);
    A(pf + '-HUC', pf + ' hook-up and commissioning', 10, [{ id: pf + '-TOP', type: 'FS', lag: 0 }], { HUC: 5 }, pf);
  }
  A('M9', 'First gas', 0, ['GOWF', 'SUWF', 'WPWD'].flatMap(pf => [{ id: pf + '-DIV', type: 'FS', lag: 0 }, { id: pf + '-HUC', type: 'FS', lag: 0 }]), {}, 'Campaign');
  return {
    key: 'offshore', name: 'BUN4 T&I campaign (synthetic)', unit: 'd', horizon: H, defaultCal: 'all7',
    calendars: { wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, H), all7: E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], 0, H) },
    resources: [
      { id: 'HLV', name: 'Heavy lift vessel', cap: 1, rate: 250000, color: '#B04A5A' },
      { id: 'PLB', name: 'Pipelay barge', cap: 1, rate: 150000, color: '#3E7CB1' },
      { id: 'DSV', name: 'Diving support vessel', cap: 1, rate: 80000, color: '#2F6B4F' },
      { id: 'HUC', name: 'Hook-up crew', cap: 10, rate: 2000, color: '#C88A2D' },
    ],
    activities: acts, dayCost: 100000, currency: 'US$',
    ext: { OPT: {
      levers: { scaleResources: ['HLV', 'PLB'], modeChange: ['GOWF-PL', 'SUWF-PL', 'WPWD-PL'], softLinks: [] },
      cfg: { modes: { 'GOWF-PL': [{ name: 'fast-track', dur: 5, req: { PLB: 1 }, cost: 300000 }], 'SUWF-PL': [{ name: 'fast-track', dur: 5, req: { PLB: 1 }, cost: 300000 }], 'WPWD-PL': [{ name: 'fast-track', dur: 5, req: { PLB: 1 }, cost: 300000 }] },
        scale: { HLV: { max: 1, perUnitDay: 250000 }, PLB: { max: 1, perUnitDay: 150000 } } },
      exclusion: ['GOWF', 'SUWF', 'WPWD'].map(pf => ({ name: 'SIMOPS ' + pf, ids: [pf + '-JKT', pf + '-TOP', pf + '-PL', pf + '-DIV'] })),
    } },
  };
}
