// Help centre, release notes, support, pricing, legal and the landing page (M13, M15, M16). Usage: node scripts/test-help.mjs
import { build } from 'esbuild';
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { allReleases, latestRelease, whatsNewDue, SEEN_KEY } from '../src/help/releases.js';
import { readdirSync } from 'node:fs';
import { GUIDE_IDS, loadGuides, searchGuides, guideForTab } from '../src/help/guides.js';
import { checkAliceExamples } from './test-alice-examples.mjs';
import { glossaryGuard } from '../src/i18n/glossary.ts';
import { rawPlugin } from './lib-esbuild-raw.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const here = dirname(fileURLToPath(import.meta.url));
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const tmp = mkdtempSync(join(here, '../node_modules/.sm-help-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
// Vite's ?raw import → esbuild text loader.
const raw = rawPlugin; // ?raw imports as text, as Vite does (lib-esbuild-raw.mjs)
// Vite's import.meta.glob (the workspace registry the header now reaches) → an empty module map under node.
const glob = { name: 'glob', setup(b) { b.onLoad({ filter: /\.(jsx?|tsx?)$/ }, a => { const t = readFileSync(a.path, 'utf8'); if (!t.includes('import.meta.glob')) return undefined; const loader = a.path.endsWith('.tsx') ? 'tsx' : a.path.endsWith('.ts') ? 'ts' : a.path.endsWith('.jsx') ? 'jsx' : 'js'; return { contents: t.replace(/import\.meta\.glob(?:<[^>]*>)?\(/g, '((..._a) => ({}))('), loader }; }); } };
// Bundle one .jsx view (React from node_modules) and server-render it.
async function render(file, props, name = 'default') {
  const out = join(tmp, file.replace(/\W/g, '_') + '.mjs');
  const entry = join(tmp, 'entry-' + file.replace(/\W/g, '_') + '.jsx');
  writeFileSync(entry, `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import * as M from ${JSON.stringify(join(here, '..', file).replace(/\\/g, '/'))};
export default (p, n) => renderToStaticMarkup(React.createElement(M[n], p));`);
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.md': 'text' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error', plugins: [raw, glob] });
  return (await import(pathToFileURL(out).href)).default(props, name);
}

console.log('release notes (T-16-04)');
{
  const pkg = JSON.parse(readFileSync(join(here, '../package.json'), 'utf8'));
  const notes = join(here, '../release-notes'), rel = allReleases(readdirSync(notes).map(f => readFileSync(join(notes, f), 'utf8')), readFileSync(join(here, '../../CHANGELOG.md'), 'utf8'));
  const latest = latestRelease(rel);
  ok(rel.length >= 2 && rel.every(r => r.version && r.sections.length), 'the notes and CHANGELOG.md parse into ' + rel.length + ' releases, each with changes');
  ok(latest && latest.version === pkg.version && /^\d{4}-\d{2}-\d{2}$/.test(latest.date), 'newest release ' + (latest && latest.version) + ' (' + (latest && latest.date) + ') = package.json version ' + pkg.version);
  const s = mem();
  ok(!whatsNewDue('1.1.0', s) && s.getItem(SEEN_KEY) === '1.1.0', 'first-ever load records the version, no notice');
  ok(!whatsNewDue('1.1.0', s), 'same version: no notice');
  ok(whatsNewDue('1.2.0', s) && !whatsNewDue('1.2.0', s), 'after a version bump the notice shows once');
  ok(!whatsNewDue('9', { getItem() { throw new Error('blocked'); } }), 'blocked storage never shows the notice');
  const html = await render('src/help/ReleaseNotes.tsx', { releases: rel, version: pkg.version });
  ok((await render('src/help/HelpHost.tsx', { tab: 'dash' })) === '', 'the help overlay bundles with the release notes inlined and stays closed until opened');
  ok(html.includes('data-testid="release-' + pkg.version + '"') && html.includes(latest.date), 'the view lists ' + pkg.version + ' with its date');
}

console.log('help centre guides (T-16-01)');
{
  const read = (loc) => Object.fromEntries(GUIDE_IDS.map(id => [id, readFileSync(join(here, '../src/help/guides', loc, id + '.md'), 'utf8')]));
  const sources = { en: read('en'), id: read('id') };
  const en = loadGuides(sources, 'en'), idg = loadGuides(sources, 'id');
  ok(en.length === GUIDE_IDS.length && en.every(g => g.title !== g.id && g.sections.length >= 3 && g.sections.every(s => s.body)), GUIDE_IDS.length + ' English guides, each with a title and at least three sections');
  ok(idg.every((g, i) => g.sections.map(s => s.id).join() === en[i].sections.map(s => s.id).join()), 'every Indonesian guide has the same section anchors as the English one');
  const gl = idg.map((g, i) => [g.id, glossaryGuard(readFileSync(join(here, '../src/help/guides/en', g.id + '.md'), 'utf8'), readFileSync(join(here, '../src/help/guides/id', g.id + '.md'), 'utf8'), [])]).filter(([, r]) => !r.ok);
  ok(!gl.length, 'Indonesian guides keep every glossary term' + (gl.length ? ' · ' + gl.map(([id, r]) => id + ': ' + r.missing.join('/')).join(' | ') : ''));
  ok(loadGuides({ en: sources.en, id: {} }, 'id')[0].title === en[0].title && loadGuides(sources, 'fr')[0].title === en[0].title, 'a missing translation falls back to the English guide');
  const top = (q) => (searchGuides(en, q)[0] || { guide: {} }).guide.id;
  const want = { 'xer': 'import-xer', 'spider': 'import-spider', 'excel': 'import-excel', 'leveling': 'airl-search', 'priority rule': 'airl-search', 'dcma': 'dcma', 'health score': 'dcma', 'templates': 'agent-templates', 'open layout': 'layouts' };
  const bad = Object.entries(want).filter(([q, id]) => top(q) !== id);
  ok(!bad.length, 'each topic finds its guide first: ' + Object.keys(want).join(', ') + (bad.length ? ' · wrong: ' + bad.map(([q]) => q + '→' + top(q)).join(', ') : ''));
  ok(searchGuides(en, 'zzz nothing').length === 0 && searchGuides(en, '').length === GUIDE_IDS.length, 'no match lists nothing; an empty search lists every guide');
  ok(top('leveling') === 'airl-search' && searchGuides(idg, 'kesehatan')[0].guide.id === 'dcma', 'Indonesian search works on Indonesian text');
  ok(guideForTab('valid') === 'dcma' && guideForTab('agent') === 'agent-templates' && guideForTab('projects') === 'import-xer' && guideForTab('reports') === null, 'a tab opens its matching guide');
  const html = await render('src/help/HelpTab.tsx', { guides: en, guide: 'airl-search', section: 'search' });
  ok(html.includes('data-testid="help-open-airl-search"') && html.includes('data-section="search"') && (html.match(/data-testid="help-guide-/g) || []).length === GUIDE_IDS.length, 'the help centre opens a guide directly and lists every guide in its index');
}

console.log('help links (T-16-02)');
{
  const { openHelp, HELP_EVENT } = await import('../src/help/open.js');
  globalThis.window = new EventTarget();
  const got = []; window.addEventListener(HELP_EVENT, e => got.push(e.detail));
  openHelp('help', 'dcma#score'); openHelp();
  ok(got.length === 2 && got[0].view === 'help' && got[0].section === 'dcma#score' && got[1].section === null, 'openHelp sends the view and guide#section to the overlay; no section = the current tab');
  delete globalThis.window;
  const imp = await render('src/views/ImportPanel.tsx', { s: { kind: 'SPJ', name: 'road.json', rows: [], flags: [], warnings: [] }, onClose() {} });
  const impX = await render('src/views/ImportPanel.tsx', { s: { kind: 'XER', name: 'a.xer', rows: [], flags: [], warnings: [] }, onClose() {} });
  ok(imp.includes('data-testid="help-dot-import-spider"') && impX.includes('data-testid="help-dot-import-xer"'), 'the import panel ? opens the guide for the imported format');
  const hdr = await render('src/views/Header.tsx', { app: { state: { tab: 'gantt' }, setState() {} }, v: { stages: [], kpis: [], mainTabs: [], labTabs: [], twOpen: true, objChips: [], twEffortChips: [] } });
  ok(hdr.includes('data-testid="help-link"') && hdr.includes('data-testid="help-dot-airl-search"'), 'the header has a Help link, and the ⚙ Search popover a ? to the Search settings guide');
  const src = readFileSync(join(here, '../src/views/ValidationTab.tsx'), 'utf8');
  ok(/valid_health'\)}<\/h2>\s*<HelpDot to="dcma#score" \/>/.test(src), 'Validation schedule health has a ? to the DCMA guide');
}

console.log('support request (T-16-03)');
{
  const sp = await import('../src/help/support.ts');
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
  ok(c.ok && c.via === 'email' && c.mailto.startsWith('mailto:' + sp.SUPPORT_EMAIL) && decodeURIComponent(c.mailto).includes('Reference: ' + c.ref) && decodeURIComponent(c.mailto).includes('locale: id'), 'offline: email fallback carries the reference, message and diagnostics');
  const f = await sp.sendSupport({ severity: 'major', message: 'y' }, { transport: async () => { throw new Error('down'); } });
  ok(f.via === 'email', 'a failed send falls back to email');
  ok(!(await sp.sendSupport({ message: '  ' })).ok, 'an empty message is not sent');
  const store = mem(); await sp.localOutbox(store)({ ref: 'R1' });
  ok(JSON.parse(store.getItem(sp.OUTBOX_KEY))[0].ref === 'R1', 'the default transport keeps the request in the local outbox');
  ok(sp.SEVERITIES.every(s => s.hours > 0) && sp.SEVERITIES[0].hours < sp.SEVERITIES[3].hours, 'each severity has a response target, blockers first');
  const html = await render('src/help/SupportForm.tsx', { version: '1.1.0', locale: 'en', tab: 'valid', online: true });
  ok(html.includes('data-testid="support-target"') && html.includes('data-testid="support-diag-preview"') && html.includes('app: Solvarium 1.1.0') && html.includes('data-testid="support-draft"'), 'the form shows the response target, the full diagnostics preview and the DRAFT note before sending');
  const off = await render('src/help/SupportForm.tsx', { version: '1.1.0', locale: 'en', tab: 'valid', online: false });
  ok(off !== html, 'offline the send button switches to email');
}

console.log('pricing and billing screens (T-13-02)');
{
  const { sandboxProvider } = await import('../src/billing/checkout.js');
  const lim = readFileSync(join(here, '../src/views/analysis/projects/Limits.tsx'), 'utf8');
  ok(/onClick=\{\(\) => openHelp\('pricing'\)\} data-testid="refusal-upgrade"/.test(lim), 'the refusal dialog Upgrade opens Pricing');
  const st = mem(), pay = sandboxProvider({ storage: st });
  const pr = await render('src/billing/BillingViews.jsx', { provider: pay }, 'Pricing');
  ok(['free', 'pro', 'team'].every(k => pr.includes('data-testid="plan-' + k + '"')) && pr.includes('data-testid="pricing-upgrade"') && pr.includes('data-testid="billing-sandbox"'), 'Pricing shows Free, Pro (Upgrade) and Team (later), with the sandbox note');
  const b0 = await render('src/billing/BillingViews.jsx', { provider: pay }, 'Billing');
  await pay.checkout({ tier: 'pro', termsVersion: 'terms@0.2-draft' });
  const b1 = await render('src/billing/BillingViews.jsx', { provider: pay }, 'Billing');
  const inv = pay.invoices()[0];
  ok(!b0.includes('billing-invoices') && b1.includes('data-testid="invoice-' + inv.id + '"') && b1.includes('data-testid="billing-cancel"') && b1.includes(inv.issuedAt.slice(0, 10)), 'Billing lists the invoice after checkout and offers cancel at period end');
  ok((await render('src/billing/BillingViews.jsx', { provider: pay }, 'Pricing')).includes('data-testid="plan-pro"') && !(await render('src/billing/BillingViews.jsx', { provider: pay }, 'Pricing')).includes('data-testid="pricing-upgrade"'), 'on Pro, Pricing offers Manage instead of Upgrade');
  const free = sandboxProvider({ storage: mem() });
  const idr = await render('src/billing/BillingViews.jsx', { provider: free, country: 'ID' }, 'Pricing');
  const usd = await render('src/billing/BillingViews.jsx', { provider: free, country: 'US' }, 'Pricing');
  ok(idr.includes('399,000 IDR / month') && !idr.includes('29 USD'), 'Pricing shows the Pro price in IDR for an Indonesian buyer');
  ok(usd.includes('29 USD / month') && !usd.includes('IDR'), 'Pricing shows the Pro price in USD for any other country');
  ok(!usd.includes('DRAFT price') && !idr.includes('DRAFT price'), 'prices are final (owner 2026-11-11): no draft note');
  const idrPay = sandboxProvider({ storage: mem() });
  await idrPay.checkout({ tier: 'pro', email: 'a@b.c', termsVersion: 'terms@0.2-draft', country: 'ID' });
  const bIdr = await render('src/billing/BillingViews.jsx', { provider: idrPay }, 'Billing');
  ok(bIdr.includes('399,000 IDR') && bIdr.includes('data-testid="billing-provider"') && bIdr.includes('IDR through sandbox') && bIdr.includes('paid · sandbox'), 'Billing lists the invoice in IDR with its provider and the subscription\'s currency');
  const host = readFileSync(join(here, '../src/help/HelpHost.tsx'), 'utf8');
  ok(host.includes("['pricing', 'billing.pricing']") && host.includes("['billing', 'billing.billing']"), 'Pricing and Billing open in the help overlay');
}

console.log('legal pages (T-13-05)');
{
  const { LEGAL_IDS, loadLegal, acceptance } = await import('../src/help/legal.ts');
  const read = (loc) => Object.fromEntries(LEGAL_IDS.map(id => [id, readFileSync(join(here, '../src/help/legal', loc, id + '.md'), 'utf8')]));
  const sources = { en: read('en'), id: read('id') };
  const en = loadLegal(sources, 'en'), idl = loadLegal(sources, 'id');
  ok(en.length === 3 && en.every(d => d.version && /^\d{4}-\d{2}-\d{2}$/.test(d.effective) && d.draft && d.sections[0].id === 'draft'), 'Terms, Privacy and Licence each carry a version, an effective date and a DRAFT notice first');
  ok(idl.every((d, i) => d.title !== en[i].title && d.version === en[i].version && d.sections.map(s => s.id).join() === en[i].sections.map(s => s.id).join()), 'Indonesian texts match the English sections and share their version');
  ok(acceptance(en) === 'terms@0.2-draft privacy@0.2-draft licence@0.2-draft', 'checkout records the accepted versions: ' + acceptance(en));
  const lv = await render('src/help/LegalView.tsx', { docs: en, doc: 'privacy' });
  ok(lv.includes('data-testid="legal-privacy"') && lv.includes('data-testid="legal-draft"') && lv.includes('0.2-draft') && lv.includes('2026-10-03'), 'the legal page shows the version, effective date and DRAFT tag');
  const { sandboxProvider } = await import('../src/billing/checkout.js');
  const pr = await render('src/billing/BillingViews.jsx', { provider: sandboxProvider({ storage: mem() }), legal: en }, 'Pricing');
  ok(!pr.includes('checkout-accept'), 'Pricing hides the acceptance box until Upgrade is pressed');
  const host = readFileSync(join(here, '../src/help/HelpHost.tsx'), 'utf8'), bv = readFileSync(join(here, '../src/billing/BillingViews.jsx'), 'utf8');
  ok(/key === 'Escape'[^;]*setOpen\(null\)/.test(host), 'Esc closes the modal help overlay (QA w4: it had no keyboard exit and blocked the menus behind it)');
  ok(host.includes("['legal', 'legal.legal']") && /data-testid="checkout-pay" disabled=\{!agreed/.test(bv) && bv.includes("'checkout-legal-' + d.id"), 'legal pages open from the overlay and from checkout, and Pay waits for acceptance');
}

console.log('landing page (T-15-01)');
{
  const E = await import('../src/engine/engine.js');
  const { createDemo, gapPct } = await import('../src/landing/demo.js');
  const t0 = Date.now(), d = createDemo(E);
  const p = E.buildConstruction(), wd = (t) => E.wdBefore(p.calendars[p.defaultCal], t), cpmGrid = E.solveCPM(p).makespan, firstGrid = E.airl(p, E.makeOrder(p, 'LST')).makespan;
  ok(d.cpm === wd(cpmGrid) && d.first === wd(firstGrid) && d.cpm < cpmGrid && d.first > d.cpm && d.name.startsWith('Riverside Depot'), 'the demo levels Riverside Depot in working days of its calendar (C51): CPM bound ' + d.cpm + ' wd (' + cpmGrid + ' d elapsed), serial levelling ' + d.first + ' wd (' + firstGrid + ' d)');
  const seen = [];
  while (!d.done) seen.push(d.step(20).best);
  ok(d.best < d.first && d.best >= d.cpm && seen.every((v, i) => !i || v <= seen[i - 1]) && d.trace.length >= 2, 'the AIRL finish moves towards the bound and never back: ' + d.trace.map(x => x.makespan).join(' → ') + ' (gap ' + gapPct(d.best, d.cpm) + '%)');
  ok(Date.now() - t0 < 5000, 'the full demo runs in ' + (Date.now() - t0) + ' ms, in small steps the page animates');
  const ref = E.createOptimizer(p, { objective: 'time', seed: 7, iters: d.total });
  while (ref.iter < d.total) ref.step();
  ok(d.best === Math.min(d.first, wd(ref.best.res.makespan)), 'the AIRL finish is in working days too: ' + d.best + ' wd (' + ref.best.res.makespan + ' d elapsed), ' + (d.first - d.best) + ' wd saved');
  const html = await render('src/landing/Landing.jsx', { autoRun: false });
  ok(['landing-cpm', 'landing-first', 'landing-best', 'landing-gap', 'landing-open'].every(id => html.includes('data-testid="' + id + '"')) && html.includes(d.cpm + ' wd') && !html.includes(cpmGrid + ' wd'), 'the landing page shows the CPM bound, the serial and AIRL finishes, the gap and an Open SchedMate link; no calendar-day count is labelled wd');
  const main = readFileSync(join(here, '../src/main.jsx'), 'utf8'), src = readFileSync(join(here, '../src/landing/Landing.jsx'), 'utf8') + readFileSync(join(here, '../src/landing/demo.js'), 'utf8');
  ok(/\/welcome/.test(main) && main.includes("has('landing')") && !/projects\/store|localStorage|sessionStorage|fetch\(/.test(src), 'a visitor opens /welcome without signing in; the demo reads no store and saves nothing');
}

console.log('alice example guides (G45)');
checkAliceExamples(ok);

rmSync(tmp, { recursive: true, force: true });
if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall help checks passed');
