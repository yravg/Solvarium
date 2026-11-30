// The context menu is drawn only after a right-click or a menu open, so its chunk (ContextMenu + the command table) loads then, not at start.
import React from 'react';
const Menu = React.lazy(() => import('./ContextMenu.jsx'));
export default function ContextMenu(props) { return <React.Suspense fallback={null}><Menu {...props} /></React.Suspense>; }
