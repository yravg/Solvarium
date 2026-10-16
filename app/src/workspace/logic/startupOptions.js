// Workspace options: startup page and web port (Wave D). The values live in api.prefs('F40') (airl.ws.F40.startTab / webPort); util/userPrefs.js reads them eagerly.
//   startTab  the tab a project opens on from the Projects home: 'dash' (the old behaviour), 'gantt' or 'projects' (stay on the home)
//   webPort   the port the hosted viewer and app listen on. A page cannot change the port of the server it runs on: the value only builds the start command
//             (deploy/serve.mjs reads PORT; the Vite dev server is pinned to 33033), so the window labels it as a note for the server start.
export const START_TABS = ['dash', 'gantt', 'projects'];
export const DEFAULT_PORT = 8000; // Help (Spider WEB-server): port 8000 by default
// 'Run the WEB server as startup': only a stored choice, a page cannot start a server
export const normBool = (v) => v === true;
export const normStartTab = (v) => (START_TABS.includes(v) ? v : 'dash');
export const normPort = (v) => (v === '' || v == null || !Number.isFinite(+v) ? DEFAULT_PORT : Math.max(1024, Math.min(65535, Math.round(+v))));
export const webStartCommand = (port, win = false) => (win ? 'set PORT=' + normPort(port) + '&& node deploy\\serve.mjs' : 'PORT=' + normPort(port) + ' node deploy/serve.mjs');
