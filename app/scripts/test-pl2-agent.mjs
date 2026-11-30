// PlanLab PRD wave 2, agent cluster (docs/prds/planlabai.prd.md): the chat agent's QSRA, TIA and progress answers come from the OPEN project
// through the analysis modules (agent/analysisLive.js), never from the demo tables. Pure logic, no DOM, no client data.
import fs from 'fs';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import * as E from '../src/engine/engine.js';
import * as AT from '../src/agent/analysisTools.js';
import * as L from '../src/agent/analysisLive.js';
import { simulate } from '../src/analysis/risk/mc.js';
import { expandTemplate } from '../src/analysis/risk/uncertainty.js';
import { statusUpdate } from '../src/analysis/progress/status.js';

let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + got : '')); if (!c) fails++; };
const section = (s) => console.log(s);
const flat = (a) => (a.text || []).map(x => (typeof x === 'string' ? x : x.b)).join('');
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');

const p = E.datasets.construction(), cpm = E.solveCPM(p), START = '2024-07-01';
const env = { schedule: scheduleApi({ E, project: p }), project: p, meta: { name: 'Tower', rev: 'rev 01', dataDate: '01/07/2024', startDate: START }, parity: null, isDemo: false, F: null, sim: null, monthly: null, crash: [] };
const snap = JSON.stringify(p);
const crit = p.activities.filter(a => a.dur > 2 && cpm.TF[a.id] === 0), host = crit[Math.floor(crit.length / 2)];
const answer = (q, live, sim = null) => AT.answerAnalysis(q, { ...env, live, sim });

section('QSR-012 / QSR-002 / QSR-003 the agent edits the register (what-if), runs QSRA in the turn and answers the asked P-dates');
const inputs = expandTemplate(p);
const register = [
  { id: 'R-01', title: 'Late steel', status: 'accepted', acts: [host.id], prob: 30, o: 2, ml: 5, p: 10 },
  { id: 'R-02', title: 'Ground water', status: 'accepted', acts: [crit[0].id], prob: 50, o: 1, ml: 3, p: 6 },
];
const mk = (reg, inp = inputs) => ({ inputs: inp, events: reg.filter(e => e.status === 'accepted' && e.ml != null).map(e => ({ id: e.id, acts: e.acts, prob: e.prob / 100, o: e.o, ml: e.ml, p: e.p })), groups: [], branches: [], weather: null, cost: null, mode: 'pre' });
const opts = { iterations: 1000, seed: 42 };
let runs = 0;
const run = ({ project, cfg, opts: o }) => { runs++; return simulate(project, cfg, o); };
const Q = (q, more = {}) => L.qsra(q, env, { register, mk, opts, run, ...more });

const base = await Q('What is the P80 finish?');
const direct = simulate(p, mk(register), opts), pct = (r, q) => { const s = Array.from(r.finish[0]).sort((a, b) => a - b); return s[Math.max(0, Math.ceil(q * s.length) - 1)]; };
const dateOf = (t) => new Date(Date.parse(START + 'T00:00:00Z') + (t - 1) * 86400000).toISOString().slice(0, 10).split('-').reverse().join('/');
ok(runs === 1 && base.sim && base.sim.p80 === dateOf(pct(direct, 0.8)), 'no saved run: the simulation runs in the turn and P80 equals the engine\'s own percentile', base.sim && base.sim.p80);
const a80 = answer('What is the P80 finish?', base.live);
ok(a80.key === 'pdate' && a80.state !== 'unavailable' && a80.record.headline === base.sim.p80 && a80.record.demo === false, 'answerAnalysis returns it as the P-date answer with a cited record', flat(a80));
ok(/1,000 iterations · seed 42 · [\d.]+ s · P80 ± [\d.]+ wd over the last [\d,]+ iterations/.test(a80.meta) && /run [0-9a-f]+/.test(a80.meta), 'QSR-002: the answer shows iterations, runtime, ± precision and the run fingerprint', a80.meta);
const multi = await Q('Run the QSRA and give me P50 and P90');
ok(flat({ text: multi.live.text }).includes('P50 ' + multi.sim.p50 + ' · P90 ' + multi.sim.p90), 'every asked P-level is answered', flat({ text: multi.live.text }));
const what = await Q('What is the P80 finish with R-01 probability 90%?', { saved: base.sim });
const direct90 = simulate(p, mk(register.map(r => (r.id === 'R-01' ? { ...r, prob: 90 } : r))), opts);
ok(what.sim.p80 === dateOf(pct(direct90, 0.8)) && what.sim.raw[80] >= base.sim.raw[80] && /R-01 probability 30% → 90%/.test(flat({ text: what.live.text })) && /not changed/.test(flat({ text: what.live.text })), 'register edit + rerun in one turn: R-01 at 90% gives the P80 of that register, and says what changed', flat({ text: what.live.text }));
ok(register[0].prob === 30, 'the stored register is not changed (the edit is a what-if)');
const without = await Q('P80 without R-01 and without R-02', { saved: base.sim });
ok(without.sim.raw[80] <= base.sim.raw[80] && /R-01 removed, R-02 removed/.test(flat({ text: without.live.text })), 'removing risks reruns without them');
const n0 = runs, keep = await Q('What is the P80 finish?', { saved: base.sim });
ok(keep === null && runs === n0, 'a saved run and a plain question: no rerun, the saved run answers');
const unk = await Q('P80 with R-99 probability 40%');
ok(runs === n0 && unk.live.state === 'unavailable' && /R-99/.test(flat(unk.live)) && /not in the risk register/.test(flat(unk.live)), 'AST-013: a risk that is not in the register is asked about, never invented');
const none = await L.qsra('What is the P80 finish?', env, { register: [], mk: (r) => mk(r, {}), opts, run });
ok(runs === n0 && none.live.state === 'unavailable' && /nothing to simulate/.test(flat(none.live)), 'AST-013: no ranges and no accepted risk means no simulation and no number');
const ms = p.activities.find(a => a.id === host.id), sub = await Q(`What is the P80 finish of ${ms.id}?`);
const dsub = simulate(p, { ...mk(register), tracked: [ms.id] }, opts);
ok(sub.sim.p80 === dateOf(pct(dsub, 0.8)) && sub.sim.raw[80] < base.sim.raw[80] && flat({ text: sub.live.text }).includes(`of ${ms.id} ${ms.name}`), 'QSR-003: the subject can be any activity or milestone named in the question', flat({ text: sub.live.text }));
const costQ = await Q('P80 cost?');
ok(/No cost is loaded/.test(flat({ text: costQ.live.text })), 'QSR-003: the cost metric is answered only when cost is loaded; otherwise the answer says so');
// RSK-004 / QSR-003: cost loaded per activity (time-dependent cost per day) -> the same question answers the cost exposure of that run
const items = Object.fromEntries(p.activities.filter(a => a.dur > 0).map(a => [a.id, { timeDep: 1000, fixed: 0 }]));
const mkCost = (reg) => ({ ...mk(reg), cost: { items } });
const cq = await L.qsra('What are the P50 and P80 cost?', env, { register, mk: mkCost, opts, run }), dc = simulate(p, mkCost(register), opts);
const cpct = (q) => { const s = Array.from(dc.cost).sort((a, b) => a - b); return Math.round(s[Math.max(0, Math.ceil(q * s.length) - 1)]).toLocaleString('en-GB'); };
ok(dc.hasCost && flat({ text: cq.live.text }) === `The cost is P50 ${cpct(0.5)} · P80 ${cpct(0.8)}.` && cpct(0.8) !== cpct(0.5), 'RSK-004 / QSR-003: with cost loaded the agent answers the cost P-values of the run', flat({ text: cq.live.text }));
const drv = answer('What are the top risk drivers?', undefined, base.sim);
ok(drv.state !== 'unavailable' && drv.record.ids.length > 0, 'risk drivers read the criticality of the same run');

section('TIA-001 / 004 / 005 / 006 the agent drafts a fragnet on the open project');
const fq = `Insert a fragnet: late steel delivery, 8 days before ${host.id} on 14/10/2024`;
const d = L.draftFragnet(fq, p, START);
ok(d.ev && d.ev.title === 'late steel delivery' && d.ev.date === '2024-10-14' && d.ev.fragnet.acts[0].dur === 8 && d.ev.fragnet.ties.some(t => t.to === host.id) && d.ev.fragnet.ties.filter(t => t.to === 'F1').length === host.preds.length, 'intake: date, description and delay become a one-activity fragnet tied between the host and its predecessors', JSON.stringify(d.ev && d.ev.fragnet.ties));
const fa = answer(fq, L.fragnetAnswer(fq, env)), ft = flat(fa);
const delayed = E.solveCPM({ ...p, activities: [...p.activities.map(a => (a.id === host.id ? { ...a, preds: [{ id: 'F1', type: 'FS', lag: 0 }] } : a)), { id: 'F1', name: 'x', dur: 8, cal: p.defaultCal, preds: host.preds.map(l => ({ id: l.id, type: 'FS', lag: 0 })), req: {} }] });
ok(fa.key === 'fragnet' && fa.state !== 'unavailable' && /\+8 wd/.test(fa.record.headline) && delayed.makespan > cpm.makespan, 'impact: 8 wd on a critical activity moves completion by +8 wd (the engine re-solves the impacted copy)', fa.record.headline);
ok(/\*\*Float used\*\* /.test(ft) && /\*\*Critical path\*\* \d+ activities before, \d+ after/.test(ft), 'TIA-004: float consumed per affected activity and the critical path before / after');
ok(/\*\*Entitlement\*\* 8 wd by prospective TIA \(MIP 3\.6\/3\.7\)/.test(ft) && /Assumptions to check: .*concurrent delay/.test(ft), 'TIA-005: entitlement figure with the method and the assumptions listed');
ok(/\*\*Recovery\*\* [A-Z]+\d+ \d+ → \d+ wd.* recovers \d+ of 8 wd/.test(ft), 'TIA-006: where the time can be recovered on the impacted schedule', ft.split('**Recovery**')[1]);
ok(/Draft only: nothing is saved/.test(ft) && !fa.proposal, 'the draft is an answer, not a change');
const off = p.activities.filter(a => a.dur > 0 && cpm.TF[a.id] > 3).sort((x, y) => cpm.TF[y.id] - cpm.TF[x.id])[0];
if (off) { const o = L.fragnetAnswer(`fragnet: late drawings, 2 days before ${off.id}`, env); ok(/\(0 wd\)/.test(flat(o)) && new RegExp(off.id + ' \\d+ → \\d+ wd').test(flat(o)) && !/\*\*Recovery\*\*/.test(flat(o)), 'a delay inside float moves no finish, uses float, needs no recovery', flat(o).slice(0, 160)); }
const ev = { id: 'EV-03', title: 'Access denied', date: '2024-09-02', tag: 'employer', fragnet: { acts: [{ id: 'X1', name: 'Wait for access', dur: 5 }], links: [], ties: [...host.preds.map(l => ({ from: l.id, to: 'X1', type: 'FS', lag: 0 })), { from: 'X1', to: host.id, type: 'FS', lag: 0 }] } };
const se = L.fragnetAnswer('Insert a fragnet for EV-03', env, { events: [ev] });
ok(/\+5 wd/.test(flat(se)) && /EV-03 Access denied/.test(flat(se)) && /tagged employer/.test(flat(se)) && !/Draft only/.test(flat(se)), 'an event saved in Forensics · TIA is used when the question names it');
const needs = L.fragnetAnswer('Insert a fragnet for the latest delay event', env);
ok(needs.state === 'unavailable' && /the delay in working days and the activity it holds up/.test(flat(needs)) && /Nothing is assumed/.test(flat(needs)), 'AST-013: no event and no details: the agent asks, it does not make up a delay');
const bad = L.fragnetAnswer('Insert a fragnet for EV-09', env, { events: [{ ...ev, id: 'EV-09', fragnet: { acts: [{ id: 'X1', name: 'x', dur: 3 }], links: [], ties: [{ from: 'X1', to: 'NOPE', type: 'FS', lag: 0 }] } }] });
ok(bad.state === 'unavailable' && /NOPE is in neither/.test(flat(bad)), 'a fragnet that does not validate is refused with the reason');

section('PRG-001 / PRG-006 progress parser (pasted table, free text) and preview');
const [a1, a2, a3] = p.activities.filter(a => a.dur > 2).slice(0, 3), dd = (t) => dateOf(t + 1), S = (a) => cpm.ES[a.id];
const free = `Record progress as of ${dd(S(a2) + 2)}: ${a1.id} finished ${dd(S(a1) + a1.dur - 1)}, ${a2.id.toLowerCase()} started ${dd(S(a2))} 40%; ${a3.name} 3 days remaining`;
const pf = L.parseProgress(free, p, START);
ok(pf.statusDay === S(a2) + 2 && pf.rows.length === 3 && pf.rows[0].id === a1.id && pf.rows[0].pct === 100 && pf.rows[0].actFinish === S(a1) + a1.dur && pf.rows[1].id === a2.id && pf.rows[1].actStart === S(a2) && pf.rows[1].pct === 40 && pf.rows[2].id === a3.id && pf.rows[2].remain === 3, 'free text: the status date, ids in any case, a name, dates, % and remaining days', JSON.stringify(pf));
const table = `Update progress\nstatus date ${dd(S(a2) + 2)}\n| Activity | Percent | Start | Finish |\n|---|---|---|---|\n| ${a1.id} | 100% | ${dd(S(a1))} | ${dd(S(a1) + a1.dur - 1)} |\n| ${a2.id} | 40% | ${dd(S(a2))} | |\n| ZZ9 | 10% | | |`;
const pt = L.parseProgress(table, p, START);
ok(pt.statusDay === S(a2) + 2 && pt.rows.length === 3 && pt.rows[0].actStart === S(a1) && pt.rows[0].actFinish === S(a1) + a1.dur && pt.rows[0].pct === 100 && pt.rows[1].pct === 40 && pt.rows[1].actFinish === undefined, 'pasted table (markdown pipes): header mapped, dates to day indices, finish exclusive', JSON.stringify(pt.rows));
const tsv = L.parseProgress(`record progress\nid\tpct\n${a1.id}\t25\n${a2.id}\t5`, { ...p, dataDate: 12 }, START);
ok(tsv.rows.length === 2 && tsv.rows[0].pct === 25 && tsv.statusDay === 12, 'tab-separated paste; without a stated date the status date is the project data date');
const pa = answer(free, L.progressAnswer(free, env)), ptxt = flat(pa);
const same = statusUpdate(p, pf.rows, { mode: 'partial', statusDay: pf.statusDay });
ok(pa.key === 'progress' && pa.state !== 'unavailable' && pa.record.headline === `${same.changes.length} changes on 3 activities` && same.changes.length > 0 && ptxt.includes(`- ${a1.id} actFinish: — → ${dd(S(a1) + a1.dur - 1)}`), 'preview as diff: the changes are statusUpdate\'s own, field by field with dates', ptxt.slice(0, 300));
ok(/Preview only: nothing is changed/.test(ptxt) && !pa.proposal && /Finish \d\d\/\d\d\/\d{4} → \d\d\/\d\d\/\d{4}/.test(ptxt), 'the preview commits nothing and shows the finish before and after');
const again = statusUpdate(same.project, pf.rows, { mode: 'partial', statusDay: pf.statusDay });
ok(again.changes.length === 0, 'PRG-006: re-running the same update on the result changes nothing (idempotent)', again.changes.length);
const tb = L.progressAnswer(table, env);
ok(/Refused: ZZ9 \(unknown activity\)/.test(flat(tb)), 'a row that names no activity is refused and listed, not guessed');
const nodate = L.progressAnswer(`Record progress: ${a1.id} 50%`, env);
ok(nodate.state === 'unavailable' && /status date is missing/.test(flat(nodate)), 'AST-013: no status date anywhere: the agent asks for it');
const empty = L.progressAnswer('Record progress for this period', env);
ok(empty.state === 'unavailable' && /No progress rows/.test(flat(empty)) && /Nothing is assumed/.test(flat(empty)), 'AST-013: no rows: the agent asks for them');
ok(JSON.stringify(p) === snap, 'the open project is untouched by every answer above');

section('wiring: live answers only on an open project, the demo says it is a demo');
const chat = (read('../src/state/agentChat.js') + read('../src/state/agentChatTurns.js')), tools = read('../src/agent/analysisTools.js');
const LIVE = /pdate|drivers|fragnet|progress/, four = ['pdate', 'riskdrivers', 'fragnet', 'progress'];
const hookAt = chat.indexOf("      if (/pdate|drivers|fragnet|progress/.test(key)) await import('../agent/kbChat.js').then(k => k.live(this, key, msg, env, ctx)).catch(() => {});");
ok(hookAt > chat.indexOf('if (!ctx.isDemo && p) {') && /^\s*\}\s*let a;/.test(chat.slice(chat.indexOf('\n', hookAt))), "agentChat loads the live answers on demand inside the open-project branch, never on the demo; a failed load (single-file build offline) falls back to the built-in answer");
ok(read('../src/agent/kbChat.js').includes("export const live = (...a) => import('./analysisLive.js').then(L => L.live(...a));") && AT.ANALYSIS_INTENTS.every(x => LIVE.test(x.key) === four.includes(x.key)), 'the lazy agent chunk hands over to analysisLive.js; the key test picks exactly the four live intents');
ok(/if \(env\.live\) return \{ key, \.\.\.env\.live \}/.test(tools) && tools.indexOf('if (env.isDemo) return') < tools.indexOf('if (env.live)'), 'answerCore takes the live answer only after the demo branch');
ok(/R\.demo \? '[^']*[Dd]emo data[^']*'/.test(chat), 'a demo answer says in its text that it is demo data');
const demoA = AT.answerAnalysis('What is the P80 finish?', { ...env, isDemo: true, demo: { rev: 'rev 07', dataDate: '15/10/2024', risk: { p80: '12/12/2024' } }, live: { text: ['x'] } });
ok(demoA.record.demo === true && !/^x$/.test(flat(demoA)), 'on the demo the demo table answers and the record is flagged demo');
ok(!/analysisLive/.test(read('../src/main.jsx')) && !/from '\.\.\/agent\/analysisLive\.js'/.test(chat), 'analysisLive.js is never imported statically (single-file budget)');

console.log(fails ? `\n${fails} FAILED` : '\nall pl2-agent checks passed');
process.exit(fails ? 1 : 0);
