const S = { // phone shell (workspace/phone/PhoneShell.jsx), [en, id] pairs; PhoneShell.jsx registers them with addStrings
  'ws.phone.places': ['Places', 'Tempat'],
  'ws.phone.tab_home': ['Home', 'Beranda'],
  'ws.phone.tab_projects': ['Projects', 'Proyek'],
  'ws.phone.tab_gantt': ['Gantt', 'Gantt'],
  'ws.phone.tab_dash': ['Dashboard', 'Dasbor'],
  'ws.phone.tab_agent': ['Assist', 'Asisten'],
  'ws.phone.menu_open': ['Open menu: navigator, ribbon and status', 'Buka menu: navigator, ribbon, dan status'],
  'ws.phone.menu_close': ['Close menu', 'Tutup menu'],
  'ws.phone.sheet_open': ['Open the right panel', 'Buka panel kanan'],
  'ws.phone.sheet_close': ['Close panel', 'Tutup panel'],
  'ws.phone.close': ['Close', 'Tutup'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
