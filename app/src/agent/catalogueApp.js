// The browser side of Skedy's feature catalogue (HUB-020): gathers the inputs of agent/catalogue.js from the running app. Loaded on demand by
// state/agentChat.js, only for a "where / how do I / what is" wording, so the catalogue stays out of the initial bundle.
import { buildCatalogue, catalogueAnswer } from './catalogue.js';
import { bestEffort } from '../util/safe.js';
import { buildCommands } from '../workspace/logic/commands.js';
import { MENU } from '../workspace/logic/homeMenu.js';
import { MAIN_TABS } from '../workspace/logic/headerNav.js';
import { allEntries } from '../workspace/logic/whatsNew.js';
import home from '../i18n/ws/home.js';

export function appCatalogue(app, lang) {
  const features = app.wsFeatures ? app.wsFeatures() : [];
  let commands = [];
  try { commands = buildCommands({ app, features, views: MAIN_TABS.map(k => ({ key: k, label: k })), role: app.wsRole ? app.wsRole() : 'planner', projects: [] }); } catch (e) { bestEffort('catalogue: no command list, the records still come from the descriptors')(e); }
  const S = home[lang] || home.en;
  return buildCatalogue({ features, commands, menu: MENU, whatsNew: allEntries(), t: (k) => S[k] || home.en[k] || k, lang });
}

// HUB-020: the catalogue is built once per language and kept on the app (app._catalogue, read again by modelAnswer in state/agentChat.js)
export function catalogueFor(app, msg, locale) {
  const lang = locale === 'id' ? 'id' : 'en';
  try {
    if (!app._catalogue || app._catalogue.lang !== lang) app._catalogue = appCatalogue(app, lang);
    return catalogueAnswer(app._catalogue, msg);
  } catch { return null; } // a broken input leaves the other answers
}
