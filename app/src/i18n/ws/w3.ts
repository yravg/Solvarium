// Workspace strings of cluster w3 (a lazy table: i18n/ws/w3reg.ts for the quick-access core, i18n/ws/lazy.js for the windows; nothing in the main bundle reads them): English source + Indonesian (both carry exactly the same keys; scripts/test-workspace.mjs).
// Keys: ws.<area>.<slug>. Other locales fall back to English per key. Every string is written once as [English, Indonesian].
// Areas: cmd / grp / na / row / rowr / plat (command registry, Spider hot-key table), pal (palette), kb (hotkey sheet + remap), op (selection
// edits), q (quick access: mini toolbar, go to, find, breadcrumb, history), cm (context menu), dnd (drag and drop), dt (document tabs),
// ps (presets, focus mode), dc (discoverability).
import { CMD_LABELS, GROUPS } from '../../workspace/logic/commandLabels.js';
import { ROW_ACTION, ROW_REASON, NA_TEXT, PLAT, kid } from '../../workspace/logic/rowTexts.js';
import UI from './w3ui.json' with { type: 'json' };
import LAZY from './w3lazy.json' with { type: 'json' };
import W60 from './w60.json' with { type: 'json' };

const en: Record<string, any> = {}, id: Record<string, any> = {};
const put = (key: any, pair: any) => { en[key] = pair[0]; id[key] = pair[1]; };
for (const [k, v] of Object.entries(CMD_LABELS)) put('ws.cmd.' + kid(k), v);
for (const [k, v] of Object.entries(GROUPS)) put('ws.grp.' + k, v);
for (const [k, v] of Object.entries(NA_TEXT)) put('ws.na.' + kid(k), v);
for (const [k, v] of Object.entries(ROW_ACTION)) put('ws.row.' + k, v);
for (const [k, v] of Object.entries(ROW_REASON)) put('ws.rowr.' + k, v);
for (const [k, v] of Object.entries(PLAT)) put('ws.plat.' + kid(k), [v[1], v[2]]);
for (const [k, v] of Object.entries(UI)) put(k, v);
for (const [k, v] of Object.entries(LAZY)) put(k, v);
for (const [k, v] of Object.entries(W60)) put(k, v);

export default { en, id };
