// F219 Permanent Workspace Window: What-If Recovery & Delay Impact (SMW57).
import React from 'react';
import type { ReactElement } from 'react';
import RawSimpleWhatIfTab from '../../views/simple/SimpleWhatIfTab.jsx';

const SimpleWhatIfTab = RawSimpleWhatIfTab as unknown as (props: {
  app: unknown;
  initialMode: 'tia' | 'recovery';
  initialTargetId: string | null;
  inFullWindow?: boolean;
}) => ReactElement | null;

export interface F219WindowProps {
  api?: { app?: unknown };
  props?: { mode?: string; targetId?: string | null };
}

export default function F219Window({ api, props }: F219WindowProps) {
  const initMode: 'tia' | 'recovery' = props && props.mode === 'tia' ? 'tia' : 'recovery';
  const initTargetId = props && props.targetId ? props.targetId : null;
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }} data-testid="f219-window">
      <SimpleWhatIfTab
        app={api && api.app}
        initialMode={initMode}
        initialTargetId={initTargetId}
        inFullWindow
      />
    </div>
  );
}
