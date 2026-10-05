// Collapsible side rail: a chevron on the inner edge folds it to a 28px strip with a vertical label.
// State persists per id in localStorage (airl.rail.<id>). Parents use `auto` grid columns.
import React, { useState } from 'react';
import { tr } from '../i18n/index.js';

export const RAIL_STUB = 28;

export default function Rail({ id, side = 'left', label, width, style, stubStyle, children }) {
  const key = 'airl.rail.' + id;
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(key) === '1'; } catch { return false; } });
  const toggle = () => setCollapsed(c => { try { localStorage.setItem(key, c ? '0' : '1'); } catch {} return !c; });
  if (collapsed) {
    return (
      <button type="button" className="rail-stub" data-testid={`rail-${id}`} data-collapsed="1" title={tr('ws.a11y.expand', { label })} aria-label={tr('ws.a11y.expand', { label })} aria-expanded="false" onClick={toggle} style={{ width: RAIL_STUB, ...stubStyle }}>
        <span>{side === 'left' ? '›' : '‹'}</span>
        <span className="rail-stub-lbl">{label}</span>
      </button>
    );
  }
  return (
    <div className="rail" data-testid={`rail-${id}`} style={{ width, ...style }}>
      <button type="button" className="rail-toggle" data-side={side} title={tr('ws.a11y.collapse', { label })} aria-label={tr('ws.a11y.collapse', { label })} aria-expanded="true" onClick={toggle}>{side === 'left' ? '‹' : '›'}</button>
      {children}
    </div>
  );
}
