// W7 Diagrams under the Activity Gantt, [en, id] pairs: the toolbar menu, the switch, Spider's pane titles, the "run it" buttons of a pane with no data, the height handle.
const S = {
  'ws.panes.diagrams': ['Diagrams', 'Diagram'],
  'ws.panes.menu_t': ['Diagrams under the Gantt: choose which panes show', 'Diagram di bawah Gantt: pilih panel yang tampil'],
  'ws.panes.switch': ['Show diagrams under the Gantt', 'Tampilkan diagram di bawah Gantt'],
  'ws.panes.switch_t': ['On: a Spider project shows Earned value analysis and the two Success Probability Trends under the Gantt. Off: no diagrams, as before.', 'Aktif: proyek Spider menampilkan Earned value analysis dan dua Success Probability Trends di bawah Gantt. Mati: tanpa diagram, seperti sebelumnya.'],
  'ws.panes.add_spider': ['Add all Spider panes', 'Tambah semua panel Spider'],
  'ws.panes.hide_all': ['Hide all', 'Sembunyikan semua'],
  'ws.panes.max': ['Up to {n} panes at a time', 'Maksimal {n} panel sekaligus'],
  'ws.panes.t_eva': ['Earned value analysis', 'Earned value analysis'],
  'ws.panes.t_trendscen': ['Success Probability Trends Three Scenarios', 'Success Probability Trends Tiga Skenario'],
  'ws.panes.t_trendmc': ['Success Probability Trends Monte Carlo', 'Success Probability Trends Monte Carlo'],
  'ws.panes.run_mc': ['Run Monte Carlo', 'Jalankan Monte Carlo'],
  'ws.panes.run_scen': ['Run the three scenarios', 'Jalankan tiga skenario'],
  'ws.panes.resize': ['Drag, or press Up / Down, to change the pane height', 'Seret, atau tekan Atas / Bawah, untuk mengubah tinggi panel'],
  // DSH step 3: description panes (no cap), the Mode picker and Place in dashboard
  'ws.panes.count_nocap': ['Panes {n} · no cap', 'Panel {n} · tanpa batas'],
  'ws.panes.mode': ['Mode', 'Mode'],
  'ws.panes.mode_t': ['Load a Gantt layout or a Spider Mode with its panes', 'Muat tata letak Gantt atau Mode Spider beserta panelnya'],
  'ws.panes.mode_none': ['choose one', 'pilih satu'],
  'ws.panes.mode_layouts': ['Gantt layouts with panes', 'Tata letak Gantt dengan panel'],
  'ws.panes.mode_spider': ['Spider Modes', 'Mode Spider'],
  'ws.panes.place': ['Place in dashboard', 'Taruh di dasbor'],
  'ws.panes.place_t': ['Put every pane on the dashboard as a widget with the same values', 'Taruh setiap panel di dasbor sebagai widget dengan nilai yang sama'],
  'ws.panes.place_one': ['Place this pane in the dashboard', 'Taruh panel ini di dasbor'],
  'ws.panes.placed': ['Placed {n} pane(s) in the dashboard', '{n} panel ditaruh di dasbor'],
  'ws.panes.place_none': ['The Gantt shows no pane to place', 'Gantt tidak menampilkan panel untuk ditaruh'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
