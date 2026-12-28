import React from 'react';
import { tr } from '../../i18n/index.js';
import { G as RawG } from './glyphs.jsx';

const G = RawG as (props: { n: string; s?: number; style?: React.CSSProperties; cls?: string }) => React.ReactElement | null;

export type DesktopOs = 'mac' | 'win' | 'linux' | null;

interface TauriWindowHandle {
  minimize: () => unknown;
  toggleMaximize: () => unknown;
  close: () => unknown;
}

interface TauriGlobal {
  window: {
    getCurrentWindow: () => TauriWindowHandle;
  };
}

const tauri = (): TauriGlobal | null =>
  typeof window === 'undefined' ? null : ((window as unknown as { __TAURI__?: TauriGlobal }).__TAURI__ ?? null);

export const desktopOs = (): DesktopOs => {
  if (!tauri()) return null;
  const p = navigator.platform || '';
  return /Mac/.test(p) ? 'mac' : /Win/.test(p) ? 'win' : 'linux';
};

if (typeof document !== 'undefined') {
  const os = desktopOs();
  if (os) document.documentElement.dataset.os = os;
}

export default function WinControls(): React.ReactElement | null {
  if (desktopOs() !== 'win') return null;
  const win = (): TauriWindowHandle => tauri()!.window.getCurrentWindow();
  const btn = (id: string, label: string, icon: string, run: () => unknown, cls = ''): React.ReactElement => (
    <button
      type="button"
      className={'wc ' + cls}
      data-testid={'wc-' + id}
      title={label}
      aria-label={label}
      onClick={run}
    >
      <G n={icon} s={14} />
    </button>
  );
  return (
    <div className="wcs" role="group" aria-label={tr('ws.win.controls')}>
      {btn('min', tr('ws.win.minimise'), 'minus', () => win().minimize())}
      {btn('max', tr('ws.win.maximise'), 'max', () => win().toggleMaximize())}
      {btn('close', tr('ws.win.close'), 'x', () => win().close(), 'x')}
    </div>
  );
}
