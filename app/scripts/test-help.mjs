// Help centre, release notes and support (M16). Usage: node scripts/test-help.mjs
import { build } from 'esbuild';
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseChangelog, latestRelease, whatsNewDue, SEEN_KEY } from '../src/help/releases.js';
import { GUIDE_IDS, loadGuides, searchGuides, guideForTab } from '../src/help/guides.js';
import { glossaryGuard } from '../src/i18n/glossary.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const here = dirname(fileURLToPath(import.meta.url));
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const tmp = mkdtempSync(join(here, '../node_modules/.sm-help-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
// Vite's ?raw import → esbuild text loader.
const raw = { name: 'raw', setup(b) { b.onResolve({ filter: /\?raw$/ }, a => ({ path: join(a.resolveDir, a.path.slice(0, -4)) })); b.onLoad({ filter: /\.md$/ }, a => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text' })); } };
// Bundle one .jsx view (React from node_modules) and server-render it.
async function render(file, props, name = 'default') {
  const out = join(tmp, file.replace(/\W/g, '_') + '.mjs');
  const entry = join(tmp, 'entry-' + file.replace(/\W/g, '_') + '.jsx');
  writeFileSync(entry, `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import * as M from ${JSON.stringify(join(here, '..', file).replace(/\\/g, '/'))};
export default (p, n) => renderToStaticMarkup(React.createElement(M[n], p));`);
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.md': 'text' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error', plugins: [raw] });
  return (await import(pathToFileURL(out).href)).default(props, name);
}

console.log('release notes (T-16-04)');
{
  const pkg = JSON.parse(readFileSync(join(here, '../package.json'), 'utf8'));
  const rel = parseChangelog(readFileSync(join(here, '../../CHANGELOG.md'), 'utf8'));
  const latest = latestRelease(rel);
  ok(rel.length >= 2 && rel.every(r => r.version && r.sections.length), 'CHANGELOG.md parses into ' + rel.length + ' releases, each with changes');
  ok(latest && latest.version === pkg.version && /^\d{4}-\d{2}-\d{2}$/.test(latest.date), 'newest release ' + (latest && latest.version) + ' (' + (latest && latest.date) + ') = package.json version ' + pkg.version);
  const s = mem();
  ok(!whatsNewDue('1.1.0', s) && s.getItem(SEEN_KEY) === '1.1.0', 'first-ever load records the version, no notice');
  ok(!whatsNewDue('1.1.0', s), 'same version: no notice');
  ok(whatsNewDue('1.2.0', s) && !whatsNewDue('1.2.0', s), 'after a version bump the notice shows once');
  ok(!whatsNewDue('9', { getItem() { throw new Error('blocked'); } }), 'blocked storage never shows the notice');
  const html = await render('src/help/ReleaseNotes.jsx', { releases: rel, version: pkg.version });
  ok((await render('src/help/HelpHost.jsx', { tab: 'dash' })) === '', 'the help overlay bundles with CHANGELOG.md inlined and stays closed until opened');
  ok(html.includes('data-testid="release-' + pkg.version + '"') && html.includes(latest.date), 'the view lists ' + pkg.version + ' with its date');
}

console.log('help centre guides (T-16-01)');
{
  const read = (loc) => Object.fromEntries(GUIDE_IDS.map(id => [id, readFileSync(join(here, '../src/help/guides', loc, id + '.md'), 'utf8')]));
  const sources = { en: read('en'), id: read('id') };
  const en = loadGuides(sources, 'en'), idg = loadGuides(sources, 'id');
  ok(en.length === 6 && en.every(g => g.title !== g.id && g.sections.length >= 3 && g.sections.every(s => s.body)), 'six English guides, each with a title and at least three sections');
  ok(idg.every((g, i) => g.sections.map(s => s.id).join() === en[i].sections.map(s => s.id).join()), 'every Indonesian guide has the same section anchors as the English one');
  const gl = idg.map((g, i) => [g.id, glossaryGuard(readFileSync(join(here, '../src/help/guides/en', g.id + '.md'), 'utf8'), readFileSync(join(here, '../src/help/guides/id', g.id + '.md'), 'utf8'), [])]).filter(([, r]) => !r.ok);
  ok(!gl.length, 'Indonesian guides keep every glossary term' + (gl.length ? ' · ' + gl.map(([id, r]) => id + ': ' + r.missing.join('/')).join(' | ') : ''));
  ok(loadGuides({ en: sources.en, id: {} }, 'id')[0].title === en[0].title && loadGuides(sources, 'fr')[0].title === en[0].title, 'a missing translation falls back to the English guide');
  const top = (q) => (searchGuides(en, q)[0] || { guide: {} }).guide.id;
  const want = { 'xer': 'import-xer', 'spider': 'import-spider', 'excel': 'import-excel', 'leveling': 'airl-search', 'priority rule': 'airl-search', 'dcma': 'dcma', 'health score': 'dcma', 'templates': 'agent-templates' };
  const bad = Object.entries(want).filter(([q, id]) => top(q) !== id);
  ok(!bad.length, 'each topic finds its guide first: ' + Object.keys(want).join(', ') + (bad.length ? ' · wrong: ' + bad.map(([q]) => q + '→' + top(q)).join(', ') : ''));
  ok(searchGuides(en, 'zzz nothing').length === 0 && searchGuides(en, '').length === 6, 'no match lists nothing; an empty search lists all six');
  ok(top('leveling') === 'airl-search' && searchGuides(idg, 'kesehatan')[0].guide.id === 'dcma', 'Indonesian search works on Indonesian text');
  ok(guideForTab('valid') === 'dcma' && guideForTab('agent') === 'agent-templates' && guideForTab('projects') === 'import-xer' && guideForTab('reports') === null, 'a tab opens its matching guide');
  const html = await render('src/help/HelpTab.jsx', { guides: en, guide: 'airl-search', section: 'search' });
  ok(html.includes('data-testid="help-open-airl-search"') && html.includes('data-section="search"') && (html.match(/data-testid="help-guide-/g) || []).length === 6, 'the help centre opens a guide directly and lists all six in its index');
}

console.log('help links (T-16-02)');
{
  const { openHelp, HELP_EVENT } = await import('../src/help/open.js');
  globalThis.window = new EventTarget();
  const got = []; window.addEventListener(HELP_EVENT, e => got.push(e.detail));
  openHelp('help', 'dcma#score'); openHelp();
  ok(got.length === 2 && got[0].view === 'help' && got[0].section === 'dcma#score' && got[1].section === null, 'openHelp sends the view and guide#section to the overlay; no section = the current tab');
  delete globalThis.window;
  const imp = await render('src/views/ImportPanel.jsx', { s: { kind: 'SPJ', name: 'road.json', rows: [], flags: [], warnings: [] }, onClose() {} });
  const impX = await render('src/views/ImportPanel.jsx', { s: { kind: 'XER', name: 'a.xer', rows: [], flags: [], warnings: [] }, onClose() {} });
  ok(imp.includes('data-testid="help-dot-import-spider"') && impX.includes('data-testid="help-dot-import-xer"'), 'the import panel ? opens the guide for the imported format');
  const hdr = await render('src/views/Header.jsx', { v: { mainTabs: [], labTabs: [], twOpen: true, objChips: [], twEffortChips: [] } });
  ok(hdr.includes('data-testid="help-link"') && hdr.includes('data-testid="help-dot-airl-search"'), 'the header has a Help link, and the ⚙ Search popover a ? to the Search settings guide');
  const src = readFileSync(join(here, '../src/views/ValidationTab.jsx'), 'utf8');
  ok(/SCHEDULE HEALTH<\/span>\s*<HelpDot to="dcma#score" \/>/.test(src), 'Validation schedule health has a ? to the DCMA guide');
}

console.log('support request (T-16-03)');
{
  const sp = await import('../src/help/support.js');
  const ref = sp.reference(Date.UTC(2026, 8, 30, 5), () => 0.5);
  ok(/^SM-2609\d\d-[0-9A-Z]{4}$/.test(ref), 'reference number ' + ref);
  const d = sp.diagnostics({ version: '1.1.0', locale: 'id', tab: 'valid', userAgent: 'UA', project: { activities: 30, resources: 6, calendars: 2 } });
  ok(Object.keys(d).join() === 'app,locale,tab,browser,activities,resources,calendars', 'diagnostics carry versions and counts only, no names or file content');
  const sent = [];
  const a = await sp.sendSupport({ severity: 'blocker', email: 'a@b.c', message: 'Level hangs', includeDiagnostics: false, diag: d }, { transport: async t => sent.push(t) });
  ok(a.ok && a.via === 'app' && sent.length === 1 && sent[0].diagnostics === null && sent[0].ref === a.ref, 'diagnostics unticked: the request goes without them and gets a reference');
  const b = await sp.sendSupport({ severity: 'minor', message: 'x', includeDiagnostics: true, diag: d }, { transport: async t => sent.push(t) });
  ok(JSON.stringify(sent[1].diagnostics) === JSON.stringify(d), 'diagnostics ticked: exactly the previewed fields are sent');
  const c = await sp.sendSupport({ severity: 'major', message: 'Offline question\nmore', includeDiagnostics: true, diag: d }, { online: false });
  ok(c.ok && c.via === 'email' && c.mailto.startsWith('mailto:' + sp.SUPPORT_EMAIL_DRAFT) && decodeURIComponent(c.mailto).includes('Reference: ' + c.ref) && decodeURIComponent(c.mailto).includes('locale: id'), 'offline: email fallback carries the reference, message and diagnostics');
  const f = await sp.sendSupport({ severity: 'major', message: 'y' }, { transport: async () => { throw new Error('down'); } });
  ok(f.via === 'email', 'a failed send falls back to email');
  ok(!(await sp.sendSupport({ message: '  ' })).ok, 'an empty message is not sent');
  const store = mem(); await sp.localOutbox(store)({ ref: 'R1' });
  ok(JSON.parse(store.getItem(sp.OUTBOX_KEY))[0].ref === 'R1', 'the default transport keeps the request in the local outbox');
  ok(sp.SEVERITIES.every(s => s.hours > 0) && sp.SEVERITIES[0].hours < sp.SEVERITIES[3].hours, 'each severity has a response target, blockers first');
  const html = await render('src/help/SupportForm.jsx', { version: '1.1.0', locale: 'en', tab: 'valid', online: true });
  ok(html.includes('data-testid="support-target"') && html.includes('data-testid="support-diag-preview"') && html.includes('app: SchedMate 1.1.0') && html.includes('data-testid="support-draft"'), 'the form shows the response target, the full diagnostics preview and the DRAFT note before sending');
  const off = await render('src/help/SupportForm.jsx', { version: '1.1.0', locale: 'en', tab: 'valid', online: false });
  ok(off !== html, 'offline the send button switches to email');
}

console.log('pricing and billing screens (T-13-02)');
{
  const { sandboxProvider } = await import('../src/billing/checkout.js');
  const lim = readFileSync(join(here, '../src/views/analysis/projects/Limits.jsx'), 'utf8');
  ok(/onClick=\{\(\) => openHelp\('pricing'\)\} data-testid="refusal-upgrade"/.test(lim), 'the refusal dialog Upgrade opens Pricing');
  const st = mem(), pay = sandboxProvider({ storage: st });
  const pr = await render('src/billing/BillingViews.jsx', { provider: pay }, 'Pricing');
  ok(['free', 'pro', 'team'].every(k => pr.includes('data-testid="plan-' + k + '"')) && pr.includes('data-testid="pricing-upgrade"') && pr.includes('data-testid="billing-sandbox"'), 'Pricing shows Free, Pro (Upgrade) and Team (later), with the sandbox note');
  const b0 = await render('src/billing/BillingViews.jsx', { provider: pay }, 'Billing');
  await pay.checkout({ tier: 'pro' });
  const b1 = await render('src/billing/BillingViews.jsx', { provider: pay }, 'Billing');
  const inv = pay.invoices()[0];
  ok(!b0.includes('billing-invoices') && b1.includes('data-testid="invoice-' + inv.id + '"') && b1.includes('data-testid="billing-cancel"') && b1.includes(inv.issuedAt.slice(0, 10)), 'Billing lists the invoice after checkout and offers cancel at period end');
  ok((await render('src/billing/BillingViews.jsx', { provider: pay }, 'Pricing')).includes('data-testid="plan-pro"') && !(await render('src/billing/BillingViews.jsx', { provider: pay }, 'Pricing')).includes('pricing-upgrade'), 'on Pro, Pricing offers Manage instead of Upgrade');
  const host = readFileSync(join(here, '../src/help/HelpHost.jsx'), 'utf8');
  ok(host.includes("['pricing', 'billing.pricing']") && host.includes("['billing', 'billing.billing']"), 'Pricing and Billing open in the help overlay');
}

rmSync(tmp, { recursive: true, force: true });
if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall help checks passed');
