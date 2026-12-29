declare namespace React {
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
  export interface SyntheticEvent<T = HTMLElement> {
    preventDefault(): void;
    stopPropagation(): void;
    target: T & { value: string; checked?: boolean };
    currentTarget: T;
    nativeEvent?: Event;
  }
  export interface ChangeEvent<T = HTMLElement> extends SyntheticEvent<T> {}
  export interface FormEvent<T = HTMLElement> extends SyntheticEvent<T> {}
  export interface KeyboardEvent<T = HTMLElement> extends SyntheticEvent<T> {
    key: string;
    shiftKey?: boolean;
    ctrlKey?: boolean;
    metaKey?: boolean;
  }
  export interface MouseEvent<T = HTMLElement> extends SyntheticEvent<T> {
    button?: number;
    clientX?: number;
    clientY?: number;
  }
  export interface MutableRefObject<T> {
    current: T;
  }
}

declare module 'react' {
  export type ReactNode = React.ReactNode;
  export type ReactElement = React.ReactElement;
  export type SyntheticEvent<T = HTMLElement> = React.SyntheticEvent<T>;
  export type ChangeEvent<T = HTMLElement> = React.ChangeEvent<T>;
  export type FormEvent<T = HTMLElement> = React.FormEvent<T>;
  export type KeyboardEvent<T = HTMLElement> = React.KeyboardEvent<T>;
  export type MouseEvent<T = HTMLElement> = React.MouseEvent<T>;
  export type MutableRefObject<T> = React.MutableRefObject<T>;
  export type ComponentType<P = any> = (props: P) => ReactElement | null;
  export function Fragment(props: { children?: ReactNode; key?: string | number | null }): ReactElement | null;
  export function useState<S>(initialState: S | (() => S)): [S, (next: S | ((prev: S) => S)) => void];
  export function useState<S = undefined>(): [S | undefined, (next: S | undefined | ((prev: S | undefined) => S | undefined)) => void];
  export function useReducer<S, A = any>(reducer: (state: S, action: A) => S, initialState: S): [S, (action?: A) => void];
  export function useEffect(effect: () => void | (() => void), deps?: ReadonlyArray<unknown>): void;
  export function useLayoutEffect(effect: () => void | (() => void), deps?: ReadonlyArray<unknown>): void;
  export function useMemo<T>(factory: () => T, deps: ReadonlyArray<unknown>): T;
  export function useCallback<T extends (...args: any[]) => any>(callback: T, deps: ReadonlyArray<unknown>): T;
  export function useRef<T>(initialValue: T): MutableRefObject<T>;
  export function useRef<T = undefined>(): MutableRefObject<T | undefined>;
  export function useImperativeHandle<T>(ref: Ref<T> | undefined, createHandle: () => T, deps?: ReadonlyArray<unknown>): void;
  export function Suspense(props: { fallback?: ReactNode; children?: ReactNode }): ReactElement | null;
  export function lazy<T extends (props: any) => ReactElement | null>(
    factory: () => Promise<{ default: T }>,
  ): T;
  const ReactDefault: {
    Fragment: typeof Fragment;
    Suspense: typeof Suspense;
    lazy: typeof lazy;
    useState: typeof useState;
    useReducer: typeof useReducer;
    useEffect: typeof useEffect;
    useLayoutEffect: typeof useLayoutEffect;
    useMemo: typeof useMemo;
    useCallback: typeof useCallback;
    useRef: typeof useRef;
    useSyncExternalStore: typeof import('react').useSyncExternalStore;
    createContext: typeof import('react').createContext;
    useContext: typeof import('react').useContext;
    createElement: (...args: unknown[]) => ReactElement;
  };
  export default ReactDefault;
}

declare module 'react/jsx-runtime' {
  import type { ReactElement } from 'react';
  export function jsx(type: unknown, props: Record<string, unknown>, key?: string | number): ReactElement;
  export function jsxs(type: unknown, props: Record<string, unknown>, key?: string | number): ReactElement;
  export function Fragment(props: { children?: React.ReactNode; key?: string | number | null }): ReactElement | null;
}

declare namespace JSX {
  type Element = React.ReactElement;
  interface IntrinsicAttributes {
    key?: string | number | null;
  }
  interface IntrinsicElements {
    [elemName: string]: {
      onChange?: (e: any) => void;
      onClick?: (e: any) => void;
      onKeyDown?: (e: any) => void;
      onKeyUp?: (e: any) => void;
      onSubmit?: (e: any) => void;
      onInput?: (e: any) => void;
      onSelect?: (e: any) => void;
      onMouseDown?: (e: any) => void;
      onPointerDown?: (e: any) => void;
      onFocus?: (e: any) => void;
      onBlur?: (e: any) => void;
      [prop: string]: unknown;
    };
  }
}
