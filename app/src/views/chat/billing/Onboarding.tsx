// First-run onboarding, one question per screen (CH06, CHS-070..079). Full screen, skippable at every step; shown once to a new
// user (onboarding/checklist.js onboardingFlowDue), never to a returning one; `open` reopens it (the "!" box, Settings).
// Answers are saved per user; Q4 sets the wallet (personal / organisation), Q5 the billing mode (own key opens the key sheet).
import { Fragment, useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { getModels, putMe } from '../../../chat/api.js';
import { readOnboarding, onboardingFlowDue, saveOnboardingFlow, tickChecklist } from '../../../onboarding/checklist.js';
import { tr, useLocale, Ic, useTrap, useMe, refreshMe } from './base.tsx';
import { OB_STEPS, OB_OPTIONS, obStart, obReduce, obStepId, obResult } from './logic.ts';
import type { BillingMe, ObOptionKey, ObStepName, OnboardingAnswers, OnboardingEvent, OnboardingResult } from './logic.ts';
import { KeySheet } from './KeySheet.tsx';
import type { ModelStoreLike } from './KeySheet.tsx';

const OI: Record<string, ReactElement> = {
  planner: <path d="M8 6h10M6 12h9M11 18h7" />,
  pm: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18" /></>,
  engineer: <path d="M3 18h18M5 18a7 7 0 0 1 14 0M10 11V6h4v5" />,
  cost: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01" /></>,
  doc: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>,
  owner: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  p6: <><rect x="9" y="3" width="6" height="6" rx="1" /><rect x="3" y="15" width="6" height="6" rx="1" /><rect x="15" y="15" width="6" height="6" rx="1" /><path d="M12 9v3M6 15v-3h12v3" /></>,
  msp: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  excel: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M3 15h18M9 4v16" /></>,
  spider: <><circle cx="12" cy="12" r="2.5" /><path d="M12 9.5V3M12 14.5V21M9.5 12H3M14.5 12H21M7 7l2.5 2.5M14.5 14.5L17 17M17 7l-2.5 2.5M9.5 14.5L7 17" /></>,
  asta: <><path d="M12 3l9 5-9 5-9-5z" /><path d="M3 13l9 5 9-5" /></>,
  powerbi: <path d="M5 21V11M12 21V4M19 21v-7" />,
  none: <><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></>,
  health: <path d="M3 12h4l3-8 4 16 3-8h4" />,
  delays: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  lookahead: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  level: <><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>,
  import: <path d="M12 3v12M7 10l5 5 5-5M4 20h16" />,
  report: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>,
  me: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  team: <><circle cx="9" cy="8" r="3.5" /><path d="M2 20a7 7 0 0 1 14 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 4 6" /></>,
  company: <><rect x="4" y="3" width="16" height="18" rx="1" /><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 21v-5h6v5" /></>,
  credits: <><circle cx="12" cy="12" r="8" /><path d="M12 8v8M9.5 10h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3H15" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="M11 12l8-8M16 7l3 3" /></>,
  auto: <path d="M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" />,
  model: <><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" /></>,
};

const G = ({ n, s = 18 }: { n: string; s?: number }): ReactElement => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{OI[n]}</svg>
);

const EXT: Record<string, string> = { p6: '.xer', msp: '.mpp', excel: '.xlsx', spider: '.spp', asta: '.pp', powerbi: '.pbix' };
const MULTI: Partial<Record<ObStepName, true>> = { tools: true, help: true };
const KEY_MASK = 'sk-' + '\u2022'.repeat(12);
const REC: Partial<Record<ObStepName, string>> = { pay: 'credits', model: 'auto' };
const LAB: CSSProperties = { fontSize: 12, fontWeight: 600, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)' };

interface ObModelItem {
  id: string;
  name: string;
  vendor: string;
}

interface RowProps {
  opt: string;
  on: boolean;
  multi: boolean;
  rec: boolean;
  onPick: () => void;
  label: string;
  sub: string;
  icon: string;
}

function Row({ opt, on, multi, rec, onPick, label, sub, icon }: RowProps): ReactElement {
  return (
    <button type="button" className={'ob-o' + (on ? ' on' : '')} onClick={onPick} data-testid={'ob-opt-' + opt}
      {...(multi ? { role: 'checkbox', 'aria-checked': on } : { 'aria-pressed': on })}>
      <span className="ob-ic"><G n={icon} /></span>
      <span className="tx"><b>{label}{rec ? <span className="rec">{tr('ws.cbill.ob_recommended')}</span> : null}</b><span>{sub}</span></span>
      {multi ? <span className={'c-cb' + (on ? ' on' : '')} aria-hidden="true">{on ? <Ic n="check" s={10} w={2.4} /> : null}</span>
        : <svg className="ch2" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>}
    </button>
  );
}

function Stage({ step, a, models, initial }: { step: ObStepName; a: OnboardingAnswers; models: ObModelItem[]; initial: string }): ReactElement {
  const k = (style: CSSProperties, cls: string, kids: ReactNode): ReactElement => <div className={'ob2-k' + (cls ? ' ' + cls : '')} style={style}>{kids}</div>;
  let body: ReactNode = null;
  if (step === 'welcome') body = <>
    {k({ left: 40, top: 40, width: 320, '--r': '-4deg', '--d': '0ms' }, '', <><span className="lab">{tr('ws.cbill.st_ask')}</span>
      <div className="msg me"><span>{tr('ws.cbill.st_ask_q')}</span></div><div className="msg ai"><span className="av">S</span><span>{tr('ws.cbill.st_ask_a')}</span></div></>)}
    {k({ left: 420, top: 120, width: 250, '--r': '4deg', '--d': '200ms' }, '', <div className="rw"><div className="ring"><i>12</i></div><div><h4>{tr('ws.cbill.st_health')}</h4><small>{tr('ws.cbill.st_health_s')}</small></div></div>)}
  </>;
  if (step === 'role') body = <>
    {k({ left: 30, top: 20, width: 260, '--r': '-4deg', '--d': '0ms' }, '', <><div className="rw"><span className="avl lg">{initial}</span></div>
      {a.role ? <div style={{ marginTop: 12 }}><span className="tag">{tr('ws.cbill.o_role_' + a.role)}</span></div> : null}</>)}
    {k({ left: 120, top: 220, width: 420, '--r': '-1.5deg', '--d': '200ms' }, '', <><span className="lab">{tr('ws.cbill.st_tuned')}</span>
      <div className="lst">{[1, 2, 3].map(i => <span key={i}><i className="dot ok" />{tr('ws.cbill.st_tuned_' + i)}</span>)}</div></>)}
  </>;
  if (step === 'tools') body = (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 22 }}>
      <div className="ftg">{Object.keys(EXT).map((t, i) => { const on = a.tools.includes(t); return (
        <div key={t} className={'ft' + (on ? ' on' : '')} style={{ '--d': i * 60 + 'ms' }}>{on ? <span className="tk"><Ic n="check" s={10} w={2.4} /></span> : null}
          <span className="ext">{EXT[t]}</span><small>{tr('ws.cbill.o_tools_' + t)}</small></div>); })}</div>
      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-ink)' }}>{tr('ws.cbill.st_import')}</span>
    </div>);
  if (step === 'help') body = (
    <div style={{ position: 'absolute', left: 40, top: 170, width: 600 }}><span style={LAB}>{tr('ws.cbill.st_starts')}</span>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>{OB_OPTIONS.help.map(h => <span key={h} className={'sc' + (a.help.includes(h) ? ' on' : '')}>{tr('ws.cbill.o_help_' + h)}</span>)}</div></div>);
  if (step === 'team') { const org = a.team === 'team' || a.team === 'company'; body = <>
    {k({ left: 150, top: 30, width: 400, '--d': '0ms', opacity: org || !a.team ? 1 : 0.75 }, org ? 'pick' : '', <div className="rw"><span className="avl org">{initial}</span><div style={{ flex: 1 }}><h4>{tr('ws.cbill.st_org')}</h4><small>{tr('ws.cbill.st_org_s')}</small></div></div>)}
    {k({ left: 0, top: 262, width: 260, '--r': '-5deg', '--d': '200ms', opacity: a.team === 'me' ? 1 : 0.75 }, a.team === 'me' ? 'pick' : '', <><span className="lab">{tr('ws.cbill.o_team_me')}</span><h4 style={{ marginTop: 4 }}>{tr('ws.cbill.st_personal')}</h4><small>{tr('ws.cbill.st_personal_s')}</small></>)}
    {k({ left: 400, top: 250, width: 280, '--r': '4deg', '--d': '340ms' }, '', <><span className="lab">{tr('ws.cbill.st_roles')}</span>
      <div className="lst">{['owner', 'admin', 'member', 'viewer'].map(r => <span key={r}>{tr('ws.cbill.st_r_' + r)}</span>)}</div></>)}
  </>; }
  if (step === 'pay') body = <>
    {k({ left: 60, top: 40, width: 340, '--r': '-3deg', '--d': '0ms', padding: '18px 20px' }, a.pay !== 'key' ? 'pick' : 'dim', <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><G n="credits" /><h4 style={{ flex: 1 }}>{tr('ws.cbill.o_pay_credits')}</h4><span className="tag">{tr('ws.cbill.ob_recommended')}</span></div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 14 }}><span className="big">50</span><span className="mut">{tr('ws.cbill.st_starter')}</span></div>
      <div style={{ height: 8, borderRadius: 4, background: 'var(--track)', marginTop: 14, overflow: 'hidden' }}><i className="cr-bar" /></div>
      <small style={{ marginTop: 8 }}>{tr('ws.cbill.st_nocard')}</small></>)}
    {k({ left: 370, top: 236, width: 310, '--r': '4deg', '--d': '200ms' }, a.pay === 'key' ? 'pick' : 'dim', <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><G n="key" /><h4>{tr('ws.cbill.o_pay_key')}</h4></div>
      <div className="key">{KEY_MASK}</div><small style={{ marginTop: 8 }}>{tr('ws.cbill.st_key_s')}</small></>)}
    <div style={{ position: 'absolute', left: 0, top: 426, width: 700, display: 'flex', justifyContent: 'center' }}><div className="seg2">
      <span className={a.pay !== 'key' ? 'on' : undefined}>{tr('ws.cbill.use_credits')}</span><span className={a.pay === 'key' ? 'on' : undefined}>{tr('ws.cbill.use_key')}</span></div></div>
  </>;
  if (step === 'model') body = <>
    {k({ left: 20, top: 60, width: 200, '--r': '-3deg', '--d': '0ms' }, '', <><span className="lab">{tr('ws.cbill.st_request')}</span><h4 style={{ marginTop: 4 }}>{tr('ws.cbill.st_request_q')}</h4></>)}
    {[{ id: 'auto', name: tr('ws.cbill.o_model_auto'), vendor: tr('ws.cbill.o_model_auto_d') }, ...models].slice(0, 4).map((m, i) => <Fragment key={m.id}>{k({ left: 330, top: 20 + i * 92, width: 300, '--d': 200 + i * 80 + 'ms', padding: '11px 14px' }, a.model === m.id ? 'pick' : 'dim',
      <><div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'center' }}><h4>{m.name}</h4>{a.model === m.id ? <span className="tag">{tr('ws.cbill.st_picked')}</span> : null}</div><small>{m.vendor}</small></>)}</Fragment>)}
    {k({ left: 120, top: 400, width: 440, '--d': '520ms', display: 'flex', gap: 10, alignItems: 'center' }, '', <><span className="avl sm">S</span><span style={{ fontSize: 12 }}>{tr('ws.cbill.st_auto_note')}</span></>)}
  </>;
  return <div className="ob-r" aria-hidden="true"><div className="ob2-sc"><div className="ob2-c" key={step}>{body}</div></div><div className="ob2-sk" /></div>;
}

export interface OnboardingProps {
  api?: unknown;
  user?: string;
  me?: BillingMe | null;
  isNew?: boolean;
  open?: boolean;
  store?: ModelStoreLike | null;
  onDone?: (result: OnboardingResult) => void;
  onSignIn?: () => void;
}

export function Onboarding({ api, user, me, isNew, open = false, store, onDone, onSignIn }: OnboardingProps): ReactElement | null {
  useLocale();
  const [shown, setShown] = useState<boolean>(() => open || (isNew !== false && onboardingFlowDue(readOnboarding(user))));
  const [s, setS] = useState(() => obStart(((readOnboarding(user) as { flow?: { answers?: Partial<OnboardingAnswers> } }).flow || {}).answers || {}));
  const [models, setModels] = useState<ObModelItem[]>([]);
  const { status, me: m } = useMe(me);
  const ref = useRef<HTMLDivElement | null>(null);
  const dispatch = (ev: OnboardingEvent): void => setS(x => obReduce(x, ev));
  useTrap(ref, shown, () => dispatch({ type: 'skip' }));
  useEffect(() => { if (open) setShown(true); }, [open]);
  useEffect(() => {
    const h = shown && s.step && ref.current && ref.current.querySelector<HTMLElement>('.ob-h');
    if (h) h.focus({ preventScroll: true });
  }, [s.step, shown]);
  useEffect(() => {
    if (!shown || status !== 'ready') return undefined;
    let live = true;
    getModels('credits').then((r: { ok?: boolean; data?: Array<{ id: string; name: string; vendor?: string; locked?: boolean }> }) => {
      if (live && r.ok && Array.isArray(r.data)) {
        setModels(r.data.filter(x => !x.locked).slice(0, 3).map(x => ({ id: x.id, name: x.name, vendor: x.vendor || '' })));
      }
    });
    return () => { live = false; };
  }, [shown, status]);
  useEffect(() => {
    if (!s.done || !shown) return;
    const r = obResult(s);
    (saveOnboardingFlow as (ans: OnboardingAnswers, o?: { user?: string; skipped?: boolean }) => unknown)(r.answers, { user, skipped: r.skipped });
    (tickChecklist as (k: string, o?: { user?: string }) => unknown)('model', { user });
    if (status === 'ready') {
      const patch = { mode: r.mode, ...(m && m.balance && m.balance.org ? { wallet: r.wallet } : {}) };
      putMe(patch).then((x: { ok?: boolean }) => { if (x.ok) refreshMe(); });
    }
    setShown(false);
    if (onDone) onDone(r);
  }, [s.done]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!shown) return null;

  const step = obStepId(s);
  const a = s.answers;
  const n = s.step;
  const initial = String(user || 'S').trim().charAt(0).toUpperCase() || 'S';
  const later = <p className="ob-n">{tr(step === 'welcome' ? 'ws.cbill.ob_n0' : 'ws.cbill.ob_n')} <b>{tr('ws.cbill.ob_where')}</b>.</p>;
  let main: ReactElement;
  if (step === 'welcome') {
    main = <>
      <span className="ob-ey">{tr('ws.cbill.ob_eyebrow')}</span>
      <h2 className="ob-h">{tr('ws.cbill.ob_h')}</h2>
      <p className="ob-s">{tr('ws.cbill.ob_s')}</p>
      <div className="ob-go"><button type="button" className="bt" onClick={() => dispatch({ type: 'next' })} data-autofocus="" data-testid="ob-start">{tr('ws.cbill.ob_setup')}</button>
        <button type="button" className="bg2" onClick={() => dispatch({ type: 'skip' })} data-testid="ob-skip-welcome">{tr('ws.cbill.ob_skip')}</button></div>
      {later}
    </>;
  } else {
    const opts = step === 'model' ? ['auto', ...models.map(x => x.id)] : OB_OPTIONS[step as ObOptionKey];
    const multi = !!MULTI[step];
    main = <>
      <span className="ob-ey"><span className="ob-pg" aria-hidden="true" style={{ '--n': n }}><i /></span>{tr('ws.cbill.ob_step', { n, total: OB_STEPS.length - 1 })}</span>
      <h2 className="ob-h" tabIndex={-1} style={{ outline: 0 }} data-testid="ob-q">{tr('ws.cbill.q_' + step)}</h2>
      <p className="ob-s">{tr('ws.cbill.q_' + step + '_s')}</p>
      <div className="ob-list" role="group" aria-label={tr('ws.cbill.q_' + step)}>
        {opts.map(o => {
          const on = step === 'model' ? a.model === o : multi ? (a[step as 'tools' | 'help'] as string[]).includes(o) : a[step as 'role' | 'team' | 'pay'] === o;
          const mm = step === 'model' && o !== 'auto' ? models.find(x => x.id === o) : null;
          return <Row key={o} opt={o} on={on} multi={multi} rec={REC[step] === o}
            icon={step === 'model' ? (o === 'auto' ? 'auto' : 'model') : o}
            label={mm ? mm.name : tr(step === 'model' ? 'ws.cbill.o_model_auto' : 'ws.cbill.o_' + step + '_' + o)}
            sub={mm ? mm.vendor : tr(step === 'model' ? 'ws.cbill.o_model_auto_d' : 'ws.cbill.o_' + step + '_' + o + '_d')}
            onPick={() => dispatch({ type: 'pick', key: step as ObOptionKey | 'model', value: o })} />;
        })}
      </div>
      {multi ? <div className="ob-go"><button type="button" className="bt" onClick={() => dispatch({ type: 'next' })} data-testid="ob-continue">{tr('ws.cbill.continue')}</button></div> : null}
      {step === 'model' ? <div className="ob-go"><button type="button" className="bt" onClick={() => dispatch({ type: 'next' })} data-testid="ob-finish">{tr('ws.cbill.ob_finish')}</button></div> : null}
      {later}
    </>;
  }
  return (
    <div ref={ref} className="cbill ob-root" role="dialog" aria-modal="true" aria-label={tr('ws.cbill.ob_label')} tabIndex={-1} data-testid="cbill-onboarding" data-step={step}>
      <div className="ob">
        <div className="ob-l">
          <div className="ob-top">
            {step === 'welcome' ? <span className="ob2-wm"><i aria-hidden="true">S</i>{tr('ws.cbill.ob_brand')}</span>
              : <button type="button" className="ob-bk" onClick={() => dispatch({ type: 'back' })} aria-label={tr('ws.cbill.ob_back')} data-testid="ob-back"><Ic n="back" s={18} /></button>}
            {step === 'welcome' ? (status === 'offline' && onSignIn ? <button type="button" className="lnk sk" onClick={onSignIn}>{tr('ws.cbill.sign_in')}</button> : null)
              : <button type="button" className="lnk sk" onClick={() => dispatch({ type: 'skip' })} data-testid="ob-skip">{tr('ws.cbill.ob_skip')}</button>}
          </div>
          <div className="ob-m" key={step}>{main}</div>
        </div>
        <Stage step={step} a={a} models={models} initial={initial} />
      </div>
      {s.needKey ? <KeySheet api={api} store={store} user={user} byok={m ? m.byok : null} provider="claude"
        onClose={() => dispatch({ type: 'keyClosed' })} onSaved={() => dispatch({ type: 'keySaved' })} /> : null}
    </div>
  );
}
