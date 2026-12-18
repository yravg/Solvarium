import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { openHelp } from '../help/open.js';
import { openGlossaryDrawer } from '../help/plannerGlossaryCore.js';
import { openGuideForScreen, resolveGuideTargetForScreen } from '../help/plannerGuidesMap.js';
import { getScreenHelp } from './screenHelp.js';
import { startGuidedTour } from './plannerOnboarding.js';

export default function WindowHelpPopover({ app, featureId, feature, winKey }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 56, left: 24 });
  const btnRef = useRef(null);
  const popRef = useRef(null);
  const info = getScreenHelp(featureId, feature);
  const guideTarget = resolveGuideTargetForScreen(featureId);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (popRef.current && popRef.current.contains(e.target)) return;
      if (btnRef.current && btnRef.current.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = (e) => {
    e.stopPropagation();
    if (open) { setOpen(false); return; }
    const r = btnRef.current ? btnRef.current.getBoundingClientRect() : { bottom: 56, right: 340 };
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const w = Math.min(320, vw - 24);
    const left = Math.max(12, Math.min(vw - w - 12, r.right - w));
    const top = Math.max(12, Math.min(vh - 280, r.bottom + 6));
    setPos({ top, left });
    setOpen(true);
  };

  return (
    <span className="po-whelp-wrap" onPointerDown={e => e.stopPropagation()}>
      <button
        type="button"
        ref={btnRef}
        className="ws-tbtn"
        data-testid={'ws-help-' + (winKey || info.id)}
        title={`What "${info.title}" does — 3 main actions & guide`}
        aria-label={`Help for ${info.title}`}
        aria-haspopup="dialog"
        aria-expanded={open ? 'true' : 'false'}
        onClick={toggle}
      >
        ?
      </button>
      {open ? createPortal(
        <div
          ref={popRef}
          className="po-whelp-pop"
          role="dialog"
          aria-label={`Help: ${info.title}`}
          data-testid={'ws-help-pop-' + (winKey || info.id)}
          style={{ top: pos.top, left: pos.left }}
          onPointerDown={e => e.stopPropagation()}
        >
          <div className="po-tour-meta">
            <span>{`${info.title} (${info.id})`}</span>
            <button
              type="button"
              className="po-iconbtn"
              title="Close screen help"
              aria-label="Close screen help"
              onClick={() => setOpen(false)}
            >
              ×
            </button>
          </div>
          <p className="po-sub">{info.summary}</p>
          <div className="po-tour-note">{info.p6}</div>
          <div className="po-tours-hd">3 main actions</div>
          <ul className="po-whelp-list">
            {info.actions.map((a, idx) => <li key={idx}>{a}</li>)}
          </ul>
          <div className="po-whelp-foot">
            <button
              type="button"
              className="po-act primary"
              data-testid={'ws-help-guide-' + (winKey || info.id)}
              title={guideTarget.kind === 'guide' ? `Open guide: ${guideTarget.title}` : 'Browse all guides in How-to Center'}
              onClick={() => {
                setOpen(false);
                if (!openGuideForScreen(app, featureId)) openHelp('help', info.guide);
              }}
            >
              Open guide
            </button>
            <button
              type="button"
              className="po-act"
              data-testid={'ws-help-glossary-' + (winKey || info.id)}
              onClick={() => { setOpen(false); openGlossaryDrawer(); }}
            >
              Glossary
            </button>
            {info.tourId ? (
              <button
                type="button"
                className="po-act"
                data-testid={'ws-help-tour-' + (winKey || info.id)}
                onClick={() => { setOpen(false); startGuidedTour(info.tourId, 0); }}
              >
                Take guided tour
              </button>
            ) : null}
          </div>
        </div>,
        document.body
      ) : null}
    </span>
  );
}
