// F111 Out-of-sequence progress (AUD2-D2): every link whose successor progressed before the relationship allows (FS / SS / FF / SF + lag) as of
// the data date, with the count, and a click that shows the pair in the Gantt. Logic: analysis/forensics/oos.js.
import React from 'react';
import { outOfSequence, oosSummary } from '../../analysis/forensics/oos.js';
import { useAppRev, Btn, Sec, Kpi, showInGantt } from './c04kit.jsx';

export default function F111Window({ api }) {
  useAppRev(api);
  const t = api.t, p = api.project();
  const list = React.useMemo(() => (p ? outOfSequence(p) : []), [p]);
  if (!p) return <div className="c4" data-testid="f111"><div className="c4-body"><div className="c4-note">{t('ws.fx2.no_project')}</div></div></div>;
  const n = oosSummary(list), lag = (l) => l.type + (l.lag ? (l.lag > 0 ? ' +' : ' ') + l.lag : '');
  return (
    <div className="c4" data-testid="f111">
      <div className="c4-head">
        <span className="c4-title">{t('ws.fx2.oos_title')}</span>
        <span className="c4-grow" />
        <Btn disabled={!list.length} onClick={() => showInGantt(api, [...new Set(list.flatMap(l => [l.from, l.to]))])} data-testid="f111-all-gantt">{t('ws.fx2.show_gantt')}</Btn>
      </div>
      <div className="c4-body">
        <div className="c4-note">{t('ws.fx2.oos_sub')}</div>
        <div className="c4-kpis">
          <Kpi label={t('ws.fx2.oos_links')} value={n.links} testid="f111-count" />
          <Kpi label={t('ws.fx2.oos_acts')} value={n.acts} />
          <Kpi label={t('ws.fx2.opt_dataDate')} value={api.app.fmtDate ? api.app.fmtDate(p.dataDate | 0) : p.dataDate | 0} />
        </div>
        <Sec>
          {list.length ? (
            <table className="c4-tbl" data-testid="f111-rows">
              <thead><tr><th>{t('ws.fx2.col_pred')}</th><th>{t('ws.fx2.col_succ')}</th><th>{t('ws.fx2.col_link')}</th><th>{t('ws.fx2.col_reason')}</th></tr></thead>
              <tbody>{list.map(l => (
                <tr key={l.from + '>' + l.to + l.type} className="c4-rowbtn" tabIndex={0} title={t('ws.fx2.show_gantt')} data-testid={'f111-row-' + l.to}
                  onClick={() => showInGantt(api, [l.from, l.to])} onKeyDown={(e) => { if (e.key === 'Enter') showInGantt(api, [l.from, l.to]); }}>
                  <td className="c4-mono">{l.from}</td><td className="c4-mono">{l.to}</td><td className="c4-mono">{lag(l)}</td>
                  <td>{t('ws.fx2.r_' + l.reason, { n: l.early })}</td>
                </tr>))}</tbody>
            </table>) : <div className="c4-note" data-testid="f111-none">{t('ws.fx2.oos_none')}</div>}
        </Sec>
      </div>
    </div>
  );
}
