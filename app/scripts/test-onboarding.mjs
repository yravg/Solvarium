// Onboarding checklist (T-15-04, T-15-05): steps stored per user, ticked by app events, demo fallback,
// skip and restart, the panel render, and the App.jsx wiring of the four events.
// Usage: npm run test:onboarding
import { appSource } from './appSource.mjs';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, readFileSync } from 'fs';
import { join } from 'path';
import { pathToFileURL, fileURLToPath } from 'url';
import { STEPS, readOnboarding, tickOnboarding, skipOnboarding, restartOnboarding, onboardingVisible, onboardingProgress } from '../src/onboarding/checklist.js';
import en from '../src/i18n/en.js';
import id from '../src/i18n/id.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

console.log('checklist state (T-15-04)');
{
  const st = mem();
  const a = { user: 'ana@x', st }, b = { user: 'budi@x', st };
  ok(STEPS.join() === 'import,level,optimize,agent', 'four steps: import, level, optimize, ask the agent');
  ok(onboardingVisible(readOnboarding('ana@x', st)) && onboardingProgress(readOnboarding('ana@x', st)) === 0, 'a first-time user sees the checklist with nothing ticked');
  tickOnboarding('level', a);
  tickOnboarding('level', a);
  ok(onboardingProgress(readOnboarding('ana@x', st)) === 1 && onboardingProgress(readOnboarding('budi@x', st)) === 0, 'ticks are stored per user; a repeat tick counts once');
  tickOnboarding('import', { ...a, demo: true });
  ok(readOnboarding('ana@x', st).demo && readOnboarding('ana@x', st).done.import, 'choosing the Riverside Depot demo ticks import');
  tickOnboarding('optimize', a); tickOnboarding('agent', a);
  const done = readOnboarding('ana@x', st);
  ok(done.finishedAt && !onboardingVisible(done), 'all four ticked: finished, not shown again');
  skipOnboarding(b);
  ok(!onboardingVisible(readOnboarding('budi@x', st)), 'a skipped checklist is not shown again');
  tickOnboarding('import', b);
  ok(!readOnboarding('budi@x', st).done.import, 'no ticks after a skip');
  restartOnboarding(b);
  ok(onboardingVisible(readOnboarding('budi@x', st)) && onboardingProgress(readOnboarding('budi@x', st)) === 0, 'restart shows it again from the start');
  ok(onboardingVisible(readOnboarding('x', { getItem: () => { throw new Error('blocked'); } })), 'blocked storage: the checklist still shows');
  ok(tickOnboarding('nope', a) && !readOnboarding('ana@x', st).done.nope, 'an unknown step is ignored');
}

console.log('tour launch');
const tmp = mkdtempSync(fileURLToPath(new URL('../node_modules/.onb-', import.meta.url))); // inside the app so the bundle resolves react
try {
  const entry = fileURLToPath(new URL('../src/onboarding/TourLaunch.jsx', import.meta.url));
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'p.mjs'), jsx: 'automatic', external: ['react', 'react-dom'], logLevel: 'silent', loader: { '.md': 'text' } });
  const { createRequire } = await import('module');
  const req = createRequire(import.meta.url);
  const React = req('react'), { renderToStaticMarkup } = req('react-dom/server');
  const { default: TourLaunch } = await import(pathToFileURL(join(tmp, 'p.mjs')).href);
  const html = renderToStaticMarkup(React.createElement(TourLaunch, { app: { setState() {} } }));
  ok(html.includes('data-tour="take-tour"') && html.includes(en['tour.take']) && !html.includes('data-testid="onboarding"'), 'header button, no floating checklist');
} finally { rmSync(tmp, { recursive: true, force: true }); }

console.log('events wired in App.jsx (T-15-05) and strings');
{
  const app = appSource();
  const body = (name) => { const i = app.indexOf('\n  ' + name + '('); return i < 0 ? '' : app.slice(i, app.indexOf('\n  }', i)); };
  ok(/tickOnboarding\('level'/.test(body('runLevel')), 'levelling ticks "level"');
  ok(/tickOnboarding\('optimize'/.test(body('runOptimize')), 'optimizing ticks "optimize"');
  ok(/tickOnboarding\('import'/.test(app) && /tickOnboarding\('agent'/.test(app), 'an import and an agent question tick their steps');
  ok(!app.includes('OnboardingPanel') && readFileSync(new URL('../src/workspace/ShellChrome.jsx', import.meta.url), 'utf8').includes('<TourLaunch'), 'the checklist card is gone; the header mounts Take a tour');
  const keys = Object.keys(en).filter(k => k.startsWith('onb.'));
  ok(keys.length >= 8 && keys.every(k => id[k] && id[k] !== en[k]), 'every onb.* string exists in English and Indonesian (' + keys.length + ')');
}

console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ onboarding suite passed');
process.exit(fails ? 1 : 0);
