// The View menu entries of the shell panels (SP-UX-03/04/05/10/11): one registered section, no edit of the W1 menu.
import { registerViewSection } from '../logic/viewMenu.js';
import { getPanels } from '../logic/panels.js';
import { toggleNav, toggleInspector, toggleBottom } from './keys.js';

registerViewSection({ id: 'w2-panels', order: 35, title: ({ t }) => t('ws.view.side_panels'), items: ({ t }) => {
  const P = getPanels(), n = P.get('nav'), i = P.get('insp'), b = P.get('bottom'), h = P.get('header');
  return [
    { key: 'w2-nav', label: t('ws.nav.title'), hint: 'Alt+1', on: n.open, check: true, onClick: () => toggleNav(P) },
    { key: 'w2-insp', label: t('ws.insp.title'), hint: 'Alt+I', on: i.open, check: true, onClick: () => toggleInspector(P) },
    { key: 'w2-bottom', label: t('ws.bp.title'), hint: 'Ctrl+J', on: b.open, check: true, onClick: () => toggleBottom(P) },
    { key: 'w2-kpi', label: t('ws.hdr.kpi_strip'), on: h.kpi === 'open', check: true, onClick: () => P.patch('header', { kpi: h.kpi === 'open' ? 'line' : 'open' }) },
    { key: 'w2-dens', label: t('ws.hdr.compact'), on: h.density === 'compact', check: true, onClick: () => P.patch('header', { density: h.density === 'compact' ? 'comfortable' : 'compact' }) },
  ];
} });
