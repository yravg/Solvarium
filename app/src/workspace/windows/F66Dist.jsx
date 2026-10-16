// I-02 (MC-003) Data distribution: a section of the F66 Results tab. Quantity (finish / cost), bins, the cumulative line, percentile markers, a percentile table, Copy as table
// and Export PNG. It re-bins the samples of the run on screen (logic/distribution.js); no new run.
import React from 'react';
import * as D from '../logic/distribution.js';
import { summary } from '../logic/mcSetup.js';
import { pct } from '../../analysis/risk/sample.js';
import { wdAt } from '../../analysis/risk/sensitivity.js';
import { rasterizeSvg } from '../logic/exportRaster.js';
import { download } from '../../analysis/forensics/xlsx.js';
import { Chip, Btn, Sec, Check } from './c10kit.jsx';
import { Select } from './imexKit.jsx';

const iso = (d) => new Date(d * 86400000).toISOString().slice(0, 10);
const dmy = (i) => i.slice(8, 10) + '/' + i.slice(5, 7) + '/' + i.slice(2, 4);

export default function F66Dist({ api, res, initial, day0, onRerun, busy, label }) {
  const t = api.t;
  const [q, setQ] = React.useState(initial && D.QUANTITIES.includes(initial.dist) ? initial.dist : 'finish');
  const [bins, setBins] = React.useState(24);
  const [cum, setCum] = React.useState(true);
  const [marks, setMarks] = React.useState(true);
  const [msg, setMsg] = React.useState('');
  const [target, setTarget] = React.useState('');
  React.useEffect(() => { if (initial && D.QUANTITIES.includes(initial.dist)) setQ(initial.dist); if (initial && initial.cum) setCum(true); }, [initial]);   // 'Cumulative probability of finish' turns the line on
  const quantities = D.QUANTITIES.map(v => ({ v, label: t('ws.imx.dq_' + v), off: !D.samples(res, v) }));
  const vals = D.samples(res, q), d = React.useMemo(() => D.distribution(vals, { bins, whole: q !== 'cost' }), [vals, bins, q]);
  const fp = res && res.fingerprint ? res.fingerprint : '—';
  if (!d) return <Sec title={t('ws.imx.dd_title')} testid="f66-dist"><div className="imx-fail" data-testid="f66-dist-none">{q !== 'cost' ? t('ws.imx.dd_none_old', { fp }) : t('ws.imx.dd_none')}</div>{onRerun ? <Btn tip="ws.imx.tip_dd_rerun" onClick={onRerun} disabled={busy} testid="f66-dist-rerun">{t('ws.imx.dd_rerun', { n: (res && res.iterations ? res.iterations : 0).toLocaleString('en-US') })}</Btn> : null}</Sec>;
  const plan = q === 'cost' ? null : summary(res, 0).det - (q === 'duration' ? wdAt(res, 0) : 0);
  const rows = D.percentileRows(d, plan);
  // finish dates of the same percentiles, read from the raw finish times of the run (grid days from the project start); the plan is the deterministic finish
  const raw = q === 'finish' && day0 != null && res.finish && res.finish[0] ? Array.from(res.finish[0]).sort((a, b) => a - b) : null;
  const dateOf = (lvl) => (raw ? iso(day0 + Math.round(pct(raw, lvl / 100))) : null);
  const wdDay = (() => { if (!raw) return null; const w = [...vals].sort((a, b) => a - b), m = new Map(); w.forEach((x, i) => { if (!m.has(x)) m.set(x, raw[i]); }); return m; })();
  const planIso = raw && res.det && res.det.EF && res.tracked ? iso(day0 + Math.round(res.det.EF[res.tracked[0]])) : null;
  const dd = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
  const svg = D.distSvg(d, { width: 960, height: 260, quantity: q, cumulative: cum, markers: marks, title: t('ws.imx.dd_chart', { q: t('ws.imx.dq_' + q), n: d.n }), xFmt: wdDay ? (v) => dmy(iso(day0 + Math.round(wdDay.has(v) ? wdDay.get(v) : v))) : null });
  const copy = () => { const text = D.tableText(d, { quantity: q, plan }); const ok = () => setMsg(t('ws.imx.dd_copied')); try { navigator.clipboard.writeText(text).then(ok, () => setMsg(t('ws.imx.dd_copy_fail'))); } catch { setMsg(t('ws.imx.dd_copy_fail')); } };
  const png = async () => {
    try { download('mc-distribution-' + q + '-seed' + res.seed + '.png', await rasterizeSvg(svg, { type: 'png', scale: 2 }), 'image/png'); setMsg(''); } catch { setMsg(t('ws.imx.dd_png_fail')); }
  };
  const fv = (v) => (q === 'cost' ? Math.round(v).toLocaleString('en-US') : v + ' wd');
  const sgn = (v) => (v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v)).toLocaleString('en-US') + (q === 'cost' ? '' : ' wd'));
  return (
    <Sec title={t('ws.imx.dd_title')} testid="f66-dist" right={<Chip kind="good">{t('ws.imx.dd_runs', { n: d.n.toLocaleString('en-US') })}</Chip>}>
      <div className="imx-row" data-testid="f66-dist-run">
        <b>{t('ws.mc.title')}{label ? ' · ' + label : ''}</b>
        <span className="c4-muted imx-mono">{t('ws.imx.dd_run', { fp, n: (res.iterations || d.n).toLocaleString('en-US'), seed: res.seed })}</span>
        <span className="c4-grow" />
        <Chip kind="good" testid="f66-dist-done">{'✓ ' + t('ws.imx.dd_done')}</Chip>
      </div>
      <div className="imx-row">
        <label className="imx-lab">{t('ws.imx.dd_q')}<Select value={q} onChange={setQ} options={quantities} label={t('ws.imx.dd_q')} testid="f66-dist-q" /></label>
        <label className="imx-lab">{t('ws.imx.dd_bins')}<Select value={String(bins)} onChange={(v) => setBins(+v)} options={D.BIN_CHOICES.map(n => ({ v: String(n), label: String(n) }))} label={t('ws.imx.dd_bins')} testid="f66-dist-bins" /></label>
        <Check checked={cum} onChange={setCum} label={t('ws.imx.dd_cum')} testid="f66-dist-cum" />
        <Check checked={marks} onChange={setMarks} label={t('ws.imx.dd_marks')} testid="f66-dist-marks" />
        <span className="c4-grow" />
        <Btn tip="ws.imx.tip_dd_copy" onClick={copy} testid="f66-dist-copy">{t('ws.imx.dd_copy')}</Btn>
        <Btn tip="ws.imx.tip_dd_png" onClick={png} testid="f66-dist-png">{t('ws.imx.dd_png')}</Btn>
      </div>
      <div className="imx-row" data-testid="f66-dist-target-row">
        <label className="imx-lab">{t('ws.wc.dist_target')}<input type="number" value={target} onChange={(e) => setTarget(e.target.value)} aria-label={t('ws.wc.dist_target')} data-testid="f66-dist-target" style={{ width: 110 }} /></label>
        <span className="imx-mono" data-testid="f66-dist-meet">{t('ws.wc.dist_prob')}: {D.meetProb(vals, target) == null ? '—' : (D.meetProb(vals, target) * 100).toFixed(1) + ' %'}</span>
      </div>
      {!D.samples(res, 'cost') ? <div className="c4-muted imx-foot" data-testid="f66-dist-cost-off">{t('ws.imx.dd_cost_off')}</div> : null}
      {msg ? <div className="c10-note" role="status" data-testid="f66-dist-msg">{msg}</div> : null}
      <div className="imx-chart" data-testid="f66-dist-chart-card">
        <div style={{ overflowX: 'auto' }} data-testid="f66-dist-chart" dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="imx-mono c4-muted imx-foot" data-testid="f66-dist-cap">{t('ws.imx.dd_cap_' + q, { n: d.n.toLocaleString('en-US'), y: raw ? dateOf(50).slice(0, 4) : '' })}</div>
      </div>
      <div className="c10-tbl-wrap">
        <table className="c4-tbl" data-testid="f66-dist-table">
          <thead><tr><th scope="col">{t('ws.imx.dd_pct')}</th><th scope="col">{t(q === 'cost' ? 'ws.imx.dq_cost' : q === 'duration' ? 'ws.imx.dq_duration' : 'ws.imx.dd_finish_col')}</th><th scope="col" className="n">{t('ws.imx.dd_vs')}{planIso ? ' ' + dmy(planIso) : ''}</th></tr></thead>
          <tbody>{rows.map(r => <tr key={r.p} data-testid={'f66-dist-p' + r.p}><td>P{r.p}</td><td className="imx-mono">{raw ? dmy(dateOf(r.p)) + ' · ' + fv(r.value) : fv(r.value)}</td><td className="n imx-mono">{raw ? (() => { const n = dd(dateOf(r.p), planIso); return (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n) + ' ' + t('ws.imx.dd_d'); })() : sgn(r.delta)}</td></tr>)}</tbody>
        </table>
      </div>
    </Sec>
  );
}
