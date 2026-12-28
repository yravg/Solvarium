// Skedy's first look on Home (agent/firstLook.js): a compact panel under the composer with the rule answers of the open schedule (or the model's
// synced summary of them), the mark of which one shows, and Open in Assist. Nothing shows with no open schedule (projActive) or the setting off.
// Also the one toggle "First look on open" (aria-pressed, tooltip) that Home's menu bar, the Assist header and the dock share (agent/firstLookOn.js).
import type { ReactElement } from 'react';
import { tr, addStrings } from '../i18n/index.js';
import { useBus } from '../workspace/components/useBus.js';
import { ON_BUS, LOOK_BUS, firstLookOn, setFirstLookOn, openKey } from '../agent/firstLookOn.js';
import strings from '../i18n/ws/firstLook.json' with { type: 'json' };
import './home-first-look.css';

addStrings(strings);

export function useFirstLookOn(): boolean {
  useBus(ON_BUS, null);
  return Boolean(firstLookOn());
}

export interface FirstLookToggleProps {
  app: unknown;
  className?: string;
  testid?: string;
}

export function FirstLookToggle({ app, className = 'btn ghost', testid = 'first-look-toggle' }: FirstLookToggleProps): ReactElement {
  const on = useFirstLookOn();
  return (
    <button type="button" className={className} aria-pressed={on ? 'true' : 'false'} title={tr('ws.fl.tip')} data-testid={testid} onClick={() => setFirstLookOn(app, !on)}>
      {tr('ws.fl.toggle')}<span className="fl-state">{tr(on ? 'ws.fl.on' : 'ws.fl.off')}</span>
    </button>
  );
}

interface FirstLookData {
  key: string;
  status: 'busy' | 'ready' | 'error' | string;
  source?: 'model' | 'rules' | string;
  model?: string;
  err?: string;
  summary?: string[];
  items?: Array<{ id: string; title: string; line: string }>;
  startHere?: string;
}

export interface HomeFirstLookProps {
  app: {
    setState: (patch: { tab: string; menu: null }) => void;
    [key: string]: unknown;
  };
}

export default function HomeFirstLook({ app }: HomeFirstLookProps): ReactElement | null {
  const on = useFirstLookOn();
  const [look] = useBus(LOOK_BUS, null) as [FirstLookData | null, unknown];
  const key = openKey(app) as string | null;
  if (!on || !key || !look || look.key !== key) return null;
  const toAssist = (): void => app.setState({ tab: 'agent', menu: null });
  const lines = look.source === 'model'
    ? (look.summary || []).map((s, i) => <li key={i}>{s}</li>)
    : (look.items || []).map(it => <li key={it.id}><b>{it.title}</b> {it.line}</li>);
  return (
    <section className="home-fl" aria-label={tr('ws.fl.title')} data-testid="home-first-look" data-source={look.source || look.status}>
      <div className="home-fl-h">
        <b>{tr('ws.fl.title')}</b>
        {look.status === 'ready' ? <span className="home-fl-src" data-testid="home-first-look-source">{look.source === 'model' ? tr('ws.fl.synced', { model: look.model }) : tr('ws.fl.rules')}</span> : null}
        <span className="home-fl-gap" />
        <button type="button" className="home-link" data-testid="home-first-look-open" onClick={toAssist}>{tr('ws.fl.open')}</button>
      </div>
      {look.status === 'busy' ? <p className="home-fl-m" role="status">{tr('ws.fl.busy')}</p> : null}
      {look.status === 'error' ? <p className="home-fl-m" role="alert">{tr('ws.fl.err', { msg: look.err })}</p> : null}
      {look.status === 'ready' ? <>
        <ul className="home-fl-l" data-testid="home-first-look-lines">{lines}</ul>
        {look.source !== 'model' && look.startHere ? <p className="home-fl-m">{look.startHere}</p> : null}
        <p className="home-fl-m home-fl-ro">{tr('ws.fl.read_only')}</p>
      </> : null}
    </section>
  );
}
