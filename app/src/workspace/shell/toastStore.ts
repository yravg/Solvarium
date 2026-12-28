import { pushToast } from '../logic/activity.js';

export interface ToastItem {
  id?: string;
  text: string;
  at?: number;
  [key: string]: unknown;
}

export interface ToastExtra {
  details?: string;
  retry?: () => unknown;
  [key: string]: unknown;
}

export interface ToastStore {
  list: () => ToastItem[];
  push: (text: string, now?: number) => void;
  attach: (text: string | null | undefined, extra: ToastExtra) => void;
  extra: (text: string | null | undefined) => ToastExtra | null;
  clear: () => void;
  subscribe: (f: () => void) => () => void;
  version: () => number;
}

let list: ToastItem[] = [];
let ver = 0;
const extras = new Map<string, ToastExtra>();
const subs = new Set<() => void>();
const emit = (): void => {
  ver++;
  subs.forEach((f) => {
    try { f(); } catch { /* a bad listener never breaks the others */ }
  });
};

export const toasts: ToastStore = {
  list: () => list,
  push(text: string, now?: number): void {
    const next: ToastItem[] = pushToast(list, text, now);
    if (next !== list) { list = next; emit(); }
  },
  attach(text: string | null | undefined, extra: ToastExtra): void {
    extras.set(String(text || '').trim(), extra);
  },
  extra: (text: string | null | undefined): ToastExtra | null => extras.get(String(text || '').trim()) || null,
  clear(): void {
    if (list.length) { list = []; emit(); }
  },
  subscribe(f: () => void): () => void {
    subs.add(f);
    return () => { subs.delete(f); };
  },
  version: () => ver,
};
