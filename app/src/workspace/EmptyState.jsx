// A helpful empty state (U12 SP-UX-12-03): instead of a blank panel, say what is missing and offer the next action. Any screen adopts it:
//     import EmptyState from '../EmptyState.jsx';   <EmptyState kind="resources" app={app} />
// kind: 'resources' (Add resource, Import), 'baseline' (Set baseline), 'risks' (Run Monte Carlo); or pass title, body and actions yourself.
// Strings are ws.dc.es_<kind>_*. The look is the `.w3 .empty` rule of windows/w3win.css (a window that adopts it wraps itself in `.w3`).
import React from 'react';
import { tr } from '../i18n/index.js';
import { EmptyState as Empty } from '../design/ui/index.jsx';
import { openDemoProject } from '../projects/demo.js';

export const ES_COPY = {
  activities: {
    title: 'No activities in this schedule yet',
    body: 'Activities are the scheduled tasks that drive your Gantt chart, Total Float, and Critical Path.',
    labels: { demo: 'Open MeuPredio demo', import: 'Import XER / MPP / XML', add: 'Go to Activities' },
  },
  gantt: {
    title: 'No schedule bars to display',
    body: 'Load a sample schedule or import a Classic Layout (.xer), MS Project (.xml), or Excel file to see bars and critical path.',
    labels: { demo: 'Open MeuPredio demo', import: 'Import XER / MPP / XML' },
  },
  progress: {
    title: 'No progress updates recorded yet',
    body: 'Advance the Data Date and record % complete or actual dates to track forecast slippage and look-ahead tasks.',
    labels: { update: 'Open Weekly Progress (F218)', gantt: 'View Activity Gantt' },
  },
  reports: {
    title: 'No schedule data ready for reports',
    body: 'Open a demo project or import a schedule to run DCMA 14-point checks, S-curves, and RAG status packs.',
    labels: { demo: 'Open MeuPredio demo', health: 'Run DCMA Health Check' },
  },
  relationships: {
    title: 'No activity relationships defined yet',
    body: 'Add Finish-to-Start (FS), Start-to-Start (SS), or Finish-to-Finish (FF) links so CPM can compute Total Float and Critical Path.',
    labels: { data: 'Open Activities table', gantt: 'View Activity Gantt' },
  },
  wbs: {
    title: 'No WBS hierarchy defined yet',
    body: 'Group activities into Work Breakdown Structure (WBS) bands to summarise durations, cost, and variance by discipline.',
    labels: { demo: 'Open MeuPredio demo', data: 'Open Activities table' },
  },
};

const safeTr = (key, fallback) => {
  const val = tr(key);
  return val && val !== key ? val : (fallback || key);
};

// What each action of a kind does (the App instance is duck-typed).
export const ES_ACTIONS = {
  resources: [
    { id: 'add', run: (app) => { if (app.wsFeature && app.wsFeature('F17')) app.wsOpen('F17'); else app.setState({ tab: 'data' }); } },
    { id: 'import', run: (app) => { if (app.smFileRef && app.smFileRef.current) app.smFileRef.current.click(); } },
  ],
  baseline: [{ id: 'set', run: (app) => { app.setChangeBaselineNow(); } }],
  risks: [{ id: 'mc', run: (app) => { app.setState({ tab: 'risk' }); } }],
  activities: [
    { id: 'demo', run: (app) => { openDemoProject(app); } },
    { id: 'import', run: (app) => { if (app.smFileRef && app.smFileRef.current) app.smFileRef.current.click(); else if (app.wsOpen) app.wsOpen('F16'); } },
    { id: 'add', run: (app) => { if (app.setState) app.setState({ tab: 'data' }); } },
  ],
  gantt: [
    { id: 'demo', run: (app) => { openDemoProject(app); } },
    { id: 'import', run: (app) => { if (app.smFileRef && app.smFileRef.current) app.smFileRef.current.click(); else if (app.wsOpen) app.wsOpen('F16'); } },
  ],
  progress: [
    { id: 'update', run: (app) => { if (app.wsOpen) app.wsOpen('F218'); else if (app.setState) app.setState({ tab: 'data' }); } },
    { id: 'gantt', run: (app) => { if (app.setState) app.setState({ tab: 'gantt' }); } },
  ],
  reports: [
    { id: 'demo', run: (app) => { openDemoProject(app); } },
    { id: 'health', run: (app) => { if (app.wsOpen) app.wsOpen('F85'); else if (app.setState) app.setState({ tab: 'valid' }); } },
  ],
  relationships: [
    { id: 'data', run: (app) => { if (app.setState) app.setState({ tab: 'data' }); } },
    { id: 'gantt', run: (app) => { if (app.setState) app.setState({ tab: 'gantt' }); } },
  ],
  wbs: [
    { id: 'demo', run: (app) => { openDemoProject(app); } },
    { id: 'data', run: (app) => { if (app.setState) app.setState({ tab: 'data' }); } },
  ],
};

export default function EmptyState({ kind, app, title, body, actions }) {
  const copy = ES_COPY[kind] || null;
  const acts = actions || (ES_ACTIONS[kind] || []).map(a => ({ id: a.id, label: safeTr('ws.dc.es_' + kind + '_' + a.id, copy && copy.labels && copy.labels[a.id]), onClick: () => a.run(app) }));
  const key = kind || 'custom';
  return (
    <Empty title={title || safeTr('ws.dc.es_' + kind + '_title', copy && copy.title)} body={body || safeTr('ws.dc.es_' + kind + '_body', copy && copy.body)} testid={'es-' + key}>
      {acts.map(a => <button type="button" key={a.id || a.label} className="btn sm" data-testid={'es-' + key + '-' + (a.id || a.label)} onClick={a.onClick}>{a.label}</button>)}
    </Empty>
  );
}
