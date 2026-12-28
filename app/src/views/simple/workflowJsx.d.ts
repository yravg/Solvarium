declare module 'react' {
  export type ReactNode =
    | string
    | number
    | boolean
    | null
    | undefined
    | ReactElement
    | ReadonlyArray<ReactNode>;
  export interface ReactElement {
    type: unknown;
    props: Record<string, unknown>;
    key: string | number | null;
  }
  export interface ChangeEvent<T = HTMLElement> {
    target: T & { value: string; checked?: boolean };
  }
  export function useState<S>(initialState: S | (() => S)): [S, (next: S | ((prev: S) => S)) => void];
  export function useEffect(effect: () => void | (() => void), deps?: ReadonlyArray<unknown>): void;
  export function useMemo<T>(factory: () => T, deps: ReadonlyArray<unknown>): T;
  const ReactDefault: {
    Fragment: unknown;
    createElement: (...args: unknown[]) => ReactElement;
  };
  export default ReactDefault;
}

declare module 'react/jsx-runtime' {
  import type { ReactElement } from 'react';
  export function jsx(type: unknown, props: Record<string, unknown>, key?: string | number): ReactElement;
  export function jsxs(type: unknown, props: Record<string, unknown>, key?: string | number): ReactElement;
  export const Fragment: unknown;
}

declare namespace JSX {
  type Element = import('react').ReactElement;
  interface IntrinsicElements {
    [elemName: string]: Record<string, unknown>;
  }
}
