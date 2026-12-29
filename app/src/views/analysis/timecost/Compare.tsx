import { useMemo } from 'react';
import type { ReactElement } from 'react';
import { wdBetween } from '../../../engine/engine.js';
import { idxDate, dateIdx, k, replay, scenarioColumns } from '../../../analysis/timecost/model.ts';
import { crashModel } from '../../../analysis/timecost/crash.js';
import { priceProject } from '../../../analysis/timecost/costs.js';
import { rowsCsv, download } from '../../../analysis/forensics/xlsx.ts';
import { tr } from '../../../i18n/index.js';
import { Table, Th } from '../../../design/ui';
import type { CrashHookResult } from './useCrash.ts';

interface SavedScenarioInput {
  id: string;
  name: string;
  inputs: Record<string, any>;
  ops: unknown[];
  softened?: unknown[];
}

interface CompareColumn {
  key: string;
  label: string;
  name?: string;
  saved?: boolean;
  step?: number;
  wd: number;
  end: number;
  direct: number | null;
  indirect: number | null;
  total: number | null;
  ld: number | null;
  nCut: number;
}

export interface CompareProps {
  C: CrashHookResult;
  projected: Record<string, any>[];
  lc: Record<string, any> | null;
  main: Record<string, any> | null;
  scenarios: SavedScenarioInput[];
  open: boolean;
  onToggle: () => void;
}

// Scenario comparison (US-CC03): Normal vs Least-cost vs Fully crashed side by side, then every saved crash scenario of this
// version (replayed on its own inputs, so a later setup change does not move it): working days, finish, direct, indirect, total,
// LD at that finish (rate and LD date from setup / register; blank without them) and the number of activities cut.
// Money is blank when unpriced, never 0. The columns come from model.scenarioColumns (pure, tested).
export default function Compare({ C, projected, lc, main, scenarios, open, onToggle }: CompareProps): ReactElement {
  const { mo } = C;
  const defCal = mo.project.calendars[mo.project.defaultCal], DD = mo.project.dataDate | 0;
  const ldIdx = main && main.ldDate ? dateIdx(mo.day0, main.ldDate) : null;
  const ldWd = ldIdx != null ? wdBetween(defCal, DD, ldIdx + 1) : null;
  const ids = scenarios.map(x => x.id).join();
  const saved = useMemo(() => scenarios.map(sc => {
    try {
      const price = priceProject(mo.project, mo.cpm, sc.inputs, null), m2 = crashModel(mo.project, sc.inputs, { normalDirect: price.direct, coverage: price.coverage.state });
      return { id: sc.id, name: sc.name, state: replay(m2, sc.ops, sc.softened) };
    } catch { return null; }
  }).filter((x): x is { id: string; name: string; state: any } => x !== null), [ids, mo]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols: CompareColumn[] = scenarioColumns({ log: projected, lc, saved: saved as any, money: mo.inputs.money, ldWd });
  const lab = (c: CompareColumn): string => (c.saved ? (c.name || '') : tr('timecost.cmp_' + c.label));
  const fin = (c: CompareColumn): string => idxDate(mo.day0, c.end, { finish: true, short: true, time: false });
  const m = (v: number | null): string => (v == null ? '—' : k(v));
  const rows: Array<[string, string, (c: CompareColumn) => string]> = [
    ['wd', tr('timecost.cmp_wd'), c => c.wd + ' wd'], ['finish', tr('timecost.finish'), fin],
    ['direct', tr('timecost.direct_col'), c => m(c.direct)], ['indirect', tr('timecost.indirect_col'), c => m(c.indirect)], ['total', tr('timecost.total'), c => m(c.total)],
    ['ld', tr('timecost.cmp_ld'), c => m(c.ld)], ['ncut', tr('timecost.cmp_ncut'), c => String(c.nCut)],
  ];
  const csv = (): void => download('scenario-comparison.csv', rowsCsv([['', ...cols.map(lab)], ...rows.map(([, l, f]) => [l, ...cols.map(c => f(c))])]), 'text/csv');
  return (
    <div className="panel tc-pane" data-testid="tc-compare">
      <div className="ph"><span className="cap">{tr('timecost.cmp_cap', { n: saved.length })}</span>
        <button className="btn ghost sm" type="button" onClick={csv} data-testid="tc-compare-csv">{tr('shell.ext_csv')}</button>
        <button className="btn ghost sm" type="button" aria-expanded={open} onClick={onToggle} data-testid="tc-compare-toggle">{open ? tr('timecost.cmp_hide') : tr('timecost.cmp_show')}</button></div>
      {open && <Table label={tr('timecost.cmp_title')} style={{ minWidth: 150 + cols.length * 96 }}>
        <colgroup><col style={{ width: 150 }} /></colgroup>
        <thead><tr><Th />{cols.map(c => <Th key={c.key} data-testid={'tc-cmp-col-' + c.key} title={c.saved ? tr('timecost.cmp_saved') : ''}>{lab(c)}{c.key !== 'normal' && !c.saved ? ' · ' + tr('timecost.tip_step', { step: c.step }) : ''}</Th>)}</tr></thead>
        <tbody>{rows.map(([key, l, f]) => <tr key={key} data-testid={'tc-cmp-row-' + key}><td>{l}</td>{cols.map(c => <td key={c.key}>{f(c)}</td>)}</tr>)}</tbody>
      </Table>}
    </div>);
}
