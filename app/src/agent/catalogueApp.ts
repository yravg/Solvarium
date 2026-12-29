// The browser side of Skedy's feature catalogue (HUB-020): gathers the inputs of agent/catalogue.js from the running app. Loaded on demand by
// state/agentChat.ts, only for a "where / how do I / what is" wording, so the catalogue stays out of the initial bundle.
import { buildCatalogue, catalogueAnswer, driveSplits } from './catalogue.ts';
import { resolveEditIntent } from './agent.js';
import { bestEffort } from '../util/safe.ts';
import { buildCommands } from '../workspace/logic/commands.js';
import { MENU } from '../workspace/logic/homeMenu.ts';
import { MAIN_TABS } from '../workspace/logic/headerNav.js';
import { paneFeature } from '../workspace/logic/homePane.js';
import { allEntries } from '../workspace/logic/whatsNew.js';
import home from '../i18n/ws/home.json' with { type: 'json' };
import S from '../i18n/ws/catalogue.json' with { type: 'json' };

const homeStrings = home as Record<string, Record<string, string>>;
const catStrings = S as Record<string, Record<string, string>>;

export function appCatalogue(app: Record<string, any>, lang: string, strings: Record<string, Record<string, string>> | null = null, features: Record<string, any>[] = app.wsFeatures ? app.wsFeatures() : []): Record<string, any> {
  let commands: unknown[] = [];
  try { commands = buildCommands({ app, features, views: MAIN_TABS.map((k: string) => ({ key: k, label: k })), role: app.wsRole ? app.wsRole() : 'planner', projects: [] }); } catch (e) { bestEffort('catalogue: no command list, the records still come from the descriptors')(e); }
  const H = homeStrings[lang] || homeStrings.en;
  return (buildCatalogue as (opts: Record<string, any>) => Record<string, any>)({ features, commands, menu: MENU, whatsNew: allEntries(), t: (k: string) => H[k] || homeStrings.en[k] || k, lang, strings });
}

// HUB-026: outside English the screens are named from the ws.* string tables; they load here (lazy chunks), only for that language
const tables = (): Promise<{ en: Record<string, string>; id: Record<string, string> }> => Promise.all([import('../i18n/ws/first.ts'), import('../i18n/ws/late.ts'), import('../i18n/ws/lazy.ts')])
  .then(ms => ({ en: Object.assign({}, ...ms.map(m => (m.default as Record<string, any>).en)), id: Object.assign({}, ...ms.map(m => (m.default as Record<string, any>).id)) }));

// HUB-025: "open <feature> and <edit>": the first split whose edit the rules read (resolveEditIntent, as a typed request) becomes `go(app)`,
// which opens the feature (on Home in the work pane) and returns the reply with ONE pending proposal; agentChat gates it as an edit first.
function drive(app: Record<string, any>, cat: Record<string, any>, msg: string): Record<string, any> | null {
  if (!app.project) return null;
  for (const d of driveSplits(cat, msg)) {
    const r = resolveEditIntent(app.project, d.edit, null, null, { startDate: app.state && app.state.startDate });
    if (r.kind === 'unknown' || !r.ok) continue;
    const rec = cat.records.find((x: { id: string }) => x.id === d.id), name = rec.name.split(': ')[0], L = catStrings[cat.lang] || catStrings.en;
    const text = L['ws.cat.drive'].replace('{name}', name).replace('{id}', rec.id).replace('{summary}', r.summary || '');
    const reply = { role: 'agent', text, chips: r.chips, matches: r.matches, mode: 'rules', opens: [{ feature: rec.id, name }], catalogue: [rec.id] };
    return { reply, lines: '', ids: [rec.id], go: (a: Record<string, any>) => { if (a.wsOpen) a.wsOpen(rec.id); return { ...reply, proposal: a.schedule().propose(r.proposal) }; } };
  }
  return null;
}

// HUB-020: the catalogue is built once per language and set of mod / extension windows (MOD-011), kept on the app (app._catalogue, read
// again by modelAnswer in state/agentChat.ts). HUB-009: the open pane tab goes with every answer.
export async function catalogueFor(app: Record<string, any>, msg: string, locale?: string | null): Promise<Record<string, any> | null> {
  const lang = locale === 'id' ? 'id' : 'en';
  try {
    const features: Array<{ id: string }> = app.wsFeatures ? app.wsFeatures() : [], sig = lang + '|' + features.filter(f => /^x:/.test(f.id)).map(f => f.id).join(',');
    if (!app._catalogue || app._catalogueSig !== sig) { app._catalogue = appCatalogue(app, lang, lang === 'en' ? null : await tables(), features); app._catalogueSig = sig; }
    const cat = app._catalogue, st = app.state || {};
    return drive(app, cat, msg) || catalogueAnswer(cat, msg, { pane: paneFeature(st.ws, st.tab) });
  } catch { return null; } // a broken input leaves the other answers
}
