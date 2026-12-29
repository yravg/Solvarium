// Agent run in the chat thread (boards CH18 agent run, CH19 steering and approvals, CH20 answers and changes). Thin view over the pure
// run model (./runModel.ts) and transitions (./steering.ts): every click becomes a command handed to onSteer / onApprove / onReject, and
// the host maps it to a handler the app already has (steering.ts agentRunProps). Nothing here writes the schedule.
import { Fragment, useCallback, useEffect, useState } from 'react';
import type { ButtonHTMLAttributes, CSSProperties, Dispatch, KeyboardEvent, ReactElement, SetStateAction } from 'react';
import { bestEffort } from '../../../util/safe.ts';
import { tr, addStrings, useLocale } from '../../../i18n/index.js';
import strings from '../../../i18n/ws/agentrun.json' with { type: 'json' };
import { AgentAvatar, Markdown } from '../../AgentBits.tsx';
import { AUTO_APPLY_MAX } from '../../../agent/autoApply.ts';
import { formatAgentTime } from '../../../agent/steps.js';
import { headerOf, traceOf, approvalRows, impactLevel, changeSummary, dialRows, DIAL_STOPS, fmtSec } from './runModel.ts';
import type { AgentProposal, AgentRunModel, AgentStepState, AgentToolTier, ChangeSummaryRow } from './runModel.ts';
import { queueNote, removeNote, markNow, markSent, nextNote, pending, decide, keyCommand } from './steering.ts';
import type { DecisionCommand, QueuedNote, SteerCommand } from './steering.ts';
import './agentRun.css';

addStrings(strings);

const P = {
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', chev: '<path d="M6 9l6 6 6-6"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18"/>', play: '<path d="M7 5l11 7-11 7z"/>',
  retry: '<path d="M4 12a8 8 0 1 1 3 6.2M4 19v-5h5"/>', spin: '<path d="M12 4a8 8 0 1 0 8 8"/>', copy: '<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
  send: '<path d="M5 12h14M13 6l6 6-6 6"/>', up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>', flat: '<path d="M5 12h14"/>',
  read: '<path d="M5 4h9l5 5v11H5z"/><path d="M14 4v5h5"/>', gauge: '<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-5"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', undo: '<path d="M9 7L4 12l5 5M4 12h9a6 6 0 0 1 0 12"/>', bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  thumb: '<path d="M8 11v8H4v-8zM8 11l4-7c2 0 3 1 3 3l-.5 3H19a1 1 0 0 1 1 1.2l-1.3 6A2 2 0 0 1 16.8 19H8"/>', table: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 10h16M10 10v9"/>',
  file: '<path d="M5 4h9l5 5v11H5z"/>',
} as const;

type GlyphName = keyof typeof P;

const G = ({ n, s = 14, cls, style }: { n: GlyphName; s?: number; cls?: string; style?: CSSProperties }): ReactElement => (
  <svg className={cls} style={style} width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: P[n] }} />
);
const Spin = ({ s = 12 }: { s?: number }): ReactElement => <G n="spin" s={s} cls="agr-spin" />;
const TIER_ICON: Record<string, GlyphName> = { T0: 'read', T1: 'edit', T2: 'check', T3: 'send' };
const secs = (ms: number | null | undefined): string => tr('ws.agr.secs', { s: fmtSec(ms) });
const Tier = ({ t }: { t: AgentToolTier }): ReactElement => <span className={'agr-tier t' + String(t).slice(1)}>{t} {tr('ws.agr.tier_' + t)}</span>;

interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  ico?: GlyphName;
  kb?: string;
  pri?: boolean;
  sm?: boolean;
}

const Btn = ({ label, ico, kb, pri, sm, ...rest }: BtnProps): ReactElement => (
  <button type="button" className={'agr-btn' + (pri ? ' pri' : '') + (sm ? ' agr-sm' : '')} {...rest}>{ico ? <G n={ico} s={13} /> : null}{label}{kb ? <kbd>{kb}</kbd> : null}</button>
);

const STATUS_CLASS: Record<string, string> = { running: 'run', done: 'ok', failed: 'bad', stopped: 'bad' };
const Status = ({ k }: { k: AgentStepState }): ReactElement => (
  <span className={'agr-st ' + (STATUS_CLASS[k] || '')}>
    {k === 'running' ? <Spin /> : <G n={k === 'done' ? 'check' : 'x'} s={12} />}{tr('ws.agr.st_' + k)}
  </span>
);

const copyText = (text: string): Promise<boolean> => {
  const s = String(text || '');
  const fallback = (): boolean => {
    try {
      const ta = document.createElement('textarea');
      ta.value = s;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch { return false; }
  };
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(s).then(() => true, fallback);
  } catch (e) { bestEffort('clipboard API refused: textarea fallback below')(e); }
  return Promise.resolve(fallback());
};

const STEP_CLS: Record<AgentStepState, string> = { pending: 'pend', running: 'run', done: 'done', failed: 'fail', stopped: 'fail' };

function PlanCard({ run, steer, onKey }: { run: AgentRunModel; steer: (cmd: SteerCommand) => void; onKey: (e: KeyboardEvent<HTMLElement>) => void }): ReactElement {
  const steps = run.steps;
  const n = steps.length;
  const mode = run.phase;
  const cur = steps.findIndex(s => s.state === 'running' || s.state === 'failed' || s.state === 'stopped');
  const at = cur < 0 ? n : cur + 1;
  const bad = mode === 'failed' || mode === 'stopped';
  const head = mode === 'plan' ? <><span className="astt"><G n="spark" />{tr('ws.agr.plan_ready')}</span><span className="est">{tr('ws.agr.n_steps', { n })}</span></>
    : mode === 'running' ? <><span className="astt"><Spin s={14} />{tr('ws.agr.running_step', { i: at, n })}</span><span className="est">{secs(run.elapsedMs)}</span></>
      : <><span className="astt" style={{ color: 'var(--bad-ink)' }}><G n="x" />{tr('ws.agr.stopped_at', { i: Math.min(at, Math.max(n, 1)), n: Math.max(n, 1) })}</span><span className="est">{secs(run.elapsedMs)}</span></>;
  return (
    <section className="agr-card" aria-label={tr('ws.agr.plan')} data-testid="agr-plan" data-mode={mode} tabIndex={mode === 'plan' ? 0 : undefined} onKeyDown={mode === 'plan' ? onKey : undefined}>
      <div className="agr-ph">{head}</div>
      {run.question ? <div className="agr-pt">{run.question}</div> : null}
      <ol className="agr-pl" data-testid={mode === 'running' ? 'ag-steps-live' : undefined}>
        {steps.map((s, i) => {
          const cls = STEP_CLS[s.state];
          const mark = s.state === 'done' ? <G n="check" s={13} cls="ck" /> : s.state === 'running' ? <Spin s={13} /> : s.state === 'pending' ? i + 1 : <G n="x" s={13} />;
          const as = s.state === 'done' ? <span className="as adn">{secs(s.ms)}</span>
            : s.state === 'running' || s.state === 'failed' || s.state === 'stopped' ? <span className="as"><Status k={s.state} /></span>
              : <span className="as">{tr(mode === 'plan' ? 'ws.agr.st_waiting' : 'ws.agr.st_not_started')}</span>;
          return (
            <li key={s.id + i} className={'agr-s ' + cls} data-testid="agr-step" data-state={s.state}>
              <span className="amk">{mark}</span>{i < n - 1 ? <i className="rail" /> : null}
              <div className="amn">
                <span className="anm">{s.label}</span>
                {s.detail ? <span className="asub"><span>{s.detail}</span></span> : null}
              </div>
              {as}
            </li>
          );
        })}
      </ol>
      {mode === 'plan' ? (
        <div className="agr-ft"><span className="ahint">{tr('ws.agr.plan_hint')}</span>
          {run.can.edit ? <Btn label={tr('ws.agr.edit_plan')} ico="edit" onClick={() => steer({ kind: 'edit', text: run.question })} /> : null}
          {run.can.askFirst ? <Btn label={tr('ws.agr.cancel')} kb={tr('ws.agr.k_esc')} onClick={() => steer({ kind: 'cancel' })} /> : null}
          {run.can.askFirst ? <Btn pri label={tr('ws.agr.run_plan')} ico="play" kb={tr('ws.agr.k_enter')} data-testid="agr-run-plan" onClick={() => steer({ kind: 'run', text: run.question })} /> : null}
        </div>
      ) : mode === 'running' ? (
        <div className="agr-ft"><span className="alb">{tr('ws.agr.step_of', { i: at, n })}<span className="el">{secs(run.elapsedMs)}</span></span>
          {run.can.stop ? <span className="ac"><button type="button" className="agr-stop" data-testid="agr-stop" onClick={() => steer({ kind: 'stop' })}><i />{tr('ws.agr.stop')}</button></span> : null}
        </div>
      ) : bad ? (
        <div className="agr-ft"><span className="ahint">{tr(mode === 'failed' ? 'ws.agr.fail_hint' : 'ws.agr.stop_hint')}</span>
          {run.can.retry && run.question ? <Btn pri label={tr('ws.agr.retry')} ico="retry" data-testid="agr-retry" onClick={() => steer({ kind: 'retry', text: run.question })} /> : null}
        </div>
      ) : null}
    </section>
  );
}

function ThinkFold({ run }: { run: AgentRunModel }): ReactElement | null {
  const [open, setOpen] = useState(false);
  if (!run.steps.length) return null;
  return (
    <section className="agr-card agr-th" aria-label={tr('ws.agr.thinking')}>
      <button type="button" className="ahd" aria-expanded={open} onClick={() => setOpen(o => !o)} data-testid="agr-think" style={{ border: 0, background: 'transparent', padding: 0, textAlign: 'start' }}>
        <span className="agr-px" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <i key={i} style={{ animation: 'none', opacity: .55 }} />)}</span>
        <span>{tr('ws.agr.thought_for', { s: secs(run.elapsedMs) })}</span>
        <span className="acv" style={{ transform: open ? 'rotate(180deg)' : undefined }}><G n="chev" s={12} /></span>
      </button>
      {open ? (
        <ol className="agr-tl">
          {run.steps.map((s, i) => (
            <li key={s.id + i} className={s.state === 'failed' ? undefined : 'ok'} style={{ animationDelay: i * 120 + 'ms' }}><span className="nd" />
              <div><div className="alb">{s.label}</div>
                {s.detail ? <div className="agr-srcs">{String(s.detail).split(', ').slice(0, 3).map((c, k) => <span key={k} className="agr-src" style={{ animationDelay: k * 90 + 'ms' }}><i>{c.charAt(0).toUpperCase()}</i>{c}</span>)}
                  {String(s.detail).split(', ').length > 3 ? <span className="agr-src more">{'+' + (String(s.detail).split(', ').length - 3)}</span> : null}</div> : null}
              </div>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}

function ToolCard({ run }: { run: AgentRunModel }): ReactElement | null {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState('');
  const t = run.tool;
  const p = run.proposal;
  if (!t) return null;
  const input = JSON.stringify({ request: run.question }, null, 2);
  const output = JSON.stringify(p ? { proposal: String(p.t), changes: p.editCount, applied: false } : { reply: String((run.answer && run.answer.text) || '').slice(0, 160) }, null, 2);
  const cp = (which: string, text: string): Promise<void> => copyText(text).then(okd => setCopied(okd ? which : ''));
  return (
    <section className="agr-card agr-tg" aria-label={tr('ws.agr.tool_calls')} data-testid="agr-tool">
      <div className="gh"><span className="stk"><span className="agr-ic"><G n={TIER_ICON[t.tier] || 'read'} s={12} /></span></span>{tr('ws.agr.n_tool_calls', { n: 1 })}<span className="atm">{'· ' + secs(run.elapsedMs)}</span></div>
      <div className={'agr-tc li' + (open ? ' open' : '')}>
        <button type="button" className="th" aria-expanded={open} onClick={() => setOpen(o => !o)} data-testid="agr-tool-row">
          <span className="agr-ic"><G n={TIER_ICON[t.tier] || 'read'} s={12} /></span>
          <span className="amn"><span className="agr-code">{t.name}</span><span className="asm">{p ? p.summary : run.question}</span></span>
          <Tier t={t.tier} /><span className="atm">{secs(run.elapsedMs)}</span><Status k={run.phase === 'failed' ? 'failed' : 'done'} />
          <span className="acv"><G n="chev" s={12} /></span>
        </button>
        {open ? (
          <div className="bd">
            <div><div className="albl">{tr('ws.agr.input')}<button type="button" className="acp" onClick={() => cp('in', input)}><G n="copy" s={11} />{tr(copied === 'in' ? 'ws.agr.copied' : 'ws.agr.copy')}</button></div><pre>{input}</pre></div>
            <div><div className="albl">{tr('ws.agr.output')}<button type="button" className="acp" onClick={() => cp('out', output)}><G n="copy" s={11} />{tr(copied === 'out' ? 'ws.agr.copied' : 'ws.agr.copy')}</button></div><pre>{output}</pre></div>
            <span className="agr-mu" style={{ fontSize: 11.5 }}>{tr(t.modelOk ? 'ws.agr.gate_ok' : 'ws.agr.gate_no', { tool: t.name, tier: t.tier, max: t.max })}</span>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function Trace({ run }: { run: AgentRunModel }): ReactElement {
  const [sel, setSel] = useState(-1);
  const { spans, totalMs, ticks } = traceOf(run);
  const end = ticks[ticks.length - 1] || 1;
  const pct = (ms: number): string => (ms / end * 100) + '%';
  const s = spans[sel];
  return (
    <section className="agr-card agr-wf" aria-label={tr('ws.agr.trace')} data-testid="agr-trace" style={s ? { paddingBottom: 230 } : undefined}>
      <div className="ahd"><b>{tr('ws.agr.trace')}</b><span className="ats">{tr('ws.agr.trace_sum', { s: secs(totalMs), n: spans.length })}</span></div>
      <div className="ax"><span /><div className="atk2">{ticks.map(t => <span key={t} style={{ left: pct(t) }}>{secs(t)}</span>)}</div></div>
      {spans.map((x, i) => (
        <div key={x.key} role="button" tabIndex={0} aria-pressed={i === sel} className={'agr-r ' + x.kind + (i === sel ? ' on' : '')} style={{ '--d': x.depth * 16 + 'px', animationDelay: i * 40 + 'ms' }}
          onClick={() => setSel(i === sel ? -1 : i)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(i === sel ? -1 : i); } }}>
          <div className="anm2">{x.kind === 'agent' ? <G n="chev" s={10} cls="acv" /> : <span className="alf" />}<span className="asw" /><span className="attl">{x.depth ? x.name : tr('ws.agr.run_span')}</span><span className="rdt">{x.depth ? x.detail || '' : x.name}</span></div>
          <div className="atr"><span className="bar" style={{ left: pct(x.startMs), width: pct(Math.max(x.ms, end / 400)), animationDelay: i * 40 + 'ms' }} />
            <span className="atg" style={{ left: 'calc(' + pct(x.startMs + x.ms) + ' + 6px)' }}>{secs(x.ms)}{x.slow ? <span className="slow">{tr('ws.agr.slowest')}</span> : null}</span></div>
        </div>
      ))}
      {s ? (
        <div className="agr-dp" role="dialog" aria-label={s.depth ? s.name : tr('ws.agr.run_span')} style={{ left: 250, top: 74 + (sel + 1) * 30 }}>
          <div className="ahd"><b>{s.depth ? s.name : tr('ws.agr.run_span')}</b>{!s.depth && run.tool ? <Tier t={run.tool.tier} /> : null}</div>
          <dl className="ast">
            <div><dt>{tr('ws.agr.started')}</dt><dd>{secs(s.startMs)}</dd></div>
            <div><dt>{tr('ws.agr.duration')}</dt><dd>{secs(s.ms)}</dd></div>
            <div><dt>{tr('ws.agr.parent')}</dt><dd>{s.parent ? tr('ws.agr.run_span') : '—'}</dd></div>
            <div><dt>{tr('ws.agr.state')}</dt><dd>{tr('ws.agr.st_' + (s.state || (run.phase === 'failed' ? 'failed' : 'done')))}</dd></div>
          </dl>
          {s.detail ? <div className="io">{s.detail}</div> : null}
        </div>
      ) : null}
    </section>
  );
}

function AnswerCard({ run, steer, compact }: { run: AgentRunModel; steer: (cmd: SteerCommand) => void; compact?: boolean }): ReactElement {
  const [lit, setLit] = useState(0);
  const [copied, setCopied] = useState(false);
  const streaming = run.phase === 'running';
  const a = run.answer;
  const src = run.sources;
  const text = streaming ? run.stream : a ? a.text : '';
  const model = a ? (a.mode === 'rules' || !a.mode ? tr('ws.agr.rules') : String(a.mode).replace(/^llm:/, '')) : '';
  const L = src[lit - 1];
  return (
    <section className={'agr-card' + (compact ? ' agr-an-compact' : '')} aria-label={tr('ws.agr.answer')} data-testid="agr-answer">
      <div className="agr-an">
        {!compact && run.scope.length ? <div className="agr-sc">{run.scope.map((c, i) => <div key={c.key} className="c" style={{ animationDelay: i * 80 + 'ms' }}><span className="s">{tr('ws.agr.sc_' + c.key)}<em>{c.count}</em></span><b>{c.label}</b></div>)}</div> : null}
        {!compact || streaming ? <div className="agr-lbl">{streaming ? <><Spin /><span className="agr-live">{tr('ws.agr.reading')}</span></> : <><G n="check" s={12} />{src.length ? tr(src.length === 1 ? 'ws.agr.answered_1' : 'ws.agr.answered_n', { n: src.length }) : tr('ws.agr.answered')}</>}</div> : null}
        <div className="agr-tx" aria-live={streaming ? 'polite' : undefined}>
          <Markdown text={text} nums={streaming ? null : a && a.nums} onNum={run.can.source ? (num: never) => steer({ kind: 'source', num }) : undefined} />
          {streaming ? <span className="agr-cr" /> : null}
        </div>
        {!streaming && src.length ? (
          <div className="agr-chs" role="list" aria-label={tr('ws.agr.sources')}>
            {src.map(s => (
              <button key={s.key} type="button" role="listitem" className={'ach' + (lit === s.n ? ' lit' : '')} data-testid="agr-src" style={{ border: 0 }}
                onMouseEnter={() => setLit(s.n)} onFocus={() => setLit(s.n)} onMouseLeave={() => setLit(0)}
                onClick={run.can.source ? () => steer({ kind: 'source', num: s.num }) : undefined}><i>{s.label.charAt(0).toUpperCase()}</i>{s.label}<em>{s.n}</em></button>
            ))}
          </div>
        ) : null}
        {L ? <div className="agr-prv" data-testid="agr-src-preview"><div className="ahd"><span className="agr-ic"><G n="file" s={12} /></span><b>{L.label}</b><span className="agr-mu">{L.kind}</span></div><q>{L.tip}</q>{run.can.source ? <span className="ln">{tr('ws.agr.open_source')}</span> : null}</div> : null}
      </div>
      {streaming ? (
        <div className="agr-ac">{run.can.stop && !run.steps.length ? <button type="button" className="agr-stop" onClick={() => steer({ kind: 'stop' })}><i />{tr('ws.agr.stop')}</button> : null}<span className="astt2">{tr('ws.agr.reading_n', { n: run.scope.length, s: secs(run.elapsedMs) })}</span></div>
      ) : (
        <>
          {a && a.followUps.length && run.can.followUp ? (
            <div className="agr-an" style={{ paddingTop: 0, paddingBottom: 4 }}><div className="agr-fl"><span className="alb">{tr('ws.agr.follow_up')}</span>
              {a.followUps.map((f, i) => <button key={i} type="button" onClick={() => steer({ kind: 'followUp', text: f })}><G n="send" s={12} />{f}</button>)}</div></div>
          ) : null}
          <div className="agr-ac">
            {run.can.feedback ? <>
              <button type="button" className={'aib' + (a && a.feedback === 'up' ? ' on' : '')} aria-pressed={!!(a && a.feedback === 'up')} aria-label={tr('ws.agr.helpful')} title={tr('ws.agr.helpful')} onClick={() => steer({ kind: 'feedback', vote: 'up' })}><G n="thumb" /></button>
              <button type="button" className={'aib' + (a && a.feedback === 'down' ? ' on' : '')} aria-pressed={!!(a && a.feedback === 'down')} aria-label={tr('ws.agr.not_helpful')} title={tr('ws.agr.not_helpful')} onClick={() => steer({ kind: 'feedback', vote: 'down' })}><G n="thumb" style={{ transform: 'scaleY(-1)' }} /></button>
            </> : null}
            {run.can.copy ? <button type="button" className={'aib' + (copied ? ' on' : '')} aria-label={tr(copied ? 'ws.agr.copied' : 'ws.agr.copy')} title={tr(copied ? 'ws.agr.copied' : 'ws.agr.copy')} onClick={() => copyText(text).then(setCopied)}><G n="copy" /></button> : null}
            {run.can.retry && run.question && run.phase !== 'failed' ? <button type="button" className="aib" aria-label={tr('ws.agr.retry')} title={tr('ws.agr.retry')} onClick={() => steer({ kind: 'retry', text: run.question })}><G n="retry" /></button> : null}
            <span className="astt2"><b>{model}</b>{' · ' + secs(run.elapsedMs)}</span>
          </div>
        </>
      )}
    </section>
  );
}

function ChangeSummary({ p }: { p: AgentProposal }): ReactElement {
  const rows = changeSummary(p);
  const val = (r: ChangeSummaryRow): string =>
    r.key === 'size'
      ? tr('ws.agr.n_changes', { c: r.changes, a: r.activities })
      : r.before != null
        ? tr('ws.agr.from_to', { a: r.before, b: r.after }) + (r.delta ? ' (' + r.delta + ')' : '')
        : String(r.after);
  return (
    <section className="agr-card agr-cs" aria-label={tr('ws.agr.cs_title')} data-testid="agr-summary">
      <div className="ahd"><G n="table" />{tr('ws.agr.cs_title')}</div>
      <dl>{rows.map((r, i) => (
        <div key={r.key} className="rw" style={{ animationDelay: i * 60 + 'ms' }}><dt>{tr('ws.agr.cs_' + r.key)}</dt>
          <dd><span className={'atr' + (r.dir === 'up' ? ' b' : r.dir === 'dn' ? ' g' : '')}><G n={r.dir === 'up' ? 'up' : r.dir === 'dn' ? 'down' : 'flat'} s={11} /></span>{val(r)}</dd></div>
      ))}</dl>
      <div className="aft"><span style={{ flex: 1 }}>{tr('ws.agr.cs_foot')}</span></div>
    </section>
  );
}

const DIFF_MAX = 12;
function InlineDiff({ run, steer }: { run: AgentRunModel; steer: (cmd: SteerCommand) => void }): ReactElement | null {
  const p = run.proposal;
  if (!p) return null;
  const applied = p.status === 'accepted';
  const edits = p.edits || [];
  const acts = new Set(edits.map(e => e.activityId || e.name)).size;
  const undo = decide(run, 'undo');
  return (
    <section className="agr-card" aria-label={tr('ws.agr.diff')} data-testid="agr-diff">
      <div className="agr-df"><div className="alb"><G n="edit" s={12} />{tr('ws.agr.diff_hint')}</div>
        <table className="agr-dt"><thead><tr><th>{tr('ws.agr.col_activity')}</th><th>{tr('ws.agr.col_field')}</th><th>{tr('ws.agr.col_change')}</th></tr></thead>
          <tbody>{edits.slice(0, DIFF_MAX).map((e, i) => {
            const id = e.activityId || '';
            const nm = String(e.name || '').startsWith(id + ' ') ? String(e.name).slice(id.length + 1) : e.name || id;
            return (<tr key={e.key || i}><td>{id ? <span className="id">{id}</span> : null}{nm}</td><td>{e.field}</td>
              <td><span className={'agr-chg' + (applied ? ' acc' : '')}><del aria-label={tr('ws.agr.was', { v: String(e.before) })}>{String(e.before)}</del><ins>{String(e.after)}</ins></span></td></tr>);
          })}
          {edits.length > DIFF_MAX ? <tr><td colSpan={3} className="agr-mu">{tr('ws.agr.more_rows', { n: edits.length - DIFF_MAX })}</td></tr> : null}</tbody></table></div>
      <div className="agr-dtf">{applied
        ? <><span className="aok"><G n="check" />{tr('ws.agr.applied_n', { n: edits.length })}</span>{undo ? <span className="ac"><Btn label={tr('ws.agr.undo')} ico="undo" data-testid="agr-undo" onClick={() => steer({ kind: 'undo' })} /></span> : null}</>
        : <span className="ct">{tr('ws.agr.n_changes', { c: <b>{edits.length}</b>, a: acts })}</span>}</div>
    </section>
  );
}

interface ApprovalProps {
  run: AgentRunModel;
  steer: (cmd: SteerCommand) => void;
  onApprove?: (cmd: DecisionCommand) => void;
  onReject?: (cmd: DecisionCommand) => void;
  onKey: (e: KeyboardEvent<HTMLElement>) => void;
}

function Approval({ run, steer, onApprove, onReject, onKey }: ApprovalProps): ReactElement | null {
  const p = run.proposal;
  const [rationale, setRationale] = useState('');
  if (!p) return null;
  const rows = approvalRows(p);
  const lvl = impactLevel(p);
  const acc = decide(run, 'accept');
  const rej = decide(run, 'reject');
  const more = (p.edits || []).length - rows.length;
  const auto = run.autonomy === 'auto';
  const accept = (): void => { if (acc && onApprove) onApprove({ ...acc, rationale: rationale.trim() || undefined }); };
  return (
    <section className="agr-card agr-ap" aria-label={tr('ws.agr.approval')} data-testid="agr-approval" tabIndex={0} onKeyDown={onKey}>
      <div className="ahd"><span className="agr-ic" style={{ width: 28, height: 28 }}><G n="edit" /></span>
        <div className="att"><h3>{tr('ws.agr.ap_title')}</h3><p>{tr('ws.agr.ap_sub', { summary: String(p.summary || '').replace(/[.\s]+$/, '') })}</p></div>
        <span className={'agr-risk' + (lvl === 'medium' ? '' : ' ' + lvl)}><i />{tr('ws.agr.lvl_' + lvl)}</span></div>
      {rows.length ? <div className="pv"><div className="agr-dl">{rows.map(r => (
        <Fragment key={r.key}><span className="adk">{r.label + (r.field ? ', ' + r.field : '')}</span><span className="adv">{tr('ws.agr.from_to', { a: r.before, b: r.after })}</span><span className={'adm' + (r.dir === 'up' ? ' up' : r.dir === 'dn' ? ' dn' : '')}>{r.delta || ''}</span></Fragment>
      ))}{more > 0 ? <><span className="adk">{tr('ws.agr.more_rows', { n: more })}</span><span /><span /></> : null}</div></div> : null}
      {p.planOnly ? <div className="al">{tr('ws.agr.plan_only')}</div> : p.expired ? <div className="al">{tr('ws.agr.expired')}</div> : p.held ? <div className="al">{tr('ws.agr.held', { why: p.held })}</div> : null}
      {acc ? (
        <label className="al" style={{ display: 'block' }}>
          <span style={{ display: 'block', marginBottom: 2 }}>{tr('ws.agr.rationale')}</span>
          <input type="text" value={rationale} maxLength={500} data-testid="agent-rationale" placeholder={tr('ws.agr.rationale_ph')}
            onChange={(e) => setRationale(e.target.value)}
            style={{ width: '100%', boxSizing: 'border-box', fontFamily: 'inherit', fontSize: 'inherit', padding: '4px 8px', border: '1px solid var(--line)', borderRadius: 4 }} />
        </label>
      ) : null}
      {run.can.autonomy && !p.planOnly ? (
        <div className="al"><button type="button" role="switch" aria-checked={auto} className={'agr-ck' + (auto ? ' on' : '')} style={{ border: 0, padding: 0 }} aria-label={tr('ws.agr.auto_line', { n: AUTO_APPLY_MAX })}
          onClick={() => steer({ kind: 'autonomy', value: auto ? 'accept' : 'auto' })}>{auto ? <G n="check" s={11} /> : null}</button>
          {tr('ws.agr.auto_line', { n: AUTO_APPLY_MAX })}<span className="agr-mu">{tr(auto ? 'ws.agr.auto_on' : 'ws.agr.auto_off')}</span></div>
      ) : null}
      <div className="aft"><span className="ex"><Tier t="T2" /> {tr('ws.agr.ap_rule', { n: p.editCount || (p.edits || []).length })}</span>
        {run.can.edit ? <Btn label={tr('ws.agr.edit')} ico="edit" onClick={() => steer({ kind: 'edit', text: run.question })} /> : null}
        <Btn label={tr('ws.agr.reject')} kb={tr('ws.agr.k_esc')} disabled={!rej} data-testid="agent-reject" onClick={() => rej && onReject && onReject(rej)} />
        <Btn pri label={tr('ws.agr.accept')} ico="check" kb={tr('ws.agr.k_enter')} disabled={!acc} data-testid="agent-accept" onClick={accept} />
      </div>
    </section>
  );
}

const Rejected = ({ p }: { p: AgentProposal }): ReactElement => (
  <section className="agr-card agr-ap" aria-label={tr('ws.agr.rejected')} data-testid="agr-resolved">
    <div className="agr-res no"><span className="mkr"><G n="x" s={12} /></span><span className="rtx">{tr('ws.agr.rejected') + ' '}<span>{tr('ws.agr.nothing_changed')}</span></span><span className="atm">{p.summary}</span></div>
  </section>
);

interface SteeringProps {
  notes: QueuedNote[];
  setNotes: Dispatch<SetStateAction<QueuedNote[]>>;
  run: AgentRunModel;
  steer: (cmd: SteerCommand) => void;
}

function Steering({ notes, setNotes, run, steer }: SteeringProps): ReactElement {
  const [text, setText] = useState('');
  const open = pending(notes);
  const add = (): void => { if (!text.trim()) return; setNotes(q => queueNote(q, text, 'n' + Date.now())); setText(''); };
  return (
    <section className="agr-card" aria-label={tr('ws.agr.steering')} data-testid="agr-steer">
      {open.length ? (
        <div className="agr-qd"><span className="alb">{tr('ws.agr.queued_n', { n: open.length })}</span>
          {open.map(n => (
            <div key={n.id} className="ach"><span className="atx">{n.text}</span>
              {run.can.stop ? <button type="button" className="ap" title={tr('ws.agr.apply_now_tip')} data-testid="agr-apply-now" onClick={() => { setNotes(q => markNow(q, n.id)); steer({ kind: 'stop' }); }}><G n="bolt" s={11} />{tr('ws.agr.apply_now')}</button> : null}
              <button type="button" className="x" aria-label={tr('ws.agr.remove_note')} style={{ border: 0, background: 'transparent' }} onClick={() => setNotes(q => removeNote(q, n.id))}><G n="x" s={10} /></button>
            </div>
          ))}
        </div>
      ) : null}
      <div className="agr-cp" style={{ marginTop: open.length ? 0 : 12 }}>
        <div className={'fl' + (text ? ' ty' : '')}>
          <input type="text" value={text} aria-label={tr('ws.agr.note_label')} placeholder={tr('ws.agr.note_ph')} data-testid="agr-note-input" maxLength={2000}
            style={{ flex: 1, minWidth: 0, border: 0, outline: 0, background: 'transparent', fontFamily: 'inherit', fontSize: 'inherit', color: 'inherit', height: 38 }}
            onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } else if (e.key === 'Escape') setText(''); }} />
          <button type="button" className={'sd' + (text.trim() ? '' : ' off')} aria-label={tr('ws.agr.note_send')} disabled={!text.trim()} data-testid="agr-note-send" onClick={add}><G n="send" s={13} /></button>
        </div>
        <div className="hn"><span><kbd>{tr('ws.agr.k_enter')}</kbd> {tr('ws.agr.k_queue')}</span><span><kbd>{tr('ws.agr.k_esc')}</kbd> {tr('ws.agr.k_clear')}</span><span>{tr('ws.agr.note_rule')}</span></div>
      </div>
    </section>
  );
}

export interface AutonomyDialProps {
  run?: AgentRunModel | null;
  onSteer?: (cmd: SteerCommand) => void;
}

export function AutonomyDial({ run, onSteer }: AutonomyDialProps): ReactElement {
  useLocale();
  const value = run ? run.autonomy : 'accept';
  const can = (run && run.can) || {};
  const ok = (s: string): boolean => (s === 'ask' ? !!can.askFirst : !!can.autonomy);
  const rows = dialRows(value);
  return (
    <div className="agr"><section className="agr-card agr-ad" aria-label={tr('ws.agr.autonomy')} data-testid="agr-dial">
      <div className="ahd"><span className="agr-ic" style={{ width: 28, height: 28 }}><G n="gauge" /></span><div className="att"><b>{tr('ws.agr.dial_title')}</b><span>{tr('ws.agr.dial_sub')}</span></div></div>
      <div className="lv">
        <div className="agr-sg" role="radiogroup" aria-label={tr('ws.agr.dial_title')}>
          {DIAL_STOPS.map(s => <button key={s} type="button" role="radio" aria-checked={value === s} className={value === s ? 'on' : undefined} disabled={!ok(s)} title={ok(s) ? undefined : tr('ws.agr.dial_off')}
            onClick={() => onSteer && onSteer({ kind: 'autonomy', value: s })}>{tr('ws.agr.stop_' + s)}</button>)}
        </div>
        <p>{tr('ws.agr.desc_' + value, { n: AUTO_APPLY_MAX })}</p>
      </div>
      <div className="gh">{tr('ws.agr.may')}<em>{tr('ws.agr.n_groups', { n: rows.length })}</em></div>
      {rows.map(r => (
        <div key={r.key} className="rw"><span className="agr-ic"><G n={r.rule === 'blocked' ? 'x' : (TIER_ICON[r.tier] || 'read')} s={12} /></span>
          <div className="anm"><b>{r.tools.join(', ')} <Tier t={r.tier} /></b><span>{tr('ws.agr.g_' + r.key)}</span></div>
          <span className={'agr-rk' + (r.rule === 'asks' || r.rule === 'auto' ? ' r' : r.rule === 'always' || r.rule === 'blocked' ? ' d' : '')}>{tr('ws.agr.r_' + r.rule, { n: AUTO_APPLY_MAX })}</span></div>
      ))}
    </section></div>
  );
}

export interface AgentRunProps {
  run: AgentRunModel | null;
  api?: unknown;
  onSteer?: (cmd: SteerCommand) => void;
  onApprove?: (cmd: DecisionCommand) => void;
  onReject?: (cmd: DecisionCommand) => void;
  compact?: boolean;
}

export default function AgentRun({ run, onSteer, onApprove, onReject, compact = false }: AgentRunProps): ReactElement | null {
  useLocale();
  const [notes, setNotes] = useState<QueuedNote[]>([]);
  const [trace, setTrace] = useState(false);
  const [details, setDetails] = useState(false);
  const steer = useCallback((c: SteerCommand) => { if (c && onSteer) onSteer(c); }, [onSteer]);
  const phase = run ? run.phase : null;
  useEffect(() => {
    if (!run || !run.can.followUp) return;
    const n = nextNote(notes, phase);
    if (n) { setNotes(q => markSent(q, n.id)); steer({ kind: 'send', text: n.text }); }
  }, [phase, notes]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!run) return null;
  const onKey = (e: KeyboardEvent<HTMLElement>): void => {
    if (e.target !== e.currentTarget) return;
    const c = keyCommand(run, e.key);
    if (!c) return;
    e.preventDefault();
    if (c.kind === 'accept') { if (onApprove) onApprove(c); }
    else if (c.kind === 'reject') { if (onReject) onReject(c); }
    else if (c.kind === 'run' || c.kind === 'cancel') steer(c);
    else if (c.kind === 'undo') steer({ kind: 'undo', t: c.t });
  };
  const head = headerOf(run);
  const p = run.proposal;
  const cur = run.steps.findIndex(s => s.state === 'running');
  const live = phase === 'running' && cur >= 0 ? tr('ws.agr.live_step', { i: cur + 1, n: run.steps.length, label: run.steps[cur].label }) : tr('ws.agr.h_' + head);
  const finished = phase === 'done' || phase === 'waiting';
  const hasMeta = finished && (run.steps.length > 0 || !!run.tool);
  const showMeta = finished && (!compact || details);
  return (
    <div className={'agr' + (compact ? ' agr-compact' : '')} data-testid="agent-run" data-phase={phase} aria-label={tr('ws.agr.run')} role="group">
      <div className="agr-by"><AgentAvatar size={22} /><b>{run.who || tr('ws.agr.skedy')}</b>{!compact || head !== 'done' ? <span data-testid="agr-head">{tr('ws.agr.h_' + head)}</span> : null}
        {run.at != null ? <span>{formatAgentTime(run.at, run.elapsedMs)}</span> : null}{run.answer && String(run.answer.mode).startsWith('llm:') ? <span className="agr-tier">{tr('ws.agr.llm')}</span> : null}
        {compact && hasMeta ? (
          <button type="button" className="agr-det-btn" aria-expanded={details} data-testid="agr-details-toggle" onClick={() => setDetails(d => !d)}>
            {tr('ws.agr.details')}{' · ' + secs(run.elapsedMs)}<G n="chev" s={11} style={{ transform: details ? 'rotate(180deg)' : undefined }} />
          </button>
        ) : null}
      </div>
      <div className="agr-sr" role="status" aria-live="polite">{live}</div>
      {phase === 'plan' || phase === 'running' || ((phase === 'failed' || phase === 'stopped') && run.steps.length) ? <PlanCard run={run} steer={steer} onKey={onKey} /> : null}
      {phase === 'running' && run.stream ? <AnswerCard run={run} steer={steer} compact={compact} /> : null}
      {phase === 'running' && run.can.followUp ? <Steering notes={notes} setNotes={setNotes} run={run} steer={steer} /> : null}
      {showMeta ? <ThinkFold run={run} /> : null}
      {showMeta && run.tool ? <ToolCard run={run} /> : null}
      {showMeta && run.steps.length > 1 ? (
        <div><button type="button" className="agr-btn ghost agr-sm" aria-expanded={trace} data-testid="agr-trace-toggle" onClick={() => setTrace(t => !t)}><G n="chev" s={12} style={{ transform: trace ? 'rotate(180deg)' : undefined }} />{tr(trace ? 'ws.agr.hide_trace' : 'ws.agr.show_trace')}</button></div>
      ) : null}
      {showMeta && trace ? <Trace run={run} /> : null}
      {(finished || phase === 'failed') && run.answer && run.answer.text ? <AnswerCard run={run} steer={steer} compact={compact} /> : null}
      {p && p.status === 'pending' ? <>{changeSummary(p).length > 1 ? <ChangeSummary p={p} /> : null}{(p.edits || []).length ? <InlineDiff run={run} steer={steer} /> : null}<Approval run={run} steer={steer} onApprove={onApprove} onReject={onReject} onKey={onKey} /></> : null}
      {p && p.status === 'accepted' && (p.edits || []).length ? <InlineDiff run={run} steer={steer} /> : null}
      {p && p.status === 'rejected' ? <Rejected p={p} /> : null}
    </div>
  );
}
