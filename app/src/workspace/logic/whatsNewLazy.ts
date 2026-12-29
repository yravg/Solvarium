// whatsNew.js is 170 KB of release data: the shell reads only the unseen count, the recent list and the seen marks, so it loads on first use. Before it arrives these answer empty (0 / [] / no marks) and onWnLoad listeners fire once it is there, so menus re-render with the real numbers.
export type WhatsNewModule = typeof import('./whatsNew.js');
let M: WhatsNewModule | null = null;
let P: Promise<WhatsNewModule> | null = null;
const cbs = new Set<() => void>();
export const wnLoad = (): Promise<WhatsNewModule> => P || (P = import('./whatsNew.js').then((m) => { M = m; cbs.forEach(f => f()); return m; }));
export const onWnLoad = (f: () => void): (() => void) => { cbs.add(f); wnLoad(); return () => { cbs.delete(f); }; };
// shortcut: copy of whatsNew.js DEMO (the tour demo project), so UpdatesTour needs no data module; test-whatsnew pins both to the catalog key.
export const DEMO = { key: 'demo-spider-5', code: 'SP-ROAD-5' } as const;
export const unseenCount = (...a: Parameters<WhatsNewModule['unseenCount']>): number => (M ? M.unseenCount(...a) : (wnLoad(), 0));
export const recentEntries = (...a: Parameters<WhatsNewModule['recentEntries']>): ReturnType<WhatsNewModule['recentEntries']> => (M ? M.recentEntries(...a) : (wnLoad(), []));
export const allReleases = (): WhatsNewModule['RELEASES'] => (M ? M.RELEASES : (wnLoad(), []));
export const readSeen = (...a: Parameters<WhatsNewModule['readSeen']>): ReturnType<WhatsNewModule['readSeen']> => (M ? M.readSeen(...a) : (wnLoad(), new Set()));
export const markSeen = (ids: Parameters<WhatsNewModule['markSeen']>[0]): Promise<unknown> => wnLoad().then(m => m.markSeen(ids));
