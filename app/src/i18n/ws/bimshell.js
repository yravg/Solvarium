// F187 BIM strings the Gantt draws at first paint (the Elements column, BIM-042; its toggle). The BIM window's own strings are in ./bim.js.
const S = {
  'ws.bim.col_elm': ['Elements', 'Elemen'],
  'ws.bim.col_elm_title': ['Model elements linked to this activity (BIM workspace links, or the IFC tab group binds)', 'Elemen model yang ditautkan ke aktivitas ini (tautan ruang kerja BIM, atau ikatan grup tab IFC)'],
  'ws.bim.gantt_elm': ['Elements column', 'Kolom elemen'],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(S)) { en[k] = e; id[k] = i; }
export default { en, id };
