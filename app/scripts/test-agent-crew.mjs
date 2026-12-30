// F51 named crew in the chat agent: "make the concrete crew 5 laborers" resolves a NAMED crew (workspace/logic/crews.js readCrews) to a
// crews.setCrew proposal with Accept / Reject; AGT-003 auto mode applies it through the same agentDecide path. EN + ID.
// Pure logic + headless App (agent-harness.mjs); no client data.
import fs from 'fs';
import { loadKit } from './agent-harness.mjs';
import * as A from '../src/agent/agent.ts';
import * as CR from '../src/workspace/logic/crews.ts';
import * as SP from '../src/io/spider.js';
import { build, act } from './spider-synth.mjs';
import { readSpiderResourceModel } from '../src/analysis/parity/spiderRsc.ts';

let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + got : '')); if (!c) fails++; };
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (f, ms, ...a) => realTimeout(f, Math.min(ms || 0, 1), ...a);

const { makeApp, E } = await loadKit();
// Riverside demo + crew CONC (Concrete crew) = CRP 1 + LAB 2 on four activities; A9 has started
const base = () => {
  let p = E.datasets.construction();
  p = CR.addCrew(p, { code: 'CONC', name: 'Concrete crew', members: [{ code: 'CRP', units: 1 }, { code: 'LAB', units: 2 }] }).project;
  for (const a of ['A9', 'A10', 'A12', 'A13']) p = CR.assignCrew(p, a, 'CONC').project;
  return { ...p, activities: p.activities.map(a => (a.id === 'A9' ? { ...a, status: 'Active' } : a)) };
};
const req = (p, id) => p.activities.find(a => a.id === id).req;
const mk = (project = base(), chatMode = 'agent') => {
  const app = makeApp(project, { startDate: '2024-07-01' });
  app.agentAnalysis = async () => null; app.state.agent.chatMode = chatMode;
  app.undos = []; app.snapUndo = (l) => app.undos.push(l);
  return app;
};
const ask = async (app, q) => { const n = app.state.agent.msgs.length; await app.agentSend(q); return app.state.agent.msgs.slice(n).filter(m => m.role === 'agent'); };

console.log('Parse: a named crew + a member quantity -> a crew change, EN and ID');
{
  const p = base();
  const en = A.parseStructural(p, 'make the concrete crew 5 laborers');
  ok(en && en.type === 'crew' && en.crew === 'CONC' && en.member === 'LAB' && en.units === 5 && !en.error, 'EN: concrete crew -> CONC, LAB 5', JSON.stringify(en));
  for (const q of ['Set crew CONC to 5 Laborers', 'change #CONC to have 5 laborers', 'Make the Concrete crew with 5 labourers', 'ubah kru Concrete jadi 5 Laborers', 'jadikan regu CONC 5 laborers']) {
    const s = A.parseStructural(p, q);
    ok(s && s.type === 'crew' && s.crew === 'CONC' && s.units === 5, q, JSON.stringify(s));
  }
  ok(A.parseStructural(p, 'make the concrete crew 5 days longer') === null || A.parseStructural(p, 'make the concrete crew 5 days longer').type !== 'crew', 'a duration wording is not a crew change');
  ok(!(A.parseStructural(p, 'make the steel crew 10% faster') || {}).type, 'no F51 crew named "steel": the resource wording is untouched');
  ok(!(A.parseStructural(p, 'Ground slab A needs 3 laborers') || {}).type, 'activity crew demand still goes through the edit path');
  const nm = A.parseStructural(p, 'make the concrete crew 5 plumbers');
  ok(nm && nm.error && /Concrete crew/.test(nm.error) && /plumbers|member/i.test(nm.error), 'unknown member: asks, does not guess', JSON.stringify(nm));
  const cap = A.parseStructural(p, 'make the concrete crew 9 laborers');
  ok(cap && cap.error && /capacity is 8/.test(cap.error), 'a quantity above the resource capacity is refused', JSON.stringify(cap));
  const same = A.parseStructural(p, 'make the concrete crew 2 laborers');
  ok(same && same.error && /already/.test(same.error), 'no change: says so', JSON.stringify(same));
  const none = A.parseStructural(E.datasets.construction(), 'make the concrete crew 5 laborers');
  ok(!none || !none.type, 'a project without that crew falls through (no crew change)');
}

console.log('Proposal: change list, nothing applied until Accept');
{
  const p = base(), s = A.parseStructural(p, 'make the concrete crew 5 laborers'), sp = A.buildStructuralProposal(p, s);
  ok(sp.structural.type === 'crew' && sp.rows.length === 4 && sp.rows.slice(1).every(r => r.before === '2' && r.after === '5' && r.field === 'crew · CONC · Laborers'), 'one row per activity that takes the new members (A9 started: frozen, not listed)', JSON.stringify(sp.rows));
  ok(/Concrete crew/.test(sp.summary) && /A9/.test(sp.summary) && /started|frozen|keeps/i.test(sp.summary), 'the summary names the crew and the started activity that keeps the old members', sp.summary);
  const after = A.applyStructural(p, sp.structural);
  ok(req(after, 'A10').LAB === 9 && req(after, 'A9').LAB === 6 && req(p, 'A10').LAB === 6, 'applyStructural: A10 LAB 6 -> 9 (crew 2 -> 5), A9 untouched, original untouched', JSON.stringify([req(after, 'A10'), req(after, 'A9'), req(p, 'A10')]));
}

console.log('Chat: proposal card with Accept / Reject; Accept = one undo, a scenario, the crew changes');
{
  const app = mk(), p0 = app.project;
  const [m] = await ask(app, 'make the concrete crew 5 laborers');
  ok(m && m.proposal && m.proposal.status === 'pending' && m.proposal.structural && m.proposal.structural.type === 'crew', 'a pending proposal card', JSON.stringify(m && m.text));
  ok(app.project === p0 && app.undos.length === 0, 'nothing applied before Accept');
  app.agentDecide(m.t, true);
  ok(req(app.project, 'A10').LAB === 9 && req(app.project, 'A9').LAB === 6, 'Accept: the crew is now 5 laborers on the future activities', JSON.stringify(req(app.project, 'A10')));
  ok(CR.readCrews(app.project)[0].members.find(x => x.code === 'LAB').units === 5, 'readCrews shows LAB 5');
  ok(app.undos.length === 1 && app.state.agent.msgs.find(x => x.proposal).proposal.status === 'accepted', 'one Undo step, card accepted');
  ok(app.updates.some(u => u.kind === 'accepted'), 'the updates feed has it');
  const app2 = mk(); const [m2] = await ask(app2, 'make the concrete crew 5 laborers'); app2.agentDecide(m2.t, false);
  ok(app2.project === base() || req(app2.project, 'A10').LAB === 6, 'Reject: schedule unchanged');
}

console.log('Chat (ID): Indonesian wording reaches the same proposal');
{
  const app = mk(); const [m] = await ask(app, 'ubah kru Concrete jadi 5 Laborers');
  ok(m && m.proposal && m.proposal.structural && m.proposal.structural.crew === 'CONC', 'ID proposal', JSON.stringify(m && m.text));
}

console.log('Auto mode (AGT-003): same path, tagged auto, Undo');
{
  store.clear();
  const app = mk(); app.agentApplySet('auto');
  await ask(app, 'make the concrete crew 5 laborers');
  ok(req(app.project, 'A10').LAB === 9, 'applied without Accept');
  ok(app.undos.length === 1 && app.undos[0] === 'Auto-apply' && app.updates.some(u => u.tag === 'auto'), 'auto tag + one Undo');
  app.agentApplySet('accept');
}

console.log('Refusals stay on the chat: over capacity writes no proposal');
{
  const app = mk(); const out = await ask(app, 'make the concrete crew 9 laborers');
  ok(out.length && !out.some(m => m.proposal) && out.some(m => /capacity is 8/.test(m.text)), 'a message, no proposal', JSON.stringify(out.map(m => m.text)));
}

console.log('Spider source: the crew row is rewritten (ContentCodes), the levelling reads it');
{
  const f = build({
    acts: [act('A9', 56, { Name: 'Pile caps A' }), act('A10', 48, { Name: 'Pile caps B' })],
    over: {
      resources: [{ Code: 'CRP', Name: 'Carpenters', Calen: 'CAL', Number: '4' }, { Code: 'LAB', Name: 'Laborers', Calen: 'CAL', Number: '8' }],
      resourcesMults: [{ Code: 'CONC', Name: 'Concrete crew', ContentCodes: '2 CRP R 100 |4 LAB R 100' }],
      assignsResourcesMults: ['A9', 'A10'].map(a => ({ OperCode: a, Code: 'CONC', Number: '1' })),
    },
  });
  const p = SP.spiderToProject(f).project;
  const s = A.parseStructural(p, 'make the concrete crew 5 laborers');
  ok(s && s.type === 'crew' && s.crew === 'CONC', 'parsed on a Spider project', JSON.stringify(s));
  const after = A.applyStructural(p, A.buildStructuralProposal(p, s).structural);
  ok(after.spiderSource.resourcesMults[0].ContentCodes === '2 CRP R 100 |5 LAB R 100', 'ContentCodes rewritten', after.spiderSource.resourcesMults[0].ContentCodes);
  const lab = Object.fromEntries(readSpiderResourceModel(after.spiderSource).demands.get('A10').fixed.map(d => [d.res, d.units]));
  ok(lab.LAB === 5, 'the Spider levelling books LAB 5 for A10', JSON.stringify(lab));
}

console.log('Wiring (source checks)');
{
  const src = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
  ok(/parseCrewEdit/.test(src('../src/agent/agent.ts')) && /type === 'crew'/.test(src('../src/agent/agent.ts')), 'agent.js has the crew edit');
  ok(!/from '\.\.\/engine\/(?!agentWasmBridge)/.test(src('../src/agent/agent.ts')), 'agent.js still imports no engine');
}

console.log(fails ? '\n' + fails + ' check(s) FAILED' : '\nAll crew-agent checks passed');
process.exit(fails ? 1 : 0);
