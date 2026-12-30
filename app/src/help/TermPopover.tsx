import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../i18n/index.ts';
import { openGlossaryDrawer, requestOpenGuide } from './plannerGlossaryCore.js';
import { openGuideById } from './plannerGuidesMap.ts';
import { resolveTermInfo } from './termInfo.ts';
import './termPopover.css';

export interface TermPopoverProps {
  term?: string;
  title?: string;
  meaning?: string;
  glossary?: string;
  guideId?: string;
  app?: { wsOpen?: (...args: unknown[]) => unknown } | null;
  testid?: string;
  children?: React.ReactNode;
}

function clampPos(rect: DOMRect): { left: number; top: number } {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const popW = Math.min(300, vw - 16);
  const estH = 140;
  const left = Math.max(8, Math.min(vw - popW - 8, rect.left));
  const below = rect.bottom + 6;
  const top = below + estH <= vh - 8 ? below : Math.max(8, rect.top - estH - 6);
  return { left, top };
}

export default function TermPopover({
  term,
  title,
  meaning,
  glossary,
  guideId,
  app = null,
  testid,
  children,
}: TermPopoverProps) {
  const info = resolveTermInfo({ term, title, meaning, glossary, guideId });
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 16, top: 64 });
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const popId = useId();

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const openNow = () => {
    clearTimer();
    if (wrapRef.current) setPos(clampPos(wrapRef.current.getBoundingClientRect()));
    setOpen(true);
  };

  const scheduleClose = () => {
    clearTimer();
    timerRef.current = setTimeout(() => setOpen(false), 160);
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (wrapRef.current && target && wrapRef.current.contains(target)) return;
      if (popRef.current && target && popRef.current.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  useEffect(() => () => clearTimer(), []);

  const onBlur = (e: React.FocusEvent) => {
    const next = e.relatedTarget as Node | null;
    if (next && ((wrapRef.current && wrapRef.current.contains(next)) || (popRef.current && popRef.current.contains(next)))) return;
    scheduleClose();
  };

  const handleGlossary = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen(false);
    openGlossaryDrawer({ query: info.glossary });
  };

  const handleGuide = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen(false);
    if (app && app.wsOpen) {
      openGuideById(app, info.guideId);
    } else {
      (requestOpenGuide as (id: string, app?: unknown) => void)(info.guideId, app);
    }
  };

  return (
    <span
      ref={wrapRef}
      className="tp-wrap"
      onMouseEnter={openNow}
      onMouseLeave={scheduleClose}
      onFocus={openNow}
      onBlur={onBlur}
      aria-describedby={open ? popId : undefined}
    >
      {children}
      {open && typeof document !== 'undefined' ? createPortal(
        <div
          ref={popRef}
          id={popId}
          role="tooltip"
          className="tp-pop"
          data-testid={testid ? `${testid}-popover` : 'term-popover'}
          style={{ left: pos.left, top: pos.top }}
          onMouseEnter={clearTimer}
          onMouseLeave={scheduleClose}
          onFocus={clearTimer}
          onBlur={onBlur}
        >
          <div className="tp-title">{info.title}</div>
          <p className="tp-desc">{info.meaning}</p>
          <div className="tp-links">
            <a
              href={`#glossary-${encodeURIComponent(info.glossary)}`}
              className="tp-link"
              data-testid="term-popover-glossary"
              onClick={handleGlossary}
            >
              {tr('ws.ph.whelp_glossary')}
            </a>
            <a
              href={`#guide-${encodeURIComponent(info.guideId)}`}
              className="tp-link"
              data-testid="term-popover-guide"
              onClick={handleGuide}
            >
              {tr('ws.ph.onb_guide_btn')}
            </a>
          </div>
        </div>,
        document.body,
      ) : null}
    </span>
  );
}
