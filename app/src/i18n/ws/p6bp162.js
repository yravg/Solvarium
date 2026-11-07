// Remaining Labor Units date grid (P6BP-162). Keys ws.p6bp162.*. English is the P6 caption.
const T = [
  ['ws.p6bp162.title', 'Remaining Labor Units', 'Unit Tenaga Kerja Tersisa'],
  ['ws.p6bp162.per_day', 'per day', 'per hari'],
  ['ws.p6bp162.per_week', 'per week', 'per minggu'],
  ['ws.p6bp162.per_month', 'per month', 'per bulan'],
  ['ws.p6bp162.toggle', 'Remaining Units', 'Unit tersisa'],
  ['ws.p6bp162.toggle_t', 'Show the Remaining Labor Units date grid under the Gantt, read from the resource-levelled plan.', 'Tampilkan kisi tanggal Unit Tenaga Kerja Tersisa di bawah Gantt, dibaca dari rencana yang diratakan sumber dayanya.'],
];

export default { en: Object.fromEntries(T.map(([k, e]) => [k, e])), id: Object.fromEntries(T.map(([k, , i]) => [k, i])) };
