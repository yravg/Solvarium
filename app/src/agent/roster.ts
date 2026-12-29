// Agent roster: the named specialists a planner can @mention in the chat composer.
// Pure data, JSX-free, no secrets, no personal paths, no personal Hermes host bots.
// kind 'team' : in-app specialist under Skedy backed by real chat tools and any connected model.
// kind 'app'  : in-app specialist with a bundled knowledge pack + any connected model.
import { PACK_INFO } from './knowledge/info.ts';
import { tierOf, tierRank } from './tiers.ts';

const APP_MEM = {
  en: 'Answers from a bundled knowledge pack (facts, methods, definitions, sources) and any connected model. It does not keep private host memory; the Audit log records actions when enabled.',
  id: 'Menjawab dari paket pengetahuan yang dibundel (fakta, metode, definisi, sumber) dan model apa pun yang terhubung. Tidak menyimpan memori host pribadi; Audit log mencatat tindakan bila aktif.',
};

const TEAM_MEM = {
  en: 'Works on the open project through Skedy, the rule engine, and any connected model. Keeps no personal host memory.',
  id: 'Bekerja pada proyek terbuka melalui Skedy, mesin aturan, dan model apa pun yang terhubung. Tidak menyimpan memori host pribadi.',
};

export const LEAD = {
  name: 'Skedy',
  role: { en: 'Talks to you, picks the specialist for the request and gives one answer and one change set.', id: 'Berbicara dengan Anda, memilih spesialis untuk permintaan, dan memberi satu jawaban dan satu set perubahan.' },
};

export const FORBIDDEN_PERSONAL_BOT_IDS = [
  'zedd', 'worker-1', 'worker-2', 'worker-3', 'worker-4', 'worker-5', 'grabber-bot', '2nd-brain', 'suhu-pmt',
];

const team = (id: any, name: any, domain: any, role: any, roleId: any, tools: any, helps: any, examples: any, route: any = {}) => ({
  id, name, kind: 'team', inApp: true, runnable: true, brand: '', domain,
  role: { en: role, id: roleId }, tools, helps, memory: TEAM_MEM, examples, ...route,
});

export const ROSTER: any[] = [
  team('schedule-analyst', 'Schedule Analyst', 'Dates, float, critical path & drag', 'Answers when, float, critical path, driving path, drag and crash advice from the schedule.', 'Menjawab waktu, float, jalur kritis, jalur pendorong, drag, dan saran crash dari jadwal.',
    ['q', 'q:crash_advice'], ['Dates, float and critical path', 'Driving path', 'Drag and crash advice'], ['Show critical path', 'Show the driving path'], { works: ['search', 'query', 'pack_critical'], ids: ['compare-critical-path'] }),
  team('editor', 'Schedule Editor', 'Checked dry-run edits: durations, lags, links', 'Turns a request into checked dry-run edits: durations, lags, links, crews, added or removed activities.', 'Mengubah permintaan menjadi suntingan dry-run terperiksa: durasi, lag, relasi, kru, aktivitas ditambah atau dihapus.',
    ['edit', 'struct', 'propose_edits'], ['Bulk duration and lag edits', 'Add or remove activities', 'Crew changes'], ['Add 20% to the duration of all #Piling activities'], { works: ['edit', 'structural', 'pack_change'] }),
  team('optimiser', 'Optimiser & Leveller', 'Resource levelling, order search & what-ifs', 'Runs resource levelling, order search, recovery levers and what-if scenarios.', 'Menjalankan perataan sumber daya, pencarian urutan, tuas pemulihan, dan skenario what-if.',
    ['q:level', 'q:optimize', 'q:optimize_n', 'scenarios'], ['Resource levelling', 'Order search', 'What-if scenarios'], ['Level resources', 'Optimize'], { works: ['command', 'what_if', 'pack_whatif', 'pack_resource', 'pack_recovery'] }),
  team('risk-analyst', 'Risk Analyst', 'QSRA, P50/P80/P90 & tornado drivers', 'Reads P50/P80/P90 dates and tornado risk drivers, and proposes weather/risk register items.', 'Membaca tanggal P50/P80/P90 dan pendorong risiko tornado, serta mengusulkan item register risiko/cuaca.',
    ['analysis'], ['P50, P80 and P90 finish', 'Tornado risk drivers', 'Weather and risk register proposals'], ['Identify risks'], { works: ['pack_risk'], cue: /\bidentify risks\b/i }),
  team('assurance-agent', 'Assurance Auditor', 'DCMA 14-point, open ends & constraints', 'Runs DCMA 14-point and schedule diagnostics health checks and proposes fixes for open ends.', 'Menjalankan pemeriksaan kesehatan jadwal DCMA 14-poin dan diagnostik jadwal serta mengusulkan perbaikan ujung terbuka.',
    ['q:dcma', 'q:assurance', 'q:fix_housekeeping'], ['DCMA 14-point checks', 'Schedule assurance', 'Open ends and constraints'], ['Run DCMA checks', 'Fix open ends'], { works: ['pack_health'], ids: ['dcma-health', 'fix-open-ends'] }),
  team('claims-analyst', 'Forensic & TIA Analyst', 'Delay events, fragnets & baseline variance', 'Summarises delay analysis, baseline variance and inserts fragnets into a copy for Time Impact Analysis.', 'Meringkas analisis keterlambatan, varians baseline, dan menyisipkan fragnet ke salinan untuk Time Impact Analysis.',
    ['analysis'], ['Delay events and TIA', 'Fragnets', 'Baseline variance and forensic diff'], ['Insert a fragnet for the latest delay event'], { works: ['pack_forensic'], cue: /\bfragnet\b/i }),
  team('cost-evm-analyst', 'Cost & EVM Analyst', 'CPI/SPI, time-cost curves & crash slope', 'Analyses earned value (CPI/SPI), time-cost curves, crash slope and S-curves from schedule cost data.', 'Menganalisis earned value (CPI/SPI), kurva waktu-biaya, crash slope, dan kurva-S dari data biaya jadwal.',
    ['analysis'], ['Earned value CPI and SPI', 'Time-cost curves and crash slope', 'S-curves and cost contingency'], ['Show EVM CPI and SPI summary'], { works: ['pack_cost'], cue: /\b(?:evm|cpi|spi|time[- ]cost|crash slope|s-curve)\b/i }),
  team('report-writer', 'Progress & Report Writer', 'Period updates, look-aheads & status packs', 'Prepares period updates, look-aheads, status packs and executive schedule summaries.', 'Menyiapkan pembaruan periode, look-ahead, paket status, dan ringkasan jadwal eksekutif.',
    ['q:summary', 'analysis', 'q:pdf_sample'], ['Period progress updates', 'Look-ahead and status packs', 'Executive summary PDF'], ['Show schedule summary', 'Record progress for this period'], { works: ['pack_report'], ids: ['schedule-summary', 'rep-progress'], cue: /\brecord progress\b/i }),
  {
    id: 'spider-project-bot', name: 'SPRJ Resource Schedule Specialist', kind: 'app', inApp: true, runnable: true, brand: 'SolvaSpider',
    domain: 'SPRJ CPM/RSC parity & volume lags',
    role: { en: 'Goes deep on SPRJ schedules: CPM/RSC parity, volume lags, skills and engine behaviour.', id: 'Mendalami jadwal SPRJ: paritas CPM/RSC, volume lag, keterampilan, dan perilaku mesinnya.' },
    helps: ['SPRJ parity (CPM and RSC match an imported file)', 'Reading SPRJ JSON exports', 'Resource Critical Path and skill scheduling', 'Volume lags and multi-criteria optimization parity'],
    memory: APP_MEM,
    examples: ['What is Resource Critical Path and how does it differ from CPM?', 'Why does my RSC_advance-6 export not match the dispatcher?', 'How are SPRJ volume lags mapped?'],
  },
  {
    id: 'deltek-acumen-bot', name: 'Schedule Diagnostics Specialist', kind: 'app', inApp: true, runnable: true, brand: 'SolvaHealth · SolvaRisk',
    domain: 'Schedule health diagnostics & SRA maturity',
    role: { en: 'Explains schedule health diagnostics, SRA contingency and schedule maturity.', id: 'Menjelaskan diagnostik kesehatan jadwal, kontingensi SRA, dan kematangan jadwal.' },
    helps: ['Schedule health metrics and maturity checks', 'SRA steps: uncertainty, events, mitigation', 'P50 / P80 and time contingency', 'Mapping to SolvaHealth and SolvaRisk'],
    memory: APP_MEM,
    examples: ['Walk me through a monthly PMR metrics export.', 'How is time contingency computed from an SRA?', 'What is the difference between Absolute and Prorated risk events?'],
  },
];

export const rosterById = (id: any) => ROSTER.find(a => a.id === String(id || '').toLowerCase()) || null;
export const packInfo = (id: any) => PACK_INFO[id] || null;
/** The specialist behind a finished turn, from its wording and its classified template; null when none fits (help, cost, a plain reply stays Skedy's alone). */
export function workerFor(text: any, template: any) {
  const teamList = ROSTER.filter(a => a.kind === 'team');
  const hit = teamList.find(a => a.cue && a.cue.test(text || '')) || (template && (teamList.find(a => (a.ids || []).includes(template.id)) || teamList.find(a => (a.works || []).includes(template.category))));
  return hit ? hit.id : null;
}
/** What a specialist may reach, from the tier table every chat turn is gated by: 'T1' or 'T0–T2'. */
export function tierRange(agent: any) {
  const r = (agent.tools || []).map(tierOf).sort((x: any, y: any) => tierRank(x) - tierRank(y)), lo = r[0], hi = r[r.length - 1];
  return lo === hi ? lo : lo + '–' + hi;
}
/** Localised field of an entry ({en,id} object); falls back to English. */
export const rosterText = (v: any, lang: any) => (v && typeof v === 'object' ? (v[lang] || v.en) : v) || '';
