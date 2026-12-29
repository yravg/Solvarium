declare module 'react' {
  export function useInsertionEffect(effect: () => void | (() => void), deps?: ReadonlyArray<unknown>): void;
}
