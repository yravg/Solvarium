// Riverside · 30 forensic demo values, exactly as the Compare / Windows / TIA / Monthly artboards draw them.
// Screens show these while the demo project is open; real projects go through diff/history/windows/… instead.

const R = (cat, id, item, field, a, b, note, x) => ({ cat, id, item, field, a, b, note: note || '', flag: null, acts: [], ...x });
export const COMPARE = {
  base: { label: 'rev 06', dd: '30/09/2024' },
  compare: { label: 'rev 07', dd: '15/10/2024' },
  total: 41,
  counts: { rollup: 3, activities: 6, relationships: 9, calendars: 1, lags: 4, general: 2, inputs: 11, outputs: 5 },
  redFlags: 1,
  changed: 12,
  rows: [
    R('general', '—', 'Scheduling options', 'Progressed activities', 'Retained logic', 'Progress override', 'option changed between updates', { flag: 'red' }),
    R('general', '—', 'Project', 'Data date', '30/09/2024 08:00', '15/10/2024 08:00', '+11 wd'),
    R('activities', 'A1205 → A1210', 'Roof sheeting', 'Activity code', 'A1205', 'A1210', 'same name + WBS · not delete+add', { flag: 'renumbered' }),
    R('activities', 'A1280', 'Screed drying', 'Added', '—', '8 d', '24h calendar · no successor yet'),
    R('relationships', 'A1120 → A1200', 'Steel erection → Cladding', 'Type', 'FS', 'SS'),
    R('lags', 'A1160 → A1220', 'MEP first fix → MEP second fix', 'Lag', '0 d', '3 d'),
    R('inputs', 'A1200', 'Cladding', 'Original duration', '15 d', '20 d'),
    R('inputs', 'A1160', 'MEP first fix', 'Primary constraint', '—', 'FOB 31/10/2024 17:00', 'hard constraint'),
    R('calendars', 'CAL-02', '5-day × 8 h', 'Non-work days', '12', '13', '+ 25/10/2024'),
    R('outputs', 'A1260', 'Commissioning', 'Early finish', '18/11/2024 17:00', '22/11/2024 17:00', '+4 wd', { dir: 1 }),
    R('rollup', '—', 'Project', 'Finish', '29/11/2024 17:00', '06/12/2024 17:00', '+5 wd', { dir: 1, bold: true }),
  ],
  changedIds: ['A1210', 'A1280', 'A1120', 'A1200', 'A1160', 'A1220', 'A1260', 'A1300', 'A1150', 'A1290', 'A1270', 'A1250'],
};

export const HISTORY = {
  cols: ['rev 01', 'rev 02', 'rev 03', 'rev 04', 'rev 05', 'rev 06', 'rev 07'],
  dd: ['15/07', '31/07', '15/08', '30/08', '13/09', '30/09', '15/10'],
  // [id name, [cells: 'dd/mm' | 'dd/mmA' (actual)], moved mask, Δ vs rev 06, Δ vs rev 01]
  rows: [
    ['M010 Start', ['15/07A', '15/07A', '15/07A', '15/07A', '15/07A', '15/07A', '15/07A'], '0000000', 0, 0],
    ['M020 Piling complete', ['09/08', '09/08', '13/08A', '13/08A', '13/08A', '13/08A', '13/08A'], '0000000', 0, 2],
    ['M030 Frame topped out', ['13/09', '13/09', '17/09', '18/09', '19/09', '20/09A', '20/09A'], '0011100', 0, 5],
    ['M040 Structure complete', ['18/10', '18/10', '22/10', '23/10', '24/10', '25/10', '30/10'], '0011111', 3, 8],
    ['M050 Mechanical complete', ['08/11', '08/11', '12/11', '13/11', '15/11', '18/11', '22/11'], '0011111', 4, 10],
    ['M060 Handover', ['21/11', '21/11', '25/11', '26/11', '28/11', '29/11', '06/12'], '0011111', 5, 11, true],
  ],
};

export const MOVEMENTS = [
  { id: 'A1200', name: 'Cladding', was: '01/11/24', now: '12/11/24', dF: 7, dTF: 2 },
  { id: 'M060', name: 'Handover', was: '29/11/24', now: '06/12/24', dF: 5, dTF: -5, bold: true },
  { id: 'A1160', name: 'MEP first fix', was: '25/10/24', now: '31/10/24', dF: 4, dTF: -4 },
  { id: 'A1220', name: 'MEP second fix', was: '08/11/24', now: '14/11/24', dF: 4, dTF: -4 },
  { id: 'A1260', name: 'Commissioning', was: '18/11/24', now: '22/11/24', dF: 4, dTF: -4 },
  { id: 'A1210', name: 'Roof sheeting', was: '11/10/24', now: '16/10/24', dF: 3, dTF: -3, wasId: 'A1205' },
];
