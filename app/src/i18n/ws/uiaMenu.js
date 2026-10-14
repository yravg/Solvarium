// A-05 Help menu labels (shell, bundled with the app, [en, id] pairs). The Help pages window strings are ws.uia.a5_* in ./uia.js (lazy).
const S = {
  'ws.uiam.hotkeys': ['Hotkeys', 'Pintasan'],
  'ws.uiam.hk_opens': ['opens F28, Hotkeys tab', 'membuka F28, tab Pintasan'],
  'ws.uiam.api': ['API description', 'Deskripsi API'],
  'ws.uiam.news': ["What's new", 'Yang baru'],
  'ws.uiam.support': ['Support', 'Dukungan'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
