// Toast history (U11): every toast the app raises, newest first, so a muted (Do not disturb) or expired toast is still in the activity
// centre and the toasts can stack. A tiny store the header's toast stack and the status-bar bell both read; pure JS, no React.
import { pushToast } from '../logic/activity.js';

let list = [], ver = 0;
const extras = new Map(); // error text -> { details, retry }: what an error toast offers beyond its message
const subs = new Set();
const emit = () => { ver++; subs.forEach(f => { try { f(); } catch { /* a bad listener never breaks the others */ } }); };

export const toasts = {
  list: () => list,
  push(text, now) { const next = pushToast(list, text, now); if (next !== list) { list = next; emit(); } },
  attach(text, extra) { extras.set(String(text || '').trim(), extra); },
  extra: (text) => extras.get(String(text || '').trim()) || null,
  clear() { if (list.length) { list = []; emit(); } },
  subscribe(f) { subs.add(f); return () => subs.delete(f); },
  version: () => ver,
};
