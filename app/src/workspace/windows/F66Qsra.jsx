// F66 results read-outs from analysis/risk/qsra.js: the shape of the finish distribution (QSR-011), the tail by risk combination (QSR-010), the time buffers
// left out of the run (QSR-009), and the removal curves (QSR-007): one row per risk event, hover a row to overlay the curve without it on the base curve.
import React from 'react';
import { detectShape, shapeText, tailAnalysis, removalSteps, overlayFor } from '../../analysis/risk/qsra.js';
import { Sec, Btn, Chip } from './c09kit.jsx';

function Curves({ o, w = 360, h = 130 }) {
  const all = [...o.base, ...o.without], x0 = Math.min(...all.map(p => p.wd)), x1 = Math.max(...all.map(p => p.wd)), X = (v) => 30 + (x1 === x0 ? 0.5 : (v - x0) / (x1 - x0)) * (w - 40), Y = (p) => 8 + (1 - p) * (h - 28);
  const line = (pts) => pts.map(p => X(p.wd) + ',' + Y(p.p)).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ maxWidth: w }} data-testid="f66-overlay">
      <polyline fill="none" stroke="#14332C" strokeWidth="2" points={line(o.base)} />
      <polyline fill="none" stroke="#D9482B" strokeWidth="2" strokeDasharray="4 3" points={line(o.without)} />
      <text x="30" y={h - 6} fontSize="9" fill="#8A8264">{x0} wd</text><text x={w - 10} y={h - 6} fontSize="9" textAnchor="end" fill="#8A8264">{x1} wd</text>
    </svg>
  );
}

export default function F66Qsra({ t, view }) {
  const { res, pl, buffers } = view, [rows, setRows] = React.useState(null), [prog, setProg] = React.useState(null), [hover, setHover] = React.useState(null), stop = React.useRef(false);
  const shape = React.useMemo(() => detectShape(res), [res]), tail = React.useMemo(() => tailAnalysis(res), [res]);
  React.useEffect(() => { setRows(null); setProg(null); stop.current = true; return () => { stop.current = true; }; }, [res]);
  const compute = async () => {
    if (!pl || !(pl.cfg.events || []).length) return;
    stop.current = false; setRows([]); setProg({ done: 0, total: pl.cfg.events.length + 1 });
    const out = [];
    for (const s of removalSteps(pl.project, pl.cfg, pl.opts, res)) {
      if (stop.current) return;
      out.push(s.row); setRows(out.slice()); setProg({ done: s.done, total: s.total });
      await new Promise(r => setTimeout(r, 0)); // let the page draw between runs
    }
    setProg(null);
  };
  const ov = rows && hover ? overlayFor(res, rows, hover) : null;
  return (
    <>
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
      <Sec title={t('ws.mc.q_removal')} testid="f66-removal" right={<Btn onClick={compute} disabled={!pl || !(pl.cfg.events || []).length || !!prog} data-testid="f66-removal-run">{t('ws.mc.q_removal_run')}</Btn>}>
        {!pl || !(pl.cfg.events || []).length ? <div className="c4-note">{t('ws.mc.q_removal_none')}</div> : !rows ? <div className="c4-note">{t('ws.mc.q_removal_note')}</div> : (
          <>
            {prog ? <div className="c4-note" data-testid="f66-removal-prog">{t('ws.mc.q_removal_prog', { done: prog.done, total: prog.total })}</div> : null}
            <table className="c4-tbl"><thead><tr><th>{t('ws.mc.q_event')}</th><th className="n">{t('ws.mc.q_p90')}</th><th className="n">{t('ws.mc.q_shift')}</th></tr></thead>
              <tbody>{rows.map(r => <tr key={r.id} data-testid={'f66-rm-' + r.id} onMouseEnter={() => setHover(r.id)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(r.id)} onBlur={() => setHover(null)} tabIndex={0} style={{ cursor: 'default' }}><td><b>{r.id === 'ALL' ? t('ws.mc.q_all') : r.id}</b></td><td className="n">{r.error ? '-' : r.p90Wd + ' wd'}</td><td className="n">{r.error ? r.error : (r.shiftWd > 0 ? '-' : '+') + Math.abs(r.shiftWd) + ' wd'}</td></tr>)}</tbody></table>
            {ov ? <div style={{ marginTop: 6 }}><Curves o={ov} /><div className="c4-note">{t('ws.mc.q_overlay', { id: ov.id === 'ALL' ? t('ws.mc.q_all') : ov.id })}</div></div> : <div className="c4-note">{t('ws.mc.q_hover')}</div>}
          </>
        )}
      </Sec>
    </>
  );
}
