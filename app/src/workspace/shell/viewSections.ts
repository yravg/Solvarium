import { registerViewSection } from '../logic/viewMenu.js';
import { getPanels } from '../logic/panels.js';
import { toggleNav, toggleInspector, toggleBottom } from './keys.ts';

interface UnitSwitchVal {
  key: string;
  label: string;
  on?: boolean;
  off?: boolean;
  onClick: () => unknown;
}

interface ShellViewCtx {
  app: {
    unitsSwitchVals?: (all?: boolean) => UnitSwitchVal[] | null | undefined;
  };
  t: (key: string) => string;
}

registerViewSection({
  id: 'w2-panels',
  order: 35,
  title: ({ t }: ShellViewCtx) => t('ws.view.side_panels'),
  items: ({ t }: ShellViewCtx) => {
    const P = getPanels();
    const n = P.get('nav');
    const i = P.get('insp');
    const b = P.get('bottom');
    const h = P.get('header');
    return [
      { key: 'w2-nav', label: t('ws.nav.title'), hint: 'Alt+1', on: n.open, check: true, onClick: () => toggleNav(P) },
      { key: 'w2-insp', label: t('ws.insp.title'), hint: 'Alt+I', on: i.open, check: true, onClick: () => toggleInspector(P) },
      { key: 'w2-bottom', label: t('ws.bp.title'), hint: 'Ctrl+J', on: b.open, check: true, onClick: () => toggleBottom(P) },
      { key: 'w2-kpi', label: t('ws.hdr.kpi_strip'), on: h.kpi === 'open', check: true, onClick: () => P.patch('header', { kpi: h.kpi === 'open' ? 'line' : 'open' }) },
      { key: 'w2-dens', label: t('ws.hdr.compact'), on: h.density === 'compact', check: true, onClick: () => P.patch('header', { density: h.density === 'compact' ? 'comfortable' : 'compact' }) },
    ];
  },
});

registerViewSection({
  id: 'w2-units',
  order: 36,
  title: ({ t }: ShellViewCtx) => t('ws.view.units'),
  items: ({ app, t }: ShellViewCtx) =>
    (app.unitsSwitchVals ? app.unitsSwitchVals(true) || [] : []).map((u) => ({
      key: 'units:' + u.key,
      label: u.label,
      on: u.on,
      check: true,
      onClick: u.onClick,
      disabled: u.off,
      reason: u.off ? t('ws.hdr.units_off') : undefined,
    })),
});
