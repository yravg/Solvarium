// Small parts of the Settings page, drawn as the CH07-CH14 boards draw them (docs/design/chat-shell-canvas/settings-ui.mjs, settings.css):
// 16 px stroke icons, cards of rows, a switch, a segmented control, pills and banners. Real controls: every one is a button, input or select.
import React from 'react';
import type { KeyboardEvent, ReactElement, ReactNode } from 'react';
import { markParts } from './model.ts';
import type { SettingsIconName } from './model.ts';

export interface IcProps {
  n: SettingsIconName;
  s?: number;
}

export interface MkProps {
  text: string;
  q?: string | null;
}

export interface CardProps {
  title?: ReactNode;
  desc?: ReactNode;
  right?: ReactNode;
  testid?: string;
  cls?: string;
  children?: ReactNode;
}

export interface RowProps {
  t: ReactNode;
  d?: ReactNode;
  srow?: string;
  testid?: string;
  children?: ReactNode;
}

export interface ToggleProps {
  on: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
  testid?: string;
}

export interface SegItem<T extends string = string> {
  value: T;
  label: ReactNode;
}

export interface SegProps<T extends string = string> {
  items: readonly SegItem<T>[];
  value: string;
  onChange: (value: T) => void;
  label: string;
  testid?: string;
}

export interface PillProps {
  tone?: string;
  children?: ReactNode;
  testid?: string;
}

export interface BannerProps {
  tone?: string;
  icon?: SettingsIconName;
  children?: ReactNode;
  testid?: string;
}

export interface PageHeadProps {
  title: ReactNode;
  desc?: ReactNode;
}

const P: Readonly<Record<SettingsIconName, string>> = {
  back: 'M10 3 5 8l5 5M5 8h8',
  search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10Zm3.5-1.5L14 14',
  chat: 'M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z',
  bot: 'M3 5.5h10v7H3zM8 5.5V3M6 9h.01M10 9h.01',
  key: 'M10.5 6.5a3 3 0 1 1-1-2.2M9.5 6.5 3 13l-.5 1h2l1-1V12h1v-1h1l1.5-1.5',
  flow: 'M8 2v4M3.5 10V8h9v2M8 6v2M2 10h3v3H2zM11 10h3v3h-3zM6.5 2h3v3h-3z',
  chart: 'M3 13V8M7 13V3M11 13V6M14 13H2',
  cpu: 'M5 5h6v6H5zM8 2v3M8 11v3M2 8h3M11 8h3',
  pulse: 'M1.5 8h3l2-4.5 3 9 2-4.5h3',
  sliders: 'M2 4h6M12 4h2M2 8h2M8 8h6M2 12h8M13 12h1M10 2.5v3M6 6.5v3M11 10.5v3',
  list: 'M3 4l1 1 2-2M3 9l1 1 2-2M8 4.5h5M8 9.5h5M3 13h.01M8 13.5h5',
  plug: 'M6 2v3M10 2v3M4.5 5h7v3a3.5 3.5 0 0 1-7 0zM8 11.5V14',
  users: 'M6 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM1.5 13.5c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4M11 3a2.3 2.3 0 0 1 0 4.5M12 9.8c1.5.4 2.5 1.6 2.5 3.7',
  card: 'M2 4.5h12v8H2zM2 7.5h12M4 10.5h3',
  refresh: 'M13 8a5 5 0 1 1-1.6-3.7M13 2.5v3h-3',
  chev: 'm4 6 4 4 4-4',
  check: 'm3.5 8.5 3 3 6-7',
  x: 'm4 4 8 8M12 4l-8 8',
  up: 'M8 13V3M4 7l4-4 4 4',
  down: 'M8 3v10M4 9l4 4 4-4',
  info: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12ZM8 7.5V11M8 5h.01',
  drive: 'M5.5 2.5h5l4 7-2.5 4h-8l-2.5-4zM5.5 2.5l4 7h5M9.5 9.5l-2 4',
  file: 'M4 2h5l3 3v9H4zM9 2v3h3',
  mcp: 'M3 8a5 5 0 0 1 10 0M5 8a3 3 0 0 1 6 0M8 8v5.5',
  globe: 'M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12ZM2 8h12M8 2c2 2 2 10 0 12M8 2c-2 2-2 10 0 12',
  folder: 'M2 4.5h4l1.5 1.5H14v7H2z',
  menu: 'M2.5 4.5h11M2.5 8h11M2.5 11.5h11',
};

export const Ic = ({ n, s = 16 }: IcProps): ReactElement => (
  <svg className="ni" width={s} height={s} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={P[n]} />
  </svg>
);

// The search word marked in a title or description.
export const Mk = ({ text, q }: MkProps): ReactElement => (
  <>
    {markParts(text, q).map(([s, m], i) => (m ? <mark key={i}>{s}</mark> : <React.Fragment key={i}>{s}</React.Fragment>))}
  </>
);

export function Card({ title, desc, right, testid, cls, children }: CardProps): ReactElement {
  return (
    <section className={'s-card' + (cls ? ' ' + cls : '')} data-testid={testid} aria-label={typeof title === 'string' ? title : undefined}>
      {title ? <div className="s-ch"><h2>{title}</h2><span className="s-sp" />{right}</div> : null}
      {desc ? <div className="s-cd">{desc}</div> : null}
      {children}
    </section>
  );
}

/** One row: title and description on the left, the control on the right. srow = the ROWS id the search scrolls to. */
export function Row({ t, d, srow, testid, children }: RowProps): ReactElement {
  return (
    <div className="s-r" data-srow={srow} data-testid={testid}>
      <div className="s-rt"><b>{t}</b>{d ? <span>{d}</span> : null}</div>
      {children ? <div className="s-rc">{children}</div> : null}
    </div>
  );
}

export const Toggle = ({ on, onChange, label, disabled, testid }: ToggleProps): ReactElement => (
  <button
    type="button"
    role="switch"
    aria-checked={on ? 'true' : 'false'}
    aria-label={label}
    disabled={disabled}
    data-testid={testid}
    className={'s-tg' + (on ? ' on' : '')}
    onClick={() => onChange(!on)}
  >
    <i />
  </button>
);

/** Segmented control: a radio group of buttons; arrow keys move between them. */
export function Seg<T extends string = string>({ items, value, onChange, label, testid }: SegProps<T>): ReactElement {
  const key = (e: KeyboardEvent<HTMLButtonElement>, i: number): void => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const nextIdx = (i + d + items.length) % items.length;
    const n = items[nextIdx];
    onChange(n.value);
    const parent = e.currentTarget.parentNode as HTMLElement | null;
    const b = parent?.children[nextIdx] as HTMLElement | undefined;
    if (b) b.focus();
  };
  return (
    <span className="s-sg" role="radiogroup" aria-label={label} data-testid={testid}>
      {items.map((x, i) => (
        <button
          key={x.value}
          type="button"
          role="radio"
          aria-checked={x.value === value ? 'true' : 'false'}
          tabIndex={x.value === value ? 0 : -1}
          className={x.value === value ? 'on' : ''}
          data-testid={testid ? testid + '-' + x.value : undefined}
          onKeyDown={(e) => key(e, i)}
          onClick={() => onChange(x.value)}
        >
          {x.label}
        </button>
      ))}
    </span>
  );
}

export const Pill = ({ tone, children, testid }: PillProps): ReactElement => (
  <span className={'s-pl' + (tone ? ' ' + tone : '')} data-testid={testid}>{children}</span>
);

export const Banner = ({ tone = 'info', icon = 'info', children, testid }: BannerProps): ReactElement => (
  <div className={'s-bn ' + tone} role={tone === 'bad' ? 'alert' : 'status'} data-testid={testid}>
    <Ic n={icon} s={14} />
    {children}
  </div>
);

/** A page header: title and the one-line description. */
export const PageHead = ({ title, desc }: PageHeadProps): ReactElement => (
  <>
    <h1 className="s-h">{title}</h1>
    <p className="s-d">{desc}</p>
  </>
);
