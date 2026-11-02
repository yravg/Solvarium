// One chat turn as a token (docs/requirements/home-tab.prd.md HOM-014): agentSend opens it, Stop (agentStop, the same call on Home and
// Assist) ends it. A stopped turn's model call is aborted through `signal`, and anything the turn still produces is dropped, so no
// reply or proposal of a stopped turn reaches the thread.
//
// Contract
//   openTurn() -> { stopped: false, signal: AbortSignal | undefined, stop() }   signal is undefined where AbortController is missing
//   turn.stop() -> bool   true the first time (stopped set, signal aborted), false after
// Refusals: nothing throws.
export function openTurn() {
  const ac = typeof AbortController === 'function' ? new AbortController() : null;
  const t = { stopped: false, signal: ac ? ac.signal : undefined };
  t.stop = () => {
    if (t.stopped) return false;
    t.stopped = true;
    if (ac) ac.abort();
    return true;
  };
  return t;
}
