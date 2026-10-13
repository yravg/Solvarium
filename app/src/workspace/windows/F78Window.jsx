// F78 Expenses by cost centre (board F-03): the cost centres of every member of the F75 programme side by side, per basis (planned / actual / total),
// with the derived rows (Total cost, Cash flow) and cash flow per month or quarter. Reads only; members are read, never changed. Logic: workspace/logic/portfolioExpenses.js.
import React from 'react';
import * as PX from '../logic/portfolioExpenses.js';
import { demoLoader } from '../logic/portfolioDemo.js';
import { useRev, Btn, Chip, Seg, Tabs, Err, money0, download, csvOf, ticks, kfmt } from './c06kit.jsx';

const VW = 840, VH = 126, X0 = 56, X1 = 830, BASE_MIN = 6, BOT = 104;

function Chart({ t, view }) {
  const s = view.series, n = s.cols.length;
  if (!n || !s.values.some(v => v !== 0)) return <p className="c6-note" data-testid="f78-chart-empty">{t('ws.exp.chart_empty')}</p>;
  const name = s.name || t('ws.exp.chart_spend'), hi = Math.max(0, ...s.values), lo = Math.min(0, ...s.values);
  const tk = ticks(lo, hi, 3), top = Math.max(hi, tk.list[tk.list.length - 1]), bot = Math.min(lo, tk.list[0]), span = top - bot || 1;
  const y = (v) => BOT - ((v - bot) / span) * (BOT - BASE_MIN), y0 = y(0), slot = (X1 - X0) / n, bw = Math.max(2, Math.min(56, slot * 0.54)), step = Math.ceil(n / 12);
  const alt = t('ws.exp.chart_alt', { name, period: t('ws.exp.p_' + view.period).toLowerCase(), from: s.cols[0].label, to: s.cols[n - 1].label, total: money0(s.values.reduce((a, b) => a + b, 0)) });
  return (
    <svg viewBox={'0 0 ' + VW + ' ' + VH} className="c6-chart" role="img" aria-label={alt} data-testid="f78-chart">
      <defs><pattern id="f78-neg" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" style={{ fill: 'var(--s3)' }} /><line x1="0" y1="0" x2="0" y2="6" style={{ stroke: 'var(--panel, #FBF7EE)', strokeWidth: 2 }} /></pattern></defs>
      <line x1={X0} x2={X1} y1={y0} y2={y0} className="ax" />
      <text x={X0 - 4} y="12" textAnchor="end">{kfmt(top)}</text>
      {bot < 0 ? <text x={X0 - 4} y={BOT} textAnchor="end">{kfmt(bot)}</text> : null}
      {s.cols.map((c, i) => {
        const v = s.values[i], x = X0 + slot * i + slot / 2, yv = y(v);
        return (
          <g key={c.key}>
            {v !== 0 ? <rect x={x - bw / 2} y={Math.min(y0, yv)} width={bw} height={Math.max(1, Math.abs(y0 - yv))} style={{ fill: v < 0 ? 'url(#f78-neg)' : 'var(--s1)' }} /> : null}
            {i % step === 0 ? <text x={x} y="120" textAnchor="middle">{c.label}</text> : null}
          </g>
        );
      })}
    </svg>
  );
}

export default function F78Window({ api }) {
  const t = api.t; useRev(api);
  const E = api.engine(), project = api.project(), ext = api.ext('F75') || {}, prog = ext.prog || null;
  const [basis, setBasis] = React.useState('total'), [period, setPeriod] = React.useState('month'), [open, setOpen] = React.useState(() => new Set());
  const loader = React.useMemo(() => { const dl = demoLoader(E); return (spec) => (spec.src === 'open' ? { ...api.app.project, startDate: api.app.state.startDate } : dl(spec)); }, [E, api]); // eslint-disable-line react-hooks/exhaustive-deps
  const sig = prog ? JSON.stringify(prog.members) : '';
  const reads = React.useMemo(() => (prog ? prog.members.map(m => PX.readMemberCost(E, m, loader)) : []), [sig, E, loader, project]); // eslint-disable-line react-hooks/exhaustive-deps
  const anyDd = reads.some(r => r.status === 'ok' && r.hasDd), eff = !anyDd && basis === 'actual' ? 'total' : basis;
  const view = React.useMemo(() => PX.expenses(reads, { basis: eff, period }), [reads, eff, period]);
  const cur = (project && project.currency) || '£';
  const toggle = (code) => setOpen(s => { const n = new Set(s); if (n.has(code)) n.delete(code); else n.add(code); return n; });
  const exportCsv = () => { if (!view.empty) download(api, 'expenses-by-centre-' + eff + '-' + period + '.csv', csvOf(PX.expensesCsv(view))); };
  const failed = view.members.filter(m => m.status === 'failed');
  const cell = (v) => (v == null ? <span className="c6-muted" title={t('ws.exp.not_read')}>{'–'}</span> : v === 0 ? <span className="c6-muted">{'–'}</span> : money0(v));

  const head = (
    <div className="c6-head"><span className="c6-title">{t('ws.exp.title')}</span>
      <span className="c6-sub">{prog ? t('ws.exp.sub', { programme: prog.name, n: prog.members.length, cur }) : ''}</span>
      <Chip kind="warn" testid="f78-not-levelled" title={t('ws.exp.not_levelled_hint')}>{t('ws.exp.not_levelled')}</Chip><span className="c6-grow" />
      <Btn kind="sm" onClick={exportCsv} disabled={view.empty} testid="f78-csv">{t('ws.exp.export')}</Btn></div>);

  if (!prog || !prog.members.length) return (
    <div className="c6" data-testid="f78">{head}
      <div className="c6-body" data-testid="f78-empty"><p className="c6-note">{t('ws.exp.empty')}</p><div className="c6-row"><Btn kind="sm" onClick={() => api.open('F75')} testid="f78-open-portfolio">{t('ws.exp.open_portfolio')}</Btn></div></div>
    </div>);

  return (
    <div className="c6" data-testid="f78">{head}
      <div className="c6-toolbar">
        <span className="c6-lbl">{t('ws.exp.programme')}</span><b data-testid="f78-programme">{prog.name}</b>
        <span className="c6-lbl">{t('ws.exp.basis')}</span>
        <Seg testid="f78-basis" value={eff} onChange={setBasis} options={[{ v: 'planned', label: t('ws.exp.b_planned') }, { v: 'actual', label: t('ws.exp.b_actual'), off: !anyDd, title: anyDd ? '' : t('ws.exp.actual_off') }, { v: 'total', label: t('ws.exp.b_total') }]} />
        <span className="c6-lbl">{t('ws.exp.period')}</span>
        <Seg testid="f78-period" value={period} onChange={setPeriod} options={PX.PERIODS.map(p => ({ v: p, label: t('ws.exp.p_' + p) }))} />
        {anyDd ? null : <span className="c6-note" data-testid="f78-actual-off">{t('ws.exp.actual_off')}</span>}
      </div>
      <Tabs tabs={[{ v: 'centre', label: t('ws.exp.tab_centre') }, { v: 'project', label: t('ws.exp.tab_project') }, { v: 'period', label: t('ws.exp.tab_period') }]} value="centre" prefix="f78-tab"
        onChange={(v) => { if (v === 'project') api.open('F75'); else if (v === 'period') api.open('F77'); }} />
      <div className="c6-body">
        {failed.map(m => <Err key={m.id} text={t('ws.exp.failed', { name: m.name, error: m.error })} testid={'f78-failed-' + m.id} />)}
        {view.empty ? <p className="c6-note" data-testid="f78-no-data">{t('ws.exp.no_data')}</p> : <>
          <div className="c6-scroll" style={{ flexShrink: 0 }}><table className="c6-tbl fixed" style={{ minWidth: 230 + (view.members.length + 2) * 100 }} aria-label={t('ws.exp.matrix')} data-testid="f78-table">
            <colgroup><col style={{ width: 230 }} />{view.members.map(m => <col key={m.id} style={{ width: 100 }} />)}<col style={{ width: 100 }} /><col style={{ width: 70 }} /></colgroup>
            <thead><tr><th scope="col">{t('ws.exp.col_centre')}</th>
              {view.members.map(m => <th key={m.id} className="n" scope="col" style={{ whiteSpace: 'normal' }} data-testid={'f78-col-' + m.id}>{m.name}<br /><span className="ph">{m.status === 'failed' ? t('ws.exp.not_read') : m.hasDd ? '' : t('ws.exp.no_dd')}</span></th>)}
              <th className="n" scope="col">{t('ws.exp.col_portfolio')}</th><th className="n" scope="col">{t('ws.exp.col_share')} %</th></tr></thead>
            <tbody>
              {view.rows.map(w => {
                const exp = open.has(w.code), can = w.comps.length > 0;
                return (
                  <React.Fragment key={w.code}>
                    <tr className={w.derived ? 'tot' : ''} data-testid={'f78-row-' + w.code}>
                      <th scope="row">
                        {can ? <button type="button" className="c6-x" aria-expanded={exp} aria-label={t(exp ? 'ws.exp.collapse' : 'ws.exp.expand', { name: w.name })} onClick={() => toggle(w.code)} data-testid={'f78-twist-' + w.code}>{exp ? '▾' : '▸'}</button> : null}
                        <b className="c6-mono">{w.code}</b> {w.name}{w.derived ? <> <Chip testid={'f78-derived-' + w.code}>{t('ws.exp.derived')}</Chip></> : null}</th>
                      {view.members.map(m => <td key={m.id} className="n" data-testid={'f78-cell-' + w.code + '-' + m.id}>{cell(w.cells[m.id])}</td>)}
                      <td className="n" data-testid={'f78-total-' + w.code}><b>{money0(w.total)}</b></td>
                      <td className="n">{w.share == null ? <span className="c6-muted">{'–'}</span> : w.share.toFixed(1) + ' %'}</td>
                    </tr>
                    {exp ? w.comps.map(c => (
                      <tr key={c.code} className="sub" data-testid={'f78-comp-' + w.code + '-' + c.code}>
                        <th scope="row"><b className="c6-mono">{c.code}</b> {c.name}</th>
                        {view.members.map(m => <td key={m.id} className="n">{cell(c.cells[m.id])}</td>)}
                        <td className="n">{money0(c.total)}</td><td />
                      </tr>)) : null}
                  </React.Fragment>);
              })}
            </tbody></table></div>
          <h4 className="c6-h" data-testid="f78-chart-title">{t('ws.exp.chart_title', { name: view.series.name || t('ws.exp.chart_spend'), period: t('ws.exp.p_' + period).toLowerCase() })}</h4>
          <Chart t={t} view={view} />
          <p className="c6-note">{t('ws.exp.note_currency')} {t('ws.exp.note_match')}</p>
        </>}
        <p className="c6-note">{t('ws.exp.not_levelled_hint')}</p>
      </div>
    </div>
  );
}
