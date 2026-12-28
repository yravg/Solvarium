const listeners = new Set();
const queue = [];
let current = null;
let handler = null;
let seq = 0;

function emit() {
  for (const fn of listeners) fn(current);
}

function pump() {
  if (current || !queue.length) return;
  current = queue.shift();
  emit();
}

function enqueue(spec) {
  if (handler) return Promise.resolve(handler(spec));
  if (!listeners.size) {
    if (spec.kind === 'confirm') return Promise.resolve(true);
    if (spec.kind === 'prompt') return Promise.resolve(spec.defaultValue == null ? null : String(spec.defaultValue));
    if (spec.kind === 'promptFields') {
      const out = {};
      for (const f of spec.fields || []) out[f.key] = f.type === 'number' ? Number(f.value ?? 0) : (f.value == null ? '' : String(f.value));
      return Promise.resolve(out);
    }
    return Promise.resolve(undefined);
  }
  const opener = typeof document !== 'undefined' && document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  return new Promise((resolve) => {
    queue.push({ ...spec, id: ++seq, opener, resolve });
    pump();
  });
}

export function confirmDialog(input) {
  const opts = typeof input === 'string' ? { message: input } : (input || {});
  return enqueue({
    kind: 'confirm',
    title: opts.title || '',
    message: opts.message || '',
    detail: opts.detail || '',
    confirmLabel: opts.confirmLabel || '',
    cancelLabel: opts.cancelLabel || '',
    tone: opts.tone === 'primary' ? 'primary' : 'danger',
    testid: opts.testid || '',
  }).then(Boolean);
}

export function promptDialog(input, defaultValue = '') {
  const opts = typeof input === 'string' ? { message: input, defaultValue } : (input || {});
  return enqueue({
    kind: 'prompt',
    title: opts.title || '',
    message: opts.message || '',
    label: opts.label || '',
    defaultValue: opts.defaultValue == null ? '' : String(opts.defaultValue),
    placeholder: opts.placeholder || '',
    inputType: opts.inputType || 'text',
    confirmLabel: opts.confirmLabel || '',
    cancelLabel: opts.cancelLabel || '',
    testid: opts.testid || '',
  });
}

export function promptFieldsDialog(input) {
  const opts = input || {};
  return enqueue({
    kind: 'promptFields',
    title: opts.title || '',
    message: opts.message || '',
    fields: Array.isArray(opts.fields) ? opts.fields : [],
    confirmLabel: opts.confirmLabel || '',
    cancelLabel: opts.cancelLabel || '',
    testid: opts.testid || '',
  });
}

export function alertDialog(input) {
  const opts = typeof input === 'string' ? { message: input } : (input || {});
  return enqueue({
    kind: 'alert',
    title: opts.title || '',
    message: opts.message || '',
    detail: opts.detail || '',
    confirmLabel: opts.confirmLabel || '',
    testid: opts.testid || '',
  }).then(() => undefined);
}

export function getCurrentDialog() {
  return current;
}

export function hasDialogHost() {
  return listeners.size > 0;
}

export function subscribeDialog(fn) {
  listeners.add(fn);
  fn(current);
  return () => { listeners.delete(fn); };
}

export function resolveCurrentDialog(value) {
  const active = current;
  if (!active) return false;
  current = null;
  emit();
  active.resolve(value);
  pump();
  return true;
}

export function setDialogHandler(fn) {
  handler = typeof fn === 'function' ? fn : null;
}

export function resetDialogsForTest() {
  while (current) resolveCurrentDialog(current.kind === 'confirm' ? false : null);
  queue.length = 0;
  handler = null;
}

if (typeof window !== 'undefined') {
  window.__solvDialog = { current: getCurrentDialog, resolve: resolveCurrentDialog, confirm: confirmDialog, prompt: promptDialog };
}
