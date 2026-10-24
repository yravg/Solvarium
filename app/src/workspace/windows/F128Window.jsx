// F128 To schedule + Downtime (XLG-120..127; boards 51 and 52). Logbook: a DPR time log pasted from the report becomes proposed Logbook
// rows (fieldActuals logbookRows: type from the book's lookup, the day closes at 24.00 h, meanwhile streams left out); only a confirmed DPR is
// posted. To schedule (XLG-121..123): the posted Logbook gives the actuals of the open schedule's activities (applied as one undoable
// progress update), the forecast re-run with what moved it, and the write-back into the vessel book (a saved copy, formulas kept).
// Downtime: downtime rows pasted from the vessel sheets, one event per row, causes mapped, per vessel campaign, claims and balance.
import React from 'react';
import { useAppRev } from './c08kit.jsx';
import { ROOT, muted, Tabs, Table, Paste, Btn, Err, Note } from './fieldkit.jsx';
import { logbookRows, writeBackPlan } from '../../analysis/xlg/fieldActuals.js';
import { statusUpdate } from '../../analysis/progress/status.js';
import { toSchedule, forecastFor, bookRows, writeOps } from '../logic/fieldSchedule.js';
import { dsvBookFor } from '../logic/dsvStore.js';
import { WriteBtn } from './dsvkit.jsx';
import { downtimeEvents, downtimeSummary } from '../../analysis/xlg/fieldDowntime.js';
import { textDate } from '../../analysis/xlg/fieldUtil.js';
import { parsePaste, pickRows } from '../logic/fieldView.js';
import { useHostView } from '../logic/hostView.js';

const TABS = ['logbook', 'downtime'];
// the header row each paste expects (data keys, matched case-insensitively; not UI text)
const cols = (s) => s.split(' ').join('\t');
const COLS_LOG = cols('From To Type Description Activity Stream Meanwhile'), COLS_TYPES = cols('Name Category'), COLS_DT = cols('Vessel Date From To Cause Critical Weather Platform Source');
const yes = (v) => /^(y|yes|true|1|x)$/i.test(String(v || '').trim());
const data128 = (api) => ({ logbook: [], types: [], downtime: [], ...(api.ext('F128') || {}) });

function Logbook({ api, t }) {
  const d = data128(api);
  const [dpr, setDpr] = React.useState({ id: '', date: '', dayStart: '06:00', confirmed: false }), [res, setRes] = React.useState(null), [err, setErr] = React.useState(''), [msg, setMsg] = React.useState('');
  const save = (next, label) => { const r = api.setExt('F128', next, label); if (r && r.ok === false) { setErr(r.error || t('ws.xlgfield.refused')); return false; } return true; };
  const readTypes = (text) => { setErr(''); try { const types = pickRows(parsePaste(text)).rows.map(r => ({ name: r.name || r.type || '', category: r.category || '' })).filter(x => x.name); save({ ...d, types }, t('ws.xlgfield.types_label')); } catch (e) { setErr(e.message); } };
  const readLog = (text) => {
    setErr(''); setMsg('');
    try {
      const date = textDate(dpr.date);
      if (!dpr.id.trim() || !date) throw new Error(t('ws.xlgfield.need_dpr'));
      const streams = new Map();
      for (const r of pickRows(parsePaste(text)).rows) {
        const name = r.stream || 'Main', s = streams.get(name) || { name, meanwhile: yes(r.meanwhile), rows: [] };
        s.rows.push({ from: r.from, to: r.to, type: r.type, desc: r.description || r.desc || '', loc: r.location || r.loc || '', spool: r.spool || '', activity: r.activity || null });
        streams.set(name, s);
      }
      setRes(logbookRows({ id: dpr.id.trim(), date, confirmed: dpr.confirmed, streams: [...streams.values()] }, { types: d.types, dayStart: dpr.dayStart }));
    } catch (e) { setRes(null); setErr(e.message); }
  };
  const post = () => { if (save({ ...d, logbook: [...d.logbook.filter(r => r.dpr !== res.rows[0].dpr), ...res.rows] }, t('ws.xlgfield.post_label', { id: res.rows[0].dpr }))) setMsg(t('ws.xlgfield.posted', { n: res.rows.length })); };
  const set = (k) => (e) => setDpr({ ...dpr, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <div style={{ display: 'grid', gap: 8, alignContent: 'start', overflow: 'auto' }} data-testid="f128-logbook">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 11, alignItems: 'center' }}>
        <label>{t('ws.xlgfield.dpr')} <input value={dpr.id} onChange={set('id')} data-testid="f128-dpr" style={{ width: 90 }} /></label>
        <label>{t('ws.xlgfield.day')} <input value={dpr.date} onChange={set('date')} placeholder="2026-02-13" data-testid="f128-date" style={{ width: 100 }} /></label>
        <label>{t('ws.xlgfield.day_start')} <input value={dpr.dayStart} onChange={set('dayStart')} data-testid="f128-daystart" style={{ width: 50 }} /></label>
        <label title={t('ws.xlgfield.confirmed_tip')}><input type="checkbox" checked={dpr.confirmed} onChange={set('confirmed')} data-testid="f128-confirmed" /> {t('ws.xlgfield.confirmed')}</label>
        <span style={muted}>{t('ws.xlgfield.types_n', { n: d.types.length })}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 8 }}>
        <Paste t={t} label={t('ws.xlgfield.paste_log')} hint={COLS_LOG} onRead={readLog} testid="f128-log" />
        <Paste t={t} label={t('ws.xlgfield.paste_types')} hint={COLS_TYPES} onRead={readTypes} testid="f128-types" />
      </div>
      <Err msg={err} testid="f128-error" /><Note msg={msg} testid="f128-msg" />
      {res ? <>
        <div data-testid="f128-total" style={{ fontSize: 12 }}>{t('ws.xlgfield.log_total', { h: res.total, closes: res.closes ? t('ws.xlgfield.closes') : t('ws.xlgfield.not_closed'), n: res.toConfirm.length, left: res.leftOut.join(', ') || '-' })}</div>
        <Table testid="f128-rows" cols={[['date', t('ws.xlgfield.day')], ['from', 'From'], ['to', 'To'], ['hours', 'h'], ['written', t('ws.xlgfield.written')], ['type', t('ws.xlgfield.type')], ['category', t('ws.xlgfield.category')], ['activity', t('ws.xlgfield.activity')]]}
          rows={res.rows.map(r => ({ ...r, type: r.sure ? r.type : (r.type || '-') + ' ?' }))} empty="" />
        <span><Btn kind="primary" disabled={!dpr.confirmed || !res.rows.length} onClick={post} data-testid="f128-post" title={dpr.confirmed ? t('ws.xlgfield.post_tip') : t('ws.xlgfield.post_off')}>{t('ws.xlgfield.post')}</Btn></span>
      </> : null}
      <span style={muted} data-testid="f128-posted">{t('ws.xlgfield.logbook_n', { n: d.logbook.length })}</span>
      {d.logbook.length ? <ToSchedule api={api} t={t} logbook={d.logbook} /> : null}
    </div>
  );
}

const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
// XLG-121..123: the posted Logbook onto the open schedule (actuals, forecast) and back into the vessel book
function ToSchedule({ api, t, logbook }) {
  const project = api.project(), cpm = api.cpm(), day0 = api.app.startUTC ? api.app.startUTC() : Date.UTC(2024, 6, 15);
  const [cutoff, setCutoff] = React.useState(''), [finish, setFinish] = React.useState(() => (cpm && cpm.makespan != null ? isoDay(day0 + cpm.makespan * 86400000) + ' 00:00' : ''));
  const [buffer, setBuffer] = React.useState(() => ((project.activities.find((a) => /buffer/i.test(a.name || '')) || {}).id || '')), [err, setErr] = React.useState(''), [msg, setMsg] = React.useState('');
  const m = React.useMemo(() => { try { return { ts: toSchedule(project, logbook, { day0Min: day0 / 60000, cutoff: cutoff.trim() || null }) }; } catch (e) { return { error: e.message }; } }, [project, logbook, cutoff, day0]);
  const fc = React.useMemo(() => { try { return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(finish.trim()) ? forecastFor(project, cpm, logbook, { finish: finish.trim(), bufferId: buffer || null }) : null; } catch { return null; } }, [project, cpm, logbook, finish, buffer]);
  const dsv = dsvBookFor(), back = React.useMemo(() => {
    if (!m.ts || !dsv.read.activities || !dsv.inputs.gantt) return null;
    const plan = writeBackPlan({ rows: bookRows(dsv.read, dsv.inputs.gantt) }, { logbook, actuals: m.ts.actuals });
    return { plan, ...writeOps(dsv, plan, logbook) };
  }, [m, dsv, logbook]);
  if (m.error) return <Err msg={m.error} testid="f128-ts-error" />;
  const ts = m.ts;
  const apply = () => {
    setErr(''); setMsg('');
    const r = statusUpdate(project, ts.rows, { mode: 'partial', statusDay: ts.statusDay, label: t('ws.xlgfield.ts_label', { n: ts.rows.length }) });
    if (!r.ok) { setErr(r.error); return; }
    if (r.refused.length) { setErr(t('ws.xlgfield.ts_refused', { list: r.refused.map((x) => x.row.id + ': ' + x.reason).join('; ') })); return; }
    const c = api.commit(r.project, r.label);
    if (c && c.ok === false) setErr(c.error || t('ws.xlgfield.refused')); else setMsg(t('ws.xlgfield.ts_applied', { n: ts.rows.length }));
  };
  const acts = Object.entries(ts.actuals).map(([id, a]) => ({ id, ...a, progress: a.progress.toFixed(2), remainingH: a.remainingH.toFixed(2) }));
  return (
    <section style={{ display: 'grid', gap: 8 }} data-testid="f128-ts" aria-label={t('ws.xlgfield.ts_title')}>
      <h4 style={{ margin: 0, fontSize: 12 }}>{t('ws.xlgfield.ts_title')}</h4>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 11, alignItems: 'center' }}>
        <label>{t('ws.xlgfield.ts_cutoff')} <input value={cutoff} onChange={(e) => setCutoff(e.target.value)} placeholder="2026-02-14 06:00" data-testid="f128-ts-cutoff" style={{ width: 120 }} /></label>
        <label>{t('ws.xlgfield.ts_finish')} <input value={finish} onChange={(e) => setFinish(e.target.value)} placeholder="2026-02-27 14:00" data-testid="f128-ts-finish" style={{ width: 120 }} /></label>
        <label>{t('ws.xlgfield.ts_buffer')} <select value={buffer} onChange={(e) => setBuffer(e.target.value)} data-testid="f128-ts-buffer"><option value="">-</option>{project.activities.map((a) => <option key={a.id} value={a.id}>{a.id}</option>)}</select></label>
      </div>
      <Table testid="f128-ts-actuals" cols={[['id', t('ws.xlgfield.activity')], ['start', t('ws.xlgfield.ts_astart')], ['finish', t('ws.xlgfield.ts_afinish')], ['progress', t('ws.xlgfield.ts_progress')], ['remainingH', t('ws.xlgfield.ts_left_h')], ['status', t('ws.xlgfield.ts_status')]]}
        rows={acts} empty={t('ws.xlgfield.ts_none')} />
      {ts.unknown.length ? <Note testid="f128-ts-unknown" msg={t('ws.xlgfield.ts_unknown', { list: ts.unknown.join(', ') })} /> : null}
      <span><Btn kind="primary" disabled={!ts.rows.length} onClick={apply} data-testid="f128-ts-apply" title={t('ws.xlgfield.ts_apply_tip')}>{t('ws.xlgfield.ts_apply')}</Btn></span>
      <Err msg={err} testid="f128-ts-err" /><Note msg={msg} testid="f128-ts-msg" />
      {fc ? <>
        <div data-testid="f128-ts-forecast" style={{ fontSize: 12 }}>{t('ws.xlgfield.ts_moved', { before: fc.before, after: fc.after, h: fc.deltaH, n: fc.lines.length, shifted: fc.shifted, stay: fc.stay })}</div>
        <Table testid="f128-ts-lines" cols={[['dpr', 'DPR'], ['activity', t('ws.xlgfield.activity')], ['text', t('ws.xlgfield.ts_driver')], ['h', 'h']]} rows={fc.lines.map((l) => ({ ...l, dpr: l.dpr || '-' }))} empty="" />
      </> : <Note testid="f128-ts-nofinish" msg={t('ws.xlgfield.ts_need_finish')} />}
      {back ? <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }} data-testid="f128-ts-back">
        <span>{t('ws.xlgfield.ts_back', { src: dsv.src === 'book' ? t('ws.xlgfield.ts_src_book') : t('ws.xlgfield.ts_src_sample'), append: back.appended, already: back.already, p: back.plan.progress, s: back.plan.starts, f: back.plan.finishes, done: back.plan.complete, total: back.plan.total })}</span>
        <WriteBtn t={t} api={api} setMsg={(x) => (x.ok ? (setErr(''), setMsg(x.text)) : setErr(x.text))} ops={back.ops} testid="f128-ts-write" tip={t('ws.xlgfield.ts_write_tip')} />
      </div> : <Note testid="f128-ts-nobook" msg={t('ws.xlgfield.ts_no_book')} />}
    </section>
  );
}

function Downtime({ api, t }) {
  const d = data128(api), [err, setErr] = React.useState('');
  const read = (text) => {
    setErr('');
    try {
      const rows = pickRows(parsePaste(text)).rows.map(r => ({ vessel: r.vessel, date: textDate(r.date) || r.date, from: r.from, to: r.to, cause: r.cause, critical: r.critical, weather: r.weather, platform: r.platform, source: r.source || r.dpr, sheet: r.sheet, response: r.response }));
      const res = api.setExt('F128', { ...d, downtime: rows }, t('ws.xlgfield.downtime_label', { n: rows.length }));
      if (res && res.ok === false) setErr(res.error || t('ws.xlgfield.refused'));
    } catch (e) { setErr(e.message); }
  };
  const ev = React.useMemo(() => downtimeEvents(d.downtime), [d.downtime]), sum = downtimeSummary(ev.events);
  return (
    <div style={{ display: 'grid', gap: 8, alignContent: 'start', overflow: 'auto' }} data-testid="f128-downtime">
      <Paste t={t} label={t('ws.xlgfield.paste_downtime')} hint={COLS_DT} onRead={read} testid="f128-dt" />
      <Err msg={err} testid="f128-dt-error" />
      <Table testid="f128-campaigns" caption={t('ws.xlgfield.campaigns')} empty={t('ws.xlgfield.downtime_empty')}
        cols={[['vessel', t('ws.xlgfield.vessel')], ['events', t('ws.xlgfield.events')], ['downH', t('ws.xlgfield.down_h')], ['weatherH', t('ws.xlgfield.weather_h')], ['criticalH', t('ws.xlgfield.critical_h')]]} rows={sum.campaigns} />
      {sum.claims.length ? <Table testid="f128-claims" caption={t('ws.xlgfield.claims')} cols={[['vessel', t('ws.xlgfield.vessel')], ['claimable', t('ws.xlgfield.claimable')], ['notAgreed', t('ws.xlgfield.not_agreed')], ['open', t('ws.xlgfield.open')]]} rows={sum.claims} empty="" /> : null}
      {ev.spellings.length || ev.unlisted.length || ev.problems.length ? <Note testid="f128-mapping" msg={t('ws.xlgfield.mapping', { s: ev.spellings.length, u: ev.unlisted.join(', ') || '-', p: ev.problems.length })} /> : null}
      <span style={muted}>{t('ws.xlgfield.agreed_note')}</span>
    </div>
  );
}

export default function F128Window({ api, props }) {
  const t = api.t; useAppRev(api);
  const [tab, setTab] = useHostView(props, TABS, 'logbook');
  return (
    <div className="c4" data-testid="f128" data-help="F128" style={ROOT}>
      <Tabs t={t} tabs={TABS} tab={tab} setTab={setTab} id="f128" />
      {tab === 'logbook' ? <Logbook api={api} t={t} /> : <Downtime api={api} t={t} />}
    </div>
  );
}
