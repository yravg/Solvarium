import React from 'react'; // F208 Now <-> Levelled: the Simple mode tab's view as a Full-mode window (Open in Full lands here)
import type { ReactElement } from 'react';
import RawSimpleCompare from '../../views/simple/SimpleCompare.jsx';
import '../../views/simple/simple.css';

const SimpleCompare = RawSimpleCompare as unknown as (props: { app: unknown; onDone?: () => void }) => ReactElement | null;

export interface F208WindowProps {
  api: { app: unknown };
  close?: () => void;
}

export default function F208Window({ api, close }: F208WindowProps) {
  return <div className="sm-f208" data-testid="f208"><SimpleCompare app={api.app} onDone={close} /></div>; // a decided proposal closes its window
}
