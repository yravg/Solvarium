// CODE-08: the two ways a caught failure may be handled, so the intent is greppable.
//   reportFailure(app, title, err, extra)  the user lost something: toast (title + details, optional retry) and console.warn
//   bestEffort(why)                        a catch handler for failures that are fine to ignore (storage quota, clipboard,
//                                          an optional asset); logs at debug with the reason
// Prefer these over `catch {}` / `.catch(() => {})`; scripts/test-safe.mjs counts the bare ones.

export function reportFailure(app, title, err, extra) {
  const details = err == null ? '' : (err && err.message) || String(err);
  try { console.warn('[failure] ' + title, err); } catch { /* no console */ }
  try {
    if (app && app.toastError) app.toastError(title, { details, ...(extra || {}) });
    else if (app && app.toastUndo) app.toastUndo(title);
  } catch (e) { try { console.warn('[failure] toast failed', e); } catch { /* no console */ } }
  return null;
}

export const bestEffort = (why) => (err) => {
  try { console.debug('[best-effort] ' + why, err); } catch { /* no console */ }
  return undefined;
};
