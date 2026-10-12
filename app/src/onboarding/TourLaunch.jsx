import React, { useState } from 'react';
import { tr } from '../i18n/index.js';

const TOURS = [
  ['general-watch', 'tour.general_watch', 'sim', 0],
  ['general-practise', 'tour.general_practise', 'agent', -1],
  ['planner-watch', 'tour.planner_watch', 'how', -1],
  ['planner-practise', 'tour.planner_practise', 'gantt', -1],
];

// "Take a tour" rows of the header View menu. Same tours as the project open prompt; the four tours unfold under the row.
export default function TourLaunch({ app }) {
  const [open, setOpen] = useState(false);
  const go = (tab, tour) => { setOpen(false); app.setState({ tab, tour, menu: null }); };
  return (
    <>
      <button type="button" className="export-item" data-tour="take-tour" data-testid="take-tour" title={tr('tour.take')} aria-label={tr('tour.take')} aria-haspopup="menu" aria-expanded={open ? 'true' : 'false'} onClick={() => setOpen(o => !o)}>
        <span className="lb">{tr('tour.take')}</span><span className="ht">{open ? '▾' : '▸'}</span>
      </button>
      {open ? TOURS.map(([key, label, tab, tour]) => (
        <button type="button" key={key} role="menuitem" className="export-item" data-testid={'tour-' + key} onClick={() => go(tab, tour)}><span className="ck" /><span className="lb">{tr(label)}</span></button>
      )) : null}
    </>
  );
}
