// PlanLab parity matrix (F90): every PlanLab feature the product plan lists (docs/plans PRD sections 3-30, PlanLab site, solution pages and blog posts), each
// marked Existing / Partial / Missing / Added now, with the proof. The tab reads this list; docs/references/planlab-feature-matrix.md is the same list for people.
//
//   status   existing  built, tested, a screen shows it
//            partial   built in part: `gap` says what is still open
//            missing   not built: `effort` S/M/L, `value` 1-3 (3 = buyers ask for it first), `why` it matters
//            added    built with this tab: a runner in planlabRunners.js shows it under its row; the logic has a test in test-ws-planlab.mjs
//   where    the screen the Open button goes to: { tab } (header tab) or { feature } (workspace window id)
//   evidence files under app/ (a path starting ../ is outside app/) that prove the status; `suite` = the npm script that tests it
//   prd      the product-plan row it answers (UI-001, IMP-004 ...), empty for features read from the PlanLab site
// Statuses follow the PRD's own column (d / p / m) checked against docs/references/planlab-checklist-audit.md. Titles, gaps and reasons carry English and
// Indonesian; i18n/ws/plparity.js registers them. Pure data and four small functions: no import.

export const STATUSES = ['existing', 'partial', 'missing', 'added'];
export const AREAS = ['nav', 'projects', 'io', 'gen', 'gantt', 'agent', 'scn', 'opt', 'skills', 'alerts', 'risk', 'assure', 'progress', 'kb', 'collab', 'engine', 'sec'];
export const AREA_LABELS = {
  nav: ['Navigation and layout', 'Navigasi dan tata letak'], projects: ['Projects, versions and baselines', 'Proyek, versi dan baseline'],
  io: ['Import, export and connectors', 'Impor, ekspor dan konektor'], gen: ['Schedule generation', 'Pembuatan jadwal'],
  gantt: ['Gantt, grid and time-location', 'Gantt, tabel dan waktu-lokasi'], agent: ['AI assistant', 'Asisten AI'],
  scn: ['Scenarios, what-ifs and comparison', 'Skenario, what-if dan perbandingan'], opt: ['Optimisation, drag and cost of time', 'Optimasi, drag dan biaya waktu'],
  skills: ['Skills and automation', 'Skill dan otomasi'], alerts: ['Alerts and recommendations', 'Peringatan dan rekomendasi'],
  risk: ['Risk and QSRA', 'Risiko dan QSRA'], assure: ['Assurance and time impact', 'Jaminan mutu dan dampak waktu'],
  progress: ['Progress and reporting', 'Progres dan pelaporan'], kb: ['Knowledge base', 'Basis pengetahuan'],
  collab: ['Collaboration and audit', 'Kolaborasi dan audit'], engine: ['Engine and scale', 'Mesin dan skala'], sec: ['Security and operations', 'Keamanan dan operasional'],
};

const T = (tab) => ({ tab }), W = (feature) => ({ feature });
const row = (id, area, status, title, titleId, o = {}) => ({ id, area, status, title, titleId, ...o });
const ex = (id, area, prd, title, titleId, where, evidence, suite) => row(id, area, 'existing', title, titleId, { prd, where, evidence, ...(suite ? { suite } : {}) });
const pa = (id, area, prd, title, titleId, where, evidence, gap, gapId, suite) => row(id, area, 'partial', title, titleId, { prd, where, evidence, gap, gapId, ...(suite ? { suite } : {}) });
const mi = (id, area, prd, title, titleId, effort, value, why, whyId) => row(id, area, 'missing', title, titleId, { prd, effort, value, why, whyId, evidence: [] });
const ad = (id, area, title, titleId, where, evidence) => row(id, area, 'added', title, titleId, { prd: '', where, evidence, suite: 'test:ws-planlab' });

const L = 'src/workspace/logic/', A = 'src/agent/', R = 'src/analysis/risk/', G = 'src/analysis/gantt/', V = 'src/views/';

export const FEATURES = [
  // ---- navigation and layout
  ex('app-shell', 'nav', 'UI-001', 'Left rail, breadcrumb and grouped tabs', 'Rel kiri, breadcrumb dan tab berkelompok', T('projects'), [V + 'Header.jsx', V + 'Rail.jsx', L + 'headerNav.js'], 'test:ws-w2'),
  ex('view-state-url', 'nav', 'UI-002', 'Every view state in the URL and in bookmarks', 'Setiap status tampilan ada di URL dan bookmark', T('gantt'), ['src/state/viewUrl.js', L + 'viewState.js']),
  pa('split-view', 'nav', 'UI-003', 'Split view: grid and Gantt left, a selectable view right', 'Tampilan terbagi: tabel dan Gantt di kiri, tampilan pilihan di kanan', T('gantt'), [L + 'rightViews.js', L + 'ganttPanes.js'],
    'The right pane lists the screens that exist; PlanLab keeps one chart pinned beside the grid by default.', 'Panel kanan memuat layar yang ada; PlanLab menyematkan satu grafik di samping tabel secara bawaan.'),
  pa('tenant-tabs', 'nav', 'UI-004', 'Tab set configurable per tenant', 'Kumpulan tab dapat diatur per tenant', W('F37'), [L + 'tenantConfig.js', L + 'plansView.js'],
    'An admin can hide tabs for a plan; there is no per-tenant rename or reorder.', 'Admin dapat menyembunyikan tab per paket; belum ada ubah nama atau urutan per tenant.'),
  ex('toasts', 'nav', 'UI-005', 'Toasts for long operations', 'Toast untuk operasi panjang', T('projects'), ['src/workspace/api.js', L + 'engineJob.js']),
  ex('grid-keyboard', 'nav', 'GNT-019', 'Keyboard: arrows, Enter, Esc, Ctrl+Z', 'Papan ketik: panah, Enter, Esc, Ctrl+Z', T('gantt'), [L + 'gridNav.js', L + 'keys.js']),

  // ---- projects, versions, baselines
  pa('workspace-home', 'projects', 'WS-002', 'Workspace home with sections', 'Beranda ruang kerja dengan bagian-bagian', W('F89'), ['src/workspace/windows/F89Window.jsx', L + 'projectWindow.js'],
    'Sections can be hidden per user; hiding them per tenant is not wired.', 'Bagian dapat disembunyikan per pengguna; per tenant belum terhubung.'),
  pa('project-page', 'projects', 'WS-003', 'Project page with the schedules table and the clone tree', 'Halaman proyek dengan tabel jadwal dan pohon klon', T('projects'), ['src/projects/ProjectsTab.jsx', 'src/projects/store.js'],
    'Versions and clones list in one table; the columns are fixed, not chosen per tenant.', 'Versi dan klon tampil dalam satu tabel; kolom tetap, tidak dipilih per tenant.', 'test:projects'),
  ex('clone-schedule', 'projects', 'WS-005', 'Clone a schedule with a parent link', 'Klon jadwal dengan tautan induk', T('projects'), ['src/projects/store.js', L + 'versions.js'], 'test:projects'),
  ex('set-baseline', 'projects', 'WS-006', 'Baseline from any schedule or tag', 'Baseline dari jadwal atau tag mana pun', T('projects'), [L + 'versions.js', L + 'versionBring.js'], 'test:projects'),
  ex('save-as-tag', 'projects', 'WS-007', 'Save as a named tag', 'Simpan sebagai tag bernama', T('projects'), [L + 'versions.js', 'src/projects/store.js']),
  ex('derived-schedules', 'projects', 'WS-008', 'Derived schedules and the outdated flag', 'Jadwal turunan dan penanda kedaluwarsa', W('F80'), [L + 'derived.js', 'src/workspace/windows/F80Window.jsx']),
  ex('bookmarks', 'projects', 'WS-009', 'Bookmarks that save the full view state', 'Bookmark yang menyimpan seluruh status tampilan', W('F80'), [L + 'viewState.js', L + 'quickPins.js']),
  ex('editors-stamp', 'projects', 'WS-010', 'Who edited a schedule and when', 'Siapa yang mengubah jadwal dan kapan', T('projects'), ['src/projects/auditLog.js', L + 'history.js']),

  // ---- import, export, connectors
  pa('xer-import', 'io', 'IMP-001', 'Import P6 XER with codes, UDFs, calendars and resources', 'Impor XER P6 dengan kode, UDF, kalender dan sumber daya', W('F16'), ['src/io/xer.js', 'src/io/xerUdf.js'],
    'Every field the engine needs is read; P6 risk scoring levels are not in the file.', 'Semua field yang dibutuhkan mesin terbaca; tingkat skor risiko P6 tidak ada di berkas.', 'test:xer'),
  ex('resource-quantities', 'io', 'IMP-002', 'Resource assignment quantities as in TASKRSRC', 'Kuantitas penugasan sumber daya seperti di TASKRSRC', W('F16'), ['src/io/xer.js', 'src/io/schedOptions.js'], 'test:pl3-io'),
  pa('xer-export', 'io', 'IMP-003', 'Export an XER that P6 opens, round trip identical', 'Ekspor XER yang dibuka P6, bolak-balik identik', W('F12'), ['src/io/xerExport.js', 'src/io/xerCheck.js'],
    'Round trips identically in the tests; nobody has loaded an exported file in P6 itself yet.', 'Bolak-balik identik di uji; belum ada yang membuka berkas ekspor di P6 sendiri.', 'test:pl2-schedule'),
  ex('p6xml-msp-xml', 'io', 'IMP-004', 'Import P6 XML and Microsoft Project XML', 'Impor XML P6 dan XML Microsoft Project', W('F16'), ['src/io/p6xml.js', 'src/io/mspxml.js'], 'test:pl4-io'),
  ex('reschedule-on-import', 'io', 'IMP-006', 'Reschedule on import with a finished toast', 'Jadwal ulang saat impor dengan toast selesai', W('F16'), ['src/io/importCheck.js', 'src/io/readSchedule.js']),
  pa('opc-connector', 'io', 'IMP-005', 'Oracle Primavera Cloud connector', 'Konektor Oracle Primavera Cloud', W('F16'), [L + 'opc.js'],
    'The contract, permission mapping and an in-memory stub exist; a live link needs an OPC tenant and OAuth.', 'Kontrak, pemetaan izin dan stub dalam memori ada; tautan langsung butuh tenant OPC dan OAuth.'),
  pa('large-schedules', 'io', 'IMP-007', 'Open and edit 1,000,000 activities', 'Buka dan ubah 1.000.000 aktivitas', T('gantt'), [L + 'cpmBig.js', L + 'offPage.js'],
    'Opens and scrolls 1,000,000 rows; editing and the main-view CPM in a worker are not built.', 'Membuka dan menggulir 1.000.000 baris; penyuntingan dan CPM tampilan utama di worker belum dibuat.', 'test:pl6-scale'),
  pa('connectors', 'io', 'INT-001', 'Connectors: SharePoint, Slack, Teams, email, Excel and CSV', 'Konektor: SharePoint, Slack, Teams, email, Excel dan CSV', W('F12'), ['src/io/xlsxAiMap.js', 'src/io/importTemplates.js'],
    'Excel and CSV in and out work; SharePoint, Slack and Teams are not connected.', 'Excel dan CSV masuk dan keluar berfungsi; SharePoint, Slack dan Teams belum terhubung.'),
  ex('rest-api-read', 'io', 'INT-003', 'Public read-only REST API and personal tokens', 'REST API publik hanya-baca dan token pribadi', W('F30'), [L + 'tokenApi.js', '../server/publicApi.mjs'], 'test:plan-api'),
  mi('mpp-reader', 'io', 'IMP-004', 'Read Microsoft Project .mpp files', 'Baca berkas .mpp Microsoft Project', 'L', 3, 'Many clients send .mpp, not XML; it needs a binary reader dependency.', 'Banyak klien mengirim .mpp, bukan XML; butuh pustaka pembaca biner.'),
  mi('msp-xml-export', 'io', 'IMP-004', 'Write Microsoft Project XML', 'Tulis XML Microsoft Project', 'M', 2, 'Round trip to Project is read-only today; teams that finish in Project cannot take the schedule back.', 'Bolak-balik ke Project baru bisa dibaca; tim yang menyelesaikan di Project tidak bisa membawa jadwal kembali.'),
  mi('opc-live-sync', 'io', 'IMP-005', 'Live Oracle Primavera Cloud sync with inherited permissions', 'Sinkronisasi langsung Oracle Primavera Cloud dengan izin turunan', 'L', 2, 'OPC users cannot pull or push without exporting a file.', 'Pengguna OPC tidak bisa menarik atau mengirim tanpa mengekspor berkas.'),
  mi('opc-risk-import', 'io', 'RSK-003', 'Import the OPC risk register with the schedule', 'Impor register risiko OPC bersama jadwal', 'M', 1, 'Risk teams re-key a register that already lives in OPC.', 'Tim risiko mengetik ulang register yang sudah ada di OPC.'),
  mi('rest-write-api', 'io', 'INT-003', 'REST write endpoints with change-set review', 'Endpoint REST tulis dengan tinjauan set perubahan', 'L', 2, 'Other tools cannot post a change; the API only reads.', 'Alat lain tidak bisa mengirim perubahan; API hanya membaca.'),

  // ---- schedule generation
  pa('generate-sources', 'gen', 'GEN-001', 'Generate a schedule from PDF, XER, Excel, a template or text', 'Buat jadwal dari PDF, XER, Excel, templat atau teks', T('agent'), [A + 'scheduleBuilder.js', 'src/io/pdfText.js'],
    'Text, Excel, XER and templates work; PDF tables and SharePoint or mail sources do not.', 'Teks, Excel, XER dan templat berfungsi; tabel PDF serta sumber SharePoint atau email belum.', 'test:pl7-pdf'),
  ex('generate-confirm', 'gen', 'GEN-002', 'Confirm scope, phasing and constraints before generating', 'Konfirmasi lingkup, fase dan kendala sebelum membuat', T('agent'), [V + 'ScheduleBuilder.jsx', A + 'scheduleBuilder.js']),
  ex('generate-proposal', 'gen', 'GEN-003', 'A generated schedule is a proposal, applied on Accept', 'Jadwal hasil buat berupa usulan, diterapkan saat Terima', T('agent'), [A + 'agent.js', A + 'agentCards.js'], 'test:agent-apply'),
  ex('generate-compare-source', 'gen', 'GEN-004', 'Compare CPM dates with the dates in the source', 'Bandingkan tanggal CPM dengan tanggal di sumber', T('agent'), [L + 'genSource.js'], 'test:logic-gen'),
  ex('generate-constraint-aware', 'gen', 'GEN-005', 'Constraint-aware builds', 'Pembuatan yang sadar kendala', T('agent'), [L + 'generate.js', 'src/analysis/logic/generate.js'], 'test:logic-gen'),
  ex('generate-templates', 'gen', 'GEN-006', 'Fill a corporate template from project parameters', 'Isi templat korporat dari parameter proyek', T('agent'), [L + 'templateLib.js', V + 'TemplatePicker.jsx']),
  ex('generate-source-ref', 'gen', 'GEN-007', 'Generated activities carry a source reference', 'Aktivitas hasil buat membawa rujukan sumber', T('agent'), [L + 'genSource.js', A + 'sources.js']),

  // ---- Gantt, grid, time-location
  ex('grid-gantt', 'gantt', 'GNT-001', 'Grid and Gantt in one scroll with a WBS tree', 'Tabel dan Gantt dalam satu gulir dengan pohon WBS', T('gantt'), [V + 'GanttTab.jsx', G + 'rowWindow.js'], 'test:gantt-parity'),
  ex('column-menu', 'gantt', 'GNT-002', 'Column menu: sort, filter, hide', 'Menu kolom: urut, saring, sembunyikan', T('gantt'), [V + 'GanttColChooser.jsx', L + 'colChooser.js', L + 'rowSort.js']),
  ex('inline-edit', 'gantt', 'GNT-003', 'Inline edit of duration, dates and name', 'Ubah langsung durasi, tanggal dan nama', T('gantt'), [L + 'ganttEdit.js', 'src/state/ganttEdit.js']),
  ex('change-column', 'gantt', 'GNT-004', 'Change column and marks on changed rows', 'Kolom perubahan dan tanda pada baris yang berubah', T('gantt'), [L + 'compare.js', G + 'progress.js']),
  ex('ghost-bars', 'gantt', 'GNT-006', 'Ghost bars for the baseline position', 'Batang bayangan untuk posisi baseline', T('gantt'), [G + 'layers.js'], 'test:gantt-layers'),
  ex('links-milestones', 'gantt', 'GNT-007', 'Milestones, data date line and driving links', 'Milestone, garis tanggal data dan tautan penggerak', T('gantt'), [G + 'linkPath.js', G + 'colors.js'], 'test:gantt-parity'),
  ex('critical-highlight', 'gantt', 'GNT-010', 'Critical path highlighting on the longest path', 'Penyorotan jalur kritis pada jalur terpanjang', T('gantt'), [V + 'GanttCrit.jsx', L + 'critThreshold.js']),
  ex('zoom-pan', 'gantt', 'GNT-011', 'Zoom, fit and pan', 'Zoom, pas dan geser', T('gantt'), [G + 'timescale.js'], 'test:gantt-parity'),
  ex('kpi-cards', 'gantt', 'GNT-012', 'KPI cards that update after each reschedule', 'Kartu KPI yang diperbarui setelah setiap penjadwalan ulang', T('gantt'), [V + 'KpiStrip.jsx', L + 'indicators.js']),
  ex('detail-tabs', 'gantt', 'GNT-013', 'Detail tabs: status, resources, predecessors, trace logic', 'Tab detail: status, sumber daya, pendahulu, jejak logika', T('gantt'), [L + 'inspectorDetail.js', L + 'inspector.js']),
  ex('search-views', 'gantt', 'GNT-014', 'Search and left views: activities, resources, WBS, codes', 'Pencarian dan tampilan kiri: aktivitas, sumber daya, WBS, kode', T('gantt'), [L + 'navFilters.js', L + 'navTree.js']),
  ex('critical-compare', 'gantt', 'GNT-016', 'Critical path comparison of two schedules', 'Perbandingan jalur kritis dua jadwal', W('F36'), [L + 'compare.js', L + 'sideBySide.js']),
  ex('fragnet-ghosts', 'gantt', 'GNT-020', 'Inserted fragnets with ghost bars and shift marks', 'Fragnet yang disisipkan dengan batang bayangan dan tanda geser', W('F48'), [L + 'fragnets.js', L + 'finishShift.js']),
  ex('time-location', 'gantt', 'TLC-001', 'Time-location chart on live CPM dates', 'Bagan waktu-lokasi pada tanggal CPM langsung', W('F72'), [L + 'lob.js', 'src/analysis/tlchart/derive.js'], 'test:pl2-wire'),
  ex('time-location-ai', 'gantt', 'TLC-004', 'Make a time-location chart from codes, names or UDFs', 'Buat bagan waktu-lokasi dari kode, nama atau UDF', W('F72'), [L + 'lobAi.js', 'src/analysis/tlchart/derive.js']),
  pa('time-location-editor', 'gantt', 'TLC-006', 'Chart editor: drag to edit, add decoupled activities', 'Editor bagan: seret untuk ubah, tambah aktivitas terlepas', W('F72'), [L + 'lobEdit.js'],
    'Locations and write-back are editable in tables; drag editing on the chart is not built.', 'Lokasi dan tulis-balik dapat diubah di tabel; penyuntingan seret pada bagan belum dibuat.'),
  ex('chart-export', 'gantt', 'TLC-010', 'Download the chart and embed it in reports', 'Unduh bagan dan sematkan dalam laporan', W('F72'), [G + 'svgExport.js', 'src/analysis/reports/charts.js']),
  mi('compare-overlay', 'gantt', 'REC-034', 'Overlay two scenarios on one timeline', 'Tumpuk dua skenario pada satu garis waktu', 'M', 2, 'Reviewers compare scenarios by flipping between them; no source shows the overlay, so it needs a design first.', 'Peninjau membandingkan skenario dengan berpindah-pindah; belum ada sumber untuk tampilan tumpuk, jadi perlu desain dulu.'),

  // ---- AI assistant
  ex('chat-panel', 'agent', 'AST-001', 'Agent panel with threads and examples from the open schedule', 'Panel agen dengan utas dan contoh dari jadwal yang terbuka', T('agent'), [V + 'AgentTab.jsx', A + 'sessions.js'], 'test:agent-sessions'),
  ex('mention-picker', 'agent', 'AST-002', '# picker for activities, WBS and codes', 'Pemilih # untuk aktivitas, WBS dan kode', T('agent'), [V + 'MentionInput.jsx', A + 'mentions.js'], 'test:agent'),
  ex('step-trace', 'agent', 'AST-003', 'Live step trace with run time', 'Jejak langkah langsung dengan waktu proses', T('agent'), [A + 'steps.js', V + 'AgentBits.jsx'], 'test:agent'),
  ex('edit-proposals', 'agent', 'AST-004', 'Edits come back as a proposal with Accept and Reject', 'Perubahan kembali sebagai usulan dengan Terima dan Tolak', T('agent'), [A + 'agent.js', A + 'agentCards.js'], 'test:agent-apply'),
  ex('before-after', 'agent', 'AST-006', 'Before and after tables in the reply', 'Tabel sebelum dan sesudah dalam jawaban', T('agent'), [A + 'agentCards.js', A + 'insights.js']),
  ex('project-summary', 'agent', 'AST-007', 'AI project summary that agents read', 'Ringkasan proyek AI yang dibaca agen', T('agent'), [A + 'projectSummary.js']),
  ex('question-cards', 'agent', 'AST-009', 'Structured question cards with a recommended option', 'Kartu pertanyaan terstruktur dengan opsi yang disarankan', T('agent'), [A + 'agentCards.js']),
  ex('key-outputs', 'agent', 'AST-010', 'Key outputs list with Open and Download', 'Daftar keluaran utama dengan Buka dan Unduh', T('agent'), [A + 'keyOutputs.js']),
  ex('asks-not-invents', 'agent', 'AST-013', 'The agent asks instead of inventing data', 'Agen bertanya, bukan mengarang data', T('agent'), [A + 'intents.js', A + 'wording.js'], 'test:agent'),
  ex('answer-sources', 'agent', 'NFR-011', 'Source chip on every answer', 'Chip sumber pada setiap jawaban', T('agent'), [A + 'sources.js', A + 'kbChat.js'], 'test:agent'),
  ex('agent-modes', 'agent', 'AGT-003', 'Ask, Plan and Agent modes with tool tiers', 'Mode Tanya, Rencana dan Agen dengan tingkat alat', T('agent'), [A + 'tiers.js', A + 'autoApply.js'], 'test:agent-apply'),
  ex('number-links', 'agent', 'AGT-010', 'Every number links to the engine value', 'Setiap angka tertaut ke nilai mesin', T('agent'), [A + 'sources.js', A + 'analysisLive.js']),
  ex('crew-edits', 'agent', 'BLK-001', 'Crew edits from chat through the same Accept path', 'Ubah regu dari obrolan lewat jalur Terima yang sama', T('agent'), [A + 'agent.js', L + 'crews.js'], 'test:agent-crew'),
  pa('routine-triggers', 'agent', 'ENG-004', 'Start a stage by button, chat or an event', 'Mulai tahap lewat tombol, obrolan atau peristiwa', W('F86'), [L + 'routines.js', 'src/analysis/progress/pulls.js'],
    'Buttons and chat start every stage; no host fires email-in, schedule-update or cadence triggers.', 'Tombol dan obrolan memulai semua tahap; belum ada host yang memicu email masuk, pembaruan jadwal atau jadwal berkala.'),
  mi('reply-crosscheck', 'agent', 'G6.2', 'Cross-check numbers in a model reply against the engine', 'Periksa silang angka dalam jawaban model terhadap mesin', 'M', 2, 'A model can state a date in prose that the engine never produced; buyers ask how that is caught.', 'Model bisa menyebut tanggal dalam teks yang tidak pernah dihasilkan mesin; pembeli bertanya bagaimana itu ditangkap.'),
  mi('chat-edit-pools', 'agent', 'G1.3', 'Chat edits for skill pools, teams and periods', 'Ubah kumpulan keahlian, tim dan periode lewat obrolan', 'M', 1, 'Crew edits work from chat; pools, teams and resource periods still need the window.', 'Ubah regu sudah bisa lewat obrolan; kumpulan keahlian, tim dan periode sumber daya masih lewat jendela.'),

  // ---- scenarios, what-ifs, comparison
  ex('target-resolution', 'scn', 'BLK-001', 'Bulk edit by name, WBS, code or # chip with match counts', 'Ubah massal menurut nama, WBS, kode atau chip # dengan jumlah cocok', T('agent'), [A + 'agent.js', L + 'bulkEdit.js'], 'test:agent'),
  ex('insert-between', 'scn', 'BLK-004', 'Insert between A and B and rewire the logic', 'Sisipkan di antara A dan B dan sambung ulang logika', T('agent'), [A + 'agent.js', L + 'links.js'], 'test:agent'),
  ex('what-if-scenario', 'scn', 'BLK-005', 'A what-if creates its own scenario', 'What-if membuat skenarionya sendiri', W('F80'), [L + 'chatWire.js', L + 'generative.js'], 'test:generative'),
  ex('one-undo', 'scn', 'BLK-007', 'Every bulk edit is one transaction with one undo', 'Setiap ubah massal satu transaksi dengan satu urung', W('F31'), [L + 'undoHistory.js', L + 'history.js'], 'test:save-undo'),
  ex('many-scenarios', 'scn', 'SCN-001', 'Any number of scenarios with a comparison table', 'Skenario tanpa batas dengan tabel perbandingan', W('F80'), [L + 'scenarioStore.js', L + 'scenarioOps.js'], 'test:scenarios'),
  ex('review-edits', 'scn', 'SCN-004', 'Review every change in a scenario against its parent', 'Tinjau setiap perubahan skenario terhadap induknya', W('F80'), [L + 'scenarioOps.js', L + 'scenarioPlan.js']),
  ex('scenario-merge', 'scn', 'SCN-005', 'Merge a chosen scenario back into the parent', 'Gabungkan skenario terpilih kembali ke induk', W('F80'), [L + 'scenarioOps.js']),
  ex('compare-schedules', 'scn', 'CMP-001', 'Compare two schedules: date shifts, critical path, KPIs', 'Bandingkan dua jadwal: pergeseran tanggal, jalur kritis, KPI', W('F36'), [L + 'compare.js', L + 'sideBySide.js']),
  ex('change-checks', 'scn', 'CMP-002', 'Change checks between versions', 'Pemeriksaan perubahan antar versi', W('F84'), ['src/analysis/forensics/diff.js', L + 'versions.js']),
  ex('generative-what-ifs', 'scn', 'GEN-010', 'Generative what-ifs: add a crew, resequence, swap, weather', 'What-if generatif: tambah regu, urut ulang, tukar, cuaca', W('F80'), [L + 'generative.js', L + 'generate.js'], 'test:generative'),
  ad('scenario-rank', 'scn', 'Rank scenarios on finish and cost with weights', 'Peringkat skenario menurut selesai dan biaya dengan bobot', W('F80'), [L + 'scenarioRank.js', L + 'planlabRunners.js']),

  // ---- optimisation, drag, cost of time
  pa('optimize-menu', 'opt', 'OPT-001', 'Optimize with a runtime budget in normal and strict modes', 'Optimasi dengan batas waktu dalam mode normal dan ketat', T('gantt'), [L + 'optRun.js', L + 'optAsync.js'],
    'Runtime budget, live progress and cancel exist; there is no normal / strict switch.', 'Batas waktu, kemajuan langsung dan batal ada; belum ada sakelar normal / ketat.', 'test:pl2-optim'),
  ex('optimize-progress', 'opt', 'OPT-002', 'Live progress with the best objective so far', 'Kemajuan langsung dengan nilai objektif terbaik sejauh ini', T('gantt'), [L + 'optAsync.js', L + 'optOverlay.js'], 'test:pl2-optim'),
  ex('default-objective', 'opt', 'OPT-003', 'Default objective: minimum makespan within logic, calendars, limits', 'Objektif bawaan: durasi proyek minimum dalam logika, kalender, batas', T('gantt'), ['src/analysis/optimize/objective.js', 'src/engine/arcl.js'], 'test:objective'),
  pa('objective-builder', 'opt', 'OPT-004', 'Objective builder: weighted terms and milestone curves', 'Pembuat objektif: suku berbobot dan kurva milestone', W('F90'), ['src/analysis/optimize/objective.js'],
    'Weighted terms (finish, cost, idle, peak, late, mobilisation) run from the PlanLab tab and chat; a full builder screen with milestone curves is not built.', 'Suku berbobot (selesai, biaya, menganggur, puncak, terlambat, mobilisasi) berjalan dari tab PlanLab dan obrolan; layar pembuat lengkap dengan kurva milestone belum ada.', 'test:objective'),
  ex('optimizer-levers', 'opt', 'OPT-005', 'Decision levers per schedule', 'Tuas keputusan per jadwal', T('gantt'), [L + 'optSoft.js', L + 'generate.js']),
  ex('spatial-exclusion', 'opt', 'OPT-006', 'Spatial exclusion and equipment counts beyond P6', 'Pengecualian spasial dan jumlah alat di luar P6', T('gantt'), ['src/engine/arcl.js', L + 'rscSearch.js'], 'test:arcl'),
  ex('optimize-scenario', 'opt', 'OPT-007', 'An optimisation lands as a scenario with a cost table', 'Optimasi menjadi skenario dengan tabel biaya', W('F80'), [L + 'optRun.js', L + 'optOverlay.js']),
  ex('soft-logic', 'opt', 'OPT-008', 'Optimised order written as tagged soft logic', 'Urutan hasil optimasi ditulis sebagai logika lunak bertanda', T('gantt'), [L + 'optSoft.js'], 'test:pl2-optim'),
  ex('optimize-from-chat', 'opt', 'OPT-010', 'Start an optimisation from chat with caveats', 'Mulai optimasi dari obrolan dengan catatan', T('agent'), [L + 'chatWire.js', A + 'intents.js']),
  ex('drag-table', 'opt', 'DRG-001', 'Drag for every activity and lag, with a reason', 'Drag untuk setiap aktivitas dan jeda, dengan alasan', T('drag'), [V + 'DragLabTab.jsx', 'src/state/dragLab.js'], 'test:engine'),
  pa('public-drag-tool', 'opt', 'DRG-004', 'Public in-browser drag tool, no upload', 'Alat drag publik di peramban, tanpa unggah', T('drag'), [L + 'publicDrag.js'],
    'The tool and its no-upload text are built; it is not yet published as a public page.', 'Alat dan teks tanpa unggah sudah dibuat; belum diterbitkan sebagai halaman publik.'),
  ex('accel-crash', 'opt', 'ALR-004', 'Crash and acceleration cost curves', 'Kurva biaya percepatan dan crash', T('timecost'), ['src/analysis/timecost/accel.js', 'src/analysis/timecost/crash.js'], 'test:crash'),
  pa('engine-benchmark', 'opt', 'OPT-022', 'Engine benchmark against P6 and Spider on PSPLIB', 'Tolok ukur mesin terhadap P6 dan Spider pada PSPLIB', W('F41'), [L + 'levelBench.js', 'scripts/bench-optim.mjs'],
    'PSPLIB j30 / j60 / j120 are measured; the head-to-head on the three challenge XERs needs files that are not here.', 'PSPLIB j30 / j60 / j120 terukur; adu langsung pada tiga XER tantangan butuh berkas yang belum ada.', 'test:bench-psplib'),
  ad('decision-delay', 'opt', 'Decision delay: how long a decision can wait and what waiting costs', 'Penundaan keputusan: berapa lama keputusan boleh ditunda dan biayanya', T('gantt'), [L + 'decisionDelay.js', L + 'planlabRunners.js']),
  ad('shift-advisor', 'opt', 'Shift advisor: where a second shift pays', 'Penasihat shift: di mana shift kedua menguntungkan', T('timecost'), [L + 'shiftAdvisor.js', L + 'planlabRunners.js']),
  ad('mobilisation-cost', 'opt', 'Mobilisation cost in the objective: fewer crew start-ups', 'Biaya mobilisasi dalam objektif: lebih sedikit awal regu', W('F18'), ['src/analysis/optimize/objective.js', L + 'planlabRunners.js']),
  ad('alice-ranked', 'opt', 'ALICE ranked objectives with a run time', 'Objektif berperingkat ALICE dengan batas waktu', W('F90'), ['src/analysis/optimize/objective.js', L + 'planlabRunners.js']),
  ad('alice-crews', 'opt', 'Fewest crews per type that keep a finish (trickle down)', 'Regu paling sedikit per jenis yang menjaga selesai', W('F90'), ['src/analysis/alice/crews.js', L + 'planlabRunners.js']),
  ad('alice-cost', 'opt', 'Direct and idle cost with utilization per crew, equipment, crane', 'Biaya langsung dan menganggur dengan utilisasi per regu, alat, derek', W('F90'), ['src/analysis/alice/costReport.js', L + 'planlabRunners.js']),
  ad('alice-adjacency', 'opt', 'Adjacency groups: work fronts open from starting points', 'Grup kedekatan: front kerja dibuka dari titik awal', W('F90'), ['src/analysis/alice/adjacency.js', L + 'planlabRunners.js']),
  ad('alice-materials', 'opt', 'Reusable material stock and consumables', 'Stok material pakai ulang dan habis pakai', W('F90'), ['src/analysis/alice/materials.js', L + 'planlabRunners.js']),
  ad('alice-continuity', 'opt', 'Operation continuity: too long for one working day', 'Kontinuitas operasi: terlalu panjang untuk satu hari kerja', W('F90'), ['src/analysis/alice/operations.js', L + 'planlabRunners.js']),

  // ---- skills and automation
  ex('skills-wiki', 'skills', 'SKL-001', 'Skills as wiki pages with config and trigger', 'Skill sebagai halaman wiki dengan konfigurasi dan pemicu', W('F86'), [L + 'skills.js', L + 'wiki.js'], 'test:pl-skills'),
  ex('skill-sandbox', 'skills', 'SKL-002', 'Skill code in a sandbox with a wall-clock budget', 'Kode skill dalam kotak pasir dengan batas waktu', W('F86'), [L + 'skillSandbox.js', '../server/sandbox.mjs'], 'test:sandbox'),
  ex('skill-engines', 'skills', 'SKL-003', 'Prebuilt engines skills can import', 'Mesin siap pakai yang dapat diimpor skill', W('F86'), [L + 'skillEngines.js'], 'test:pl-skills'),
  ex('skill-share', 'skills', 'SKL-011', 'Skills shared across projects, versioned, runs logged', 'Skill dibagikan antarproyek, berversi, proses tercatat', W('F86'), [L + 'skills.js', L + 'routines.js']),
  ex('script-library', 'skills', 'ADM-011', 'Hosted re-runnable workflows with a re-run button', 'Alur kerja terhosting yang dapat diulang dengan tombol ulang', W('F71'), [L + 'scriptLib.js', L + 'hostedApi.js']),
  ex('research-loop', 'skills', 'AGT-020', 'Overnight research loop with an experiment ledger', 'Putaran riset semalam dengan buku percobaan', W('F86'), [L + 'researchLoop.js'], 'test:autoresearch'),
  pa('scheduled-pulls', 'skills', 'ADM-001', 'Scheduled progress pulls from P6, OPC, SharePoint, CSV', 'Tarik progres terjadwal dari P6, OPC, SharePoint, CSV', W('F86'), ['src/analysis/progress/pulls.js'],
    'Pull rules and a manual run exist; nothing fires them on a cadence.', 'Aturan tarik dan proses manual ada; belum ada yang menjalankannya secara berkala.'),

  // ---- alerts and recommendations
  ex('alert-metrics', 'alerts', 'ALR-001', 'Cost, days and start change stored per alert and recommendation', 'Biaya, hari dan perubahan mulai disimpan per peringatan dan rekomendasi', W('F76'), ['src/alerts/metrics.js', 'src/alerts/store.js'], 'test:alerts'),
  ex('alert-composer', 'alerts', 'ALR-011', 'Describe an alert in words and get a disruption spec', 'Jelaskan peringatan dengan kata dan dapatkan spesifikasi gangguan', W('F76'), ['src/alerts/disruption.js', 'src/alerts/store.js'], 'test:alerts'),
  ex('alert-rules', 'alerts', 'ALR-015', 'Rule alerts with thresholds and routing', 'Peringatan aturan dengan ambang dan pengarahan', W('F76'), ['src/alerts/rules.js'], 'test:alerts'),
  pa('inbound-email', 'alerts', 'INT-002', 'Inbound email address that becomes alerts', 'Alamat email masuk yang menjadi peringatan', W('F76'), ['src/alerts/inbound.js', '../server/inboundAlert.mjs'],
    'Parsing and the injection defence are tested; a live mailbox needs a mail host.', 'Penguraian dan pertahanan injeksi teruji; kotak surat langsung butuh host email.', 'test:inbound-alert'),
  pa('alert-delivery', 'alerts', 'ALR-017', 'Delivery in-app, by email, Slack and Teams', 'Pengiriman dalam aplikasi, email, Slack dan Teams', W('F76'), ['src/alerts/notify.js'],
    'In-app and email notices exist; Slack and Teams are not connected.', 'Pemberitahuan dalam aplikasi dan email ada; Slack dan Teams belum terhubung.'),
  ex('alert-ack', 'alerts', 'ALR-018', 'Acknowledgement tracking and alert history', 'Pelacakan pengakuan dan riwayat peringatan', W('F76'), ['src/alerts/store.js', 'src/workspace/windows/F76Timeline.jsx']),
  ex('recommendations', 'alerts', 'REC-001', 'Candidate recovery scenarios ranked per criterion', 'Skenario pemulihan kandidat diperingkat per kriteria', W('F76'), ['src/alerts/recommend.js', 'src/alerts/chart.js'], 'test:alerts'),
  ex('recommendation-accept', 'alerts', 'REC-032', 'Accept a recommendation as one undoable change', 'Terima rekomendasi sebagai satu perubahan yang bisa diurung', W('F76'), ['src/alerts/recommend.js', 'src/alerts/overlay.js']),

  // ---- risk and QSRA
  ex('risk-register', 'risk', 'RSK-001', 'Risk register with assignment to activities', 'Register risiko dengan penugasan ke aktivitas', T('risk'), [R + 'register.js', R + 'sample.js'], 'test:risks'),
  ex('register-from-docs', 'risk', 'RSK-002', 'Risks drafted from documents with sources', 'Risiko disusun dari dokumen dengan sumber', T('risk'), [A + 'docRisks.js'], 'test:agent'),
  ex('monte-carlo', 'risk', 'QSR-001', 'Monte Carlo on full CPM with P-dates and chance of a target', 'Monte Carlo pada CPM penuh dengan tanggal P dan peluang target', T('risk'), [R + 'mc.js', R + 'mcPool.js'], 'test:montecarlo'),
  ex('removal-influence', 'risk', 'QSR-006', 'Removal influence per risk and group', 'Pengaruh penghapusan per risiko dan kelompok', T('risk'), [R + 'sensitivity.js', R + 'qsra.js'], 'test:risks'),
  ex('tail-shape', 'risk', 'QSR-010', 'Tail analysis and shape detection', 'Analisis ekor dan deteksi bentuk', T('risk'), [R + 'uncertainty.js', R + 'qsra.js']),
  ex('qsra-run-store', 'risk', 'QSR-014', 'Every run stored with inputs for comparison', 'Setiap proses tersimpan dengan masukan untuk perbandingan', T('risk'), [R + 'runState.js', R + 'fingerprint.js']),
  ex('risk-correlation', 'risk', 'QSR-015', 'Risk correlation (PlanLab promises it later)', 'Korelasi risiko (PlanLab menjanjikannya nanti)', T('risk'), [R + 'correlate.js'], 'test:risk-correlation'),
  ex('cost-risk', 'risk', 'RSK-004', 'Cost loading so QSRA reports cost exposure', 'Pembebanan biaya agar QSRA melaporkan eksposur biaya', T('risk'), [R + 'exposure.js'], 'test:costrisk'),

  // ---- assurance and time impact
  ex('dcma-checks', 'assure', 'HCK-001', 'DCMA 14-point checks with drill-down', 'Pemeriksaan DCMA 14 poin dengan telusur', T('assurance'), ['src/analysis/quality/dcma14.js', V + 'DcmaDrill.jsx'], 'test:analysis'),
  ex('custom-checks', 'assure', 'HCK-003', 'Custom checks per tenant', 'Pemeriksaan khusus per tenant', T('assurance'), ['src/analysis/quality/customChecks.js']),
  ex('progress-checks', 'assure', 'HCK-004', 'Progress and change checks against the baseline', 'Pemeriksaan progres dan perubahan terhadap baseline', T('assurance'), ['src/analysis/quality/trend.js', 'src/analysis/quality/schedule.js']),
  pa('agentic-review', 'assure', 'HCK-006', 'Agent explains each flag and proposes fixes', 'Agen menjelaskan tiap temuan dan mengusulkan perbaikan', T('assurance'), [A + 'dcma.js', V + 'LogicRepair.jsx'],
    'Flags carry a fix proposal for logic issues; there is no per-flag expected-versus-real explanation.', 'Temuan membawa usulan perbaikan untuk masalah logika; belum ada penjelasan per temuan antara wajar dan masalah nyata.'),
  pa('assurance-report', 'assure', 'HCK-007', 'Assurance report as PDF or DOCX from a tenant template', 'Laporan jaminan mutu PDF atau DOCX dari templat tenant', T('assurance'), ['src/analysis/quality/xlsx.js', L + 'reportFormats.js'],
    'Markdown, Excel and PDF export exist; DOCX from a tenant template does not.', 'Ekspor Markdown, Excel dan PDF ada; DOCX dari templat tenant belum.'),
  ex('tia', 'assure', 'TIA-003', 'Time impact: fragnet into a clone at the event date', 'Dampak waktu: fragnet ke klon pada tanggal peristiwa', T('forensics'), ['src/analysis/forensics/tia.js', 'src/analysis/forensics/windows.js'], 'test:tia'),
  ex('eot', 'assure', 'TIA-005', 'Extension-of-time figure with method and assumptions', 'Angka perpanjangan waktu dengan metode dan asumsi', T('forensics'), ['src/analysis/forensics/eot.js'], 'test:tia'),
  ex('tia-recovery', 'assure', 'TIA-006', 'Recovery: where time can be won back', 'Pemulihan: di mana waktu dapat direbut kembali', T('forensics'), ['src/analysis/forensics/recovery.js']),
  ex('tia-pack', 'assure', 'TIA-007', 'Narrative and exhibits exported as a TIA pack', 'Narasi dan lampiran diekspor sebagai paket TIA', T('forensics'), ['src/analysis/forensics/print.js', 'src/analysis/forensics/xlsx.js']),

  // ---- progress and reporting
  ex('progress-parser', 'progress', 'PRG-001', 'Progress from pasted tables, Excel or free text', 'Progres dari tabel tempel, Excel atau teks bebas', W('F67'), ['src/analysis/progress/status.js', A + 'progressAttach.js'], 'test:progress'),
  ex('statusing-modes', 'progress', 'PRG-003', 'Statusing modes Full, Auto and Partial with per-activity dates', 'Mode status Penuh, Otomatis dan Parsial dengan tanggal per aktivitas', W('F67'), ['src/analysis/progress/status.js'], 'test:progress'),
  ex('status-conflicts', 'progress', 'PRG-005', 'Conflicting rows refused and listed, never overwritten', 'Baris bertentangan ditolak dan didaftar, tidak ditimpa', W('F67'), ['src/analysis/progress/status.js', L + 'measure.js'], 'test:progress'),
  ex('status-preview-undo', 'progress', 'PRG-006', 'Preview as a diff, commit as one undoable step', 'Pratinjau sebagai selisih, simpan sebagai satu langkah yang bisa diurung', W('F67'), ['src/analysis/progress/status.js', L + 'undoHistory.js']),
  ex('report-templates', 'progress', 'RPT-001', 'Report templates per audience', 'Templat laporan per audiens', T('reports'), [L + 'reportTemplates.js', 'src/analysis/reports/audience.js'], 'test:reports'),
  ex('report-visuals', 'progress', 'RPT-003', 'Visuals embedded from live views', 'Visual disematkan dari tampilan langsung', T('reports'), ['src/analysis/reports/charts.js', 'src/analysis/reports/pack.js']),
  pa('report-distribution', 'progress', 'RPT-004', 'Review, approve and distribute on a cadence', 'Tinjau, setujui dan distribusikan secara berkala', T('reports'), ['src/analysis/reports/distribution.js'],
    'Download and share links exist; email, Slack, Teams and SharePoint delivery on a cadence do not.', 'Unduh dan tautan bagikan ada; pengiriman email, Slack, Teams dan SharePoint berkala belum.'),
  ex('report-export', 'progress', 'RPT-005', 'Export PDF and DOCX', 'Ekspor PDF dan DOCX', T('reports'), [L + 'reportFormats.js', '../server/pdf.mjs'], 'test:reports'),
  ad('reporting-age', 'progress', 'Reporting age: how old the status data is and what has no report', 'Usia pelaporan: seberapa tua data status dan apa yang belum dilaporkan', W('F54'), [L + 'reportingAge.js', L + 'planlabRunners.js']),

  // ---- knowledge base
  ex('wiki', 'kb', 'KB-001', 'Workspace wiki with pages, history and agent instructions', 'Wiki ruang kerja dengan halaman, riwayat dan instruksi agen', W('F87'), [L + 'wiki.js'], 'test:ws-c10'),
  pa('kb-ingest', 'kb', 'KB-002', 'Ingest documents into cited facts', 'Serap dokumen menjadi fakta bersitasi', W('F87'), [A + 'knowledge/info.js', L + 'docSheets.js'],
    'Label: value lines and sheets are ingested; PDF, SharePoint and mail are not.', 'Baris Label: nilai dan lembar terserap; PDF, SharePoint dan email belum.'),
  ex('kb-conflicts', 'kb', 'KB-003', 'Keep conflicting versions and ask which one holds', 'Simpan versi yang bertentangan dan tanya mana yang berlaku', W('F87'), [A + 'kbChat.js', L + 'wiki.js']),
  ex('errata', 'kb', 'KB-004', 'Errata index searchable by the wrong string', 'Indeks erata yang dapat dicari lewat teks yang salah', W('F87'), [L + 'wiki.js']),
  ex('spec-links', 'kb', 'KB-006', 'Link specifications to activities', 'Tautkan spesifikasi ke aktivitas', W('F87'), [L + 'wiki.js', L + 'docTabs.js']),
  mi('kb-pdf-ingest', 'kb', 'GEN-001', 'Knowledge-base ingest from PDF, SharePoint and mail', 'Serap basis pengetahuan dari PDF, SharePoint dan email', 'L', 2, 'Method statements and minutes live in PDFs and mail; today they must be retyped as Label: value lines.', 'Pernyataan metode dan notulen ada di PDF dan email; kini harus diketik ulang sebagai baris Label: nilai.'),

  // ---- collaboration and audit
  pa('realtime-editing', 'collab', 'COL-001', 'Real-time multi-user editing with presence and conflicts', 'Penyuntingan multi-pengguna waktu nyata dengan kehadiran dan konflik', W('F74'), ['../server/collab.mjs', L + 'collab.js'],
    'Presence, heartbeat and a three-way merge with listed conflicts work; there are no live cursors.', 'Kehadiran, detak dan penggabungan tiga arah dengan daftar konflik berfungsi; belum ada kursor langsung.', 'test:server-collab'),
  pa('roles', 'collab', 'COL-002', 'Roles viewer, editor and approver by project, package or group', 'Peran penampil, penyunting dan penyetuju per proyek, paket atau kelompok', W('F74'), [L + 'access.js', L + 'approve.js'],
    'Client-side roles and grants work; a server-side approver role needs a migration.', 'Peran dan hak di sisi klien berfungsi; peran penyetuju di server butuh migrasi.', 'test:roles'),
  ex('change-history', 'collab', 'COL-003', 'Change history with user, time and source', 'Riwayat perubahan dengan pengguna, waktu dan sumber', W('F31'), [L + 'history.js', 'src/projects/auditLog.js'], 'test:server-audit'),
  ex('access-requests', 'collab', 'COL-004', 'Access request workflow', 'Alur permintaan akses', W('F74'), [L + 'access.js', L + 'collab.js']),
  ex('share-publish', 'collab', 'COL-005', 'Read-only publish page, offline ZIP and shareable bookmarks', 'Halaman terbit hanya-baca, ZIP luring dan bookmark yang dapat dibagikan', W('F65'), [L + 'publish.js', 'src/io/offlineHtml.js']),
  ex('comments', 'collab', 'COL-006', 'Comments and @mentions on activities', 'Komentar dan @sebutan pada aktivitas', W('F74'), [L + 'collab.js', '../server/collab.mjs']),
  ex('audit-log', 'collab', 'SEC-003', 'Append-only audit of every user, agent and system action', 'Audit tambah-saja untuk setiap tindakan pengguna, agen dan sistem', W('F74'), ['../server/audit.mjs', 'src/views/AuditLogView.jsx'], 'test:server-audit'),
  mi('rationale-field', 'collab', 'G7.1', 'Optional rationale on each accepted change', 'Alasan opsional pada setiap perubahan yang diterima', 'S', 3, 'Auditors ask why a change was made; today the proposal text says what, not the planner\'s reason.', 'Auditor bertanya mengapa perubahan dibuat; kini teks usulan menjelaskan apa, bukan alasan perencana.'),
  mi('hash-chained-audit', 'collab', 'G7.2', 'Signed, hash-chained audit export', 'Ekspor audit bertanda tangan dan berantai hash', 'M', 2, 'A plain download proves nothing if the file is edited; a chained log can be checked.', 'Unduhan biasa tidak membuktikan apa pun jika berkas diubah; log berantai dapat diperiksa.'),
  mi('client-link', 'collab', 'G8.1', 'Sign-in-free client link with a comment thread', 'Tautan klien tanpa masuk dengan utas komentar', 'M', 3, 'Clients review without an account; published pages are static snapshots with no way to reply.', 'Klien meninjau tanpa akun; halaman terbit berupa tangkapan statis tanpa cara membalas.'),

  // ---- engine and scale
  ex('cpm-calendars', 'engine', 'ENG-010', 'Forward and backward pass with all link types, lags, constraints, calendars', 'Maju dan mundur dengan semua jenis tautan, jeda, kendala, kalender', T('gantt'), ['src/engine/engine.js', 'src/analysis/parity/timeCpm.js'], 'test:engine'),
  ex('worker-parity', 'engine', 'ENG-012', 'The same results in a worker and as a service', 'Hasil yang sama di worker dan sebagai layanan', T('gantt'), [L + 'engineJob.js', '../server/engine.mjs'], 'test:pl5-worker'),
  pa('p6-parity', 'engine', 'ENG-013', 'P6-compatible dates on imported XERs', 'Tanggal setara P6 pada XER yang diimpor', W('F10'), ['src/analysis/parity/parity.js', 'src/analysis/parity/api.js'],
    'Most imported files match; in-progress late dates still differ on a few files.', 'Sebagian besar berkas impor cocok; tanggal terlambat untuk pekerjaan berjalan masih berbeda pada beberapa berkas.', 'test:parity'),
  ex('negative-drag', 'engine', 'ENG-015', 'Drag with negative values and calendar-induced drag', 'Drag dengan nilai negatif dan drag akibat kalender', T('drag'), ['src/analysis/parity/spiderDrag.js'], 'test:spider-golden'),
  ex('un-interruptible', 'engine', 'ENG-016', 'Un-interruptible activities across holidays', 'Aktivitas tak terputus melewati hari libur', W('F69'), [L + 'interruptions.js']),
  ex('loe-loading', 'engine', 'ENG-017', 'Resource-loaded level-of-effort activities', 'Aktivitas usaha berkelanjutan berbeban sumber daya', W('F14'), [L + 'loeLoading.js']),
  ex('airl-generator', 'engine', 'ENG-020', 'AIRL serial generator with simulated annealing and restarts', 'Generator serial AIRL dengan simulated annealing dan mulai ulang', T('sim'), ['src/engine/engine.js', 'src/engine/arcl.js'], 'test:arcl'),
  ex('spider-parity', 'engine', 'ENG-024', 'Spider Project parity on the minute CPM', 'Kesetaraan Spider Project pada CPM menit', W('F33'), ['src/analysis/parity/spiderRsc.js', 'src/analysis/parity/spiderFloats.js'], 'test:spider-golden'),
  ex('benchmark-gate', 'engine', 'OPT-021', 'Regression gate: a worse benchmark fails CI', 'Gerbang regresi: tolok ukur lebih buruk menggagalkan CI', W('F25'), ['scripts/bench-optim.mjs', L + 'perfMonitor.js'], 'test:perf-budget'),
  ex('anytime-cancel', 'engine', 'NFR-005', 'Optimisation is anytime; cancel returns the best so far', 'Optimasi bersifat kapan saja; batal mengembalikan yang terbaik', T('gantt'), [L + 'optAsync.js', L + 'engineJob.js']),
  pa('ui-never-blocks', 'engine', 'NFR-003', 'The page never blocks during CPM, optimisation or QSRA', 'Halaman tidak pernah macet saat CPM, optimasi atau QSRA', T('gantt'), [L + 'offPage.js', L + 'offPageJobs.js'],
    'Level, Optimise, Monte Carlo and Drag leave the page from 2,000 activities; Spider levelling and domain variants still run on it.', 'Level, Optimasi, Monte Carlo dan Drag keluar dari halaman mulai 2.000 aktivitas; perataan Spider dan varian domain masih berjalan di halaman.', 'test:pl6-worker'),
  mi('load-test', 'engine', 'G9.2', 'Measured multi-user load test', 'Uji beban multi-pengguna terukur', 'M', 2, 'Buyers ask how many people can edit at once; there is no measured answer.', 'Pembeli bertanya berapa orang dapat menyunting sekaligus; belum ada jawaban terukur.'),
  mi('server-portfolio', 'engine', 'G9.2', 'Server-side portfolio roll-up across thousands of projects', 'Rangkuman portofolio di server untuk ribuan proyek', 'L', 2, 'The portfolio reads member projects in the browser; a large estate needs the roll-up on the server.', 'Portofolio membaca proyek anggota di peramban; kumpulan besar butuh rangkuman di server.'),

  // ---- security and operations
  pa('sso', 'sec', 'SEC-002', 'Single sign-on (Entra ID, OIDC, SAML) and RBAC', 'Masuk tunggal (Entra ID, OIDC, SAML) dan RBAC', W('F74'), ['../server/sso.mjs'],
    'OIDC with PKCE, JWKS and a domain allow-list is tested; Entra ID has not been tried live and SAML is not built.', 'OIDC dengan PKCE, JWKS dan daftar domain teruji; Entra ID belum dicoba langsung dan SAML belum dibuat.', 'test:server-auth'),
  ex('tenant-isolation', 'sec', 'SEC-004', 'Tenant isolation, including the subdomain host', 'Isolasi tenant, termasuk host subdomain', W('F74'), ['../server/tenantHost.mjs', '../server/plans.mjs'], 'test:server-tenants'),
  ex('prompt-injection', 'sec', 'SEC-008', 'Prompt-injection defence for inbound mail', 'Pertahanan injeksi prompt untuk email masuk', W('F76'), ['../server/inboundAlert.mjs'], 'test:inbound-alert'),
  pa('agent-sandbox', 'sec', 'SEC-007', 'Agent sandbox with no egress and per-run limits', 'Kotak pasir agen tanpa egress dan batas per proses', W('F86'), ['../server/sandbox.mjs', '../deploy/docker-compose.sandbox.yml'],
    'Permission-limited process with an empty environment and a kill timer; the kernel-level egress block needs the container.', 'Proses berizin terbatas dengan lingkungan kosong dan pengatur waktu mati; blokir egress tingkat kernel butuh kontainer.', 'test:sandbox'),
  pa('encryption', 'sec', 'SEC-001', 'Encryption at rest (AES-256) and in transit (TLS 1.3)', 'Enkripsi saat disimpan (AES-256) dan saat dikirim (TLS 1.3)', W('F29'), ['../server/backupCrypt.mjs', '../deploy/docker-compose.tls13.yml'],
    'Backups are encrypted and TLS 1.3 is configured; at-rest encryption of the volume and database is not confirmed.', 'Cadangan terenkripsi dan TLS 1.3 dikonfigurasi; enkripsi volume dan basis data saat disimpan belum dipastikan.', 'test:server-backup'),
  pa('backup-pitr', 'sec', 'SEC-006', 'Backups with point-in-time recovery', 'Cadangan dengan pemulihan titik waktu', W('F29'), ['../deploy/docker-compose.pitr.yml', '../server/backup.mjs'],
    'Backups and a restore guide exist; the point-in-time recovery compose file is not proven on the VPS.', 'Cadangan dan panduan pemulihan ada; berkas compose pemulihan titik waktu belum terbukti di VPS.', 'test:server-backup'),
  mi('data-residency', 'sec', 'SEC-005', 'Region choice and data residency (EU, UK, US)', 'Pilihan wilayah dan residensi data (UE, Inggris, AS)', 'L', 2, 'Regulated clients ask where the data lives; there is one deployment region.', 'Klien teregulasi bertanya di mana data berada; hanya ada satu wilayah penyebaran.'),
  mi('certifications', 'sec', 'SEC-009', 'ISO 27001, Cyber Essentials Plus and SOC 2 readiness', 'Kesiapan ISO 27001, Cyber Essentials Plus dan SOC 2', 'L', 2, 'Large buyers need a certificate before they sign; this is audit work more than code.', 'Pembeli besar butuh sertifikat sebelum menandatangani; ini kerja audit lebih dari kode.'),
  mi('uptime-sla', 'sec', 'NFR-006', 'Uptime SLA, monitor and status page', 'SLA waktu aktif, pemantau dan halaman status', 'M', 2, 'No availability promise or public status page backs the SaaS.', 'Tidak ada janji ketersediaan atau halaman status publik untuk SaaS.'),
  mi('migration-playbook', 'sec', 'G10.2', 'P6 migration playbook, user manual and support route', 'Panduan migrasi P6, buku panduan pengguna dan jalur dukungan', 'M', 2, 'Implementation is scored on how a team moves off P6; the docs are engineering notes.', 'Implementasi dinilai dari cara tim pindah dari P6; dokumennya catatan rekayasa.'),
];

const COUNT_KEYS = ['existing', 'partial', 'missing', 'added'];
const EFFORT = 'SML';

export const counts = (rows) => {
  const c = { total: rows.length, existing: 0, partial: 0, missing: 0, added: 0 };
  for (const r of rows) c[r.status]++;
  return c;
};
export const filterRows = (rows, status) => (COUNT_KEYS.includes(status) ? rows.filter(r => r.status === status) : rows);
export const groupByArea = (rows) => AREAS.map(area => ({ area, rows: rows.filter(r => r.area === area) })).filter(g => g.rows.length);
export const backlog = (rows) => rows.filter(r => r.status === 'missing')
  .map((r, i) => ({ r, i })).sort((a, b) => b.r.value - a.r.value || EFFORT.indexOf(a.r.effort) - EFFORT.indexOf(b.r.effort) || a.i - b.i).map(x => x.r);
export const openTarget = (row) => row.where || null;
