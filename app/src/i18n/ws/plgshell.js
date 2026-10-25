// Engine rules of extensions (PLG-031..033, PRD docs/plans/extensions-community.prd.md): the strings the main screens show without the
// Engine rules window open (Level menu, calc stamp, Validation group, toasts). [en, id] pairs so the two tables cannot drift. Bundled.
const S = {
  'ws.plgr.menu_head': ['Priority rule', 'Aturan prioritas'],
  'ws.plgr.built_in': ['built in', 'bawaan'],
  'ws.plgr.spider_note': ['Priority rules of extensions apply to the AIRL leveller (Level now on the day grid); Spider RSC uses its priority field.', 'Aturan prioritas dari ekstensi berlaku untuk perata AIRL (Ratakan sekarang pada grid hari); Spider RSC memakai bidang prioritasnya.'],
  'ws.plgr.compare': ['Compare rules on this project…', 'Bandingkan aturan pada proyek ini…'],
  'ws.plgr.stamp_rule': ['rule {list}', 'aturan {list}'],
  'ws.plgr.stamp_fallback': ['(failed, LST used)', '(gagal, LST dipakai)'],
  'ws.plgr.stamp_missing': ['(not installed)', '(tidak terpasang)'],
  'ws.plgr.stamp_unverified': ['(not checked yet)', '(belum diperiksa)'],
  'ws.plgr.missing_toast': ['This version was planned with engine rules that are not installed: {list}. Install them to re-run the plan the same way.', 'Versi ini direncanakan dengan aturan mesin yang tidak terpasang: {list}. Pasang aturan itu untuk menjalankan ulang rencana dengan cara yang sama.'],
  'ws.plgr.fallback': ['Rule {name} failed ({error}). The built-in LST order was levelled instead.', 'Aturan {name} gagal ({error}). Urutan LST bawaan yang diratakan.'],
  'ws.plgr.used_label': ['Engine rule {name}', 'Aturan mesin {name}'],
  'ws.plgr.group_ext': ['Extension checks', 'Pemeriksaan ekstensi'],
  'ws.plgr.check_failed': ['Check pack {name} failed: {error}', 'Paket pemeriksaan {name} gagal: {error}'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
