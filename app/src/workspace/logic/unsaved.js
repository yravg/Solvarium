// Unsaved-changes prompt (F02 SP-04-10): what the prompt names, the browser-unload guard and the three choices. Pure; the App mixin
// (state/wsWindows.js wsGuard) holds the pending action and ShellChrome.jsx renders the dialog.

/** The prompt content: needed only when the project changed since it was opened or saved. Views are named once each, in order. */
export function unsavedModel({ dirty, views = [], accepts = 0 } = {}) {
  if (!dirty) return { needed: false, views: [], accepts: 0 };
  return { needed: true, views: [...new Set(views.filter(Boolean))], accepts: Math.max(0, accepts | 0) };
}

/** beforeunload: ask the browser to confirm while dirty. Returns whether it guarded. */
export function unloadGuard(dirty, e) {
  if (!dirty || !e) return false;
  e.preventDefault();
  e.returnValue = ''; // the string is ignored by browsers; the empty value is what triggers their own prompt
  return true;
}

/**
 * Apply a choice. save() -> Promise<boolean>; discard() marks the project clean; proceed() is the guarded action.
 * Returns { ran: true, value } or { ran: false, reason: 'cancel' | 'save-failed' }.
 */
export async function resolveUnsaved(choice, { save, discard, proceed }) {
  if (choice === 'save') {
    let ok = false;
    try { ok = !!(await save()); } catch { ok = false; }
    if (!ok) return { ran: false, reason: 'save-failed' };
  } else if (choice === 'discard') discard();
  else return { ran: false, reason: 'cancel' };
  return { ran: true, value: await proceed() };
}
