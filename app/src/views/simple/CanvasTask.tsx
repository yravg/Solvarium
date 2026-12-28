import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { actions, taskText as T, runLinkedTask } from './canvasTask.ts';
import type { LinkedTaskRecord, LinkedTaskResult } from './canvasTask.ts';
import './canvasTask.css';

export interface CanvasTaskSource {
  id: string;
  label?: string;
  r: LinkedTaskResult;
  x: number;
  y: number;
}

export interface CanvasTaskProps {
  source: CanvasTaskSource;
  task?: (LinkedTaskRecord & { label?: string }) | null;
  start: string;
  close: () => void;
  submit: (body: string, result: LinkedTaskResult | null) => void;
}

export default function CanvasTask({ source, task, start, close, submit }: CanvasTaskProps) {
  const ref = useRef<HTMLDialogElement | null>(null);
  const field = useRef<HTMLTextAreaElement | null>(null);
  const [text, set] = useState<string>(task?.body || '');
  const [error, fail] = useState<string>('');
  const [busy, wait] = useState<boolean>(false);
  const parent = source.r;
  const read = task?.r;
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    field.current?.focus();
    return () => dialog.close();
  }, []);
  const act = async (run: boolean): Promise<void> => {
    if (!text.trim()) return fail(T.empty);
    if (!run) return submit(text.trim(), null);
    wait(true);
    fail('');
    await new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
    if (!ref.current?.open) return;
    try {
      submit(text.trim(), runLinkedTask(parent, text, start));
    } catch (e: unknown) {
      fail(e instanceof Error ? e.message : String(e));
      wait(false);
    }
  };
  return createPortal(
    <dialog ref={ref} className="ct-dialog" aria-labelledby="ct-heading" data-testid="linked-composer" onCancel={close}>
      <header>
        <h2 id="ct-heading">{read ? read.title : task ? T.edit : T.heading}</h2>
        <button type="button" aria-label={T.close} onClick={close}>×</button>
      </header>
      <div className="ct-origin">
        <small>{T.from}</small>
        <b>{source.label}</b>
        <span>{T.finish} · {parent.end}</span>
      </div>
      {read ? (
        <>
          <p>{task?.body}</p>
          <div className="ct-detail">{read.detail}</div>
        </>
      ) : (
        <>
          <label htmlFor="ct-input">{T.question}</label>
          <textarea
            ref={field}
            id="ct-input"
            data-testid="linked-input"
            maxLength={500}
            value={text}
            disabled={busy}
            placeholder={T.hint}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => { set(e.target.value); fail(''); }}
            onKeyDown={(e: React.KeyboardEvent<HTMLTextAreaElement>) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                void act(true);
              }
            }}
          />
          <div className="ct-options">
            {actions.map((a) => (
              <button type="button" key={a} disabled={busy} onClick={() => { set(a); fail(''); field.current?.focus(); }}>
                {a}
              </button>
            ))}
          </div>
          <small>{T.help}{parent.driver != null ? ' · #' + parent.driver : ''}</small>
          {error && <p role="alert">{error}</p>}
        </>
      )}
      <footer>
        <button type="button" onClick={close}>{read ? T.done : T.cancel}</button>
        {!read && (
          <>
            <button type="button" data-testid="linked-queue" disabled={busy} onClick={() => { void act(false); }}>{T.add}</button>
            <button type="button" className="ct-run" data-testid="linked-run" disabled={busy} onClick={() => { void act(true); }}>{busy ? T.running : T.run}</button>
          </>
        )}
      </footer>
    </dialog>,
    document.body,
  );
}
