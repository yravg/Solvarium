// Strings of the Research add-in (a Coming row in the Add-ins store, plugins/storeModel.js COMING): no engines yet (the two earlier engine ideas were dropped by the owner 2026-11-09), nothing runs. Keys ws.research.*.
const S = {
  'ws.research.plug': ['Research engines from our own studies will plug in here.', 'Mesin riset dari studi kami sendiri akan terpasang di sini.'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
