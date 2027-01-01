import React from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../i18n/index.js';
import { Icon } from '../../vendor/yravg-a1/screens/app-shell';
import { runAct } from '../workspace/shell/barActions.ts';
import { PRESETS } from '../agent/presets.ts';
import { startList } from '../workspace/logic/homeStarts.ts';
import { openDemoProject } from '../projects/demo.ts';

export interface HomeStartsProps {
  app: any;
  v: any;
  open: any;
}

const ScheduleBuilder = React.lazy(() => import('./ScheduleBuilder.tsx'));
const ACCEPT = '.sm,.SM,.txt,.xer,.XER,.xml,.XML,.p6xml,.P6XML,.json,.xlsx,.xlsm,.csv';

function sendPreset(app: any, id: string): void {
  const pr = PRESETS.find((p: any) => p.id === id);
  if (!pr || !app.startPreset || (app.state.agent && app.state.agent.busy)) return;
  app.startPreset(pr, { tab: 'agent', tour: -1, menu: null });
  app.setState(() => ({}), () => { const t = app.state.agent && app.state.agent.draft; if (t) app.agentSend(t); });
}

export default function HomeStarts({ app, v, open }: HomeStartsProps) {
  const file = React.useRef<HTMLInputElement | null>(null);
  const [building, setBuilding] = React.useState(false);
  const has = !!open;
  const starts: any[] = startList(has);
  const fix: string | undefined = (starts.find((s) => s.fix) || {}).fix;
  const run = (s: any) => {
    if (s.id === 'import') { if (file.current) file.current.click(); return; }
    if (s.id === 'new') { runAct(app, { do: 'new-project' }); return; }
    if (s.id === 'schedule') { app.wsOpen('F190'); return; }
    if (s.id === 'build') { setBuilding(true); return; }
    if (s.preset) sendPreset(app, s.preset);
  };
  const builder = (v && v.builder) || (app.builderView ? app.builderView() : {});
  return (
    <section className="home-sec" aria-label={tr('ws.home.start_from')} data-testid="home-starts">
      <div className="home-sh">
        <h2 className="home-cap">{tr('ws.home.start_from')}</h2>
        <button type="button" className="home-lnk" data-testid="home-more-assist" onClick={() => app.setState({ tab: 'agent', menu: null })}>
          {tr('ws.home.more_in_assist')}<Icon name="right" size={14} />
        </button>
      </div>
      <div className="home-starts">
        {starts.map((s) => (
          <button key={s.id} type="button" className="home-sb" data-testid={'home-start-' + s.id} aria-disabled={s.disabled || undefined}
            title={s.disabled ? tr(s.reason) : undefined} onClick={() => { if (!s.disabled) run(s); }}>
            <Icon name={s.icon} size={16} /><span>{tr(s.label)}</span>{s.disabled ? <small>{tr(s.reason)}</small> : null}
          </button>))}
        {fix ? <button type="button" className="home-sb-fix" data-testid="home-starts-demo" onClick={() => openDemoProject(app)}>{tr(fix)}</button> : null}
      </div>
      <input type="file" ref={file} accept={ACCEPT} hidden onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) app.importFile(f, { preview: true, toProject: true }); }} data-testid="home-import-input" />
      {building ? createPortal(
        <div className="home-build" role="dialog" aria-modal="true" aria-label={tr('ws.home.build_label')} onKeyDown={(e) => { if (e.key === 'Escape') setBuilding(false); }}>
          <React.Suspense fallback={null}><ScheduleBuilder b={builder} onClose={() => setBuilding(false)} /></React.Suspense>
        </div>, document.body) : null}
    </section>
  );
}
