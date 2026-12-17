// PlanLab PRD wave 3, TIA and progress cluster (docs/prds/planlabai.prd.md rows PRG-006, TIA-001, TIA-004, TIA-006, GNT-020).
// Pure logic on the engine's construction demo and a stub App with the real commit path and undo timeline; no DOM, no client data.
import fs from 'fs';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import * as E from '../src/engine/engine.js';
import * as L from '../src/agent/analysisLive.js';
import * as TIA from '../src/analysis/forensics/tia.js';
import { recoveryByOptimiser } from '../src/analysis/forensics/recovery.js';
import { fragnetTieIns, TIE_LINK } from '../src/analysis/gantt/layers.js';
import { mixin } from '../src/state/mixin.js';
import { workspaceActions } from '../src/state/workspace.js';
import { historyActions } from '../src/state/history.js';
import { scheduleActions } from '../src/state/schedule.js';

let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + got : '')); if (!c) fails++; };
const section = (s) => console.log(s);
const flat = (a) => (a.text || []).map(x => (typeof x === 'string' ? x : x.b)).join('');
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const store = new Map();
globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };

const START = '2024-07-01', p0 = E.datasets.construction(), cpm0 = E.solveCPM(p0);
const meta = { name: 'Tower', rev: 'rev 01', dataDate: '01/07/2024', startDate: START };
const dd = (t) => new Date(Date.parse(START + 'T00:00:00Z') + t * 86400000).toISOString().slice(0, 10).split('-').reverse().join('/');
// the App as the workspace tests stub it: the real wsCommit (one commit path) and the real undo timeline (F31)
const mkApp = () => {
  const A = { E, project: p0, baseline: cpm0, leveled: null, levelEvents: null, order: E.makeOrder(p0, 'LST'), orderRule: 'LST', conv: [], log: [], _dragCache: {}, _critCache: null, changeBaseline: null,
    state: { anim: {}, dragLab: {}, editRev: 0, convRev: 0, display: 'cpm', ready: true }, feed: [],
    setState(fn) { Object.assign(this.state, typeof fn === 'function' ? fn(this.state) : fn); },
    span: r => r.makespanWd, curSchedule() { return this.leveled && this.leveled.ok ? this.leveled : this.baseline; }, unit: () => 'wd', toastUndo() {}, spiderRunOf: () => null, spiderSyncEdit: p => p,
    stopLoop() {}, parityStale() {}, spiderOn: () => false, pushUpdate(k, t, d) { this.feed.push([k, t, d]); } };
  mixin(A, scheduleActions, workspaceActions, historyActions);
  return A;
};
const envOf = (A) => ({ schedule: scheduleApi({ E, project: A.project }), project: A.project, meta, parity: null, isDemo: false, F: null, sim: null, monthly: null, crash: [] });

section('PRG-006 progress from the chat: preview, commit as one named transaction, undo as a unit, re-run converges');
{
  const A = mkApp(), first = p0.activities.find(a => a.dur > 0), next = p0.activities.find(a => a.dur > 0 && a.preds.some(l => l.id === first.id));
  const S = (a) => cpm0.ES[a.id];
  const upd = `progress as of ${dd(S(next) + 1)}: ${first.id} started ${dd(S(first))} finished ${dd(cpm0.EF[first.id] - 1)}, ${next.id} started ${dd(S(next))} 40%`;
  const pv = L.progressLive(A, 'Record ' + upd, envOf(A));
  ok(A.project === p0 && !A.histInfo().canUndo && /Preview only/.test(flat(pv)) && /commit progress/.test(flat(pv)) && !pv.commit, 'a plain request is the preview: nothing changes and the answer says how to commit', flat(pv).slice(-160));
  const cm = L.progressLive(A, 'Commit ' + upd, envOf(A)), label = 'Progress as of ' + dd(S(next) + 1);
  const done = A.project.activities.find(a => a.id === first.id), act = A.project.activities.find(a => a.id === next.id);
  ok(A.project !== p0 && done.status === 'Complete' && act.actStart === S(next) && !cm.commit && !/Preview only/.test(flat(cm)), 'commit applies every change of the preview to the open schedule');
  ok(A.histInfo().count === 1 && A.histInfo().label === label && A._undo.label === label && flat(cm).includes(`"${label}"`), 'the whole update is ONE step of the undo list, named after its status date', A.histInfo().label);
  ok(A.feed.some(f => f[1] === label), 'the updates feed names the transaction');
  const after = A.project, again = L.progressLive(A, 'Commit ' + upd, envOf(A));
  ok(A.project === after && A.histInfo().count === 1 && /Nothing to commit/.test(flat(again)), 're-running the same commit converges: no change, no second transaction', flat(again).slice(0, 140));
  const un = L.progressLive(A, 'Undo the progress update', envOf(A));
  ok(A.project === p0 && !A.histInfo().canUndo && flat(un).includes(label) && /as a unit/.test(flat(un)), 'undo from the chat takes the whole update back as a unit');
  ok(A.histInfo().canRedo && (A.redo(), A.project === after), 'the step stays on the timeline: redo re-applies it');
  A.wsCommit({ ...A.project, activities: A.project.activities.map(a => (a.id === next.id ? { ...a, dur: a.dur + 1 } : a)) }, 'Duration ' + next.id);
  const no = L.progressLive(A, 'Undo the progress update', envOf(A));
  ok(no.state === 'unavailable' && A.histInfo().count === 2 && /Duration/.test(flat(no)), 'undo from the chat never removes another edit: it names the newest step and points at the undo list', flat(no));
  const V = mkApp(); V.wsRole = () => 'viewer';
  const ro = L.progressLive(V, 'Commit ' + upd, envOf(V));
  ok(V.project === p0 && !V.histInfo().canUndo && /Not committed/.test(flat(ro)), 'a viewer cannot commit: the answer says so and nothing changes');
  const tools = read('../src/agent/analysisIntents.js'), liveSrc = read('../src/agent/analysisLive.js');
  ok(/commit\) progress/.test(tools) && /env\.live = progressLive\(app, msg, env\)/.test(liveSrc), 'the chat routes "commit progress" and "undo the progress update" to the live progress answer');
}

section('TIA-001 disruption intake: date, description, attachments; the agent\'s draft is saved as an event');
const env = envOf(mkApp()), host = p0.activities.find(a => cpm0.TF[a.id] === 0 && a.dur > 2 && a.preds.length);
const fq = `fragnet: late steel delivery, 8 days before ${host.id} on 14/08/2024`;
{
  const st = TIA.tiaStore('pl3-tia'), opt = () => ({ events: st.events(), save: (e) => st.saveEvent(e) });
  const d = L.fragnetAnswer(fq, env, opt());
  ok(st.events().length === 0 && /Draft only/.test(flat(d)) && /"save /i.test(flat(d)), 'a draft is not saved and the answer says how to save it', flat(d).slice(-150));
  const s = L.fragnetAnswer('Save ' + fq, env, opt()), e1 = st.events()[0];
  ok(e1 && e1.id === 'EV-01' && e1.title === 'late steel delivery' && e1.date === '2024-08-14' && e1.fragnet.acts[0].dur === 8 && e1.fragnet.ties.some(t => t.to === host.id), 'said with "save", the draft becomes delay event EV-01 of the TIA library: description, date, fragnet', JSON.stringify(e1 || null).slice(0, 160));
  ok(/Saved as/.test(flat(s)) && flat(s).includes('EV-01') && !/Draft only/.test(flat(s)), 'the answer names the saved event');
  L.fragnetAnswer('Save fragnet: late drawings, 3 days before ' + host.id, env, opt());
  ok(st.events().map(e => e.id).join() === 'EV-01,EV-02' && TIA.nextEventId([{ id: 'EV-01' }, { id: 'EV-03' }]) === 'EV-02', 'each saved draft takes the next free event id');
  const again = L.fragnetAnswer('Insert a fragnet for EV-01', env, opt());
  ok(/\+8 wd/.test(flat(again)) && flat(again).split('.')[0] === flat(s).split('.')[0] && st.events().length === 2, 'the saved event answers by name with the same completion shift, and is not saved twice', flat(again).slice(0, 90));
  const bad = L.fragnetAnswer('Save fragnet: late drawings, 3 days', env, opt());
  ok(bad.state === 'unavailable' && st.events().length === 2, 'a request that does not say enough saves nothing');
  const full = L.fragnetAnswer('Save ' + fq, env, { events: [], save: () => false });
  ok(/could not be saved/i.test(flat(full)), 'a refused save (storage full, read-only version) is said, not hidden');
  // attachments: the file's name, size and type, its content only up to the cap; they stay on the event through the library
  const small = TIA.attachmentOf({ name: 'SI-014.pdf', size: 1200, type: 'application/pdf' }, 'data:application/pdf;base64,AAAA'), big = TIA.attachmentOf({ name: 'site-photos.zip', size: TIA.ATTACH_MAX + 1, type: 'application/zip' }, 'data:application/zip;base64,BBBB');
  ok(small.data && small.name === 'SI-014.pdf' && small.size === 1200 && small.type === 'application/pdf' && !('data' in big) && big.name === 'site-photos.zip', 'an attachment keeps name, size and type; the content only up to ' + TIA.ATTACH_MAX / 1000 + ' kB');
  st.saveEvent({ ...e1, attachments: [small, big] });
  ok(JSON.stringify(TIA.tiaStore('pl3-tia').events().find(e => e.id === 'EV-01').attachments) === JSON.stringify([small, big]), 'attachments are stored with the event and read back');
  const ui = read('../src/views/analysis/forensics/Tia.jsx'), liveSrc = read('../src/agent/analysisLive.js');
  ok(/type="file"/.test(ui) && /attachmentOf\(/.test(ui) && /data-testid="fx-tia-attach"/.test(ui) && /patch\(\{ attachments:/.test(ui), 'the TIA event editor has the attachments field (add, list, remove)');
  ok(['en', 'id'].every(l => /"forensics\.attachments"/.test(read(`../src/i18n/${l}.json`))), 'the field label exists in English and Indonesian');
  ok(/save: canEditNow\(app\)/.test(liveSrc), 'the chat saves into the TIA store of the open version, only for a role that can edit');
}

section('TIA-004 impact outputs: completion shift, float used per affected path, critical path before / after, a visual from the agent');
{
  // hand-computed network: A(5) -> B(6) -> E(1) is critical; A -> C(2) -> C2(1) -> E has 3 wd of float
  const act = (id, dur, ...preds) => ({ id, name: 'Act ' + id, dur, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), req: {}, crash: null, cal: 'wd5', wbs: 'W' });
  const hp = { ...p0, name: 'Hand', activities: [act('A', 5), act('B', 6, 'A'), act('C', 2, 'A'), act('C2', 1, 'C'), act('E', 1, 'B', 'C2')] };
  const r0 = { label: 'rev 01', startDate: START, project: hp };
  const evOf = (host, dur) => ({ id: 'EV-01', title: 'Delay', date: START, tag: 'neutral', fragnet: { acts: [{ id: 'F1', name: 'Delay', dur }], links: [], ties: [{ from: 'A', to: 'F1', type: 'FS', lag: 0 }, { from: 'F1', to: host, type: 'FS', lag: 0 }] } });
  const side = TIA.impact(r0, evOf('C', 2), []), sp = TIA.floatPaths(side.base, side.impacted);
  ok(side.finish.days === 0 && sp.length === 1 && sp[0].ids.join() === 'C,C2' && sp[0].before === 3 && sp[0].after === 1 && sp[0].used === 2, 'a 2 wd delay on the side chain: one path C, C2 whose float goes 3 → 1 (2 used), completion unmoved', JSON.stringify(sp));
  const over = TIA.impact(r0, evOf('C', 5), []), op = TIA.floatPaths(over.base, over.impacted);
  ok(over.finish.days === 2 && op.length === 1 && op[0].ids.join() === 'C,C2' && op[0].before === 3 && op[0].after === 0 && op[0].used === 3, 'a 5 wd delay uses all 3 wd of the path and moves completion by 2 wd', JSON.stringify(op));
  const crit = TIA.impact(r0, evOf('B', 2), []);
  ok(crit.finish.days === 2 && TIA.floatPaths(crit.base, crit.impacted).length === 0, 'a delay on the critical path consumes no float: no path listed');
  // two branches after the delayed activity are two paths
  const fork = { ...hp, activities: [act('A', 5), act('B', 9, 'A'), act('C', 2, 'A'), act('D1', 1, 'C'), act('D2', 3, 'C'), act('E', 1, 'B', 'D1', 'D2')] };
  const fk = TIA.impact({ ...r0, project: fork }, evOf('C', 2), []), fp = TIA.floatPaths(fk.base, fk.impacted);
  ok(fp.length === 2 && fp.map(x => x.ids.join('>')).sort().join() === 'C>D1,C>D2' && fp[0].ids[1] === 'D2' && fp[0].after === 2 && fp[1].after === 4 && fp.every(x => x.used === 2), 'a fork gives one row per affected path, the tightest path first', JSON.stringify(fp));

  // the agent's answer on the open project
  const off = p0.activities.filter(a => a.dur > 0 && cpm0.TF[a.id] > 3 && a.preds.length).sort((x, y) => cpm0.TF[y.id] - cpm0.TF[x.id])[0];
  const fa = L.fragnetAnswer(`fragnet: late drawings, 2 days before ${off.id}`, env), ft = flat(fa);
  ok(/\(0 wd\)/.test(ft) && new RegExp('\\*\\*Float per path\\*\\* [^\\n]*' + off.id + '[^\\n]*\\d+ → \\d+ wd \\(2 used\\)').test(ft), 'the answer lists float per affected path: before → after and the days used', (/\*\*Float per path[^\n]*/.exec(ft) || [ft.slice(0, 200)])[0]);
  const fc = L.fragnetAnswer(fq, env), v = fc.visual;
  ok(/\+8 wd/.test(flat(fc)) && /\*\*Critical path\*\* \d+ activities before, \d+ after/.test(flat(fc)), 'completion shift and the critical path before / after stay in the answer');
  ok(v && v.rows.some(r => r.fragnet && r.before === null) && v.rows.some(r => !r.fragnet && r.days === r.after.f - r.before.f && r.days > 0) && v.t0 < v.t1 && Number.isInteger(v.ev) && v.evIso === '2024-08-14' && JSON.stringify(v).length < 3000, 'the answer carries a visual: the fragnet bar and each moved activity before / after, small enough to keep with the chat', v && JSON.stringify(v).length);
  ok(fa.visual.rows.some(r => r.fragnet) && fa.visual.rows.some(r => r.id === off.id && r.days > 0), 'a delay inside float still draws the fragnet and the activities it pushes');
  // what a person sees: the real card of the agent reply, server-rendered
  const { build } = await import('esbuild'), { pathToFileURL, fileURLToPath } = await import('node:url');
  const P = (f) => fileURLToPath(new URL(f, import.meta.url)).replace(/\\/g, '/'), tmp = fs.mkdtempSync(P('../node_modules/.sm-pl3-tia-'));
  process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
  fs.writeFileSync(tmp + '/entry.jsx', `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import C from ${JSON.stringify(P('../src/views/AgentCards.jsx'))};\nexport default (m) => renderToStaticMarkup(React.createElement(C, { m, v: {} }));`);
  await build({ entryPoints: [tmp + '/entry.jsx'], bundle: true, format: 'esm', platform: 'node', outfile: tmp + '/out.mjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent',
    plugins: [{ name: 'glob', setup(b) { b.onLoad({ filter: /\.jsx?$/ }, a => { const t = fs.readFileSync(a.path, 'utf8'); return t.includes('import.meta.glob(') ? { contents: t.replace(/import\.meta\.glob\([^)]*\)/g, '({})'), loader: 'jsx' } : null; }); } }] });
  const render = (await import(pathToFileURL(tmp + '/out.mjs').href)).default;
  const html = render({ t: 1, raw: { role: 'agent', text: 'x', visual: v } }), none = render({ t: 2, raw: { role: 'agent', text: 'x' } });
  const n = (re) => (html.match(re) || []).length;
  ok(/data-testid="agent-visual"/.test(html) && n(/data-bar="after"/g) === v.rows.length && n(/data-bar="before"/g) === v.rows.filter(r => r.before).length && />\+\d+(<!-- -->)? d</.test(html) && !/agent-visual/.test(none), 'the agent reply draws the split bars: one impacted bar per row, the unimpacted outline above it, the shift in days', html.slice(0, 200));
  const chat = (read('../src/state/agentChat.js') + read('../src/state/agentChatTurns.js')), ui = read('../src/views/analysis/forensics/Tia.jsx');
  ok(/visual: a\.visual/.test(chat) && /<OverlayBars /.test(ui), 'the chat keeps the visual on the message; the TIA editor and the agent share one drawing');
}

section('TIA-006 recovery: the optimiser runs on the impacted schedule and lists where time can be recovered');
{
  const r0 = { label: 'rev 01', startDate: START, project: p0 }, ev = L.draftFragnet(fq, p0, START).ev;
  const imp = TIA.insertFragnets(r0, [ev]).project, lev = (p) => E.airl(p, E.makeOrder(p, 'LST'));
  const ro = recoveryByOptimiser(r0, [ev], { maxEvals: 300 });
  ok(ro.ok && ro.beforeWd === lev(imp).makespanWd && ro.unimpactedWd === lev(p0).makespanWd && ro.delayWd === ro.beforeWd - ro.unimpactedWd, 'before = the impacted schedule levelled by the LST rule; the delay is measured against the levelled unimpacted plan', JSON.stringify({ ...ro, rows: undefined, order: undefined }));
  ok(ro.afterWd < ro.beforeWd && ro.recoveredWd === ro.beforeWd - ro.afterWd && ro.residualWd === Math.max(0, ro.afterWd - ro.unimpactedWd) && E.airl(imp, ro.order).makespanWd === ro.afterWd, 'the optimiser recovers time (' + ro.beforeWd + ' → ' + ro.afterWd + ' wd) and its order replays to the same finish through plain airl');
  const after = E.airl(imp, ro.order), before = lev(imp);
  ok(ro.rows.length > 0 && ro.rows.every((x, k) => x.days > 0 && x.before === before.F[x.id] && x.after === after.F[x.id] && x.days === x.before - x.after && !imp.activities.find(a => a.id === x.id).tia && (!k || ro.rows[k - 1].days >= x.days)), 'the list: existing work that finishes earlier in the optimised plan, largest gain first, never the delay event itself', JSON.stringify(ro.rows.slice(0, 3)));
  ok(JSON.stringify(recoveryByOptimiser(r0, [ev], { maxEvals: 300 })) === JSON.stringify(ro) && ro.caveats.length > 0 && JSON.stringify(p0) === JSON.stringify(E.datasets.construction()), 'same run twice gives the same list; the caveats of the run come with it; the open schedule is untouched');
  const bare = recoveryByOptimiser({ ...r0, project: { ...p0, activities: p0.activities.map(a => ({ ...a, req: {} })) } }, [ev]);
  ok(!bare.ok && bare.reason === 'no-resources', 'a schedule without resource limits has nothing to re-sequence: said, not guessed');
  const ft = flat(L.fragnetAnswer(fq, env));
  ok(new RegExp(`\\*\\*Recovery by optimiser\\*\\* levelled finish ${ro.beforeWd} → ${ro.afterWd} wd`).test(ft) && ft.includes(ro.rows[0].id + ' −' + ro.rows[0].days + ' d') && /\*\*Recovery\*\* /.test(ft), 'the agent answer lists the optimiser recovery next to the duration cuts', (/\*\*Recovery by optimiser[^\n]*/.exec(ft) || [''])[0].slice(0, 260));
  const ui = read('../src/views/analysis/forensics/Tia.jsx');
  ok(/data-testid="fx-tia-recovery"/.test(ui) && /import\('\.\.\/\.\.\/\.\.\/analysis\/forensics\/recovery\.js'\)/.test(ui) && /recoveryAsync\(/.test(ui) && /recoveryPlan\(/.test(ui), 'the TIA screen has the Recovery panel (cuts and optimiser), loaded on demand');
  ok(['en', 'id'].every(l => /"forensics\.rec_opt"/.test(read(`../src/i18n/${l}.json`))), 'its strings exist in English and Indonesian');
}

section('GNT-020 the tie-in links of an inserted fragnet are drawn in their own colour on the main Gantt');
{
  const two = { id: 'EV-07', title: 'Redesign', date: START, tag: 'employer', fragnet: { acts: [{ id: 'F-01', name: 'Design', dur: 4 }, { id: 'F-02', name: 'Approve', dur: 2 }], links: [{ from: 'F-01', to: 'F-02', type: 'FS', lag: 0 }],
    ties: [...host.preds.map(l => ({ from: l.id, to: 'F-01', type: 'FS', lag: 0 })), { from: 'F-02', to: host.id, type: 'FS', lag: 0 }] } };
  const imp = TIA.insertFragnets({ label: 'rev 01', startDate: START, project: p0 }, [two]).project, ties = fragnetTieIns(imp);
  ok(ties && [...ties].sort().join() === two.fragnet.ties.map(t => t.from + '>' + t.to).sort().join() && !ties.has('F-01>F-02'), 'tie-ins = the links with exactly one end on a fragnet activity (host to fragnet, fragnet to host); inner fragnet links are not', ties && [...ties].join());
  ok(fragnetTieIns(p0) === null, 'a schedule without a fragnet has none (nothing is recoloured)');
  const gv = read('../src/state/ganttView.js'), tab = read('../src/views/GanttTab.jsx'), lr = read('../src/workspace/logic/logicReview.js'), others = [...new Set((gv + lr).match(/stroke: [^,}]*'#[0-9A-F]{6}'[^,}]*/g).join(' ').match(/#[0-9A-F]{6}/g))];
  ok(others.length >= 3 && !others.includes(TIE_LINK.stroke) && TIE_LINK.w > 1.1 && TIE_LINK.mk === 'url(#garrT)', 'the tie-in stroke is a colour no other Gantt link uses (' + TIE_LINK.stroke + ' vs ' + others.join(' ') + ')');
  ok(/ties: fragnetTieIns\(p\)/.test(gv) && /\.\.\.\(ties && ties\.has\(lk\) \? TIE_LINK : null\)/.test(gv), 'the main Gantt gives each tie-in link line that style (it wins over critical and longest-path colours)');
  ok(new RegExp('<marker id="garrT"[^\\n]*fill="' + TIE_LINK.stroke + '"').test(tab), 'its arrow head has the same colour');
}

console.log(fails ?`\ntest:pl3-tia: ${fails} failed` : '\ntest:pl3-tia: all passed');
process.exit(fails ? 1 : 0);
