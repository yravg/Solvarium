// Agent roster: the named specialists a planner can @mention in the chat composer.
// Pure data, JSX-free, no secrets, no personal paths. Knowledge packs (the text an in-app
// agent answers from) live in agent/knowledge/<id>.md and are bundled by
// scripts/build-agent-knowledge.mjs into knowledge/packs.js (loaded lazily) and
// knowledge/info.js (size, sections, sources, date: small, read by the Models tab).
//
// kind 'app'    : an in-app Solvarium agent. @id routes the message to a model with the pack as system prompt.
// kind 'hermes' : a live Hermes profile bot (Discord / Hermes). This app does not run it; @id shows a card and a hand-off prompt.
// kind 'team'   : a specialist under Skedy (S24): a name for one set of real chat tools. tools = ids of agent/tiers.js; works = template categories,
//                 ids = single templates, cue = wording. ownScreen: the work runs on its own screen, not from the chat.
import { PACK_INFO } from './knowledge/info.js';
import { tierOf, tierRank } from './tiers.js';

const PER_PROFILE = {
  en: 'Memory is per profile and separate from every other bot: its own notes (MEMORY.md), its own session history and, for some, a knowledge folder. A shared folder (HermesSharedMemory) holds material several bots read. This app does not read any of it; ask the live bot in Discord or Hermes.',
  id: 'Memori bersifat per profil dan terpisah dari bot lain: catatan sendiri (MEMORY.md), riwayat sesi sendiri dan, untuk sebagian, folder pengetahuan. Folder bersama (HermesSharedMemory) berisi bahan yang dibaca beberapa bot. Aplikasi ini tidak membaca semuanya; tanyakan ke bot langsung di Discord atau Hermes.',
};
const APP_MEM = {
  en: 'Answers from a bundled knowledge pack (facts, methods, definitions, sources). It does not remember your earlier chats; the Audit log keeps a record when it is on. The pack is updated by a commit when the Hermes bot or the owner regenerates it.',
  id: 'Menjawab dari paket pengetahuan yang dibundel (fakta, metode, definisi, sumber). Tidak mengingat obrolan Anda sebelumnya; Audit log menyimpan catatan bila aktif. Paket diperbarui lewat commit saat bot Hermes atau pemilik membuatnya ulang.',
};

const TEAM_MEM = {
  en: 'Works on the open project through Skedy and the rule engine. It keeps no memory of its own.',
  id: 'Bekerja pada proyek yang terbuka melalui Skedy dan mesin aturan. Tidak menyimpan memori sendiri.',
};
export const LEAD = {
  name: 'Skedy',
  role: { en: 'Talks to you, picks the specialist for the request and gives one answer and one change set.', id: 'Berbicara dengan Anda, memilih spesialis untuk permintaan, dan memberi satu jawaban dan satu set perubahan.' },
};
const team = (id, name, domain, role, roleId, tools, helps, examples, route = {}) => ({ id, name, kind: 'team', brand: '', domain, role: { en: role, id: roleId }, tools, helps, memory: TEAM_MEM, examples, ...route });

export const ROSTER = [
  team('schedule-analyst', 'Schedule analyst', 'Dates, float, critical path', 'Answers when, float, critical path, drag and crash advice from the schedule.', 'Menjawab waktu, float, jalur kritis, drag, dan saran crash dari jadwal.',
    ['q', 'q:crash_advice'], ['Dates, float and critical path', 'Driving path', 'Drag and crash advice'], ['Show critical path', 'Show the driving path'], { works: ['search', 'query', 'pack_critical'], ids: ['compare-critical-path'] }),
  team('editor', 'Editor', 'Schedule edits', 'Turns a request into checked edits: durations, lags, crews, added or removed activities.', 'Mengubah permintaan menjadi suntingan yang diperiksa: durasi, lag, kru, aktivitas ditambah atau dihapus.',
    ['edit', 'struct', 'propose_edits'], ['Bulk duration and lag edits', 'Add or remove activities', 'Crew changes'], ['Add 20% to the duration of all #Piling activities'], { works: ['edit', 'structural', 'pack_change'] }),
  team('optimiser', 'Optimiser', 'Levelling, search, scenarios', 'Runs levelling and the order search, and builds what-if scenarios.', 'Menjalankan perataan dan pencarian urutan, dan membuat skenario what-if.',
    ['q:level', 'q:optimize', 'q:optimize_n', 'scenarios'], ['Resource levelling', 'Order search', 'What-if scenarios'], ['Level resources', 'Optimize'], { works: ['command', 'what_if', 'pack_whatif', 'pack_resource', 'pack_recovery'] }),
  team('risk-analyst', 'Risk analyst', 'Risk register, QSRA', 'Reads the P-dates and the risk drivers, and proposes risks for the register.', 'Membaca tanggal-P dan pendorong risiko, dan mengusulkan risiko untuk register.',
    ['analysis'], ['P50 and P80 finish', 'Risk drivers', 'Risks proposed for the register'], ['Identify risks'], { works: ['pack_risk'], cue: /\bidentify risks\b/i }),
  team('assurance-agent', 'Assurance agent', 'Schedule checks', 'Runs the schedule health checks and proposes fixes for open ends.', 'Menjalankan pemeriksaan kesehatan jadwal dan mengusulkan perbaikan ujung terbuka.',
    ['q:dcma', 'q:assurance', 'q:fix_housekeeping'], ['DCMA checks', 'Schedule assurance', 'Open ends'], ['Run DCMA checks', 'Fix open ends'], { works: ['pack_health'], ids: ['dcma-health', 'fix-open-ends'] }),
  team('alert-watcher', 'Alert watcher', 'Alerts and rules', 'Turns rules and intake into alerts, with computed recommendations.', 'Mengubah aturan dan masukan menjadi peringatan, dengan rekomendasi terhitung.',
    ['propose'], ['Alert rules', 'Recommendations with computed impact', 'Acknowledgements'], ['Open the Alerts window.'], { ownScreen: true }),
  team('chart-agent', 'Chart agent', 'Time-location charts', 'Builds a time-location chart from the schedule as a new chart. The schedule is not changed.', 'Membuat bagan waktu-lokasi dari jadwal sebagai bagan baru. Jadwal tidak diubah.',
    ['scenarios'], ['Time-location chart from the schedule', 'What it left off and why'], ['Make a TL chart from this schedule'], { cue: /\b(tl|time[- ]location)\s+chart\b/i }),
  team('dashboard-agent', 'Dashboard agent', 'Dashboard pages', 'Builds and changes dashboard pages from templates and the chart catalogue as proposals, and explains a tile. It writes descriptions, never code.', 'Membuat dan mengubah halaman dasbor dari templat dan katalog grafik sebagai usulan, dan menjelaskan sebuah tile. Menulis deskripsi, tidak pernah kode.',
    ['dash', 'dash:explain'], ['Page from a template', 'Add, remove, move or change a tile', 'Why a tile is red'], ['Make me an executive dashboard'], { cue: /\b(?:dashboards?|tiles?|widgets?|banana)\b/i }),
  team('progress-agent', 'Progress agent', 'Progress updates', 'Reads a progress period and proposes the update.', 'Membaca periode kemajuan dan mengusulkan pembaruan.',
    ['analysis'], ['Progress for a period'], ['Record progress for this period'], { ids: ['rep-progress'], cue: /\brecord progress\b/i }),
  team('claims-analyst', 'Claims analyst', 'Delay and claims', 'Summarises the delay analysis and inserts fragnets into a copy for time impact.', 'Meringkas analisis keterlambatan dan menyisipkan fragnet ke salinan untuk dampak waktu.',
    ['analysis'], ['Delay analysis', 'Fragnets', 'Forensic diff'], ['Insert a fragnet for the latest delay event'], { works: ['pack_forensic'], cue: /\bfragnet\b/i }),
  team('report-writer', 'Report writer', 'Reports', 'Summarises the schedule and prepares report packs. Sending or exporting stays with you.', 'Meringkas jadwal dan menyiapkan paket laporan. Pengiriman atau ekspor tetap di tangan Anda.',
    ['q:summary', 'analysis', 'q:pdf_sample'], ['Schedule summary', 'Report pack', 'Summary PDF'], ['Show schedule summary'], { works: ['pack_report'], ids: ['schedule-summary'] }),
  team('builder', 'Builder', 'New schedules', 'Builds a schedule from a document or a template.', 'Membuat jadwal dari dokumen atau templat.',
    ['propose'], ['Schedule from a document', 'Schedule from a template'], ['Open Build a schedule on the Agent page.'], { ownScreen: true }),
  team('knowledge-keeper', 'Knowledge keeper', 'Wiki and lessons', 'Answers from your wiki and from the lessons of accepted proposals.', 'Menjawab dari wiki Anda dan dari pelajaran usulan yang diterima.',
    ['kb_answer'], ['Wiki answers', 'Lessons on a scope'], ['Open the wiki from the Workspace.'], { ownScreen: true }),
  {
    id: 'plan-schedule-bot', name: 'Plan & Schedule Bot', kind: 'app', brand: 'SolvaGen · SolvaRisk · SolvaOpt',
    domain: 'Scheduling, optimisation, forensic delay',
    role: { en: 'Planning, scheduling, optimisation and forensic-delay specialist.', id: 'Spesialis perencanaan, penjadwalan, optimisasi, dan analisis keterlambatan forensik.' },
    helps: ['Generative what-ifs and strategies (SolvaGen)', 'Risk / Monte Carlo what-ifs (SolvaRisk, mc_what_if)', 'Levelling and optimiser choices (SolvaLevel, SolvaOpt)', 'Benchmark reading (SolvaBench)', 'Delay and EOT method (SolvaForensic)'],
    memory: APP_MEM,
    examples: ['What if the HLV has 30 % monsoon downtime: how would you model it?', 'Which solver should I use to compare three installation sequences?', 'Explain why P6 scheduled with F9 is not levelled.'],
  },
  {
    id: 'spider-project-bot', name: 'Spider Project Bot', kind: 'app', brand: 'SolvaSpider',
    domain: 'Spider Project',
    role: { en: 'Goes deep on Spider Project: its model, exports and engine behaviour.', id: 'Mendalami Spider Project: model, ekspor, dan perilaku mesinnya.' },
    helps: ['Spider parity (CPM and RSC match an imported file)', 'Reading Spider JSON exports', 'Resource Critical Path and skill scheduling', 'Why Optimization Plus results differ'],
    memory: APP_MEM,
    examples: ['What is Resource Critical Path and how does it differ from CPM?', 'Why does my RSC_advance-6 export not match the dispatcher?', 'How are Spider volume lags mapped?'],
  },
  {
    id: 'deltek-acumen-bot', name: 'Deltek Acumen Bot', kind: 'app', brand: 'SolvaHealth · SolvaRisk',
    domain: 'Acumen Fuse / Risk / 360 style analysis',
    role: { en: 'Explains Acumen-style schedule diagnostics and schedule risk analysis.', id: 'Menjelaskan diagnostik jadwal ala Acumen dan analisis risiko jadwal.' },
    helps: ['Fuse-style metrics and ribbon workflow', 'SRA steps: uncertainty, events, mitigation', 'P50 / P80 and time contingency', 'Mapping to SolvaHealth and SolvaRisk'],
    memory: APP_MEM,
    examples: ['Walk me through a monthly PMR metrics export.', 'How is time contingency computed from an SRA?', 'What is the difference between Absolute and Prorated risk events?'],
  },
  {
    id: 'timecostcurve', name: 'Timecostcurve', kind: 'app', brand: 'SolvaCost',
    domain: 'Time-cost curves',
    role: { en: 'Reference for time-cost curves and turning schedule risk into cost.', id: 'Rujukan kurva waktu-biaya dan cara mengubah risiko jadwal menjadi biaya.' },
    helps: ['Crash slope and time-cost optimum', 'Cost contingency from P80 finish', 'JCL and S-curve reading', 'Mapping to SolvaCost'],
    memory: APP_MEM,
    examples: ['How do I price a 516 h P80 contingency?', 'Explain crash slope and when to stop crashing.', 'Which parts of an improvement can be priced as mitigation?'],
  },
  {
    id: 'zedd', name: 'Zedd Hermes', kind: 'hermes', brand: '', domain: 'Manager (default profile)',
    role: { en: 'Manager agent: routes work to the workers and specialists, owns the manager channel.', id: 'Agen manajer: mengarahkan pekerjaan ke pekerja dan spesialis, memegang kanal manajer.' },
    helps: ['Coding and repo tasks for this app', 'Dispatching work to workers and bots'], memory: PER_PROFILE,
    examples: ['Ship the next feature card and report the commit.', 'Brief plan-schedule-bot on the latest change.'],
  },
  ...[1, 2, 3, 4, 5].map(n => ({
    id: 'worker-' + n, name: 'Worker ' + n, kind: 'hermes', brand: '', domain: 'Field worker',
    role: { en: 'Field worker agent ' + n + ': executes assigned tasks independently in its own channel.', id: 'Agen pekerja lapangan ' + n + ': mengerjakan tugas yang diberikan secara mandiri di kanalnya sendiri.' },
    helps: ['Independent coding or research tasks'], memory: PER_PROFILE,
    examples: ['Run the test suite on this branch and report failures.'],
  })),
  {
    id: 'grabber-bot', name: 'Grabber Bot', kind: 'hermes', brand: '', domain: 'Web reference capture',
    role: { en: 'Grabs and learns the context and structure of chosen websites as a UI/UX reference.', id: 'Mengambil dan mempelajari konteks dan struktur situs pilihan sebagai rujukan UI/UX.' },
    helps: ['Reference capture of other tools for feature parity'], memory: PER_PROFILE,
    examples: ['Capture the ribbon tabs of this tool as a reference.'],
  },
  {
    id: '2nd-brain', name: '2nd Brain', kind: 'hermes', brand: '', domain: 'Overall context',
    role: { en: 'Owner overview agent: holds the broad project context the other bots draw on.', id: 'Agen gambaran umum pemilik: menyimpan konteks proyek luas yang dipakai bot lain.' },
    helps: ['Broad context and history across projects'], memory: PER_PROFILE,
    examples: ['Summarise where the scheduling work stands.'],
  },
  {
    id: 'suhu-pmt', name: 'Suhu PMT', kind: 'hermes', brand: '', domain: 'Live schedule files',
    role: { en: 'Owner of the live schedule files in the project controls team.', id: 'Pemegang berkas jadwal aktif di tim kendali proyek.' },
    helps: ['Questions about the current live schedule files'], memory: PER_PROFILE,
    examples: ['Which revision of the schedule is current?'],
  },
];

export const rosterById = (id) => ROSTER.find(a => a.id === String(id || '').toLowerCase()) || null;
export const packInfo = (id) => PACK_INFO[id] || null;
/** The specialist behind a finished turn, from its wording and its classified template; null when none fits (help, cost, a plain reply stays Skedy's alone). */
export function workerFor(text, template) {
  const team = ROSTER.filter(a => a.kind === 'team');
  const hit = team.find(a => a.cue && a.cue.test(text || '')) || (template && (team.find(a => (a.ids || []).includes(template.id)) || team.find(a => (a.works || []).includes(template.category))));
  return hit ? hit.id : null;
}
/** What a specialist may reach, from the tier table every chat turn is gated by: 'T1' or 'T0–T2'. */
export function tierRange(agent) {
  const r = (agent.tools || []).map(tierOf).sort((x, y) => tierRank(x) - tierRank(y)), lo = r[0], hi = r[r.length - 1];
  return lo === hi ? lo : lo + '–' + hi;
}
/** Localised field of an entry ({en,id} object); falls back to English. */
export const rosterText = (v, lang) => (v && typeof v === 'object' ? (v[lang] || v.en) : v) || '';
