export type XlHostMode = 'pane' | 'dialog' | 'sheet';

export type XlHostMenuTuple = readonly [
  cmd: string,
  en: string,
  idn: string,
  board: number,
  feature?: string,
  targetCmd?: string,
];

export interface XlHostCommandBase {
  id: string;
  label: readonly [string, string];
  icon: string;
  native?: boolean;
  feature?: string;
  cmd?: string;
  mode?: XlHostMode;
  board?: number;
  extends?: boolean;
  dd?: boolean;
  menu?: ReadonlyArray<XlHostMenuTuple>;
}

export interface XlHostGroup {
  id: string;
  label: readonly [string, string];
  cmds: ReadonlyArray<XlHostCommandBase>;
}

export interface XlHostTab {
  id: string;
  label: readonly [string, string];
  file?: boolean;
  addin?: boolean;
  groups: ReadonlyArray<XlHostGroup>;
}

export interface XlHostCommand extends XlHostCommandBase {
  tab: string;
  group: string;
}

const c = (
  id: string,
  en: string,
  idn: string,
  icon: string,
  feature: string,
  cmd: string,
  mode: XlHostMode,
  board: number,
  extra?: Partial<XlHostCommandBase>,
): XlHostCommandBase => ({ id, label: [en, idn], icon, feature, cmd, mode, board, ...extra });

const n = (id: string, en: string, idn: string, icon: string): XlHostCommandBase => ({
  id, label: [en, idn], icon, native: true,
});

const g = (id: string, en: string, idn: string, cmds: ReadonlyArray<XlHostCommandBase>): XlHostGroup => ({
  id, label: [en, idn], cmds,
});

const IC = {
  doc: 'M4 2h6l3 3v9H4zM6 8h5M6 11h3',
  grid: 'M2 3h12v10H2zM2 7h12M6 3v10',
  font: 'M4 13l4-10 4 10M5.5 9h5',
  fx: 'M10 2c-2 0-2 2-2.5 5S6 12 4 12M5 6h6',
  sort: 'M4 3v10M2 11l2 2 2-2M10 3h4M10 7h3M10 11h2',
  check: 'M3 8l3 3 7-7',
  eye: 'M2 8s2.5-4 6-4 6 4 6 4-2.5 4-6 4-6-4-6-4z',
  pen: 'M3 13l1-3 7-7 2 2-7 7z',
} as const;

export const TABS: XlHostTab[] = [
  { id: 'file', label: ['File', 'File'], file: true, groups: [] },
  { id: 'home', label: ['Home', 'Beranda'], groups: [
    g('clip', 'Clipboard', 'Papan klip', [n('paste', 'Paste', 'Tempel', IC.doc), n('copy', 'Copy', 'Salin', IC.doc)]),
    g('font', 'Font', 'Font', [n('bold', 'Bold', 'Tebal', IC.font), n('fill', 'Fill', 'Isi', IC.grid)]),
    g('cells', 'Cells', 'Sel', [n('insert', 'Insert', 'Sisipkan', IC.grid), n('format', 'Format', 'Format', IC.grid)]),
    g('edit', 'Editing', 'Pengeditan', [n('sortf', 'Sort & filter', 'Urut & saring', IC.sort), n('find', 'Find', 'Cari', IC.eye)]),
  ] },
  { id: 'insert', label: ['Insert', 'Sisipkan'], groups: [g('tables', 'Tables', 'Tabel', [n('table', 'Table', 'Tabel', IC.grid), n('chart', 'Chart', 'Bagan', 'M3 13V8M7 13V4M11 13V6M2 13h12')])] },
  { id: 'draw', label: ['Draw', 'Gambar'], groups: [g('tools', 'Tools', 'Alat', [n('pen', 'Pen', 'Pena', IC.pen)])] },
  { id: 'layout', label: ['Page Layout', 'Tata Letak'], groups: [g('page', 'Page setup', 'Penyiapan halaman', [n('margins', 'Margins', 'Margin', IC.doc), n('print', 'Print area', 'Area cetak', IC.doc)])] },
  { id: 'formulas', label: ['Formulas', 'Rumus'], groups: [
    g('lib', 'Function library', 'Pustaka fungsi', [n('fn', 'Insert function', 'Sisipkan fungsi', IC.fx), n('date', 'Date & time', 'Tanggal & waktu', IC.fx), n('lookup', 'Lookup', 'Pencarian', IC.fx)]),
    g('names', 'Defined names', 'Nama yang ditentukan', [
      c('namemgr', 'Name Manager', 'Pengelola Nama', 'M2 4h12v8H2zM5 8h6', 'F148', 'names', 'pane', 7, { extends: true }),
      n('define', 'Define name', 'Tentukan nama', 'M2 4h12M2 8h8M2 12h10M13 10l2 2-2 2'),
    ]),
    g('audit', 'Formula auditing', 'Audit rumus', [
      c('precedents', 'Trace precedents', 'Lacak preseden', 'M3 8h7M7 5l3 3-3 3M13 3v10', 'F150', 'precedents', 'pane', 10, { extends: true }),
      c('dependents', 'Trace dependents', 'Lacak dependen', 'M3 8h7M7 5l3 3-3 3M13 3v10', 'F150', 'dependents', 'pane', 10, { extends: true }),
      n('showf', 'Show formulas', 'Tampilkan rumus', IC.fx), n('evaluate', 'Evaluate', 'Evaluasi', 'M3 4h3v3H3zM10 9h3v3h-3zM6 5.5c3 0 2 5 4 5'),
    ]),
    g('calc', 'Calculation', 'Perhitungan', [n('calcopt', 'Options', 'Opsi', IC.grid), n('calcnow', 'Calculate now', 'Hitung sekarang', IC.grid)]),
  ] },
  { id: 'data', label: ['Data', 'Data'], groups: [
    g('get', 'Get & transform', 'Ambil & ubah', [n('getdata', 'Get data', 'Ambil data', IC.grid), n('refresh', 'Refresh all', 'Segarkan semua', 'M8 3a5 5 0 105 5M13 3v3h-3')]),
    g('fc', 'Forecast', 'Prakiraan', [c('whatif', 'What-If Analysis', 'Analisis Bagaimana-Jika', 'M4 2v5a4 4 0 004 4 4 4 0 014 4M12 2v5a4 4 0 01-4 4', 'F153', 'compare', 'pane', 13, { extends: true, dd: true })]),
  ] },
  { id: 'review', label: ['Review', 'Tinjau'], groups: [g('proof', 'Proofing', 'Pemeriksaan', [n('spell', 'Spelling', 'Ejaan', IC.check)]), g('cmt', 'Comments', 'Komentar', [n('comment', 'New comment', 'Komentar baru', 'M2 3h12v8H7l-3 3v-3H2z')])] },
  { id: 'view', label: ['View', 'Tampilan'], groups: [g('show', 'Show', 'Tampilkan', [n('gridl', 'Gridlines', 'Garis kisi', IC.grid), n('freeze', 'Freeze panes', 'Bekukan panel', IC.grid)])] },
  { id: 'automate', label: ['Automate', 'Otomatisasi'], groups: [g('scripts', 'Office Scripts', 'Office Scripts', [n('record', 'Record actions', 'Rekam tindakan', 'M5 8a3 3 0 106 0 3 3 0 10-6 0')])] },

  { id: 'sol', label: ['Solvarium', 'Solvarium'], addin: true, groups: [
    g('sync', 'Sync', 'Sinkron', [
      c('push', 'Push bar', 'Geser batang', 'M2 8h9M8 5l3 3-3 3M13 3v10', 'F114', 'push', 'pane', 2),
      c('ripple', 'Ripple', 'Riak', 'M2 4h5M4 8h6M6 12h7', 'F114', 'ripple', 'pane', 2, { dd: true }),
      c('sequence', 'Sequence', 'Urutan', 'M2 4h3v3H2zM7 9h3v3H7zM5 5.5h4v3.5', 'F145', 'rules', 'dialog', 3, { dd: true, menu: [['rules', 'Sequence rules', 'Aturan urutan', 3], ['resolve', 'Resolve a break', 'Selesaikan pelanggaran', 4]] }),
      c('writeback', 'Write back', 'Tulis kembali', 'M3 2h7l3 3v9H3zM6 9l2 2 3-4', 'F146', 'preview', 'dialog', 5, { dd: true, menu: [['preview', 'Write-back preview', 'Pratinjau tulis kembali', 5], ['save', 'Save workbook', 'Simpan workbook', 5], ['asWritten', 'View as written', 'Lihat seperti tertulis', 8, 'F115']] }),
    ]),
    g('book', 'Workbook', 'Workbook', [
      c('link', 'Link', 'Tautkan', 'M6 10l4-4M5 7L3.5 8.5a2.5 2.5 0 003.5 3.5L8.5 10.5M11 9l1.5-1.5a2.5 2.5 0 00-3.5-3.5L7.5 5.5', 'F147', 'link', 'pane', 6, { dd: true }),
      c('namemap', 'Name map', 'Peta nama', 'M2 4h12M2 8h8M2 12h10M13 10l2 2-2 2', 'F148', 'map', 'pane', 7),
      c('ntp', 'NTP', 'NTP', 'M3 13l5-10 5 10zM8 7v3', 'F149', 'ntp', 'pane', 9),
      c('trace', 'Trace', 'Lacak', 'M3 4h3v3H3zM10 9h3v3h-3zM6 5.5c3 0 2 5 4 5', 'F150', 'precedents', 'pane', 10),
      c('revisions', 'Revisions', 'Revisi', 'M2 3h5v10H2zM9 3h5v10H9z', 'F151', 'compare', 'pane', 11),
    ]),
    g('scen', 'Scenarios', 'Skenario', [
      c('fromchat', 'From chat', 'Dari obrolan', 'M2 3h12v8H7l-3 3v-3H2z', 'F152', 'chat', 'pane', 12),
      c('compare', 'Compare', 'Bandingkan', 'M4 2v5a4 4 0 004 4 4 4 0 014 4M12 2v5a4 4 0 01-4 4', 'F153', 'compare', 'pane', 13),
      c('sbook', 'Book', 'Buku', 'M3 2h8l2 2v10H3zM6 6h5M6 9h5', 'F154', 'book', 'dialog', 14),
      c('weather', 'Weather', 'Cuaca', 'M4 10a3 3 0 010-6 4 4 0 017 1 2.5 2.5 0 010 5zM5 12l-1 2M9 12l-1 2', 'F155', 'weather', 'pane', 15),
    ]),
    g('vessels', 'Vessels', 'Kapal', [
      c('map', 'Map', 'Peta', 'M2 4l4-2 4 2 4-2v10l-4 2-4-2-4 2zM6 2v10M10 4v10', 'F117', 'map', 'sheet', 16),
      c('timeloc', 'Time-location', 'Waktu-lokasi', 'M2 13V3M2 13h12M4 11l3-5 3 2 3-5', 'F117', 'linear', 'sheet', 17),
      c('util', 'Utilisation', 'Utilisasi', 'M3 13V8M7 13V4M11 13V6M2 13h12', 'F156', 'util', 'pane', 18),
      c('simops', 'SIMOPS', 'SIMOPS', 'M5 8a3 3 0 106 0 3 3 0 10-6 0M2 8h3M11 8h3', 'F157', 'simops', 'pane', 19),
      c('transit', 'Transit', 'Transit', 'M2 11h12l-2 3H4zM5 11V6h5l2 5M8 6V3', 'F158', 'transit', 'dialog', 20),
    ]),
    g('reports', 'Reports', 'Laporan', [
      c('report', 'Report', 'Laporan', 'M4 2h6l3 3v9H4zM6 8h5M6 11h3', 'F116', 'builder', 'dialog', 21, { dd: true, menu: [['builder', 'Report builder', 'Penyusun laporan', 21], ['health', 'Schedule health', 'Kesehatan jadwal', 21], ['dcma', 'DCMA 14 point', 'DCMA 14 poin', 21], ['vessel', 'Vessel campaign', 'Kampanye kapal', 21], ['scenario', 'Scenario comparison', 'Perbandingan skenario', 21]] }),
      c('pdf', 'PDF', 'PDF', 'M4 2h6l3 3v9H4zM6 9h1.5a1 1 0 000-2H6v4', 'F116', 'pdf', 'pane', 22),
      c('deck', 'Deck', 'Dek', 'M2 3h12v8H2zM8 11v3M5 14h6', 'F116', 'deck', 'dialog', 23),
      c('export', 'Export', 'Ekspor', 'M8 2v8M5 7l3 3 3-3M3 12v2h10v-2', 'F159', 'export', 'pane', 24, { dd: true }),
      c('log', 'Log', 'Log', 'M8 3a5 5 0 105 5M8 5v3l2 1.5M13 3v3h-3', 'F160', 'log', 'pane', 25),
    ]),
  ] },

  { id: 'field', label: ['Solvarium Field', 'Solvarium Field'], addin: true, groups: [
    g('std', 'Standard', 'Standar', [
      c('dsv', 'DSV book', 'Buku DSV', 'M2 11h12l-2 3H4zM5 11V7h6v4M8 4v3', 'F118', 'gantt', 'sheet', 26),
      c('hlv', 'HLV book', 'Buku HLV', 'M3 14V3h2v11M5 3l8 3M12 6v4M11 10h2', 'F122', 'gantt', 'sheet', 36),
      c('plv', 'PLV book', 'Buku PLV', 'M2 6h9a3 3 0 010 6H2M2 9h9', 'F124', 'kp', 'sheet', 41),
      c('cutoffs', 'Cut-offs', 'Cut-off', 'M3 2h10v12H3zM3 6h10M6 9h4M6 12h2', 'F118', 'cutoffs', 'sheet', 27),
      c('revdiff', 'Rev diff', 'Beda revisi', 'M2 3h5v10H2zM9 3h5v10H9zM4 7h1M11 7h1M11 10h1', 'F118', 'diff', 'sheet', 28),
    ]),
    g('logbook', 'Logbook', 'Buku log', [
      c('logbook', 'Logbook', 'Buku log', 'M4 2h8v12H4zM6 5h4M6 8h4M6 11h2', 'F119', 'log', 'sheet', 29),
      c('charter', 'Charter', 'Sewa', 'M8 2v12M11 4.5C11 3.5 9.7 3 8 3S5 3.7 5 5s1.3 2 3 2.5 3 1.2 3 2.5-1.3 2-3 2-3-.6-3-1.5', 'F119', 'charter', 'sheet', 30),
      c('downtime', 'Downtime', 'Waktu henti', 'M8 3a5 5 0 105 5M8 5v3l2 1.5M12 2l2 2', 'F128', 'downtime', 'sheet', 52),
    ]),
    g('progress', 'Progress', 'Kemajuan', [
      c('dash', 'Dashboard', 'Dasbor', 'M2 13h12M3 13V8h2v5M7 13V4h2v9M11 13V6h2v7', 'F120', 'dash', 'sheet', 31, { menu: [['dash', 'DSV dashboard', 'Dasbor DSV', 31, 'F120'], ['hlv', 'HLV dashboard', 'Dasbor HLV', 40, 'F122', 'dash'], ['plv', 'PLV dashboard', 'Dasbor PLV', 45, 'F124', 'dash']] }),
      c('scurve', 'S-curve', 'Kurva-S', 'M2 13c4 0 4-10 12-10M2 13h12', 'F120', 'scurve', 'sheet', 32),
      c('registers', 'Registers', 'Register', 'M3 3h10v10H3zM3 6h10M3 9h10M6 3v10', 'F121', 'spools', 'sheet', 33, { dd: true, menu: [['spools', 'DSV spools', 'Spool DSV', 33, 'F121'], ['health', 'Workbook health check', 'Pemeriksaan kesehatan workbook', 35, 'F121'], ['lifts', 'HLV lifts and piles', 'Angkat dan tiang HLV', 37, 'F123'], ['hookup', 'HLV hook-up', 'Hook-up HLV', 38, 'F123'], ['simops', 'HLV SIMOPS and sea-fastening', 'SIMOPS dan sea-fastening HLV', 39, 'F123'], ['laylog', 'PLV lay log', 'Log pemasangan PLV', 42, 'F124'], ['tally', 'PLV pipe tally and cargo', 'Tally pipa dan kargo PLV', 43, 'F125'], ['cross', 'PLV crossings, A&R and risers', 'Persilangan, A&R dan riser PLV', 44, 'F125']] }),
      c('punch', 'Punch', 'Punch', 'M3 8l3 3 7-7M3 14h10', 'F121', 'punch', 'sheet', 34),
    ]),
    g('reports', 'Field reports', 'Laporan lapangan', [
      c('inbox', 'Inbox', 'Kotak masuk', 'M2 9l2-6h8l2 6v4H2zM2 9h4l1 2h2l1-2h4', 'F126', 'inbox', 'sheet', 46),
      c('extract', 'Extract', 'Ekstrak', 'M4 2h6l3 3v9H4zM6 8h5M6 11h5M10 2v3h3', 'F127', 'pdf', 'sheet', 47, { dd: true, menu: [['pdf', 'PDFcraft: a DPR PDF', 'PDFcraft: PDF DPR', 47], ['excel', 'GridCraft: an Excel DPR', 'GridCraft: DPR Excel', 48], ['word', 'WordCraft: a MOM', 'WordCraft: MOM', 49]] }),
      c('review', 'Review', 'Tinjau', 'M2 8s2.5-4 6-4 6 4 6 4-2.5 4-6 4-6-4-6-4zM6.5 8a1.5 1.5 0 103 0 1.5 1.5 0 10-3 0', 'F126', 'review', 'sheet', 50),
      c('toschedule', 'To schedule', 'Ke jadwal', 'M2 4h12M2 8h7M2 12h5M10 10l3 2-3 2', 'F128', 'logbook', 'sheet', 51),
    ]),
    g('crew', 'Crew & gates', 'Kru & gerbang', [
      c('pob', 'POB', 'POB', 'M6 6a2 2 0 104 0 2 2 0 10-4 0M3 14c0-3 2.2-4.5 5-4.5s5 1.5 5 4.5', 'F129', 'pob', 'sheet', 53),
      c('actions', 'Actions', 'Tindakan', 'M3 4h10M3 8h10M3 12h5M10 12l1.5 1.5L14 11', 'F129', 'actions', 'sheet', 54),
      c('gates', 'Gates', 'Gerbang', 'M3 14V3M13 14V3M3 5h10M3 9h10', 'F129', 'gates', 'sheet', 55),
    ]),
    g('templates', 'Templates', 'Templat', [
      c('standards', 'Standards', 'Standar', 'M3 3h10v10H3zM6 6h4M6 9h4', 'F134', 'core', 'sheet', 56, { menu: [['core', 'Standard DPR core', 'Inti DPR standar', 56], ['dsv', 'DSV profile', 'Profil DSV', 57], ['hlv', 'HLV profile', 'Profil HLV', 58], ['plv', 'PLV profile', 'Profil PLV', 59], ['mom', 'MOM and POB', 'MOM dan POB', 60]] }),
      c('newbook', 'New book', 'Buku baru', 'M4 2h6l3 3v9H4zM8 7v5M5.5 9.5h5', 'F135', 'project', 'dialog', 60, { dd: true }),
    ]),
    g('profiles', 'Profiles', 'Profil', [
      c('pvessels', 'Vessels', 'Kapal', 'M2 10h12l-2 3H4zM5 10V6h5v4M7 6V3', 'F140', 'vessels', 'sheet', 71),
      c('rates', 'Rates', 'Laju', 'M2 11a6 6 0 0112 0M8 11l3-4', 'F140', 'import', 'sheet', 72),
      c('curves', 'Curves', 'Kurva', 'M2 13h12M2 12c3-1 4-8 6-8s3 5 6 5', 'F141', 'curves', 'sheet', 73),
      c('feeds', 'Feeds', 'Umpan', 'M3 3h4v4H3zM9 9h4v4H9zM7 5h4v4', 'F142', 'feeds', 'sheet', 74, { dd: true }),
      c('forecast', 'Forecast', 'Prakiraan', 'M2 12l4-4 3 2 5-5M10 5h4v4', 'F143', 'forecast', 'sheet', 75),
      c('benchmark', 'Benchmark', 'Tolok ukur', 'M2 14h12M3 14V7h3v7M7 14V3h3v11M11 14V9h3v5', 'F143', 'benchmark', 'sheet', 76),
    ]),
  ] },

  { id: 'contract', label: ['Solvarium Contract', 'Solvarium Contract'], addin: true, groups: [
    g('register', 'Register', 'Register', [
      c('cds', 'CDs', 'CD', 'M3 2h10v12H3zM5 5h6M5 8h6M5 11h4', 'F130', 'cdreg', 'sheet', 61),
      c('ntps', 'NTPs', 'NTP', 'M4 2h6l3 3v9H4zM6 8h5M6 11h3', 'F130', 'cdntp', 'sheet', 61),
      c('scope', 'Scope', 'Lingkup', 'M8 2v4M8 6H4v4M8 6h4v4M3 10h2v3H3zM11 10h2v3h-2z', 'F130', 'cdscope', 'sheet', 61),
    ]),
    g('calc', 'Calculate', 'Hitung', [
      c('calculate', 'Calculate', 'Hitung', 'M3 2h10v12H3zM5 5h6M5 8h1M8 8h1M11 8h.1M5 11h1M8 11h1M11 11h.1', 'F130', 'cdcalc', 'sheet', 62),
      c('options', 'Options', 'Opsi', 'M2 4h12M2 8h12M2 12h12M5 2.5v3M11 6.5v3M7 10.5v3', 'F130', 'cdcalc', 'sheet', 62, { dd: true }),
      c('extensions', 'Extensions', 'Perpanjangan', 'M2 8h8M7 5l3 3-3 3M13 3v10', 'F130', 'cdcalc', 'sheet', 62),
    ]),
    g('monitor', 'Monitor', 'Pantau', [
      c('countdown', 'Countdown', 'Hitung mundur', 'M8 4a5 5 0 105 5M8 6v3l2 1M6 1.5h4', 'F131', 'countdown', 'sheet', 63),
      c('cdforecast', 'Forecast', 'Prakiraan', 'M2 13h12M2 11l4-4 3 2 5-5M11 4h3v3', 'F131', 'forecast', 'sheet', 63),
      c('driver', 'Driver', 'Penggerak', 'M8 2a6 6 0 100 12 6 6 0 000-12M8 6a2 2 0 100 4 2 2 0 000-4', 'F131', 'driver', 'sheet', 63, { dd: true }),
      c('path', 'Path', 'Jalur', 'M2 12h3l2-8h2l2 8h3', 'F131', 'path', 'sheet', 63),
    ]),
    g('risk', 'Risk', 'Risiko', [
      c('risk', 'Risk to CD', 'Risiko ke CD', 'M2 13h12M3 13V9M6 13V5M9 13V3M12 13V7', 'F132', 'risk', 'sheet', 64),
      c('ld', 'LD', 'LD', 'M8 2v12M11 4.5C11 3.5 9.7 3 8 3S5 3.7 5 5s1.3 2 3 2.3 3 1 3 2.4S9.7 12 8 12s-3-.6-3-1.6', 'F132', 'ld', 'sheet', 64),
      c('payments', 'Payments', 'Pembayaran', 'M2 4h12v8H2zM2 7h12M4 10h3', 'F132', 'payments', 'sheet', 64),
    ]),
    g('exc', 'Exhibit C', 'Exhibit C', [
      c('checks', 'Checks', 'Pemeriksaan', 'M3 8l3 3 7-7', 'F133', 'excchk', 'sheet', 65),
      c('submissions', 'Submissions', 'Pengajuan', 'M2 9l2-6h8l2 6v4H2zM2 9h4l1 2h2l1-2h4', 'F133', 'excsub', 'sheet', 65),
      c('lookahead', 'Look-ahead', 'Look-ahead', 'M2 3h12v11H2zM2 6h12M5 2v2M11 2v2M5 9h2M9 9h2M5 11.5h2', 'F133', 'excla', 'sheet', 65),
      c('disputes', 'Disputes', 'Sengketa', 'M3 4h10M8 4v9M5 13h6M3 4l-1.5 4h3zM13 4l-1.5 4h3z', 'F132', 'excdisp', 'sheet', 65),
    ]),
    g('standard', 'Standard', 'Standar', [
      c('library', 'Library', 'Pustaka', 'M3 2v12M6 2v12M9 3l3 11', 'F137', 'library', 'sheet', 66, { menu: [['library', 'Standards library', 'Pustaka standar', 66], ['packs', 'Standard packs', 'Paket standar', 70]] }),
      c('rules', 'Rules', 'Aturan', 'M3 2h10v12H3zM5 5h6M5 8h6M5 11h3', 'F138', 'rules', 'sheet', 67, { menu: [['rules', 'Rule editor', 'Penyunting aturan', 67], ['bindings', 'Connections to the core engines', 'Koneksi ke mesin inti', 68]] }),
      c('apply', 'Apply', 'Terapkan', 'M3 8l3 3 7-7M3 13h10', 'F139', 'apply', 'sheet', 69, { dd: true, menu: [['apply', 'Apply to this project', 'Terapkan ke proyek ini', 69], ['many', 'Run on many', 'Jalankan pada banyak', 69], ['unapply', 'Unapply', 'Batalkan penerapan', 69]] }),
    ]),
  ] },
];

export const ADDIN_TABS: XlHostTab[] = TABS.filter((t) => t.addin);
export const MODES: XlHostMode[] = ['pane', 'dialog', 'sheet'];
export const COMMANDS: XlHostCommand[] = TABS.flatMap((t) =>
  t.groups.flatMap((gr) => gr.cmds.map((x) => ({ tab: t.id, group: gr.id, ...x }))),
);
export const commandById = (tab: string, id: string): XlHostCommand | null =>
  COMMANDS.find((x) => x.tab === tab && x.id === id) || null;
export const menuItem = (cmd: XlHostCommand, m: XlHostMenuTuple): XlHostCommand => ({
  ...cmd,
  id: cmd.id + ':' + m[0],
  label: [m[1], m[2]],
  board: m[3],
  feature: m[4] || cmd.feature,
  cmd: m[5] || m[0],
});
export const boardsOf = (cmd: Pick<XlHostCommandBase, 'board' | 'menu'>): number[] =>
  [cmd.board, ...(cmd.menu || []).map((m) => m[3])].filter((b): b is number => b != null);
export const keyOf = (tab: string, id: string): string => 'ws.xlh.c_' + tab + '_' + id.replace(/[^a-z0-9]/gi, '_');
