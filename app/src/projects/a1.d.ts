import type { ReactElement, ReactNode } from 'react';

export declare function k(name: string): string;
export declare function Tagged(props: { tag: (el: HTMLDivElement | null) => void; children?: ReactNode }): ReactElement;
export declare function attrs(el: Element | null, a: Record<string, string>): void;
export declare function stop(fn: () => void): (e: { stopPropagation: () => void }) => void;
export declare function Btn(props: { primary?: boolean; ghost?: boolean; [key: string]: any }): ReactElement;
