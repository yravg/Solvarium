// F131 Time to CD (XLG-175..178, board 63): one row per open CD with the forecast and float of every schedule (P6, Spider, Excel, AIRL and
// the open schedule when a CD milestone maps to one of its activities), days left to the driver's data date, time used against progress and
// the countdown band; the Driver picker (saved on the project, shared with F130 / F132); a large countdown for the selected CD, the spread
// between sources, the driving path into its milestone with drag (click selects it in the Gantt), and the interfaces that move a CD.
// Numbers: analysis/xlg/cdMonitor.js; live path: workspace/logic/xlgContract.js livePath on the engine's CPM.
import React from 'react';
import { monitorRows, sourceSpread, drivingPath, interfaces } from '../../analysis/xlg/cdMonitor.js';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/xlgcd.json' with { type: 'json' };
import { contractOf, saveState, withOpenSchedule, driverOf, liveTarget, livePath, dmy } from '../logic/xlgContract.js';
import { useAppRev, Sec, Kpi, Chip, Radio, Bar, signed, showInGantt } from './c08kit.jsx';
import { useHostScroll } from '../logic/hostView.js';
import { keyActivate } from '../../util/keyActivate.js';

addStrings(strings);
// one CPM re-solve per path activity: keep the path per solved CPM and target, so a re-render does not re-solve
const PATHS = new WeakMap();
const cachedPath = (E, project, cpm, day0, target) => {
  const per = PATHS.get(cpm) || new Map(), k = day0 + '|' + target;
  if (!per.has(k)) per.set(k, livePath(E, project, cpm, day0, target));
  PATHS.set(cpm, per);
  return per.get(k);
};
const BAND = { overdue: ['bad', 'overdue'], '<=30': ['warn', 'le30'], '31-90': ['na', 'mid'], '>90': ['good', 'gt90'] };

const SECTIONS = { countdown: 'f131-count', forecast: 'f131-mon', driver: 'f131-driver', path: 'f131-path' };

export default function F131Window({ api, props }) {
  useAppRev(api);
  const box = useHostScroll(props, SECTIONS);
  const t = api.t, { contract: base, demo, state } = contractOf(api), app = api.app || {}, project = api.project(), cpm = api.cpm(), day0 = app.day0ISO && app.day0ISO();
  const contract = React.useMemo(() => withOpenSchedule(base, project, cpm, day0, { label: t('ws.xlgcd.open_src'), stamp: app.calcStamp ? app.calcStamp() : '' }), [base, project, cpm, day0]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sel, setSel] = React.useState('F#2/CD2');
  const [err, setErr] = React.useState('');
  const [, bump] = React.useReducer((n) => n + 1, 0); // setExt is not React state: re-read the saved driver
  const driver = driverOf(contract, state);
  let m;
  try { m = monitorRows(contract, { driver }); } catch (e) { m = { error: (e && e.message) || String(e) }; }
  const wrap = (body) => <div className="c4" data-testid="f131" data-help="F131" ref={box}><div className="c4-body">{body}</div></div>;
  if (m.error) return wrap(<div className="c4-note c4-bad" role="alert" data-testid="f131-error">{m.error}</div>);
  if (!m.rows.length) return wrap(<div className="c4-note" data-testid="f131-empty">{t('ws.xlgcd.no_open')}</div>);
  const cur = m.rows.find((r) => r.key === sel) || m.rows[0], spread = sourceSpread([cur])[0], ifc = interfaces(contract, { driver });
  const target = liveTarget(contract, project, cur.key);
  let path = null, pathErr = '';
  try { path = target && cpm ? cachedPath(api.engine(), project, cpm, day0, target) : contract.paths && contract.paths[cur.key] ? drivingPath(contract.paths[cur.key], contract.paths[cur.key][0].id) : null; }
  catch (e) { pathErr = (e && e.message) || String(e); }
  const pickDriver = (v) => { const r = saveState(api, state, { driver: v }, t('ws.xlgcd.driver_set', { d: v })); setErr(r && r.ok === false ? r.error : ''); bump(); };
  const pct = (v) => (v == null ? '—' : Math.round(v * 100) + ' %');
  return (
    <div className="c4" data-testid="f131" data-help="F131" ref={box}>
      <div className="c4-head">
        <span className="c4-title">{t('ws.xlgcd.f131_title')}</span>
        <span className="c4-sub">{contract.name} · {t('ws.xlgcd.data_date', { d: dmy(m.dataDate) })}</span>
      </div>
      <div className="c4-body">
        {demo ? <div className="c4-note" data-testid="f131-demo">{t('ws.xlgcd.demo')}</div> : null}
        <Sec title={t('ws.xlgcd.driver')} testid="f131-driver">
          <Radio value={driver} onChange={pickDriver} testid="f131-drv" options={contract.sources.map((s) => ({ v: s.id, label: s.label, sub: [s.status, s.file, t('ws.xlgcd.data_date', { d: dmy(s.dataDate) })].filter(Boolean).join(' · '), title: s.stamp }))} />
          {err ? <div className="c4-note c4-bad" role="alert">{err}</div> : null}
        </Sec>
        <Sec title={t('ws.xlgcd.mon_title')} testid="f131-mon">
          <table className="c4-tbl"><thead><tr><th>{t('ws.xlgcd.c_cd')}</th><th>{t('ws.xlgcd.c_required')}</th>
            {contract.sources.map((s) => <th key={s.id} title={s.stamp}>{s.label}</th>)}<th>{t('ws.xlgcd.m_float')}</th><th>{t('ws.xlgcd.m_left')}</th><th>{t('ws.xlgcd.m_used')}</th><th>{t('ws.xlgcd.m_band')}</th></tr></thead>
            <tbody>{m.rows.map((r) => (
              <tr key={r.key} className={r.key === cur.key ? 'c4-sel' : ''} onClick={() => setSel(r.key)} title={t('ws.xlgcd.row_tip')} style={{ cursor: 'pointer' }} data-testid={'f131-row-' + r.key} tabIndex={0} onKeyDown={keyActivate(() => setSel(r.key))} aria-selected={r.key === cur.key}>
                <td className="c4-mono">{r.key}</td><td className="n">{dmy(r.required)}</td>
                {r.forecasts.map((f) => <td key={f.source} className="n" style={f.source === driver ? { fontWeight: 600 } : null} data-testid={'f131-fc-' + f.source}>{f.finish ? dmy(f.finish) + ' (' + signed(f.float) + ')' : '—'}</td>)}
                <td className="n" data-testid="f131-float">{signed(r.float)}</td><td className="n" data-testid="f131-left">{r.left < 0 ? '−' + -r.left : r.left}</td>
                <td style={{ minWidth: 110 }}><Bar pct={Math.min(100, r.used * 100)} /> <span className="c4-muted">{pct(r.used)} / {pct(r.progress)}</span></td>
                <td><Chip kind={BAND[r.band][0]} testid="f131-band">{t('ws.xlgcd.band_' + BAND[r.band][1])}</Chip></td></tr>))}</tbody></table>
        </Sec>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <Sec title={cur.key + (cur.milestone ? ' · ' + cur.milestone : '')} testid="f131-count">
            <div className="c4-kpis">
              <Kpi label={t('ws.xlgcd.m_left')} value={<span style={{ fontSize: 28 }} data-testid="f131-big">{cur.left < 0 ? '−' + -cur.left : cur.left}</span>} sub={t('ws.xlgcd.to_req', { d: dmy(cur.required) })} />
              <Kpi label={t('ws.xlgcd.m_used')} value={pct(cur.used)} sub={t('ws.xlgcd.vs_prog', { p: pct(cur.progress) })} />
              <Kpi label={t('ws.xlgcd.spread')} value={spread.spread == null ? '—' : spread.spread + ' d'} sub={spread.earliest ? dmy(spread.earliest) + ' – ' + dmy(spread.latest) : ''} testid="f131-spread" />
            </div>
            <table className="c4-tbl"><tbody>{cur.forecasts.map((f) => { const s = contract.sources.find((x) => x.id === f.source); return (
              <tr key={f.source}><td>{s.label}</td><td className="n">{dmy(f.finish)}</td><td className="n">{signed(f.float)}</td><td className="c4-stamp">{s.stamp}</td></tr>); })}</tbody></table>
          </Sec>
          <Sec title={t('ws.xlgcd.path_title', { src: target ? t('ws.xlgcd.open_src') : (contract.sources.find((s) => s.id === 'p6') || {}).label || '' })} testid="f131-path">
            {pathErr ? <div className="c4-note c4-bad" role="alert">{pathErr}</div> : !path ? <div className="c4-muted">{t('ws.xlgcd.no_path')}</div> : (
              <table className="c4-tbl"><thead><tr><th>{t('ws.xlgcd.p_act')}</th><th>{t('ws.xlgcd.p_finish')}</th><th>{t('ws.xlgcd.p_tf')}</th><th>{t('ws.xlgcd.p_drag')}</th></tr></thead>
                <tbody>{path.map((a) => (
                  <tr key={a.id} onClick={() => showInGantt(api, [a.id])} title={t('ws.xlgcd.path_tip')} style={{ cursor: 'pointer' }} data-testid={'f131-path-' + a.id} tabIndex={0} onKeyDown={keyActivate(() => showInGantt(api, [a.id]))}>
                    <td><span className="c4-mono">{a.id}</span> {a.name}</td><td className="n">{dmy(a.finish)}</td><td className="n">{signed(a.tf)}</td><td className="n">{a.drag == null ? '—' : a.drag}</td></tr>))}</tbody></table>)}
          </Sec>
        </div>
        <Sec title={t('ws.xlgcd.ifc_title')} testid="f131-ifc">
          <table className="c4-tbl"><tbody>
            {ifc.interchange ? <tr data-testid="f131-rft"><td>{t('ws.xlgcd.ifc_rft', { l: ifc.interchange.label, o: ifc.interchange.other })}</td><td className="n">{dmy(ifc.interchange.rftDue)}</td>
              <td>{ifc.interchange.margin == null ? '—' : <Chip kind={ifc.interchange.margin < 0 ? 'bad' : 'good'}>{t('ws.xlgcd.margin', { n: ifc.interchange.margin })}</Chip>}</td></tr> : null}
            {ifc.storage ? <tr data-testid="f131-storage"><td>{t('ws.xlgcd.ifc_storage', { i: ifc.storage.item, n: ifc.storage.freeDays })}</td><td className="n">{dmy(ifc.storage.freeEnd)}</td>
              <td>{ifc.storage.paid == null ? '—' : <Chip kind={ifc.storage.paid > 0 ? 'warn' : 'good'}>{t('ws.xlgcd.paid', { n: ifc.storage.paid, d: dmy(ifc.storage.freeEnd) })}</Chip>}</td></tr> : null}
            {ifc.seasonal ? ifc.seasonal.cds.filter((c) => c.inside).map((c) => <tr key={c.key} data-testid={'f131-season-' + c.key}><td>{t('ws.xlgcd.ifc_season', { cd: c.key, f: ifc.seasonal.from, to: ifc.seasonal.to, cl: ifc.seasonal.clause })}</td><td className="n">{dmy(c.required)}</td>
              <td><Chip kind="warn">{t('ws.xlgcd.inside')}</Chip>{ifc.seasonal.status === 'draft' ? <> <Chip kind="warn" title={t('ws.xlgcd.draft_tip')}>{t('ws.xlgcd.draft')}</Chip></> : null}</td></tr>) : null}
          </tbody></table>
        </Sec>
      </div>
    </div>
  );
}
