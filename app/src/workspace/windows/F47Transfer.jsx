// I-01 (RPT-002) "Transfer data to results statistics": a dialog of the F47 window. One run (CPM on screen, levelled plan, last Monte Carlo run) is written as one row of
// the results statistics store (project.ext.F47.stats; logic/resultsStats.js). The write goes through api.setExt, so undo, version save and the viewer refusal apply.
import React from 'react';
import * as RSt from '../logic/resultsStats.js';
import { Chip, Btn, Sec, Check } from './c10kit.jsx';
import { Dialog, Select } from './imexKit.jsx';

const n0 = (v) => (v == null ? '—' : Math.round(v).toLocaleString('en-US'));

/** the table of the stored rows (and the row about to be added, when given) */
export function StatsTable({ t, rows, adding, testid = 'f47-stats-store' }) {
  const all = adding ? [...rows.filter(r => r.label.trim().toLowerCase() !== adding.label.trim().toLowerCase()), { ...adding, _new: true }] : rows;
  return (
    <div className="c10-tbl-wrap">
      <table className="c4-tbl" data-testid={testid}>
        <thead><tr><th scope="col">{t('ws.imx.st_row')}</th><th scope="col">{t('ws.imx.st_taken')}</th><th scope="col">{t('ws.imx.st_finish')}</th><th scope="col" className="n">{t('ws.imx.st_dur')}</th><th scope="col" className="n">{t('ws.imx.st_cost')}</th><th scope="col" className="n">{t('ws.imx.st_crit')}</th></tr></thead>
        <tbody>
          {all.map((r, i) => (
            <tr key={r.id + i} className={r._new ? 'sel' : ''} data-testid={'f47-stats-row-' + i}>
              <td>{r._new ? <b>+ {r.label}</b> : r.label} {r._new ? <Chip kind="good">{t('ws.imx.st_new')}</Chip> : null}</td>
              <td>{RSt.fmtDate(r.taken)}</td><td className="imx-mono">{RSt.fmtDate(r.finish)}</td>
              <td className="n">{r.durWd != null ? r.durWd : '—'}</td><td className="n">{n0(r.cost)}</td><td className="n">{r.critical ? r.critical.n : '—'}</td>
            </tr>))}
        </tbody>
      </table>
    </div>
  );
}

export default function F47Transfer({ api, ctx, rows, onClose, onSaved }) {
  const t = api.t, can = api.role() !== 'viewer', takenIso = RSt.takenOf();
  const name = (ctx.project && ctx.project.name) || 'Project';
  const [source, setSource] = React.useState('cpm');
  const [label, setLabel] = React.useState(() => RSt.defaultLabel(name, 'cpm', takenIso));
  const [touched, setTouched] = React.useState(false);
  const [inc, setInc] = React.useState(() => new Set(['finish', 'duration', 'cost', 'critical', 'peaks']));
  const av = Object.fromEntries(RSt.SOURCES.map(s => [s, RSt.availability(s, ctx)]));
  const pickSource = (s) => {
    if (!av[s].ok) return;
    setSource(s);
    if (!touched) setLabel(RSt.defaultLabel(name, s, takenIso));
    setInc(cur => { const n = new Set(cur); if (s === 'mc') n.add('p'); else n.delete('p'); return n; });
  };
  const ls = RSt.labelState(rows, label);
  const vals = av[source].ok ? RSt.valuesOf(source, ctx) : null;
  const row = vals ? RSt.buildRow(source, ctx, { label: label || ' ', include: [...inc], takenIso, by: api.role() }) : null;
  const toggle = (k, on) => setInc(cur => { const n = new Set(cur); if (on) n.add(k); else n.delete(k); return n; });
  const [err, setErr] = React.useState('');
  const blocked = !can ? t('ws.imx.tr_viewer') : !av[source].ok ? t('ws.imx.av_' + av[source].reason) : '';
  const go = (replace) => {
    if (!row || blocked) return;
    const r = RSt.addRow(rows, row, { replace });
    if (r.error) { setErr(t('ws.imx.err_' + r.error)); return; }
    const res = api.setExt('F47', RSt.withStats(api.ext('F47'), r.stats), t('ws.imx.tr_label', { label: row.label }));
    if (res && res.ok === false) { setErr(String(res.error)); return; }
    api.log('report', t('ws.imx.tr_title'), t('ws.imx.tr_log', { label: row.label, source: t('ws.imx.src_' + source) }));
    api.toast(t('ws.imx.tr_done', { label: row.label }));
    onSaved(r.stats);
  };
  const V = (k) => {
    if (!vals) return '';
    if (k === 'finish') return RSt.fmtDate(vals.finish);
    if (k === 'duration') return vals.durWd + ' wd · ' + vals.durD + ' d';
    if (k === 'cost') return vals.cost.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (k === 'critical') return vals.critical ? vals.critical.n + ' / ' + vals.critical.of : t('ws.imx.v_na');
    if (k === 'peaks') return vals.peaks.map(p => p.id + ' ' + p.peak + '/' + p.cap).join(' · ') || '—';
    return vals.p ? 'P50 ' + vals.p[50] + ' wd · P80 ' + vals.p[80] + ' wd' : t('ws.imx.v_need_mc');
  };
  const items = [['finish', 'v_finish'], ['duration', 'v_duration'], ['cost', 'v_cost'], ['critical', 'v_critical'], ['peaks', 'v_peaks'], ['p', 'v_p']];
  return (
    <Dialog title={t('ws.imx.tr_title')} sub={name} chip={<Chip kind="na" testid="tr-chip">{t('ws.imx.src_' + source)}</Chip>} onClose={onClose} testid="f47-transfer">
      <Sec title={t('ws.imx.tr_s1')}>
        <div className="imx-row">
          <label className="imx-lab">{t('ws.imx.tr_source')}
            <Select value={source} onChange={pickSource} label={t('ws.imx.tr_source')} testid="tr-source" options={RSt.SOURCES.map(s => ({ v: s, label: t('ws.imx.src_' + s) + (av[s].ok ? '' : ' (' + t('ws.imx.av_' + av[s].reason) + ')'), off: !av[s].ok }))} />
          </label>
          <label className="imx-lab">{t('ws.imx.tr_label_f')}
            <input className="c10-input" value={label} size={26} onChange={(e) => { setLabel(e.target.value); setTouched(true); setErr(''); }} aria-invalid={!ls.ok} aria-describedby="tr-label-msg" data-testid="tr-label" />
          </label>
        </div>
        {!ls.ok ? (
          <div className="imx-fail" id="tr-label-msg" role="alert" data-testid="tr-label-msg">
            {ls.reason === 'empty' ? t('ws.imx.err_empty') : t('ws.imx.err_exists')}
            {ls.reason === 'exists' ? <> <Btn tip="ws.imx.tip_replace" onClick={() => go(true)} disabled={!!blocked} testid="tr-replace">{t('ws.imx.tr_replace')}</Btn></> : null}
          </div>) : <span id="tr-label-msg" />}
      </Sec>
      <Sec title={t('ws.imx.tr_s2')}>
        {items.map(([k, lk]) => <Check key={k} checked={inc.has(k) && !(k === 'p' && source !== 'mc')} off={(k === 'p' && source !== 'mc') || (k === 'critical' && vals && !vals.critical)} onChange={(on) => toggle(k, on)} label={t('ws.imx.' + lk)} sub={V(k)} testid={'tr-v-' + k} />)}
      </Sec>
      <Sec title={t('ws.imx.tr_s3')}>
        {rows.length || row ? <StatsTable t={t} rows={rows} adding={row && ls.ok ? row : null} /> : <div className="c10-note">{t('ws.imx.tr_empty')}</div>}
      </Sec>
      {blocked ? <div className="c10-note" role="status" data-testid="tr-blocked">{blocked}</div> : null}
      {err ? <div className="imx-fail" role="alert" data-testid="tr-err">{err}</div> : null}
      <div className="imx-acts">
        <Btn tip="ws.imx.tip_go" kind="primary" onClick={() => go(false)} disabled={!!blocked || !ls.ok} testid="tr-go">{t('ws.imx.tr_go', { n: 1 })}</Btn>
        <Btn tip="ws.imx.tip_cancel" onClick={onClose} testid="tr-cancel">{t('ws.imx.cancel')}</Btn>
        <span className="c4-grow" />
        <Btn tip="ws.imx.tip_open_stats" kind="link" onClick={onClose} testid="tr-open-stats">{t('ws.imx.tr_open')}</Btn>
      </div>
    </Dialog>
  );
}
