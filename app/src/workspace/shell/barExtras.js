// The menu-bar states that need big modules: Action > Script (the script library read through the command registry) and the
// Project menu (access rights, norm books, data transfer). A lazy chunk (barLazy.js loads it right after the first paint and
// before a menu opens), so the command system is not in the entry.
export { scriptState } from '../logic/scriptRun.js';
export { menuState as projectMenuState } from '../logic/projectMenu.js';
