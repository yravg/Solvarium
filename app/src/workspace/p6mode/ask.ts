// P6 Mode prompts (PM-022, M7): an action asks through the shared Confirm that the P6 bar hosts.

export type P6AskHandler = (action: string, then: () => void) => void;

let asker: P6AskHandler | null = null;

export const bindAsk = (fn: P6AskHandler | null): void => {
  asker = typeof fn === 'function' ? fn : null;
};

export function ask(action: string, then: () => void): boolean {
  if (!asker) return false;
  asker(action, then);
  return true;
}
