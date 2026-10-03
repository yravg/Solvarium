// Workspace + Spider-feature strings, one module per build cluster (keeps parallel work conflict-free).
import w1 from './w1.js';
import w2 from './w2.js';
import w3 from './w3.js';
import c01 from './c01.js';
import c02 from './c02.js';
import c03 from './c03.js';
import c04 from './c04.js';
import c05 from './c05.js';
import c06 from './c06.js';
// c07 is not listed here: its windows register the strings when their chunk loads (workspace/windows/c07kit.jsx), which keeps 31 KB out of the main chunk (single-file budget)
import c08 from './c08.js';
import c09 from './c09.js';
import c10 from './c10.js';
import c11 from './c11.js';
import c12 from './c12.js';
const ALL = [w1, w2, w3, c01, c02, c03, c04, c05, c06, c08, c09, c10, c11, c12];
export default { en: Object.assign({}, ...ALL.map(m => m.en)), id: Object.assign({}, ...ALL.map(m => m.id)) };
