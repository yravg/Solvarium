import React from 'react';
import type { FormEvent } from 'react';
import { tr, addStrings } from '../i18n/index.js';
import strings from '../i18n/ws/pageagent.json' with { type: 'json' };
import { CATALOG } from '../workspace/catalog.ts';
import { runPageAgent, storeStep, describeAction, ensureCursor, MAX_STEPS } from '../agent/pageAgent.ts';
import './page-agent.css';

addStrings(strings);

export interface PageAgentStepItem {
  kind: string;
  text: string;
}

export interface PageAgentPanelProps {
  pa: any;
}

export interface PageAgentModeProps {
  mode: string;
  onMode: (mode: 'ask' | 'doit') => void;
}

const SCREENS = CATALOG.map((c: any) => ({ id: c.id, name: c.short || c.name }));
const say = (a: any): string => (describeAction as (action: any, fmt?: any) => string)(a, (k: string, v?: any) => tr('pa.a.' + k, v));

function line(ev: any): string {
  if (ev.kind === 'think') return tr('pa.think', { n: ev.count });
  if (ev.kind === 'act') return say(ev.action);
  if (ev.kind === 'done') return ev.text || tr('pa.done');
  if (ev.kind === 'ask') return ev.text || tr('pa.ask_next');
  if (ev.kind === 'stop') return ev.reason === 'refused' ? tr('pa.stop_refused', { what: say(ev.action) }) : ev.reason === 'limit' ? tr('pa.stop_limit', { n: ev.count }) : tr('pa.stop_user');
  if (ev.kind === 'error') return tr('pa.error', { text: ev.text });
  return ev.text || '';
}

export default function PageAgentPanel({ pa }: PageAgentPanelProps) {
  const [goal, setGoal] = React.useState('');
  const [steps, setSteps] = React.useState<PageAgentStepItem[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [ask, setAsk] = React.useState<{ action: any; resolve: (yes: boolean) => void } | null>(null);
  const ctl = React.useRef<AbortController | null>(null);
  React.useEffect(() => () => { ctl.current?.abort(); }, []);
  const win = typeof window !== 'undefined' ? (window as any) : null;
  const fake = win && typeof navigator !== 'undefined' && navigator.webdriver && typeof win.__paFakeStep === 'function' ? win.__paFakeStep : null;
  const ready = !!fake || !!pa?.ready;

  const stop = () => { ctl.current?.abort(); if (ask) { ask.resolve(false); setAsk(null); } };
  const run = async (e?: FormEvent<HTMLFormElement>) => {
    e?.preventDefault();
    const by = (e?.nativeEvent as SubmitEvent | undefined)?.submitter;
    if (by && by.getAttribute('data-testid') !== 'pa-run') return;
    const g = goal.trim();
    if (!g || busy || ctl.current || !ready) return;
    const c = new AbortController();
    ctl.current = c;
    setBusy(true);
    setSteps([]);
    ensureCursor(tr('pa.cursor')).classList.add('gone');
    const push = (ev: any) => setSteps((s) => [...s.filter((x) => x.kind !== 'think'), { kind: ev.kind, text: line(ev) }]);
    try {
      await (runPageAgent as (opts: Record<string, any>) => Promise<any>)({
        goal: g, signal: c.signal, readOnly: !!pa?.readOnly, screens: SCREENS, maxSteps: MAX_STEPS,
        screen: () => (typeof pa?.screen === 'function' ? pa.screen() : ''),
        step: fake ? (body: any) => fake(body) : storeStep(pa?.store, pa?.provider, { readOnly: !!pa?.readOnly }),
        openScreen: (id: string) => pa?.openScreen?.(id),
        confirm: (action: any) => new Promise<boolean>((resolve) => setAsk({ action, resolve })),
        onEvent: push,
      });
    } finally {
      setBusy(false);
      setAsk(null);
      ctl.current = null;
    }
  };
  const answer = (yes: boolean) => { if (ask) { ask.resolve(yes); setAsk(null); } };

  return (
    <div className="pa-panel" data-testid="pa-panel">
      <p className="pa-lead">{pa?.readOnly ? tr('pa.lead_ro') : tr('pa.lead')}</p>
      {!ready ? <p className="pa-lead" data-testid="pa-no-model">{tr('pa.no_model')}</p> : null}
      <form className="pa-form" onSubmit={run}>
        <input className="pa-goal" data-testid="pa-goal" aria-label={tr('pa.goal')} placeholder={tr('pa.goal_ph')} value={goal}
          onChange={(e) => setGoal(e.target.value)} disabled={busy} maxLength={2000} />
        {busy
          ? <button key="stop" type="button" className="pa-btn" data-testid="pa-stop" onClick={stop}>{tr('pa.stop')}</button>
          : <button key="run" type="submit" className="pa-btn primary" data-testid="pa-run" disabled={!ready || !goal.trim()}>{tr('pa.run')}</button>}
      </form>
      {ask ? (
        <div className="pa-confirm" role="alertdialog" aria-label={tr('pa.confirm', { what: say(ask.action) })} data-testid="pa-confirm">
          <span>{tr('pa.confirm', { what: say(ask.action) })}</span>
          <div className="pa-confirm-row">
            <button type="button" className="pa-btn primary" data-testid="pa-allow" onClick={() => answer(true)}>{tr('pa.allow')}</button>
            <button type="button" className="pa-btn" data-testid="pa-deny" onClick={() => { answer(false); }}>{tr('pa.stop')}</button>
          </div>
        </div>
      ) : null}
      {steps.length ? (
        <ol className="pa-steps" aria-label={tr('pa.steps')} aria-live="polite" data-testid="pa-steps">
          {steps.map((s, i) => <li key={i} className={'pa-step ' + s.kind} data-kind={s.kind}>{s.text}</li>)}
        </ol>
      ) : null}
    </div>
  );
}

export function PageAgentMode({ mode, onMode }: PageAgentModeProps) {
  return (
    <div className="pa-mode" role="group" aria-label={tr('pa.mode')} data-testid="pa-mode">
      <button type="button" aria-pressed={mode !== 'doit'} data-testid="pa-mode-ask" onClick={() => onMode('ask')}>{tr('pa.ask')}</button>
      <button type="button" aria-pressed={mode === 'doit'} data-testid="pa-mode-doit" onClick={() => onMode('doit')}>{tr('pa.doit')}</button>
    </div>
  );
}
