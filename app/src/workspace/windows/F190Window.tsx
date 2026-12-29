// F190 New schedule wizard (docs/requirements/new-schedule.prd.md NS-S1..S6; canvas boards NS02 to NS10). Question shell, drop-in, merge review, result.
// Logic: analysis/newschedule/* (answers, build, merge) and workspace/logic/newScheduleUi.js; readers and builder load on demand through newschedule/seam.js.
// Accept = one api-level openBuilt transaction (app.builderOpen: new project, version 1, one undo step). Nothing is written before Accept.
import React, { useState, useEffect, useRef } from 'react';
import type { ButtonHTMLAttributes, ReactElement, ReactNode } from 'react';
import { addStrings } from '../../i18n/index.js';
import S from '../../i18n/ws/newschedule.json' with { type: 'json' };
import { QUESTIONS, startWizard, setAnswer, skipQuestion, fillFrom, nextKey, summaryRows } from '../../analysis/newschedule/questions.ts';
import { prefillWizard } from '../../analysis/newschedule/intent.ts';
import { railItems, stepAfter, sourceBadge, mapNote } from '../logic/newScheduleUi.js';
import { FORMS } from './newschedule/Screens.tsx';
import { Badge, Summary, DropIn, Thinking, Review, Result } from './newschedule/Panels.tsx';
import './newschedule/ns.css';
addStrings(S);

const seam = () => import('./newschedule/seam.ts');

interface WizardState {
  answers: Record<string, unknown>;
  given: Record<string, string>;
  cites: Record<string, unknown>;
  [k: string]: unknown;
}

interface WizardQuestion {
  key: string;
  required?: boolean;
}

interface DropResult {
  ok: boolean;
  partial?: unknown;
  source?: string;
  cites?: unknown;
  project?: unknown;
  [k: string]: unknown;
}

interface BuildResult {
  ok: boolean;
  plan?: unknown;
  seen?: boolean;
  [k: string]: unknown;
}

interface RailItem {
  id: string;
  key: string;
  state: string;
}

export interface F190Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  close: (id: string) => void;
  [k: string]: unknown;
}

export interface F190WindowProps {
  api: F190Api;
  props?: {
    prefill?: unknown;
    drop?: DropResult;
    file?: File;
  };
}

void sourceBadge;

export default function F190Window({ api, props }: F190WindowProps) {
  const t = api.t;
  const [st, setSt] = useState<WizardState>(() => (props && props.prefill ? prefillWizard(props.prefill) : startWizard('none')) as unknown as WizardState); // prefill: the chat sentence (agent door)
  const [cur, setCur] = useState<string>(props && props.drop ? 'drop' : 'identity'); // a file the chat read (WF-T17, a scope PDF): its answers first
  const [draft, setDraft] = useState<unknown>(() => st.answers.identity);
  const [err, setErr] = useState<{ field: string } | null>(null);
  const [drop, setDrop] = useState<DropResult | null>((props && props.drop) || null);
  const [dropErr, setDropErr] = useState<DropResult | null>(null);
  const [busy, setBusy] = useState<string>('');
  const [res, setRes] = useState<BuildResult | null>(null);
  const [keep, setKeep] = useState<boolean>(true);
  const [real, setReal] = useState<boolean>(false); // T-GEN-01: Generate realistic detail (SchedGen)
  const [fail, setFail] = useState<string>('');
  const [thinking, setThinking] = useState<boolean>(false);
  const mainRef = useRef<HTMLElement | null>(null);

  const view = thinking ? 'thinking' : res ? (res.ok && res.plan && !res.seen ? 'review' : 'result') : cur === 'drop' ? 'drop' : cur === 'summary' ? 'summary' : 'q';
  const go = (key: string, state: WizardState = st) => { setCur(key); setErr(null); setRes(null); if (state.answers[key]) setDraft(state.answers[key]); };
  useEffect(() => { const el = mainRef.current; if (el) el.focus({ preventScroll: true }); }, [cur, view]);

  const onFile = async (f: File) => {
    setBusy(f.name); setDropErr(null); setDrop(null);
    const r = await (await seam()).readDrop(f) as unknown as DropResult;
    setBusy('');
    if (r.ok) setDrop(r); else setDropErr(r);
  };
  useEffect(() => { if (props && props.file) onFile(props.file); /* once, for a file handed over by Home */ }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const useDrop = () => {
    if (!drop) return;
    const r = fillFrom(st as never, (drop.partial || {}) as Record<string, unknown>, (drop.source || 'file') as never, drop.cites as never) as unknown as { state: WizardState };
    setSt(r.state); go(String(nextKey(r.state as never)), r.state);
  };
  const commit = (key: string): WizardState | null => {
    if (st.given[key] && st.given[key] !== 'user' && JSON.stringify(draft) === JSON.stringify(st.answers[key])) return st; // a file answer kept as is keeps its source and cite
    const r = setAnswer(st as never, key, draft) as unknown as { error?: { field: string }; state: WizardState };
    if (r.error) { setErr(r.error); return null; }
    setSt(r.state); return r.state;
  };
  const next = () => { const s = commit(cur); if (s) go(String(stepAfter(cur, 1)), s); };
  const skip = () => { const s = skipQuestion(st as never, cur as never) as unknown as WizardState; setSt(s); go(String(stepAfter(cur, 1)), s); };
  const back = () => go(String(stepAfter(cur, -1)));

  const build = async (keepUnmatched = keep) => {
    setThinking(true); setFail('');
    try {
      const r = await (await seam()).buildNow(api as never, st as never, drop as never, { keepUnmatched, realistic: real }) as BuildResult;
      setRes(r);
    } catch (e) { setFail(String((e && (e as Error).message) || e)); }
    setThinking(false);
  };
  const onKeep = (v: boolean) => { setKeep(v); build(v); };
  const accept = async () => {
    setFail('');
    try { await (await seam()).accept(api as never, res as never); api.close('F190'); } catch (e) { setFail(String((e && (e as Error).message) || e)); }
  };
  const fixAt = (key: string) => go(key);

  const questions = QUESTIONS as WizardQuestion[];
  const idx = questions.findIndex(q => q.key === cur), q = questions[idx], Form = (FORMS as unknown as Record<string, (props: Record<string, unknown>) => ReactElement | null>)[cur];
  const rail = railItems(st, view === 'q' ? cur : '') as RailItem[];
  const quality = st.answers.quality;
  const errLabel = err ? t('ws.ns.err', { field: t('ws.ns.f.' + err.field) }) : '';

  let body: ReactNode;
  if (view === 'q' && Form) {
    body = (
      <div className="ns-card" data-testid={'ns-q-' + cur}>
        <div className="ns-eyebrow">{t('ws.ns.step_of', { n: idx + 1, total: questions.length })}</div>
        <h3 id="ns-qt">{t('ws.ns.q.' + cur)}</h3>
        <p className="ns-what"><b>{t('ws.ns.what')}</b>{t('ws.ns.w.' + cur)}</p>
        <div className="ns-chips"><Badge t={t} source={st.given[cur]} />{mapNote(st.cites, cur) ? <span className="ns-cite">{t('ws.ns.cite', { cite: mapNote(st.cites, cur) })}</span> : null}</div>
        <Form t={t} v={draft || st.answers[cur]} set={(v: unknown) => { setDraft(v); setErr(null); }} answers={st.answers} />
        {err ? <div className="ns-err" role="alert" data-testid="ns-err">{errLabel}</div> : null}
      </div>);
  } else if (view === 'drop') body = <DropIn t={t} drop={drop as never} busy={busy} error={dropErr as never} st={st} onFile={onFile} onUse={useDrop} />;
  else if (view === 'summary') body = <Summary t={t} rows={summaryRows(st as never) as never} onEdit={(k: string) => go(k)} />;
  else if (view === 'thinking') body = <Thinking t={t} merging={!!(drop && drop.project)} />;
  else if (view === 'review' && res) body = <Review t={t} plan={res.plan} keep={keep} onKeep={onKeep} />;
  else if (res) body = <Result t={t} res={res} quality={quality} onFix={fixAt} error={fail} />;
  else body = null;

  const Btn = ({ children, primary, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) => <button type="button" className={'btn' + (primary ? ' primary' : '')} {...p}>{children}</button>;
  let foot: ReactNode;
  if (view === 'q') foot = (<>
    <Btn data-testid="ns-back" disabled={idx === 0} onClick={back}>{t('ws.ns.back')}</Btn><span className="sp" />
    {q && !q.required ? <Btn data-testid="ns-skip" onClick={skip}>{t('ws.ns.skip')}</Btn> : null}
    <Btn primary data-testid="ns-next" onClick={next}>{t('ws.ns.next')}</Btn></>);
  else if (view === 'drop') foot = <Btn data-testid="ns-back" onClick={() => go(String(nextKey(st as never)))}>{t('ws.ns.back')}</Btn>;
  else if (view === 'summary') foot = (<><Btn data-testid="ns-back" onClick={() => go(questions[questions.length - 1].key)}>{t('ws.ns.back')}</Btn><span className="sp" />
    <label className="ns-check" title={t('ws.ns.realistic_hint')}><input type="checkbox" checked={real} data-testid="ns-realistic" onChange={e => setReal(e.target.checked)} />{t('ws.ns.realistic')}</label>
    <Btn primary data-testid="ns-build" onClick={() => build()}>{t('ws.ns.build')}</Btn></>);
  else if (view === 'review' && res) foot = (<><Btn data-testid="ns-back" onClick={() => go('summary')}>{t('ws.ns.back')}</Btn><span className="sp" /><Btn primary data-testid="ns-continue" onClick={() => setRes({ ...res, seen: true })}>{t('ws.ns.continue')}</Btn></>);
  else if (view === 'result') foot = (<><Btn data-testid="ns-back" onClick={() => go('summary')}>{t('ws.ns.back')}</Btn><span className="sp" />{res && res.ok ? <Btn primary data-testid="ns-accept" onClick={accept}>{t('ws.ns.accept')}</Btn> : null}</>);

  return (
    <div className="ns-box"><div className="ns" data-testid="f190" data-help="F190">
      <div className="ns-head"><h2>{t('ws.ns.title')}</h2><small>{t('ws.ns.intro')}</small></div>
      <details className="ns-howto" data-testid="ns-howto"><summary>{t('ws.ns.howto')}</summary><div>{t('ws.ns.howto_body')}</div></details>
      <nav className="ns-rail" aria-label={t('ws.ns.rail')}>
        <button type="button" className="btn ns-drop-btn" data-testid="ns-drop-btn" onClick={() => go('drop')}><span>{t('ws.ns.drop_btn')}</span><small className="ns-cite">{t('ws.ns.drop_any')}</small></button>
        <ol>
          {rail.map(r => (
            <li key={r.id}><button type="button" className="ns-step" data-state={r.state === 'current' ? 'todo' : r.state} aria-current={r.state === 'current' ? 'step' : undefined} data-testid={'ns-step-' + r.key} onClick={() => go(r.key)}>
              <span className="ns-dot" aria-hidden="true">{r.state === 'done' ? '✓' : r.id.slice(1)}</span>
              <span className="lbl">{t('ws.ns.q.' + r.key)}<span className="ns-cite"> {t('ws.ns.state_' + r.state)}</span></span></button></li>))}
        </ol>
      </nav>
      <main className="ns-main" ref={mainRef} tabIndex={-1} aria-live="polite" aria-busy={thinking ? 'true' : 'false'} data-view={view}>{body}</main>
      <div className="ns-foot">{foot}</div>
    </div></div>
  );
}
