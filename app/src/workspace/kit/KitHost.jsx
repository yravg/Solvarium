// The quick-access kit, mounted once by the window host: the key dispatcher, the global tooltip, the context-menu host, the drop layer and the overlays that open
// on demand (palette, go to, find). The heavier parts (palette, quick bar, mini toolbar) are lazy chunks, loaded the first time they show.
import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import './kit.css';
import { useKitKeys } from './useKitKeys.js';
import TipHost from './TipHost.jsx';
import ContextHost from './ContextHost.jsx';
import WithStrings from './WithStrings.jsx';
import { kitOn } from '../logic/kitBus.js';
import { registerKitContext } from './contextItems.js';
import { registerViewSection } from '../logic/viewMenu.js';
import { getHotkeys, formatCombo, detectPlatform } from '../logic/hotkeys.js';

const Overlays = lazy(() => import('./Overlays.jsx').then(m => ({ default: m.Palette })));
const GoTo = lazy(() => import('./Overlays.jsx').then(m => ({ default: m.GoTo })));
const FindBar = lazy(() => import('./Overlays.jsx').then(m => ({ default: m.FindBar })));
const QuickBar = lazy(() => import('./Quick.jsx').then(m => ({ default: m.QuickBar })));
const DropLayer = lazy(() => import('./DropLayer.jsx'));
const MiniToolbar = lazy(() => import('./Quick.jsx').then(m => ({ default: m.MiniToolbar })));

// The View menu entry of the kit (no edit of the W1 menu): the palette, the hotkey sheet and the two quick-access screens.
registerViewSection({ id: 'w3-quick', order: 36, title: ({ t }) => t('ws.kit.menu'), items: ({ app, t }) => {
  const k = getHotkeys().keyOf('view.palette');
  return [
    { key: 'w3-palette', label: t('ws.cmd.view_palette'), hint: k ? formatCombo(k, detectPlatform()) : '', onClick: () => app.wsApi().palette.open() },
    { key: 'w3-hotkeys', label: t('ws.cmd.view_hotkeys'), onClick: () => app.wsOpen('F28') },
    { key: 'w3-u06', label: app.wsFeatureName('U06'), onClick: () => app.wsOpen('U06') },
    { key: 'w3-u07', label: app.wsFeatureName('U07'), onClick: () => app.wsOpen('U07') },
  ];
} });

class Quiet extends React.Component { constructor(p) { super(p); this.state = { bad: false }; } static getDerivedStateFromError() { return { bad: true }; } render() { return this.state.bad ? null : this.props.children; } }

export default function KitHost({ app, v }) {
  const vRef = useRef(v); vRef.current = v;
  const [o, setO] = useState({ palette: null, goto: false, find: false });
  registerKitContext();
  useKitKeys(app, vRef, { openContextAtFocus: () => (app._kitCtxAtFocus ? app._kitCtxAtFocus() : false) });
  useEffect(() => {
    const offs = [
      kitOn('palette', (m) => { setO(s => ({ ...s, palette: { q: (m && m.q) || '' } })); }),
      kitOn('goto', () => setO(s => ({ ...s, goto: true }))),
      kitOn('find', () => setO(s => ({ ...s, find: true }))),
    ];
    return () => offs.forEach(f => f());
  }, []);
  const close = (k) => () => setO(s => ({ ...s, [k]: k === 'palette' ? null : false }));
  return (
    <>
      <TipHost app={app} />
      <ContextHost app={app} vRef={vRef} />
      <Quiet><Suspense fallback={null}><WithStrings>
        <DropLayer app={app} />
        {o.palette ? <Overlays app={app} v={v} initial={o.palette.q} onClose={close('palette')} /> : null}
        {o.goto ? <GoTo app={app} onClose={close('goto')} /> : null}
        {o.find ? <FindBar app={app} onClose={close('find')} /> : null}
        {app.state.ready ? <MiniToolbar app={app} v={v} /> : null}
      </WithStrings></Suspense></Quiet>
    </>
  );
}

/** The breadcrumb bar slot: WindowHost renders it above the main view (lazy chunk, silent if it cannot load). */
export function QuickBarSlot({ app, v }) {
  return <Quiet><Suspense fallback={null}><WithStrings><QuickBar app={app} v={v} /></WithStrings></Suspense></Quiet>;
}
