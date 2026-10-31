import React from 'react';
import { downloadFile } from '../../../util/download.js';

// Small pieces the Portfolio / Reports / Limits artboards share (ported markup, inline styles as drawn).
export const Th = ({ children }) => <span className="lbl" style={{ fontSize: 9.5, letterSpacing: '.1em' }}>{children}</span>;
// Dashed "placeholder rate" / "demo value" marker (artboard .ph; renamed so it does not clash with the panel header .ph).
export const Mark = ({ children }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', height: 16, padding: '0 5px', borderRadius: 4, border: '1px dashed var(--warn)', fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--warn-ink)', whiteSpace: 'nowrap' }}>{children}</span>
);
export const Tag = ({ kind, children, style }) => <span className={'tag' + (kind ? ' ' + kind : '')} style={style}>{kind ? <span className="dot" /> : null}{children}</span>;
export const Seg = ({ items, value, onPick }) => (
  <div className="seg">{items.map(([k, l]) => <button key={k} type="button" className={'pill' + (k === value ? ' on' : '')} onClick={() => onPick && onPick(k)}>{l}</button>)}</div>
);
export const Head = ({ label, cap, children, style }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px 8px', borderBottom: '1px solid var(--track)', ...style }}>
    <span className="lbl">{label}</span>{cap != null ? <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{cap}</span> : null}
    <div style={{ flexGrow: 1 }} />{children}
  </div>
);
// Reference chip that opens the screen an answer came from.
export const Ref = ({ ctx, to, children }) => (
  <button type="button" onClick={() => to && ctx.go(to[0], to[1])} style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 5, height: 20, padding: '0 8px', borderRadius: 5, border: '1px solid var(--ink)', background: 'transparent', fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--ink)', cursor: 'pointer' }}>↗ {children}</button>
);
export const Cite = ({ children }) => <span className="cite" style={{ marginLeft: 4 }}>{children}</span>;

export const download = (name, data, type) => downloadFile(name, data, type || 'text/plain', { stamp: false }); // util/download.js (CODE-17)
