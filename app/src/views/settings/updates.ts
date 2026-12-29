// Update state shared by the update pop-up (UpdatePopup.tsx) and Settings › Updates & licences (CH14). Only sources the app already has:
//   desktop app (127.0.0.1): the sidecar updater GET /api/desktop/update, POST /api/desktop/update/{check,download,install} (RS-DESK.3)
//   web build: GET /health of the server ({ version, commit }); another commit than this page's build = a new version is deployed (D7)
// No feed is invented: nothing answers -> nothing shows. Later is remembered per version (desktop) or per build (web) in localStorage.
import { useSyncExternalStore } from 'react';
import { APP_VERSION, APP_COMMIT } from '../../version.js';
import { updateDecision, dismissKey } from './model.ts';
import type { CurrentBuildInfo, HealthPayload, UpdateDecision } from './model.ts';
import type { DesktopUpdatePayload } from './desktopManifest.ts';
import { bestEffort } from '../../util/safe.ts';

export interface UpdatesState {
  desktop: DesktopUpdatePayload | null;
  health: HealthPayload | null;
  checking: boolean;
  checkedAt: number | null;
  error: string | null;
  later: string | null;
}

export interface UpdatesSnapshot extends UpdatesState {
  u: UpdateDecision;
}

export type DesktopUpdateAction = 'download' | 'install' | 'check';

const API = '/api/desktop/update';
const LATER = 'airl.update.later';
const WEB_EVERY = 30 * 60 * 1000;
const isDesktop = (): boolean =>
  typeof location !== 'undefined' && (location.hostname === '127.0.0.1' || (typeof window !== 'undefined' && !!window.__TAURI__));
const json = <T,>(r: Response): Promise<T | null> | null =>
  r.ok && /json/.test(r.headers.get('content-type') || '') ? (r.json() as Promise<T>) : null;
const readLater = (): string | null => {
  try {
    return localStorage.getItem(LATER);
  } catch {
    return null;
  }
};

let st: UpdatesState = { desktop: null, health: null, checking: false, checkedAt: null, error: null, later: readLater() };
const subs = new Set<() => void>();
const set = (patch: Partial<UpdatesState>): void => {
  st = { ...st, ...patch };
  subs.forEach((f) => f());
};
let started = false;
let poll: ReturnType<typeof setTimeout> | undefined;

/** Ask the sources once; user = the Check for updates button (the desktop sidecar checks its feed again). */
export function check({ user = false }: { user?: boolean } = {}): Promise<void> {
  set({ checking: true, error: null });
  const desk: Promise<DesktopUpdatePayload | null> = isDesktop()
    ? (user ? fetch(API + '/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }) : fetch(API))
        .then((r) => json<DesktopUpdatePayload>(r))
        .catch(() =>
          user
            ? { enabled: true, mode: 'manifest' as const, canInstall: false, current: APP_VERSION, state: 'offline' as const, latest: null, error: 'Offline' }
            : null,
        )
    : Promise.resolve(null);
  const web: Promise<HealthPayload | null> = isDesktop()
    ? Promise.resolve(null)
    : fetch('/health', { cache: 'no-store' })
        .then((r) => json<HealthPayload>(r))
        .catch(() => null);
  return Promise.all([desk, web]).then(([desktop, health]) => {
    set({ desktop, health, checking: false, checkedAt: Date.now() });
    follow();
  });
}

function follow(): void { // a running download is polled until it settles
  clearTimeout(poll);
  if (st.desktop && st.desktop.state === 'downloading') {
    poll = setTimeout(
      () =>
        fetch(API)
          .then((r) => json<DesktopUpdatePayload>(r))
          .then(
            (d) => {
              if (d) set({ desktop: d });
              follow();
            },
            () => follow(),
          ),
      1500,
    );
  }
}

/** Desktop actions: download, install (Restart now), check (Try again). */
export function act(action: DesktopUpdateAction): Promise<void> {
  return fetch(API + '/' + action, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    .then((r) => json<DesktopUpdatePayload>(r))
    .then(
      (d) => {
        if (d) set({ desktop: d });
        follow();
      },
      (e: unknown) => {
        const msg = e instanceof Error ? e.message : String(e);
        set({ desktop: { enabled: true, ...(st.desktop || {}), state: 'error', error: msg } });
      },
    );
}

export function later(u: UpdateDecision): void {
  const k = dismissKey(u);
  if (!k) return;
  try {
    localStorage.setItem(LATER, k);
  } catch (e) {
    bestEffort('localStorage blocked: Later lasts for this page only')(e);
  }
  set({ later: k });
}

export function start(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  check();
  if (!isDesktop()) setInterval(() => check(), WEB_EVERY);
}

const subscribe = (f: () => void): (() => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};
const snap = (): UpdatesState => st;
export const current: CurrentBuildInfo = { version: APP_VERSION, commit: APP_COMMIT };

/** { ...state, u: updateDecision } for React. */
export function useUpdates(): UpdatesSnapshot {
  const s = useSyncExternalStore(subscribe, snap, snap);
  return { ...s, u: updateDecision({ current, desktop: s.desktop, health: s.health, dismissed: s.later }) };
}
