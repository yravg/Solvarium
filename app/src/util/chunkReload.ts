// Review 2026-11-03: after a deploy the old hashed chunks are gone, so a lazy import fails with "Failed to fetch dynamically imported
// module"; the window's Retry re-runs the same dead URL. Vite fires `vite:preloadError` for that failure: reload the page once to get the
// new index.html (history.js flushes the autosave on beforeunload). A second failure within GUARD_MS, or no sessionStorage to remember
// the first, shows the error as before, so a broken deploy cannot loop.
export const RELOAD_KEY = 'airl.chunkReload';
export const GUARD_MS = 30000;

export interface ChunkReloadWindow {
  __chunkReload?: boolean;
  sessionStorage: Pick<Storage, 'getItem' | 'setItem'>;
  location: Pick<Location, 'reload'>;
  addEventListener: (type: string, listener: (e: Event) => void) => void;
}

/** Pure: reload for a chunk error at `now` when the last such reload was at `last` (0 = never)? */
export const shouldReload = (last: number, now: number): boolean => !(last > 0 && now - last < GUARD_MS);

/** Handle one `vite:preloadError` event; returns whether it reloaded. */
export function onChunkError(e: Pick<Event, 'preventDefault'>, win: Pick<ChunkReloadWindow, 'sessionStorage' | 'location'>, now = Date.now()): boolean {
  let last: number;
  try { last = Number(win.sessionStorage.getItem(RELOAD_KEY)) || 0; } catch { return false; }
  if (!shouldReload(last, now)) return false;
  try { win.sessionStorage.setItem(RELOAD_KEY, String(now)); } catch { return false; }
  e.preventDefault();
  win.location.reload();
  return true;
}

export function installChunkReload(win: ChunkReloadWindow | null = typeof window !== 'undefined' ? (window as unknown as ChunkReloadWindow) : null): void {
  if (!win || win.__chunkReload) return;
  win.__chunkReload = true;
  win.addEventListener('vite:preloadError', (e) => onChunkError(e, win));
}
