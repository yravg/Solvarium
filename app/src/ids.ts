// CODE-18: the ids the whole app shares, written out once. Values are the ones already stored in URLs and localStorage:
// never rename one here without a migration.
//   TAB / TABS        header tab ids (main + Lab); the order of the header lives in workspace/logic/headerNav.js
//   tabLabelKey(id)   the i18n key of a tab's label (src/i18n/ws/a11y.js, EN + ID)
//   STORAGE_KEYS      localStorage keys that more than one file reads (scripts/test-ids.mjs keeps them out of other files)

export const TAB = Object.freeze({
  home: 'home', projects: 'projects', dash: 'dash', gantt: 'gantt', data: 'data', agent: 'agent', models: 'models',
  assurance: 'assurance', forensics: 'forensics', risk: 'risk', timecost: 'timecost', reports: 'reports',
  sim: 'sim', how: 'how', drag: 'drag', valid: 'valid', planlab: 'planlab', benchmark: 'benchmark', contract: 'contract', addins: 'addins', community: 'community', tutorials: 'tutorials', teamchat: 'teamchat',
});
export type TabId = (typeof TAB)[keyof typeof TAB];
export const TABS: readonly TabId[] = Object.freeze(Object.values(TAB));
export const tabLabelKey = (id: string): string => 'ws.tab.' + id;

export const STORAGE_KEYS = Object.freeze({
  projects: 'airl.projects.v1',            // project store index; payloads under projects + '.p.<cid>'
  sessions: 'airl.agent.sessions.v1',      // agent chat sessions
  lessons: 'airl.agent.lessons.v1',        // accepted-proposal lessons (knowledge network)
  updates: 'airl.updates.v1',              // updates feed
  wiki: 'airl.wiki.v1',                    // project wiki facts
  scenariosPrefix: 'airl.scenarios.v1:',   // + '<project>|<version>|<name>'
  liveTrainAutoApply: 'airl.liveTrain.autoApply',
  layoutPrefs: 'airl.ws.layout.prefs.v1',
});
