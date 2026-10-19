// Workspace strings of the Excel Gantt Studio Vessel movement window (XLG-9, F117): English source + Indonesian.
// Keys have three segments (test:workspace): ws.xlgmap.<slug>. [en, id] pairs so the tables cannot drift.
const S = {
  'ws.xlgmap.title': ['Vessel movement', 'Pergerakan kapal'],
  'ws.xlgmap.no_project': ['Open a project first.', 'Buka proyek terlebih dahulu.'],
  'ws.xlgmap.empty': ['No field coordinates in this project. Import a vessel Gantt workbook with a FIELD COORDINATES sheet (platform codes and UTM easting / northing) to see the map.', 'Tidak ada koordinat lapangan di proyek ini. Impor workbook Gantt kapal yang memiliki sheet FIELD COORDINATES (kode platform dan easting / northing UTM) untuk melihat peta.'],
  'ws.xlgmap.no_dates': ['The schedule is not calculated yet.', 'Jadwal belum dihitung.'],
  'ws.xlgmap.speed': ['Transit speed (kn)', 'Kecepatan transit (knot)'],
  'ws.xlgmap.zone': ['UTM zone', 'Zona UTM'],
  'ws.xlgmap.hemi': ['Hemisphere', 'Belahan bumi'],
  'ws.xlgmap.north': ['North', 'Utara'],
  'ws.xlgmap.south': ['South', 'Selatan'],
  'ws.xlgmap.day': ['Day', 'Hari'],
  'ws.xlgmap.prev': ['Previous day', 'Hari sebelumnya'],
  'ws.xlgmap.next': ['Next day', 'Hari berikutnya'],
  'ws.xlgmap.map': ['Field map', 'Peta lapangan'],
  'ws.xlgmap.map_aria': ['Field map on day {d}: {n} platforms, vessel positions marked', 'Peta lapangan hari {d}: {n} platform, posisi kapal ditandai'],
  'ws.xlgmap.chart': ['Time-location chart', 'Diagram waktu-lokasi'],
  'ws.xlgmap.chart_aria': ['Time-location chart: platforms in visit order across, days down; circles mark SIMOPS', 'Diagram waktu-lokasi: platform sesuai urutan kunjungan mendatar, hari menurun; lingkaran menandai SIMOPS'],
  'ws.xlgmap.legend': ['Legend', 'Legenda'],
  'ws.xlgmap.platforms': ['Platforms', 'Platform'],
  'ws.xlgmap.simops': ['SIMOPS', 'SIMOPS'],
  'ws.xlgmap.simops_sub': ['two or more vessels working at one platform on one day', 'dua kapal atau lebih bekerja di satu platform pada hari yang sama'],
  'ws.xlgmap.unlocated': ['Bars without a platform', 'Bar tanpa platform'],
  'ws.xlgmap.short': ['Transits too short', 'Transit terlalu singkat'],
  'ws.xlgmap.short_sub': ['gap between two platforms shorter than the sailing time', 'jeda antara dua platform lebih pendek dari waktu berlayar'],
  'ws.xlgmap.st_work': ['working at {p}', 'bekerja di {p}'],
  'ws.xlgmap.st_transit': ['sailing {a} to {b}', 'berlayar {a} ke {b}'],
  'ws.xlgmap.st_idle': ['standing by at {p}', 'siaga di {p}'],
  'ws.xlgmap.st_none': ['no position', 'tanpa posisi'],
  'ws.xlgmap.vessel': ['Vessel', 'Kapal'],
  'ws.xlgmap.state': ['On this day', 'Pada hari ini'],
  'ws.xlgmap.nmi': ['{n} nmi', '{n} nmi'],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(S)) { en[k] = e; id[k] = i; }
export default { en, id };
