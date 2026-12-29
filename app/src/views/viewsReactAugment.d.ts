declare module 'react' {
  export function useInsertionEffect(effect: () => void | (() => void), deps?: ReadonlyArray<unknown>): void;
}

interface NodeListOf<TNode extends Node> {
  [Symbol.iterator](): IterableIterator<TNode>;
}
