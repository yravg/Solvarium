// Strings of the Solvarium for Excel add-in host (F144, XLG-231): English source + Indonesian, [en, id] pairs. The ribbon labels come
// from the registry (workspace/xlhost/ribbon.js), so a command and its label cannot drift.
import { TABS, keyOf } from '../../workspace/xlhost/ribbon.ts';

const S: Record<string, any> = {
  'ws.xlh.brand': ['Solvarium for Excel', 'Solvarium untuk Excel'],
  'ws.xlh.addin': ['ADD-IN', 'ADD-IN'],
  'ws.xlh.for_excel': ['for Excel', 'untuk Excel'],
  'ws.xlh.qat_save': ['Save workbook', 'Simpan workbook'],
  'ws.xlh.qat_undo': ['Undo', 'Batalkan'],
  'ws.xlh.qat_redo': ['Redo', 'Ulangi'],
  'ws.xlh.autosave': ['AutoSave', 'Simpan otomatis'],
  'ws.xlh.search': ['Search commands (Alt+Q)', 'Cari perintah (Alt+Q)'],
  'ws.xlh.no_hits': ['No command matches.', 'Tidak ada perintah yang cocok.'],
  'ws.xlh.ribbon': ['Ribbon', 'Pita'],
  'ws.xlh.native': ['Excel command: Solvarium does not change it.', 'Perintah Excel: Solvarium tidak mengubahnya.'],
  'ws.xlh.extends': ['Excel command, extended by Solvarium', 'Perintah Excel, diperluas oleh Solvarium'],
  'ws.xlh.board': ['board {n}', 'papan {n}'],
  'ws.xlh.namebox': ['Name box', 'Kotak nama'],
  'ws.xlh.formula': ['Formula bar', 'Bilah rumus'],
  'ws.xlh.fx': ['fx', 'fx'],
  'ws.xlh.computed': ['computed by Solvarium', 'dihitung oleh Solvarium'],
  'ws.xlh.sheets': ['Sheets', 'Lembar'],
  'ws.xlh.grid': ['Sheet {name}', 'Lembar {name}'],
  'ws.xlh.capped': ['{r} of {rows} rows, {c} of {cols} columns shown', '{r} dari {rows} baris, {c} dari {cols} kolom ditampilkan'],
  'ws.xlh.pane': ['Solvarium · {name}', 'Solvarium · {name}'],
  'ws.xlh.close': ['Close', 'Tutup'],
  'ws.xlh.undock': ['Open as a window', 'Buka sebagai jendela'],
  'ws.xlh.wide': ['Wider pane', 'Panel lebih lebar'],
  'ws.xlh.resize': ['Drag to resize the pane', 'Seret untuk mengubah ukuran panel'],
  'ws.xlh.missing': ['{name} is not built yet ({card}). The canvas board {board} shows what it will do.', '{name} belum dibuat ({card}). Papan kanvas {board} menunjukkan fungsinya.'],
  'ws.xlh.overview': ['Overview', 'Ringkasan'],
  'ws.xlh.ov_book': ['Linked workbook', 'Workbook tertaut'],
  'ws.xlh.ov_none': ['No workbook is linked. Link a vessel workbook (Solvarium > Link) or open one of the demo projects; the Field and Contract tabs work on their books without it.', 'Belum ada workbook yang ditautkan. Tautkan workbook kapal (Solvarium > Tautkan) atau buka salah satu proyek demo; tab Field dan Contract bekerja pada bukunya tanpa itu.'],
  'ws.xlh.ov_start': ['Start-up', 'Mulai'],
  'ws.xlh.ov_finish': ['Finish', 'Selesai'],
  'ws.xlh.ov_breaks': ['Sequence breaks', 'Pelanggaran urutan'],
  'ws.xlh.ov_names': ['Names linked', 'Nama tertaut'],
  'ws.xlh.ov_ntp': ['NTP formulas computed', 'Rumus NTP dihitung'],
  'ws.xlh.ov_moved': ['Bars moved', 'Batang bergeser'],
  'ws.xlh.ov_sheets': ['Sheets Solvarium knows', 'Lembar yang dikenal Solvarium'],
  'ws.xlh.ov_tabs': ['The add-in tabs', 'Tab add-in'],
  'ws.xlh.ov_cmds': ['{n} commands', '{n} perintah'],
  'ws.xlh.st_ready': ['Ready', 'Siap'],
  'ws.xlh.st_sync': ['Solvarium: in sync with the schedule', 'Solvarium: selaras dengan jadwal'],
  'ws.xlh.st_moved': ['Solvarium: {n} bars moved, save to write them back', 'Solvarium: {n} batang bergeser, simpan untuk menulis kembali'],
  'ws.xlh.st_moved_one': ['Solvarium: 1 bar moved, save to write it back', 'Solvarium: 1 batang bergeser, simpan untuk menulis kembali'],
  'ws.xlh.st_none': ['Solvarium: no workbook linked', 'Solvarium: tidak ada workbook tertaut'],
  'ws.xlh.st_unsolved': ['Solvarium: the schedule does not solve', 'Solvarium: jadwal tidak dapat dihitung'],
  'ws.xlh.st_cells': ['{n} cells changed', '{n} sel berubah'],
  'ws.xlh.err': ['The workbook could not be read: {error}', 'Workbook tidak dapat dibaca: {error}'],
  'ws.xlh.file_info': ['Info', 'Info'],
  'ws.xlh.file_save': ['Save workbook', 'Simpan workbook'],
  'ws.xlh.file_link': ['Link a workbook', 'Tautkan workbook'],
  'ws.xlh.file_export': ['Export', 'Ekspor'],
  'ws.xlh.file_close': ['Back to the sheet', 'Kembali ke lembar'],
  'ws.xlh.book1': ['Book1', 'Buku1'],
};
for (const tab of TABS) {
  S['ws.xlh.t_' + tab.id] = tab.label;
  for (const gr of tab.groups) {
    S['ws.xlh.g_' + tab.id + '_' + gr.id] = gr.label;
    for (const c of gr.cmds) {
      S[keyOf(tab.id, c.id)] = c.label;
      for (const m of c.menu || []) S[keyOf(tab.id, c.id + ':' + m[0])] = [m[1], m[2]];
    }
  }
}
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
