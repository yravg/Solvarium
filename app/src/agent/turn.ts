// One chat turn as a token (docs/requirements/home-tab.prd.md HOM-014): agentSend opens it, Stop (agentStop, the same call on Home and
// Assist) ends it. A stopped turn's model call is aborted through `signal`, and anything the turn still produces is dropped, so no
// reply or proposal of a stopped turn reaches the thread.
//
// Contract
//   openTurn() -> { stopped: false, signal: AbortSignal | undefined, stop() }   signal is undefined where AbortController is missing
//   turn.stop() -> bool   true the first time (stopped set, signal aborted), false after
//   turnRefs(refs, live) -> { text, take }   the chat references of a turn (workspace/logic/chatRefs.js, re-exported for agentSend)
// Refusals: nothing throws.
export { turnRefs } from '../workspace/logic/chatRefs.js';

export interface ChatTurnToken {
  stopped: boolean;
  signal: AbortSignal | undefined;
  stop: () => boolean;
}

export function openTurn(): ChatTurnToken {
  const ac = typeof AbortController === 'function' ? new AbortController() : null;
  const t: ChatTurnToken = {
    stopped: false,
    signal: ac ? ac.signal : undefined,
    stop: () => {
      if (t.stopped) return false;
      t.stopped = true;
      if (ac) ac.abort();
      return true;
    },
  };
  return t;
}
