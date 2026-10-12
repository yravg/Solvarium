// TypeSafe Jev as the System One route: wire format, error mapping, health probe, the edit decision (confidence-gated, never
// edits directly) and the model-setup server's /api/llm/decide. A live call runs only when TYPESAFE_API_KEY is set.
import * as E from '../src/engine/engine.js';
import * as A from '../src/agent/agent.js';
import * as ML from '../src/agent/models.js';
import * as S1 from '../src/agent/systemOne.js';
import * as J from '../src/agent/jevEdit.js';
import * as MS from '../modelsetup.mjs';

let fail = 0;
const check = (name, cond, got) => {
  if (!cond) fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${got !== undefined && !cond ? '  → ' + got : ''}`);
};

const p = E.buildConstruction();
const wbs = [...new Set(p.activities.map(a => a.wbs).filter(Boolean))];
const JEV = ML.presetById('typesafe');
const KEY = ['apikey', 'test', 'SECRET', '1234'].join('_'); // built at run time: a literal looks like a live key to secret scanners
const prov = { ...JEV, apiKey: KEY };

// fake Jev (the shapes api.typesafe.ai returns): a noul answers { type, noul: probability }, a choice { type, choice, confidence, probabilities };
// `plan` maps a question name to a bare probability (noul) or { pick, conf } (choice); every request is recorded
const fakeJev = (plan, log = []) => async (url, init) => {
  const body = JSON.parse(init.body);
  log.push({ url, init, body });
  const answers = {};
  for (const [name, q] of Object.entries(body.questions)) {
    const a = plan[name];
    if (a === undefined) continue;
    answers[name] = q.type === 'noul' ? { type: 'noul', noul: a } : { type: 'choice', choice: a.pick, confidence: a.conf, probabilities: { [a.pick]: a.conf } };
  }
  return { ok: true, status: 200, json: async () => ({ model: 'jev-1.13.0', answers, usage: { input_tokens: 40, output_tokens: 0 } }) };
};
// the ask function jevEdit takes: in the app it is modelStore.decide; here a fake wire call
const askWith = (plan, log = [], p = prov) => (state, questions) => S1.askSystemOne(p, state, questions, fakeJev(plan, log), { wait: 0 });
const status = (code, j = {}) => async () => ({ ok: false, status: code, json: async () => j });

// 1. preset: a decision model, never a chat default
check('preset: typesafe is a keyed System One decision provider', JEV.id === 'typesafe' && JEV.kind === 'systemone' && JEV.needsKey && JEV.baseUrl === 'https://api.typesafe.ai/v1' && JEV.model === 'jev-latest');
check('preset: isDecisionProvider tells it from the chat providers', ML.isDecisionProvider(JEV) && !ML.isDecisionProvider(ML.presetById('claude')));

// 2. wire format
{
  const q = { op: S1.choiceQ('Which change?', { a: 'first', b: 'second' }), up: S1.noulQ('Is it up?') };
  const req = S1.systemOneRequest(prov, { request: 'x' }, q);
  check('wire: POST /v1/systemone with a bearer key', req.url === 'https://api.typesafe.ai/v1/systemone' && req.headers.Authorization === 'Bearer ' + KEY && req.headers['Content-Type'] === 'application/json');
  check('wire: model + state + typed questions', req.body.model === 'jev-latest' && req.body.state.request === 'x' && req.body.questions.op.type === 'choice' && req.body.questions.op.criteria.b === 'second' && req.body.questions.up.type === 'noul');
}

// 3. ask: parse + errors read as instructions
{
  const log = [];
  const r = await S1.askSystemOne(prov, { request: 'x' }, { op: S1.choiceQ('q', { a: '1', b: '2' }) }, fakeJev({ op: { pick: 'b', conf: 0.9 } }, log));
  check('ask: answers keep choice, confidence and the model that answered', r.answers.op.choice === 'b' && r.answers.op.confidence === 0.9 && r.model === 'jev-1.13.0' && r.usage.input_tokens === 40);
  const fails = {};
  for (const code of [401, 422, 429, 529]) { try { await S1.askSystemOne(prov, {}, { q: S1.noulQ('q') }, status(code, { detail: 'bad question' }), { wait: 0 }); fails[code] = ''; } catch (e) { fails[code] = e.message; } }
  check('ask: 401 says the key is rejected', /key/i.test(fails[401]) && /401/.test(fails[401]), fails[401]);
  check('ask: 422 carries the validation detail', /bad question/.test(fails[422]), fails[422]);
  check('ask: 429 and 529 say retry later', /rate|overload|later/i.test(fails[429]) && /overload|later/i.test(fails[529]), fails[429] + ' | ' + fails[529]);
  let n = 0; const flaky = async () => (++n === 1 ? { ok: false, status: 529, json: async () => ({}) } : { ok: true, status: 200, json: async () => ({ model: 'm', answers: {}, usage: {} }) });
  await S1.askSystemOne(prov, {}, { q: S1.noulQ('q') }, flaky, { wait: 0 });
  check('ask: one retry on 529 (exponential backoff, SDK default)', n === 2, n);
  let none = ''; try { await S1.askSystemOne({ ...JEV, apiKey: '' }, {}, {}, fakeJev({})); } catch (e) { none = e.message; }
  check('ask: no key stops before any request', /key/i.test(none), none);
}

// 4. health probe + the chat path refuses a decision model
{
  const log = [];
  const h = await ML.providerHealth(prov, fakeJev({ ping: 0.5 }, log));
  check('health: one-question probe, models listed', h.ok && h.models.includes('jev-latest') && log.length === 1 && log[0].url.endsWith('/systemone'), JSON.stringify(h));
  const bad = await ML.providerHealth(prov, status(401));
  check('health: rejected key reads as an instruction', !bad.ok && /key/i.test(bad.detail), bad.detail);
  const nokey = await ML.providerHealth({ ...JEV, apiKey: '' }, fakeJev({}));
  check('health: no key asks for one', !nokey.ok && /key/i.test(nokey.detail));
  let err = ''; try { await ML.callModel(prov, 's', [{ role: 'user', content: 'hi' }], fakeJev({})); } catch (e) { err = e.message; }
  check('chat: a decision model cannot chat', /decision/i.test(err), err);
}

// 5. the edit decision: confidence-gated, scope from the project, number from the wording, flows through the rule engine
{
  const scope = wbs[0], msg = 'please stretch the ' + scope + ' work by 20 percent';
  const ruled = A.resolveEditIntent(p, msg, null, null, {}).kind !== 'unknown';
  const log = [];
  const good = { op: { pick: 'multiply_duration', conf: 0.92 }, scope: { pick: scope, conf: 0.88 }, shorter: 0.05 };
  const r = await J.jevEdit({ project: p, message: msg, ask: askWith(good, log) });
  if (ruled) check('edit: precondition — the paraphrase must be one the rules miss', false, 'rules already parse: ' + msg);
  check('edit: confident op + scope become a checked proposal (x1.2, from the wording)', r && r.r.ok && r.r.kind === 'multiply_duration' && r.r.value === 1.2 && r.r.proposal.edits.length > 0 && r.confidence === 0.88 && r.model === 'jev-1.13.0', JSON.stringify(r && r.toolArgs));
  check('edit: one call; state holds the request, the phases are the options, no key', log.length === 1 && log[0].body.state.request === msg && JSON.stringify(log[0].body.questions.scope).includes(scope) && !JSON.stringify(log[0].body).includes(KEY));
  check('edit: the options are conservative (none of these first)', Object.keys(log[0].body.questions.op.criteria)[0] === 'none_of_these' && Object.keys(log[0].body.questions.scope.criteria)[0] === 'none_of_these');

  const calls = [];
  const sure = await J.jevEdit({ project: p, message: 'Add 50% to the duration of all #Piling activities', ask: askWith(good, calls) });
  check('edit: when the rules already know the edit Jev is not asked', sure === null && calls.length === 0);

  check('edit: low confidence falls through (null)', await J.jevEdit({ project: p, message: msg, ask: askWith({ ...good, op: { pick: 'multiply_duration', conf: 0.4 } }) }) === null);
  check('edit: none_of_these falls through (null)', await J.jevEdit({ project: p, message: msg, ask: askWith({ ...good, op: { pick: 'none_of_these', conf: 0.95 } }) }) === null);
  check('edit: an unclear direction falls through (null)', await J.jevEdit({ project: p, message: msg, ask: askWith({ ...good, shorter: 0.5 }) }) === null);
  check('edit: no number in the wording falls through (Jev does not do numbers)', await J.jevEdit({ project: p, message: 'stretch the ' + scope + ' work by a fifth', ask: askWith(good) }) === null);
  const down = await J.jevEdit({ project: p, message: 'please squeeze the ' + scope + ' work by 20 percent', ask: askWith({ ...good, shorter: 0.93 }) });
  check('edit: shorter makes the factor 0.8 (a small percent is never read as a factor)', down && down.toolArgs.value === 0.8 && down.r.ok && down.r.value === 0.8, JSON.stringify(down && down.toolArgs));
  check('edit: shorter by 100 percent is no edit (null)', await J.jevEdit({ project: p, message: 'please squeeze the ' + scope + ' work by 100 percent', ask: askWith({ ...good, shorter: 0.93 }) }) === null);
  const days = await J.jevEdit({ project: p, message: 'let the ' + scope + ' work overrun by 2 weeks', ask: askWith({ op: { pick: 'add_duration_days', conf: 0.9 }, scope: { pick: scope, conf: 0.9 }, shorter: 0.1 }) });
  check('edit: weeks become working days (2 weeks = +14 d)', days && days.r.kind === 'add_duration_days' && days.r.value === 14 && days.r.ok, JSON.stringify(days && days.toolArgs));
  const early = await J.jevEdit({ project: p, message: 'please start the ' + scope + ' work 3 days sooner', ask: askWith({ op: { pick: 'delay_start', conf: 0.9 }, scope: { pick: scope, conf: 0.9 }, shorter: 0.9 }) });
  check('edit: delay_start never goes earlier (null)', early === null);
  check('edit: a model answer outside the options is ignored (null)', await J.jevEdit({ project: p, message: msg, ask: askWith({ ...good, op: { pick: 'set_resource', conf: 0.99 } }) }) === null);
  check('edit: a phase that is not in the project is ignored (null)', await J.jevEdit({ project: p, message: msg, ask: askWith({ ...good, scope: { pick: 'Nowhere', conf: 0.99 } }) }) === null);
  check('edit: a network error never throws (null)', await J.jevEdit({ project: p, message: msg, ask: async () => { throw new Error('offline'); } }) === null);
  const keyless = [];
  check('edit: without a key nothing is sent (null)', await J.jevEdit({ project: p, message: msg, ask: askWith(good, keyless, { ...prov, apiKey: '' }) }) === null && keyless.length === 0);
}

// 6. model-setup server: key stays on the server, /api/llm/decide proxies a decision
{
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'airl-s1-')), 'model-setup.local.json');
  const log = [];
  const mw = MS.modelSetupMiddleware(file, fakeJev({ op: { pick: 'a', conf: 0.8 }, ping: 0.4 }, log), {});
  const call = (method, url, body, headers = {}) => new Promise((resolve) => {
    const chunks = body ? [Buffer.from(JSON.stringify(body))] : [];
    const req = { method, url, headers, socket: { remoteAddress: '127.0.0.1' }, on(ev, fn) { if (ev === 'data') chunks.forEach(fn); if (ev === 'end') setTimeout(fn, 0); return req; }, destroy() {} };
    const res = { statusCode: 200, setHeader() {}, end(t) { resolve({ status: res.statusCode, json: JSON.parse(t || '{}'), raw: t || '' }); } };
    mw(req, res, () => resolve({ status: 'next' }));
  });
  let r = await call('PUT', '/api/model-setup', { provider: { id: 'typesafe', apiKey: KEY } });
  check('server: saving the Jev key hides it', r.status === 200 && r.json.providers.typesafe.keySet && !r.raw.includes(KEY));
  r = await call('POST', '/api/model-setup/test', { id: 'typesafe' });
  check('server: test connects through the probe', r.json.ok && r.json.cfg.providers.typesafe.connected && !r.raw.includes(KEY), r.raw);
  r = await call('POST', '/api/llm/decide', { id: 'typesafe', state: { request: 'x' }, questions: { op: S1.choiceQ('q', { a: '1', b: '2' }) } });
  check('server: decide returns the answers, never the key', r.status === 200 && r.json.answers.op.choice === 'a' && !r.raw.includes(KEY) && log[log.length - 1].init.headers.Authorization === 'Bearer ' + KEY, r.raw);
  r = await call('POST', '/api/llm/decide', { id: 'claude', state: {}, questions: {} });
  check('server: decide refuses a chat provider', r.status === 400);
  r = await call('POST', '/api/llm/decide', { id: 'typesafe', state: {}, questions: {} }, { 'sec-fetch-site': 'cross-site' });
  check('server: decide blocks cross-site', r.status === 403);
  r = await call('POST', '/api/llm/chat', { id: 'typesafe', system: 's', messages: [{ role: 'user', content: 'hi' }] });
  check('server: chat with a decision model is refused, not sent', r.status === 400 && /decision/i.test(r.raw), r.raw);
  r = await call('PUT', '/api/model-setup', { on: true, providerId: 'typesafe' });
  check('server: a decision model cannot be the chat default', r.status === 400 && /decision/i.test(r.raw), r.raw);
  r = await call('PUT', '/api/model-setup', { provider: { id: 'typesafe', disconnect: true } });
  check('server: Disconnect clears the key', JSON.parse(fs.readFileSync(file, 'utf8')).providers.typesafe.apiKey === '');
}

// 7. live call (opt in): one noul against the real API
if (process.env.TYPESAFE_API_KEY) {
  const live = await S1.askSystemOne({ ...JEV, apiKey: process.env.TYPESAFE_API_KEY }, { request: 'Push the piling start back 5 days' }, { delay: S1.noulQ('Does `request` ask to delay something?') });
  check('live: real Jev answers a noul', typeof live.answers.delay.noul === 'number' && /jev/.test(live.model), JSON.stringify(live));
} else console.log('SKIP  live: set TYPESAFE_API_KEY to call api.typesafe.ai');

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
