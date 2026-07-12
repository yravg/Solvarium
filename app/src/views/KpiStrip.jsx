import React from 'react';

const mono = "'IBM Plex Mono',monospace";

export default function KpiStrip({ v }) {
  return (
    <div style={{ height: 66, flex: 'none', background: '#FBF7EE', borderBottom: '1px solid #E0D6C2', display: 'flex', alignItems: 'stretch', padding: '0 18px', gap: 0 }}>
      {v.kpis.map(k => (
        <div key={k.key} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 22px 0 0', marginRight: 22, borderRight: '1px solid #EAE0CC', minWidth: 128 }}>
          <div style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.13em', textTransform: 'uppercase', color: '#8A8264' }}>{k.label}</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 5, marginTop: 2 }}>
            <span style={{ fontSize: 22, fontWeight: 700, color: k.color, fontVariantNumeric: 'tabular-nums' }}>{k.value}</span>
            <span style={{ fontSize: 11, fontWeight: 500, color: '#8A8264' }}>{k.unit}</span>
          </div>
          <div style={{ fontFamily: mono, fontSize: 9.5, color: '#8A8264', marginTop: 1 }}>{k.sub}</div>
        </div>
      ))}
      <div style={{ flex: 1 }} />
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 3, marginRight: 20, paddingRight: 20, borderRight: '1px solid #EAE0CC' }}>
        <div style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.13em', textTransform: 'uppercase', color: '#8A8264' }}>Project start</div>
        <input type="date" value={v.startDate} onChange={v.onStartDate} style={{ fontSize: 12.5, fontWeight: 600, padding: '3px 8px', borderRadius: 6, border: '1px solid #D8CDB8', background: '#FFFDF6', color: '#16261F' }} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center', gap: 5 }}>
        <div style={{ fontFamily: mono, fontSize: 11, fontWeight: 600, letterSpacing: '.08em', padding: '4px 12px', borderRadius: 20, background: v.statusBg, color: v.statusColor }}>{v.statusText}</div>
        <div style={{ fontFamily: mono, fontSize: 10, color: '#8A8264' }}>{v.refChip}</div>
      </div>
    </div>
  );
}
