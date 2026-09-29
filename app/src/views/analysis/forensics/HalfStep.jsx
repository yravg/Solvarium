import React, { useState } from 'react';
import './forensics.css';
import { fxCaption } from './Compare.jsx';
import { useWindows, HalfStepPanel } from './Windows.jsx';
import { MIP_HALFSTEP } from '../../../analysis/forensics/halfStep.js';
import { sgn } from '../../../analysis/forensics/rev.js';
import { WINDOWS } from '../../../analysis/forensics/demo.js';

// Half-step sub-tab: the Windows artboard's half-step panel, with the split for every window beside it.
const G = '48px minmax(0,1fr) 56px 56px 56px';
export default function HalfStep({ ctx }) {
  const [sel, setSel] = useState(null);
  const { revs, loading, data, i, cur } = useWindows(ctx, sel);
  if (!ctx.isDemo && loading) return <div className="fx"><div className="panel" style={{ padding: 14 }}><span className="cap">Loading revisions…</span></div></div>;
  const wins = ctx.isDemo ? WINDOWS : data ? data.wins.map(w => ({ label: w.label, pair: w.A.label + ' → ' + w.B.label, P: w.P, R: w.R, dF: w.dF })) : [];
  const on = ctx.isDemo ? wins.length - 1 : i;
  return (
    <div className="fx" data-testid="fx-halfstep">
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 520px', gap: 10, flexGrow: 1, minHeight: 0 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden', alignSelf: 'start' }}>
          <div className="ph"><span className="lbl">Split per window</span><span className="tag sm ink">{MIP_HALFSTEP}</span><span className="cap">finish movement · working days · click a window</span></div>
          <div className="r h" style={{ gridTemplateColumns: G }}><span>Window</span><span>Updates</span><span style={{ textAlign: 'right' }}>Progress</span><span style={{ textAlign: 'right' }}>Revision</span><span style={{ textAlign: 'right' }}>Total</span></div>
          {wins.map((w, k) => (
            <div key={w.label} className={'r' + (ctx.isDemo ? '' : ' click')} onClick={() => !ctx.isDemo && setSel(k)} style={{ gridTemplateColumns: G, background: k === on ? '#EFE6D4' : undefined, fontWeight: k === on ? 600 : undefined }}>
              <span className="num">{w.label}</span><span>{w.pair}</span>
              <span className="num" style={{ textAlign: 'right', color: '#9A6B12' }}>{sgn(w.P)}</span><span className="num up" style={{ textAlign: 'right' }}>{sgn(w.R)}</span><span className="num" style={{ textAlign: 'right', fontWeight: 600 }}>{sgn(w.dF)}</span>
            </div>
          ))}
          {!wins.length ? <div className="foot">Save at least two versions of this project to run a half-step.</div> : null}
          <div className="foot"><span>Σ progress {sgn(wins.reduce((s, w) => s + (w.P || 0), 0))} · Σ revision {sgn(wins.reduce((s, w) => s + (w.R || 0), 0))} · Σ total {sgn(wins.reduce((s, w) => s + (w.dF || 0), 0))} wd</span></div>
        </div>
        <HalfStepPanel ctx={ctx} cur={cur} revs={revs} />
      </div>
    </div>
  );
}
HalfStep.caption = fxCaption;
