export type DialogKind = 'confirm' | 'prompt' | 'promptFields' | 'alert';
export type DialogTone = 'primary' | 'danger';

export interface DialogField {
  key: string;
  label?: string;
  type?: string;
  value?: string | number | null;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  required?: boolean;
  options?: Array<{ value: string; label: string }>;
}

export interface ConfirmDialogOptions {
  title?: string;
  message?: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: DialogTone | string;
  testid?: string;
}

export interface PromptDialogOptions {
  title?: string;
  message?: string;
  label?: string;
  defaultValue?: string | number | null;
  placeholder?: string;
  inputType?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  testid?: string;
}

export interface PromptFieldsDialogOptions {
  title?: string;
  message?: string;
  fields?: DialogField[];
  confirmLabel?: string;
  cancelLabel?: string;
  testid?: string;
}

export interface AlertDialogOptions {
  title?: string;
  message?: string;
  detail?: string;
  confirmLabel?: string;
  testid?: string;
}

export interface DialogSpec {
  kind: DialogKind;
  title: string;
  message: string;
  detail?: string;
  label?: string;
  defaultValue?: string;
  placeholder?: string;
  inputType?: string;
  fields?: DialogField[];
  confirmLabel: string;
  cancelLabel?: string;
  tone?: DialogTone;
  testid: string;
}

export interface ActiveDialog extends DialogSpec {
  id: number;
  opener: Element | null;
  resolve: (value: unknown) => void;
}

export type DialogListener = (dialog: ActiveDialog | null) => void;
export type DialogHandler = (spec: DialogSpec) => unknown;

type WindowWithSolvDialog = Window & {
  __solvDialog?: {
    current: typeof getCurrentDialog;
    resolve: typeof resolveCurrentDialog;
    confirm: typeof confirmDialog;
    prompt: typeof promptDialog;
  };
};

const listeners = new Set<DialogListener>();
const queue: ActiveDialog[] = [];
let current: ActiveDialog | null = null;
let handler: DialogHandler | null = null;
let seq = 0;

function emit(): void {
  for (const fn of listeners) fn(current);
}

function pump(): void {
  if (current || !queue.length) return;
  current = queue.shift() ?? null;
  emit();
}

function enqueue(spec: DialogSpec): Promise<unknown> {
  if (handler) return Promise.resolve(handler(spec));
  if (!listeners.size) {
    if (spec.kind === 'confirm') return Promise.resolve(true);
    if (spec.kind === 'prompt') return Promise.resolve(spec.defaultValue == null ? null : String(spec.defaultValue));
    if (spec.kind === 'promptFields') {
      const out: Record<string, string | number> = {};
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

export function confirmDialog(input?: string | ConfirmDialogOptions | null): Promise<boolean> {
  const opts: ConfirmDialogOptions = typeof input === 'string' ? { message: input } : (input || {});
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

export function promptDialog(input?: string | PromptDialogOptions | null, defaultValue = ''): Promise<string | null> {
  const opts: PromptDialogOptions = typeof input === 'string' ? { message: input, defaultValue } : (input || {});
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
  }) as Promise<string | null>;
}

export function promptFieldsDialog(input?: PromptFieldsDialogOptions | null): Promise<Record<string, string | number> | null> {
  const opts: PromptFieldsDialogOptions = input || {};
  return enqueue({
    kind: 'promptFields',
    title: opts.title || '',
    message: opts.message || '',
    fields: Array.isArray(opts.fields) ? opts.fields : [],
    confirmLabel: opts.confirmLabel || '',
    cancelLabel: opts.cancelLabel || '',
    testid: opts.testid || '',
  }) as Promise<Record<string, string | number> | null>;
}

export function alertDialog(input?: string | AlertDialogOptions | null): Promise<void> {
  const opts: AlertDialogOptions = typeof input === 'string' ? { message: input } : (input || {});
  return enqueue({
    kind: 'alert',
    title: opts.title || '',
    message: opts.message || '',
    detail: opts.detail || '',
    confirmLabel: opts.confirmLabel || '',
    testid: opts.testid || '',
  }).then(() => undefined);
}

export function getCurrentDialog(): ActiveDialog | null {
  return current;
}

function hasDialogHost(): boolean {
  return listeners.size > 0;
}

export function subscribeDialog(fn: DialogListener): () => void {
  listeners.add(fn);
  fn(current);
  return () => { listeners.delete(fn); };
}

export function resolveCurrentDialog(value: unknown): boolean {
  const active = current;
  if (!active) return false;
  current = null;
  emit();
  active.resolve(value);
  pump();
  return true;
}

export function setDialogHandler(fn: DialogHandler | null | undefined): void {
  handler = typeof fn === 'function' ? fn : null;
}

export function resetDialogsForTest(): void {
  while (current) resolveCurrentDialog(current.kind === 'confirm' ? false : null);
  queue.length = 0;
  handler = null;
}

if (typeof window !== 'undefined') {
  (window as WindowWithSolvDialog).__solvDialog = { current: getCurrentDialog, resolve: resolveCurrentDialog, confirm: confirmDialog, prompt: promptDialog };
}
