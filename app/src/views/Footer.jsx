import React from 'react';

export default function Footer({ v }) {
  return (
    <div className="gbot">
      <button onClick={v.onPlayPause} className="btn ink" style={{ width: 92 }}>{v.playLabel}</button>
      <button onClick={v.onStepOnce} className="btn">Step</button>
      <div className="seg">{v.speedChips.map(s => <button key={s.key} onClick={s.onClick} className={'pill' + (s.on ? ' on' : '')}>{s.label}</button>)}</div>
      <div className="vrule" />
      <div className="phase">{v.phaseText}</div>
      <div className="pbar"><i style={{ width: v.progressPct + '%' }} /></div>
      <button onClick={v.onSkipPhase} className="btn ghost">Skip ⇥</button>
      <button onClick={v.onRestartTour} className="btn ghost" style={{ color: 'var(--accent-ink)' }}>↺ Tour</button>
    </div>
  );
}
