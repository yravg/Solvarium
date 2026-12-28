// "Open sample" on the Model tab screens (owner, 2026-11-05): ask before a sample lands in the open project. Use in this project fetches the sample
// file and hands it to the screen's own file handler; Open the Model demo project opens (or first creates) the "Model demo building" catalog project
// (projects/modelSample.js), where every Model tab screen finds the same building already set up. Same modal as the unsaved-changes prompt.
import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { tr, addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/msample.json' with { type: 'json' };
import { demoFile, MODEL_SAMPLES } from '../../projects/demoFiles.ts';
import { openDemoProject } from '../../projects/demo.js';

addStrings(strings);

export type ModelSampleKind = keyof typeof MODEL_SAMPLES;

export interface SampleChoiceApi {
  app?: {
    projApi?: unknown;
    [key: string]: unknown;
  };
}

export interface SampleChoiceProps {
  api: SampleChoiceApi;
  what: ModelSampleKind;
  note: string;
  onHere: (file: File) => unknown;
  onError: (message: string) => void;
  onClose: () => void;
}

/** what: 'recipes' | 'boq' | 'ifc' (the file); note: the ws.msample.note_* key; onHere(File); onError(message); onClose() */
export default function SampleChoice({ api, what, note, onHere, onError, onClose }: SampleChoiceProps) {
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLButtonElement | null>(null);
  const canDemo = !!(api.app && api.app.projApi);
  useEffect(() => {
    const prev = document.activeElement;
    if (first.current) first.current.focus();
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', esc, true);
    return () => {
      window.removeEventListener('keydown', esc, true);
      if (prev instanceof HTMLElement && prev.isConnected) prev.focus();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const run = (job: () => unknown) => {
    setBusy(true);
    Promise.resolve()
      .then(job)
      .then(onClose, (x: unknown) => {
        const msg = x && typeof x === 'object' && 'message' in x ? (x as { message?: unknown }).message : x;
        onError(String(msg || x));
        onClose();
      });
  };
  const here = () => run(() => demoFile('model', MODEL_SAMPLES[what]).then(onHere));
  const demo = () => run(() => openDemoProject(api.app, { key: 'sample-model' }));
  return createPortal(
    <div className="ws-modal-scrim" data-testid="msample" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="ws-modal" role="dialog" aria-modal="true" aria-labelledby="msample-t" aria-describedby="msample-b">
        <h3 id="msample-t">{tr('ws.msample.title')}</h3>
        <p id="msample-b">{tr('ws.msample.intro')}</p>
        <p className="note">{tr(note)}</p>
        <div className="acts">
          {canDemo ? <button type="button" ref={first} className="btn primary" disabled={busy} onClick={demo} data-testid="msample-demo">{busy ? tr('ws.msample.opening') : tr('ws.msample.demo')}</button> : null}
          <button type="button" ref={canDemo ? undefined : first} className="btn" disabled={busy} onClick={here} data-testid="msample-here">{tr('ws.msample.here')}</button>
          <button type="button" className="btn ghost" disabled={busy} onClick={onClose} data-testid="msample-cancel">{tr('ws.msample.cancel')}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
