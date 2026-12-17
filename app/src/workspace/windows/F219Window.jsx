// F219 Permanent Workspace Window: What-If Recovery & Delay Impact (SMW57).
import React from 'react';
import SimpleWhatIfTab from '../../views/simple/SimpleWhatIfTab.jsx';

export default function F219Window({ api, props }) {
  const initMode = props && props.mode === 'tia' ? 'tia' : 'recovery';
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
