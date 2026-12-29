// F218 Permanent Workspace Window: Simple Workflows & Progress Update (SMW50).
import React from 'react';
import type { ReactElement } from 'react';
import RawSimpleProgressTab from '../../views/simple/SimpleProgressTab.tsx';

const SimpleProgressTab = RawSimpleProgressTab as unknown as (props: { app: unknown; inFullWindow?: boolean }) => ReactElement | null;

export interface F218WindowProps {
  api?: { app?: unknown };
}

export default function F218Window({ api }: F218WindowProps) {
  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }} data-testid="f218-window">
      <SimpleProgressTab app={api && api.app} inFullWindow />
    </div>
  );
}
