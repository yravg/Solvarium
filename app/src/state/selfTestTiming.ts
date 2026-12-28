// When the engine self-tests may run. They take about 850 ms on the main thread and only fill the Validation / Tests lists (state.tests, which
// show "running…" until then), so they must not compete with the first screen: a window or panel still showing its ".ws-loading" placeholder
// means the screen is not ready. The placeholders only appear once React has rendered (about 2-3 s in on the deep link, after the 4.5 MB entry
// has run), so a check at 600 ms (the old fixed delay) saw nothing to wait for: the first check is at 6 s, then every `poll` ms while a
// placeholder shows; after `max` ms they run regardless.
// Pure: the clock (`timer`) and the placeholder test (`busy`) are injected.
export interface SettledTimingOpts {
  busy?: () => boolean;
  timer?: (fn: () => void, ms: number) => unknown;
  first?: number;
  poll?: number;
  max?: number;
}

export function runWhenSettled(
  run: () => void,
  { busy = defaultBusy, timer = (fn, ms) => setTimeout(fn, ms), first = 6000, poll = 500, max = 20000 }: SettledTimingOpts = {},
): void {
  let elapsed = first;
  const check = (): void => {
    if (busy() && elapsed < max) { elapsed += poll; timer(check, poll); return; }
    run();
  };
  timer(check, first);
}

const defaultBusy = (): boolean => typeof document !== 'undefined' && !!document.querySelector('.ws-loading');
