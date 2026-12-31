// F68 Material balance, Material Gantt and material-constrained scheduling (SP-07-14, SP-07-15, SP-07-16, SP-11-23, SP-06-32).
// Balance(t) = opening stock + supply to day t - consumption to day t, per material, on the schedule the screens show. The Material Gantt draws
// consumption bars, supply markers and the balance line (negative in red); the warnings list says which material goes negative, on what date and
// through which activity (never an abort). "Material-constrained scheduling" is OFF by default (results equal today); on, the loop in
// logic/constrain.js delays the causing activity with an SNET constraint, previewed first and applied as one commit. Actual material costs are
// kept on the project (project.ext.F59.actuals) and feed earned-value actual cost. Logic: logic/materials.js, logic/constrain.js.
import React from 'react';
import { tr } from '../../i18n/index.js';
import * as M from '../logic/materials.js';
import * as X from '../logic/constrain.ts';
import { dayToIso, fmtDate, bucketLabel } from '../logic/ctx.js';
import { useSchedule, useExt, Chip, Btn, Del, Sec, Seg, Check, Num, Sel, Err, kfmt, ticks, download, csvOf } from './c06kit.tsx';
import { moneyText } from '../../util/money.ts';
import { finishDayOf } from '../../util/finishDay.js';
import type { WinApi, WinWindowProps } from './winApi.ts';

const fq = (v: any) => (v == null ? '–' : (Math.round(v * 100) / 100).toLocaleString('en-GB', { maximumFractionDigits: 2 }));
const PX = { day: 11, week: 5.2, month: 2.2 };

export default function F68Window({ api }: WinWindowProps) {
  const t = api.t;
  const S = useSchedule((api as any));
  const [mats, save] = useExt((api as any), 'F59', M.normalizeMaterials);
  const [fin] = useExt((api as any), 'F64', (r: any) => r || {});
  const [scale, setScale] = React.useState('week'), [flowMat, setFlowMat] = React.useState('');
  const [msg, setMsg] = React.useState<any>(null), [note, setNote] = React.useState<any>(null);
  const [na, setNa] = React.useState({ mat: '', period: '', qty: '', unitCost: '' }), [csv, setCsv] = React.useState('');
  const ctx = S.ctx, project = S.project, E = api.engine();
  const events = React.useMemo(() => (ctx ? M.consumptionEvents(mats, ctx) : []), [mats, ctx]);
  const rows = React.useMemo(() => (ctx ? M.summarize(mats, ctx, events) : []), [mats, ctx, events]);
  const warns = React.useMemo(() => (ctx ? M.warnings(mats, ctx, rows) : []), [mats, ctx, rows]);
  const big = project ? (project as any).activities.length > 800 : false;
  const [force, setForce] = React.useState(false);
  // the preview of material-constrained scheduling: a copy of the project with the SNET delays and its CPM; computed from the current plan
  const preview = React.useMemo(() => {
    if (!ctx || !E || !mats.entries.length || (big && !force)) return null;
    try { return X.delayToFit({ E, project, startIso: S.startIso, violation: X.materialViolation(mats) }); } catch (e) { return { ok: false, error: String(e && (e as any).message || e) }; }
  }, [mats, ctx, project, big, force]); // eslint-disable-line react-hooks/exhaustive-deps
  const edit = (fn: any, label?: any) => {
    const r = fn(mats);
    if (r && r.ok === false) { setMsg(r.error); return r.error; }
    setMsg(null); save(r && r.model ? r.model : r, label || t('ws.bal.title')); return null;
  };
  if (!ctx) return <div className="c6" data-testid="f68"><div className="c6-body"><div className="c6-note">{t('ws.cost.no_schedule')}</div></div></div>;
  const cur = (project && (project as any).currency) || '£';
  // MONEY-01: every amount on this screen carries the project currency code - the one canonical notation shared by all cost screens.
  const money = (v: any) => moneyText(v, cur);
  const dateOf = (tt: any) => fmtDate(dayToIso(S.startIso, tt));
  const finishDay = finishDayOf((ctx.cpm && ctx.cpm.makespan) || 0);
  const wdOf = (cpm: any) => (cpm && cpm.makespanWd != null ? cpm.makespanWd : null);

  // ---------------- Material Gantt
  const allT = [...events.map((e: any) => e.t), ...(project as any).activities.filter((a: any) => events.some((e: any) => e.act === a.id)).flatMap((a: any) => [Math.floor(ctx.cpm.S[a.id] || 0), Math.ceil(ctx.cpm.F[a.id] || 0)])];
  const t0 = allT.length ? Math.min(...allT) - 3 : 0, t1 = allT.length ? Math.max(...allT) + 6 : 30, px = (PX as any)[scale], LBL = 0;
  const W = Math.max(600, (t1 - t0) * px + 30), X0 = (d: any) => 10 + (d - t0) * px;
  const tickStep = scale === 'day' ? 7 : scale === 'week' ? 14 : 30;
  const axis: any = []; for (let d = t0; d <= t1; d += tickStep) axis.push(d);
  const renderGantt = () => (
    <Sec title={t('ws.bal.gantt')} sub={t('ws.bal.gantt_sub')} testid="f68-gantt"
      right={<><Seg testid="f68-scale" value={scale} onChange={setScale} options={['day', 'week', 'month'].map((s: any) => ({ v: s, label: t('ws.bal.scale_' + s) }))} />
        <span className="c6-legend" style={{ margin: 0 }}><span><i style={{ background: 'var(--ink)' }} />{t('ws.bal.legend_use')}</span><span><i style={{ background: 'var(--ok)' }} />{t('ws.bal.legend_supply')}</span><span><i style={{ background: 'var(--bad)' }} />{t('ws.bal.legend_neg')}</span></span></>}>
      {!rows.length ? <div className="c6-note" data-testid="f68-none">{t('ws.bal.none')} <Btn kind="link" onClick={() => api.open('F59')}>F59</Btn></div> : (
        <div className="c6-scroll" style={{ maxHeight: 460 }} data-testid="f68-gantt-scroll">
          <div style={{ display: 'grid', gridTemplateColumns: '210px ' + W + 'px', minWidth: 210 + W }}>
            <div />
            <svg width={W} height={20} className="c6-chart" aria-hidden="true">{axis.map((d: any) => <g key={d}><line x1={X0(d)} x2={X0(d)} y1={14} y2={20} stroke="#C9BC9C" /><text x={X0(d) + 2} y={11}>{dateOf(d)}</text></g>)}</svg>
            {rows.map((r: any) => {
              const mine = events.filter((e: any) => e.mat === r.id);
              const cons = mine.filter((e: any) => e.qty > 0), sup = mine.filter((e: any) => e.qty < 0);
              const byAct = new Map(); for (const e of cons) { const a = byAct.get(e.act) || { act: e.act, a: 1e9, b: -1e9, q: 0 }; a.a = Math.min(a.a, e.t); a.b = Math.max(a.b, e.t); a.q += e.qty; byAct.set(e.act, a); }
              const bars = [...byAct.values()].sort((x: any, y?: any) => x.a - y.a);
              const steps = r.steps, lo = Math.min(0, r.min), hi = Math.max(0, ...steps.map((s: any) => s.bal), r.opening) || 1;
              const top = 6 + Math.min(bars.length, 4) * 10 + 8, h = 54, H = top + h + 8;
              const y = (v: any) => top + (hi - v) / ((hi - lo) || 1) * h;
              let path = 'M' + X0(t0) + ',' + y(r.opening), prev = r.opening, px0 = t0; const neg = [];
              for (const s of steps) { path += ' L' + X0(s.t) + ',' + y(prev) + ' L' + X0(s.t) + ',' + y(s.bal); if (prev < 0) neg.push([px0, s.t, prev]); prev = s.bal; px0 = s.t; }
              path += ' L' + X0(t1) + ',' + y(prev); if (prev < 0) neg.push([px0, t1, prev]);
              return (
                <React.Fragment key={r.id}>
                  <div style={{ padding: '8px 8px 4px 0', borderTop: '1px solid var(--c6-line)', background: r.negFrom != null ? 'var(--bad-soft)' : 'transparent' }} data-testid={'f68-label-' + r.mat.code}>
                    <b>{r.mat.name}</b> <span className="c6-chip">{r.mat.unit}</span> <Chip kind={r.negFrom != null ? 'bad' : 'good'}>{r.negFrom != null ? t('ws.bal.negative') : t('ws.bal.ok')}</Chip>
                    <div className="c6-note c6-mono">{t('ws.bal.supply')} {fq(r.supply)} · {t('ws.bal.use')} {fq(r.consumption)}</div>
                    <div className="c6-note c6-mono">{t('ws.bal.min')} {fq(r.min)} {r.minT != null ? t('ws.bal.on_date') + ' ' + dateOf(r.minT) : ''}</div>
                  </div>
                  <svg width={W} height={H} className="c6-chart" style={{ borderTop: '1px solid var(--c6-line)', background: r.negFrom != null ? 'var(--bad-soft)' : 'transparent' }} data-testid={'f68-row-' + r.mat.code}>
                    {axis.map((d: any) => <line key={d} x1={X0(d)} x2={X0(d)} y1={0} y2={H} stroke="var(--card-2)" />)}
                    {ctx.dd > 0 ? <line x1={X0(ctx.dd)} x2={X0(ctx.dd)} y1={0} y2={H} stroke="var(--bad)" strokeDasharray="4 3" /> : null}
                    {bars.slice(0, 4).map((b: any, i?: any) => <g key={b.act}><rect x={X0(b.a)} y={6 + i * 10} width={Math.max(4, (b.b - b.a + 1) * px)} height={7} rx="2" fill="var(--ink)" /><text x={X0(b.b + 1) + 3} y={13 + i * 10}>{b.act} {fq(b.q)}</text></g>)}
                    {bars.length > 4 ? <text x={10} y={top - 4}>+{bars.length - 4}</text> : null}
                    <line x1={X0(t0)} x2={X0(t1)} y1={y(0)} y2={y(0)} stroke="var(--line-2)" strokeDasharray="4 3" />
                    {neg.map((n: any, i?: any) => <rect key={i} x={X0(n[0])} width={Math.max(1, X0(n[1]) - X0(n[0]))} y={y(0)} height={Math.max(0, y(n[2]) - y(0))} fill="var(--bad)" opacity=".35" />)}
                    <path d={path} fill="none" stroke="var(--ink)" strokeWidth="1.6" />
                    {sup.map((e: any, i?: any) => <g key={i}><path d={'M' + X0(e.t) + ',' + (top - 1) + ' l-4,-7 l8,0 z'} fill="var(--ok)" /><text x={X0(e.t) + 5} y={top - 1} fill="var(--ok)">{e.ref ? e.ref + ' ' : ''}+{fq(-e.qty)}</text></g>)}
                    {r.negFrom != null ? <text x={Math.min(X0(r.negFrom) + 4, W - 360)} y={y(0) + 12} className="red">{t('ws.bal.negative_from', { date: dateOf(r.negFrom), day: r.negFrom })} · {t('ws.bal.min')} {fq(r.min)}</text> : null}
                  </svg>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}
      <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.bal.gantt_note')}</div>
    </Sec>
  );

  // ---------------- warnings
  const goto = (act: any) => { if (act) { api.select([act]); api.goTab('gantt'); } };
  const renderWarnings = () => (
    <Sec title={t('ws.bal.warnings')} sub={t('ws.bal.warnings_sub')} testid="f68-warnings">
      {warns.map((w: any, i?: any) => {
        const m1 = mats.materials.find((x: any) => x.id === w.mat);
        return (
          <div key={i} className="c6-row" style={{ padding: '5px 0', borderTop: i ? '1px solid var(--c6-line)' : 'none', alignItems: 'flex-start' }} data-testid={'f68-warn-' + w.kind + '-' + (m1 ? m1.code : w.mat)}>
            <span className={w.kind === 'negative' ? 'c6-bad' : 'c6-warn'}>▲</span>
            <div style={{ flex: 1 }}>
              {w.kind === 'negative' ? <><b>{t('ws.bal.w_negative', { name: m1 ? m1.name : w.mat, date: fmtDate(w.date) })}</b><div className="c6-note">{t('ws.bal.w_cause', { day: w.t, act: w.act || '?', min: fq(w.min), date: w.minDate ? fmtDate(w.minDate) : '' })}</div></>
                : <><b>{t('ws.bal.w_budget', { name: m1 ? m1.name : w.mat })}</b><div className="c6-note">{t('ws.bal.w_budget_text', { cost: money(w.cost), budget: money(w.budget), over: money(w.over) })}</div></>}
            </div>
            {w.act ? <Btn kind="sm" onClick={() => goto(w.act)} testid={'f68-goto-' + w.act}>{t('ws.bal.gantt_btn')}</Btn> : null}
          </div>
        );
      })}
      {!mats.constrained ? <div className="c6-row" style={{ padding: '5px 0', borderTop: warns.length ? '1px solid var(--c6-line)' : 'none' }} data-testid="f68-info-off"><span className="c6-muted">i</span><div><b>{t('ws.bal.off_title')}</b><div className="c6-note">{t('ws.bal.off_text')}</div></div></div> : null}
      {!warns.length && mats.constrained ? <div className="c6-note">{t('ws.bal.no_warnings')}</div> : null}
      <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.bal.warn_note')}</div>
    </Sec>
  );

  // ---------------- flows histogram
  const fm = mats.materials.some((x: any) => x.id === flowMat) ? flowMat : (rows.find((r: any) => r.negFrom != null) || rows[0] || { id: '' }).id;
  const renderFlows = () => {
    const fl = fm ? M.flows(mats, ctx, fm, 'weekly') : [];
    const Wf = 560, Hf = 210, L = 40, R = 10, T = 12, B = 30, iw = Wf - L - R, ih = Hf - T - B;
    const max = Math.max(1, ...fl.map((b: any) => Math.max(b.supply, b.consumption, Math.abs(b.balance)))), min = Math.min(0, ...fl.map((b: any) => b.balance));
    const tk = ticks(min, max, 4), top = tk.list[tk.list.length - 1] || max, bot = Math.min(0, tk.list[0]);
    const y = (v: any) => T + (top - v) / ((top - bot) || 1) * ih, bw = fl.length ? iw / fl.length : iw;
    return (
      <Sec title={t('ws.bal.flows')} sub={t('ws.bal.flows_sub')} testid="f68-flows" right={<Sel label={t('ws.bal.flows')} value={fm} options={mats.materials.map((x: any) => ({ v: x.id, label: x.code + ' ' + x.name }))} onChange={setFlowMat} testid="f68-flow-mat" width={190} />}>
        {fl.length ? (<>
          <svg className="c6-chart" viewBox={'0 0 ' + Wf + ' ' + Hf} data-testid="f68-flow-chart">
            {tk.list.map((v: any) => <g key={v}><line x1={L} x2={Wf - R} y1={y(v)} y2={y(v)} stroke="var(--track)" /><text x={L - 4} y={y(v) + 3} textAnchor="end">{kfmt(v)}</text></g>)}
            {fl.map((b: any, i?: any) => <g key={b.key}><rect x={L + bw * i + 1} y={y(b.supply)} width={Math.max(1, bw / 2 - 1)} height={Math.max(0, y(0) - y(b.supply))} fill="var(--ok)" /><rect x={L + bw * i + bw / 2} y={y(b.consumption)} width={Math.max(1, bw / 2 - 1)} height={Math.max(0, y(0) - y(b.consumption))} fill="var(--ink)" />
              {fl.length <= 14 || i % Math.ceil(fl.length / 12) === 0 ? <text x={L + bw * i + bw / 2} y={Hf - 12} textAnchor="middle">{bucketLabel({ key: b.key, from: b.from }, 'weekly')}</text> : null}</g>)}
            <path d={fl.map((b: any, i?: any) => (i ? 'L' : 'M') + (L + bw * i + bw / 2) + ',' + y(b.balance)).join(' ')} fill="none" stroke="var(--bad)" strokeWidth="1.8" />
            {fl.map((b: any, i?: any) => <circle key={i} cx={L + bw * i + bw / 2} cy={y(b.balance)} r="2.5" fill="var(--bad)" />)}
          </svg>
          <div className="c6-legend"><span><i style={{ background: 'var(--ok)' }} />{t('ws.bal.legend_supply')}</span><span><i style={{ background: 'var(--ink)' }} />{t('ws.bal.legend_use')}</span><span><i style={{ background: 'var(--bad)' }} />{t('ws.bal.balance_end')}</span></div>
        </>) : <div className="c6-note">{t('ws.bal.none')}</div>}
      </Sec>
    );
  };

  // ---------------- constrained scheduling
  const apply = () => {
    if (!preview || !preview.ok) return;
    const next = { ...preview.project, ext: { ...((project as any).ext || {}), F59: { ...mats, constrained: true, applied: X.appliedOf(preview) } } };
    const r = api.commit(next, t('ws.bal.constrained'));
    if (!r.ok) setMsg(r.error); else { setMsg(null); setNote(t('ws.bal.switched_on', { n: (preview as any)!.delays.length })); }
  };
  const switchOff = () => {
    const back = X.undoDelays(project, mats.applied);
    const r = api.commit({ ...back, ext: { ...((project as any).ext || {}), F59: { ...mats, constrained: false, applied: [] } } }, t('ws.bal.constrained_off'));
    if (!r.ok) setMsg(r.error); else { setMsg(null); setNote(t('ws.bal.switched_off')); }
  };
  const rerun = () => {
    const back = X.undoDelays(project, mats.applied);
    const out = E ? X.delayToFit({ E, project: back, startIso: S.startIso, violation: X.materialViolation(mats) }) : null;
    if (!out || !out.ok) return;
    const r = api.commit({ ...out.project, ext: { ...((project as any).ext || {}), F59: { ...mats, constrained: true, applied: X.appliedOf(out) } } }, t('ws.bal.constrained'));
    if (r.ok) setNote(t('ws.bal.switched_on', { n: (out as any)!.delays.length }));
  };
  const renderConstrained = () => {
    const on = !!mats.constrained, p = preview;
    const base = ctx.cpm, aft = p && p.ok ? p.cpm : null;
    const mrows = (cpm: any) => (p && p.ok ? M.summarize(mats, { ...ctx, project: cpm === base ? project : p.project, cpm, byId: new Map((cpm === base ? project : p.project).activities.map((a: any) => [a.id, a])) }) : []);
    const minBal = (cpm: any) => { const rr = mrows(cpm); return rr.length ? Math.min(...rr.map((r: any) => r.min)) : 0; };
    const first = p && p.ok && (p as any)!.delays[0];
    return (
      <Sec title={t('ws.bal.constrained_title')} sub={on ? t('ws.bal.applied') : t('ws.bal.not_applied')} testid="f68-constrained"
        right={on ? <><Btn onClick={rerun} testid="f68-rerun">{t('ws.bal.rerun')}</Btn><Btn kind="primary" onClick={switchOff} testid="f68-switch-off">{t('ws.bal.switch_off')}</Btn></> : null}>
        {big && !force ? <div className="c6-row"><span className="c6-note">{t('ws.bal.big')}</span><Btn onClick={() => setForce(true)} testid="f68-preview-run">{t('ws.bal.preview_run')}</Btn></div> : null}
        {!mats.entries.length ? <div className="c6-note">{t('ws.bal.none')}</div> : p && !p.ok ? <Err text={p.error} /> : p ? (
          <>
            <table className="c6-tbl" data-testid="f68-preview-table"><thead><tr><th aria-label={tr('ws.au.col_actions')} /><th className="n">{t('ws.bal.off_today')}</th><th className="n">{t('ws.bal.on_preview')}</th></tr></thead><tbody>
              {(p as any)!.delays.length ? (p as any)!.delays.map((d: any) => { const a = ctx.byId.get(d.act); return (<React.Fragment key={d.act}>
                <tr data-testid={'f68-prev-start-' + d.act}><td>{d.act} {t('ws.bal.start')}</td><td className="n">{dateOf(Math.floor(base.S[d.act]))}</td><td className="n c6-bad"><b>{dateOf(Math.floor(aft.S[d.act]))}</b></td></tr>
                <tr><td>{d.act} {t('ws.bal.finish')}</td><td className="n">{dateOf(Math.ceil(base.F[d.act]))}</td><td className="n">{dateOf(Math.ceil(aft.F[d.act]))}</td></tr></React.Fragment>); })
                : <tr><td>{t('ws.bal.no_delay')}</td><td className="n">–</td><td className="n">–</td></tr>}
              <tr><td>{t('ws.bal.min_balance')}</td><td className="n" data-testid="f68-prev-min-off">{fq(minBal(base))}</td><td className="n" data-testid="f68-prev-min-on">{fq(minBal(aft))}</td></tr>
              <tr><td>{t('ws.bal.duration')}</td><td className="n">{wdOf(base) != null ? wdOf(base) + ' ' + t('ws.cost.wd') : '–'}</td><td className="n" data-testid="f68-prev-dur-on">{wdOf(aft) != null ? wdOf(aft) + ' ' + t('ws.cost.wd') : '–'}</td></tr>
              <tr><td>{t('ws.bal.finish_date')}</td><td className="n">{dateOf(finishDay)}</td><td className="n">{dateOf(finishDayOf(aft.makespan))}</td></tr>
            </tbody></table>
            {(p as any)!.delays.map((d: any) => <div key={d.act} className="c6-note" style={{ marginTop: 4 }} data-testid={'f68-prev-text-' + d.act}>{t('ws.bal.waits', { act: d.act, date: dateOf(Math.floor(aft.S[d.act])) })}</div>)}
            {(p as any)!.unresolved.map((u: any, i?: any) => <div key={i} className="c6-err" style={{ marginTop: 6 }} data-testid="f68-unresolved">{t('ws.bal.unresolved', { text: u.text, reason: u.reason })}</div>)}
            <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.bal.constrained_note')}{api.app.calcProfile && api.app.calcProfile() === 'spider' ? ' ' + t('ws.bal.spider_note') : ''}</div>
            {!on ? <div className="c6-row" style={{ marginTop: 8 }}><Btn kind="primary" onClick={apply} disabled={!(p as any)!.delays.length} testid="f68-switch-on">{t('ws.bal.switch_on')}</Btn><span className="c6-note">{t('ws.bal.keep_off')}</span></div> : null}
          </>
        ) : null}
        {on && mats.applied.length ? <div className="c6-note" style={{ marginTop: 8 }} data-testid="f68-applied">{t('ws.bal.applied_list')}: {mats.applied.map((d: any) => d.act + ' ' + dateOf(d.from) + ' → ' + dateOf(d.to)).join(' · ')}</div> : null}
        {note ? <div className="c6-ok" style={{ marginTop: 6 }} data-testid="f68-note">{note}</div> : null}
      </Sec>
    );
  };

  // ---------------- actual material costs
  const actualRows = [...mats.actuals.map((a: any) => ({ ...a, real: true })), ...M.plannedRows(mats, ctx).filter((p: any) => !mats.actuals.some((a: any) => a.mat === p.mat && a.period === p.period)).map((p: any) => ({ ...p, id: 'p-' + p.mat + p.period, real: false }))]
    .sort((a: any, b?: any) => (a.period < b.period ? -1 : a.period > b.period ? 1 : 0));
  const actualTotal = M.actualCost(mats);
  const lastActual = mats.actuals.map((a: any) => a.period).sort().pop();
  const matBy = Object.fromEntries(mats.materials.map((x: any) => [x.id, x]));
  const naMat = mats.materials.some((x: any) => x.id === na.mat) ? na.mat : (mats.materials[0] ? mats.materials[0].id : '');
  const renderActuals = () => (
    <Sec title={t('ws.bal.actuals')} sub={lastActual ? t('ws.bal.actuals_to', { period: lastActual }) : t('ws.bal.actuals_sub')} testid="f68-actuals"
      right={<Btn onClick={() => download(api, 'actual-material-costs.csv', csvOf([['material', 'period', 'qty', 'unit cost', 'cost', 'source'], ...actualRows.map((r: any) => [(matBy[r.mat] || {}).code, r.period, r.qty, r.unitCost == null ? '' : r.unitCost, (+r.cost).toFixed(2), r.source])]))} testid="f68-actuals-csv">CSV</Btn>}>
      <table className="c6-tbl" data-testid="f68-actual-table"><thead><tr><th>{t('ws.mat.material')}</th><th>{t('ws.cost.period')}</th><th className="n">{t('ws.bal.act_qty')}</th><th>{t('ws.mat.unit')}</th><th className="n">{t('ws.bal.unit_cost')}</th><th className="n">{t('ws.bal.act_cost')}</th><th>{t('ws.bal.source')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead><tbody>
        {actualRows.map((r: any) => { const x = matBy[r.mat] || {}; return (
          <tr key={r.id} className={r.real ? '' : 'sub'} data-testid={'f68-actual-' + (r.real ? r.id : 'planned-' + x.code + '-' + r.period)}><td>{x.name}</td><td className="c6-mono">{r.period}</td><td className="n">{fq(r.qty)}</td><td className="c6-mono">{x.unit}</td><td className="n">{r.unitCost == null ? (r.qty ? money(r.cost / r.qty) : '–') : money(r.unitCost)}</td><td className="n"><b>{money(r.cost)}</b></td>
            <td><Chip kind={r.real ? (r.source === 'hand' ? 'good' : 'ink') : ''}>{r.real ? t('ws.bal.src_' + (r.source === 'hand' ? 'hand' : 'template')) : t('ws.bal.src_planned')}</Chip></td>
            <td>{r.real ? <Del title={t('ws.cost.remove')} testid={'f68-actual-del-' + r.id} onClick={() => edit((m: any) => M.removeActual(m, r.id), t('ws.bal.remove_actual'))} /> : null}</td></tr>); })}
        {!actualRows.length ? <tr><td colSpan={8} className="c6-note">{t('ws.bal.no_actuals')}</td></tr> : null}
      </tbody></table>
      <div className="c6-ok" style={{ marginTop: 8 }} data-testid="f68-actual-ac">{t('ws.bal.ac_line', { to: lastActual || '–', cost: money(actualTotal) })} <Chip kind="good">AC +{money(actualTotal)}</Chip></div>
      <Err text={msg} testid="f68-msg" />
      <div className="c6-row" style={{ marginTop: 8 }}>
        <Sel value={naMat} options={mats.materials.map((x: any) => ({ v: x.id, label: x.code }))} onChange={(v: any) => setNa((a: any) => ({ ...a, mat: v }))} width={90} testid="f68-na-mat" title={t('ws.tipfix.material')} />
        <input type="month" className="c6-in" style={{ width: 130, border: '1px solid var(--line-2)' }} value={na.period} onChange={(e: any) => setNa((a: any) => ({ ...a, period: e.target.value }))} data-testid="f68-na-period" title={t('ws.tipfix.period')} />
        <input className="c6-in n" style={{ width: 80, border: '1px solid var(--line-2)' }} aria-label={t('ws.bal.act_qty')} value={na.qty} onChange={(e: any) => setNa((a: any) => ({ ...a, qty: e.target.value }))} placeholder={t('ws.bal.act_qty')} data-testid="f68-na-qty" />
        <input className="c6-in n" style={{ width: 90, border: '1px solid var(--line-2)' }} aria-label={t('ws.bal.unit_cost')} value={na.unitCost} onChange={(e: any) => setNa((a: any) => ({ ...a, unitCost: e.target.value }))} placeholder={t('ws.bal.unit_cost')} data-testid="f68-na-unit" />
        <Btn onClick={() => { const r = edit((m: any) => M.addActual(m, { mat: naMat, period: na.period, qty: na.qty, unitCost: na.unitCost === '' ? null : na.unitCost }), t('ws.bal.add_actual')); if (!r) setNa({ mat: naMat, period: '', qty: '', unitCost: '' }); }} disabled={!naMat} testid="f68-na-add">+ {t('ws.bal.row')}</Btn>
      </div>
      <div className="c6-row" style={{ marginTop: 8, alignItems: 'flex-start' }}>
        <textarea className="c6-in" style={{ width: 360, height: 54, border: '1px solid var(--line-2)', fontFamily: 'var(--font-mono)' }} placeholder={t('ws.bal.import_ph')} value={csv} onChange={(e: any) => setCsv(e.target.value)} data-testid="f68-import-text" />
        <Btn onClick={() => { const r = M.parseActualsCsv(mats, csv); if (r.added) save(r.model, t('ws.bal.import')); setMsg(r.errors.length ? r.errors.join('; ') : null); setNote(t('ws.bal.imported', { n: r.added })); setCsv(''); }} disabled={!csv.trim()} testid="f68-import">{t('ws.bal.import')}</Btn>
      </div>
      <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.bal.actuals_note')}</div>
    </Sec>
  );

  // ---------------- RCS cost and materials page
  const setFin = (patch: any, label?: any) => api.setExt('F64', { ...(fin || {}), ...patch }, label);
  const limit = (fin && fin.limit) || { amount: 0, period: 'month' };
  const renderRcs = () => (
    <Sec title={t('ws.bal.rcs')} sub={t('ws.bal.rcs_sub')} testid="f68-rcs">
      <div className="c6-row" style={{ padding: '4px 0' }}><Check checked={!!mats.constrained} disabled label={<><b>{t('ws.bal.rcs_materials')}</b> <span className="c6-muted">{t('ws.bal.rcs_materials_sub')}</span></>} testid="f68-rcs-materials" /><span className="c6-grow" /><Chip kind={mats.constrained ? 'good' : ''}>{mats.constrained ? t('ws.bal.on') : t('ws.bal.off')}</Chip></div>
      <div className="c6-row" style={{ padding: '4px 0' }}><Check checked={mats.constrained && mats.sets.length > 0} disabled label={<><b>{t('ws.bal.rcs_sets')}</b> <span className="c6-muted">{t('ws.bal.rcs_sets_sub', { n: mats.sets.length })}</span></>} testid="f68-rcs-sets" /></div>
      <div className="c6-row" style={{ padding: '4px 0' }}><Check checked={!!(fin && fin.constrained)} disabled label={<><b>{t('ws.bal.rcs_components')}</b> <span className="c6-muted">{t('ws.bal.rcs_components_sub')}</span></>} testid="f68-rcs-components" /><span className="c6-grow" /><Btn kind="sm" onClick={() => api.open('F64')}>F64</Btn></div>
      <div className="c6-row" style={{ padding: '4px 0' }}><Check checked={false} disabled label={<><b>{t('ws.bal.rcs_centres')}</b> <span className="c6-muted">{t('ws.bal.rcs_centres_sub')}</span></>} testid="f68-rcs-centres" /></div>
      <div className="c6-row" style={{ padding: '4px 0' }}><Check checked={limit.amount > 0} disabled label={<><b>{t('ws.bal.rcs_total')}</b> <span className="c6-muted">{t('ws.bal.rcs_total_sub')}</span></>} testid="f68-rcs-total" /></div>
      <div className="c6-row" style={{ marginTop: 6 }}><span className="c6-lbl">{t('ws.bal.limit')}</span><Num label={t('ws.bal.limit')} value={limit.amount || null} dec={2} grouped width={110} testid="f68-limit" onCommit={(v: any) => { setFin({ limit: { ...limit, amount: v == null ? 0 : v } }, t('ws.bal.limit')); return null; }} />
        <Seg testid="f68-limit-period" value={limit.period || 'month'} onChange={(v: any) => setFin({ limit: { ...limit, period: v } }, t('ws.bal.limit'))} options={[{ v: 'week', label: t('ws.bal.per_week') }, { v: 'month', label: t('ws.bal.per_month') }]} /></div>
      <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.bal.rcs_note')}</div>
      <div className="c6-note" style={{ marginTop: 6 }} data-testid="f68-rcs-spider">{t('ws.bal.rcs_spider')} <Btn kind="sm" onClick={() => api.open('F18')}>F18</Btn></div>
    </Sec>
  );

  const finishTxt = dateOf(finishDay), dur = wdOf(ctx.cpm);
  return (
    <div className="c6" data-testid="f68">
      <div className="c6-head"><span className="c6-title">{t('ws.bal.title')}</span><span className="c6-sub">{t('ws.bal.head_sub', { start: fmtDate(S.startIso), finish: finishTxt, dur: dur == null ? '–' : dur })}</span><span className="c6-grow" />
        <Chip kind={mats.constrained ? 'good' : ''} testid="f68-state">{t('ws.bal.constrained')}: {mats.constrained ? t('ws.bal.on') : t('ws.bal.off_default')}</Chip>
        <Btn onClick={() => api.open('F59')}>{t('ws.bal.open_materials')}</Btn></div>
      <div className="c6-body">
        {renderGantt()}
        <div className="c6-cols eq">{renderWarnings()}{renderFlows()}</div>
        <div className="c6-cols eq">{renderConstrained()}{renderRcs()}</div>
        {renderActuals()}
      </div>
    </div>
  );
}
