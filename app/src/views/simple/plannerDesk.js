import { OPEN } from '../../alerts/store.js';
import { current, nextStep } from '../../analysis/review/workflow.js';

export const text = {
  work:'Work area', inbox:'Inbox', workflows:'Workflows', canvas:'Canvas', compare:'Scenarios', gantt:'Gantt', reports:'Reports',
  rail:'Planner navigation', tabs:'Planner tabs', actions:'Open items', reviewed:'Reviewed', mark:'Mark reviewed', restore:'Reopen',
  none:'No items in this view.', prompt:'Compare scenarios: 5 days delay vs 3 days recovery', summary:'Local comparison in the main pane',
  review:'Review', chat:'Chat', run:'Run in chat', launch:'Open', fit:'Fit', note:'Add note', remove:'Remove note', label:'Decision note',
  zoomIn:'Zoom in', zoomOut:'Zoom out', canvasLabel:'Schedule canvas', guide:'Drag the background to pan. Drag card headers to arrange. Scroll to zoom.',
  save:'Save as scenario', details:'View comparison', refine:'Try +10 / −5 days', pin:'Pin result', pinned:'Pinned', unpin:'Remove snapshot',
  closed:'Closed', missing:'Not simulated', local:'This tab only', error:'Storage unavailable. Changes are temporary.',
  back:'Back to work area', close:'Close', finish:'CPM finish', archived:'Snapshot', current:'Current plan', target:'Target', onTime:'on time',
  explanation:'Reviewed hides an item here only. It does not close an issue or approve a change.',
};
export const paths = {
  inbox:'M3 13 7 4h10l4 9v7H3z M3 13h5l2 3h4l2-3h5',
  workflows:'M3 3h7v6H3z M14 15h7v6h-7z M6 9v9h8 M17 3v7m-3-3 3 3 3-3',
  canvas:'M3 4h8v7H3z M15 3h6v11h-6z M5 15h6v6H5z M15 18h6',
  compare:'M5 21V3m0 7h9l4-4m-4 0h4v4M5 14h9l4 4m-4 0h4v-4',
  gantt:'M3 3v18h18 M7 6h9M10 11h10M7 16h6', reports:'M5 3h10l4 4v14H5z M9 16v-3m3 3V8m3 8v-5',
  work:'M3 4h18v16H3z M3 9h18 M9 9v11',chat:'M3 4h18v13H9l-5 4v-4H3z M8 9h8m-8 4h5',
};
export const flows = [
  ['checks','Check schedule logic','Review missing links, constraints and float before updating.'],
  ['progress','Update progress','Record this period’s work and check the data date.'],
  ['res','Review crew demand','Find resource conflicts before committing a recovery plan.'],
  ['canvas','Explore alternatives','Arrange schedule versions, pin forecasts and add decisions.'],
  ['compare','Compare finish risk','Measure a delay and a recovery against one target.'],
  ['pb-bl','Explain baseline variance','Ask Skedy for finish movement and its drivers.'],
  ['pb-brief','Prepare weekly brief','Summarise the current forecast and next actions.'],
  ['reports','Prepare reports','Open reporting for this schedule.'],
];
export function inbox(project,health,msgs) {
  const rows=[];
  const alerts=project?.ext?.F76?.alerts;
  for(const a of Array.isArray(alerts)?alerts:[]) if(a && OPEN.includes(a.status)) rows.push({id:'alert:'+a.id,title:a.title,detail:a.status,kind:'Issue',to:'F76',props:{tab:'alerts',alert:a.id}});
  const docs=project?.ext?.F200?.items;
  for(const d of Array.isArray(docs)?docs:[]) {
    if(!d || !Array.isArray(d.cycles) || !Array.isArray(current(d)?.steps)) continue;
    const step=nextStep(current(d));
    if(step) rows.push({id:'doc:'+d.id,title:d.title || d.docNo,detail:[step.label,d.due].filter(Boolean).join(' · '),kind:'Review',to:'F200',props:{tab:'register',id:d.id}});
  }
  for(const m of msgs) if(m.proposal?.applyPlan && m.status==='pending') rows.push({id:'proposal:'+m.id,title:m.title,detail:m.text,kind:'Skedy',to:'chat'});
  for(const h of health) if(h.status==='fail'||h.status==='warn') rows.push({id:'check:'+h.id,title:h.title,detail:h.text || h.message,kind:'Schedule check',to:'checks'});
  return rows;
}

export const reviewLabels={pending:'Skedy · Calculating',done:'Skedy · Run complete',failed:'Skedy · Run stopped',heading:'Milestone impact',only:'Changed only',full:'Open full Gantt',name:'Milestone',tf:'Total float (wd)',days:'Movement in calendar days vs current CPM',empty:'No milestone dates move.',moved:'moved'};
