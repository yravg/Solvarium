// Home tab, Start from (docs/requirements/home-tab.prd.md HOM-030, HOM-041; canvas boards HM01, HM06). The view only renders
// workspace/logic/homeStarts.js startList; each start runs a path the app already has:
//   Import a schedule  the app's file import (state/io.js importFile, preview first, then filed in Projects), through this section's own file input
//   New project        the menu bar action new-project (workspace/shell/barActions.js): Projects with the New project flow open
//   Build with Skedy   the ScheduleBuilder of Assist, on the builder values App already builds (state/projects.js builderView)
//   Health, Critical path, Summary  App.startPreset with the dcma / critical / summary preset of agent/presets.js (a new chat on Assist),
//                      then App.agentSend of that preset text once the new chat is set: the same path as a preset sent on Assist
import React from 'react';
import { tr } from '../i18n/index.js';
import { Icon } from '../../vendor/yravg-a1/screens/app-shell';
import { runAct } from '../workspace/shell/barActions.js';
import { PRESETS } from '../agent/presets.js';
import { startList } from '../workspace/logic/homeStarts.js';
import { openDemoProject } from '../projects/demo.js';

const ScheduleBuilder = React.lazy(() => import('./ScheduleBuilder.jsx'));
const ACCEPT = '.sm,.SM,.txt,.xer,.XER,.xml,.XML,.p6xml,.P6XML,.json,.xlsx,.xlsm,.csv'; // the header import input's list (views/Header.jsx)

function sendPreset(app, id) {
  const pr = PRESETS.find(p => p.id === id);
  if (!pr || !app.startPreset || (app.state.agent && app.state.agent.busy)) return;
  app.startPreset(pr, { tab: 'agent', tour: -1, menu: null });
  app.setState(() => ({}), () => { const t = app.state.agent && app.state.agent.draft; if (t) app.agentSend(t); }); // runs after the new chat is committed
}

export default function HomeStarts({ app, v, open }) {
  const file = React.useRef(null);
  const [building, setBuilding] = React.useState(false);
  const has = !!open; // the schedule the Home chip names (HomeTab ctx, homeMenu openOf), so tiles and chip agree
  const starts = startList(has), fix = (starts.find(s => s.fix) || {}).fix; // a disabled start offers Open a demo right after it
  const run = (s) => {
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
        {starts.map(s => (
          <button key={s.id} type="button" className="home-sb" data-testid={'home-start-' + s.id} aria-disabled={s.disabled || undefined}
            title={s.disabled ? tr(s.reason) : undefined} onClick={() => { if (!s.disabled) run(s); }}>
            <Icon name={s.icon} size={16} /><span>{tr(s.label)}</span>{s.disabled ? <small>{tr(s.reason)}</small> : null}
          </button>))}
        {fix ? <button type="button" className="home-sb-fix" data-testid="home-starts-demo" onClick={() => openDemoProject(app)}>{tr(fix)}</button> : null}
      </div>
      {/* WF-T04: a schedule imported on Home is filed in Projects on Import (a new project dated by its data date, or Update N of the one it matches) */}
      <input type="file" ref={file} accept={ACCEPT} hidden onChange={e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) app.importFile(f, { preview: true, toProject: true }); }} data-testid="home-import-input" />
      {building ? (
        <div className="home-build" role="dialog" aria-modal="true" aria-label={tr('ws.home.build_label')} onKeyDown={e => { if (e.key === 'Escape') setBuilding(false); }}>
          <React.Suspense fallback={null}><ScheduleBuilder b={builder} onClose={() => setBuilding(false)} /></React.Suspense>
        </div>) : null}
    </section>
  );
}
