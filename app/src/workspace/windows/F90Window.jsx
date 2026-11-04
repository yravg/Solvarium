// F90 PlanLab parity (header tab "PlanLab parity" and workspace window). Rows come from workspace/logic/planlabFeatures.js; the five features added with this
// tab run under their row through workspace/logic/planlabRunners.js. A run reads the project on screen and never edits it.
import React from 'react';
import './c04.css';
import './f90.css';
import { KpiBand, KpiTile, Select, StatusPill, Table, Tabs, Th } from '../../design/ui';
import { addStrings } from '../../i18n/index.js';
import S from '../../i18n/ws/plparity.js';
import { FEATURES, STATUSES, counts, filterRows, groupByArea, backlog, openTarget } from '../logic/planlabFeatures.js';
import { RUNNERS, inputDefaults } from '../logic/planlabRunners.js';
addStrings(S);

const TONE = { existing: 'ok', partial: 'warn', missing: 'bad' };
const num = (v) => (Number.isInteger(v) ? v.toLocaleString('en-GB') : v.toLocaleString('en-GB', { maximumFractionDigits: 2 }));

const StatusChip = ({ t, status }) => <StatusPill tone={TONE[status]} dot={false}>{t('ws.plp.s.' + status)}</StatusPill>;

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
    <div data-testid={'f90-runner-' + id} style={{ display: 'grid', gap: 8 }}>
      <div className="c4-note">{t('ws.plp.r.' + id + '.about')}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
        {runner.inputs.map(i => (
          <label key={i.key} className="c4-field">
            {t('ws.plp.r.' + id + '.in_' + i.key)}
            {i.kind === 'act'
              ? <Select value={vals[i.key] || ''} onChange={e => setVals({ ...vals, [i.key]: e.target.value })} data-testid={'f90-in-' + id + '-' + i.key} style={{ width: 220 }}>
                {acts.length ? acts.map(a => <option key={a.id} value={a.id}>{a.id + ' ' + a.name}</option>) : <option value="">{t('ws.plp.none_act')}</option>}
              </Select>
              : <input type="number" min={i.min} max={i.max} step={i.step} value={vals[i.key]} onChange={e => setVals({ ...vals, [i.key]: e.target.value })} data-testid={'f90-in-' + id + '-' + i.key} style={{ width: 110 }} />}
          </label>
        ))}
        <button type="button" className="btn primary sm" disabled={busy || !live} onClick={run} data-testid={'f90-run-' + id}>{busy ? t('ws.plp.running') : t('ws.plp.run')}</button>
      </div>
      {out ? (
        <div data-testid={'f90-result-' + id} aria-live="polite">
          {!out.ok ? <StatusPill tone="bad" testid={'f90-error-' + id}>{cell(out.error)}</StatusPill> : (
            <>
              <KpiBand cols={out.kpis.length} label={t('ws.plp.r.' + id + '.about')}>
                {out.kpis.map(k => <KpiTile key={k.key} label={t('ws.plp.r.' + id + '.k_' + k.key)} value={cell(k.value)} testid={'f90-kpi-' + id + '-' + k.key} />)}
              </KpiBand>
              <Table label={t('ws.plp.r.' + id + '.about')} dense>
                <thead><tr>{out.cols.map(c => <Th key={c} num={typeof (out.rows[0] || {})[c] === 'number'}>{t('ws.plp.r.' + id + '.c_' + c)}</Th>)}</tr></thead>
                <tbody>{out.rows.map((r, n) => <tr key={n}>{out.cols.map(c => <td key={c} className={typeof r[c] === 'number' ? 'num' : undefined}>{cell(r[c])}</td>)}</tr>)}</tbody>
              </Table>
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
  const name = t('ws.plp.t.' + r.id);
  return (
    <>
      <tr data-testid={'f90-row-' + r.id} data-status={r.status}>
        <td><StatusChip t={t} status={r.status} /></td>
        <td title={name}><button type="button" className="f90-name" aria-expanded={open} onClick={toggle} data-testid={'f90-toggle-' + r.id}>{name}</button></td>
        <td className="f90-m">{r.prd || null}</td>
        <td className="f90-m">{r.status === 'missing' ? t('ws.plp.effort') + ' ' + t('ws.plp.e.' + r.effort) + ' · ' + t('ws.plp.value') + ' ' + t('ws.plp.val.' + r.value) : null}</td>
        <td className="num">
          {hasRunner ? <button type="button" className="btn sm" onClick={toggle} data-testid={'f90-try-' + r.id}>{open ? t('ws.plp.hide') : t('ws.plp.try')}</button> : null}
          {target && target.feature !== 'F90' ? <button type="button" className="btn ghost sm f90-open" onClick={go} {...api.tip(t('ws.plp.open_t'))} data-testid={'f90-open-' + r.id}>{t('ws.plp.open')}</button> : null}
        </td>
      </tr>
      {open ? (
        <tr className="f90-detail"><td colSpan={5} data-testid={'f90-detail-' + r.id}>
          {detail ? <p><b>{detail.label}:</b> {detail.text}</p> : null}
          {r.evidence && r.evidence.length || r.suite ? <p className="f90-m">{[r.evidence && r.evidence.length ? t('ws.plp.evidence') + ': ' + r.evidence.join(', ') : null, r.suite ? t('ws.plp.suite') + ': ' + r.suite : null].filter(Boolean).join(' · ')}</p> : null}
          {hasRunner ? <Runner api={api} id={r.id} /> : null}
        </td></tr>
      ) : null}
    </>
  );
}

export default function F90Window({ api, props }) {
  const t = api.t, prefs = api.prefs('F90');
  const [filter, setFilter] = React.useState(() => { const f = prefs.get('filter', 'all'); return STATUSES.includes(f) ? f : 'all'; });
  const [openIds, setOpenIds] = React.useState([]);
  // deep link: api.open('F90', { row, token }) shows every row, opens that one and scrolls to it (Model tab views)
  const row = props && props.row;
  React.useEffect(() => {
    if (!row) return;
    setFilter('all'); setOpenIds(o => (o.includes(row) ? o : [...o, row]));
    setTimeout(() => { const el = document.querySelector('[data-testid="f90-row-' + row + '"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' }); }, 60);
  }, [row, props && props.token]);
  const c = counts(FEATURES), rows = filterRows(FEATURES, filter), groups = groupByArea(rows);
  const pick = (v) => { setFilter(v); prefs.set('filter', v); };
  const toggle = (id) => setOpenIds(o => (o.includes(id) ? o.filter(x => x !== id) : [...o, id]));
  const items = [{ value: 'all', label: t('ws.plp.all'), count: c.total, testid: 'f90-filter-all' }].concat(STATUSES.map(s => ({ value: s, label: <span data-testid={'f90-count-' + s}>{t('ws.plp.s.' + s)}<small>{c[s]}</small></span>, testid: 'f90-filter-' + s })));
  const rail = filter === 'all' || filter === 'missing';
  return (
    <div className="c4 f90" data-testid="f90" data-help="F90">
      <div className="f90-head">
        <span className="f90-title">{t('ws.plp.title')}</span>
        <span className="f90-m" data-testid="f90-count-total">{c.total} {t('ws.plp.total')}</span>
      </div>
      <Tabs label={t('ws.plp.filter')} items={items} value={filter} onChange={pick} testid="f90-filter" />
      <p className="f90-intro">{t('ws.plp.intro')}<br /><span data-testid="f90-day-grid">{t('ws.plp.day_grid')}</span></p>
      <div className="f90-split">
        <section className="f90-list" aria-label={t('ws.plp.col_feature')}>
          {groups.length ? (
            <Table label={t('ws.plp.col_feature')} style={{ minWidth: 640 }}>
              <colgroup><col style={{ width: 88 }} /><col /><col style={{ width: 86 }} /><col style={{ width: 190 }} /><col style={{ width: 116 }} /></colgroup>
              <thead><tr><Th>{t('ws.plp.col_status')}</Th><Th>{t('ws.plp.col_feature')}</Th><Th>{t('ws.plp.col_code')}</Th><Th>{t('ws.plp.col_effort')}</Th><Th><span className="sr-only">{t('ws.plp.col_actions')}</span></Th></tr></thead>
              {groups.map(g => (
                <tbody key={g.area} data-testid={'f90-area-' + g.area}>
                  <tr className="f90-band"><th colSpan={5} scope="colgroup">{t('ws.plp.a.' + g.area) + ' (' + g.rows.length + ')'}</th></tr>
                  {g.rows.map(r => <Row key={r.id} api={api} r={r} open={openIds.includes(r.id)} toggle={() => toggle(r.id)} />)}
                </tbody>
              ))}
            </Table>
          ) : <p className="f90-intro" data-testid="f90-none">{t('ws.plp.none')}</p>}
        </section>
        {rail ? (
          <aside className="f90-rail" data-testid="f90-backlog" aria-label={t('ws.plp.backlog')}>
            <h3>{t('ws.plp.backlog')}</h3>
            <p className="f90-m f90-rail-note">{t('ws.plp.backlog_note')}</p>
            {backlog(FEATURES).map((r, n) => (
              <div key={r.id} className="f90-item" data-testid={'f90-backlog-' + r.id}>
                <span className="f90-m">{n + 1}</span>
                <div><b>{t('ws.plp.t.' + r.id)}</b><p className="f90-m">{t('ws.plp.w.' + r.id)}</p><StatusPill tone="warn" dot={false}>{t('ws.plp.e.' + r.effort)}</StatusPill> <StatusPill dot={false}>{t('ws.plp.val.' + r.value)}</StatusPill></div>
              </div>
            ))}
          </aside>
        ) : null}
      </div>
    </div>
  );
}
