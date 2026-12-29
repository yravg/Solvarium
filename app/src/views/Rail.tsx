// Collapsible side rail: a chevron on the inner edge folds it to a 28px strip with a vertical label.
// State persists per id in localStorage (airl.rail.<id>). Parents use `auto` grid columns.
// fold: the parent is too narrow for this rail. It shows as the strip whatever is stored, and opens over the parent for a moment; the stored state stays.
import type { CSSProperties, ReactNode } from 'react';
import React, { useState } from 'react';
import { tr } from '../i18n/index.js';

export const RAIL_STUB = 28;

export interface RailProps {
  id: string;
  side?: 'left' | 'right';
  label: string;
  width?: number | string;
  style?: CSSProperties;
  stubStyle?: CSSProperties;
  fold?: boolean;
  children?: ReactNode;
}

export default function Rail({ id, side = 'left', label, width, style, stubStyle, fold, children }: RailProps) {
  const key = 'airl.rail.' + id;
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(key) === '1'; } catch { return false; } });
  const [peek, setPeek] = useState(false);
  const toggle = () => { if (fold) { setPeek(p => !p); return; } setCollapsed(c => { try { localStorage.setItem(key, c ? '0' : '1'); } catch {} return !c; }); };
  if (fold ? !peek : collapsed) {
    return (
      <button type="button" className="rail-stub" data-testid={`rail-${id}`} data-collapsed="1" title={tr('ws.a11y.expand', { label })} aria-label={tr('ws.a11y.expand', { label })} aria-expanded="false" onClick={toggle} style={{ width: RAIL_STUB, ...stubStyle }}>
        <span>{side === 'left' ? '›' : '‹'}</span>
        <span className="rail-stub-lbl">{label}</span>
      </button>
    );
  }
  return (
    <div className="rail" data-testid={`rail-${id}`} data-peek={fold ? side : undefined} style={{ width, ...style }}>
      <button type="button" className="rail-toggle" data-side={side} title={tr('ws.a11y.collapse', { label })} aria-label={tr('ws.a11y.collapse', { label })} aria-expanded="true" onClick={toggle}>{side === 'left' ? '‹' : '›'}</button>
      {children}
    </div>
  );
}
