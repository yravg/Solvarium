// "Continue from ...?" (owner 2026-11-09): shown once at start when the last session is an hour or a day old (workspace/logic/startOpen.js).
// Continue reopens that project and version; Start blank (or Esc, or a click outside) keeps the blank schedule the page opened on.
import React, { useEffect, useRef } from 'react';
import { tr, addStrings } from '../i18n/index.js';
import home from '../i18n/ws/home.json' with { type: 'json' };

addStrings(home); // the prompt can show before Home's strings load

export interface ResumeAskState {
  project?: { name?: string; code?: string };
  cutoffId?: string;
  seen?: number | string;
}

export interface ResumeAskProps {
  app?: {
    state?: { resumeAsk?: ResumeAskState | null };
    setState: (patch: { resumeAsk: null }) => void;
    projResume: (project: ResumeAskState['project'], cutoffId?: string) => void;
  } | null;
}

export default function ResumeAsk({ app }: ResumeAskProps) {
  const r = app && app.state && app.state.resumeAsk;
  const go = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { if (r && go.current) go.current.focus(); }, [r]);
  if (!r || !r.project) return null;
  const blank = () => app.setState({ resumeAsk: null });
  const when = r.seen ? new Date(r.seen).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : null;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && blank()} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); blank(); } }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="resume-ask-title" data-testid="resume-ask" style={{ maxWidth: 440 }}>
        <h3 id="resume-ask-title">{tr('ws.home.resume_title', { name: r.project.name || r.project.code || '' })}</h3>
        <p>{tr('ws.home.resume_body')}</p>
        {when ? <p className="cap" data-testid="resume-ask-when">{tr('ws.home.resume_when', { when })}</p> : null}
        <div className="actions">
          <button type="button" className="dc-btn ghost" onClick={blank} data-testid="resume-ask-blank">{tr('ws.home.resume_blank')}</button>
          <button type="button" ref={go} className="dc-btn primary" onClick={() => app.projResume(r.project, r.cutoffId)} data-testid="resume-ask-continue">{tr('ws.home.resume_go')}</button>
        </div>
      </div>
    </div>
  );
}
