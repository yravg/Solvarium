// The browser side of Skedy's feature catalogue (HUB-020): gathers the inputs of agent/catalogue.js from the running app. Loaded on demand by
// state/agentChat.js, only for a "where / how do I / what is" wording, so the catalogue stays out of the initial bundle.
import { buildCatalogue, catalogueAnswer, driveSplits } from './catalogue.js';
import { resolveEditIntent } from './agent.js';
import { bestEffort } from '../util/safe.js';
import { buildCommands } from '../workspace/logic/commands.js';
import { MENU } from '../workspace/logic/homeMenu.js';
import { MAIN_TABS } from '../workspace/logic/headerNav.js';
import { paneFeature } from '../workspace/logic/homePane.js';
import { allEntries } from '../workspace/logic/whatsNew.js';
import home from '../i18n/ws/home.json' with { type: 'json' };
import S from '../i18n/ws/catalogue.json' with { type: 'json' };

export function appCatalogue(app, lang, strings = null, features = app.wsFeatures ? app.wsFeatures() : []) {
  let commands = [];
  try { commands = buildCommands({ app, features, views: MAIN_TABS.map(k => ({ key: k, label: k })), role: app.wsRole ? app.wsRole() : 'planner', projects: [] }); } catch (e) { bestEffort('catalogue: no command list, the records still come from the descriptors')(e); }
  const H = home[lang] || home.en;
  return buildCatalogue({ features, commands, menu: MENU, whatsNew: allEntries(), t: (k) => H[k] || home.en[k] || k, lang, strings });
}

// HUB-026: outside English the screens are named from the ws.* string tables; they load here (lazy chunks), only for that language
const tables = () => Promise.all([import('../i18n/ws/first.js'), import('../i18n/ws/late.js'), import('../i18n/ws/lazy.js')])
  .then(ms => ({ en: Object.assign({}, ...ms.map(m => m.default.en)), id: Object.assign({}, ...ms.map(m => m.default.id)) }));

// HUB-025: "open <feature> and <edit>": the first split whose edit the rules read (resolveEditIntent, as a typed request) becomes `go(app)`,
// which opens the feature (on Home in the work pane) and returns the reply with ONE pending proposal; agentChat gates it as an edit first.
function drive(app, cat, msg) {
  if (!app.project) return null;
  for (const d of driveSplits(cat, msg)) {
    const r = resolveEditIntent(app.project, d.edit, null, null, { startDate: app.state && app.state.startDate });
    if (r.kind === 'unknown' || !r.ok) continue;
    const rec = cat.records.find(x => x.id === d.id), name = rec.name.split(': ')[0], L = S[cat.lang] || S.en;
    const text = L['ws.cat.drive'].replace('{name}', name).replace('{id}', rec.id).replace('{summary}', r.summary);
    const reply = { role: 'agent', text, chips: r.chips, matches: r.matches, mode: 'rules', opens: [{ feature: rec.id, name }], catalogue: [rec.id] };
    return { reply, lines: '', ids: [rec.id], go: (a) => { if (a.wsOpen) a.wsOpen(rec.id); return { ...reply, proposal: a.schedule().propose(r.proposal) }; } };
  }
  return null;
}

// HUB-020: the catalogue is built once per language and set of mod / extension windows (MOD-011), kept on the app (app._catalogue, read
// again by modelAnswer in state/agentChat.js). HUB-009: the open pane tab goes with every answer.
export async function catalogueFor(app, msg, locale) {
  const lang = locale === 'id' ? 'id' : 'en';
  try {
    const features = app.wsFeatures ? app.wsFeatures() : [], sig = lang + '|' + features.filter(f => /^x:/.test(f.id)).map(f => f.id).join(',');
    if (!app._catalogue || app._catalogueSig !== sig) { app._catalogue = appCatalogue(app, lang, lang === 'en' ? null : await tables(), features); app._catalogueSig = sig; }
    const cat = app._catalogue, st = app.state || {};
    return drive(app, cat, msg) || catalogueAnswer(cat, msg, { pane: paneFeature(st.ws, st.tab) });
  } catch { return null; } // a broken input leaves the other answers
}
