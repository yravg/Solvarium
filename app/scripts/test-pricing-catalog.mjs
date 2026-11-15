// Pricing catalogue (billing/catalog.js, T-13-01): every option a buyer can choose. Hand-computed checks, no network.
// Self-serve rows are the PLANS / PACKS objects themselves; contract rows equal the GTM price list and the public site;
// unpriced rows are null, never 0; only in-app rows can be bought, and the server refuses every other id with 400 not_buyable.
// Usage: npm run test:pricing-catalog
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { OPTIONS, GROUPS, optionOf, optionsFor, groupOf, contactLink, SALES_CONTACT } from '../src/billing/catalog.js';
import { PLANS, priceFor } from '../src/billing/plans.js';
import { PACKS } from '../src/views/chat/billing/logic.js';
import strings from '../src/i18n/ws/chatbill.js';
import { startCheckout } from '../../server/billing/providers.mjs';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => { const s = JSON.stringify(a) === JSON.stringify(b); ok(s, m + (s ? '' : '  [got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ']')); };
const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const ids = (rows) => rows.map(o => o.id);

console.log('self-serve: the PLANS and PACKS objects, by reference');
{
  ok(optionOf('plus').plan === PLANS.plus && optionOf('plus').prices === PLANS.plus.prices, 'plus is PLANS.plus (same object, same prices table)');
  ok(optionOf('pro').plan === PLANS.pro && optionOf('pro').prices === PLANS.pro.prices, 'pro is PLANS.pro');
  ok(optionOf('free').plan === PLANS.free, 'free is PLANS.free');
  eq([PLANS.plus.prices.USD.amount, PLANS.plus.prices.IDR.amount, PLANS.pro.prices.USD.amount, PLANS.pro.prices.IDR.amount], [11, 149000, 29, 399000], 'final prices unchanged: Plus 11 USD / 149,000 IDR, Pro 29 USD / 399,000 IDR a month');
  eq(PACKS.map(p => [p.id, p.rp, p.credits]), [['p25', 25000, 250], ['p50', 50000, 525], ['p100', 100000, 1100], ['p250', 250000, 2750]], 'packs unchanged (Rp100 a credit, bonus to +10 %)');
  ok(PACKS.every((p, i) => optionOf(p.id).pack === PACKS[i] && optionOf(p.id).prices.IDR.amount === p.rp && !optionOf(p.id).prices.USD), 'each pack row is its PACKS object, priced in IDR only (Xendit)');
  eq(['free', 'plus', 'pro'].map(t => optionOf(t).period), [null, 'month', 'month'], 'periods come from PLANS');
  const b = optionOf('byok');
  ok(b && b.group === 'self' && b.prices.USD.amount === 0 && b.prices.IDR.amount === 0 && b.checkout === 'none', 'own key: no charge in either currency, nothing to check out');
}

console.log('contract tiers: the GTM price list (FX 16,500), draft');
{
  // hand-computed: 1,200 x 16,500 = 19,800,000; 9,000 x 16,500 = 148,500,000; 48,000 x 16,500 = 792,000,000; 6,000 x 16,500 = 99,000,000
  const want = { planner: [1200, 19800000, 'year', 1, true], project_team: [9000, 148500000, 'year', 10, false], enterprise: [48000, 792000000, 'year', 40, false], pilot: [6000, 99000000, 'one-off', null, false] };
  eq(ids(groupOf('contract')), Object.keys(want), 'four contract rows in list order');
  for (const [id, [usd, idr, period, seats, perSeat]] of Object.entries(want)) {
    const o = optionOf(id);
    eq([o.prices.USD.amount, o.prices.IDR.amount, o.period, o.seats, o.perSeat, o.draft, o.checkout, o.prices.IDR.approx], [usd, idr, period, seats, perSeat, true, 'quote', true], id + ': ' + usd + ' USD, ~' + idr + ' IDR, ' + period + ', draft, by quote');
    ok(o.prices.IDR.amount === o.prices.USD.amount * 16500, id + ': IDR = USD x 16,500');
  }
  ok(optionOf('enterprise').from === true && optionOf('pilot').creditDays === 60 && JSON.stringify(optionOf('pilot').weeks) === '[6,8]', 'enterprise is "from"; pilot 6 to 8 weeks, credited within 60 days');
  // the GTM table itself
  const gtm = read('../../docs/plans/landing-gtm-2026-11.md');
  const rows = [...gtm.split('## Price list on the site (annual)')[1].split('\n## ')[0].matchAll(/^\| ([^|]+?) \| ([^|]+?) \| ([^|]+?) \| ([^|]+?) \|$/gm)].slice(1).map(m => m.slice(1)); // drop the header row (the --- row does not match)
  const num = (s) => Number(/([\d,]+)/.exec(s)[1].replace(/,/g, ''));
  eq(rows.map(r => [num(r[1]), Math.round(parseFloat(r[2]) * 1e6)]), Object.values(want).map(w => [w[0], w[1]]), 'USD and IDR (M) columns of the GTM table equal the catalogue');
  const en = strings.en;
  eq([en['ws.cbill.cat_planner_1'], en['ws.cbill.cat_project_team_1'], en['ws.cbill.cat_enterprise_1'], en['ws.cbill.cat_pilot_2']], rows.map(r => r[3]), 'feature lines are the GTM "Core" cells word for word');
  ok(/up to 10 users/.test(rows[1][1]) && /up to 40 users/.test(rows[2][1]) && /6 to 8 weeks/.test(rows[3][1]), 'seat counts and pilot length match the GTM table');
}

console.log('public site: site/public shows the same list');
{
  const html = read('../../site/public/index.html');
  const usd = (k) => num2(new RegExp('data-i18n="' + k + '">USD ([\\d,]+)').exec(html));
  const num2 = (m) => (m ? Number(m[1].replace(/,/g, '')) : NaN);
  eq([usd('pr.a1'), usd('pr.a2'), usd('pr.a3'), num2(/data-i18n="pr.ph">[^<]*USD ([\d,]+)/.exec(html))], [1200, 9000, 48000, 6000], 'USD amounts on the site');
  const idr = (k) => { const m = new RegExp('data-i18n="' + k + '">≈ IDR ([\\d.]+) million').exec(html); return m ? Math.round(parseFloat(m[1]) * 1e6) : NaN; };
  eq([idr('pr.t1i'), idr('pr.t2i'), idr('pr.t3i')], [19800000, 148500000, 792000000], 'IDR approximations on the site');
  ok(/up to 10 users/.test(html) && /up to 40 users/.test(html) && /from<\/small><b data-i18n="pr.a3">/.test(html), 'site seats and "from" on Enterprise');
  ok(/USD 1 = IDR 16,500/.test(html), 'site states the same FX');
}

console.log('Solvarium Cloud: null prices, never 0');
{
  eq(ids(groupOf('cloud')), ['cloud_credits', 'cloud_installers', 'cloud_sync', 'cloud_team', 'cloud_enterprise'], 'five Cloud rows (PRD section 3)');
  ok(groupOf('cloud').every(o => o.prices === null && o.period === null), 'no Cloud row has a price of its own (null, not 0)');
  eq(groupOf('cloud').map(o => o.status), ['packs', 'unpriced', 'unpriced', 'unpriced', 'unpriced'], 'hosted credits are priced by the packs; the rest wait for the owner');
  eq(optionOf('cloud_credits').packs, PACKS.map(p => p.id), 'hosted AI credits = the four packs');
  ok(OPTIONS.every(o => o.prices === null || Object.values(o.prices).every(r => typeof r.amount === 'number' && r.amount >= 0)), 'every price is a number in major units');
  ok(OPTIONS.filter(o => o.status === 'unpriced' || o.status === 'packs').every(o => o.prices === null), 'unpriced means null');
}

console.log('checkout kind per entry');
{
  const kinds = Object.fromEntries(OPTIONS.map(o => [o.id, o.checkout]));
  eq(kinds, { free: 'none', plus: 'in-app', pro: 'in-app', p25: 'in-app', p50: 'in-app', p100: 'in-app', p250: 'in-app', byok: 'none', planner: 'quote', project_team: 'quote', enterprise: 'quote', pilot: 'quote',
    cloud_credits: 'in-app', cloud_installers: 'quote', cloud_sync: 'quote', cloud_team: 'quote', cloud_enterprise: 'quote' }, 'checkout: plans and packs in-app, free and own key none, contract and Cloud by quote');
  eq(GROUPS, ['self', 'contract', 'cloud'], 'three groups');
  ok(OPTIONS.every(o => GROUPS.includes(o.group)) && new Set(ids(OPTIONS)).size === OPTIONS.length, 'ids unique, every row in a group');
}

console.log('optionsFor / optionOf');
{
  const idr = optionsFor('IDR'), usd = optionsFor('USD');
  eq(ids(idr), ['free', 'plus', 'pro', 'p25', 'p50', 'p100', 'p250', 'byok', 'planner', 'project_team', 'enterprise', 'pilot', 'cloud_credits', 'cloud_installers', 'cloud_sync', 'cloud_team', 'cloud_enterprise'], 'IDR: 17 options (everything)');
  eq(ids(usd), ['free', 'plus', 'pro', 'byok', 'planner', 'project_team', 'enterprise', 'pilot', 'cloud_installers', 'cloud_sync', 'cloud_team', 'cloud_enterprise'], 'USD: 12 options (packs and hosted credits are Xendit IDR only)');
  eq(idr.find(o => o.id === 'pro').price, { amount: 399000, currency: 'IDR', approx: false }, 'Pro in IDR: 399,000');
  eq(usd.find(o => o.id === 'plus').price, { amount: 11, currency: 'USD', approx: false }, 'Plus in USD: 11');
  eq(idr.find(o => o.id === 'planner').price, { amount: 19800000, currency: 'IDR', approx: true }, 'Planner in IDR: ~19,800,000');
  eq(idr.find(o => o.id === 'p100').price, { amount: 100000, currency: 'IDR', approx: false }, 'p100 in IDR: 100,000');
  ok(usd.find(o => o.id === 'cloud_sync').price === null, 'Sync has no USD price (null)');
  eq(optionsFor('EUR'), [], 'a currency nobody sells in: empty list');
  ok(optionOf('nope') === null && optionOf('constructor') === null, 'unknown id: null');
  ok(OPTIONS.find(o => o.id === 'plus').price === undefined, 'optionsFor copies rows, OPTIONS stay as defined');
}

console.log('strings and contact');
{
  const en = strings.en, id = strings.id;
  const keys = [...new Set(OPTIONS.flatMap(o => [o.nameKey, ...o.lines]).concat(['contract_h', 'contract_note', 'cloud_h', 'cloud_note', 'a_year', 'per_user_year', 'one_off', 'from', 'approx', 'up_to', 'draft', 'unpriced', 'by_packs', 'talk', 'pilot_cta', 'contact_soon'].map(k => 'ws.cbill.cat_' + k)))];
  eq(keys.filter(k => !en[k] || !id[k]), [], 'every catalogue key has an en and an id string (' + keys.length + ' keys)');
  ok(SALES_CONTACT === null && contactLink('planner') === null, 'no sales address yet: "Talk to us" has no link (shown disabled with a note)');
  eq(contactLink('pilot', 'sales@example.com'), 'mailto:sales@example.com?subject=Solvarium%3A%20pilot', 'with an address: a mailto naming the option');
  ok(contactLink('nope', 'sales@example.com') === null, 'no link for an unknown option');
  const jsx = read('../src/views/chat/billing/Wallet.jsx');
  ok(/aria-disabled="true" aria-describedby="cbill-contact-soon"/.test(jsx) && !/<button[^>]*\sdisabled[\s>][^>]*cbill-talk/.test(jsx), 'the disabled action stays focusable (aria-disabled) and points at the note');
}

console.log('server: only in-app plans check out');
{
  const args = { accountId: 1, email: 'a@b.co', termsVersion: 'terms@1' };
  const refused = OPTIONS.filter(o => !(o.group === 'self' && o.plan && o.checkout === 'in-app'));
  for (const o of refused) {
    for (const country of ['ID', 'US']) {
      let e = null; try { await startCheckout({}, { ...args, tier: o.id, country }); } catch (x) { e = x; }
      if (!(e && e.message === 'not_buyable')) ok(false, o.id + ' in ' + country + ' must be refused');
    }
  }
  ok(true, refused.length + ' non-plan ids refused as not_buyable in IDR and USD (' + ids(refused).join(', ') + ')');
  ok(refused.every(o => priceFor(o.id, 'USD') === null && priceFor(o.id, 'IDR') === null), 'priceFor has no row for any of them');
  const pro = await startCheckout({}, { ...args, tier: 'pro', country: 'ID' }), plus = await startCheckout({}, { ...args, tier: 'plus', country: 'US' });
  ok(pro.amountCents === 39900000 && pro.currency === 'IDR' && plus.amountCents === 1100 && plus.currency === 'USD', 'Pro and Plus still check out as before (sandbox, no keys)');

  const db = await openTestDb(), mailer = memoryMailer();
  const srv = createServer(createApp({ db, mailer, now: () => Date.UTC(2026, 10, 15, 9), appUrl: 'https://app.example' }));
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const P = srv.address().port;
  const call = async (method, path, body, session) => {
    const res = await fetch(`http://127.0.0.1:${P}${path}`, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let json = null; try { json = await res.json(); } catch { /* none */ }
    return { status: res.status, body: json, cookie: res.headers.get('set-cookie') || '' };
  };
  try {
    await call('POST', '/api/auth/link', { email: 'ana@example.com' });
    const token = /signin=([\w-]+)/.exec(mailer.outbox[mailer.outbox.length - 1].text)[1];
    const s = /sm_session=([^;]+)/.exec((await call('POST', '/api/auth/signin', { token, name: 'x' })).cookie)[1];
    const org = (await call('POST', '/api/orgs', { name: 'Org A' }, s)).body.id;
    const co = (tier) => call('POST', `/api/orgs/${org}/billing/checkout`, { email: 'ana@example.com', country: 'ID', termsVersion: 'terms@1', tier }, s);
    for (const tier of ['planner', 'project_team', 'enterprise', 'pilot', 'cloud_team', 'p25']) {
      const r = await co(tier);
      ok(r.status === 400 && r.body && r.body.code === 'not_buyable' && /not on sale/.test(r.body.error || r.body.message || ''), 'POST checkout tier ' + tier + ': 400 not_buyable');
    }
    const r = await co('pro');
    ok(r.status === 200 && r.body.currency === 'IDR' && r.body.amountCents === 39900000, 'POST checkout tier pro: 200 as before');
  } finally { srv.close(); }
}

console.log(fails ? `\n${fails} check(s) FAILED` : '\nall pricing catalogue checks passed');
process.exit(fails ? 1 : 0);
