import React, { type CSSProperties, type MouseEvent, type ReactElement, type ReactNode } from 'react';
import { tr } from '../i18n/index.js';
import TermPopover from '../help/TermPopover.tsx';

const Popover = TermPopover as (props: { term: string; meaning?: string; testid?: string; children?: ReactNode }) => ReactElement;

export interface ParityRecord {
  state?: string;
  mismatches?: number | string | null;
  reason?: string;
}

export interface ParityStateDisplay {
  key: 'na' | 'passed' | 'failed' | 'stale' | 'none';
  color: string;
  text: string;
}

export interface ParityBadgeProps {
  parity?: ParityRecord | null;
  applicable?: boolean;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  testid?: string;
  label?: string;
}

// The five parity states of a stored version (Assurance · Parity): Passed, Failed with N mismatches,
// Stale, Not checked, Not applicable. `parity` is the cutoff's recorded result (store.readParity shape).
export function parityState(parity?: ParityRecord | null, applicable = true): ParityStateDisplay {
  if (!applicable) return { key: 'na', color: 'var(--muted)', text: tr('nav.parity_na') };
  const s = parity && parity.state;
  if (s === 'passed') return { key: 'passed', color: '#2F7D4F', text: tr('nav.parity_passed') };
  if (s === 'failed') return { key: 'failed', color: '#B4412C', text: tr('nav.parity_failed', { n: parity?.mismatches ?? '?' }) };
  if (s === 'loop') return { key: 'failed', color: '#B4412C', text: tr('nav.parity_loop') };
  if (s === 'stale') return { key: 'stale', color: '#B7791F', text: tr('nav.parity_stale') };
  if (s === 'rejected' || s === 'unknown') return { key: 'na', color: '#6B6B6B', text: tr('nav.parity_na') };
  return { key: 'none', color: 'var(--muted)', text: tr('nav.parity_not_checked') };
}

export default function ParityBadge({ parity, applicable = true, onClick, testid = 'parity-state', label }: ParityBadgeProps): ReactElement {
  const p = parityState(parity, applicable);
  if (label) p.text = label; // header wording (T-18-12): 'P6 parity: passed' / 'Parity not passed'
  const title = parity && parity.reason ? parity.reason : undefined;
  const body = <><span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: 4, background: p.color, marginRight: 5 }} />{p.text}</>;
  const style: CSSProperties = { display: 'inline-flex', alignItems: 'center', fontSize: 'var(--fs-xs)', color: p.color, whiteSpace: 'nowrap', background: 'none', border: 0, padding: 0, fontFamily: 'inherit', cursor: onClick ? 'pointer' : 'default' };
  const el = onClick
    ? <button type="button" data-testid={testid} data-state={p.key} style={style} onClick={onClick}>{body}</button>
    : <span data-testid={testid} data-state={p.key} tabIndex={0} style={style}>{body}</span>;
  return <Popover term="p6_date_check" meaning={title || undefined} testid={testid}>{el}</Popover>;
}
