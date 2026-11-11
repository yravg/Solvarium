// F157 SIMOPS board (XLG-234, board 19): the F117 SIMOPS platform-days joined into windows (analysis/xlg/vesselUse.js simopsWindows), a status
// per window (logic/xlgVessel.js simopsBoard: approved before the first jacket lift at the platform, permit when the lift vessel is in it, else
// OIM notice 14 days ahead), a calendar per platform, the 500 m zone rule and the checklist before the window opens. The planner's marks
// (permit requested / approved, checklist ticks) are feature data (api.setExt('F157')), saved with the version. Synthetic sample without a linked book.
import React from 'react';
import { simopsWindows } from '../../analysis/xlg/vesselUse.js';
import { vesselSource, tracksOf, simopsBoard } from '../logic/xlgVessel.js';
import { tracksInput } from '../logic/xlgMap.js';
import { platformOf } from '../../analysis/xlg/sequence.js';
import { useAppRev, Sec, Kpi, Btn, Chip } from './c04kit.jsx';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/xlgvessel.js';
addStrings(strings);

const TONE = { approved: 'good', requested: 'warn', permit: 'bad', notify: 'warn' };
const FILL = { approved: '#3C8D5A', requested: '#D9A441', permit: '#B4532A', notify: '#D9A441' };
const CHECKS = ['permit', 'matrix', 'oim', 'toolbox'];

export default function F157Window({ api }) {
  useAppRev(api);
  const t = api.t, app = api.app, project = api.project(), cpm = api.cpm();
  const src = React.useMemo(() => vesselSource(project, cpm), [project, cpm]);
  const [local, setLocal] = React.useState({}); // the sample's marks live in the window only
  const marks = src.sample ? local : (api.ext('F157') || {}).marks || {};
  const setMark = (key, m) => { const next = { ...marks, [key]: { ...marks[key], ...m } }; if (src.sample) setLocal(next); else api.setExt('F157', { marks: next }, t('ws.xlgvessel.simops_title')); };
  const data = React.useMemo(() => {
    try {
      const tr = tracksOf(src), acts = tracksInput(src.project, { ES: src.plan.S, EF: src.plan.F }, src.coords).acts;
      return { tr, acts, wins: simopsWindows(tr.simops) };
    } catch (e) { return { error: e.message || String(e) }; }
  }, [src]);
  const [pick, setPick] = React.useState(null);
  if (data.error) return <div className="c4" data-testid="f157"><div className="c4-body"><div className="c4-note c4-bad" role="alert">{data.error}</div></div></div>;
  const rows = simopsBoard(data.wins, data.acts, src.coords, marks), cur = rows.find(r => r.key === pick) || rows[0];
  const dt = (d) => (src.sample || !app.fmtDate ? t('ws.xlgvessel.day_n', { n: d }) : app.fmtDate(d));
  const name = new Map((src.project.resources || []).map(r => [r.id, r.name || r.id]));
  const who = (w) => [...w.vessels, ...w.standby].map(v => name.get(v) || v).join(' + ');
  const count = (s) => rows.filter(r => r.status === s).length, next = rows.find(r => r.status !== 'approved');
  const d0 = data.tr.vessels.length && data.tr.vessels[0].days.length ? data.tr.vessels[0].days[0].day : 0, nD = Math.max(1, ...data.tr.vessels.map(v => v.days.length));
  const onPlat = (w) => data.acts.filter(a => (w.vessels.includes(a.vessel) || w.standby.includes(a.vessel)) && a.start <= w.to && a.end > w.from && platformOf(a.label, src.coords) === w.platform);
  return (
    <div className="c4" data-testid="f157" data-help="F157">
      <div className="c4-head"><span className="c4-title">{t('ws.xlgvessel.simops_title')}</span></div>
      <div className="c4-body">
        {src.sample ? <div className="c4-note" role="status" data-testid="f157-sample">{t('ws.xlgvessel.sample')}</div> : null}
        <div className="c4-kpis">
          <Kpi label={t('ws.xlgvessel.k_windows')} value={rows.length} testid="f157-windows" />
          <Kpi label={t('ws.xlgvessel.s_permit')} value={count('permit')} testid="f157-permit" />
          <Kpi label={t('ws.xlgvessel.s_notify')} value={count('notify')} testid="f157-notify" />
          <Kpi label={t('ws.xlgvessel.s_approved')} value={count('approved')} testid="f157-approved" />
          <Kpi label={t('ws.xlgvessel.k_next')} value={next ? next.platform : '-'} sub={next ? dt(next.from) : ''} testid="f157-next" />
        </div>
        {!rows.length ? <div className="c4-note" role="status" data-testid="f157-none">{t('ws.xlgvessel.simops_none')}</div> : (<>
          <Sec title={t('ws.xlgvessel.calendar')} testid="f157-calendar">
            <svg viewBox={`0 0 600 ${src.coords.length * 18 + 4}`} width="100%" role="img" aria-label={t('ws.xlgvessel.cal_aria', { n: rows.length })} style={{ maxWidth: 600 }}>
              {src.coords.map((p, i) => <g key={p.code}><text x="0" y={i * 18 + 13} fontSize="10">{p.code}</text><line x1="60" x2="600" y1={i * 18 + 9} y2={i * 18 + 9} stroke="#E4E7EB" /></g>)}
              {rows.map(r => { const i = src.coords.findIndex(p => p.code === r.platform), x = 60 + ((r.from - d0) / nD) * 540; return i < 0 ? null : (
                <rect key={r.key} x={x} y={i * 18 + 3} width={Math.max(4, (r.days / nD) * 540)} height="12" fill={FILL[r.status]} stroke={cur && r.key === cur.key ? '#111' : 'none'} onClick={() => setPick(r.key)} style={{ cursor: 'pointer' }}><title>{r.id + ' ' + r.platform + ' ' + t('ws.xlgvessel.s_' + r.status)}</title></rect>); })}
            </svg>
          </Sec>
          <Sec title={t('ws.xlgvessel.simops_list')} testid="f157-list">
            <div style={{ overflowX: 'auto' }}>
              <table className="c4-tbl"><thead><tr><th>{t('ws.xlgvessel.id')}</th><th>{t('ws.xlgvessel.platform')}</th><th>{t('ws.xlgvessel.dates')}</th><th>{t('ws.xlgvessel.vessels')}</th><th>{t('ws.xlgvessel.overlap')}</th><th>{t('ws.xlgvessel.kind')}</th><th>{t('ws.xlgvessel.status')}</th></tr></thead>
                <tbody>{rows.map(r => <tr key={r.key} data-testid="f157-row" aria-selected={cur && r.key === cur.key} onClick={() => setPick(r.key)} style={{ cursor: 'pointer', background: cur && r.key === cur.key ? 'rgba(47,111,176,.08)' : undefined }} tabIndex={0} onKeyDown={keyActivate(() => setPick(r.key))}>
                  <td><button type="button" className="c4-btn" onClick={() => setPick(r.key)}>{r.id}</button></td><td>{r.platform}</td><td>{dt(r.from)} - {dt(r.to)}</td><td>{who(r)}</td><td>{t('ws.xlgvessel.n_days', { n: r.days })}</td>
                  <td>{t('ws.xlgvessel.kind_' + r.kind)}</td><td><Chip kind={TONE[r.status]}>{t('ws.xlgvessel.s_' + r.status)}</Chip></td></tr>)}</tbody></table>
            </div>
          </Sec>
          {cur ? <Sec title={cur.id + ' · ' + cur.platform} right={<Chip kind={TONE[cur.status]}>{t('ws.xlgvessel.s_' + cur.status)}</Chip>} testid="f157-pick">
            <div className="c4-note">{dt(cur.from)} - {dt(cur.to)} · {t('ws.xlgvessel.n_days', { n: cur.days })} · {t('ws.xlgvessel.kind_' + cur.kind)}</div>
            <table className="c4-tbl"><tbody>{onPlat(cur).map(a => <tr key={a.id + a.vessel}><td>{name.get(a.vessel)}</td><td>{a.label}</td><td>{dt(a.start)} - {dt(a.end - 1)}</td></tr>)}
              {cur.standby.map(v => <tr key={'s' + v}><td>{name.get(v)}</td><td>{t('ws.xlgvessel.standby_at', { p: cur.platform })}</td><td /></tr>)}</tbody></table>
            <p className="c4-note" data-testid="f157-rule">{t(cur.kind === 'work' ? 'ws.xlgvessel.zone_work' : 'ws.xlgvessel.zone_standby', { p: cur.platform })}</p>
            <fieldset style={{ border: 'none', padding: 0, margin: 0 }}><legend className="c4-note">{t('ws.xlgvessel.before')}</legend>
              {CHECKS.map((c, i) => <label key={c} style={{ display: 'block' }}><input type="checkbox" checked={!!cur.checks[i]} onChange={e => setMark(cur.key, { checks: cur.checks.map((x, k) => (k === i ? e.target.checked : x)) })} data-testid={'f157-check-' + c} /> {t('ws.xlgvessel.chk_' + c, { due: dt(cur.due) })}</label>)}
            </fieldset>
            <div className="c4-row" style={{ flexWrap: 'wrap' }}>
              <Btn kind="primary" disabled={cur.status === 'approved' || cur.status === 'requested'} onClick={() => setMark(cur.key, { status: 'requested' })} data-testid="f157-request">{t('ws.xlgvessel.request')}</Btn>
              <Btn disabled={cur.status === 'approved'} onClick={() => setMark(cur.key, { status: 'approved' })} data-testid="f157-approve">{t('ws.xlgvessel.approve')}</Btn>
              {marks[cur.key] && marks[cur.key].status ? <Btn onClick={() => setMark(cur.key, { status: undefined })} data-testid="f157-reset">{t('ws.xlgvessel.reset_status')}</Btn> : null}
              {!src.sample ? <Btn onClick={() => api.select(onPlat(cur).map(a => a.id))} data-testid="f157-show">{t('ws.xlgvessel.show_gantt')}</Btn> : null}
            </div>
          </Sec> : null}
          <div className="c4-note">{t('ws.xlgvessel.status_rule')}</div>
        </>)}
      </div>
    </div>
  );
}
