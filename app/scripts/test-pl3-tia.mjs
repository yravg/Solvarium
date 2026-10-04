// PlanLab PRD wave 3, TIA and progress cluster (docs/prds/planlabai.prd.md rows PRG-006, TIA-001, TIA-004, TIA-006, GNT-020).
// Pure logic on the engine's construction demo and a stub App with the real commit path and undo timeline; no DOM, no client data.
import fs from 'fs';
import * as E from '../src/engine/engine.js';
import * as L from '../src/agent/analysisLive.js';
import * as TIA from '../src/analysis/forensics/tia.js';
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
const envOf = (A) => ({ E, project: A.project, meta, parity: null, isDemo: false, F: null, sim: null, monthly: null, crash: [] });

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
  const tools = read('../src/agent/analysisTools.js'), liveSrc = read('../src/agent/analysisLive.js');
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
  ok(['en', 'id'].every(l => /'forensics\.attachments'/.test(read(`../src/i18n/${l}.js`))), 'the field label exists in English and Indonesian');
  ok(/save: canEditNow\(app\)/.test(liveSrc), 'the chat saves into the TIA store of the open version, only for a role that can edit');
}

console.log(fails ?`\ntest:pl3-tia: ${fails} failed` : '\ntest:pl3-tia: all passed');
process.exit(fails ? 1 : 0);
