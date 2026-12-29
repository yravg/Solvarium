// P6-style toolbars (workspace/logic/p6Toolbars.js): captions and button labels as [en, id] pairs; the key is ws.p6.<slug of the English text>, so one text is one row.
// Other locales fall back to English, as every shell table does (ws/index.js holds en and id).
import { p6Key } from '../../workspace/logic/p6Toolbars.js';
import data from './p6bars.strings.json' with { type: 'json' };

const pick = (i: 0 | 1) => Object.assign(
  {},
  ...data.rows.map(r => ({ [p6Key(r[0])]: r[i] })),
  ...Object.entries(data.other).map(([k, v]) => ({ [k]: v[i] })),
);
export default { en: pick(0), id: pick(1) };
