// F90 PlanLab parity (header tab "PlanLab parity" and workspace window). Rows come from workspace/logic/planlabFeatures.js; the five features added with this
// tab run under their row through workspace/logic/planlabRunners.js. A run reads the project on screen and never edits it.
import React from 'react';
import './c04.css';
import { Sec, Chip, Btn, Kpi, Radio } from './c04kit.jsx';
import { addStrings } from '../../i18n/index.js';
import S from '../../i18n/ws/plparity.js';
import { FEATURES, STATUSES, counts, filterRows, groupByArea, backlog, openTarget } from '../logic/planlabFeatures.js';
import { RUNNERS, inputDefaults } from '../logic/planlabRunners.js';
addStrings(S);

const KIND = { existing: 'good', partial: 'warn', missing: 'bad', added: '' };
const NEW_STYLE = { background: 'var(--ink, #14332C)', color: 'var(--on-ink)' };
const num = (v) => (Number.isInteger(v) ? v.toLocaleString('en-GB') : v.toLocaleString('en-GB', { maximumFractionDigits: 2 }));

const StatusChip = ({ t, status }) => <span className={'c4-chip' + (KIND[status] ? ' ' + KIND[status] : '')} style={status === 'added' ? NEW_STYLE : undefined} data-status={status}>{t('ws.plp.s.' + status)}</span>;

/** the schedule on screen first, then the saved scenarios (their calendars follow the live schedule when they were stored without) */
const scenarioList = (app, live) => [{ name: live.name || '', project: live }]
  .concat((app.scenarios || []).filter(s => s && s.project).map(s => ({ name: s.name, project: { ...s.project, calendars: s.project.calendars || live.calendars } })));

function Runner({ api, id }) {
  const t = api.t, runner = RUNNERS[id], live = api.project();
  const [vals, setVals] = React.useState(() => (live ? inputDefaults(runner, live) : {}));
  const [out, setOut] = React.useState(null), [busy, setBusy] = React.useState(false);
  const cell = (v) => (typeof v === 'string' && v.startsWith('ws.') ? t(v) : typeof v === 'boolean' ? t(v ? 'ws.plp.yes' : 'ws.plp.no') : typeof v === 'number' ? num(v) : v == null ? '—' : String(v));
  const acts = live ? live.activities.filter(a => a.kind !== 'WBS' && a.kind !== 'LOE' && a.status !== 'Complete' && a.actStart == null) : [];
  const run = () => {
    setBusy(true);
    setTimeout(() => { // let the "Running" label paint first: the mobilisation search takes a moment
      let r;
      try { r = live ? runner.run(live, vals, { scenarios: scenarioList(api.app, live) }) : { ok: false, error: 'ws.plp.err.no_cpm' }; } catch (e) { r = { ok: false, error: (e && e.message) || String(e) }; }
      setOut(r); setBusy(false);
    }, 20);
  };
  return (
    <div data-testid={'f90-runner-' + id} style={{ display: 'grid', gap: 8, marginTop: 8 }}>
      <div className="c4-note">{t('ws.plp.r.' + id + '.about')}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
        {runner.inputs.map(i => (
          <label key={i.key} className="c4-field">
            {t('ws.plp.r.' + id + '.in_' + i.key)}
            {i.kind === 'act'
              ? <select value={vals[i.key] || ''} onChange={e => setVals({ ...vals, [i.key]: e.target.value })} data-testid={'f90-in-' + id + '-' + i.key}>
                {acts.length ? acts.map(a => <option key={a.id} value={a.id}>{a.id + ' ' + a.name}</option>) : <option value="">{t('ws.plp.none_act')}</option>}
              </select>
              : <input type="number" min={i.min} max={i.max} step={i.step} value={vals[i.key]} onChange={e => setVals({ ...vals, [i.key]: e.target.value })} data-testid={'f90-in-' + id + '-' + i.key} style={{ width: 110 }} />}
          </label>
        ))}
        <Btn kind="primary" disabled={busy || !live} onClick={run} data-testid={'f90-run-' + id}>{busy ? t('ws.plp.running') : t('ws.plp.run')}</Btn>
      </div>
      {out ? (
        <div data-testid={'f90-result-' + id} aria-live="polite">
          {!out.ok ? <Chip kind="bad" testid={'f90-error-' + id}>{cell(out.error)}</Chip> : (
            <>
              <div className="c4-kpis" style={{ marginBottom: 8 }}>
                {out.kpis.map(k => <Kpi key={k.key} label={t('ws.plp.r.' + id + '.k_' + k.key)} value={cell(k.value)} testid={'f90-kpi-' + id + '-' + k.key} />)}
              </div>
              <table className="c4-tbl">
                <thead><tr>{out.cols.map(c => <th key={c} className={typeof (out.rows[0] || {})[c] === 'number' ? 'n' : ''}>{t('ws.plp.r.' + id + '.c_' + c)}</th>)}</tr></thead>
                <tbody>{out.rows.map((r, n) => <tr key={n}>{out.cols.map(c => <td key={c} className={typeof r[c] === 'number' ? 'n' : ''}>{cell(r[c])}</td>)}</tr>)}</tbody>
              </table>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

function Row({ api, r, open, toggle }) {
  const t = api.t, target = openTarget(r), hasRunner = !!RUNNERS[r.id];
  const go = () => (target.tab ? api.goTab(target.tab) : api.open(target.feature));
  const detail = r.status === 'partial' ? { label: t('ws.plp.gap'), text: t('ws.plp.g.' + r.id) } : r.status === 'missing' ? { label: t('ws.plp.why'), text: t('ws.plp.w.' + r.id) } : null;
  return (
    <div className="c4-row" data-testid={'f90-row-' + r.id} data-status={r.status} style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <span style={{ minWidth: 78 }}><StatusChip t={t} status={r.status} /></span>
      <div style={{ flex: '1 1 320px', minWidth: 0 }}>
        <button type="button" className="c4-btn link" aria-expanded={open} onClick={toggle} data-testid={'f90-toggle-' + r.id} style={{ textAlign: 'left', whiteSpace: 'normal', padding: 0 }}>{t('ws.plp.t.' + r.id)}</button>
        {r.prd ? <span className="c4-key"> {r.prd}</span> : null}
        {r.status === 'missing' ? <span className="c4-key"> {t('ws.plp.effort')} {t('ws.plp.e.' + r.effort)} · {t('ws.plp.value')} {t('ws.plp.val.' + r.value)}</span> : null}
        {open ? (
          <div data-testid={'f90-detail-' + r.id} style={{ display: 'grid', gap: 4, marginTop: 4 }}>
            {detail ? <div className="c4-note"><b>{detail.label}:</b> {detail.text}</div> : null}
            {r.evidence && r.evidence.length ? <div className="c4-key">{t('ws.plp.evidence')}: {r.evidence.join(', ')}</div> : null}
            {r.suite ? <div className="c4-key">{t('ws.plp.suite')}: {r.suite}</div> : null}
            {hasRunner ? <Runner api={api} id={r.id} /> : null}
          </div>
        ) : null}
      </div>
      <span style={{ display: 'flex', gap: 6 }}>
        {hasRunner ? <Btn onClick={toggle} data-testid={'f90-try-' + r.id}>{open ? t('ws.plp.hide') : t('ws.plp.try')}</Btn> : null}
        {target && target.feature !== 'F90' ? <Btn onClick={go} {...api.tip(t('ws.plp.open_t'))} data-testid={'f90-open-' + r.id}>{t('ws.plp.open')}</Btn> : null}
      </span>
    </div>
  );
}

export default function F90Window({ api }) {
  const t = api.t, prefs = api.prefs('F90');
  const [filter, setFilter] = React.useState(() => { const f = prefs.get('filter', 'all'); return STATUSES.includes(f) ? f : 'all'; });
  const [openIds, setOpenIds] = React.useState([]);
  const c = counts(FEATURES), rows = filterRows(FEATURES, filter), groups = groupByArea(rows);
  const pick = (v) => { setFilter(v); prefs.set('filter', v); };
  const toggle = (id) => setOpenIds(o => (o.includes(id) ? o.filter(x => x !== id) : [...o, id]));
  const options = [{ v: 'all', label: t('ws.plp.all') + ' ' + c.total }].concat(STATUSES.map(s => ({ v: s, label: t('ws.plp.s.' + s) + ' ' + c[s] })));
  return (
    <div className="c4" data-testid="f90" data-help="F90">
      <div className="c4-head">
        <span className="c4-title">{t('ws.plp.title')}</span>
        <span className="c4-sub" data-testid="f90-count-total">{c.total} {t('ws.plp.total')}</span>
        {STATUSES.map(s => <span key={s} data-testid={'f90-count-' + s}><StatusChip t={t} status={s} /> <b className="c4-mono">{c[s]}</b></span>)}
        <span className="c4-grow" />
        <span className="c4-sub">{t('ws.plp.filter')}</span>
        <Radio value={filter} onChange={pick} testid="f90-filter" options={options} />
      </div>
      <div className="c4-body">
        <div className="c4-note">{t('ws.plp.intro')}</div>
        <div className="c4-note" data-testid="f90-day-grid">{t('ws.plp.day_grid')}</div>
        {groups.length ? groups.map(g => (
          <Sec key={g.area} title={t('ws.plp.a.' + g.area) + ' (' + g.rows.length + ')'} testid={'f90-area-' + g.area}>
            {g.rows.map(r => <Row key={r.id} api={api} r={r} open={openIds.includes(r.id)} toggle={() => toggle(r.id)} />)}
          </Sec>
        )) : <div className="c4-note" data-testid="f90-none">{t('ws.plp.none')}</div>}
        {filter === 'all' || filter === 'missing' ? (
          <Sec title={t('ws.plp.backlog')} testid="f90-backlog">
            <div className="c4-note">{t('ws.plp.backlog_note')}</div>
            <table className="c4-tbl">
              <tbody>
                {backlog(FEATURES).map((r, n) => (
                  <tr key={r.id} data-testid={'f90-backlog-' + r.id}>
                    <th scope="row" className="n">{n + 1}</th>
                    <td>{t('ws.plp.t.' + r.id)}<div className="c4-note">{t('ws.plp.w.' + r.id)}</div></td>
                    <td><Chip kind="warn">{t('ws.plp.e.' + r.effort)}</Chip></td>
                    <td><Chip>{t('ws.plp.val.' + r.value)}</Chip></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Sec>
        ) : null}
      </div>
    </div>
  );
}
