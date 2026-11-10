// Strings of the F199 PdfCraft window (docs/handoff/ocr-pdf-sign.md, PDF-01): English source + Indonesian, [en, id] pairs.
// Added by the window chunk when it loads (addStrings), like ws/gridcraft.js.
const S = {
  'ws.pdfcraft.missing': ['The PDF editor is not built on this server. Run "node scripts/build-pdfcraft.mjs" in app/, then reload. It downloads the release pinned in scripts/pdfcraft.pin.json.', 'Editor PDF belum dibangun di server ini. Jalankan "node scripts/build-pdfcraft.mjs" di app/, lalu muat ulang. Skrip itu mengunduh rilis yang dipatok di scripts/pdfcraft.pin.json.'],
  'ws.pdfcraft.failed': ['PdfCraft could not start: {error}', 'PdfCraft tidak dapat dimulai: {error}'],
  'ws.pdfcraft.version': ['PdfCraft {tag}', 'PdfCraft {tag}'],
  'ws.pdfcraft.checking': ['Checking the PdfCraft build…', 'Memeriksa build PdfCraft…'],
  'ws.pdfcraft.loading': ['Starting PdfCraft… the first start downloads about 60 MB.', 'Memulai PdfCraft… pembukaan pertama mengunduh sekitar 60 MB.'],
  'ws.pdfcraft.frame': ['PdfCraft PDF editor', 'Editor PDF PdfCraft'],
  'ws.pdfcraft.open': ['Open PDF', 'Buka PDF'],
  'ws.pdfcraft.open_tip': ['Open a PDF to read, comment, fill, sign, redact or run OCR on it. Nothing leaves this browser.', 'Buka PDF untuk dibaca, dikomentari, diisi, ditandatangani, disunting, atau dijalankan OCR. Tidak ada yang keluar dari browser ini.'],
  'ws.pdfcraft.too_big': ['{name}: {why}', '{name}: {why}'],
  'ws.pdfcraft.not_pdf': ['{name} is not a PDF file.', '{name} bukan berkas PDF.'],
  'ws.pdfcraft.doc': ['{name} · {id}', '{name} · {id}'],
  'ws.pdfcraft.dirty': ['Unsaved edits in the editor. Save there (Ctrl+S) to keep them as a version here.', 'Ada perubahan yang belum disimpan di editor. Simpan di sana (Ctrl+S) agar tersimpan sebagai versi di sini.'],
  'ws.pdfcraft.versions': ['Versions', 'Versi'],
  'ws.pdfcraft.none': ['Open a PDF. Each save in the editor is kept here as a version; the file you opened is never replaced.', 'Buka PDF. Setiap penyimpanan di editor disimpan di sini sebagai versi; berkas yang Anda buka tidak pernah diganti.'],
  'ws.pdfcraft.opened': ['as opened', 'saat dibuka'],
  'ws.pdfcraft.shown': ['shown', 'ditampilkan'],
  'ws.pdfcraft.col_version': ['Version', 'Versi'], 'ws.pdfcraft.col_file': ['File', 'Berkas'], 'ws.pdfcraft.col_when': ['Saved', 'Disimpan'], 'ws.pdfcraft.col_size': ['Size', 'Ukuran'], 'ws.pdfcraft.col_do': ['Actions', 'Tindakan'],
  'ws.pdfcraft.show': ['Show', 'Tampilkan'],
  'ws.pdfcraft.show_tip': ['Show this version in the editor again. No version is deleted.', 'Tampilkan versi ini lagi di editor. Tidak ada versi yang dihapus.'],
  'ws.pdfcraft.download': ['Download', 'Unduh'],
  'ws.pdfcraft.ask': ['Ask about it on Home', 'Tanyakan di Beranda'],
  'ws.pdfcraft.ask_tip': ['Attach the shown version to the chat on Home as a reference. A scan is read by OCR there.', 'Lampirkan versi yang ditampilkan ke obrolan di Beranda sebagai referensi. Hasil pindai dibaca dengan OCR di sana.'],
  'ws.pdfcraft.ask_failed': ['Could not attach it: {error}', 'Tidak dapat melampirkannya: {error}'],
  'ws.pdfcraft.viewer': ['A viewer cannot open or save documents here.', 'Peninjau tidak dapat membuka atau menyimpan dokumen di sini.'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
