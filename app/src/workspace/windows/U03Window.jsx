// U03 as a window: the navigator body (the docked panel in the layout shows the same component).
import React from 'react';
import { NavBody } from '../shell/NavPanel.jsx';

export default function U03Window({ api }) {
  return <div className="ws-nav ws-nav-win" style={{ margin: 0, border: 0, borderRadius: 0, height: '100%', width: '100%' }}><NavBody app={api.app} /></div>;
}
