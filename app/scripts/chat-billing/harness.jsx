// Harness for scripts/test-chat-billing-ui.mjs: the real billing components (src/views/chat/billing) against a stubbed /api/ai/shell
// and a stubbed provider /models probe. ?view=composer|wallet|topup|plans|usage|key|gates|setup|onboarding &me=online|offline|low|out|org
// &streaming=1 &lang=id. window.__mock.topup = 'pending' | 'paid' | 'failed' flips the order status; window.__opened lists payment tabs.
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/styles.css';
import { setLocale } from '../../src/i18n/index.js';
import * as B from '../../src/views/chat/billing/index.js';

const q = new URLSearchParams(location.search);
const view = q.get('view') || 'composer', who = q.get('me') || 'online';
const W = (balance, starter = 0, purchased = 0, monthly = 0) => ({ balance, starter, monthly, purchased, starterExpiresAt: new Date(Date.now() + 9 * 864e5).toISOString() });
const ME = {
  online: { plan: 'free', mode: 'credits', wallet: 'personal', balance: { personal: W(240, 40, 200), org: null }, byok: { status: 'unset', provider: null, hint: null, models: [] } },
  org: { plan: 'free', mode: 'credits', wallet: 'personal', balance: { personal: W(240, 40, 200), org: W(1240, 0, 1240) }, byok: { status: 'connected', provider: 'openrouter', hint: 'sk-or-…a1F9', models: ['a', 'b'] } },
  low: { plan: 'free', mode: 'credits', wallet: 'personal', balance: { personal: W(8, 8, 0), org: null }, byok: { status: 'unset' } },
  out: { plan: 'free', mode: 'credits', wallet: 'personal', balance: { personal: W(0), org: null }, byok: { status: 'unset' } },
  invalid: { plan: 'free', mode: 'byok', wallet: 'personal', balance: { personal: W(240, 40, 200), org: null }, byok: { status: 'invalid', provider: 'openrouter', hint: 'sk-or-…a1F9' } },
};
window.__mock = { topup: 'pending', puts: [], posts: [] };
window.__opened = [];
window.open = (u) => { window.__opened.push(u); return { close() {}, opener: null, location: { set href(v) { window.__opened.push(v); } } }; };
const json = (s, b) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
const realFetch = window.fetch.bind(window);
window.fetch = async (url, init = {}) => {
  const u = String(url), m = (init.method || 'GET').toUpperCase();
  if (u.startsWith('/api/ai/shell/')) {
    const me = ME[who];
    if (!me) return json(404, { error: 'not found' });
    const p = u.slice('/api/ai/shell/'.length);
    if (p === 'me' && m === 'PUT') { const b = JSON.parse(init.body); window.__mock.puts.push(b); Object.assign(me, b); return json(200, me); }
    if (p === 'me') return json(200, me);
    if (p.startsWith('wallet')) return json(200, { ...me.balance.personal, rows: [
      { at: new Date().toISOString(), kind: 'settle', credits: -3, balance: 240, model: 'Auto', note: 'Chat · Delay scenarios' },
      { at: new Date(Date.now() - 864e5).toISOString(), kind: 'purchase', credits: 250, balance: 243, model: null, note: null },
      { at: new Date(Date.now() - 3 * 864e5).toISOString(), kind: 'starter', credits: 50, balance: 50, model: null, note: null }] });
    if (p === 'topup' && m === 'POST') { window.__mock.posts.push(JSON.parse(init.body)); return json(200, { orderId: 'ord-1', invoiceUrl: 'https://checkout.example/inv/ord-1', status: 'pending' }); }
    if (p.startsWith('topup/')) return json(200, { orderId: 'ord-1', status: window.__mock.topup, credits: window.__mock.topup === 'paid' ? 525 : 0 });
    if (p.startsWith('usage/runs')) return json(200, [{ at: new Date().toISOString(), sessionId: 's1', model: 'Auto', inTok: 4100, outTok: 900, credits: 3, steps: [{ name: 'plan', model: 'Auto', tokens: 700, credits: 1 }, { name: 'answer', model: 'Auto', tokens: 4300, credits: 2 }] }]);
    if (p.startsWith('usage')) return json(200, { tiles: { credits: 312, messages: 118, compares: 9 }, perDay: [{ day: 'Oct 25', credits: 10 }, { day: 'Oct 26', credits: 18 }, { day: 'Nov 7', credits: 4 }],
      byModel: [{ model: 'Auto', credits: 143 }, { model: 'Model B', credits: 94 }], byMember: [], bySource: [{ source: 'home', credits: 201 }, { source: 'skill', credits: 15 }] });
    if (p.startsWith('models')) return json(200, [{ id: 'm-a', name: 'Model A', vendor: 'Vendor A', tier: 'standard', vision: false, cost: 1, locked: false }]);
    return json(404, {});
  }
  if (u.startsWith('/api/')) return json(404, { error: 'no server in the harness' }); // model setup: falls back to the browser store
  if (/\/models$/.test(u)) { // provider probe of the key sheet: only the key "good-key-123456789" passes
    const auth = (init.headers && (init.headers.Authorization || init.headers.authorization || init.headers['x-api-key'])) || '';
    return /good-key-123456789/.test(auth) ? json(200, { data: [{ id: 'p-1' }, { id: 'p-2' }] }) : json(401, { error: 'bad key' });
  }
  return realFetch(url, init);
};
if (q.get('lang')) setLocale(q.get('lang'));

const api = { t: (k) => k };
const GATES = [
  { code: 'daily_limit_reached', message: 'You reached today\'s limit of 20 messages on the Free plan. It resets at midnight.', cta: { label: 'Use my API key', action: 'byok' } },
  { code: 'byok_key_invalid', message: 'Your API key was rejected by OpenRouter. Update key or use credits.', cta: { label: 'Fix key', action: 'fixkey' } },
  { code: 'rate_limited', message: 'OpenRouter is rate limiting your key.', cta: { label: 'Use Solvarium credits for this message', action: 'credits-once' } },
  { code: 'upstream_error', message: 'The provider had a problem. Nothing was charged.', cta: null },
  { code: 'compare_limit', message: 'Compare <b>limit</b> & more', cta: { action: 'plans' } },
];

function Page() {
  const [mode, setMode] = React.useState(null);
  const [sheet, setSheet] = React.useState(view === 'composer' ? null : view);
  const [log, setLog] = React.useState([]);
  const add = (x) => setLog(l => [...l, x]);
  const close = () => { setSheet(null); add('closed'); };
  return (
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 880 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }} data-testid="h-bill">
        <B.BillingSwitch api={api} mode={mode || undefined} streaming={q.get('streaming') === '1'} onChange={(x) => { setMode(x); add('mode:' + x); }} />
        <span style={{ flex: 1 }} />
        <B.BalanceChip api={api} onOpen={() => setSheet('wallet')} />
        <B.KeyChip api={api} onOpen={() => setSheet('key')} />
      </div>
      <B.LowBalanceBanner api={api} onTopUp={() => setSheet('topup')} onUseKey={() => add('usekey')} />
      <B.OutOfCredits api={api} onTopUp={() => setSheet('topup')} onUseKey={() => add('usekey')} />
      {view === 'gates' ? GATES.map(g => <B.GateCard key={g.code} api={api} gate={g} onAction={(a) => add('cta:' + a)} />) : null}
      {view === 'toast' ? <B.GateCard api={api} gate={{ code: 'model_not_in_provider', message: 'Switched to Auto — Model X isn\'t available with this key', cta: { label: 'Change key', action: 'fixkey' } }} onAction={(a) => add('cta:' + a)} onDismiss={() => add('dismissed')} /> : null}
      {view === 'setup' ? <div style={{ width: 240 }}><B.SetupBox api={api} user="h@x" /></div> : null}
      {view === 'onboarding' ? <B.Onboarding api={api} user="h@x" onDone={(r) => add('done:' + JSON.stringify(r))} /> : null}
      {sheet === 'wallet' ? <B.WalletSheet api={api} onClose={close} onUpgrade={(t) => add('upgrade:' + t)} onPaid={(p) => add('paid:' + p.credits)} /> : null}
      {sheet === 'topup' ? <B.TopUpSheet api={api} onClose={close} onPaid={(p) => add('paid:' + p.credits)} /> : null}
      {sheet === 'plans' ? <B.PlansSheet api={api} onClose={close} onUpgrade={(t) => add('upgrade:' + t)} /> : null}
      {sheet === 'usage' ? <B.WalletSheet api={api} view="usage" onClose={close} /> : null}
      {sheet === 'key' ? <B.KeySheet api={api} user="h@x" onClose={close} onSaved={(r) => { add('saved:' + r.provider + ':' + r.hint); setSheet(null); }} onRemoved={(p) => add('removed:' + p)} /> : null}
      <pre data-testid="h-log">{log.join('\n')}</pre>
    </div>);
}
createRoot(document.getElementById('root')).render(<Page />);
