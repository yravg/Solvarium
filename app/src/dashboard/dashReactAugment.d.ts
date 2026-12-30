declare module 'react' {
  export function useId(): string;
  export interface RefObject<T> {
    current: T | null;
  }
  export type ComponentType<P = any> = ((props: P) => ReactElement | null) | (new (props: P) => any);
  export interface PointerEvent<T = Element> {
    relatedTarget?: EventTarget | null;
    button?: number;
  }
  export interface KeyboardEvent<T = HTMLElement> {
    defaultPrevented?: boolean;
    altKey?: boolean;
  }
}

declare module '@yravg/extensions/charts' {
  export function legendRows(labels: string[], width: number, fontSize: number, maxRows?: number): Array<{ text: string; index: number; row: number; x: number }>;
  const _default: Record<string, any>;
  export default _default;
}

interface HTMLCollection {
  [Symbol.iterator](): IterableIterator<Element>;
}
