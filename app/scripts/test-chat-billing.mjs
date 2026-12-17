// Chat shell billing, key and onboarding logic (CH04-CH06, docs/requirements/chat-shell.prd.md CHS-012, 050-084):
// pack table and Xendit method rule, low balance, mode switch rules (CHS-062), gate-card mapping for every contract code,
// the onboarding state machine and its per-user storage, the five setup items and three milestones. Pure, no browser.
// Usage: node scripts/test-chat-billing.mjs
import * as L from '../src/views/chat/billing/logic.js';
import { STEPS, SETUP, MILESTONES, readOnboarding, tickOnboarding, tickChecklist, setupProgress, saveOnboardingFlow, onboardingFlowDue, hideSetup, ackAllSet, skipOnboarding } from '../src/onboarding/checklist.js';
import { PLANS, priceFor } from '../src/billing/plans.js';
import strings from '../src/i18n/ws/chatbill.json' with { type: 'json' };

let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

console.log('packs and payment methods (CHS-052, Decision 4, 5)');
{
  ok(L.PACKS.map(p => [p.id, p.rp, p.credits].join(':')).join() === 'p25:25000:250,p50:50000:525,p100:100000:1100,p250:250000:2750', 'four packs: Rp25.000 = 250, Rp50.000 = 525, Rp100.000 = 1.100, Rp250.000 = 2.750');
  ok(L.PACKS.every(p => p.credits >= p.rp / L.CREDIT_RP && p.credits <= Math.floor(p.rp / L.CREDIT_RP * 1.1)), 'one credit is Rp100 and the bonus never passes +10 %');
  ok(L.PACKS.map(p => p.bonus).join() === '0,5,10,10', 'bonus 0 / +5 % / +10 % / +10 %');
  ok(L.methodsFor('p25').join() === 'qris,ewallet,card' && L.methodsFor('p50').join() === 'qris,ewallet,card', 'Rp25.000 and Rp50.000: QRIS, e-wallet and cards, no virtual account');
  ok(L.methodsFor('p100').join() === 'qris,va,ewallet,card' && L.methodsFor('p250').includes('va'), 'virtual account from the Rp100.000 pack');
  ok(!L.methodAllowed('p50', 'va') && L.methodAllowed('p100', 'va') && !L.methodAllowed('p100', 'paypal') && !L.methodAllowed('p999', 'qris'), 'methodAllowed refuses VA under Rp100.000, unknown methods and packs');
  ok(L.fixMethod('p100', 'va') === 'va' && L.fixMethod('p50', 'va') === 'qris', 'a smaller pack moves a chosen VA back to QRIS');
  ok(L.formatRp(25000) === 'Rp25.000' && L.formatRp(250000) === 'Rp250.000' && L.formatRp(0) === 'Rp0', 'rupiah with dot grouping as the board');
  ok(L.formatPackCredits(1100) === '1.100' && L.formatCredits(1240) === '1,240' && L.formatCredits(240) === '240', 'pack credits use dots, balances use commas (board CH04)');
}

console.log('low balance and out of credits (CHS-054, 055)');
{
  ok(L.LOW_BALANCE === 10, 'low balance is below 10 credits');
  ok(L.balanceTone(8, 'credits') === 'warn' && L.balanceTone(10, 'credits') === '' && L.balanceTone(0, 'credits') === 'bad', 'chip: 8 warn, 10 plain, 0 bad');
  ok(L.isLow(9, 'credits') && !L.isLow(10, 'credits') && !L.isLow(0, 'credits') && !L.isLow(5, 'byok'), 'banner at 1-9 in credits mode only, never with a key');
  ok(L.isOut(0, 'credits') && !L.isOut(0, 'byok') && !L.isOut(null, 'credits'), 'out of credits at 0 in credits mode; unknown balance is not out');
  const me = { mode: 'credits', wallet: 'org', balance: { personal: { balance: 40 }, org: { balance: 1240 } } };
  ok(L.walletOf(me) === me.balance.org && L.walletOf(me, 'personal').balance === 40 && L.walletOf({ ...me, balance: { personal: { balance: 3 }, org: null } }).balance === 3, 'walletOf picks the active wallet, personal when there is no org');
  ok(L.walletOf(null) === null, 'offline: no wallet, no invented number');
  const sp = L.split({ balance: 240, starter: 40, monthly: 0, purchased: 200 });
  ok(sp.starter === 17 && sp.paid === 83, 'starter vs purchased bar 17 % / 83 % (board: starter 40 of 50, purchased 200)');
  ok(L.split({ balance: 0, starter: 0, monthly: 0, purchased: 0 }).paid === 0, 'empty wallet: empty bar');
}

console.log('mode switch rules (CHS-062, 063)');
{
  const st = (byok, extra = {}) => ({ current: 'credits', streaming: false, byok, ...extra });
  ok(L.switchMode('byok', st(null)).mode === 'credits' && L.switchMode('byok', st(null)).openKeySheet, 'no key: the key sheet opens and the mode stays on credits');
  ok(L.switchMode('byok', st({ status: 'unset' })).openKeySheet, 'status unset: same');
  const inv = L.switchMode('byok', st({ status: 'invalid' }));
  ok(inv.mode === 'byok' && inv.sendDisabled && !inv.openKeySheet, 'invalid key: key mode allowed, Send off');
  ok(L.switchMode('byok', st({ status: 'connected' })).mode === 'byok' && !L.switchMode('byok', st({ status: 'connected' })).sendDisabled, 'connected: key mode, Send on');
  const lock = L.switchMode('credits', { current: 'byok', streaming: true, byok: { status: 'connected' } });
  ok(lock.mode === 'byok' && lock.locked, 'locked while streaming: the mode does not change');
  ok(L.switchMode('credits', { current: 'byok', streaming: false, byok: { status: 'invalid' } }).mode === 'credits', 'switching to credits is always allowed when idle');
  ok(L.canSend({ mode: 'byok', byok: { status: 'invalid' } }) === false && L.canSend({ mode: 'credits', balance: 0 }) === false && L.canSend({ mode: 'credits', balance: 5 }) && L.canSend({ mode: 'byok', byok: { status: 'connected' } }), 'canSend: off with an invalid key or 0 credits');
  ok(L.canSend({ mode: 'credits', balance: null }), 'offline credits mode keeps the local agent path (no balance known)');
}

console.log('gate cards (CHS-063..067, contract)');
{
  const codes = { insufficient_credits: 402, daily_limit_reached: 429, compare_limit: 429, rate_limited: 429, feature_locked: 403, attachment_limit: 413, concurrent_turn: 409, byok_key_invalid: 401, model_not_in_provider: 409, upstream_error: 502 };
  ok(Object.keys(L.GATES).sort().join() === Object.keys(codes).sort().join() && Object.entries(codes).every(([c, s]) => L.GATES[c].status === s), 'every contract gate code with its HTTP status');
  for (const code of Object.keys(codes)) {
    const msg = 'Server says ' + code + ' <b>as sent</b>';
    const v = L.gateView({ code, message: msg, cta: { label: 'Do it', action: 'topup' } });
    ok(v.message === msg && v.code === code && v.cta.label === 'Do it' && v.cta.action === 'topup' && strings.en[v.titleKey], code + ': message verbatim, one button from cta, a title string');
  }
  ok(L.gateView({ code: 'byok_key_invalid', message: 'x', cta: null }).tone === 'bad' && L.gateView({ code: 'daily_limit_reached', message: 'x', cta: null }).tone === 'warn', 'key rejected is red, the others amber');
  ok(L.gateView({ code: 'model_not_in_provider', message: 'x', cta: null }).toast, 'model_not_in_provider shows as a toast');
  ok(L.gateView({ code: 'upstream_error', message: 'x', cta: null }).cta === null, 'no cta: no button');
  ok(L.gateView({ code: 'rate_limited', message: 'x', cta: { label: 'Go', action: 'delete-everything' } }).cta === null, 'an unknown action never becomes a button');
  ok(L.gateView({ code: 'rate_limited', message: 'x', cta: { action: 'credits-once' } }).cta.labelKey === 'ws.cbill.cta_credits-once', 'a cta without label falls back to the action label');
  ok(L.CTA_ACTIONS.every(a => strings.en['ws.cbill.cta_' + a]), 'every cta action has a fallback label');
  ok(L.gateView({ code: 'brand_new', message: 'Hi', cta: null }).titleKey === 'ws.cbill.g_unknown', 'an unknown code still shows its message');
  ok(L.gateView(null) === null && L.gateView({ code: 'x' }) === null, 'not a gate: nothing');
}

console.log('key sheet providers (Decision 9)');
{
  ok(L.KEY_PROVIDERS.filter(p => p.group === 'popular').map(p => p.name).join() === 'Anthropic,OpenAI,Google Gemini,OpenRouter', 'Popular: Anthropic, OpenAI, Google Gemini, OpenRouter');
  ok(L.KEY_PROVIDERS.filter(p => p.group === 'more').map(p => p.name).join() === 'DeepSeek,9router,TypeSafe Jev,Custom OpenAI-compatible', 'More providers: DeepSeek, 9router, TypeSafe Jev, Custom OpenAI-compatible');
  ok(L.KEY_PROVIDERS.every(p => L.presetOf(p.id)), 'every row is a models.js preset');
  ok(!L.KEY_PROVIDERS.some(p => ['ollama', 'lmstudio', 'claude-login'].includes(p.id)), 'local models and Claude login are not in the list (Settings line instead)');
  ok(L.providerName('openrouter') === 'OpenRouter' && L.providerName('claude') === 'Anthropic' && L.providerName('zzz') === 'zzz', 'chip names as the board');
  ok(L.keyChipText({ status: 'connected', provider: 'openrouter', hint: 'sk-or-…a1F9' }).join(' · ') === 'OpenRouter · sk-or-…a1F9 · connected', 'chip parts: provider, masked hint, state');
  ok(L.keyChipTone({ status: 'invalid' }) === 'bad' && L.keyChipTone({ status: 'connected' }) === 'ok' && L.keyChipTone(null) === 'off', 'chip tone');
  ok(L.maskHint('sk-or-v1-abcdefgh1234a1F9') === 'sk-o…a1F9' && L.maskHint('') === '', 'mask keeps only the ends (models.js keyHint)');
}

console.log('plans (CHS-080..084)');
{
  ok(L.PLAN_ORDER.join() === 'free,plus,pro' && priceFor('plus', 'IDR').amount === 149000 && priceFor('pro', 'IDR').amount === 399000 && PLANS.free.price === 0, 'Free, Plus Rp149.000, Pro Rp399.000 from billing/plans.js');
  ok(L.planPrice('plus') === 'Rp149.000' && L.planPrice('free') === 'Rp0', 'plan prices in rupiah from plans.js');
  ok(L.PLAN_LINES.free.length === 4 && L.PLAN_LINES.plus.length === 4 && L.PLAN_LINES.pro.length === 4 && Object.values(L.PLAN_LINES).flat().every(k => strings.en[k]), 'four lines per plan, all strings exist');
}

console.log('onboarding state machine (CHS-070..079)');
{
  let s = L.obStart();
  ok(L.OB_STEPS.join() === 'welcome,role,tools,help,team,pay,model' && s.step === 0 && s.answers.model === 'auto', 'welcome, six questions, Auto preselected');
  s = L.obReduce(s, { type: 'next' });
  ok(L.obStepId(s) === 'role', 'Set up Skedy opens question 1');
  s = L.obReduce(s, { type: 'pick', key: 'role', value: 'planner' });
  ok(s.answers.role === 'planner' && L.obStepId(s) === 'tools', 'a single-choice tap advances');
  s = L.obReduce(s, { type: 'pick', key: 'tools', value: 'p6' }); s = L.obReduce(s, { type: 'pick', key: 'tools', value: 'excel' });
  ok(s.answers.tools.join() === 'p6,excel' && L.obStepId(s) === 'tools', 'multi-select ticks and stays');
  s = L.obReduce(s, { type: 'pick', key: 'tools', value: 'none' });
  ok(s.answers.tools.join() === 'none', 'None of these clears the other ticks');
  s = L.obReduce(s, { type: 'pick', key: 'tools', value: 'msp' });
  ok(s.answers.tools.join() === 'msp', 'a tool clears None');
  s = L.obReduce(s, { type: 'pick', key: 'tools', value: 'msp' });
  ok(s.answers.tools.length === 0, 'a second tap unticks');
  s = L.obReduce(s, { type: 'pick', key: 'tools', value: 'nope' });
  ok(s.answers.tools.length === 0, 'an unknown option is ignored');
  s = L.obReduce(s, { type: 'next' });
  s = L.obReduce(s, { type: 'pick', key: 'help', value: 'health' }); s = L.obReduce(s, { type: 'pick', key: 'help', value: 'delays' });
  s = L.obReduce(s, { type: 'back' });
  ok(L.obStepId(s) === 'tools' && s.answers.help.join() === 'health,delays', 'Back keeps the earlier answers');
  s = L.obReduce(L.obReduce(s, { type: 'next' }), { type: 'next' });
  s = L.obReduce(s, { type: 'pick', key: 'team', value: 'company' });
  ok(L.obStepId(s) === 'pay' && L.walletFor('company') === 'org' && L.walletFor('team') === 'org' && L.walletFor('me') === 'personal' && L.walletFor(null) === 'personal', 'question 4 decides personal or organisation wallet');
  const k = L.obReduce(s, { type: 'pick', key: 'pay', value: 'key' });
  ok(L.obStepId(k) === 'pay' && k.needKey && k.answers.pay === 'key', 'own key opens the key sheet and waits');
  const k2 = L.obReduce(k, { type: 'keySaved' });
  ok(L.obStepId(k2) === 'model' && !k2.needKey, 'a saved key moves on');
  const k3 = L.obReduce(k, { type: 'keyClosed' });
  ok(L.obStepId(k3) === 'pay' && !k3.needKey && k3.answers.pay === null && L.obResult(L.obReduce(k3, { type: 'skip' })).mode === 'credits', 'closing the sheet stays on question 5 and a later skip keeps credits');
  s = L.obReduce(s, { type: 'pick', key: 'pay', value: 'credits' });
  ok(L.obStepId(s) === 'model', 'credits moves on');
  s = L.obReduce(s, { type: 'pick', key: 'model', value: 'claude-sonnet-5-5' });
  ok(L.obStepId(s) === 'model' && s.answers.model === 'claude-sonnet-5-5' && !s.done, 'the model row selects; Finish ends');
  s = L.obReduce(s, { type: 'next' });
  ok(s.done && !s.skipped, 'Finish');
  const r = L.obResult(s);
  ok(r.wallet === 'org' && r.mode === 'credits' && r.answers.role === 'planner' && r.starts.join() === 'health,delays', 'result: wallet, mode, answers and the Home starts in tick order');
  const sk = L.obReduce(L.obReduce(L.obStart(), { type: 'next' }), { type: 'skip' });
  ok(sk.done && sk.skipped && L.obResult(sk).mode === 'credits', 'Skip ends at any step, credits by default');
  ok(L.obReduce(L.obStart(), { type: 'back' }).step === 0, 'Back on the welcome stays');
  ok(L.obResult(L.obStart({ pay: 'key' })).mode === 'byok', 'own key chosen: key mode');
  ok(L.OB_OPTIONS.role.length === 6 && L.OB_OPTIONS.tools.length === 7 && L.OB_OPTIONS.help.length === 6 && L.OB_OPTIONS.team.length === 3 && L.OB_OPTIONS.pay.length === 2, 'option counts as the board');
}

console.log('checklist: five setup items, three milestones, storage (CHS-012, CH08)');
{
  const st = mem(), a = { user: 'ana@x', st };
  ok(SETUP.join() === 'model,import,health,defmodel,team' && MILESTONES.join() === 'ask,compare,integrate', 'five Solvarium items and three milestones');
  ok(STEPS.join() === 'import,level,optimize,agent', 'the old four steps stay (stored progress compatible)');
  let p = setupProgress(readOnboarding('ana@x', st));
  ok(p.setupDone === 0 && p.next === 'model' && !p.allSet, 'fresh: 0 of 5, next is the first item');
  tickChecklist('model', a); tickOnboarding('import', a);
  p = setupProgress(readOnboarding('ana@x', st));
  ok(p.setupDone === 2 && p.setupTotal === 5 && p.next === 'health', 'old import tick counts: 2 of 5, next Run a health check');
  tickOnboarding('agent', a);
  ok(setupProgress(readOnboarding('ana@x', st)).mileDone === 1, 'the old agent tick fills the Ask Skedy milestone');
  ok(tickChecklist('nope', a).done.nope === undefined, 'unknown items are ignored');
  const legacy = mem(); legacy.setItem('schedmate.onboarding.old@x', JSON.stringify({ done: { import: '2026-01-01T00:00:00.000Z', level: '2026-01-02T00:00:00.000Z' }, demo: false, skipped: false, finishedAt: null }));
  const lr = readOnboarding('old@x', legacy);
  ok(lr.done.level && setupProgress(lr).setupDone === 1 && !onboardingFlowDue(lr), 'a stored record from before reads fine; a returning user is not shown the flow');
  ok(onboardingFlowDue(readOnboarding('new@x', st)), 'a new user is due the flow');
  saveOnboardingFlow({ role: 'planner', tools: [], help: [], team: 'me', pay: 'credits', model: 'auto' }, { user: 'new@x', st, skipped: false });
  const nr = readOnboarding('new@x', st);
  ok(!onboardingFlowDue(nr) && nr.flow.answers.role === 'planner' && nr.flow.skipped === false && readOnboarding('ana@x', st).flow === null, 'answers saved per user; shown once');
  saveOnboardingFlow(null, { user: 'skip@x', st, skipped: true });
  ok(!onboardingFlowDue(readOnboarding('skip@x', st)) && readOnboarding('skip@x', st).flow.skipped, 'a skip also counts as seen');
  for (const k of SETUP) tickChecklist(k, a);
  p = setupProgress(readOnboarding('ana@x', st));
  ok(p.allSet && p.showAllSet, 'five of five: the All set line shows once');
  ackAllSet(a);
  ok(!setupProgress(readOnboarding('ana@x', st)).showAllSet, 'then it goes');
  hideSetup({ user: 'new@x', st });
  ok(readOnboarding('new@x', st).hidden, 'Hide checklist is stored');
  skipOnboarding({ user: 'sk2@x', st }); tickChecklist('health', { user: 'sk2@x', st });
  ok(readOnboarding('sk2@x', st).done.health, 'the new items still fill after the old panel was skipped');
}

console.log('strings');
{
  const ek = Object.keys(strings.en), ik = Object.keys(strings.id);
  ok(ek.length > 100 && ek.length === ik.length && ek.every(k => strings.id[k] && k.startsWith('ws.cbill.')), 'en and id carry the same ws.cbill.* keys (' + ek.length + ')');
  const all = JSON.stringify(strings.en);
  ok(!/Rina|Riverside Build/.test(all), 'no sample person or company names in strings');
}

console.log(fails ? '\n✗ ' + fails + ' of ' + n + ' failed' : '\n✓ chat billing suite passed (' + n + ' checks)');
process.exit(fails ? 1 : 0);
