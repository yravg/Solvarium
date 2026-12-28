// U03 as a window: the navigator body (the docked panel in the layout shows the same component).
import React from 'react';
import type { ReactElement } from 'react';
import RawNavBody from '../shell/NavBody.jsx';

const NavBody = RawNavBody as unknown as (props: { app: unknown }) => ReactElement | null;

export interface U03WindowProps {
  api: { app: unknown };
}

export default function U03Window({ api }: U03WindowProps) {
  return (
    <div className="ws-nav ws-nav-win" style={{ margin: 0, border: 0, borderRadius: 0, height: '100%', width: '100%' }}>
      <NavBody app={api.app} />
    </div>
  );
}
