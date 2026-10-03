// Small stroke glyphs of the shell panels (rail slots, panel chrome). No emoji, no icon font. <G n="plan" s={16} />
import React from 'react';

const P = {
  nav: <path d="M3 3.5h3.5M4.5 3.5V12.5M4.5 7.5h7M4.5 12.5h7" />,
  plan: <path d="M2 4h6M5 8h8M3 12h7" />,
  resources: <><circle cx="8" cy="5.4" r="2.3" /><path d="M3.5 13c.5-3 2.2-4.2 4.5-4.2s4 1.2 4.5 4.2" /></>,
  cost: <><circle cx="8" cy="8" r="5.5" /><path d="M6 8h4M8 5.6v4.8" /></>,
  risk: <path d="M8 2.5l6 10.5H2zM8 7v3M8 11.6v.1" />,
  control: <path d="M2.5 11.5a5.5 5.5 0 0111 0M8 11.5l2.6-3.6" />,
  compare: <path d="M3 5h7M8 3l2 2-2 2M13 11H6M8 9l-2 2 2 2" />,
  exchange: <path d="M5 13V3M2.5 5.5L5 3l2.5 2.5M11 3v10M8.5 10.5L11 13l2.5-2.5" />,
  automation: <path d="M9 2L4 9h4l-1 5 5-7H8z" />,
  workspace: <><rect x="2" y="3" width="12" height="10" rx="1.5" /><path d="M6 3v10" /></>,
  help: <><circle cx="8" cy="8" r="6" /><path d="M6.2 6.3a1.9 1.9 0 113 1.5c-.8.5-1.2.9-1.2 1.8M8 11.6v.1" /></>,
  bell: <path d="M4 11V7.5a4 4 0 018 0V11l1 1.5H3zM6.5 14a1.6 1.6 0 003 0" />,
  left: <path d="M10 3.5L5.5 8l4.5 4.5" />,
  right: <path d="M6 3.5L10.5 8 6 12.5" />,
  up: <path d="M3.5 10L8 5.5l4.5 4.5" />,
  down: <path d="M3.5 6L8 10.5 12.5 6" />,
  close: <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />,
  plus: <path d="M8 3.5v9M3.5 8h9" />,
  expand: <><rect x="2.5" y="2.5" width="11" height="11" rx="1.5" /><path d="M5.5 8h5M8 5.5v5" /></>,
  collapse: <><rect x="2.5" y="2.5" width="11" height="11" rx="1.5" /><path d="M5.5 8h5" /></>,
  float: <><rect x="2" y="5" width="9" height="8" rx="1.5" /><path d="M5 5V3h9v8h-3" /></>,
  pin: <path d="M9.5 2.5l4 4-2 .8-2.2 2.2.3 3-1.1 1.1-2.6-2.6-3.4 3.4M6.7 6.1l3.2-3.2" />,
  max: <rect x="3" y="3" width="10" height="10" rx="1.5" />,
  restore: <><rect x="2.5" y="5.5" width="8" height="8" rx="1.2" /><path d="M5.5 5.5V3h8v8h-3" /></>,
  filter: <path d="M2.5 3.5h11L9.5 8.5V13l-3-1.5V8.5z" />,
  search: <><circle cx="7" cy="7" r="4.2" /><path d="M10.2 10.2L13.5 13.5" /></>,
  check: <path d="M3.5 8.5l3 3 6-7" />,
  rows: <path d="M2.5 4h11M2.5 8h11M2.5 12h11" />,
  dens: <path d="M2.5 3.5h11M2.5 6.5h11M2.5 9.5h11M2.5 12.5h11" />,
  moon: <path d="M12.5 9.5A5.5 5.5 0 016.5 3.5a5.5 5.5 0 106 6z" />,
  trash: <path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" />,
};

export function G({ n, s = 16, style }) {
  return (
    <svg width={s} height={s} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style}>
      {P[n] || P.rows}
    </svg>
  );
}
