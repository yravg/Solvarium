import React from 'react';
import { tr } from '../../../i18n/index.js';

export default function ForensicsNav({ go, current }: { go: (tab: string, sub: string) => void; current: string }) {
  return <nav className="fx-nav">
    {Object.entries({ tia: 'TIA', windows: tr('forensics.update_windows_2'), eot: tr('forensics.contract_eot_register') }).map(([key, title]) =>
      <button type="button" className="btn sm" key={key} data-testid={'fx-nav-' + key}
        aria-current={key === current ? 'page' : undefined} disabled={key === current}
        onClick={() => go('forensics', key)}>{title}</button>)}
  </nav>;
}
