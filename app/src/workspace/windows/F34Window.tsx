// F34 Performance Input: the period table with yellow input cells, the progress rules, Apply (next version at the new data date), the performance
// archive with drill-down and the actual material costs. Rules and maths: workspace/logic/perfInput.js, Apply over the store: perfApply.js.
import React from 'react';
import * as P from '../logic/perfInput.js';
import { applyPeriod, dryRun, defaultApply, normalizeApply } from '../logic/perfApply.js';
import { fmtDate, nextPeriod } from '../../projects/store.ts';
import F34Pages from './F34Pages.tsx';
import F34P6Progress from './F34P6Progress.tsx';
import { useAppRev, useRun, Btn, Chip, Sec, Tabs, Check, Kpi, money } from './c08kit.tsx';
import { keyActivate } from '../../util/keyActivate.ts';
import type { WinWindowProps } from './winApi.ts';

// editable yellow cell: the value is held locally and written (one undo step) when the cell loses focus with a changed value
function Cell({ value, onCommit, type = 'number', title, flag, testid, width }: any) {
  const [v, setV] = React.useState(value == null ? '' : String(value));
  React.useEffect(() => { setV(value == null ? '' : String(value)); }, [value]);
  const done: any = () => { if (v !== (value == null ? '' : String(value))) onCommit(v); };
  return (
    <td className={'c8-edit' + (flag ? ' c8-flag' : '')} title={title}>
      <input type={type === 'date' ? 'date' : 'text'} inputMode={type === 'number' ? 'decimal' : undefined} value={v} onChange={(e: any) => setV(e.target.value)} onBlur={done}
        onKeyDown={(e: any) => { if (e.key === 'Enter') e.target.blur(); }} style={{ minWidth: width || 64, textAlign: type === 'date' ? 'left' : 'right' }} data-testid={testid} aria-label={testid} />
    </td>
  );
}
const f1: any = (v: any) => (v == null ? '' : Math.round(v * 100) / 100);

export default function F34Window({ api, props }: WinWindowProps) {
  const t: any = api.t, app: any = api.app, E: any = app.E, store: any = app.projApi;
  useAppRev(api);
  const project: any = api.project(), rec: any = P.readRecord(project), active: any = app.projActive ? app.projActive() : null;
  const startDate: any = app.state.startDate;
  const [tabSel, setTab] = React.useState((props && props.tab) || 'input');
  const [run, err, setErr] = useRun();
  const [ok, setOk] = React.useState('');
  const [onlyIn, setOnlyIn] = React.useState(true);
  const [showSub, setShowSub] = React.useState(() => Object.keys(P.readRecord(api.project()).input.rows).some((k: any) => k.includes('|')));
  const [dlg, setDlg] = React.useState(false);
  const [ao, setAo] = React.useState(defaultApply());
  const [dry, setDry] = React.useState<any>(null);
  const [done, setDone] = React.useState<any>(null);
  const [arch, setArch] = React.useState<any>(null), [perErr, setPerErr] = React.useState<any>(null), [picked, setPicked] = React.useState<any[]>([]);
  const [open, setOpen] = React.useState(() => new Set());
  const tab: any = tabSel;
  const startIso: any = active ? active.cutoff.cutoff_date : (P.isoOf(project.dataDate | 0, startDate) || startDate);
  const endIso: any = rec.input.periodEnd || nextPeriod(startIso);
  const per: any = P.periodOf({ startDate, startIso, endIso });
  const cpm: any = React.useMemo(() => E.solveCPM(project), [project]); // eslint-disable-line react-hooks/exhaustive-deps
  const ids: any = P.includedIds(project, cpm, per, rec.input);
  const shown: any = onlyIn ? ids : project.activities.filter(P.isWork).map((a: any) => a.id);
  const byId: any = new Map(project.activities.map((a: any) => [a.id, a]));
  const ctx: any = { project, plan: rec.plan, archive: rec.archive, mode: rec.input.volMode, ddFrom: per.ddFrom, ddTo: per.ddTo, startDate };
  const subs: any = React.useMemo(() => (showSub ? P.subRowsOf(project) : null), [showSub, project]); // eslint-disable-line react-hooks/exhaustive-deps
  const spiderOn: any = !!(project.spiderSource && app.calcProfile && app.calcProfile() === 'spider');
  // every write reads the CURRENT record, so two quick edits never overwrite each other
  const mutate: any = (fn: any, label: any) => { const cur = P.readRecord(api.project()), next = fn(cur); api.setExt('F34', { plan: next.plan, input: next.input, archive: next.archive }, label); };
  const setEntry: any = (id: any, field: any, value: any) => mutate((c: any) => ({ ...c, input: { ...c.input, rows: { ...c.input.rows, [id]: { ...(c.input.rows[id] || {}), [field]: value } } } }), t('ws.perf.entry_label', { id }));
  const setPlan: any = (id: any, patch: any) => mutate((c: any) => ({ ...c, plan: { ...c.plan, [id]: { ...(c.plan[id] || {}), ...patch } } }), t('ws.perf.plan_label', { id }));
  const setInput: any = (patch: any, label: any) => mutate((c: any) => ({ ...c, input: { ...c.input, ...patch } }), label || t('ws.perf.period_label'));
  const addIds: any = (list: any) => mutate((c: any) => ({ ...c, input: { ...c.input, ids: [...new Set([...(c.input.ids || []), ...list])] } }), t('ws.perf.add_label'));
  const sel: any = api.selection();

  // ---- the Apply preview: results of every row, the ignored inputs, the finish before and after
  const preview: any = React.useMemo(() => {
    const out: any = P.applyInput(project, rec, { startDate, startIso, endIso, ids, fromVer: active ? active.cutoff.ver : null, toVer: active ? active.cutoff.ver + 1 : null });
    const after: any = out.errors.length ? null : E.solveCPM(out.project);
    const wd: any = project.defaultCal === 'wd5', span: any = (r: any) => (wd ? r.makespanWd : r.makespan);
    return { out, finishBefore: cpm.ok ? span(cpm) : null, finishAfter: after && after.ok ? span(after) : null, wd };
  }, [project, endIso, startIso, startDate]); // eslint-disable-line react-hooks/exhaustive-deps
  const resOf: any = new Map(preview.out.results.map((r: any) => [r.id, r]));
  const errOf: any = (id: any, f: any) => preview.out.errors.find((e: any) => e.id === id && e.field === f);
  const flagOf: any = (id: any, f: any) => preview.out.flags.find((x: any) => x.id === id && x.field === f);

  const setOpt: any = (patch: any) => { setAo((o: any) => normalizeApply({ ...o, ...patch })); setDry(null); };
  const doDry: any = () => setDry(dryRun(E, { project, rec, startDate, startIso, endIso, ids, fromVer: active ? active.cutoff.ver : null, toVer: active ? active.cutoff.ver + 1 : null }, ao));
  const doApply: any = () => run(async () => {
    if (preview.out.errors.length) throw new Error(preview.out.errors.map((e: any) => (e.id ? e.id + ': ' : '') + e.text).join('; '));
    if (active) {
      const res: any = await applyPeriod(store, E, { cid: active.cutoff.id, project, startDate, endIso, ids, options: ao as any });
      app.pushUpdate('version', 'Saved ' + res.row.code + ' · ' + res.cutoff.label, 'performance input · data date ' + res.cutoff.cutoff_date);
      await app.projLoad();
      await app.projOpen((await store.projects()).find((p: any) => p.id === res.row.id), res.cutoff.id);
      if (app.runScriptHooks) app.runScriptHooks('perf'); // wave D: Execute after transferring performance data
      if (res.options.level && app.runLevel) app.runLevel(false); // Ctrl+F9: levelled as well, one calculation step on the new version
      setDlg(false); setDry(null); setDone({ file: res.file, base: res.baseFile, baseCid: res.baseCid, eva: res.eva, options: res.options, date: fmtDate(res.cutoff.cutoff_date) });
      setOk(t('ws.perf.applied', { file: res.file, date: fmtDate(res.cutoff.cutoff_date) }));
    } else {
      const r: any = api.commit(preview.out.project, t('ws.perf.apply_label'));
      if (!r.ok) throw new Error(r.error);
      if (app.runScriptHooks) app.runScriptHooks('perf');
      if (ao.level && app.runLevel) app.runLevel(false);
      setDlg(false); setDry(null); setDone({ file: '', base: '', baseCid: null, eva: null, options: ao, date: fmtDate(endIso) }); setOk(t('ws.perf.applied_open', { date: fmtDate(endIso) }));
    }
  });

  // ---- hierarchy: WBS header rows above their activities
  const tree: any = [];
  let seen: any = [];
  for (const id of shown) {
    const a: any = byId.get(id), path: any = String(a.wbs || '').split(' / ').filter(Boolean);
    path.forEach((seg: any, lev: any) => { if (seen[lev] !== seg || seen.slice(0, lev).join('/') !== path.slice(0, lev).join('/')) { tree.push({ head: true, lev: lev + 1, name: seg, key: path.slice(0, lev + 1).join('/') }); } });
    seen = path;
    tree.push({ a, lev: path.length + 1 });
  }
  const cols: any = 25;
  const kindName: any = (k: any) => t('ws.perf.k_' + k);
  const notIn: any = project.activities.filter((a: any) => P.isWork(a) && a.status !== 'Complete' && !ids.includes(a.id));
  const cost: any = (v: any) => money(project.currency, v);
  const archTotals: any = P.archiveTotals(rec.archive);
  // assignment, team and material rows under an activity: yellow cells that the activity row sums
  const subRow: any = (r: any, lev: any, isMat: any) => {
    const e: any = rec.input.rows[r.key] || {}, er: any = preview.out.errors.find((x: any) => x.field === r.key);
    const cell: any = (f: any) => <Cell value={e[f]} onCommit={(v: any) => setEntry(r.key, f, v)} testid={'f34-sub-' + f + '-' + r.key} flag={!!er} title={er ? er.text : undefined} />;
    return (
      <tr key={r.key} className="c4-muted" data-testid={'f34-sub-' + r.key}>
        <td className="c4-mono">{lev + 1}</td><td className="c4-mono">{r.code}</td><td style={{ paddingLeft: (lev + 1) * 10 }}>{r.name}</td>
        <td><Chip kind="na">{t(isMat ? 'ws.perf.k_mat' : r.kind === 'crew' ? 'ws.perf.k_team' : r.kind === 'skill' ? 'ws.perf.k_skill' : 'ws.perf.k_res')}</Chip></td>
        <td colSpan={14} />
        {isMat ? <td colSpan={3} /> : <>{cell('resHours')}{cell('workload')}<td /></>}
        {isMat ? <>{cell('matConsumed')}{cell('matFixed')}</> : <><td /><td /></>}
        <td colSpan={2} />
      </tr>
    );
  };

  return (
    <div className="c4" data-testid="f34">
      <div className="c4-head">
        <span className="c4-title">{t('ws.perf.title')}</span>
        <span className="c4-sub" data-testid="f34-period">{fmtDate(startIso)} - {fmtDate(endIso)} · {active ? active.project.code + ' ' + active.cutoff.label : project.name}</span>
        <span className="c4-grow" />
        <label className="c4-sub" htmlFor="f34-end">{t('ws.perf.period_end')}</label>
        <input id="f34-end" type="date" value={endIso} onChange={(e: any) => setInput({ periodEnd: e.target.value })} data-testid="f34-end" style={{ font: 'inherit', padding: '3px 6px', border: '1px solid var(--line-2)', borderRadius: 5 }} />
        <Btn onClick={() => api.open && api.open('F218')} data-testid="f34-btn-f218" title={t('ws.tip.f34_btn_f218')}>Weekly Progress (F218)</Btn>
        <Btn kind="primary" onClick={() => setDlg(true)} disabled={!per.ok} data-testid="f34-apply">{t('ws.perf.apply')}</Btn>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ v: 'input', label: t('ws.perf.tab_input') }, { v: 'p6', label: t('ws.w2a.tab_progress') }, { v: 'archive', label: t('ws.perf.tab_archive') }, { v: 'mat', label: t('ws.perf.tab_mat') }]} />
      <div className="c4-body">
        {err ? <div className="c8-banner bad" role="alert" data-testid="f34-error"><span>{err}</span><span className="c4-grow" /><Btn onClick={() => setErr('')}>{t('ws.ver.dismiss')}</Btn></div> : null}
        {ok ? <div className="c8-banner good" data-testid="f34-ok"><span>{ok}</span><span className="c4-grow" /><Btn onClick={() => setOk('')}>{t('ws.ver.dismiss')}</Btn></div> : null}
        {spiderOn ? <div className="c8-banner" data-testid="f34-spider">{t('ws.perf.spider_note')}<span className="c4-grow" /><Btn onClick={() => app.setCalcProfile && app.setCalcProfile('day')}>{t('ws.perf.show_day')}</Btn></div> : null}
        {!per.ok ? <div className="c8-banner bad">{t('ws.perf.bad_period')}</div> : null}

        {tab === 'p6' ? <F34P6Progress api={api} /> : null}
        {dlg ? (
          <Sec title={t('ws.perf.apply_title')} testid="f34-dialog" kind="warn">
            <div className="c4-kpis">
              <Kpi label={t('ws.perf.rows')} value={preview.out.results.length} testid="f34-rows" />
              <Kpi label={t('ws.perf.data_date')} value={fmtDate(endIso)} />
              <Kpi label={t('ws.perf.finish_before')} value={preview.finishBefore == null ? '—' : preview.finishBefore + (preview.wd ? ' wd' : ' d')} />
              <Kpi label={t('ws.perf.finish_after')} value={preview.finishAfter == null ? '—' : preview.finishAfter + (preview.wd ? ' wd' : ' d')} testid="f34-finish-after" />
              <Kpi label={t('ws.perf.result')} value={active ? active.project.code + '.' + String(active.cutoff.ver + 1).padStart(3, '0') : '—'} testid="f34-result" />
            </div>
            <div className="c4-note" style={{ margin: '6px 0' }}>{t(active ? 'ws.perf.apply_steps' : 'ws.perf.apply_steps_open')}</div>
            <Check checked={ao.reschedule} onChange={(v: any) => setOpt({ reschedule: v })} label={t('ws.perf.opt_resched')} sub={t('ws.perf.opt_resched_sub')} testid="f34-opt-resched" />
            <Check checked={ao.level} onChange={(v: any) => setOpt({ level: v })} off={!ao.reschedule} label={t('ws.perf.opt_level')} sub={t('ws.perf.opt_level_sub')} testid="f34-opt-level" />
            <Check checked={ao.eva} onChange={(v: any) => setOpt({ eva: v })} label={t('ws.perf.opt_eva')} sub={t('ws.perf.opt_eva_sub')} testid="f34-opt-eva" />
            {preview.out.flags.length ? <div className="c4-note" data-testid="f34-flags">{preview.out.flags.map((f: any) => f.id + ': ' + f.text).join(' · ')}</div> : null}
            {preview.out.errors.length ? <div className="c4-bad" role="alert">{preview.out.errors.map((e: any) => (e.id ? e.id + ': ' : '') + e.text).join('; ')}</div> : null}
            <div className="c8-bar" style={{ marginTop: 8 }}>
              <Btn onClick={doDry} data-testid="f34-dry">{t('ws.perf.dry')}</Btn>
              <Btn kind="primary" onClick={doApply} disabled={!preview.out.results.length || preview.out.errors.length > 0} data-testid="f34-do-apply">{t('ws.perf.apply')}</Btn>
              <Btn onClick={() => setDlg(false)}>{t('ws.ver.cancel')}</Btn>
            </div>
          </Sec>
        ) : null}

        {dry && dlg ? (
          <Sec title={t('ws.perf.dry_title')} kind={dry.errors.length ? 'bad' : 'good'} testid="f34-dry-result">
            <div data-testid="f34-dry-line">{dry.errors.length ? dry.errors.map((e: any) => (e.id ? e.id + ': ' : '') + e.text).join('; ') : t('ws.perf.dry_line', { rows: dry.rows, n: dry.changes.length, a: dry.finishBefore == null ? '-' : dry.finishBefore, b: dry.finishAfter == null ? '-' : dry.finishAfter, u: dry.wd ? 'wd' : 'd' })}</div>
            {dry.options.reschedule ? null : <div className="c4-note">{t('ws.perf.dry_nores')}</div>}
            {dry.eva ? <div className="c4-note" data-testid="f34-dry-eva">{dry.eva.ok ? t('ws.perf.eva_line', { bcwp: dry.eva.bcwp, acwp: dry.eva.acwp, bcws: dry.eva.bcws, spi: dry.eva.spi == null ? '-' : dry.eva.spi.toFixed(2), cpi: dry.eva.cpi == null ? '-' : dry.eva.cpi.toFixed(2) }) : t('ws.perf.eva_none', { why: dry.eva.reason })}</div> : null}
            <div className="c4-note">{t('ws.perf.dry_nothing')}</div>
          </Sec>
        ) : null}
        {done ? (
          <Sec title={t('ws.perf.res_title')} kind="good" testid="f34-result-card">
            <div data-testid="f34-res-line">{done.file ? t('ws.perf.res_line', { file: done.file, base: done.base, date: done.date }) : t('ws.perf.applied_open', { date: done.date })}</div>
            {done.options.reschedule ? <div className="c4-note">{done.options.level ? t('ws.perf.res_level') : t('ws.perf.res_resched')}</div> : <div className="c4-note">{t('ws.perf.dry_nores')}</div>}
            {done.eva ? <div className="c4-note" data-testid="f34-res-eva">{done.eva.ok ? t('ws.perf.eva_line', { bcwp: done.eva.bcwp, acwp: done.eva.acwp, bcws: done.eva.bcws, spi: done.eva.spi == null ? '-' : done.eva.spi.toFixed(2), cpi: done.eva.cpi == null ? '-' : done.eva.cpi.toFixed(2) }) : t('ws.perf.eva_none', { why: done.eva.reason })}</div> : null}
            <div className="c8-bar" style={{ marginTop: 6 }}>
              {done.baseCid ? <Btn onClick={() => api.open('F36', { a: done.baseCid })} data-testid="f34-res-compare">{t('ws.perf.res_compare')}</Btn> : null}
              <Btn onClick={() => api.open('F62')} data-testid="f34-res-variance">{t('ws.perf.res_variance')}</Btn>
              <Btn onClick={() => api.open('F62')} data-testid="f34-res-trend">{t('ws.perf.res_trend')}</Btn>
              <Btn kind="link" onClick={() => setDone(null)}>{t('ws.ver.dismiss')}</Btn>
            </div>
          </Sec>
        ) : null}

        {tab === 'input' ? (
          <>
            <div className="c8-bar">
              <Btn onClick={() => addIds(sel.filter((id: any) => byId.has(id)))} disabled={!sel.length} data-testid="f34-add-sel">{t('ws.perf.add_sel')}</Btn>
              <select value="" onChange={(e: any) => { if (e.target.value) addIds([e.target.value]); }} aria-label={t('ws.perf.add')} data-testid="f34-add-pick"><option value="">{t('ws.perf.add')}</option>{notIn.map((a: any) => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}</select>
              <Check checked={onlyIn} onChange={setOnlyIn} label={t('ws.perf.only_in')} testid="f34-only" />
              <Check checked={showSub} onChange={setShowSub} label={t('ws.perf.show_sub')} testid="f34-show-sub" />
              <span className="c4-grow" />
              <label className="c4-sub" htmlFor="f34-mode">{t('ws.perf.field')}</label>
              <select id="f34-mode" value={rec.input.volMode} onChange={(e: any) => setInput({ volMode: e.target.value }, t('ws.perf.mode_label'))} data-testid="f34-mode">
                <option value="cum">{t('ws.perf.mode_cum')}</option><option value="period">{t('ws.perf.mode_period')}</option>
              </select>
            </div>
            <div className="c8-scroll" style={{ flex: 1, minHeight: 160 }}>
              <table className="c4-tbl c8-perf" data-testid="f34-table" style={{ minWidth: 1900 }}>
                <thead>
                  <tr>
                    <th>{t('ws.perf.lev')}</th><th>{t('ws.perf.code')}</th><th>{t('ws.perf.name')}</th><th>{t('ws.perf.type')}</th><th>{t('ws.perf.status')}</th><th className="n">{t('ws.perf.remain_h')}</th><th>{t('ws.perf.flags')}</th><th>{t('ws.perf.p_start')}</th><th>{t('ws.perf.p_finish')}</th>
                    <th className="n">{t('ws.perf.vol_plan')}</th><th className="n">{t('ws.perf.vol_before')}</th><th className="n">{t('ws.perf.vol_done')}</th><th className="n">{t('ws.perf.vol_rem')}</th><th className="n">{t('ws.perf.pct')}</th>
                    <th className="n">{t('ws.perf.dur_before')}</th><th className="n">{t('ws.perf.dur_spent')}</th><th className="n">{t('ws.perf.dur_remain')}</th><th className="n">{t('ws.perf.qty')}</th><th className="n">{t('ws.perf.res_hours')}</th><th className="n">{t('ws.perf.workload')}</th>
                    <th className="n">{t('ws.perf.mat_before')}</th><th className="n">{t('ws.perf.mat_cons')}</th><th className="n">{t('ws.perf.mat_fixed')}</th><th>{t('ws.perf.act_start')}</th><th>{t('ws.perf.act_finish')}</th>
                  </tr>
                </thead>
                <tbody>
                  {tree.map((row: any, i: any) => {
                    if (row.head) return <tr key={"h" + row.key + i} className="c8-head"><td className="c4-mono">{row.lev}</td><td /><td><b style={{ paddingLeft: (row.lev - 1) * 12 }}>{row.name}</b></td><td colSpan={cols - 3} /></tr>;
                    const a: any = row.a, id: any = a.id, e: any = rec.input.rows[id] || {}, p: any = P.planOf(a, rec.plan), kind: any = P.kindOf(a, rec.plan), b: any = P.rowBefore(a, rec.plan, rec.archive), r: any = resOf.get(id);
                    const dur: any = kind === 'duration', prod: any = kind === 'productivity';
                    const hpd: any = P.hpdOf(project, a);
                    const fl: any = (f: any) => flagOf(id, f), er: any = (f: any) => errOf(id, f);
                    const txt: any = (f: any) => (fl(f) ? fl(f).text : er(f) ? er(f).text : undefined);
                    const bad: any = (f: any) => !!fl(f) || !!er(f);
                    return (
                      <React.Fragment key={id}>
                      <tr data-testid={'f34-row-' + id}>
                        <td className="c4-mono">{row.lev}</td><td className="c4-mono">{id}</td><td style={{ paddingLeft: row.lev * 10, minWidth: 190 }}>{a.name}</td><td><Chip kind="na">{kindName(kind)}</Chip></td>
                        <td data-testid={'f34-res-' + id} className="c8-nw">{r ? <><Chip kind={r.status === 'Complete' ? 'good' : r.status === 'Active' ? 'warn' : 'na'}>{r.status}</Chip> {f1(r.pct)}%</> : ''}</td>
                        <td className="n c4-mono" data-testid={'f34-remain-' + id}>{r && r.remainH != null ? f1(r.remainH) : ''}{r && r.remain != null && hpd ? <span className="c4-muted"> ({r.remain} d)</span> : ''}</td>
                        <td className="c4-note" data-testid={'f34-flag-' + id}>{[...preview.out.flags.filter((x: any) => x.id === id), ...preview.out.errors.filter((x: any) => x.id === id)].map((x: any) => x.field).join(', ')}</td>
                        <td className="c8-nw">{cpm.ok && cpm.S[id] != null ? fmtDate(P.isoOf(cpm.S[id], startDate)) : ''}</td><td className="c8-nw">{cpm.ok && cpm.F[id] != null ? fmtDate(P.isoOf(cpm.F[id] - (cpm.F[id] > cpm.S[id] ? 1 : 0), startDate)) : ''}</td>
                        <Cell value={p.vol} onCommit={(v: any) => setPlan(id, { vol: v === '' ? null : +v })} testid={'f34-plan-' + id} title={t('ws.perf.vol_plan_tip', { unit: p.unit || '' })} />
                        <td className="n c4-mono">{f1(b.volBefore)}</td>
                        <Cell value={e.volDone} onCommit={(v: any) => setEntry(id, 'volDone', v)} testid={'f34-voldone-' + id} flag={bad('volDone')} title={txt('volDone')} />
                        <Cell value={e.volRem} onCommit={(v: any) => setEntry(id, 'volRem', v)} testid={'f34-volrem-' + id} flag={bad('volRem')} title={txt('volRem')} />
                        <Cell value={e.pct} onCommit={(v: any) => setEntry(id, 'pct', v)} testid={'f34-pct-' + id} flag={bad('pct') || bad('noVolume')} title={txt('noVolume')} />
                        <td className="n c4-mono">{f1(b.spentH)}</td>
                        <Cell value={e.durSpentH} onCommit={(v: any) => setEntry(id, 'durSpentH', v)} testid={'f34-spent-' + id} flag={bad('durSpentH')} title={txt('durSpentH')} />
                        <Cell value={e.durRemainH} onCommit={(v: any) => setEntry(id, 'durRemainH', v)} testid={'f34-remh-' + id} flag={bad('durRemainH')} title={txt('durRemainH')} />
                        <Cell value={e.qtyActual} onCommit={(v: any) => setEntry(id, 'qtyActual', v)} testid={'f34-qty-' + id} />
                        <Cell value={e.resHours} onCommit={(v: any) => setEntry(id, 'resHours', v)} testid={'f34-reshours-' + id} flag={bad('resHours')} title={txt('resHours')} />
                        <Cell value={e.workload} onCommit={(v: any) => setEntry(id, 'workload', v)} testid={'f34-workload-' + id} flag={bad('workload')} title={txt('workload')} />
                        <td className="n c4-mono">{f1(b.matBefore)}</td>
                        <Cell value={e.matConsumed} onCommit={(v: any) => setEntry(id, 'matConsumed', v)} testid={'f34-matcons-' + id} flag={bad('matConsumed')} title={txt('matConsumed')} />
                        <Cell value={e.matFixed} onCommit={(v: any) => setEntry(id, 'matFixed', v)} testid={'f34-matfix-' + id} flag={bad('matFixed')} title={txt('matFixed')} />
                        <Cell value={e.actStart} type="date" onCommit={(v: any) => setEntry(id, 'actStart', v)} testid={'f34-astart-' + id} flag={bad('actStart')} title={txt('actStart')} width={118} />
                        <Cell value={e.actFinish} type="date" onCommit={(v: any) => setEntry(id, 'actFinish', v)} testid={'f34-afinish-' + id} flag={bad('actFinish')} title={txt('actFinish')} width={118} />
                      </tr>
                      {subs ? [...(subs.asg.get(id) || []).map((r: any) => subRow(r, row.lev, false)), ...(subs.mat.get(id) || []).map((r: any) => subRow(r, row.lev, true))] : null}
                      </React.Fragment>
                    );
                  })}
                  {!tree.length ? <tr><td colSpan={cols} className="c4-muted" data-testid="f34-empty">{t('ws.perf.none')}</td></tr> : null}
                </tbody>
              </table>
            </div>
            <Sec title={t('ws.perf.rules_title')} testid="f34-rules"><div className="c4-note">{t('ws.perf.rules')}</div></Sec>
          </>
        ) : null}

        {tab === 'archive' ? (
          <div className="c8-cols">
            <Sec title={t('ws.perf.periods')} testid="f34-archive">
              {rec.archive.length ? rec.archive.slice().reverse().map((per2: any) => (
                <div key={per2.id} className={'c4-row c8-click' + (arch === per2.id ? ' c8-sel' : '')} style={{ cursor: 'pointer' }} onClick={() => setArch(arch === per2.id ? null : per2.id)} data-testid={'f34-period-' + per2.id} tabIndex={0} onKeyDown={keyActivate(() => setArch(arch === per2.id ? null : per2.id))}>
                  <input type="checkbox" checked={picked.includes(per2.id)} onClick={(e: any) => e.stopPropagation()} onChange={(e: any) => setPicked(e.target.checked ? [...picked, per2.id] : picked.filter((x: any) => x !== per2.id))} aria-label={t('ws.perf.pg_pick')} data-testid={'f34-pick-' + per2.id} /><b>{fmtDate(per2.start)} - {fmtDate(per2.finish)}</b><Chip kind="na">{t('ws.perf.ver_to', { from: per2.fromVer == null ? '-' : per2.fromVer, to: per2.toVer == null ? '-' : per2.toVer })}</Chip><span className="c4-grow" /><span className="c4-muted">{per2.rows.length} {t('ws.perf.rows').toLowerCase()}</span>
                </div>
              )) : <div className="c4-note" data-testid="f34-noarchive">{t('ws.perf.no_archive')}</div>}
              <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.perf.archive_note')}</div>
              {arch && rec.archive.find((x: any) => x.id === arch) ? (() => { const per2 = rec.archive.find((x: any) => x.id === arch), edit = (k: any, v: any) => { const r = P.editPeriod(rec.archive, arch, { [k]: v }); if (r.error) setPerErr(t('ws.perf.per_err_' + r.error)); else { setPerErr(null); mutate((c: any) => ({ ...c, archive: r.archive }), t('ws.perf.per_label', { id: arch })); } };
                return (
                  <div className="c4-row" style={{ marginTop: 8, flexWrap: 'wrap', gap: 8 }} data-testid="f34-period-props"><b>{t('ws.perf.per_props')}</b>
                    <label>{t('ws.perf.per_start')} <input type="date" value={per2.start} onChange={(e: any) => e.target.value && edit('start', e.target.value)} data-testid="f34-per-start" /></label>
                    <label>{t('ws.perf.per_finish')} <input type="date" value={per2.finish} onChange={(e: any) => e.target.value && edit('finish', e.target.value)} data-testid="f34-per-finish" /></label>
                    {perErr ? <span className="c4-note" role="alert" data-testid="f34-per-err">{perErr}</span> : null}
                  </div>); })() : null}
              {rec.archive.length ? <F34Pages t={t} archive={rec.archive} ids={picked.length ? picked : arch ? [arch] : []} onApply={(archive: any, label: any) => mutate((c: any) => ({ ...c, archive }), label)} /> : null}
            </Sec>
            <Sec title={t('ws.perf.facts')} testid="f34-facts">
              {arch ? (
                <table className="c4-tbl">
                  <thead><tr><th>{t('ws.perf.code')}</th><th>{t('ws.perf.name')}</th><th className="n">{t('ws.perf.vol_cum')}</th><th className="n">{t('ws.perf.vol_period')}</th><th className="n">%</th><th className="n">{t('ws.perf.res_hours')}</th><th className="n">{t('ws.perf.cost')}</th></tr></thead>
                  <tbody>
                    {(rec.archive.find((x: any) => x.id === arch) || { rows: [] }).rows.flatMap((f: any) => {
                      const a: any = byId.get(f.id), isO: any = open.has(arch + ':' + f.id);
                      const out: any = [<tr key={f.id} className="c8-click" onClick={() => setOpen((s: any) => { const n = new Set(s); n.has(arch + ':' + f.id) ? n.delete(arch + ':' + f.id) : n.add(arch + ':' + f.id); return n; })} data-testid={'f34-fact-' + f.id} tabIndex={0} onKeyDown={keyActivate(() => setOpen((s: any) => { const n = new Set(s); n.has(arch + ':' + f.id) ? n.delete(arch + ':' + f.id) : n.add(arch + ':' + f.id); return n; }))}><td className="c4-mono">{f.id}</td><td>{f.name}</td><td className="n c4-mono">{f1(f.volDone)}</td><td className="n c4-mono">{f1(f.volPeriod)}</td><td className="n c4-mono">{f1(f.pct)}</td><td className="n c4-mono">{f1(f.resHours)}</td><td className="n c4-mono">{cost(f.actualCost)}</td></tr>];
                      if (isO && a) for (const s of P.assignmentSplit(project, a, f)) out.push(<tr key={f.id + s.resource} className="c4-muted" data-testid={'f34-assign-' + f.id + '-' + s.resource}><td /><td>{t(f.assign && f.assign.length ? 'ws.perf.assignment_in' : 'ws.perf.assignment', { res: s.name })}</td><td /><td /><td /><td className="n c4-mono">{f1(s.hours)}</td><td className="n c4-mono">{cost(s.cost)}</td></tr>);
                      if (isO) for (const m of f.mats || []) out.push(<tr key={f.id + m.key} className="c4-muted" data-testid={'f34-fmat-' + f.id + '-' + m.code}><td /><td>{t('ws.perf.material', { mat: m.name })}</td><td /><td /><td /><td /><td className="n c4-mono">{cost(m.cost)}</td></tr>);
                      return out;
                    })}
                  </tbody>
                </table>
              ) : <div className="c4-note">{t('ws.perf.pick_period')}</div>}
            </Sec>
          </div>
        ) : null}

        {tab === 'mat' ? (
          <div className="c8-scroll" style={{ flex: 1, minHeight: 160 }}>
            <table className="c4-tbl" data-testid="f34-mat">
              <thead><tr><th>{t('ws.perf.code')}</th><th>{t('ws.perf.name')}</th><th className="n">{t('ws.perf.mat_before')}</th><th className="n">{t('ws.perf.mat_cons')}</th><th className="n">{t('ws.perf.mat_fixed')}</th><th className="n">{t('ws.perf.total')}</th></tr></thead>
              <tbody>
                {project.activities.filter((a: any) => archTotals.has(a.id) || (rec.input.rows[a.id] && (rec.input.rows[a.id].matConsumed || rec.input.rows[a.id].matFixed)) || (resOf.get(a.id) && resOf.get(a.id).matCost)).map((a: any) => {
                  const tt: any = archTotals.get(a.id) || { matCost: 0 }, e: any = rec.input.rows[a.id] || {}, r: any = resOf.get(a.id), cons: any = r ? r.matCost - r.matFixed : +e.matConsumed || 0, fix: any = r ? r.matFixed : +e.matFixed || 0;
                  return <tr key={a.id} data-testid={'f34-matrow-' + a.id}><td className="c4-mono">{a.id}</td><td>{a.name}</td><td className="n c4-mono">{cost(tt.matCost)}</td><td className="n c4-mono">{cost(cons)}</td><td className="n c4-mono">{cost(fix)}</td><td className="n c4-mono">{cost(tt.matCost + cons + fix)}</td></tr>;
                })}
                {![...archTotals.values()].some((x: any) => x.matCost) && !Object.values(rec.input.rows).some((e: any) => e.matConsumed || e.matFixed) ? <tr><td colSpan={6} className="c4-muted">{t('ws.perf.no_mat')}</td></tr> : null}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </div>
  );
}
