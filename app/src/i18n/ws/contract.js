// Contract tab (F189) strings, English and Indonesian. Section files add their own keys under ws.ct.<section>.*
const S = {
  'ws.ct.title': ['Contract', 'Kontrak'],
  'ws.ct.intro': ['The agreement, milestones with liquidated damages, Exhibit A scope, Exhibit C schedule requirements, LD exposure and notices, tied to this schedule. A guide, not legal advice: your contract text always wins.',
    'Perjanjian, tonggak dengan denda keterlambatan, lingkup Lampiran A, persyaratan jadwal Lampiran C, eksposur denda dan pemberitahuan, terkait jadwal ini. Panduan, bukan nasihat hukum: teks kontrak Anda yang berlaku.'],
  'ws.ct.howto': ['How to use this tab', 'Cara memakai tab ini'],
  'ws.ct.howto_body': ['1 Agreement: pick the contract form and fill parties, price and dates (or Load sample). 2 Milestones + LD: add each contract date, link it to an activity, set the LD rate with exhibit, clause and page (without all three it stays a draft and is left out of every figure). 3 Exhibit A and C: check scope and schedule requirements against the live schedule. 4 Exposure: read LD per milestone for the live schedule, each update period and each saved scenario. 5 Notices: add a delay event to get the notice due date; the form periods are a guide, your contract text wins.', '1 Perjanjian: pilih bentuk kontrak, isi para pihak, harga dan tanggal (atau Muat contoh). 2 Tonggak + denda: tambah tanggal kontrak, kaitkan ke aktivitas, isi tarif denda dengan lampiran, pasal dan halaman (tanpa ketiganya tetap draf dan tidak masuk angka mana pun). 3 Lampiran A dan C: cocokkan lingkup dan persyaratan jadwal dengan jadwal berjalan. 4 Eksposur: baca denda per tonggak untuk jadwal berjalan, tiap periode pembaruan dan tiap skenario tersimpan. 5 Pemberitahuan: tambah peristiwa keterlambatan untuk mendapat tenggat; periode bentuk kontrak hanya panduan, teks kontrak Anda yang berlaku.'],
  'ws.ct.sections': ['Contract sections', 'Bagian kontrak'],
  'ws.ct.s.agreement': ['Agreement', 'Perjanjian'], 'ws.ct.s.milestones': ['Milestones + LD', 'Tonggak + denda'], 'ws.ct.s.exhibitA': ['Exhibit A scope', 'Lingkup Lampiran A'],
  'ws.ct.s.exhibitC': ['Exhibit C schedule', 'Jadwal Lampiran C'], 'ws.ct.s.exposure': ['Exposure', 'Eksposur'], 'ws.ct.s.notices': ['Notices + EoT', 'Pemberitahuan + EoT'],
  'ws.ct.cta_agreement': ['Set up agreement', 'Atur perjanjian'], 'ws.ct.cta_sample': ['Load sample', 'Muat contoh'], 'ws.ct.cta_milestones': ['Add milestones', 'Tambah tonggak'],
};
const en = {}, id = {};
for (const [k, [e, i]] of Object.entries(S)) { en[k] = e; id[k] = i; }
export default { en, id };
