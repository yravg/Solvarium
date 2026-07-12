import React from 'react';
import sx from '../util/sx.js';

export default function TabBar({ v }) {
  return (
    <div style={{ height: 42, flex: 'none', background: '#FBF7EE', borderBottom: '1px solid #E0D6C2', display: 'flex', alignItems: 'flex-end', padding: '0 18px', gap: 4 }}>
      {v.tabs.map(t => <button key={t.key} onClick={t.onClick} style={sx(t.style)}>{t.label}</button>)}
      <div style={{ flex: 1 }} />
      <div style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: 10, color: '#8A8264', paddingBottom: 9 }}>{v.engineStatus}</div>
    </div>
  );
}
