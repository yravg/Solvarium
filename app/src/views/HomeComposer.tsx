// Home composer (docs/requirements/home-tab.prd.md HOM-010 to 014, HOM-062; chat-shell CH01 / CH02, CHS-005..013, 020..030). Row 1: Attach,
// the schedule chip, the model chip (picker above it), the Skill chip, web search and Send / Stop; row 2: the billing switch, the cost
// estimate and the balance or key chip (views/chat/billing seams); the hint under the card.
// Two transports, one thread: Auto (and every turn offline) is the Assist path itself (v.onAgentSend: one chat session, args through
// normalizeArgs then resolveEditIntent inside it), so schedule edits and the rule engine keep working; a chosen server model or Compare
// streams from /api/ai/shell/turn (chat/api.js streamTurn) into the same session as text-only answers (views/chat/CompareColumns.tsx).
// Rules live in workspace/logic/homeComposer.js and chat/homeChat.js; this view only renders.
import type { CSSProperties, KeyboardEvent, MutableRefObject, ReactElement, ReactNode } from 'react';
import React, { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ACCEPT } from '../workspace/logic/homeDrop.js'; // the upload guard's extensions, .sprj included (HOM-021)
import { tr, addStrings } from '../i18n/index.js';
import { replyOpens } from '../workspace/logic/homePane.js';
import hub from '../i18n/ws/hub.json' with { type: 'json' };
import chatStrings from '../i18n/ws/chat.json' with { type: 'json' };
import { G as RawG } from '../workspace/shell/glyphs.jsx';
import * as C from '../workspace/logic/homeComposer.ts';
import { refKey } from '../workspace/logic/chatRefs.js';
import * as H from '../chat/homeChat.ts';
import * as R from '../chat/runs.ts';
import { streamTurn } from '../chat/api.ts';
import { makeApi } from '../workspace/api.js';
import { latestCutoff } from '../projects/store.ts';
import { bestEffort } from '../util/safe.ts';
import { listAsk, listReply } from '../io/activityList.ts';
import { localToday } from '../io/readSchedule.js';
import { mergeIntent } from '../agent/filesChat.ts';
import { loadTurns } from '../state/agentTurnsLoader.ts';
import type { ChatModelInfo } from './chat/useChatShell.ts';
import { useChatShell } from './chat/useChatShell.ts';
import ModelPicker from './chat/ModelPicker.tsx';
import ModelSection from './chat/ModelChooser.tsx';
import SkillMenu, { useSkillStore } from './chat/SkillMenu.tsx';
import { prepareAuto, skillsPrompt } from './chat/skillStore.ts';
import { LocalCliSection, FolderPick, SolvMcpChip } from './HomeDeskChips.tsx';
import { useDesk } from './homeDesk.ts';
import { useAttach, FileChips, MentionList } from './HomeMentions.tsx';
import * as M from '../workspace/logic/chatMentions.ts';
import { persistRun } from './chat/CompareColumns.tsx';
import { BillingSwitch, BalanceChip, KeyChip, GateCard, LowBalanceBanner, OutOfCredits, PlansSheet, KeySheet, TopUpSheet, WalletSheet } from './chat/billing/index.ts';
import { isDemoSandbox } from '../projects/account.ts';
import './chat/chat.css';

addStrings(hub); addStrings(chatStrings);
const G = RawG as (props: { n: string; s?: number; style?: CSSProperties; cls?: string }) => ReactElement | null;
// MOD-007: typing "/" lists the built-in commands (Q4 presets) and the enabled mods' commands; the list loads on demand
const ModSlash = lazy(() => import('./mods/ModSlots.tsx').then(m => ({ default: m.ModSlash })));
const uid = (): string => (globalThis.crypto && globalThis.crypto.randomUUID ? globalThis.crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
const Globe = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path d="M4 12h16M12 4c3 3 3 13 0 16M12 4c-3 3-3 13 0 16" /></svg>;
const MINE: Record<string, string> = { stream_broke: 'ws.chat.stream_broke', server_off: 'ws.chat.server_off' }; // outcomes of a server turn (the Assist ones are C.NOTE / C.retryPrompt)

interface ComposerApp {
  project?: { activities?: unknown[]; [k: string]: unknown } | null;
  state: {
    agent: { msgs: unknown[]; busy?: boolean; sessionId?: string };
    projRows?: Array<{ id: string; name: string; updated_at?: string; [k: string]: unknown }>;
    homeImport?: { phase?: string; name?: string } | null;
    homeCompare?: { name: string; phase?: string; message?: string; [k: string]: unknown } | null;
    homePrefill?: string | null;
    homeRefs?: Array<{ name: string; kind?: string; sheets: unknown[] }>;
    importPreview?: { meta?: { list?: { start?: string } }; name?: string; [k: string]: unknown } | null;
    [k: string]: unknown;
  };
  setState: (patch: Record<string, unknown> | ((s: ComposerApp['state']) => Record<string, unknown>), cb?: () => void) => void;
  agentPush: (msg: Record<string, unknown>) => void;
  importFile: (file: File, opts: Record<string, unknown>) => Promise<unknown>;
  wsFeatures?: () => Array<{ id: string }>;
  wsFeatureName?: (id: string) => string;
  wsOpen?: (id: string, props?: Record<string, unknown>) => void;
  projCreateFrom?: (kind: string) => void;
  projRequestOpen?: (p: unknown) => void;
  projGo?: (p: unknown) => void;
  projAfterFiling?: (cb: () => void) => void;
  [k: string]: unknown;
}

interface ComposerView {
  agBusy?: boolean;
  agChat?: { options?: unknown; value?: unknown; model?: string; onProvider?: (provider: string) => void };
  importPreview?: {
    name?: string;
    file?: File;
    opts?: Record<string, unknown>;
    project?: { activities: unknown[] };
    meta?: { list?: { start?: string } };
  } | null;
  onPreviewCancel?: () => void;
  onPreviewConfirm?: () => void;
  onAgentSend?: (text: string, role: string, opts: Record<string, unknown>) => unknown;
  onAgentStop?: () => void;
  onAgAttach?: (ev: { target: { files: File[]; value: string } }) => void;
  onAgOpenModels?: () => void;
  [k: string]: unknown;
}

// home-hub HUB-024: the features Skedy's latest reply names, as Open chips; on Home wsOpen puts them in the work pane
function OpenChips({ app, from }: { app: ComposerApp; from: number }) {
  const known = new Set((app.wsFeatures ? app.wsFeatures() : []).map(f => f.id));
  const chips = replyOpens(app.state.agent && app.state.agent.msgs, from, known) as Array<{ feature: string; props?: Record<string, unknown> }>;
  if (!chips.length) return null;
  return (
    <span className="home-opens" role="group" aria-label={tr('ws.hub.opens_label')} data-testid="home-opens">
      {chips.map(c => (
        <button key={c.feature} type="button" className="home-chip" data-testid={'home-open-' + c.feature} onClick={() => app.wsOpen?.(c.feature, c.props)}>
          {tr('ws.hub.open_chip', { name: app.wsFeatureName ? app.wsFeatureName(c.feature) : c.feature })}
        </button>))}
    </span>
  );
}

interface ScheduleListRow {
  id: string;
  name?: string;
  all?: boolean;
  blank?: boolean;
}

function ScheduleChip({ app, name }: { app: ComposerApp; name: string }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement | null>(null), list = useRef<HTMLSpanElement | null>(null);
  const all = app.state.projRows || [];
  const rows = C.scheduleList(all.map(p => { const last = latestCutoff(p) as { activity_count?: number } | null; return { id: p.id, name: p.name, activities: last ? last.activity_count : null, opened: Date.parse(p.updated_at || '') || 0 }; })) as ScheduleListRow[];
  useEffect(() => { if (open && list.current) { const f = list.current.querySelector('button'); if (f) f.focus(); } }, [open]);
  const close = () => { setOpen(false); if (btn.current) btn.current.focus(); }; // Esc closes and keeps the choice (HOM-013)
  const pick = (r: ScheduleListRow) => {
    setOpen(false);
    if (r.all) { app.setState({ tab: 'projects', menu: null }); return; }
    if (r.blank) { if (app.projCreateFrom) app.projCreateFrom('blank'); return; } // stays on Home: the next file dropped or attached is what Skedy reads
    const p = all.find(x => x.id === r.id), go = app.projRequestOpen || app.projGo;
    if (p && go) go(p);
  };
  return (
    <span className="home-cmp-sc" onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); close(); } }}>
      <button type="button" ref={btn} className="home-cmp-ch" aria-haspopup="listbox" aria-expanded={open}
        aria-label={(name || String(tr('ws.home.cmp_sched_none'))) + ' ' + tr('ws.home.q_open')} title={(name || String(tr('ws.home.cmp_sched_none'))) + ' ' + tr('ws.home.q_open')}
        data-testid="home-cmp-schedule" onClick={() => setOpen(o => !o)}>
        <G n="folder" s={14} /><span className="home-cmp-nm">{name || tr('ws.home.cmp_sched_none')}</span><G n="chevd" s={14} cls="home-cmp-cv" />
      </button>
      {open ? (
        <span className="home-cmp-list" role="listbox" aria-label={tr('ws.home.cmp_sched_list')} ref={list}>
          {rows.map(r => (
            <button key={r.id} type="button" role="option" aria-selected={!r.all && r.name === name} className={r.all ? 'home-cmp-all' : r.blank ? 'home-cmp-blank' : undefined}
              data-testid={'home-cmp-sched-' + r.id} onClick={() => pick(r)}>{r.all ? tr('ws.home.cmp_all') : r.blank ? tr('ws.home.cmp_blank') : r.name}</button>))}
        </span>) : null}
    </span>
  );
}

// WF-T01: the files of a drop or pick, as chips above the text box, before the chat references: the schedule being read or waiting in the
// import check (Remove cancels the check; Send imports it), and a second schedule offering a compare with the open one (agent/compareDrop.js)
function Attached({ app, v, onCompare }: { app: ComposerApp; v: ComposerView; onCompare: (typed: string) => void }) {
  const imp = app.state.homeImport, pv = v.importPreview, cmp = app.state.homeCompare;
  const sched = pv && pv.project ? { name: pv.name || '', note: tr('ws.home.att_ready', { n: pv.project.activities.length }), remove: v.onPreviewCancel }
    : imp && imp.phase === 'reading' ? { name: imp.name || '', note: tr('ws.home.att_reading'), remove: undefined } : null;
  const dropCmp = () => app.setState({ homeCompare: null });
  return <>
    {sched ? (
      <span role="listitem" className="home-cmp-ref" data-testid="home-cmp-att-schedule" aria-busy={!sched.remove || undefined}>
        <G n="gantt" s={14} /><b title={sched.name}>{sched.name}</b><span className="home-cmp-refn">{sched.note}</span>
        {sched.remove ? <button type="button" className="home-cmp-refx" aria-label={tr('ws.home.ref_remove', { name: sched.name })} title={tr('ws.home.ref_remove', { name: sched.name })}
          data-testid="home-cmp-att-schedule-remove" onClick={sched.remove}><G n="x" s={12} /></button> : null}
      </span>) : null}
    {cmp ? (
      <span role="listitem" className={'home-cmp-ref home-cmp-cmp' + (cmp.phase === 'failed' ? ' bad' : '')} data-testid="home-cmp-att-compare" aria-busy={cmp.phase === 'working' || undefined}>
        <G n="exchange" s={14} /><b title={cmp.name}>{cmp.name}</b>
        {cmp.phase === 'working' ? <span className="home-cmp-refn" role="status">{tr('ws.home.att_comparing')}</span>
          : cmp.phase === 'failed' ? <span className="home-cmp-refn" role="alert" title={cmp.message}>{tr('ws.home.att_cmp_failed', { why: cmp.message })}</span>
          : <button type="button" className="home-cmp-cmpb" data-testid="home-cmp-compare" onClick={() => onCompare('')}>{tr('ws.home.att_compare')}</button>}
        {cmp.phase === 'working' ? null : <button type="button" className="home-cmp-refx" aria-label={tr('ws.home.ref_remove', { name: cmp.name })} title={tr('ws.home.ref_remove', { name: cmp.name })}
          data-testid="home-cmp-att-compare-remove" onClick={dropCmp}><G n="x" s={12} /></button>}
      </span>) : null}
  </>;
}

// CHS-011: the hint under the card, its two keys as <kbd>
function Hint() {
  const s = tr('ws.chat.hint', { enter: '\u0001', shift: '\u0002' }) as string;
  return <p className="hc-hint" data-testid="home-cmp-hint">{s.split(/([\u0001\u0002])/).map((p: string, i: number) => (p === '\u0001' ? <kbd key={i}>{tr('ws.chat.kbd_enter')}</kbd> : p === '\u0002' ? <kbd key={i}>{tr('ws.chat.kbd_shift_enter')}</kbd> : p))}</p>;
}

export interface HomeComposerProps {
  app: ComposerApp;
  v: ComposerView;
  top?: ReactNode;
  onSent?: () => void;
  onOpenCli?: (id: string) => void;
  askRef?: MutableRefObject<((q: string) => void) | null>;
  open?: { name?: string } | null;
}

// top: what Home shows above the text box (views/HomeImport.tsx, HOM-023, 060, 080); onSent: Home shows the thread; askRef: Home's suggestions
// panel (HomeSuggest.tsx) sends a question through this Send
export default function HomeComposer({ app, v, top, onSent, onOpenCli, askRef, open }: HomeComposerProps) { // open: HomeTab's open schedule (homeMenu.openOf, WF-T07)
  const name = (open && open.name) || ''; // the open schedule, as the context line reads it
  const [text, setText] = useState('');
  useEffect(() => { const p = app.state.homePrefill; if (p) { setText(p); app.setState(() => ({ homePrefill: null })); } }, [app.state.homePrefill]); // F201 Tutorials "Try it": the prompt lands in the box, nothing is sent
  const [outcome, setOutcome] = useState<string | null>(null); // null, a key of C.NOTE or MINE, or failed / fallback (C.retryPrompt): what the line under the box says
  const turn = useRef<{ text: string; from: number } | null>(null), last = useRef(''), why = useRef<unknown>(null), lastFrom = useRef(-1); // the question on its way ({ text, from }); the last one sent, for Retry; why the model failed
  const fileRef = useRef<HTMLInputElement | null>(null), slash = useRef<{ key: (e: KeyboardEvent<HTMLTextAreaElement>) => boolean } | null>(null);
  const shell = useChatShell(), online = shell.status === 'online', pick = shell.pick;
  const desk = useDesk() as { local: boolean; clis: unknown[] }; // HOD-010: Local CLIs, folder grants and solv.* MCP only on the local desk
  const att = useAttach(desk.local), txRef = useRef<HTMLTextAreaElement | null>(null); // @mentions (local desk) and files sent with the message (HomeMentions.tsx)
  const api = useMemo(() => makeApi(app), [app]);
  const sending = useRef(false);
  const [skill, setSkill] = useState('auto'), [web, setWeb] = useState(false);
  const used = (useSkillStore() as { line?: { names: string[]; how: string } | null }).line, sentSkills = useRef<unknown[]>([]); // F206: the "Skills used" line of the last send (skillStore); the skills of the last server turn, resent as they were by a credits-once retry
  const [gate, setGate] = useState<unknown>(null), [sheet, setSheet] = useState<string | null>(null), [live, setLive] = useState<string | null>(null); // live: the server turn on its way
  const [demoBillOpen, setDemoBillOpen] = useState(false);
  const showBill = !isDemoSandbox() || demoBillOpen;
  const models = (online ? shell.models : H.localModels(v.agChat)) as Array<{ id: string; cost?: number; [k: string]: unknown }>;
  const server = online && (pick.compare || (!!pick.model && pick.model !== 'auto' && !String(pick.model).startsWith('local:'))); // this turn streams from the server
  const busy = !!v.agBusy || !!live;
  const refs = app.state.homeRefs || []; // chat references: files that are not a schedule, read with every question until removed (chatRefs.js)
  const wallet = shell.me && shell.me.balance ? (shell.me.wallet === 'org' ? shell.me.balance.org : shell.me.balance.personal) : null;
  const noCredits = server && shell.mode === 'credits' && !!wallet && wallet.balance <= 0; // CHS-055: Send off, the draft kept
  const max = H.compareMax(shell.me) as number;
  const cmpOff = pick.compare && !online; // Compare is shown offline but needs the server (credits or a key)
  const ready = Boolean(H.canSendWith(text, pick.compare ? null : skill, busy)) && !(pick.compare && !H.canCompare(pick.sel)) && !cmpOff && !noCredits;
  const ctl = busy ? { mode: 'stop', disabled: false } : { mode: 'send', disabled: !ready };
  const webLock = online && !!shell.me && shell.me.plan === 'free', webLive = server && !webLock; // CHS-008: locked glyph on Free
  const est = (server && shell.mode === 'credits' ? H.costHint({ credits: (pick.compare ? pick.sel : [pick.model]).reduce((a, id) => a + ((models.find(m => m.id === id) || {}).cost || 0), 0) }, 'credits') : null) as { key: string; vals?: Record<string, unknown> } | null;

  const sendServer = async (q: string, o: { mode?: string; skills?: unknown[] } = {}) => { // a chosen model or Compare: POST turn, columns stream into the session (CH03)
    const turnId = uid(), sessionId = app.state.agent.sessionId, ids = pick.compare ? pick.sel.slice() : [pick.model], mode = o.mode || shell.mode;
    const body = { turnId, sessionId: sessionId || turnId, mode, models: ids, skill: pick.compare || skill === 'auto' ? null : skill, webSearch: !pick.compare && webLive && web, skills: o.skills || [], messages: H.turnMessages(app.state.agent.msgs, q), attachments: M.attachmentsFor({ files: att.files as never, mentions: (desk.local ? M.mentionsIn(q) : []) as never }) }; // the references go in the turn context (chat/digest.js, WF-T05)
    let msgT: number | null = null;
    setGate(null); setOutcome(null); setLive(turnId);
    const res = await R.startRun({ turnId, body, sessionId, stream: streamTurn, onStart: () => {
      const from = app.state.agent.msgs.length;
      app.agentPush({ role: 'user', text: q });
      msgT = Date.now() + Math.random();
      app.agentPush({ role: 'agent', t: msgT, text: ids.length > 1 ? tr('ws.chat.cmp_msg', { n: ids.length }) : '', chips: [], refs: [], mode: 'compare', compare: { turnId, mode, q, cols: [], chosen: null } });
      setText(''); att.clear(); last.current = q; lastFrom.current = from;
      if (onSent) onSent();
    } }) as { ok?: boolean; aborted?: boolean; gate?: unknown };
    setLive(null);
    if (msgT != null) {
      persistRun(app as never, msgT, turnId);
      const st = R.getRun(turnId) as { balance?: unknown } | null; if (st && st.balance) shell.setBalance(st.balance as never);
      setOutcome(res.ok || res.aborted ? (res.aborted ? 'stopped' : 'sent') : 'stream_broke');
      return;
    }
    if (res.gate) { setGate(res.gate); return; } // CHS-044 / 067: the server text and one button; the draft stays
    if (!res.aborted) setOutcome('server_off'); // nothing spins: the draft stays and the note says what to do
  };
  // drop + ask: a file waiting in the import check is imported first (a new schedule, state/io.js) and the question is asked about it
  const cmp = app.state.homeCompare; // WF-T01: a second schedule of the drop, waiting as the compare chip
  const compare = (typed: string) => { // agent/compareDrop.js imports a waiting file first, files the second one as Update N (or apart) and asks
    if (busy || !cmp || cmp.phase === 'working') return;
    if (typed) { setText(''); last.current = typed; }
    if (onSent) onSent();
    import('../agent/compareDrop.ts').then(m => m.compareDropped(app as never, cmp as never, typed, refs as never)).catch(bestEffort('Home compare: the chip shows why it failed'));
  };
  // WF-T09: "build a schedule from this" over a waiting activity list: the preview goes in the chat (a start date in the words re-reads the
  // list from that day) and the import check's Import stays the Accept; nothing is created by Send
  const listTurn = (typed: string): boolean => {
    const pv = v.importPreview, q = String(typed).trim(), ask = pv && pv.meta && pv.meta.list && listAsk(q, localToday());
    if (!ask) return false;
    setText(''); last.current = q;
    app.agentPush({ role: 'user', text: q });
    const say = (err?: unknown) => {
      const p = app.state.importPreview;
      if (err || !p || !p.meta || !p.meta.list) { app.agentPush({ role: 'agent', text: tr('ws.home.list_reread_failed', { err: String(err || '') }), chips: [], mode: 'rules', warn: true }); return; }
      app.agentPush({ role: 'agent', text: listReply(p.meta as never, p.name || ''), chips: [], mode: 'rules' });
    };
    const reread = ask.start && pv?.file && ask.start !== pv.meta?.list?.start ? app.importFile(pv.file, { ...pv.opts, listStart: ask.start }) : Promise.resolve();
    reread.then(err => app.setState(st => st, () => say(err)), say); // the reply lands once the (new) check is committed
    if (onSent) onSent();
    return true;
  };
  // WF-T18 (PLAN-18, UPDATE-19): "merge this into the master" over a waiting schedule file merges it into the open schedule as one proposal
  // (agent/filesApp.js mergeDropped: WBS node, unique ids, tie-in links, Accept = one undo step); the file is not opened in its place
  const mergeTurn = (typed: string): boolean => {
    const pv = v.importPreview, q = String(typed).trim();
    if (!pv || !pv.project || !app.project || !(app.project.activities || []).length || !mergeIntent(q)) return false;
    setText(''); last.current = q;
    import('../agent/filesApp.ts').then(m => m.mergeDropped(app, pv, q)).catch(bestEffort('Home merge: the file stays in the import check'));
    if (onSent) onSent();
    return true;
  };
  const send = (typed = text) => {
    if (busy) return;
    if (cmp && cmp.phase !== 'working') { compare(String(typed).trim()); return; }
    if (mergeTurn(typed)) return;
    if (listTurn(typed)) return;
    if (v.importPreview && v.onPreviewConfirm) { v.onPreviewConfirm(); app.setState(s => s, () => (app.projAfterFiling ? app.projAfterFiling(() => ask(typed)) : ask(typed))); return; } // the question waits for the filing (and the parent prompt)
    ask(typed);
  };
  if (askRef) askRef.current = (q: string) => send(q);
  const ask = (typed: string) => {
    const auto = (skill === 'auto' && !pick.compare && String(typed).trim() ? prepareAuto(String(typed)) : null) as { skills: unknown[] } | null; // F206: own skills go as hidden context, the bubble keeps the typed text
    if (server) { const q = String(typed).trim(); if (q || (!pick.compare && skill)) sendServer(q || (H.skillText(skill, '', app.project) as string), { skills: (sentSkills.current = auto ? auto.skills : []) }); return; }
    const t = H.skillText(skill, typed, app.project) as string; // offline or Auto: a chosen skill with an empty box sends its preset (Decision 6)
    if (!C.canSend(t, busy) || !v.onAgentSend) return;
    if (sending.current) return;
    sending.current = true;
    loadTurns().then(() => { // cold start: agentSend pushes the question only once the turns are loaded
      const before = app.state.agent.msgs, from = before.length;
      if (v.onAgentSend) Promise.resolve(v.onAgentSend(t, 'planner', { refs, ...(auto && auto.skills.length ? { skills: skillsPrompt(auto.skills) } : {}) })).catch(bestEffort('Home send: a turn that threw reads as failed once it ends, with Retry (HOM-062)'));
      app.setState(s => s, () => { // after React commits the user message agentSend pushed
        sending.current = false;
        if (!C.accepted(before, app.state.agent.msgs, from, t)) { setOutcome('not_sent'); return; } // HOM-062: the typed text stays
        setText(''); setOutcome('sent'); turn.current = { text: t, from }; last.current = t; lastFrom.current = from;
        if (onSent) onSent();
        settle(); // a turn that already ended (it threw at once) never shows busy
      });
    }).catch((e) => { sending.current = false; setOutcome('not_sent'); bestEffort('Home send: the chat turns did not load, the text stays')(e); });
  };
  const settle = () => { // HOM-014 / HOM-062: once the turn ends, read its outcome; stopped or failed brings the text back
    if (app.state.agent.busy || !turn.current) return;
    const { text: t, from } = turn.current, msgs = app.state.agent.msgs, out = C.turnOutcome(msgs, from, t) as string;
    turn.current = null; why.current = C.failReason(msgs, from, t);
    if (out === 'failed' || out === 'stopped') setText(x => (x.trim() ? x : t)); // a fallback keeps the rules answer and clears the box
    setOutcome(out);
  };
  useEffect(settle, [v.agBusy]); // eslint-disable-line react-hooks/exhaustive-deps
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (slash.current && slash.current.key(e)) return; // the / list takes Up, Down, Enter and Tab while it shows
    if (att.key(e, text, put)) return; // so does the @ list
    const native = (e as unknown as { nativeEvent?: { isComposing?: boolean } }).nativeEvent;
    if (C.sendKey({ key: e.key, shiftKey: e.shiftKey, isComposing: native && native.isComposing }) !== 'send') return;
    e.preventDefault(); if (!ctl.disabled && ctl.mode === 'send') send();
  };
  const caretTo = useRef<number | null>(null); // where the caret goes once the picked mention is in the box (set in the same commit, before the next key)
  const put = (t: string, caret: number) => { caretTo.current = caret; setText(t); };
  useLayoutEffect(() => { const el = txRef.current, c = caretTo.current; if (el && c != null) { caretTo.current = null; el.focus(); el.setSelectionRange(c, c); } }, [text]);
  const routeQ = useRef(Promise.resolve());
  const route = (files: File[]) => { // schedules, references and photos keep the import path; other files ride with the message (a .txt by content: M.splitSniffed); queued, so chips keep the order they were added in
    routeQ.current = routeQ.current.then(() => M.splitSniffed(files, ACCEPT) as Promise<{ local: File[]; server: File[] }>).then(({ local, server: up }) => {
      if (local.length && v.onAgAttach) v.onAgAttach({ target: { files: local, value: '' } });
      if (up.length) att.add(up);
    }).catch(bestEffort('Home attach: a file that could not be routed is left out'));
  };
  const routeRef = useRef(route); routeRef.current = route;
  const boxRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => { // native, so it runs before HomeDrop's page listener: a drop holding a file to send with the message is the composer's
    const box = boxRef.current;
    if (!box) return undefined;
    const onDrop = (ev: Event) => {
      const e = ev as unknown as globalThis.DragEvent;
      const fs = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
      if (!M.mayRide(fs, ACCEPT)) return; // only schedules and references: HomeDrop imports them as before
      e.preventDefault(); e.stopPropagation(); app.setState({ dropOver: false }); routeRef.current(fs);
    };
    box.addEventListener('drop', onDrop);
    return () => box.removeEventListener('drop', onDrop);
  }, [app]);
  const stop = () => { if (live) R.stopRun(live); else if (v.onAgentStop) v.onAgentStop(); };
  const act = (a?: string) => { // a gate card's or a banner's one button (chat-contract.md cta.action)
    if (a === 'topup') setSheet('topup'); else if (a === 'plans') setSheet('plans'); else if (a === 'byok' || a === 'fixkey') setSheet('key'); else if (a === 'wallet') setSheet('wallet');
    else if (a === 'retry') { setGate(null); send(text); } else if (a === 'credits-once') { setGate(null); sendServer(text.trim(), { mode: 'credits', skills: sentSkills.current }); } // CHS-064: one turn on credits, asked for
  };
  const closeSheet = () => setSheet(null);
  const toAssist = () => app.setState({ tab: 'agent', menu: null });
  const noteMap = C.NOTE as Record<string, string>;
  const rp = (outcome && !noteMap[outcome] && !MINE[outcome] ? C.retryPrompt(outcome, why.current) : null) as { textKey: string; vals?: Record<string, unknown>; reasonKey?: string; action?: string; buttonKey?: string } | null; // the Retry rule, the same line as Assist
  const sheetProps = { api: api as never, me: shell.me, mode: shell.mode, online, onClose: closeSheet, onAction: act };
  const txPaste = {
    onPaste: (e: React.SyntheticEvent<HTMLTextAreaElement>) => {
      const cb = (e as unknown as ClipboardEvent).clipboardData;
      const fs = Array.from((cb && cb.files) || []);
      if (fs.length) { e.preventDefault(); route(fs); }
    },
  } as Record<string, unknown>;
  return (
    <div className="home-cmp-wrap">
      {gate ? <GateCard api={api as never} gate={gate as never} onAction={act} onDismiss={() => setGate(null)} /> : null}
      <LowBalanceBanner api={api as never} me={shell.me} mode={shell.mode} onTopUp={() => act('topup')} onUseKey={() => act('byok')} />
      {noCredits ? <OutOfCredits api={api as never} me={shell.me} mode={shell.mode} onTopUp={() => act('topup')} onUseKey={() => act('byok')} /> : null}
      <div className="home-cmp" data-testid="home-composer" ref={boxRef}>
        {top}
        {text.startsWith('/') ? <div className="smod-slash-host"><Suspense fallback={null}>
          <ModSlash app={app} text={text} ctl={slash} onBuiltin={(t: string) => send(t)} onRan={() => { setText(''); setOutcome('sent'); }} />
        </Suspense></div> : null}
        {refs.length || app.state.homeCompare || v.importPreview || (app.state.homeImport && app.state.homeImport.phase === 'reading') ? (
          <div className="home-cmp-refs" role="list" aria-label={tr('ws.home.refs')} data-testid="home-cmp-refs">
            <Attached app={app} v={v} onCompare={compare} />
            {refs.map(r => (
              <span key={refKey(r)} role="listitem" className="home-cmp-ref" title={tr('ws.home.ref_tip')} data-testid="home-cmp-ref">
                <G n="doc" s={14} /><b>{r.name}</b><span className="home-cmp-refn">{r.kind === 'document' ? tr('ws.home.ref_doc') : tr(r.sheets.length === 1 ? 'ws.home.ref_sheets_1' : 'ws.home.ref_sheets_n', { n: r.sheets.length })}</span>
                <button type="button" className="home-cmp-refx" aria-label={tr('ws.home.ref_remove', { name: r.name })} title={tr('ws.home.ref_remove', { name: r.name })}
                  data-testid="home-cmp-ref-remove" onClick={() => app.setState(s => ({ homeRefs: (s.homeRefs || []).filter(x => refKey(x) !== refKey(r)) }))}><G n="x" s={12} /></button>
              </span>))}
          </div>) : null}
        <FileChips att={att} server={server} />
        <MentionList att={att} text={text} put={put} />
        <textarea ref={txRef} className="home-cmp-tx" aria-label={tr('ws.home.cmp_label')} placeholder={tr(name ? 'ws.home.cmp_ph' : 'ws.home.cmp_ph_none')}
          aria-controls={att.men ? 'home-men-list' : undefined} aria-autocomplete="list"
          data-testid="home-cmp-text" value={text} onChange={e => { setText(e.target.value); att.onText(e.target.value, e.target.selectionStart || 0); if (!busy) setOutcome(null); }} onKeyDown={onKey}
          onBlur={att.close} {...txPaste} />
        <div className="home-cmp-f">
          <button type="button" className="home-cmp-ib" aria-label={tr('ws.home.cmp_attach')} title={tr('ws.home.cmp_attach')} data-testid="home-cmp-attach"
            onClick={() => fileRef.current && fileRef.current.click()}><G n="attach" s={14} /></button>
          <input ref={fileRef} type="file" hidden multiple accept={[...ACCEPT, ...M.TEXT_ACCEPT].join(',')} onChange={(e) => { const fs = Array.from((e.target.files || []) as unknown as File[]); e.target.value = ''; route(fs); }} data-testid="home-cmp-file" />
          <ScheduleChip app={app} name={name} />
          <ModelPicker models={models as never} online={online} mode={shell.mode} byok={shell.me && shell.me.byok} max={max} pick={pick}
            onLocal={(r: ChatModelInfo) => { const p = (r as { provider?: string }).provider; if (p && v.agChat && v.agChat.onProvider) v.agChat.onProvider(p); }}
            onSetup={() => (v.onAgOpenModels ? v.onAgOpenModels() : app.setState({ tab: 'models' }))} onPlans={() => setSheet('plans')} onKey={() => setSheet('key')}
            extra={(close) => <><ModelSection app={app as never} agChat={v.agChat as never} local={desk.local} clis={desk.clis as never} online={online} close={close} />{desk.local ? <LocalCliSection clis={desk.clis} agChat={v.agChat} close={close} onOpenCli={onOpenCli} onSetup={() => (v.onAgOpenModels ? v.onAgOpenModels() : app.setState({ tab: 'models' }))} /> : null}</>} />
          {pick.compare ? null : <SkillMenu skill={skill} onSkill={setSkill} />}
          {pick.compare ? null : <FolderPick />}
          {pick.compare ? null : <SolvMcpChip app={app} />}
          {pick.compare || webLock ? null : (
            <button type="button" className={'home-cmp-ib' + (webLive && web ? ' on' : '')} aria-pressed={webLive && web} aria-disabled={!webLive || undefined}
              aria-label={tr('ws.chat.web')} title={tr(webLive ? 'ws.chat.web' : 'ws.chat.web_off')}
              data-testid="home-cmp-web" onClick={() => { if (webLive) setWeb(w => !w); }}><Globe /></button>)}
          <span className="hc-sp" />
          <button type="button" className="home-cmp-send" disabled={ctl.disabled} data-testid={ctl.mode === 'stop' ? 'home-cmp-stop' : 'home-cmp-send'}
            aria-label={tr(ctl.mode === 'stop' ? 'ws.home.cmp_stop' : 'ws.home.cmp_send') + ' ' + tr('ws.home.q_tab')}
            title={tr(ctl.mode === 'stop' ? 'ws.home.cmp_stop' : 'ws.home.cmp_send') + ' ' + tr('ws.home.q_tab')}
            onClick={() => (ctl.mode === 'stop' ? stop() : send())}>{tr(ctl.mode === 'stop' ? 'ws.home.cmp_stop' : 'ws.home.cmp_send')}</button>
        </div>
        {showBill ? (
          <div className="hc-bill" role="group" aria-label={tr('ws.chat.billing_label')} data-testid="home-cmp-bill">
            <BillingSwitch api={api as never} me={shell.me} mode={shell.mode} onChange={shell.setMode} />
            <span className="hc-sp" />
            {est ? <span className="hc-mono" data-testid="home-cmp-est">{tr(est.key, est.vals)}</span> : null}
            {shell.mode === 'byok' ? <KeyChip api={api as never} me={shell.me} onOpen={() => setSheet('key')} /> : <BalanceChip api={api as never} me={shell.me} onOpen={() => setSheet('wallet')} />}
          </div>
        ) : (
          <div className="hc-bill" data-testid="home-cmp-demo-cfg">
            <button type="button" className="home-link" data-testid="home-cmp-configure" onClick={() => setDemoBillOpen(true)}>{tr('ws.home.cmp_configure')}</button>
          </div>
        )}
      </div>
      {used ? <div className="sk-used" data-testid="sk-used-line">{tr('ws.sk.used_line', { names: used.names.join(', ') })} · {tr(used.how === 'named' ? 'ws.sk.how_named' : 'ws.sk.how_auto')}</div> : null}
      <Hint />
      <p className="home-cmp-note" aria-live="polite" data-testid="home-cmp-note">
        {cmpOff ? <span data-testid="home-cmp-cmp-offline">{tr('ws.chat.cmp_offline_note')}</span> : busy ? tr('ws.home.cmp_working') : outcome ? <>
          {MINE[outcome] ? <span>{tr(MINE[outcome])}</span> : rp ? <span>{tr(rp.textKey, { ...rp.vals, reason: rp.reasonKey ? tr(rp.reasonKey) : '' })}</span> : <span>{tr(noteMap[outcome])}</span>}
          {rp && rp.action && rp.buttonKey ? <button type="button" className="home-link" data-testid={rp.action === 'retry_model' ? 'home-cmp-retry-model' : 'home-cmp-retry'} onClick={() => send(last.current)}>{tr(rp.buttonKey)}</button> : null}
          <button type="button" className="home-link" data-testid="home-cmp-open-assist" onClick={toAssist}>{tr('ws.home.cmp_open_assist')}</button>
          {lastFrom.current >= 0 ? <OpenChips app={app} from={lastFrom.current} /> : null}
        </> : null}
      </p>
      {sheet === 'plans' ? <PlansSheet {...sheetProps} /> : sheet === 'key' ? <KeySheet {...sheetProps} /> : sheet === 'topup' ? <TopUpSheet {...sheetProps} /> : sheet === 'wallet' ? <WalletSheet {...sheetProps} /> : null}
    </div>
  );
}
