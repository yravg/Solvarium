// Contract tab (F189) strings, English and Indonesian. Section files add their own keys under ws.ct.<section>.*
const S = {
  'ws.ct.title': ['Contract', 'Kontrak'],
  'ws.ct.intro': ['The agreement, milestones with liquidated damages, Exhibit A scope, Exhibit C schedule requirements, LD exposure and notices, tied to this schedule. A guide, not legal advice: your contract text always wins.',
    'Perjanjian, tonggak dengan denda keterlambatan, lingkup Lampiran A, persyaratan jadwal Lampiran C, eksposur denda dan pemberitahuan, terkait jadwal ini. Panduan, bukan nasihat hukum: teks kontrak Anda yang berlaku.'],
  'ws.ct.sections': ['Contract sections', 'Bagian kontrak'],
  'ws.ct.s.agreement': ['Agreement', 'Perjanjian'], 'ws.ct.s.milestones': ['Milestones + LD', 'Tonggak + denda'], 'ws.ct.s.exhibitA': ['Exhibit A scope', 'Lingkup Lampiran A'],
  'ws.ct.s.exhibitC': ['Exhibit C schedule', 'Jadwal Lampiran C'], 'ws.ct.s.exposure': ['Exposure', 'Eksposur'], 'ws.ct.s.notices': ['Notices + EoT', 'Pemberitahuan + EoT'],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(S)) { en[k] = e; id[k] = i; }
export default { en, id };
