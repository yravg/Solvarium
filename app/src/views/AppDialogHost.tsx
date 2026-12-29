import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { tr } from '../i18n/index.js';
import { resolveCurrentDialog, subscribeDialog } from '../util/appDialog.ts';
import type { DialogField } from '../util/appDialog.ts';

type DialogRequest = Record<string, any>;
import { focusablesIn } from '../util/modalFocus.ts';
import './appDialog.css';

function initialFields(fields?: DialogField[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields || []) out[f.key] = f.value == null ? '' : String(f.value);
  return out;
}

export function AppDialogHost() {
  const [req, setReq] = useState<DialogRequest | null>(null);
  const [value, setValue] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const dialogRef = useRef<HTMLFormElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | HTMLSelectElement | null>(null);
  const okRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => subscribeDialog((next) => {
    setReq(next);
    if (!next) return;
    if (next.kind === 'prompt') setValue(next.defaultValue == null ? '' : String(next.defaultValue));
    else if (next.kind === 'promptFields') setFields(initialFields(next.fields));
  }), []);

  useLayoutEffect(() => {
    if (!req) return undefined;
    const prev = (req.opener || (document.activeElement && document.activeElement !== document.body ? document.activeElement : null)) as HTMLElement | null;
    if (req.kind === 'prompt' || req.kind === 'promptFields') {
      if (inputRef.current) {
        inputRef.current.focus({ preventScroll: true });
        if ('select' in inputRef.current && typeof inputRef.current.select === 'function') inputRef.current.select();
      }
    } else if (req.kind === 'alert') {
      if (okRef.current) okRef.current.focus({ preventScroll: true });
    } else if (cancelRef.current) {
      cancelRef.current.focus({ preventScroll: true });
    }
    return () => {
      if (prev && prev.isConnected && typeof prev.focus === 'function') {
        const restore = () => {
          if (prev.isConnected && !document.querySelector('[data-testid="app-dialog"]')) {
            prev.focus({ preventScroll: true });
          }
        };
        restore();
        queueMicrotask(restore);
      }
    };
  }, [req && req.id]);

  useEffect(() => {
    if (!req) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        resolveCurrentDialog(req.kind === 'confirm' ? false : req.kind === 'alert' ? undefined : null);
      } else if (e.key === 'Tab' && dialogRef.current) {
        const list = focusablesIn(dialogRef.current);
        if (!list.length) return;
        e.stopPropagation();
        e.preventDefault();
        const idx = list.indexOf(document.activeElement as HTMLElement);
        const next = idx < 0 ? (e.shiftKey ? list.length - 1 : 0) : (idx + (e.shiftKey ? -1 : 1) + list.length) % list.length;
        list[next].focus({ preventScroll: true });
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [req && req.id]);

  if (!req || typeof document === 'undefined') return null;

  const isDanger = req.kind === 'confirm' && req.tone === 'danger';
  const title = req.title || tr(
    req.kind === 'prompt' || req.kind === 'promptFields' ? 'ws.dlg.prompt_title'
      : req.kind === 'alert' ? 'ws.dlg.alert_title'
        : isDanger ? 'ws.dlg.delete_title' : 'ws.dlg.confirm_title',
  );
  const cancelLabel = req.cancelLabel || tr('ws.dlg.cancel');
  const confirmLabel = req.confirmLabel || tr(
    req.kind === 'alert' ? 'ws.dlg.ok'
      : req.kind === 'prompt' || req.kind === 'promptFields' ? 'ws.dlg.save'
        : isDanger ? 'ws.dlg.delete' : 'ws.dlg.confirm',
  );
  const cancelVal = req.kind === 'confirm' ? false : req.kind === 'alert' ? undefined : null;
  const onCancel = () => resolveCurrentDialog(cancelVal);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (req.kind === 'confirm') resolveCurrentDialog(true);
    else if (req.kind === 'alert') resolveCurrentDialog(undefined);
    else if (req.kind === 'prompt') resolveCurrentDialog(value);
    else if (req.kind === 'promptFields') {
      const out: Record<string, string | number> = {};
      for (const f of req.fields || []) {
        const raw = fields[f.key] ?? '';
        out[f.key] = f.type === 'number' ? Number(raw) : raw;
      }
      resolveCurrentDialog(out);
    }
  };

  return createPortal(
    <div className="app-dlg-scrim" data-testid="app-dialog-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <form
        ref={dialogRef}
        className="app-dlg"
        role={isDanger ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby="app-dlg-title"
        aria-describedby={req.message ? 'app-dlg-body' : undefined}
        data-testid="app-dialog"
        data-dialog-kind={req.kind}
        data-dialog-id={req.testid || undefined}
        onSubmit={onSubmit}
      >
        <h3 id="app-dlg-title" className="app-dlg-title">{title}</h3>
        {req.message ? <p id="app-dlg-body" className="app-dlg-body" data-testid="app-dialog-message">{req.message}</p> : null}
        {req.detail ? <p className="app-dlg-detail">{req.detail}</p> : null}
        {req.kind === 'prompt' ? (
          <div className="app-dlg-fields">
            <label className="app-dlg-field">
              {req.label ? <span>{req.label}</span> : null}
              <input
                ref={(el: HTMLInputElement | null) => { inputRef.current = el; }}
                className="app-dlg-input"
                type={req.inputType || 'text'}
                value={value}
                placeholder={req.placeholder || ''}
                aria-label={req.label || req.message || title}
                data-testid="app-dialog-input"
                onChange={(e) => setValue(e.target.value)}
              />
            </label>
          </div>
        ) : null}
        {req.kind === 'promptFields' ? (
          <div className="app-dlg-fields">
            {(req.fields || []).map((f: DialogField, idx: number) => (
              <label key={f.key} className="app-dlg-field">
                <span>{f.label}</span>
                {f.type === 'select' && Array.isArray(f.options) ? (
                  <select
                    ref={idx === 0 ? (el: HTMLSelectElement | null) => { inputRef.current = el; } : undefined}
                    className="app-dlg-input"
                    value={fields[f.key] ?? ''}
                    data-testid={'app-dialog-field-' + f.key}
                    onChange={(e) => setFields((s) => ({ ...s, [f.key]: e.target.value }))}
                  >
                    {f.options.map((opt: any) => {
                      const val = typeof opt === 'object' ? opt.value : opt;
                      const lbl = typeof opt === 'object' ? (opt.label ?? opt.value) : opt;
                      return <option key={String(val)} value={String(val)}>{lbl}</option>;
                    })}
                  </select>
                ) : (
                  <input
                    ref={idx === 0 ? (el: HTMLInputElement | null) => { inputRef.current = el; } : undefined}
                    className="app-dlg-input"
                    type={f.type === 'number' ? 'number' : 'text'}
                    step={f.type === 'number' ? 'any' : undefined}
                    value={fields[f.key] ?? ''}
                    data-testid={'app-dialog-field-' + f.key}
                    onChange={(e) => setFields((s) => ({ ...s, [f.key]: e.target.value }))}
                  />
                )}
              </label>
            ))}
          </div>
        ) : null}
        <div className="app-dlg-acts">
          {req.kind !== 'alert' ? (
            <button type="button" ref={cancelRef} className="btn ghost" data-testid="app-dialog-cancel" onClick={onCancel}>{cancelLabel}</button>
          ) : null}
          <button
            type="submit"
            ref={req.kind === 'alert' ? okRef : undefined}
            className={isDanger ? 'btn app-dlg-btn-danger' : 'btn primary'}
            data-testid="app-dialog-confirm"
          >
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

export function installAppDialogHost(): void {
  if (typeof document === 'undefined' || document.getElementById('solv-dialog-root')) return;
  const host = document.createElement('div');
  host.id = 'solv-dialog-root';
  document.body.appendChild(host);
  createRoot(host).render(<AppDialogHost />);
}

export default AppDialogHost;
