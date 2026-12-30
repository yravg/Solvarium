declare module '*.css';
declare module '*.css?inline' {
  const src: string;
  export default src;
}
declare module '*.js?raw' {
  const src: string;
  export default src;
}
declare module '*?raw' {
  const src: string;
  export default src;
}
declare module '*.svg' {
  const src: string;
  export default src;
}
declare module '@yravg/extensions/access/client' {
  export const DEFAULT_ROUTES: Record<string, string>;
  export function adminClient(opts: Record<string, any>): Record<string, any>;
}
declare module '@yravg/extensions/feedback/rules' {
  export const STATUSES: string[];
  export function summaryOf(input: any): any;
}
declare module '@yravg/extensions/ui/people-access' {
  import type { ReactElement } from 'react';
  export function makePeopleAccessPanel(react: unknown): (props: { adapter: unknown }) => ReactElement | null;
}
declare module '@yravg/extensions/ui/feedback-inbox' {
  import type { ReactElement } from 'react';
  export function makeFeedbackInbox(react: unknown): (props: { adapter: unknown }) => ReactElement | null;
}
declare module 'node:fs' {
  const fs: Record<string, any>;
  export default fs;
}
declare module 'node:path' {
  const path: Record<string, any>;
  export default path;
}
declare module 'node:url' {
  export function fileURLToPath(url: string | URL): string;
}
declare module 'react' {
  export function useReducer<S>(reducer: (state: S) => S, initialState: S): [S, () => void];
  export function useReducer<S, A>(reducer: (state: S, action: A) => S, initialState: S): [S, Dispatch<A>];
  export function useId(): string;
  export function useDeferredValue<T>(value: T): T;
  export interface MouseEvent<T = HTMLElement> {
    clientX?: number;
    clientY?: number;
    shiftKey?: boolean;
    ctrlKey?: boolean;
    metaKey?: boolean;
    altKey?: boolean;
  }
  export interface KeyboardEvent<T = HTMLElement> {
    altKey?: boolean;
  }
}
