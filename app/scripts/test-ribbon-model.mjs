// Model tab (owner, 4 Nov; boards IS21-IS28 in docs/design/is-canvas): ALICE and Intelligent Scheduling as one workflow tab built like Assure.
// Checks: seven steps; every built view opens its window (F185 on its tab, F90 on its row, F186, F12 on its tab); every view not built is disabled with
// "Coming in S<n>"; the six toolbars only hold step views (both routes) plus Export to P6; every icon is a coloured p6 icon; every label in English and Indonesian;
// the Schedule tab carries no Model entry; F185 / F90 / F12 read the deep-link props. Usage: node scripts/test-ribbon-model.mjs (pure, no browser)
import { readFileSync } from 'fs';
import { loadFeatures } from './lib-workspace.mjs';
import { ribbonModel, MODEL, MODEL_TOOLS, MODEL_BARS } from '../src/workspace/logic/ribbon.js';
import { GROUPS, BAR_GROUPS } from '../src/workspace/logic/headerNav.js';
import { P6_ICONS } from '../src/workspace/logic/p6Icons.js';
import w2 from '../src/i18n/ws/w2.json' with { type: 'json' };

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const feats = (await loadFeatures()).map(x => x.d), features = new Map(feats.map(f => [f.id, f]));
const t = (k, v) => Object.entries(v || {}).reduce((s, [a, b]) => s.replace('{' + a + '}', b), w2.en[k] || k);
const ctx = { t, features, nameOf: (id) => (features.get(id) ? features.get(id).name : id), role: 'admin', tab: 'gantt', canUndo: true, canRedo: true, windows: [], panels: {} };

// ADR 0009 / NAV-005: Model is no header group any more; it stays a command set (toolbars), shown by Schedule > Generate
ok(!GROUPS.some(g => g.id === 'model') && BAR_GROUPS.some(g => g.id === 'model' && !g.tabs.length), 'Model is a toolbar set with no screen, not a header group');
const bars = ribbonModel('model', ctx, {}), { steps, tools } = bars.flow;
ok(steps.map(s => s.id).join() === 'scope,zones,methods,generate,optimize,compare,fourd', 'seven steps: Scope, Zones, Methods, Generate, Optimize, Compare, 4D / Dashboard');
ok(t('ws.model.s_generate') === 'Generate' && t('ws.model.tip') === 'Model-based scheduling: ALICE and Intelligent Scheduling', 'step 4 is "Generate"; the tab tooltip names ALICE and Intelligent Scheduling');
ok(!/\bAI\b|model provider|LLM/i.test(Object.keys(w2.en).filter(k => k.startsWith('ws.model.') || k === 'ws.hdr.h_model').map(k => w2.en[k]).join(' ')), 'nothing on the tab points to AI models');
const all = [...steps.flatMap(s => s.views), ...tools];
const spec = new Map([...MODEL.flatMap(([, v]) => v), ...MODEL_TOOLS].map(e => [e[0], e]));
for (const v of all) {
  const [k, opens, stage] = spec.get(v.key.slice(6));
  if (stage !== 'built') { ok(v.disabled === true && v.reason === 'Coming in ' + stage && v.hint === stage && !v.act, v.testid + ': ' + v.reason); continue; }
  const [id, arg] = opens.split(':'), p = v.act && v.act.props;
  const lands = !arg ? !p : (id === 'F90' ? p.row === arg : p.tab === arg) && v.act.fresh === true;
  ok(!v.disabled && v.act.do === 'open' && v.act.id === id && features.has(id) && lands, v.testid + ' opens ' + opens);
  if (id === 'F90') ok(feats.length && readFileSync(new URL('../src/workspace/logic/planlabFeatures.js', import.meta.url), 'utf8').includes("ad('" + arg + "'"), k + ': F90 has the row ' + arg);
}
ok(new Set(all.map(v => v.testid)).size === all.length, 'every view has its own id (' + all.length + ')');
ok(all.concat(bars.flatMap(c => c.items)).every(v => v.icon.startsWith('p6:') && P6_ICONS[v.icon.slice(3)]), 'every view and toolbar entry has a coloured p6 icon');
ok(bars.map(c => c.id).join() === MODEL_BARS.map(b => b[0]).join() && bars.length === 6, 'six toolbars: Import, IFC, Methods, Generate, Optimize, Export');
const inSteps = new Set(all.map(v => v.key));
ok(bars.flatMap(c => c.items).every(i => inSteps.has(i.key) || i.key === 'model:p6'), 'each toolbar entry is also a step view (both routes), except Export to P6');
const p6 = bars.flatMap(c => c.items).find(i => i.key === 'model:p6');
ok(p6 && p6.act.id === 'F12' && p6.act.props.tab === 'export', 'Export to P6 opens F12 on its export tab');
const keys = Object.keys(w2.en).filter(k => k.startsWith('ws.model.'));
ok(keys.length > 60 && keys.every(k => w2.id[k]) && all.every(v => !v.label.startsWith('ws.')), 'every Model label has English and Indonesian (' + keys.length + ')');
ok(ribbonModel('schedule', ctx, {}).every(c => c.items.every(i => !String(i.key).startsWith('model:') && !String(i.key).startsWith('is:'))), 'the Schedule tab has no Model or Intelligent entry');
const src = (f) => readFileSync(new URL('../src/workspace/windows/' + f, import.meta.url), 'utf8');
ok(/props && props\.tab/.test(src('F185Window.jsx')) && /props\.tab\) === 'ifc'/.test(src('F12Window.jsx')) && /props && props\.row/.test(src('F90Window.jsx')), 'F185 (tab), F12 (tab) and F90 (row) read the deep-link props');
console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
