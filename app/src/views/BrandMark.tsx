// Solvarium mark (docs/brand/solvarium-brand.html): three staggered Gantt bars, a link, one result node.
// Display only: the app id, storage keys and file names keep their old names (docs/brand/README-rebrand.md).
import type { KeyboardEvent, MouseEvent, ReactElement } from 'react';

export interface BrandMarkProps {
  size?: number;
  id?: string;
}

export function BrandMark({ size = 28, id = 'sv-g' }: BrandMarkProps): ReactElement {
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Solvarium" data-testid="brand-mark">
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0ea5a4" /><stop offset="1" stopColor="#171717" /></linearGradient></defs>
      <rect width="64" height="64" rx="15" fill={`url(#${id})`} />
      <rect x="11" y="15" width="22" height="7" rx="3.5" fill="#fff" opacity=".95" />
      <rect x="19" y="28.5" width="22" height="7" rx="3.5" fill="#fff" opacity=".8" />
      <rect x="27" y="42" width="22" height="7" rx="3.5" fill="#fff" opacity=".65" />
      <path d="M33 18.5h6a4 4 0 0 1 4 4v2M41 32h6a4 4 0 0 1 4 4v2" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="51" cy="44" r="4" fill="#fff" />
    </svg>
  );
}

export interface BrandLogoProps {
  id?: string;
  onOpen?: (e: MouseEvent<HTMLDivElement> | KeyboardEvent<HTMLDivElement>) => void;
}

export function BrandLogo({ id, onOpen }: BrandLogoProps): ReactElement {
  const act = typeof onOpen === 'function';
  const key = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (onOpen) onOpen(e);
    }
  };
  return (
    <div className={'logo' + (act ? ' act' : '')} data-testid="brand-logo" title="Solvarium · Scheduling & Planning Intelligence"
      onClick={act ? onOpen : undefined} onKeyDown={act ? key : undefined} role={act ? 'button' : undefined} tabIndex={act ? 0 : undefined}>
      <BrandMark size={28} id={id} /><span className="wordmark">Solvarium</span>
    </div>
  );
}
