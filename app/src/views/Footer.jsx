import React from 'react';
import sx from '../util/sx.js';

export default function Footer({ v }) {
  return (
    <div style={{ height: 50, flex: 'none', background: '#FBF7EE', borderTop: '1px solid #E0D6C2', display: 'flex', alignItems: 'center', gap: 12, padding: '0 18px' }}>
      <button onClick={v.onPlayPause} className="hv-deep" style={{ fontSize: 12.5, fontWeight: 700, padding: '7px 16px', borderRadius: 6, border: '1px solid #14332C', background: '#14332C', color: '#F2EBDD', cursor: 'pointer', width: 92 }}>{v.playLabel}</button>
      <button onClick={v.onStepOnce} className="hv-paper" style={{ fontSize: 12.5, fontWeight: 600, padding: '7px 13px', borderRadius: 6, border: '1px solid #C9BCA2', background: 'transparent', color: '#3E4B41', cursor: 'pointer' }}>Step</button>
      <div style={{ display: 'flex', gap: 4, background: '#EFE6D4', borderRadius: 7, padding: 3 }}>
        {v.speedChips.map(s => <button key={s.key} onClick={s.onClick} style={sx(s.style)}>{s.label}</button>)}
      </div>
      <div style={{ width: 1, height: 24, background: '#E0D6C2' }} />
      <div style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: 11, color: '#5C6B60', flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{v.phaseText}</div>
      <div style={{ width: 170, height: 5, borderRadius: 3, background: '#EAE0CC', overflow: 'hidden' }}>
        <div style={{ height: '100%', width: v.progressPct + '%', background: '#D9482B', transition: 'width .15s' }} />
      </div>
      <button onClick={v.onSkipPhase} className="hv-paper" style={{ fontSize: 12, fontWeight: 600, padding: '6px 12px', borderRadius: 6, border: '1px solid #C9BCA2', background: 'transparent', color: '#5C6B60', cursor: 'pointer' }}>Skip ⇥</button>
      <button onClick={v.onRestartTour} className="hv-flame-text" style={{ fontSize: 12, fontWeight: 600, padding: '6px 12px', borderRadius: 6, border: 'none', background: 'transparent', color: '#B4451F', cursor: 'pointer' }}>↺ Tour</button>
    </div>
  );
}
