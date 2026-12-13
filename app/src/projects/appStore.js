// The app's Projects store for modules not handed one; signed in, a private createStore() knows no version of the open project (aside test 13 Dec 2026).
import { createStore } from './store.js';

let app = null;
export const useAppStore = (api) => { app = api || null; };
export const appStoreSet = () => app;
export const appStore = (E = null) => app || createStore({ E, fetchText: async () => '' });
