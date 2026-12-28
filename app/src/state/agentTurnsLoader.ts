// Loads the send / analysis / decide turns of the agent chat (agentChatTurns.js) on first use and forwards the mixin methods to them.
export type AgentTurnsMap = Record<string, (this: any, ...args: any[]) => any>;

let T: AgentTurnsMap | null = null;
let P: Promise<AgentTurnsMap> | null = null;

export const loadTurns = (): Promise<AgentTurnsMap> =>
  P || (P = import('./agentChatTurns.ts').then(m => (T = m.agentChatTurns as AgentTurnsMap)));

export const fwd = (n: string) =>
  function (this: any, ...a: any[]): any {
    return T ? T[n].apply(this, a) : loadTurns().then(() => T![n].apply(this, a));
  };
