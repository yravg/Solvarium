// Shared bits of the import / export / print boards (I-01 .. I-09): the in-window dialog on the shared modal scrim, and a few plain helpers.
import React, { useRef, useEffect, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactElement, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import './imex.css';
import { tr } from '../../i18n/index.js';
import { bestEffort } from '../../util/safe.js';
import { Icon as RawIcon } from '../icons.jsx';

const Icon = RawIcon as unknown as (props: { n: string; s?: number; fill?: string }) => ReactElement | null;

export interface ImexDialogProps {
  title: string;
  tag?: ReactNode;
  sub?: ReactNode;
  chip?: ReactNode;
  onClose: () => void;
  children?: ReactNode;
  width?: number;
  testid?: string;
  chrome?: boolean;
}

export interface ImexNoteProps {
  children?: ReactNode;
  testid?: string;
}

export interface ImexSelectOption {
  v: string;
  label: ReactNode;
  off?: boolean;
}

export interface ImexSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: ImexSelectOption[];
  label?: string;
  testid?: string;
  disabled?: boolean;
  invalid?: boolean;
}

/** A modal dialog on the shared scrim (ws.css .ws-modal-scrim): Escape closes it, focus goes in on open and comes back on close. width in px.
 *  chrome: the window title bar of the boards (grip to drag, minimise to the bar, maximise, close). */
export function Dialog({ title, tag, sub, chip, onClose, children, width = 640, testid, chrome }: ImexDialogProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const prev = document.activeElement;
    if (ref.current) ref.current.focus();
    return () => {
      if (prev instanceof HTMLElement) {
        try {
          prev.focus();
        } catch (e) {
          bestEffort('element gone')(e);
        }
      }
    };
  }, []);
  const [w, setW] = useState({ min: false, max: false, x: 0, y: 0 });
  const drag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (w.max || (e.target instanceof Element && e.target.closest('button'))) return;
    const ox = (e.clientX ?? 0) - w.x;
    const oy = (e.clientY ?? 0) - w.y;
    const mv = (ev: PointerEvent) => setW((c) => ({ ...c, x: ev.clientX - ox, y: ev.clientY - oy }));
    const up = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  };
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };
  return createPortal(
    <div className="ws-modal-scrim imx-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        className="ws-modal c4 imx-dlg"
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid={testid}
        style={
          chrome
            ? {
                width: w.max ? 'calc(100vw - 32px)' : 'min(' + width + 'px, calc(100vw - 32px))',
                height: w.max ? 'calc(100vh - 32px)' : undefined,
                maxHeight: w.max ? 'none' : undefined,
                transform: w.max ? undefined : 'translate(' + w.x + 'px, ' + w.y + 'px)',
              }
            : { width: 'min(' + width + 'px, calc(100vw - 32px))' }
        }
        onKeyDown={key}
      >
        {chrome ? (
          <div className="ws-title imx-bar" onPointerDown={drag} data-testid={testid ? testid + '-bar' : undefined}>
            <i className="grip" aria-hidden="true" /><span className="nm">{title}</span>{tag ? <span className="fid">{tag}</span> : null}<span className="sp" />
            <button type="button" className="ws-tbtn" title={tr('ws.win.minimise')} aria-label={tr('ws.win.minimise')} aria-pressed={w.min} onClick={() => setW((c) => ({ ...c, min: !c.min }))} data-testid={testid ? testid + '-min' : undefined}><Icon n="min" s={13} /></button>
            <button type="button" className="ws-tbtn" title={w.max ? tr('ws.win.restore') : tr('ws.win.maximise')} aria-label={w.max ? tr('ws.win.restore') : tr('ws.win.maximise')} aria-pressed={w.max} onClick={() => setW((c) => ({ ...c, max: !c.max, min: false }))} data-testid={testid ? testid + '-max' : undefined}><Icon n={w.max ? 'restore' : 'max'} s={13} /></button>
            <button type="button" className="ws-tbtn x" title={tr('ws.imx.close')} aria-label={tr('ws.imx.close')} onClick={onClose} data-testid={testid ? testid + '-x' : undefined}><Icon n="close" s={13} /></button>
          </div>
        ) : null}
        {chrome && w.min ? null : (
          <>
            <div className="imx-dlg-h">
              <h3>{title}</h3>{tag && !chrome ? <span className="imx-tag">{tag}</span> : null}{sub ? <span className="c4-muted">{sub}</span> : null}<span className="c4-grow" />{chip || null}
              {chrome ? null : <button type="button" className="c4-btn link" onClick={onClose} aria-label={tr('ws.imx.close')} data-testid={testid ? testid + '-x' : undefined}>×</button>}
            </div>
            <div className="imx-dlg-b">{children}</div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** a labelled note line ("ASSUMED ..." strings are plain text in the product: the tag is shown only in the review mock) */
export const Note = ({ children, testid }: ImexNoteProps) => <div className="c10-note" data-testid={testid}>{children}</div>;

/** a select with the c10 look */
export const Select = ({ value, onChange, options, label, testid, disabled, invalid }: ImexSelectProps) => (
  <select
    className={'c10-input' + (invalid ? ' imx-invalid' : '')}
    aria-invalid={invalid ? 'true' : undefined}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    aria-label={label}
    data-testid={testid}
    disabled={disabled}
  >
    {options.map((o) => <option key={o.v} value={o.v} disabled={o.off}>{o.label}</option>)}
  </select>
);
