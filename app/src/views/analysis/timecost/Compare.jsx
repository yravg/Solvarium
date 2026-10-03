import React, { useMemo } from 'react';
import { wdBetween } from '../../../engine/engine.js';
import { idxDate, dateIdx, k, replay, scenarioColumns } from '../../../analysis/timecost/model.js';
import { crashModel } from '../../../analysis/timecost/crash.js';
import { priceProject } from '../../../analysis/timecost/costs.js';
import { rowsCsv, download } from '../../../analysis/forensics/xlsx.js';
import { tr } from '../../../i18n/index.js';

// Scenario comparison (US-CC03): Normal vs Least-cost vs Fully crashed side by side, then every saved crash scenario of this
// version (replayed on its own inputs, so a later setup change does not move it): working days, finish, direct, indirect, total,
// LD at that finish (rate and LD date from setup / register; blank without them) and the number of activities cut.
// Money is blank when unpriced, never 0. The columns come from model.scenarioColumns (pure, tested).
export default function Compare({ C, projected, lc, main, scenarios, open, onToggle }) {
  const { mo } = C;
  const defCal = mo.project.calendars[mo.project.defaultCal], DD = mo.project.dataDate | 0;
  const ldWd = main && main.ldDate ? wdBetween(defCal, DD, dateIdx(mo.day0, main.ldDate) + 1) : null;
  const ids = scenarios.map(x => x.id).join();
  const saved = useMemo(() => scenarios.map(sc => {
    try {
      const price = priceProject(mo.project, mo.cpm, sc.inputs, null), m2 = crashModel(mo.project, sc.inputs, { normalDirect: price.direct, coverage: price.coverage.state });
      return { id: sc.id, name: sc.name, state: replay(m2, sc.ops, sc.softened) };
    } catch { return null; }
  }).filter(Boolean), [ids, mo]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = scenarioColumns({ log: projected, lc, saved, money: mo.inputs.money, ldWd });
  const lab = (c) => (c.saved ? c.name : tr('timecost.cmp_' + c.label));
  const fin = (c) => idxDate(mo.day0, c.end, { finish: true, short: true, time: false });
  const m = (v) => (v == null ? '—' : k(v));
  const rows = [
    ['wd', tr('timecost.cmp_wd'), c => c.wd + ' wd'], ['finish', tr('timecost.finish'), fin],
    ['direct', tr('timecost.direct_col'), c => m(c.direct)], ['indirect', tr('timecost.indirect_col'), c => m(c.indirect)], ['total', tr('timecost.total'), c => m(c.total)],
    ['ld', tr('timecost.cmp_ld'), c => m(c.ld)], ['ncut', tr('timecost.cmp_ncut'), c => String(c.nCut)],
  ];
  const grid = '120px repeat(' + cols.length + ', minmax(96px, 1fr))';
  const csv = () => download('scenario-comparison.csv', rowsCsv([['', ...cols.map(lab)], ...rows.map(([, l, f]) => [l, ...cols.map(c => f(c))])]), 'text/csv');
  return (
    <div className="panel" style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', overflow: 'hidden' }} data-testid="tc-compare">
      <div className="ph"><span className="lbl">{tr('timecost.cmp_title')}</span><span className="cap">{tr('timecost.cmp_cap', { n: saved.length })}</span><div style={{ flexGrow: 1 }} />
        <button className="btn ghost sm" type="button" onClick={csv} data-testid="tc-compare-csv">{tr('shell.ext_csv')}</button>
        <button className="btn ghost sm" type="button" aria-expanded={open} onClick={onToggle} data-testid="tc-compare-toggle">{open ? tr('timecost.cmp_hide') : tr('timecost.cmp_show')}</button></div>
      {open && <div style={{ overflowX: 'auto' }}>
        <div style={{ minWidth: 120 + cols.length * 96 }}>
          <div className="tr h" style={{ gridTemplateColumns: grid, gap: 6 }}><span />{cols.map(c => <span key={c.key} data-testid={'tc-cmp-col-' + c.key} title={c.saved ? tr('timecost.cmp_saved') : ''}>{lab(c)}{c.key !== 'normal' && !c.saved ? ' · ' + tr('timecost.tip_step', { step: c.step }) : ''}</span>)}</div>
          {rows.map(([key, l, f]) => <div key={key} className="tr" style={{ gridTemplateColumns: grid, gap: 6, height: 22 }} data-testid={'tc-cmp-row-' + key}><span className="lbl">{l}</span>{cols.map(c => <span key={c.key} className="mono">{f(c)}</span>)}</div>)}
        </div>
      </div>}
    </div>);
}
