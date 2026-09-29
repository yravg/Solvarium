import React, { useState } from 'react';
import './forensics.css';
import { fxCaption } from './Compare.jsx';
import { useWindows, HalfStepPanel } from './Windows.jsx';
import { MIP_HALFSTEP } from '../../../analysis/forensics/halfStep.js';
import { sgn } from '../../../analysis/forensics/rev.js';
import { WINDOWS } from '../../../analysis/forensics/demo.js';
import { tr } from '../../../i18n/index.js';

// Half-step sub-tab: the Windows artboard's half-step panel, with the split for every window beside it.
const G = '48px minmax(0,1fr) 56px 56px 56px';
export default function HalfStep({ ctx }) {
  const [sel, setSel] = useState(null);
  const { revs, loading, data, i, cur } = useWindows(ctx, sel);
  if (!ctx.isDemo && loading) return <div className="fx"><div className="panel" style={{ padding: 14 }}><span className="cap">{tr('forensics.loading_revisions')}</span></div></div>;
  const wins = ctx.isDemo ? WINDOWS : data ? data.wins.map(w => ({ label: w.label, pair: w.A.label + ' → ' + w.B.label, P: w.P, R: w.R, dF: w.dF })) : [];
  const on = ctx.isDemo ? wins.length - 1 : i;
  return (
    <div className="fx" data-testid="fx-halfstep">
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 520px', gap: 10, flexGrow: 1, minHeight: 0 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden', alignSelf: 'start' }}>
          <div className="ph"><span className="lbl">{tr('forensics.split_per_window')}</span><span className="tag sm ink">{MIP_HALFSTEP}</span><span className="cap">{tr('forensics.finish_movement_working_days_click_a')}</span></div>
          <div className="r h" style={{ gridTemplateColumns: G }}><span>{tr('forensics.window')}</span><span>{tr('forensics.updates')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.progress')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.revision')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.total')}</span></div>
          {wins.map((w, k) => (
            <div key={w.label} className={'r' + (ctx.isDemo ? '' : ' click')} onClick={() => !ctx.isDemo && setSel(k)} style={{ gridTemplateColumns: G, background: k === on ? '#EFE6D4' : undefined, fontWeight: k === on ? 600 : undefined }}>
              <span className="num">{w.label}</span><span>{w.pair}</span>
              <span className="num" style={{ textAlign: 'right', color: '#9A6B12' }}>{sgn(w.P)}</span><span className="num up" style={{ textAlign: 'right' }}>{sgn(w.R)}</span><span className="num" style={{ textAlign: 'right', fontWeight: 600 }}>{sgn(w.dF)}</span>
            </div>
          ))}
          {!wins.length ? <div className="foot">{tr('forensics.save_at_least_two_versions_of_this')}</div> : null}
          <div className="foot"><span>{tr('forensics.progress_revision_total_wd', { v0: sgn(wins.reduce((s, w) => s + (w.P || 0), 0)), v1: sgn(wins.reduce((s, w) => s + (w.R || 0), 0)), v2: sgn(wins.reduce((s, w) => s + (w.dF || 0), 0)) })}</span></div>
        </div>
        <HalfStepPanel ctx={ctx} cur={cur} revs={revs} />
      </div>
    </div>
  );
}
HalfStep.caption = fxCaption;
