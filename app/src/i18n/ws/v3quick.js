// ui-v3 header Quick strip (commands the user pins), [en, id] pairs. Bundled with the shell (small).
const S = {
  'ws.v3q.label': ['QUICK', 'CEPAT'],
  'ws.v3q.aria': ['Quick commands', 'Perintah cepat'],
  'ws.v3q.add': ['Pin a command to the header', 'Sematkan perintah ke header'],
  'ws.v3q.pin': ['Pin to header', 'Sematkan ke header'],
  'ws.v3q.unpin': ['Unpin from header', 'Lepas dari header'],
  'ws.v3q.left': ['Move left', 'Geser ke kiri'],
  'ws.v3q.right': ['Move right', 'Geser ke kanan'],
  'ws.v3q.full': ['The header holds {n} pins. Unpin one first.', 'Header memuat {n} sematan. Lepas satu dahulu.'],
};
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
