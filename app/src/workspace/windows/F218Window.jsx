// F218 Permanent Workspace Window: Simple Workflows & Progress Update (SMW50).
import React from 'react';
import SimpleProgressTab from '../../views/simple/SimpleProgressTab.jsx';

export default function F218Window({ api }) {
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }} data-testid="f218-window">
      <SimpleProgressTab app={api && api.app} inFullWindow />
    </div>
  );
}
