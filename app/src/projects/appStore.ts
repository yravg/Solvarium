// The app's Projects store for modules not handed one; signed in, a private createStore() knows no version of the open project (aside test 13 Dec 2026).
import { createStore } from './store.ts';

export type ProjectsStoreLike = ReturnType<typeof createStore> | Record<string, any>;

let app: ProjectsStoreLike | null = null;
export const useAppStore = (api: ProjectsStoreLike | null | undefined): void => { app = api || null; };
export const appStoreSet = (): ProjectsStoreLike | null => app;
export const appStore = (E: unknown = null): ProjectsStoreLike => app || createStore({ E, storage: undefined, fetchText: async () => '' });
