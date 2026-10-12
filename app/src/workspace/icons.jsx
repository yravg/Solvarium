// Small stroke icons for the workspace chrome (no emoji, no icon font). <Icon n="dock" s={14} />
import React from 'react';

const P = {
  grid: <><rect x="2" y="2" width="5" height="5" rx="1" /><rect x="9" y="2" width="5" height="5" rx="1" /><rect x="2" y="9" width="5" height="5" rx="1" /><rect x="9" y="9" width="5" height="5" rx="1" /></>,
  dock: <><rect x="2" y="3" width="12" height="10" rx="1.5" /><path d="M10 3v10" /></>,
  float: <><rect x="2" y="5" width="9" height="8" rx="1.5" /><path d="M5 5V3h9v8h-3" /></>,
  max: <rect x="3" y="3" width="10" height="10" rx="1.5" />,
  restore: <><rect x="2.5" y="5.5" width="8" height="8" rx="1.2" /><path d="M5.5 5.5V3h8v8h-3" /></>,
  min: <path d="M4 11h8" />,
  close: <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />,
  star: <path d="M8 2.2l1.75 3.6 3.95.55-2.86 2.78.68 3.94L8 11.2l-3.52 1.87.68-3.94L2.3 6.35l3.95-.55z" />,
  left: <path d="M10 3.5L5.5 8l4.5 4.5" />,
  right: <path d="M6 3.5L10.5 8 6 12.5" />,
  down: <path d="M3.5 6L8 10.5 12.5 6" />,
  tabs: <><rect x="2" y="5" width="12" height="8" rx="1.5" /><path d="M2 5V3.5h5V5" /></>,
  check: <path d="M3.5 8.5l3 3 6-7" />,
  windows: <><rect x="2" y="2.5" width="8" height="6" rx="1.2" /><rect x="6" y="7.5" width="8" height="6" rx="1.2" /></>,
  search: <><circle cx="7" cy="7" r="4.2" /><path d="M10.2 10.2L13.5 13.5" /></>,
  tour: <><path d="M1.5 6.5L8 3.5l6.5 3L8 9.5z" /><path d="M4.5 8v3.2c0 .8 1.6 1.8 3.5 1.8s3.5-1 3.5-1.8V8" /><path d="M14.5 6.8v4" /></>,
};

export function Icon({ n, s = 14, fill = false, style }) {
  return (
    <svg width={s} height={s} viewBox="0 0 16 16" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style}>
      {P[n] || P.grid}
    </svg>
  );
}
