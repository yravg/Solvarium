// @ts-nocheck
import React, { lazy, Suspense, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { labels } from './labels.ts';
const Lab = lazy(() => import('./WhatIfLab.tsx'));

export default function WhatIfButton({ app, book, disabled }: Record<string, any>) {
  const [show, set] = useState(false), modal = useRef(null), exit = useRef(null);
  const L = labels();
  React.useLayoutEffect(() => { if (show) modal.current.showModal(); },[show]);
  const close = () => { modal.current.close(); set(false); };
  return <><button type="button" className="smw-btn wi-launch" disabled={disabled} onClick={()=>set(true)} data-testid="whatif-open">{L.lab}</button>
    {show && createPortal(<dialog aria-label={L.lab} className="wi-dialog" ref={modal} onCancel={e=>{e.preventDefault(); if(exit.current) exit.current(); else close();}}>
      <Suspense fallback={<div role="status">{L.loading}</div>}><Lab app={app} book={book} close={close} exit={exit}/></Suspense>
    </dialog>,document.body)}</>;
}
