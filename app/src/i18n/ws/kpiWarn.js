// Strings of the Home warning line (WF-T15 CONTROL-18, views/HomeKpiWarn.jsx): the project's own warning rules crossed on open.
const S = {
  'ws.kpiwarn.line': ['Warning on this project: {list}.', 'Peringatan pada proyek ini: {list}.'],
  'ws.kpiwarn.below': ['{m} {v} is below {t}', '{m} {v} di bawah {t}'],
  'ws.kpiwarn.above': ['{m} {v} is above {t}', '{m} {v} di atas {t}'],
  'ws.kpiwarn.float': ['{v} working days of float lost (rule: more than {t})', '{v} hari kerja float hilang (aturan: lebih dari {t})'],
  'ws.kpiwarn.ask': ['Show the KPIs', 'Tampilkan KPI'],
  'ws.kpiwarn.ask_q': ['KPI dashboard this week', 'KPI dashboard this week'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
