// A synthetic offshore installation campaign (no client data): three platforms installed by one heavy-lift vessel, jackets and topsides
// shipped on two cargo barges, hook-up by a construction-support vessel, tie-ins by a diving-support vessel. One row per vessel (the WBS),
// a continuous 7-day calendar, ready-for-duty (RFD) milestones with contract dates as finish-no-later-than constraints.
// OFFSHORE_FACTORS is the option matrix of the demo scenario book (solv.scenario.generate), in the shape of a planner's scenario summary sheet.
import * as E from '../../app/src/engine/engine.js';

export const OFFSHORE_START = '2027-01-04';
export function offshoreCampaign() {
  const H = 400, acts = [];
  const add = (id, name, dur, wbs, preds = [], req = {}, extra = {}) => acts.push({ id, name, dur, preds: preds.map(p => (typeof p === 'string' ? { id: p, type: 'FS', lag: 0 } : { type: 'FS', lag: 0, ...p })), req, cal: 'all7', crash: null, wbs, ...extra });
  add('START', 'Campaign start', 0, 'Milestones');
  add('HMOB', 'HLV mobilisation and transit to field', 6, 'HLV', [{ id: 'START', lag: 40 }], { HLV: 1 });
  const P = [['A', 30, 50, 85], ['B', 45, 65, 100], ['C', 60, 80, 122]];
  let prev = 'HMOB';
  P.forEach(([k, jf, tf, rfd], i) => {
    add('FJ' + k, 'Jacket ' + k + ' fabrication', jf, 'Yard', ['START']);
    add('FT' + k, 'Topside ' + k + ' fabrication', tf, 'Yard', ['START']);
    add('LJ' + k, 'Jacket ' + k + ' load-out and sea-fastening', 2, 'Barge 1', ['FJ' + k], { BG1: 1 });
    add('TJ' + k, 'Jacket ' + k + ' sea transit', 4, 'Barge 1', ['LJ' + k], { BG1: 1 });
    add('LT' + k, 'Topside ' + k + ' load-out and sea-fastening', 2, 'Barge 2', ['FT' + k], { BG2: 1 });
    add('TT' + k, 'Topside ' + k + ' sea transit', 4, 'Barge 2', ['LT' + k], { BG2: 1 });
    if (i) add('HFM' + k, 'HLV field move to platform ' + k, 1, 'HLV', [prev], { HLV: 1 });
    add('IJ' + k, 'Jacket ' + k + ' installation and piling', 5, 'HLV', [i ? 'HFM' + k : prev, 'TJ' + k], { HLV: 1 });
    add('IT' + k, 'Topside ' + k + ' lift and set-down', 3, 'HLV', ['IJ' + k, 'TT' + k], { HLV: 1 });
    add('DT' + k, 'Riser and pipeline tie-in ' + k, 8, 'DSV', ['IT' + k], { DSV: 1 });
    add('HU' + k, 'Hook-up and commissioning ' + k, 20, 'CSV', ['IT' + k], { CSV: 1 });
    add('RFD' + k, 'Platform ' + k + ' ready for duty', 0, 'Milestones', ['DT' + k, 'HU' + k], {}, { cstr: { type: 'FNLT', day: rfd } });
    prev = 'IT' + k;
  });
  add('HDEM', 'HLV demobilisation', 5, 'HLV', [prev], { HLV: 1 });
  add('END', 'Campaign complete', 0, 'Milestones', ['RFDA', 'RFDB', 'RFDC', 'HDEM']);
  const vessel = (id, name, color, rate) => ({ id, name, cap: 1, rate, color });
  return {
    key: 'custom', name: 'Synthetic offshore installation campaign', unit: 'd', horizon: H, defaultCal: 'all7',
    calendars: { all7: E.makeCalendar('all7', 'Continuous 7-day', [1, 1, 1, 1, 1, 1, 1], 0, H) },
    resources: [vessel('HLV', 'Heavy-lift vessel', '#4472C4', 250000), vessel('CSV', 'Construction-support vessel', '#ED7D31', 60000), vessel('DSV', 'Diving-support vessel', '#70AD47', 80000),
      vessel('BG1', 'Cargo barge 1 + tug', '#A5A5A5', 15000), vessel('BG2', 'Cargo barge 2 + tug', '#FFC000', 15000)],
    activities: acts, dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'USD',
  };
}

// The demo option matrix: three factors, nine options in all; full factorial = 2 x 3 x 2 = 12 scenarios, each with a weather variant on request.
export const OFFSHORE_FACTORS = [
  { name: 'Jacket transport', options: [{ name: 'Cargo barge' }, { name: 'Self-float tow', note: 'Tow is slower than barge transit', changes: [{ activities: ['TJA', 'TJB', 'TJC'], field: 'duration', op: 'multiply', value: 1.75 }] }] },
  { name: 'HLV window', options: [{ name: 'On contract date' }, { name: 'HLV 14 d late', changes: [{ activity: 'HMOB', field: 'lag', related: 'START', op: 'add', value: 14 }] }, { name: 'HLV 10 d early', changes: [{ activity: 'HMOB', field: 'lag', related: 'START', op: 'add', value: -10 }] }] },
  { name: 'Hook-up spread', options: [{ name: 'One CSV spread' }, { name: 'Two spreads', note: 'Second crew on the CSV', changes: [{ wbs: 'CSV', field: 'duration', op: 'multiply', value: 0.6 }] }] },
];
export const OFFSHORE_WEATHER = { name: 'WOW', note: 'Waiting on weather: +25% on every vessel operation offshore', changes: [{ wbs: 'HLV', field: 'duration', op: 'multiply', value: 1.25 }, { wbs: 'DSV', field: 'duration', op: 'multiply', value: 1.25 }] };
