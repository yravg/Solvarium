// Strings of the Solvarium for Excel add-in host (F144, XLG-231): English source + Indonesian, [en, id] pairs. The ribbon labels come
// from the registry (workspace/xlhost/ribbon.js), so a command and its label cannot drift.
import { TABS, keyOf } from '../../workspace/xlhost/ribbon.ts';
import base from './xlhost.strings.json' with { type: 'json' };

const S: Record<string, readonly string[]> = { ...base };
for (const tab of TABS) {
  S['ws.xlh.t_' + tab.id] = tab.label;
  for (const gr of tab.groups) {
    S['ws.xlh.g_' + tab.id + '_' + gr.id] = gr.label;
    for (const c of gr.cmds) {
      S[keyOf(tab.id, c.id)] = c.label;
      for (const m of c.menu || []) S[keyOf(tab.id, c.id + ':' + m[0])] = [m[1], m[2]];
    }
  }
}
export default { en: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[0]])), id: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, v[1]])) };
