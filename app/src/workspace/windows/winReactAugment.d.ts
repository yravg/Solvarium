interface NodeList {
  [Symbol.iterator](): IterableIterator<Node>;
}
interface NodeListOf<TNode extends Node> {
  [Symbol.iterator](): IterableIterator<TNode>;
}

declare module 'react' {
  export function useDeferredValue<T>(value: T): T;
  export function useReducer<S>(reducer: (state: S) => S, initialState: S): [S, () => void];
  export function useReducer<S, A>(reducer: (state: S, action: A) => S, initialState: S): [S, (action?: A) => void];
  export function forwardRef<T = unknown, P = any>(
    render: (props: P, ref: any) => any,
  ): (props: P & { ref?: any }) => any;
}

declare module 'three' {
  const THREE: any;
  export = THREE;
}

declare module 'three/addons/controls/OrbitControls.js' {
  export const OrbitControls: any;
}
