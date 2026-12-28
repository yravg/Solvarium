export interface SheetLabels {
  preview: string;
  focus: string;
  full: string;
  note: string;
  help: string;
  minus: string;
  plus: string;
  reset: string;
  fit: string;
  error: string;
  noBars: string;
}

export const en: SheetLabels = {
  preview: 'Worksheet preview', focus: 'Focus dates', full: 'Full header', note: 'Read-only. Some floating objects may not appear.',
  help: 'Click a bar, or use the arrow keys to browse bars and Enter to select.',
  minus: 'Zoom out', plus: 'Zoom in', reset: 'Restore sheet zoom', fit: 'Fit width',
  error: 'This sheet could not be previewed. Choose a worksheet with a daily date grid.',
  noBars: 'No visible bars',
};

export const id: SheetLabels = {
  preview: 'Pratinjau lembar', focus: 'Fokus tanggal', full: 'Tajuk lengkap', note: 'Hanya baca. Beberapa objek mungkin tidak terlihat.',
  help: 'Klik batang, atau telusuri dengan tombol panah lalu tekan Enter untuk memilih.',
  minus: 'Perkecil', plus: 'Perbesar', reset: 'Pulihkan skala lembar', fit: 'Pas lebar',
  error: 'Pratinjau tidak tersedia. Pilih lembar dengan kolom tanggal harian.',
  noBars: 'Tidak ada batang yang terlihat',
};
