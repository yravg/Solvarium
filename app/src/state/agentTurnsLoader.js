// Loads the send / analysis / decide turns of the agent chat (agentChatTurns.js) on first use and forwards the mixin methods to them.
let T = null, P = null;
export const loadTurns = () => P || (P = import('./agentChatTurns.js').then(m => (T = m.agentChatTurns)));
export const fwd = (n) => function (...a) { return T ? T[n].apply(this, a) : loadTurns().then(() => T[n].apply(this, a)); };
