// Window frame of the desktop app. Windows has no native title bar (src/main.rs): the title row is the frame and these are its caption buttons.
// macOS keeps its traffic lights over the row, Linux keeps the frame of its window manager. In a browser this draws nothing.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { G } from './glyphs.jsx';

const tauri = () => (typeof window === 'undefined' ? null : window.__TAURI__);
export const desktopOs = () => { if (!tauri()) return null; const p = navigator.platform || ''; return /Mac/.test(p) ? 'mac' : /Win/.test(p) ? 'win' : 'linux'; };
if (typeof document !== 'undefined' && desktopOs()) document.documentElement.dataset.os = desktopOs();

export default function WinControls() {
  if (desktopOs() !== 'win') return null;
  const win = () => tauri().window.getCurrentWindow();
  const btn = (id, label, icon, run, cls = '') => <button type="button" className={'wc ' + cls} data-testid={'wc-' + id} title={label} aria-label={label} onClick={run}><G n={icon} s={14} /></button>;
  return (
    <div className="wcs" role="group" aria-label={tr('ws.win.controls')}>
      {btn('min', tr('ws.win.minimise'), 'minus', () => win().minimize())}
      {btn('max', tr('ws.win.maximise'), 'max', () => win().toggleMaximize())}
      {btn('close', tr('ws.win.close'), 'x', () => win().close(), 'x')}
    </div>
  );
}
