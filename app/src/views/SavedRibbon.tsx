import React, {useState} from 'react';
import { tr } from '../i18n/index.js';

export function SavedRibbon() {
  const [expanded,setExpanded]=useState(false);
  return <>
    {!expanded && <style>{`
      .app-root:has([data-testid="gantt-saved-ribbon"][aria-expanded="false"]) > .gtop .gt-island > .rb-row,
      .app-root:has([data-testid="gantt-saved-ribbon"][aria-expanded="false"]) > .wq-toprow,
      .app-root:has([data-testid="gantt-saved-ribbon"][aria-expanded="false"]) [data-testid="gantt-calc-bar"] {
        display: none !important;
      }
    `}</style>}
    <button type="button" className="btn" data-testid="gantt-saved-ribbon" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      {tr('ws.rb.seg_ribbon')} <span aria-hidden="true">{expanded?'▴':'▾'}</span>
    </button>
  </>;
}
