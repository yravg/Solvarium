// Agent roster: the named specialists a planner can @mention in the chat composer.
// Pure data, JSX-free, no secrets, no personal paths. Knowledge packs (the text an in-app
// agent answers from) live in agent/knowledge/<id>.md and are bundled by
// scripts/build-agent-knowledge.mjs into knowledge/packs.js (loaded lazily) and
// knowledge/info.js (size, sections, sources, date: small, read by the Models tab).
//
// kind 'app'    : an in-app Solvarium agent. @id routes the message to a model with the pack as system prompt.
// kind 'hermes' : a live Hermes profile bot (Discord / Hermes). This app does not run it; @id shows a card and a hand-off prompt.
import { PACK_INFO } from './knowledge/info.js';

const PER_PROFILE = {
  en: 'Memory is per profile and separate from every other bot: its own notes (MEMORY.md), its own session history and, for some, a knowledge folder. A shared folder (HermesSharedMemory) holds material several bots read. This app does not read any of it; ask the live bot in Discord or Hermes.',
  id: 'Memori bersifat per profil dan terpisah dari bot lain: catatan sendiri (MEMORY.md), riwayat sesi sendiri dan, untuk sebagian, folder pengetahuan. Folder bersama (HermesSharedMemory) berisi bahan yang dibaca beberapa bot. Aplikasi ini tidak membaca semuanya; tanyakan ke bot langsung di Discord atau Hermes.',
};
const APP_MEM = {
  en: 'Answers from a bundled knowledge pack (facts, methods, definitions, sources). It does not remember your earlier chats; the Audit log keeps a record when it is on. The pack is updated by a commit when the Hermes bot or the owner regenerates it.',
  id: 'Menjawab dari paket pengetahuan yang dibundel (fakta, metode, definisi, sumber). Tidak mengingat obrolan Anda sebelumnya; Audit log menyimpan catatan bila aktif. Paket diperbarui lewat commit saat bot Hermes atau pemilik membuatnya ulang.',
};

export const ROSTER = [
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

export const ROSTER_IDS = new Set(ROSTER.map(a => a.id));
export const rosterById = (id) => ROSTER.find(a => a.id === String(id || '').toLowerCase()) || null;
export const packInfo = (id) => PACK_INFO[id] || null;
/** Localised field of an entry ({en,id} object); falls back to English. */
export const rosterText = (v, lang) => (v && typeof v === 'object' ? (v[lang] || v.en) : v) || '';
