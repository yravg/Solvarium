declare module 'react' {
  export interface SyntheticEvent<T = Element> {
    target: EventTarget & T;
    currentTarget: EventTarget & T;
    preventDefault(): void;
    stopPropagation(): void;
    defaultPrevented: boolean;
  }
  export interface FormEvent<T = HTMLElement> extends SyntheticEvent<T> {}
  export interface MouseEvent<T = HTMLElement> extends SyntheticEvent<T> {
    button: number;
    ctrlKey: boolean;
    metaKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
  }
  export interface KeyboardEvent<T = HTMLElement> extends SyntheticEvent<T> {
    key: string;
    code: string;
    ctrlKey: boolean;
    metaKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
  }
  export interface FocusEvent<T = HTMLElement> extends SyntheticEvent<T> {
    relatedTarget: EventTarget | null;
  }
  export interface MutableRefObject<T> {
    current: T;
  }
  export interface RefObject<T> {
    readonly current: T | null;
  }
  export type Ref<T> = RefObject<T> | MutableRefObject<T> | ((instance: T | null) => void) | null;
  export type CSSProperties = Record<string, string | number | undefined>;
  export function useLayoutEffect(effect: () => void | (() => void), deps?: ReadonlyArray<unknown>): void;
  export function useCallback<T extends (...args: never[]) => unknown>(callback: T, deps: ReadonlyArray<unknown>): T;
  export function useRef<T>(initialValue: T): MutableRefObject<T>;
  export function useRef<T>(initialValue: T | null): RefObject<T>;
  export function useRef<T = undefined>(): MutableRefObject<T | undefined>;
  export function useSyncExternalStore<Snapshot>(
    subscribe: (onStoreChange: () => void) => () => void,
    getSnapshot: () => Snapshot,
    getServerSnapshot?: () => Snapshot,
  ): Snapshot;
}

declare module 'react-dom' {
  import type { ReactElement, ReactNode } from 'react';
  export function createPortal(children: ReactNode, container: Element | DocumentFragment, key?: string | null): ReactElement;
}

declare namespace React {
  type ReactNode = import('react').ReactNode;
  type ReactElement = import('react').ReactElement;
  type FormEvent<T = HTMLElement> = import('react').FormEvent<T>;
  type ChangeEvent<T = HTMLElement> = import('react').ChangeEvent<T>;
  type MouseEvent<T = HTMLElement> = import('react').MouseEvent<T>;
  type KeyboardEvent<T = HTMLElement> = import('react').KeyboardEvent<T>;
  type FocusEvent<T = HTMLElement> = import('react').FocusEvent<T>;
  type CSSProperties = import('react').CSSProperties;
  type Ref<T> = import('react').Ref<T>;
}
