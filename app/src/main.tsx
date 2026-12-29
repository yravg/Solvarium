import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import Landing from './landing/Landing.tsx';
import { selectAccountPreferences } from './projects/accountPreferences.ts';
import { readAccount } from './projects/account.ts';
import './styles.css';
import './design/b1.css';
import './design/b1-screens.css';
import './design/ui/ui.css';
import './motion.css';
import './tutorials/stage/kit/motion/WorkflowScenarios.css';
import { registerFonts } from './i18n/fonts.ts';
import { installColResize } from './util/colResize.ts';
import { installModalFocus } from './util/modalFocus.ts';
import { installAppDialogHost } from './views/AppDialogHost.tsx';
import { installMotion } from './util/motion.ts';
import { installChunkReload } from './util/chunkReload.ts';
import { migrateSchedmateStorage } from './util/storageMigrate.ts';
import { loadShellStrings } from './workspace/strings.js';
import './workspace/spidermode/Bar.tsx'; // registers the Spider Mode menu bar with the Mode switch (logic/modes.js registerMenuBar)

interface BootWindow extends Window {
  __SOLV_DEMO__?: boolean;
  __AIRL_EMBED__?: boolean;
}

const bootWin = window as BootWindow;

migrateSchedmateStorage();
installChunkReload(); // a lazy chunk gone after a deploy reloads the page once
registerFonts();
installColResize();
installModalFocus(); // T-17-14 (QA-18): dialogs trap Tab and give focus back on close
installAppDialogHost();
installMotion(); // motion.css exit animations and the sliding tab underline
try { if (Object.keys(localStorage).some((k) => /^airl\.ws\.(F39|F40|F50|F56)\./.test(k))) import('./workspace/logic/appearanceBoot.ts').catch(() => {}); } catch { /* no storage */ }

// T-15-01: /welcome (or ?landing) is the public landing page; everything else is the app.
const landing = /\/welcome\/?$/.test(location.pathname) || new URLSearchParams(location.search).has('landing');
// DRG-004: /drag is the public in-browser drag tool (no sign-in, no upload), its own lazy chunk; the app shell is not loaded for it.
const dragRoute = /\/drag\/?$/.test(location.pathname);
const root = createRoot(document.getElementById('root')!);
// docs/roadmap/login-page.md: /login is the sign-in page; a signed-out visitor of the app goes there first (email-link and ?signup params kept).
// Without an accounts API (single-file build, offline, static host) readAccount says 'none' and the app opens as before.
const loginRoute = /\/login\/?$/.test(location.pathname);
const changelogRoute = /\/changelog\/?$/.test(location.pathname);
const demoRoute = /^\/demo(\/|$)/.test(location.pathname);
if (demoRoute) {
  bootWin.__SOLV_DEMO__ = true;
  if (typeof window.fetch === 'function') {
    const rawFetch = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const u = typeof input === 'string' ? input : (input instanceof URL ? input.href : (input && input.url) || '');
      if (/^\/api(\/|$)/.test(u) || (u.startsWith(location.origin + '/api/'))) return Promise.reject(new TypeError('demo sandbox'));
      return rawFetch(input, init);
    };
  }
}
const account = () => readAccount({ embed: !!bootWin.__AIRL_EMBED__ || demoRoute });
// the late shell strings (menus, Gantt panes, dialogs) load beside the account check; screens redraw when they arrive
const openApp = () => {
  loadShellStrings().catch((e: unknown) => console.warn('shell strings: ' + ((e as { message?: string })?.message ?? String(e))));
  return demoRoute ? root.render(<App />) : account().then(async (a) => {
    if (a.state === 'signed-out') return location.replace('/login' + location.search);
    await selectAccountPreferences(a.me?.user?.id);
    root.render(<App />);
  });
};
const openLogin = () => account().then((a) => (a.state === 'signed-in' ? location.replace('/') : import('./landing/LoginPage.tsx').then((m) => root.render(<m.default />))));
const guestToken = /^#client-review=([a-zA-Z0-9]{16,48})$/.exec(location.hash)?.[1];
if (guestToken) import('./projects/GuestReview.tsx').then((m) => root.render(<m.default token={guestToken} />));
else if (new URLSearchParams(location.search).get('whatif') === '1') {
  import('./views/whatif/WhatIfLab.tsx').then((m) => root.render(<m.default />));
} else if (dragRoute) import('./landing/DragPage.tsx').then((m) => root.render(<m.default />));
else if (loginRoute) openLogin();
else if (changelogRoute) import('./help/ChangelogPage.tsx').then((m) => root.render(<m.default />));
else if (landing) root.render(<Landing />);
else openApp();
