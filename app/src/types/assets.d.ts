declare module '*.css';
declare module '*.svg' {
  const src: string;
  export default src;
}
declare module 'react' {
  export function useReducer<S>(reducer: (state: S) => S, initialState: S): [S, () => void];
  export function useReducer<S, A>(reducer: (state: S, action: A) => S, initialState: S): [S, Dispatch<A>];
  export function useId(): string;
  export interface MouseEvent<T = HTMLElement> {
    shiftKey?: boolean;
    ctrlKey?: boolean;
    metaKey?: boolean;
    altKey?: boolean;
  }
}
