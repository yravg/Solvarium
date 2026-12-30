import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import NavGlyph from './NavGlyph.tsx';
import type { OptionERecentExportEntry } from './optionETypes.ts';

export interface OptionERecentExportsPopProps {
  open: boolean;
  anchorEl: HTMLElement | null;
  entries: ReadonlyArray<OptionERecentExportEntry>;
  onOpenReports: () => void;
  onOpenExportCenter: () => void;
  onOpenLookAhead: () => void;
  onClose: () => void;
}

export default function OptionERecentExportsPop({
  open,
  anchorEl,
  entries,
  onOpenReports,
  onOpenExportCenter,
  onOpenLookAhead,
  onClose,
}: OptionERecentExportsPopProps) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!open || typeof window === 'undefined') {
      setPos(null);
      return;
    }
    const r = anchorEl ? anchorEl.getBoundingClientRect() : null;
    const width = Math.min(360, window.innerWidth - 16);
    const left = r ? Math.max(8, Math.min(r.left, window.innerWidth - width - 8)) : Math.max(8, window.innerWidth - width - 12);
    const band = anchorEl?.closest('.oe-ribbon-band')?.getBoundingClientRect();
    const top = r ? Math.min((band?.bottom ?? r.bottom) + 4, window.innerHeight - 160) : 72;
    setPos({ left, top });
  }, [open, anchorEl]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (boxRef.current && target && boxRef.current.contains(target)) return;
      if (anchorEl && target && anchorEl.contains(target)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
        anchorEl?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, anchorEl, onClose]);

  if (!open || !pos || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={boxRef}
      className="oe-pop-card"
      role="dialog"
      aria-label="Recent Exports"
      data-testid="oe-recent-exports-pop"
      style={{ left: pos.left, top: pos.top }}
    >
      <div className="oe-pop-hd">
        <span>Recent Exports ({entries.length})</span>
        <button
          type="button"
          className="oe-tb-btn"
          data-testid="oe-recent-exports-close"
          aria-label="Close Recent Exports"
          onClick={onClose}
        >
          <NavGlyph n="close" s={13} />
        </button>
      </div>
      <div className="oe-pop-body">
        {entries.length === 0 ? (
          <div className="oe-exp-meta" data-testid="oe-recent-exports-empty">
            No exports recorded yet in this browser. Open Reports (F47) or Export Center (F159) to generate PDF, Word, Excel, or Look-Ahead packs.
          </div>
        ) : (
          entries.slice(0, 8).map((item, idx) => (
            <div key={`${item.name || item.report || 'exp'}-${idx}`} className="oe-exp-row" data-testid={`oe-recent-export-row-${idx}`}>
              <div>
                <div>{item.name || item.report || 'Schedule Export'}</div>
                <div className="oe-exp-meta">
                  {[item.projectCode, item.revision, item.parity].filter(Boolean).join(' · ') || 'Saved export'}
                </div>
              </div>
              <button
                type="button"
                className="oe-tb-btn"
                onClick={() => {
                  onClose();
                  onOpenReports();
                }}
              >
                Open
              </button>
            </div>
          ))
        )}
      </div>
      <div className="oe-pop-ft">
        <button
          type="button"
          className="oe-tb-btn pri"
          data-testid="oe-recent-open-reports"
          onClick={() => {
            onClose();
            onOpenReports();
          }}
        >
          <NavGlyph n="doc" s={13} /> Reports (F47)
        </button>
        <button
          type="button"
          className="oe-tb-btn"
          data-testid="oe-recent-open-lookahead"
          onClick={() => {
            onClose();
            onOpenLookAhead();
          }}
        >
          <NavGlyph n="cal" s={13} /> Look-Ahead (F218)
        </button>
        <button
          type="button"
          className="oe-tb-btn"
          data-testid="oe-recent-open-center"
          onClick={() => {
            onClose();
            onOpenExportCenter();
          }}
        >
          <NavGlyph n="dl" s={13} /> F159
        </button>
      </div>
    </div>,
    document.body,
  );
}
