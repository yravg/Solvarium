// CODE-08: the two ways a caught failure may be handled, so the intent is greppable.
//   reportFailure(app, title, err, extra)  the user lost something: toast (title + details, optional retry) and console.warn
//   bestEffort(why)                        a catch handler for failures that are fine to ignore (storage quota, clipboard,
//                                          an optional asset); logs at debug with the reason
// Prefer these over `catch {}` / `.catch(() => {})`; scripts/test-safe.mjs counts the bare ones.

export interface FailureToastExtra {
  details?: string;
  retry?: () => void;
  [key: string]: unknown;
}

export interface FailureApp {
  toastError?: (title: string, extra?: FailureToastExtra, ...rest: unknown[]) => void;
  toastUndo?: (title: string, ...rest: unknown[]) => void;
  [key: string]: unknown;
}

export function reportFailure(app?: any, title?: string, err?: unknown, extra?: FailureToastExtra | null, ..._rest: unknown[]): null {
  const details = err == null ? '' : ((err as { message?: string }).message) || String(err);
  try { console.warn('[failure] ' + title, err); } catch { /* no console */ }
  try {
    if (app && typeof app.toastError === 'function') app.toastError(title, { details, ...(extra || {}) });
    else if (app && typeof app.toastUndo === 'function') app.toastUndo(title);
  } catch (e) { try { console.warn('[failure] toast failed', e); } catch { /* no console */ } }
  return null;
}

export const bestEffort = (why: string) => (err?: unknown): undefined => {
  try { console.debug('[best-effort] ' + why, err); } catch { /* no console */ }
  return undefined;
};
