// I-09 XER field parity table for the F12 export report: each Solvarium field with its P6 table.column and what the writer does with it, measured by
// logic/xerParity.js (a test project is written and read back), not listed by hand. Shown under the XER fidelity report.
import React from 'react';
import { xerParity } from '../logic/xerParity.js';
import { Chip, Sec } from './c07kit.jsx';

const KIND = { written: 'good', approximated: 'warn', dropped: 'bad' }, MARK = { written: '✓', approximated: '!', dropped: '✕' };
const NOTE = new Set(['rate', 'notes', 'steps', 'actcost', 'sched']);   // explain a result that is not 'written'
const ALWAYS = new Set(['udf', 'codes']);

export default function F12Parity({ api }) {
  const t = api.t;
  const r = React.useMemo(() => xerParity({ E: api.engine(), startISO: (api.app.state && api.app.state.startDate) || undefined }), [api]);
  const c = r.counts;
  return (
    <Sec title={<>{t('ws.imx.xp_title')} <Chip kind="info">{t('ws.imx.xp_new')}</Chip></>} kind={c.dropped ? 'warn' : 'good'} testid="f12-parity"
      right={<Chip kind={c.dropped ? 'warn' : 'good'} testid="f12-parity-sum">{t('ws.imx.xp_sum', { w: c.written, a: c.approximated, d: c.dropped })}</Chip>}>
      <div className="c7-note">{t('ws.imx.xp_intro')}</div>
      {r.error ? <div className="c7-note" role="alert" data-testid="f12-parity-error">{t('ws.imx.xp_error', { msg: r.error })}</div> : null}
      <table className="c7-tbl" data-testid="f12-parity-table">
        <thead><tr><th scope="col">{t('ws.imx.xp_h_field')}</th><th scope="col">{t('ws.imx.xp_h_col')}</th><th scope="col">{t('ws.imx.xp_h_res')}</th><th scope="col">{t('ws.imx.xp_h_note')}</th></tr></thead>
        <tbody>{r.rows.map(x => (
          <tr key={x.id} data-testid={'f12-parity-' + x.id} data-state={x.state}>
            <td>{t('ws.imx.xp_f_' + x.id)}</td>
            <td className="c7-mono">{x.table}: {x.cols}</td>
            <td><Chip kind={KIND[x.state]}><span aria-hidden="true">{MARK[x.state]}</span> {t('ws.imx.xp_' + x.state)}</Chip></td>
            <td>{(NOTE.has(x.id) && x.state !== 'written') || ALWAYS.has(x.id) ? t('ws.imx.xp_n_' + x.id) : ''}</td>
          </tr>))}</tbody>
      </table>
    </Sec>
  );
}
