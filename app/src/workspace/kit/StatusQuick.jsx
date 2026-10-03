// The status bar's quick toggles and selection sum (U06 SP-UX-06-06): "Sigma 3 rows . 27 wd", Snap, Links, Density, Calendar days.
// Snap is shown locked on: bars always snap to a working day (the engine's grid is whole days), the chip says so instead of pretending to toggle.
import React, { useEffect, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { linksOn } from '../logic/commands.js';
import { getPanels } from '../logic/panels.js';
import { kitOn } from '../logic/kitBus.js';
import { getHotkeys, formatCombo, detectPlatform } from '../logic/hotkeys.js';

const kb = (id) => { const k = getHotkeys().keyOf(id); return k ? formatCombo(k, detectPlatform()) : ''; };

export default function StatusQuick({ app }) {
  const api = app.wsApi(), prefs = api.prefs('U06');
  const [, bump] = useState(0);
  useEffect(() => kitOn('quick-prefs', () => bump(n => n + 1)), []);
  if (!app.state.ready || !app.project) return null;
  const ids = api.selection(), cpm = api.cpm(), set = new Set(ids), parts = app.project.activities.filter(a => set.has(a.id)).map(a => ({ id: a.id, dur: a.dur | 0 })), sum = { n: parts.length, wd: parts.reduce((t, x) => t + x.dur, 0), parts };
  const calDays = prefs.get('calDays', false);
  let cal = 0;
  if (calDays && cpm && cpm.S && cpm.F) for (const p of sum.parts) cal += Math.max(0, (cpm.F[p.id] || 0) - (cpm.S[p.id] || 0));
  const partsText = sum.parts.map(p => p.id + ' ' + p.dur).join(' + ');
  const tab = app.state.tab, onGantt = tab === 'gantt';
  const dens = getPanels().get('header').density === 'compact';
  const toggle = (id) => () => { import('../logic/commands.js').then(({ COMMANDS }) => { const c = COMMANDS.find(x => x.id === id); c.run({ app, api, t: tr }); bump(n => n + 1); }); };
  const Chip = ({ id, on, label, hot, tip, off, why, testid, onClick }) => (
    <button type="button" className={'qchip' + (on ? ' on' : '')} aria-pressed={on ? 'true' : 'false'} disabled={off} data-testid={testid} onClick={onClick}
      {...api.tip('status:' + id, off ? why : tip, hot ? { hotkey: hot } : undefined)}>{on ? '✓ ' : ''}{label}{hot && kb(hot) ? <kbd>{kb(hot)}</kbd> : null}</button>
  );
  return (
    <>
      {sum.n ? <span className="it" data-testid="ws-sb-sum" title={partsText + ' = ' + sum.wd + ' wd'}>{'Σ'} {tr('ws.q.sum_rows', { n: sum.n })} &middot; {calDays ? tr('ws.q.sum_days', { n: cal }) : tr('ws.q.sum_wd', { n: sum.wd })}</span> : null}
      <span className="it qchips" data-testid="ws-sb-quick" role="group" aria-label={tr('ws.q.toggles')}>
        <Chip id="snap" on label={tr('ws.q.t_snap')} off why={tr('ws.q.snap_locked')} testid="ws-sb-snap" />
        {onGantt ? <Chip id="links" on={linksOn(app)} label={tr('ws.q.t_links')} hot="view.links" tip={tr('ws.q.tip_links')} testid="ws-sb-links" onClick={toggle('view.links')} /> : null}
        <Chip id="density" on={dens} label={tr('ws.q.t_density')} tip={tr('ws.q.tip_density')} testid="ws-sb-density" onClick={toggle('view.density')} />
        <Chip id="caldays" on={calDays} label={tr('ws.q.t_caldays')} hot="view.calendar-days" tip={tr('ws.q.tip_caldays')} testid="ws-sb-caldays" onClick={toggle('view.calendar-days')} />
      </span>
    </>
  );
}
