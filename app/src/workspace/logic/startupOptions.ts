// Workspace options: startup page and web port (Wave D). The values live in api.prefs('F40') (airl.ws.F40.startTab / webPort); util/userPrefs.js reads them eagerly.
//   startTab  the tab a project opens on from the Projects home: 'dash' (the old behaviour), 'gantt' or 'projects' (stay on the home)
//   webPort   the port the hosted viewer and app listen on. A page cannot change the port of the server it runs on: the value only builds the start command
//             (deploy/serve.mjs reads PORT; the Vite dev server is pinned to 33033), so the window labels it as a note for the server start.
export type StartTab = 'dash' | 'gantt' | 'projects';
export const START_TABS: readonly StartTab[] = ['dash', 'gantt', 'projects'];
export const DEFAULT_PORT = 8000; // Help (Spider WEB-server): port 8000 by default
// 'Run the WEB server as startup': only a stored choice, a page cannot start a server
export const normBool = (v: unknown): boolean => v === true;
export const normStartTab = (v: unknown): StartTab => (START_TABS.includes(v as StartTab) ? (v as StartTab) : 'dash');
export const normPort = (v: unknown): number => (v === '' || v == null || !Number.isFinite(Number(v)) ? DEFAULT_PORT : Math.max(1024, Math.min(65535, Math.round(Number(v)))));
export const webStartCommand = (port: unknown, win = false): string => (win ? 'set PORT=' + normPort(port) + '&& node deploy\\serve.mjs' : 'PORT=' + normPort(port) + ' node deploy/serve.mjs');
