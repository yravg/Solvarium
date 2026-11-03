import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import Landing from './landing/Landing.jsx';
import { readAccount } from './projects/account.js';
import './styles.css';
import './design/b1.css';
import './design/b1-screens.css';
import './design/ui/ui.css';
import './motion.css';
import { registerFonts } from './i18n/fonts.js';
import { installColResize } from './util/colResize.js';
import { installModalFocus } from './util/modalFocus.js';
import { installMotion } from './util/motion.js';
import { installChunkReload } from './util/chunkReload.js';
import { loadShellStrings } from './workspace/strings.js';

installChunkReload(); // a lazy chunk gone after a deploy reloads the page once
registerFonts();
installColResize();
installModalFocus(); // T-17-14 (QA-18): dialogs trap Tab and give focus back on close
installMotion(); // motion.css exit animations and the sliding tab underline
try { if (Object.keys(localStorage).some(k => /^airl\.ws\.(F39|F40|F50|F56)\./.test(k))) import('./workspace/logic/appearanceBoot.js').catch(() => {}); } catch { /* no storage */ }

// T-15-01: /welcome (or ?landing) is the public landing page; everything else is the app.
const landing = /\/welcome\/?$/.test(location.pathname) || new URLSearchParams(location.search).has('landing');
// DRG-004: /drag is the public in-browser drag tool (no sign-in, no upload), its own lazy chunk; the app shell is not loaded for it.
const dragRoute = /\/drag\/?$/.test(location.pathname);
const root = createRoot(document.getElementById('root'));
// RS-DESK.3: the desktop window runs on 127.0.0.1 (its local server); the update notice is its own lazy chunk and shows nothing elsewhere.
if (location.hostname === '127.0.0.1' && !dragRoute && !landing) import('./desktop/UpdateNotice.jsx').then(m => m.mount(), (e) => console.warn('update notice: ' + e.message));
// docs/roadmap/login-page.md: /login is the sign-in page; a signed-out visitor of the app goes there first (email-link and ?signup params kept).
// Without an accounts API (single-file build, offline, static host) readAccount says 'none' and the app opens as before.
const loginRoute = /\/login\/?$/.test(location.pathname);
const changelogRoute = /\/changelog\/?$/.test(location.pathname);
const account = () => readAccount({ embed: !!window.__AIRL_EMBED__ });
// the late shell strings (menus, Gantt panes, dialogs) load beside the account check; screens redraw when they arrive
const openApp = () => { loadShellStrings().catch(e => console.warn('shell strings: ' + e.message)); return account().then(a => (a.state === 'signed-out' ? location.replace('/login' + location.search) : root.render(<App />))); };
const openLogin = () => account().then(a => (a.state === 'signed-in' ? location.replace('/') : import('./landing/LoginPage.jsx').then(m => root.render(<m.default />))));
if (dragRoute) import('./landing/DragPage.jsx').then(m => root.render(<m.default />));
else if (loginRoute) openLogin();
else if (changelogRoute) import('./help/ChangelogPage.jsx').then(m => root.render(<m.default />));
else if (landing) root.render(<Landing />);
else openApp();
