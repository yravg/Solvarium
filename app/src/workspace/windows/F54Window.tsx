// F54 Monthly control cycle, change requests, new baseline and truncation: the control loop in one window. Cycle (control log, checkpoints, workbook),
// Corrective action (rework with Accept / Reject), Change request (new baseline BL2 on Accept), Truncate (snapshot project) and Close.
// Maths and rules: workspace/logic/control.js; the control log and period metrics are the Monthly screen's (analysis/forensics/monthly.ts).
import React from 'react';
import { tr as i18nTr } from '../../i18n/index.js';
import * as K from '../logic/control.ts';
import * as X from '../logic/eva.ts';
import * as T from '../logic/trendTable.ts';
import * as V from '../logic/versions.ts';
import { readRecord } from '../logic/perfInput.ts';
import { dayOf } from '../logic/projectProps.ts';
import { finishActivity } from '../../analysis/forensics/rev.ts';
import { runPeriod, fillMonthlyTemplate, MONTHLY_TEMPLATE } from '../../analysis/forensics/monthly.ts';
import { writeXlsx, download } from '../../analysis/forensics/xlsx.ts';
import { fmtDate, nextPeriod, latestCutoff } from '../../projects/store.ts';
import { createAuditLog } from '../../projects/auditLog.ts';
import { approvalError } from '../logic/approve.ts';
import { useAppRev, useRun, useVersionList, Btn, Chip, Sec, Tabs, Kpi, Check, Radio, money, downloadText } from './c08kit.tsx';
import type { WinApi, WinWindowProps } from './winApi.ts';

const dmy = (iso: any) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4) : '—');
const nf = (v: any, d: any = 3) => (v == null ? '—' : v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }));
const STATUS_KIND = { Confirmed: 'good', Probable: 'warn', Unknown: 'bad' };
const readF54 = (p: any) => { const r = (p && p.ext && p.ext.F54) || {}; return { events: r.events || [], crs: r.crs || [], baselines: r.baselines || [], closed: r.closed || null, lessons: r.lessons || [] }; };

export default function F54Window({ api, props }: WinWindowProps) {
  const t = api.t, app = api.app, store = app.projApi, E = app.E;
  useAppRev(api);
  const project = api.project(), startDate = (app as any)!.state.startDate, rec = readF54(project);
  const { versions, vers, active } = useVersionList(api);
  const [tab, setTab] = React.useState((props && props.tab) || 'cycle');
  const [run, err, setErr] = useRun();
  const [ok, setOk] = React.useState('');
  const { revs } = React.useMemo(() => (vers.length ? T.revisions(vers) : { revs: [], skipped: [] }), [versions, project]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = React.useMemo(() => (revs.length ? K.cycleRows(revs) : []), [revs]);
  const bref = V.baselineOf(project) as any;
  const trend = React.useMemo(() => (revs.length ? X.evaTrend(vers, { baseline: vers[0] && vers[0].project } as any) : []), [versions, project]); // eslint-disable-line react-hooks/exhaustive-deps
  const checks = K.checkpoints(trend);
  const archive = readRecord(project).archive, acwp = archive.reduce((n: any, p?: any) => n + p.rows.reduce((m: any, r?: any) => m + (r.actualCost || 0), 0), 0);
  const factRows = archive.reduce((n: any, p?: any) => n + p.rows.length, 0);
  const mutate = (fn: any, label?: any) => { const cur = readF54(api.project()); const next = fn(cur); api.setExt('F54', next, label); };
  const cur = (v: any) => money(project!.currency, v);

  // ---- the control log workbook (the Monthly screen's four sheets)
  const workbook = () => run(async () => {
    if (!revs.length) throw new Error(t('ws.ctl.no_versions'));
    const r = runPeriod(revs, null, null); if (!r) throw new Error(t('ws.ctl.no_measured'));
    const sheets = fillMonthlyTemplate(MONTHLY_TEMPLATE, r);
    download((project!.name || 'project').replace(/[^\w]+/g, '_').toLowerCase() + '_control_log.xlsx', writeXlsx(sheets), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    setOk(t('ws.ctl.exported', { n: sheets.length }));
  });

  // ---- corrective action / change request forms
  const works = project!.activities.filter((a: any) => a.dur > 0 && a.kind !== 'LOE' && a.kind !== 'WBS');
  const finAct = (() => { try { return revs.length ? finishActivity(revs[revs.length - 1]) : (works[works.length - 1] || {}).id; } catch { return (works[works.length - 1] || {}).id; } })();
  const [ca, setCa] = React.useState({ name: 'Rework', dur: 3, after: '', req: {} });
  const afterId = ca.after || (works.find((a: any) => a.status !== 'Complete') || works[0] || {}).id || '';
  const succOf = (id: any) => project!.activities.filter((a: any) => (a.preds || []).some((p: any) => p.id === id)).map((a: any) => a.id);
  const caItem = { name: ca.name, dur: +ca.dur, req: Object.fromEntries(Object.entries(ca.req).filter(([, n]: any) => +n > 0).map(([k, n]: any) => [k, +n])), preds: afterId ? [afterId] : [], succs: succOf(afterId) };
  const caPv = React.useMemo(() => K.actionPreview(project, [caItem], ({ startDate: (startDate as any), acwp, prefix: 'RW' } as any)), [project, JSON.stringify(caItem), startDate]); // eslint-disable-line react-hooks/exhaustive-deps
  const acceptAction = () => run(async () => {
    if (!caPv.ok) throw new Error(caPv.error);
    const n = rec.events.length + 1;
    const ev = { id: 'EV' + n, kind: 'corrective', title: ca.name, at: Date.now(), ids: caPv.ids, finishBefore: (caPv as any)!.before.finish, finishAfter: (caPv as any)!.after.finish, costBefore: (caPv as any)!.before.cost, costAfter: (caPv as any)!.after.cost, formula: caPv.items[0].formula, addedCost: caPv.addedCost, factRows };
    const next = { ...caPv.project, ext: { ...(caPv.project.ext || {}), F54: { ...rec, events: [...rec.events, ev] } } };
    const r = api.commit(next, t('ws.ctl.action_label', { name: ca.name }));
    if (!r.ok) throw new Error(r.error);
    setOk(t('ws.ctl.action_done', { id: ev.id, finish: dmy(ev.finishAfter), cost: cur(ev.costAfter) }));
  });

  const [cr, setCr] = React.useState({ title: 'Change request', items: [{ name: 'Item 1', dur: 3, cost: 0 }] });
  const crNo = rec.crs.length + 1, crId = 'CR-' + String(crNo).padStart(2, '0'), crAfter = finAct;
  const crItems = cr.items.map((it: any, k?: any) => ({ name: it.name, dur: +it.dur, cost: +it.cost || 0, preds: [k === 0 ? crAfter : 'CR' + crNo + '-' + k].filter(Boolean) }));
  const crPv = React.useMemo(() => K.actionPreview(project, crItems, ({ startDate: (startDate as any), acwp, prefix: 'CR' + crNo + '-' } as any)), [project, JSON.stringify(crItems), startDate]); // eslint-disable-line react-hooks/exhaustive-deps
  const eva = React.useMemo(() => X.evaCompute({ project, baseline: vers[0] ? vers[0].project : project, startDate }), [project, versions]); // eslint-disable-line react-hooks/exhaustive-deps
  const impact = crPv.ok ? K.crImpact({ bac: eva.ok ? (eva as any)!.project.bac : 0, eac: eva.ok && (eva as any)!.project.eac != null ? (eva as any)!.project.eac : (crPv as any)!.before.cost }, crPv.addedCost) : null;
  const blNo = rec.baselines.length + 2, blId = 'BL' + blNo;
  const acceptCr = () => run(async () => {
    if (!crPv.ok) throw new Error(crPv.error);
    const no = approvalError(api, ['*']); // an accepted change request re-baselines the whole schedule
    if (no) throw new Error(no);
    const row = active ? active.project : null, latest = row ? latestCutoff(row) : null, nextVer = row ? Math.max(...row.cutoffs.map((c: any) => c.ver)) + 1 : null;
    const entry = { id: crId, title: cr.title, status: 'Approved', at: Date.now(), items: cr.items, addedCost: crPv.addedCost, finishBefore: (crPv as any)!.before.finish, finishAfter: (crPv as any)!.after.finish, baseline: blId };
    const bl = { id: blId, cr: crId, at: Date.now(), bac: impact!.bac, eac: impact!.eac, finish: (crPv as any)!.after.finish, days: (crPv as any)!.after.days, version: nextVer };
    let next = { ...crPv.project, ext: { ...(crPv.project.ext || {}), F54: { ...rec, crs: [...rec.crs, entry], baselines: [...rec.baselines, bl] } } };
    if (row) next = V.withBaseline(next, { code: (row as any).code, version: nextVer, storage: 'local' });
    const r = api.commit(next, t('ws.ctl.cr_label', { id: crId }));
    if (!r.ok) throw new Error(r.error);
    if (row) {
      const res = await V.saveAs(store, { code: (row as any).code, project: api.project(), startDate, label: blId + ' · ' + crId, date: nextPeriod(latest.cutoff_date) });
      const v = await store.loadVersion(res.cutoff.id);
      V.onVersionSaved(store, localStorage, { row: res.project, cutoff: res.cutoff, project: v.project, startDate: v.startDate, steps: [] });
      app.histClearAuto(); await app.projLoad();
      await app.projOpen((await store.projects()).find((p: any) => p.id === res.project.id), res.cutoff.id);
    }
    setCr({ title: 'Change request', items: [{ name: 'Item 1', dur: 3, cost: 0 }] });
    setOk(t(row ? 'ws.ctl.cr_done' : 'ws.ctl.cr_done_open', { id: crId, bl: blId, bac: cur(bl.bac), eac: cur(bl.eac), finish: dmy(bl.finish) }));
  });
  const rejectCr = () => mutate((c: any) => ({ ...c, crs: [...c.crs, { id: crId, title: cr.title, status: 'Rejected', at: Date.now(), items: cr.items, addedCost: crPv.ok ? crPv.addedCost : 0 }] }), t('ws.ctl.cr_reject_label', { id: crId }));

  // ---- truncation
  const [tr, setTr] = React.useState({ mode: 'after', dd: '', from: '', to: '', link: 'snet' });
  const ddIso = tr.dd || (active ? (active.cutoff as any).cutoff_date : startDate);
  const trRes = React.useMemo(() => K.truncate(project, { mode: tr.mode, dd: dayOf(ddIso, startDate), from: dayOf(tr.from || ddIso, startDate), to: dayOf(tr.to || nextPeriod(ddIso), startDate), link: tr.link }), [project, tr, ddIso, startDate]);
  const truncateNow = () => run(async () => {
    if (!trRes.ok) throw new Error(trRes.error);
    if (!active) throw new Error(t('ws.ctl.not_stored'));
    const all = await store.projects(), nT = all.filter((p: any) => p.code.startsWith((active.project as any).code + '-T')).length + 1;
    const code = (active.project as any).code + '-T' + nT, label = (active.cutoff as any).label + ' / T' + nT;
    const proj = { ...trRes.project, ext: { ...(trRes.project.ext || {}), F54: { truncation: { source: { code: (active.project as any).code, ver: (active.cutoff as any).ver, label: (active.cutoff as any).label }, mode: tr.mode, dd: ddIso, kept: trRes.kept, removed: trRes.removed, link: tr.link } } } };
    const p = await store.createProject({ from_template: 'blank', project: proj, name: ((active.project as any).name || code) + ' / T' + nT, code, cutoff_date: ddIso, startDate });
    await store.patchCutoff(p.cutoffs[0].id, { label });
    V.setState(store, p.cutoffs[0].id, 'Truncated');
    await app.projLoad();
    setOk(t('ws.ctl.trunc_done', { code: code + '.001', label, kept: trRes.kept, removed: trRes.removed, source: (active.cutoff as any).label }));
  });

  // ---- close
  const [lessons, setLessons] = React.useState('');
  const [archiveIt, setArchiveIt] = React.useState(true);
  const closeProject = () => run(async () => {
    const list = lessons.split('\n').map((s: any) => s.trim()).filter(Boolean);
    const next = { ...project, ext: { ...(project!.ext || {}), F54: { ...rec, closed: { at: Date.now(), lessons: list }, lessons: list } } };
    const r = api.commit(next, t('ws.ctl.close_label')); if (!r.ok) throw new Error(r.error);
    const row = active ? active.project : null;
    if (row) {
      const latest = latestCutoff(row);
      const res = await V.saveAs(store, { code: (row as any).code, project: api.project(), startDate, label: t('ws.ctl.closed_label'), date: nextPeriod(latest.cutoff_date) });
      app.histClearAuto(); await app.projLoad();
      if (archiveIt) await store.archiveProject(res.project.id);
      await app.projLoad();
    }
    try { createAuditLog().append({ action: 'close', project: row ? (row as any).code : project!.name, version: '', text: 'Project closed: ' + list.length + ' lessons' }); } catch { /* audit is best effort */ }
    setOk(t(archiveIt && row ? 'ws.ctl.closed_archived' : 'ws.ctl.closed_done', { n: list.length }));
  });
  const reopen = () => run(async () => { if (active) { await store.unarchiveProject((active.project as any).id); await app.projLoad(); } mutate((c: any) => ({ ...c, closed: null }), t('ws.ctl.reopen_label')); setOk(t('ws.ctl.reopened')); });
  const finalReport = () => run(async () => {
    if (!revs.length) throw new Error(t('ws.ctl.no_versions'));
    const stored = T.buildStored(revs, { baselineRef: bref, baseIdx: 0, contractIso: null, risk: {} }), series = T.seriesTable(revs, { baseIdx: 0 });
    downloadText(api, 'final-variance-trend.md', T.runReport('variance-trend', { revs, stored, series }).md, 'text/markdown');
    setOk(t('ws.ctl.final_done'));
  });

  const steps = [
    ['measure', archive.length, t('ws.ctl.s_measure')], ['log', rows.filter((r: any) => r.measured).length, t('ws.ctl.s_log')], ['action', rec.events.length, t('ws.ctl.s_action')],
    ['change', rec.crs.filter((c: any) => c.status === 'Approved').length, t('ws.ctl.s_change')], ['baseline', rec.baselines.length, t('ws.ctl.s_baseline')], ['close', rec.closed ? 1 : 0, t('ws.ctl.s_close')],
  ];
  const resList = project!.resources || [];

  return (
    <div className="c4" data-testid="f54">
      <div className="c4-head">
        <span className="c4-title">{t('ws.ctl.title')}</span>
        <span className="c4-sub">{active ? (active.project as any).code + ' · ' + (active.cutoff as any).label : project!.name}</span>
        {rec.closed ? <Chip kind="na" testid="f54-closed">{t('ws.ctl.closed_chip')}</Chip> : null}
        <span className="c4-grow" />
        <div className="c4-flow" data-testid="f54-flow">{steps.map(([k, n, label]: any) => <span key={k} className={n ? 'on' : ''} data-testid={'f54-step-' + k}>{label} {n || ''}</span>)}</div>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={['cycle', 'action', 'change', 'trunc', 'close'].map((k: any) => ({ v: k, label: t('ws.ctl.tab_' + k) }))} />
      <div className="c4-body">
        {err ? <div className="c8-banner bad" role="alert" data-testid="f54-error"><span>{err}</span><span className="c4-grow" /><Btn onClick={() => setErr('')}>{t('ws.ver.dismiss')}</Btn></div> : null}
        {ok ? <div className="c8-banner good" data-testid="f54-ok"><span>{ok}</span><span className="c4-grow" /><Btn onClick={() => setOk('')}>{t('ws.ver.dismiss')}</Btn></div> : null}

        {tab === 'cycle' ? (
          <>
            <div className="c8-bar"><span className="c4-note">{t('ws.ctl.cycle_note')}</span><span className="c4-grow" /><Btn kind="primary" onClick={workbook} disabled={!rows.some((r: any) => r.measured)} data-testid="f54-export">{t('ws.ctl.export')}</Btn></div>
            <div className="c8-scroll" style={{ maxHeight: 260, minHeight: 100, flexShrink: 0 }}>
              <table className="c4-tbl" data-testid="f54-cycle">
                <thead><tr><th>{t('ws.ctl.revision')}</th><th>{t('ws.ctl.dd')}</th><th>{t('ws.ctl.baseline')}</th><th>{t('ws.ctl.status')}</th><th className="n">{t('ws.ctl.starts')}</th><th className="n">{t('ws.ctl.started')}</th><th className="n">{t('ws.ctl.finishes')}</th><th className="n">{t('ws.ctl.finished')}</th><th className="n">{t('ws.ctl.crit')}</th><th className="n">{t('ws.ctl.near')}</th><th className="n">SPI(t)</th><th>{t('ws.ctl.finish')}</th><th className="n">{t('ws.ctl.vs_bl')}</th></tr></thead>
                <tbody>
                  {rows.map((r: any) => (
                    <tr key={r.i} data-testid={'f54-row-' + r.i} style={r.measured ? { fontWeight: 600 } : undefined}>
                      <td>{r.measured ? '● ' : ''}{r.rev}</td><td className="c8-nw">{dmy(r.dd)}</td><td>{r.measured ? (r.baseline || t('ws.ctl.opening')) : <span className="c4-muted">{t('ws.ctl.not_measured')}</span>}</td>
                      <td>{r.status ? <Chip kind={(STATUS_KIND as any)[r.status]}>{r.status}</Chip> : ''}</td>
                      {['starts', 'started', 'finishes', 'finished', 'critical', 'near'].map((k: any) => <td key={k} className="n c4-mono">{r.plan ? r.plan[k] : '—'}</td>)}
                      <td className="n c4-mono">{r.plan ? nf(r.plan.spit, 2) : '—'}</td><td className="c8-nw">{dmy(r.finish)}</td><td className="n c4-mono">{r.vsBl > 0 ? '+' + r.vsBl : r.vsBl} wd</td>
                    </tr>
                  ))}
                  {!rows.length ? <tr><td colSpan={13} className="c4-muted">{t('ws.ctl.no_versions')}</td></tr> : null}
                </tbody>
              </table>
            </div>
            <Sec title={t('ws.ctl.checkpoints')} testid="f54-checks">
              <div className="c8-scroll"><table className="c4-tbl"><thead><tr><th aria-label={i18nTr('ws.au.col_actions')} />{checks.map((c: any) => <th key={c.name} className="n">{c.name} {'·'} {dmy(c.date)}</th>)}</tr></thead>
                <tbody>{[['finish', t('ws.ctl.finish'), (c: any) => dmy(c.finish)], ['bcws', 'BCWS', (c: any) => (c.bcws == null ? '—' : cur(c.bcws))], ['bcwp', 'BCWP', (c: any) => (c.bcwp == null ? '—' : cur(c.bcwp))], ['acwp', 'ACWP', (c: any) => (c.acwp == null ? '—' : cur(c.acwp))], ['spi', 'SPI', (c: any) => nf(c.spi)], ['cpi', 'CPI', (c: any) => nf(c.cpi)], ['cost', t('ws.ctl.cost'), (c: any) => (c.cost == null ? '—' : cur(c.cost))]]
                  .map(([k, label, f]: any) => <tr key={k} data-testid={'f54-check-' + k}><td><b>{label}</b></td>{checks.map((c: any) => <td key={c.name} className="n c4-mono">{f(c)}</td>)}</tr>)}</tbody></table></div>
              <div className="c4-note" style={{ marginTop: 4 }}>{t('ws.ctl.checkpoints_note')}</div>
            </Sec>
            {rec.events.length || rec.crs.length ? (
              <Sec title={t('ws.ctl.events')} testid="f54-events">
                {[...rec.events.map((e: any) => ({ ...e, k: 'EV' })), ...rec.crs.map((c: any) => ({ ...c, k: 'CR' }))].sort((a: any, b?: any) => a.at - b.at).map((e: any) => (
                  <div key={e.id} className="c4-row" data-testid={'f54-event-' + e.id}><b>{e.id}</b><span>{e.title}</span><Chip kind={e.status === 'Rejected' ? 'bad' : 'good'}>{e.status || t('ws.ctl.accepted')}</Chip><span className="c4-muted">{e.k === 'EV' ? dmy(e.finishBefore) + ' → ' + dmy(e.finishAfter) + ' · +' + nf(e.addedCost, 2) : '+' + nf(e.addedCost, 2) + (e.baseline ? ' · ' + e.baseline : '')}</span></div>
                ))}
              </Sec>
            ) : null}
          </>
        ) : null}

        {tab === 'action' ? (
          <Sec title={t('ws.ctl.action_title')} testid="f54-action">
            <div className="c8-form">
              <label className="c4-field">{t('ws.ctl.name')}<input value={ca.name} onChange={(e: any) => setCa({ ...ca, name: e.target.value })} data-testid="f54-ca-name" /></label>
              <label className="c4-field">{t('ws.ctl.dur')}<input type="number" min="0" value={ca.dur} onChange={(e: any) => setCa({ ...ca, dur: e.target.value })} data-testid="f54-ca-dur" /></label>
              <label className="c4-field">{t('ws.ctl.after')}<select value={afterId} onChange={(e: any) => setCa({ ...ca, after: e.target.value })} data-testid="f54-ca-after">{works.map((a: any) => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}</select></label>
            </div>
            <div className="c8-bar" style={{ margin: '8px 0' }}>{resList.map((r: any) => <label key={r.id} className="c4-sub">{r.id} <input type="number" min="0" style={{ width: 52 }} value={(ca as any).req[r.id] || ''} onChange={(e: any) => setCa({ ...ca, req: { ...ca.req, [r.id]: e.target.value } })} data-testid={'f54-ca-res-' + r.id} aria-label={r.id} /></label>)}</div>
            {caPv.ok ? <Preview pv={caPv} cur={cur} t={t} testid="f54-ca" /> : <div className="c8-banner bad" role="alert" data-testid="f54-ca-bad">{caPv.error}</div>}
            <div className="c8-bar" style={{ marginTop: 8 }}><Btn kind="primary" onClick={acceptAction} disabled={!caPv.ok} data-testid="f54-ca-accept">{t('ws.ctl.accept')}</Btn><Btn onClick={() => setCa({ name: 'Rework', dur: 3, after: '', req: {} })} data-testid="f54-ca-reject">{t('ws.ctl.reject')}</Btn><span className="c4-note">{t('ws.ctl.action_note', { n: factRows })}</span></div>
          </Sec>
        ) : null}

        {tab === 'change' ? (
          <>
            <Sec title={crId} testid="f54-cr">
              <label className="c4-field">{t('ws.ctl.cr_title')}<input value={cr.title} onChange={(e: any) => setCr({ ...cr, title: e.target.value })} data-testid="f54-cr-title" /></label>
              <table className="c4-tbl" style={{ marginTop: 6 }}><thead><tr><th>{t('ws.ctl.name')}</th><th className="n">{t('ws.ctl.dur')}</th><th className="n">{t('ws.ctl.item_cost')}</th><th aria-label={i18nTr('ws.au.col_actions')} /></tr></thead>
                <tbody>{cr.items.map((it: any, k?: any) => (
                  <tr key={k}><td><input value={it.name} onChange={(e: any) => setCr({ ...cr, items: cr.items.map((x: any, j?: any) => (j === k ? { ...x, name: e.target.value } : x)) })} data-testid={'f54-cr-name-' + k} aria-label={t('ws.ctl.name')} /></td>
                    <td className="n"><input type="number" min="0" style={{ width: 64 }} value={it.dur} onChange={(e: any) => setCr({ ...cr, items: cr.items.map((x: any, j?: any) => (j === k ? { ...x, dur: e.target.value } : x)) })} data-testid={'f54-cr-dur-' + k} aria-label={t('ws.ctl.dur')} /></td>
                    <td className="n"><input type="number" min="0" style={{ width: 90 }} value={it.cost} onChange={(e: any) => setCr({ ...cr, items: cr.items.map((x: any, j?: any) => (j === k ? { ...x, cost: e.target.value } : x)) })} data-testid={'f54-cr-cost-' + k} aria-label={t('ws.ctl.item_cost')} /></td>
                    <td>{cr.items.length > 1 ? <Btn kind="link" onClick={() => setCr({ ...cr, items: cr.items.filter((_: any, j?: any) => j !== k) })}>{t('ws.ctl.remove')}</Btn> : null}</td></tr>))}</tbody></table>
              <div className="c8-bar" style={{ margin: '6px 0' }}><Btn onClick={() => setCr({ ...cr, items: [...cr.items, { name: 'Item ' + (cr.items.length + 1), dur: 3, cost: 0 }] })} data-testid="f54-cr-add">{t('ws.ctl.add_item')}</Btn><span className="c4-note">{t('ws.ctl.cr_after', { id: crAfter || '-' })}</span></div>
              {crPv.ok ? (
                <>
                  <Preview pv={crPv} cur={cur} t={t} testid="f54-cr" />
                  <div className="c4-kpis" style={{ marginTop: 8 }} data-testid="f54-bl">
                    <Kpi label={t('ws.ctl.new_baseline', { id: blId })} value={cur(impact!.bac)} sub="BAC" testid="f54-bl-bac" /><Kpi label="EAC" value={cur(impact!.eac)} testid="f54-bl-eac" /><Kpi label={t('ws.ctl.finish')} value={dmy((crPv as any)!.after.finish)} testid="f54-bl-finish" /><Kpi label={t('ws.ctl.duration')} value={(crPv as any)!.after.days + ' d'} />
                  </div>
                  {!eva.ok ? <div className="c4-note">{t('ws.ctl.no_cost_note')}</div> : null}
                </>
              ) : <div className="c8-banner bad" role="alert">{crPv.error}</div>}
              <div className="c8-bar" style={{ marginTop: 8 }}><Btn kind="primary" onClick={acceptCr} disabled={!crPv.ok || !!rec.closed} data-testid="f54-cr-accept">{t('ws.ctl.cr_accept', { bl: blId })}</Btn><Btn onClick={rejectCr} disabled={!crPv.ok} data-testid="f54-cr-reject">{t('ws.ctl.reject')}</Btn></div>
            </Sec>
            {rec.baselines.length ? (
              <Sec title={t('ws.ctl.baselines')} testid="f54-baselines">
                {rec.baselines.map((b: any) => <div key={b.id} className="c4-row" data-testid={'f54-bl-' + b.id}><b>{b.id}</b><span>{b.cr}</span><span className="c4-muted">BAC {cur(b.bac)} {'·'} EAC {cur(b.eac)} {'·'} {dmy(b.finish)}</span></div>)}
              </Sec>
            ) : null}
          </>
        ) : null}

        {tab === 'trunc' ? (
          <Sec title={t('ws.ctl.trunc_title')} testid="f54-trunc">
            <div className="c8-form">
              <label className="c4-field">{t('ws.ctl.source')}<input value={active ? (active.project as any).code + ' ' + (active.cutoff as any).label : '—'} readOnly data-testid="f54-tr-source" /></label>
              <label className="c4-field">{t('ws.ctl.dd')}<input type="date" value={ddIso} onChange={(e: any) => setTr({ ...tr, dd: e.target.value })} data-testid="f54-tr-dd" /></label>
              {tr.mode === 'interval' ? <><label className="c4-field">{t('ws.ctl.from')}<input type="date" value={tr.from || ddIso} onChange={(e: any) => setTr({ ...tr, from: e.target.value })} data-testid="f54-tr-from" /></label><label className="c4-field">{t('ws.ctl.to')}<input type="date" value={tr.to || nextPeriod(ddIso)} onChange={(e: any) => setTr({ ...tr, to: e.target.value })} data-testid="f54-tr-to" /></label></> : null}
            </div>
            <div className="c4-sub" style={{ margin: '8px 0 2px' }}>{t('ws.ctl.keep')}</div>
            <Radio value={tr.mode} onChange={(v: any) => setTr({ ...tr, mode: v })} testid="f54-tr-mode" options={[{ v: 'after', label: t('ws.ctl.m_after') }, { v: 'before', label: t('ws.ctl.m_before') }, { v: 'interval', label: t('ws.ctl.m_interval') }]} />
            <div className="c4-sub" style={{ margin: '8px 0 2px' }}>{t('ws.ctl.links')}</div>
            <Radio value={tr.link} onChange={(v: any) => setTr({ ...tr, link: v })} testid="f54-tr-link" options={[{ v: 'snet', label: t('ws.ctl.l_snet') }, { v: 'drop', label: t('ws.ctl.l_drop') }, { v: 'milestone', label: t('ws.ctl.l_milestone') }]} />
            <div className="c4-note" style={{ marginTop: 8 }} data-testid="f54-tr-result">{trRes.ok ? t('ws.ctl.trunc_preview', { kept: trRes.kept, removed: trRes.removed, finish: trRes.cpm.makespan + ' d' }) : trRes.error}</div>
            <div className="c8-bar" style={{ marginTop: 8 }}><Btn kind="primary" onClick={truncateNow} disabled={!trRes.ok || !active} data-testid="f54-tr-go">{t('ws.ctl.trunc_go')}</Btn>{!active ? <span className="c4-note">{t('ws.ctl.not_stored')}</span> : null}</div>
          </Sec>
        ) : null}

        {tab === 'close' ? (
          <Sec title={t('ws.ctl.close_title')} testid="f54-close">
            {rec.closed ? (
              <>
                <div className="c4-note" data-testid="f54-closed-note">{t('ws.ctl.closed_note', { when: new Date(rec.closed.at).toISOString().slice(0, 10), n: rec.closed.lessons.length })}</div>
                <ul>{rec.closed.lessons.map((l: any, i?: any) => <li key={i}>{l}</li>)}</ul>
                <div className="c8-bar"><Btn onClick={reopen} data-testid="f54-reopen">{t('ws.ctl.reopen')}</Btn></div>
              </>
            ) : (
              <>
                <label className="c4-field">{t('ws.ctl.lessons')}<textarea rows={4} value={lessons} onChange={(e: any) => setLessons(e.target.value)} placeholder={t('ws.ctl.lessons_ph')} data-testid="f54-lessons" /></label>
                <Check checked={archiveIt} onChange={setArchiveIt} label={t('ws.ctl.archive')} sub={t('ws.ctl.archive_sub')} testid="f54-archive" />
                <div className="c8-bar" style={{ marginTop: 8 }}><Btn onClick={finalReport} disabled={!revs.length} data-testid="f54-final">{t('ws.ctl.final')}</Btn><Btn kind="primary" onClick={closeProject} data-testid="f54-close-go">{t('ws.ctl.close_go')}</Btn></div>
              </>
            )}
          </Sec>
        ) : null}
      </div>
    </div>
  );
}

// before / after card of an action or change request
function Preview({ pv, cur, t, testid }: any) {
  const sg = (n: any) => (n > 0 ? '+' : '') + n;
  return (
    <div data-testid={testid + '-preview'}>
      <table className="c4-tbl">
        <thead><tr><th aria-label={i18nTr('ws.au.col_actions')} /><th className="n">{t('ws.ctl.before')}</th><th className="n">{t('ws.ctl.after')}</th><th className="n">{t('ws.ctl.change')}</th></tr></thead>
        <tbody>
          <tr><td>{t('ws.ctl.finish')}</td><td className="n c4-mono" data-testid={testid + '-fin-before'}>{dmy(pv.before.finish)}</td><td className="n c4-mono" data-testid={testid + '-fin-after'}>{dmy(pv.after.finish)}</td><td className="n c4-mono">{sg(pv.shiftDays)} d ({sg(pv.shiftWd)} wd)</td></tr>
          <tr><td>{t('ws.ctl.cost')}</td><td className="n c4-mono" data-testid={testid + '-cost-before'}>{cur(pv.before.cost)}</td><td className="n c4-mono" data-testid={testid + '-cost-after'}>{cur(pv.after.cost)}</td><td className="n c4-mono" data-testid={testid + '-cost-change'}>{(pv.costChange > 0 ? '+' : '') + cur(pv.costChange)}</td></tr>
        </tbody>
      </table>
      <div className="c4-note" data-testid={testid + '-added'}>{t('ws.ctl.added', { cost: cur(pv.addedCost) })}</div>
      <div className="c4-note" data-testid={testid + '-formula'}>{pv.items.map((i: any) => i.formula + ' = ' + cur(i.cost)).join(' + ')}{pv.timeCost ? ' · ' + t('ws.ctl.time_cost', { cost: cur(pv.timeCost) }) : ''}</div>
    </div>
  );
}
