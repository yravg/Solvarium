import React, { useState } from 'react';
import { tr, useLocale } from '../i18n/index.js';
import { useUnseen } from './UpdatesTour.jsx';
import { GUIDED_TOURS, tourTitle } from './guidedTours.js';
import { reopenPlannerWelcome, setChecklistOpen, startGuidedTour } from './plannerOnboarding.js';

const TOURS = [
  ['general-watch', 'tour.general_watch', 'sim', 0],
  ['general-practise', 'tour.general_practise', 'agent', -1],
  ['planner-watch', 'tour.planner_watch', 'how', -1],
  ['planner-practise', 'tour.planner_practise', 'gantt', -1],
];

// "Take a tour" rows of the header View menu. Same tours as the project open prompt; the four tours unfold under the row.
export default function TourLaunch({ app }) {
  useLocale();
  const [open, setOpen] = useState(false);
  const unseen = useUnseen();
  const go = (tab, tour) => { setOpen(false); app.setState({ tab, tour, menu: null }); };
  return (
    <>
      <button type="button" className="export-item" data-tour="take-tour" data-testid="take-tour" title={tr('tour.take')} aria-label={tr('tour.take')} aria-haspopup="menu" aria-expanded={open ? 'true' : 'false'} onClick={() => setOpen(o => !o)}>
        <span className="lb">{tr('tour.take')}</span><span className="ht">{open ? '▾' : '▸'}</span>
      </button>
      {open ? TOURS.map(([key, label, tab, tour]) => (
        <button type="button" key={key} role="menuitem" className="export-item" data-testid={'tour-' + key} onClick={() => go(tab, tour)}><span className="ck" /><span className="lb">{tr(label)}</span></button>
      )) : null}
      {open ? GUIDED_TOURS.map(t => (
        <button type="button" key={'gt-' + t.id} role="menuitem" className="export-item" data-testid={'tour-guided-' + t.id} onClick={() => { setOpen(false); app.setState({ menu: null }); startGuidedTour(t.id, 0); }}><span className="ck" /><span className="lb">{tr('ws.ph.menu.guided_prefix', { title: tourTitle(t) })}</span></button>
      )) : null}
      <button type="button" className="export-item" data-testid="tour-start-here" title={tr('ws.ph.menu.start_here_tip')} aria-label={tr('ws.ph.menu.start_here_tip')} onClick={() => { setOpen(false); app.setState({ menu: null }); setChecklistOpen(true); }}>
        <span className="lb">{tr('ws.ph.onb.checklist_aria')}</span>
      </button>
      <button type="button" className="export-item" data-testid="tour-welcome-role" title={tr('ws.ph.menu.welcome_role_tip')} aria-label={tr('ws.ph.onb.choose_bg')} onClick={() => { setOpen(false); app.setState({ menu: null }); reopenPlannerWelcome(); }}>
        <span className="lb">{tr('ws.ph.menu.welcome_role')}</span>
      </button>
      <button type="button" className="export-item" data-testid="whatsnew-tour" title={tr('ws.wn.menu_hint')} aria-label={tr('ws.wn.menu') + (unseen ? ', ' + tr('ws.wn.unseen', { n: unseen }) : '')} onClick={() => { setOpen(false); app.setState({ menu: null }); app.wsOpen('F102'); }}>
        <span className="lb">{tr('ws.wn.menu')}</span>{unseen ? <span className="ht" data-testid="whatsnew-dot">{unseen}</span> : null}
      </button>
    </>
  );
}
