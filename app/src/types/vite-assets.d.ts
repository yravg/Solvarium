declare module '*.md?raw' {
  const content: string;
  export default content;
}

declare module '*.xer?raw' {
  const content: string;
  export default content;
}

declare module '*.svg' {
  const url: string;
  export default url;
}

declare module '*.css';

interface ImportMetaGlobOptions {
  eager?: boolean;
  import?: string;
  query?: string | Record<string, string | number | boolean | undefined>;
}

interface ImportMeta {
  readonly env?: Record<string, string | boolean | undefined>;
  glob<T = unknown>(pattern: string | string[], options?: ImportMetaGlobOptions): Record<string, T>;
}

interface Window {
  __TAURI__?: unknown;
}

declare module 'react' {
  export function useReducer<S>(reducer: (state: S) => S, initialState: S): [S, () => void];
  export function useReducer<S, A>(reducer: (state: S, action: A) => S, initialState: S): [S, (action: A) => void];
  export function cloneElement(
    element: ReactElement,
    props?: Record<string, unknown>,
    ...children: ReactNode[]
  ): ReactElement;
  export interface HTMLAttributes<T = HTMLElement> {
    onKeyDownCapture?: (event: KeyboardEvent<T>) => void;
  }
}
