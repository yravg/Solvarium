declare module 'react' {
  export type SetStateAction<S> = S | ((prevState: S) => S);
  export type Dispatch<A> = (value: A) => void;
  export interface MouseEvent<T = HTMLElement> {
    clientX?: number;
    clientY?: number;
  }
  export interface DragEvent<T = Element> extends MouseEvent<T> {
    dataTransfer: DataTransfer;
  }
  export interface PointerEvent<T = Element> extends MouseEvent<T> {
    clientX: number;
    clientY: number;
    pointerId: number;
    pointerType: string;
  }
  export interface TransitionEvent<T = Element> extends SyntheticEvent<T> {
    propertyName: string;
    elapsedTime: number;
    pseudoElement: string;
  }
  export interface HTMLAttributes<T = HTMLElement> {
    id?: string;
    className?: string;
    style?: CSSProperties;
    title?: string;
    role?: string;
    tabIndex?: number;
    draggable?: boolean;
    hidden?: boolean;
    dir?: string;
    lang?: string;
    children?: ReactNode;
    onClick?: (event: MouseEvent<T>) => void;
    onDoubleClick?: (event: MouseEvent<T>) => void;
    onMouseDown?: (event: MouseEvent<T>) => void;
    onMouseUp?: (event: MouseEvent<T>) => void;
    onMouseEnter?: (event: MouseEvent<T>) => void;
    onMouseLeave?: (event: MouseEvent<T>) => void;
    onPointerDown?: (event: PointerEvent<T>) => void;
    onPointerMove?: (event: PointerEvent<T>) => void;
    onPointerUp?: (event: PointerEvent<T>) => void;
    onPointerCancel?: (event: PointerEvent<T>) => void;
    onPointerEnter?: (event: PointerEvent<T>) => void;
    onPointerLeave?: (event: PointerEvent<T>) => void;
    onKeyDown?: (event: KeyboardEvent<T>) => void;
    onKeyUp?: (event: KeyboardEvent<T>) => void;
    onFocus?: (event: FocusEvent<T>) => void;
    onBlur?: (event: FocusEvent<T>) => void;
    onChange?: (event: ChangeEvent<T>) => void;
    onInput?: (event: FormEvent<T>) => void;
    onSubmit?: (event: FormEvent<T>) => void;
    onDragStart?: (event: DragEvent<T>) => void;
    onDragOver?: (event: DragEvent<T>) => void;
    onDrop?: (event: DragEvent<T>) => void;
    onTransitionEnd?: (event: TransitionEvent<T>) => void;
    onErrorCapture?: (event: SyntheticEvent<T>) => void;
    [prop: string]: unknown;
  }
  export interface ButtonHTMLAttributes<T = HTMLButtonElement> extends HTMLAttributes<T> {
    type?: 'button' | 'submit' | 'reset';
    disabled?: boolean;
    name?: string;
    value?: string | ReadonlyArray<string> | number;
    form?: string;
  }
  type ElementForTag<T> =
    T extends keyof HTMLElementTagNameMap ? HTMLElementTagNameMap[T] : HTMLElement;
  export type ComponentPropsWithRef<T extends string> = (
    T extends 'button' ? ButtonHTMLAttributes<HTMLButtonElement> : HTMLAttributes<ElementForTag<T>>
  ) & {
    ref?: Ref<ElementForTag<T>>;
  };
  export interface ProviderProps<T> {
    value: T;
    children?: ReactNode;
  }
  export interface Context<T> {
    Provider: (props: ProviderProps<T>) => ReactElement | null;
    displayName?: string;
  }
  export function createContext<T = any>(defaultValue: T): Context<T extends null | undefined ? any : T>;
  export function useContext<T>(context: Context<T>): T;
  export function isValidElement(object: unknown): object is ReactElement;
  export function createRef<T = any>(): { current: T | null };
  export class Component<P = Record<string, any>, S = Record<string, any>> {
    props: Readonly<P>;
    state: S;
    constructor(props: P);
    setState(
      state: ((prevState: Readonly<S>, props: Readonly<P>) => Partial<S> | S | null) | Partial<S> | S | null,
      callback?: () => void
    ): void;
    forceUpdate(callback?: () => void): void;
    render(): ReactNode;
    componentDidMount?(): void;
    componentDidUpdate?(prevProps: Readonly<P>, prevState: Readonly<S>): void;
    componentWillUnmount?(): void;
  }
}

declare module 'react-dom' {
  export function flushSync<R>(fn: () => R): R;
}

declare module 'react-dom/client' {
  import type { ReactNode } from 'react';
  export interface Root {
    render(children: ReactNode): void;
    unmount(): void;
  }
  export function createRoot(container: Element | DocumentFragment): Root;
}

declare namespace JSX {
  interface IntrinsicElements {
    button: import('react').ButtonHTMLAttributes<HTMLButtonElement> & { ref?: import('react').Ref<HTMLButtonElement> };
    span: import('react').HTMLAttributes<HTMLSpanElement> & { ref?: import('react').Ref<HTMLSpanElement> };
    div: import('react').HTMLAttributes<HTMLDivElement> & { ref?: import('react').Ref<HTMLDivElement> };
    style: import('react').HTMLAttributes<HTMLStyleElement> & { href?: string; precedence?: string };
  }
}
