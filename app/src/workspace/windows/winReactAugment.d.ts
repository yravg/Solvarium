declare module 'react' {
  export function useDeferredValue<T>(value: T): T;
  export function useReducer<S>(reducer: (state: S) => S, initialState: S): [S, () => void];
  export function useReducer<S, A>(reducer: (state: S, action: A) => S, initialState: S): [S, (action?: A) => void];
}
