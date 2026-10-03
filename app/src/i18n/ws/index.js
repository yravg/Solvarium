// Shell strings (header buttons, window host, status bar, panels, palette): bundled with the app. Feature-window strings are lazy (./lazy.js).
import w1 from './w1.js';
import w2 from './w2.js';
import w3 from './w3.js';
import c04sb from './c04sb.js';
const ALL = [w1, w2, w3, c04sb];
export default { en: Object.assign({}, ...ALL.map(m => m.en)), id: Object.assign({}, ...ALL.map(m => m.id)) };
