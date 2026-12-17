// F66 results read-outs from analysis/risk/qsra.js: the shape of the finish distribution (QSR-011), the tail by risk combination (QSR-010), the time buffers
// left out of the run (QSR-009), the removal curves (QSR-007): one row per risk event, hover a row to overlay the curve without it on the base curve,
// grouped none / by type (QSR-008), and the CDF chart (QSR-004): Deterministic, Pre P90 and Post P90 markers, Density, zoom, Chart / Grid. The post
// curve is the same run in post-mitigation mode (each risk's probability after mitigation), same inputs and seed: view.post, from the worker pool.
// Removal influence (QSR-006): one row per risk, per risk type with two risks or more and All Threats, pre and post, each a pool run, drawn as it lands.
import React from 'react';
import { detectShape, shapeText, tailAnalysis, removalPlan, removalRun, overlayFor, cdfChart, groupRemoval, ZOOMS, GROUPINGS } from '../../analysis/risk/qsra.js';
import { runPayload } from '../logic/mcSetup.js';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/pl2r.json' with { type: 'json' };
import { Sec, Btn, Chip, Check, Radio } from './c09kit.jsx';

addStrings(strings);
const MARK = { det: '#171717', pre90: '#C2410C', post90: '#2E7D5B' };

function Cdf({ c, density, w = 520, h = 190 }) {
  const [x0, x1] = c.range, pw = w - 46, X = (v) => 34 + (x1 === x0 ? 0.5 : (v - x0) / (x1 - x0)) * pw, Y = (p) => 14 + (1 - p) * (h - 36);
  const line = (pts) => pts.map(q => X(q.wd) + ',' + Y(q.p)).join(' ');
  const bw = pw / c.density.pre.length, top = Math.max(1e-9, ...c.density.pre.map(b => b.share), ...(c.density.post || []).map(b => b.share));
  const bars = (bs, fill, off) => bs.map((b, i) => <rect key={fill + i} x={34 + i * bw + off} y={Y(0) - (b.share / top) * (h - 60)} width={Math.max(1, bw / 2 - 1)} height={(b.share / top) * (h - 60)} fill={fill} opacity=".35" />);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ maxWidth: w }} data-testid="f66-cdf" role="img">
      {[0, 0.5, 1].map(p => <g key={p}><line x1="34" x2={w - 12} y1={Y(p)} y2={Y(p)} stroke="var(--track)" /><text x="30" y={Y(p) + 3} fontSize="9" textAnchor="end" fill="var(--dim)">{p * 100}%</text></g>)}
      {density ? <g data-testid="f66-cdf-bars">{bars(c.density.pre, MARK.pre90, 0)}{c.density.post ? bars(c.density.post, MARK.post90, bw / 2) : null}</g> : null}
      <polyline fill="none" stroke={MARK.pre90} strokeWidth="2" points={line(c.pre)} data-testid="f66-cdf-pre" />
      {c.post ? <polyline fill="none" stroke={MARK.post90} strokeWidth="2" strokeDasharray="5 3" points={line(c.post)} data-testid="f66-cdf-post" /> : null}
      {c.markers.filter(m => m.inRange).map(m => <line key={m.key} x1={X(m.wd)} x2={X(m.wd)} y1="8" y2={Y(0)} stroke={MARK[m.key]} strokeWidth="1.5" strokeDasharray={m.key === 'det' ? '' : '3 3'} data-testid={'f66-cdf-line-' + m.key} />)}
      <text x="34" y={h - 6} fontSize="9" fill="var(--dim)">{x0} wd</text><text x={w - 12} y={h - 6} fontSize="9" textAnchor="end" fill="var(--dim)">{x1} wd</text>
    </svg>
  );
}

function Curves({ o, w = 360, h = 130 }) {
  const all = [...o.base, ...o.without], x0 = Math.min(...all.map(p => p.wd)), x1 = Math.max(...all.map(p => p.wd)), X = (v) => 30 + (x1 === x0 ? 0.5 : (v - x0) / (x1 - x0)) * (w - 40), Y = (p) => 8 + (1 - p) * (h - 28);
  const line = (pts) => pts.map(p => X(p.wd) + ',' + Y(p.p)).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ maxWidth: w }} data-testid="f66-overlay">
      <polyline fill="none" stroke="var(--ink)" strokeWidth="2" points={line(o.base)} />
      <polyline fill="none" stroke="var(--bad)" strokeWidth="2" strokeDasharray="4 3" points={line(o.without)} />
      <text x="30" y={h - 6} fontSize="9" fill="var(--dim)">{x0} wd</text><text x={w - 10} y={h - 6} fontSize="9" textAnchor="end" fill="var(--dim)">{x1} wd</text>
    </svg>
  );
}

export default function F66Qsra({ t, view, k = 0 }) {   // k: the subject (tracked index of the run) every read-out is about
  const { res, pl, buffers } = view, [rows, setRows] = React.useState(null), [prog, setProg] = React.useState(null), [hover, setHover] = React.useState(null), stop = React.useRef(null);
  const [cv, setCv] = React.useState({ view: 'chart', zoom: 'full', density: false }), [group, setGroup] = React.useState('none');
  const post = view.post && view.post.ok ? view.post : null;
  const chart = React.useMemo(() => cdfChart(res, post, { k, zoom: cv.zoom }), [res, post, k, cv.zoom]);
  const shape = React.useMemo(() => detectShape(res, k), [res, k]), tail = React.useMemo(() => tailAnalysis(res, { k }), [res, k]);
  React.useEffect(() => { setRows(null); setProg(null); stop.current = null; return () => { stop.current = null; }; }, [res, k]);
  const compute = async () => {
    if (!pl || !(pl.cfg.events || []).length) return;
    const tok = (stop.current = {}), live = () => stop.current === tok, types = Object.fromEntries(view.setup.events.map(e => [e.id, e.type])), out = [];
    setRows([]); setProg({ done: 0, total: removalPlan(pl.cfg, types).length });
    await removalRun(pl.cfg, res, (cfg) => runPayload({ ...pl, cfg }), { k, types, post, stopped: () => !live(), onStep: (s) => { if (live()) { out.push(s.row); setRows(out.slice()); setProg({ done: s.done, total: s.total }); } } });
    if (live()) setProg(null);
  };
  const ov = rows && hover ? overlayFor(res, rows, hover, k) : null;
  const top = Math.max(1, ...(rows || []).map(r => Math.abs(r.shiftWd || 0))), sh = (x) => (x > 0 ? '-' : '+') + Math.abs(x) + ' wd', cols = post ? 4 : 3;
  const hov = (id) => ({ onMouseEnter: () => setHover(id), onMouseLeave: () => setHover(null), onFocus: () => setHover(id), onBlur: () => setHover(null), tabIndex: 0, style: { cursor: 'default' } });
  const cells = (r) => r.error ? <><td className="n">-</td><td className="n" colSpan={cols - 2}>{r.error}</td></> : (
    <><td className="n">{r.p90Wd} wd</td>
      <td className="n"><span data-testid={'f66-rm-bar-' + r.id} style={{ display: 'inline-block', height: 8, marginRight: 5, width: Math.round(Math.abs(r.shiftWd) / top * 70), background: r.shiftWd > 0 ? MARK.post90 : MARK.pre90 }} />{sh(r.shiftWd)}</td>
      {post ? <td className="n" data-testid={'f66-rm-post-' + r.id} title={r.post ? r.post.p90Wd + ' wd' : ''}>{r.post ? sh(r.post.shiftWd) : '-'}</td> : null}</>
  );
  return (
    <>
      <Sec title={t('ws.qs.c_title')} testid="f66-cdf-sec" right={<Radio value={cv.view} onChange={v => setCv({ ...cv, view: v })} testid="f66-cdf-view" options={['chart', 'grid'].map(v => ({ v, label: t('ws.qs.c_' + v) }))} />}>
        {cv.view === 'chart' ? (
          <>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 4 }}>
              <Radio value={cv.zoom} onChange={v => setCv({ ...cv, zoom: v })} testid="f66-cdf-zoom" options={ZOOMS.map(z => ({ v: z, label: t('ws.qs.c_zoom_' + z) }))} />
              <Check checked={cv.density} onChange={v => setCv({ ...cv, density: v })} label={t('ws.qs.c_density')} testid="f66-cdf-density" />
            </div>
            <Cdf c={chart} density={cv.density} />
          </>
        ) : (
          <table className="c4-tbl" data-testid="f66-cdf-grid"><thead><tr><th>P</th><th className="n">{t('ws.qs.c_pre')}</th>{post ? <><th className="n">{t('ws.qs.c_post')}</th><th className="n">{t('ws.qs.c_delta')}</th></> : null}</tr></thead>
            <tbody>{chart.grid.map(r => <tr key={r.p} data-testid={'f66-cdf-row-' + r.p}><td><b>P{r.p}</b></td><td className="n">{r.preWd} wd</td>{post ? <><td className="n">{r.postWd} wd</td><td className="n">{(r.deltaWd > 0 ? '+' : '') + r.deltaWd} wd</td></> : null}</tr>)}</tbody></table>
        )}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
          {chart.markers.map(m => <span key={m.key} data-testid={'f66-cdf-m-' + m.key} style={{ borderLeft: '3px solid ' + MARK[m.key], paddingLeft: 5, fontSize: 12 }}>{t('ws.qs.c_' + m.key)} <b>{m.wd} wd</b>{cv.view === 'chart' && !m.inRange ? ' ' + t('ws.qs.c_outside') : ''}</span>)}
        </div>
        {post ? null : <div className="c4-note" data-testid="f66-cdf-nopost">{t('ws.qs.c_nopost')}</div>}
      </Sec>
      <Sec title={t('ws.mc.q_shape')} testid="f66-shape">
        <Chip kind={shape.shape === 'bimodal' || shape.shape === 'fat-tailed' ? 'warn' : 'good'}>{t('ws.mc.q_shape_' + shape.shape.replace('-', '_'))}</Chip> <span data-testid="f66-shape-text">{shapeText(shape)}</span>
      </Sec>
      <Sec title={t('ws.mc.q_tail', { p: tail.percentile })} testid="f66-tail">
        {tail.groups.length ? (
          <table className="c4-tbl"><thead><tr><th>{t('ws.mc.q_combo')}</th><th className="n">{t('ws.mc.q_runs')}</th><th className="n" title={t('ws.mc.q_share_tip')}>{t('ws.mc.q_share')}</th><th className="n" title={t('ws.mc.q_base_tip')}>{t('ws.mc.q_base')}</th><th className="n">{t('ws.mc.q_late')}</th></tr></thead>
            <tbody>{tail.groups.map(g => <tr key={g.key} data-testid={'f66-tail-' + g.key}><td><b>{g.key === '(none)' ? t('ws.mc.q_none') : g.ids.join(' + ')}</b></td><td className="n">{g.n}</td><td className="n">{Math.round(g.share * 100)} %</td><td className="n">{Math.round(g.baseShare * 100)} %</td><td className="n">{g.medianLateWd} wd</td></tr>)}</tbody></table>
        ) : <div className="c4-note">{t('ws.mc.q_notail')}</div>}
        {tail.more ? <div className="c4-note">{t('ws.mc.q_more', { n: tail.more })}</div> : null}
      </Sec>
      {buffers ? (
        <Sec title={t('ws.mc.q_buffers')} testid="f66-buffers">
          <div className="c4-note">{t('ws.mc.q_buffers_note', { n: buffers.zeroed.length, wd: buffers.totalWd })}</div>
          {buffers.zeroed.map(b => <div key={b.id} className="c4-row"><b>{b.id}</b><span>{b.name}</span><span className="c4-mono">{b.dur} wd</span></div>)}
        </Sec>
      ) : null}
      <Sec title={t('ws.mc.q_removal')} testid="f66-removal" right={<><Radio value={group} onChange={setGroup} testid="f66-group" options={GROUPINGS.map(g => ({ v: g, label: t('ws.qs.g_' + g) }))} /> <Btn onClick={compute} disabled={!pl || !(pl.cfg.events || []).length || !!prog} data-testid="f66-removal-run">{t('ws.mc.q_removal_run')}</Btn></>}>
        {!pl || !(pl.cfg.events || []).length ? <div className="c4-note">{t('ws.mc.q_removal_none')}</div> : !rows ? <div className="c4-note">{t('ws.mc.q_removal_note')}</div> : (
          <>
            {prog ? <div className="c4-note" data-testid="f66-removal-prog">{t('ws.mc.q_removal_prog', { done: prog.done, total: prog.total })}</div> : null}
            <table className="c4-tbl"><thead><tr><th>{t('ws.mc.q_event')}</th><th className="n">{t('ws.mc.q_p90')}</th><th className="n">{t('ws.mc.q_shift')}</th>{post ? <th className="n">{t('ws.qs.c_post')}</th> : null}</tr></thead>
              <tbody>{groupRemoval(rows, view.setup.events, group).map(g => <React.Fragment key={g.all ? 'ALL' : String(g.type)}>
                {g.type != null ? <tr data-testid={'f66-grp-' + (g.type || 'none')} {...(g.group ? hov(g.group.id) : {})}><th colSpan={g.group ? 1 : cols} style={{ textAlign: 'left' }}>{g.type || t('ws.qs.g_untyped')} · {g.rows.length}</th>{g.group ? cells(g.group) : null}</tr> : null}
                {g.rows.map(r => <tr key={r.id} data-testid={'f66-rm-' + r.id} {...hov(r.id)}><td><b>{r.id === 'ALL' ? t('ws.mc.q_all') : r.kind === 'group' ? t('ws.qs.e_type') + ': ' + r.type : r.id}</b></td>{cells(r)}</tr>)}
              </React.Fragment>)}</tbody></table>
            {ov ? <div style={{ marginTop: 6 }}><Curves o={ov} /><div className="c4-note">{t('ws.mc.q_overlay', { id: ov.id === 'ALL' ? t('ws.mc.q_all') : ov.id })}</div></div> : <div className="c4-note">{t('ws.mc.q_hover')}</div>}
          </>
        )}
      </Sec>
    </>
  );
}
