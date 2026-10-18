// F110 Calculation options (AUD2-D1): the P6 planner's view of what the schedule on screen is calculated with, each option marked Honoured,
// Display only or Not applicable for the engine on screen. Logic: analysis/forensics/calcPanel.js (readCalcOptions is the one adapter).
import React from 'react';
import { readCalcOptions, calcPanelRows } from '../../analysis/forensics/calcPanel.js';
import { useAppRev, Chip, Btn, Sec } from './c04kit.jsx';

const KIND = { yes: 'good', no: 'warn', na: 'na' };

export default function F110Window({ api }) {
  useAppRev(api);
  const t = api.t;
  if (!api.project()) return <div className="c4" data-testid="f110"><div className="c4-body"><div className="c4-note">{t('ws.fx2.no_project')}</div></div></div>;
  const m = calcPanelRows(readCalcOptions(api.app));
  return (
    <div className="c4" data-testid="f110">
      <div className="c4-head">
        <span className="c4-title">{t('ws.fx2.co_title')}</span>
        <Chip testid="f110-profile">{t('ws.fx2.co_profile', { v: t('ws.fx2.prof_' + m.profile) })}</Chip>
        <span className="c4-grow" />
        <Btn onClick={() => api.open('F19')} data-testid="f110-open-f19">{t('ws.fx2.open_f19')}</Btn>
      </div>
      <div className="c4-body">
        <div className="c4-note">{t('ws.fx2.co_sub')}</div>
        <Sec>
          <table className="c4-tbl" data-testid="f110-rows">
            <thead><tr><th>{t('ws.fx2.col_opt')}</th><th>{t('ws.fx2.col_val')}</th><th>{t('ws.fx2.col_src')}</th><th>{t('ws.fx2.col_eng')}</th></tr></thead>
            <tbody>{m.rows.map(r => (
              <tr key={r.key} data-testid={'f110-' + r.key}>
                <td><b>{t('ws.fx2.opt_' + r.key)}</b></td>
                <td className="c4-mono">{r.value == null ? '—' : r.value}</td>
                <td>{t('ws.fx2.src_' + r.source)}</td>
                <td><Chip kind={KIND[r.honoured]} testid={'f110-h-' + r.key}>{t('ws.fx2.h_' + r.honoured)}</Chip><div className="c4-note">{t('ws.fx2.why_' + r.why, { v: r.latest || '' })}</div></td>
              </tr>))}</tbody>
          </table>
        </Sec>
        {m.whatIf ? <div className="c4-note c4-warn" role="status" data-testid="f110-whatif">{t('ws.fx2.whatif')}</div> : null}
      </div>
    </div>
  );
}
