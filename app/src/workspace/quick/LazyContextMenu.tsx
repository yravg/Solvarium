// The context menu is drawn only after a right-click or a menu open, so its chunk loads lazily.
import React from 'react';
const Menu = React.lazy(() => import('./ContextMenu.jsx')) as unknown as (props: LazyContextMenuProps) => React.ReactElement | null;

export interface LazyContextMenuProps {
  menu: any;
  onClose?: () => void;
  [k: string]: unknown;
}

export default function ContextMenu(props: LazyContextMenuProps) {
  return <React.Suspense fallback={null}><Menu {...props} /></React.Suspense>;
}
