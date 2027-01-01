// F73 Investment analysis and payment schedule generator (SP-08-10, SP-08-11, SP-AB-06).
// Left: NPV, IRR, MIRR and payback over period cash flows with every option stated in the result (period, simple / complex, start / end of
// period, payback first / last, a discount rate and a capitalisation flag per component), a cumulative chart with the payback marker, and the
// command-line equivalents (PROJSETCOST, PROJSETNPV, PROJSETPAYBACK, PROJCALCIRR / MIRR / PAYBACK) that run on the same settings.
// Right: the payment generator: a phase "Payment" of zero-duration milestones by period or by phase, advance, delay in working hours on a
// calendar; generated milestones are editable and removable, a re-run replaces only its own. Logic: logic/finance.js, payments.js, financeCommands.js.
// Data: project.ext.F73.
import React from 'react';
import { tr } from '../../i18n/index.js';
import * as C from '../logic/costModel.js';
import * as M from '../logic/materials.js';
import * as FN from '../logic/finance.ts';
import * as FA from '../logic/fundingActs.ts';
import * as P from '../logic/payments.ts';
import * as K from '../logic/financeCommands.ts';
import * as NF from '../logic/npvFields.ts';
import { typeFields } from '../logic/npvTypes.ts';
import { normalizeCentres } from '../logic/costCentres.ts';
import F73Fields from './F73Fields.tsx';
import { bestEffort } from '../../util/safe.js';
import { dayToIso, fmtDate, isoToDay } from '../logic/ctx.js';
import { useSchedule, useExt, Chip, Btn, Del, Sec, Seg, Check, Num, Txt, Sel, DateCell, Err, ticks, kfmt, download, csvOf } from './c06kit.tsx';
import { moneyText } from '../../util/money.ts';
import type { WinApi, WinWindowProps } from './winApi.ts';

export default function F73Window({ api }: WinWindowProps) {
  const t = api.t;
  const S = useSchedule((api as any));
  const [ext, save] = useExt((api as any), 'F73', K.normalizeInvestment);
  const [cost] = useExt((api as any), 'F32', C.normalizeModel);
  const [mats] = useExt((api as any), 'F59', M.normalizeMaterials);
  const [fund] = useExt((api as any), 'F64', FN.normalizeFunding);
  const [cent] = useExt((api as any), 'F58', normalizeCentres);
  const [msg, setMsg] = React.useState<any>(null), [note, setNote] = React.useState<any>(null);
  const [script, setScript] = React.useState<any>(null), [out, setOut] = React.useState<any>(null), [fields, setFields] = React.useState(false);
  const [man, setMan] = React.useState({ label: '', due: '' });
  const ctx = S.ctx, project = S.project;
  const st = ext.settings, o = { ...P.defaultOptions(), ...ext.pay };
  const edit = (patch: any, label?: any) => { save({ ...ext, ...patch }, label || t('ws.inv.title')); };
  const setSettings = (patch: any, label?: any) => edit({ settings: { ...st, ...patch } }, label);
  const calc = React.useMemo(() => (ctx ? C.calcModel(cost, ctx, { materials: mats }) : null), [cost, ctx, mats]);
  const expense = React.useMemo(() => (calc ? FA.fundingExpense(calc, cost, fund, dayToIso, S.startIso).expense : []), [calc, cost, fund, S.startIso]);
  const rows = React.useMemo(() => (ctx ? P.classify(project, ext.generated, S.startIso) : []), [ctx, project, ext.generated, S.startIso]);
  const phaseCost = React.useMemo(() => (calc ? Object.fromEntries(Object.entries(calc.byPhase).filter(([k]: any) => !/^\(/.test(k)).map(([k, v]: any) => [k, v.total])) : {}), [calc]);
  const plan = React.useMemo(() => (ctx ? P.planPayments(ctx, o, phaseCost) : null), [ctx, ext.pay, phaseCost]); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = (project && (project as any).currency) || '£';
  // MONEY-01: every amount on this screen carries the project currency code - the one canonical notation shared by all cost screens.
  const money0 = (v: any) => (v == null ? '–' : moneyText(Math.round(v), cur, 0));

  // ---------------- the cash flows the analysis works on
  const comps = ext.comps;
  // F-04: the flows of the COSTCENT / MAT / MATCENT / MATSET fields (the project source only); applyRules uses them only with settings.applyTypes
  const pool = React.useMemo(() => (calc && ext.src === 'project' ? Object.values(typeFields({ calc, cmodel: cost, centres: cent, mats, ctx })).flat() : null), [calc, cost, cent, mats, ctx, ext.src]);
  const flowsOf = () => K.investmentComponents(ext, st, ({ project, expense, rows, plan, fields: pool } as any));
  const inputComps = React.useMemo(() => K.applyRules(flowsOf(), st), [ext, rows, plan, expense, pool]); // eslint-disable-line react-hooks/exhaustive-deps
  const an = React.useMemo(() => FN.analyse({ components: inputComps, ...K.optsOf(st) }), [inputComps, st]);
  const hand = FN.handCalculation(an);
  if (!ctx) return <div className="c6" data-testid="f73"><div className="c6-body"><div className="c6-note">{t('ws.cost.no_schedule')}</div></div></div>;
  const unit = st.period === 'month' ? t('ws.inv.u_month') : st.period === 'quarter' ? t('ws.inv.u_quarter') : t('ws.inv.u_year');
  const pct = (v: any) => (v == null ? t('ws.inv.undefined') : (Math.round(v * 100) / 100).toFixed(2) + ' %');
  const optText = an.optionText;
  const discNote = (c: any) => (c.rate || 0).toFixed(1) + ' % ' + c.name.toLowerCase();

  const renderOptions = () => (
    <Sec title={t('ws.inv.options')} sub={t('ws.inv.options_sub')} testid="f73-options">
      <div className="c6-row" style={{ marginBottom: 8 }}><span className="c6-lbl" style={{ width: 120 }}>{t('ws.inv.source')}</span>
        <Seg testid="f73-src" value={ext.src} onChange={(v: any) => edit({ src: v })} options={[{ v: 'textbook', label: t('ws.inv.src_textbook') }, { v: 'project', label: t('ws.inv.src_project') }, { v: 'typed', label: t('ws.inv.src_typed') }]} /></div>
      <div className="c6-row" style={{ marginBottom: 6 }}><span className="c6-lbl" style={{ width: 120 }}>{t('ws.inv.period')}</span>
        <Seg testid="f73-period" value={st.period} onChange={(v: any) => setSettings({ period: v })} options={P.PAYMENT_PERIODS.map((x: any) => ({ v: x, label: t('ws.inv.p_' + x) }))} /></div>
      <div className="c6-row" style={{ marginBottom: 6 }}><span className="c6-lbl" style={{ width: 120 }}>{t('ws.inv.method')}</span>
        <Seg testid="f73-method" value={st.method} onChange={(v: any) => setSettings({ method: v })} options={[{ v: 'simple', label: t('ws.inv.simple') }, { v: 'complex', label: t('ws.inv.complex') }]} /><span className="c6-note">{t('ws.inv.method_note')}</span></div>
      <div className="c6-row" style={{ marginBottom: 6 }}><span className="c6-lbl" style={{ width: 120 }}>{t('ws.inv.at')}</span>
        <Seg testid="f73-at" value={st.at} onChange={(v: any) => setSettings({ at: v })} options={[{ v: 'start', label: t('ws.inv.start_of') }, { v: 'end', label: t('ws.inv.end_of') }]} /></div>
      <div className="c6-row" style={{ marginBottom: 6 }}><span className="c6-lbl" style={{ width: 120 }}>{t('ws.inv.payback')}</span>
        <Seg testid="f73-payback" value={st.payback} onChange={(v: any) => setSettings({ payback: v })} options={[{ v: 'first', label: t('ws.inv.first') }, { v: 'last', label: t('ws.inv.last') }]} /><span className="c6-note">{t('ws.inv.payback_note')}</span></div>
      <div className="c6-row" style={{ marginBottom: 6 }}><Check checked={st.useDiscount} onChange={(v: any) => setSettings({ useDiscount: v })} label={t('ws.inv.use_discount')} testid="f73-usediscount" /></div>
      <div className="c6-row" style={{ marginBottom: 6 }}><span className="c6-lbl" style={{ width: 120 }}>{t('ws.inv.nf_title')}</span>
        <Btn kind="sm" onClick={() => setFields(true)} title={t('ws.inv.nf_btn_tip')} testid="f73-nf-open">{t('ws.inv.nf_btn')}</Btn>
        <Chip testid="f73-nf-state">{NF.picked(st).length ? t('ws.inv.nf_state', { n: NF.picked(st).length }) : t('ws.inv.nf_state_all')}</Chip></div>
      <div className="c6-row" style={{ marginBottom: 6 }}><span className="c6-lbl" style={{ width: 120 }}>{t('ws.inv.rate_basis')}</span>
        <Seg testid="f73-basis" value={st.rateBasis || 'period'} onChange={(v: any) => setSettings({ rateBasis: v })} options={[{ v: 'period', label: t('ws.inv.basis_period') }, { v: 'annual', label: t('ws.inv.basis_annual') }]} />{st.rateBasis === 'annual' ? <span className="c6-note">{t('ws.inv.basis_note')}</span> : null}</div>
      <table className="c6-tbl" style={{ marginTop: 6 }} data-testid="f73-comps"><thead><tr><th>{t('ws.cost.component')}</th><th className="n">{t('ws.inv.rate')}</th><th>{t('ws.inv.capitalise')}</th><th className="n">{t('ws.inv.cap_rate')}</th></tr></thead><tbody>
        {comps.map((c: any, i?: any) => (
          <tr key={i} data-testid={'f73-comp-' + c.code}><td><b>{c.name}</b></td>
            <td className="n"><Num label={t('ws.inv.rate') + ' ' + c.code} value={c.rate} dec={4} width={70} testid={'f73-rate-' + c.code} onCommit={(v: any) => { edit({ comps: comps.map((x: any, j?: any) => (j === i ? { ...x, rate: v == null ? 0 : v } : x)) }, t('ws.inv.rate')); return null; }} /> %</td>
            <td><input type="checkbox" aria-label={t('ws.inv.capitalise') + ' ' + c.code} checked={!!c.capitalise} onChange={(e: any) => edit({ comps: comps.map((x: any, j?: any) => (j === i ? { ...x, capitalise: e.target.checked, capRate: e.target.checked && x.capRate == null ? x.rate : x.capRate } : x)) }, t('ws.inv.capitalise'))} data-testid={'f73-cap-' + c.code} /></td>
            <td className="n">{c.capitalise ? <><Num label={t('ws.inv.cap_rate') + ' ' + c.code} value={c.capRate} dec={4} width={70} testid={'f73-caprate-' + c.code} onCommit={(v: any) => { edit({ comps: comps.map((x: any, j?: any) => (j === i ? { ...x, capRate: v } : x)) }, t('ws.inv.cap_rate')); return null; }} /> %</> : <span className="c6-muted">–</span>}</td></tr>
        ))}
      </tbody></table>
      {ext.src === 'typed' ? (
        <div style={{ marginTop: 8 }}>{comps.map((c: any, i?: any) => <div key={i} className="c6-row" style={{ marginBottom: 4 }}><span className="c6-lbl" style={{ width: 120 }}>{c.name}</span><input className="c6-in text" style={{ flex: 1, border: '1px solid var(--line-2)', fontFamily: 'var(--font-mono)' }} value={ext.typed[i] || ''} onChange={(e: any) => edit({ typed: ext.typed.map((x: any, j?: any) => (j === i ? e.target.value : x)) })} data-testid={'f73-typed-' + c.code} /></div>)}<div className="c6-note">{t('ws.inv.typed_note', { unit })}</div></div>
      ) : null}
      {ext.src === 'project' ? <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.inv.project_note')}</div> : null}
    </Sec>
  );

  const renderResults = () => {
    const finance = (an.options.components[0] || {}).rate;
    const why = (info: any) => <Chip kind="bad" testid="f73-why">{t('ws.inv.st_' + info.status.replace(/[A-Z]/g, (c: any) => '_' + c.toLowerCase()), { n: info.signChanges, roots: (info.roots || []).map((r: any) => r.toFixed(2) + ' %').join(', ') })}</Chip>;
    const line = (k: any, label?: any, value?: any, text?: any) => <tr key={k} data-testid={'f73-res-' + k}><td><b>{label}</b></td><td className="n"><b data-testid={'f73-val-' + k}>{value}</b></td><td className="c6-note">{text}</td></tr>;
    return (
      <Sec title={t('ws.inv.results')} sub={t('ws.inv.results_sub')} testid="f73-results">
        <table className="c6-tbl"><thead><tr><th>{t('ws.inv.result')}</th><th className="n">{t('ws.inv.value')}</th><th>{t('ws.inv.options_in_force')}</th></tr></thead><tbody>
          {line('npv', 'NPV', money0(an.npv), optText + ' · ' + inputComps.map(discNote).join(' · '))}
          {line('irr', 'IRR', pct(an.irr), an.irr == null ? why(an.irrInfo) : optText + (an.irrAnnual == null ? '' : ' · ' + t('ws.inv.irr_annual', { v: (Math.round(an.irrAnnual * 100) / 100).toFixed(2) })))}
          {line('mirr', 'MIRR', pct(an.mirr), an.mirr == null ? why(an.mirrInfo) : t('ws.inv.mirr_text', { fin: an.financeRate.toFixed(1), re: an.reinvestRate.toFixed(1) }))}
          {line('payback', t('ws.inv.payback'), an.payback == null ? t('ws.inv.not_reached') : an.payback.toFixed(2) + ' ' + unit, an.payback == null ? why(an.paybackInfo) : an.paybackText + ' · ' + t('ws.inv.undiscounted'))}
          {line('dpayback', t('ws.inv.disc_payback'), an.discountedPayback == null ? t('ws.inv.not_reached') : an.discountedPayback.toFixed(2) + ' ' + unit, an.discountedPayback == null ? why(an.discountedPaybackInfo) : an.paybackText + ' · ' + t('ws.inv.discounted'))}
        </tbody></table>
        {hand ? <div className="c6-row" style={{ marginTop: 8, alignItems: 'flex-start' }} data-testid="f73-hand"><Chip kind={hand.matches ? 'good' : 'bad'}>{hand.matches ? t('ws.inv.matches_hand') : t('ws.inv.differs_hand')}</Chip><span className="c6-eq" style={{ flex: 1 }}>{hand.text}</span></div> : null}
        <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.inv.rule_note')}</div>
        <span style={{ display: 'none' }}>{finance}</span>
      </Sec>
    );
  };

  const renderChart = () => {
    const W = 760, H = 230, L = 52, R = 14, T = 22, B = 28, iw = W - L - R, ih = H - T - B, n = an.rows.length;
    const vals = [...an.rows.map((r: any) => r.net), ...an.rows.map((r: any) => r.cumPv)], lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
    const tk = ticks(lo, hi, 4), bot = Math.min(lo, tk.list[0]), top = Math.max(hi, tk.list[tk.list.length - 1]);
    const y = (v: any) => T + (top - v) / ((top - bot) || 1) * ih, bw = n ? iw / n : iw, xc = (i: any) => L + bw * i + bw / 2;
    const pb = an.payback, pbx = pb == null ? null : L + pb * bw + bw / 2; // payback is elapsed periods from period 0 whatever the start / end option (npvIrr.js paybackSolve), the same axis as the bars
    return (
      <Sec title={t('ws.inv.chart')} sub={t('ws.inv.chart_sub')} testid="f73-chart-sec">
        {n ? <svg className="c6-chart" viewBox={'0 0 ' + W + ' ' + H} data-testid="f73-chart" role="img" aria-label={t('ws.inv.chart')}>
          {tk.list.map((v: any) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--track)" /><text x={L - 5} y={y(v) + 3} textAnchor="end">{kfmt(v)}</text></g>)}
          <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="var(--dim)" />
          {an.rows.map((r: any, i?: any) => <g key={i}><rect x={L + bw * i + bw * .22} width={bw * .56} y={r.net >= 0 ? y(r.net) : y(0)} height={Math.abs(y(r.net) - y(0))} fill={r.net >= 0 ? '#2F6B4F' : '#171717'} /><text x={xc(i)} y={H - 10} textAnchor="middle">{st.period === 'year' ? 'Y' + i : 'P' + i}</text></g>)}
          <path d={an.rows.map((r: any, i?: any) => (i ? 'L' : 'M') + xc(i) + ',' + y(r.cumPv)).join(' ')} fill="none" stroke="var(--warn)" strokeDasharray="5 3" strokeWidth="1.8" />
          {an.rows.map((r: any, i?: any) => <circle key={i} cx={xc(i)} cy={y(r.cumPv)} r="2.8" fill="#fff" stroke="var(--warn)" />)}
          {pbx != null ? <g data-testid="f73-payback-marker"><line x1={pbx} x2={pbx} y1={T} y2={y(0)} stroke="var(--bad)" strokeWidth="1.6" /><rect x={Math.max(2, Math.min(W - 152, pbx - 75))} y={2} width={150} height={16} rx="8" fill="var(--bad)" /><text x={Math.max(2, Math.min(W - 152, pbx - 75)) + 75} y={13} textAnchor="middle" style={{ fill: '#fff' }}>{t('ws.inv.payback')} {pb.toFixed(2)} {unit} ({st.payback})</text></g> : null}
        </svg> : <div className="c6-note">{t('ws.inv.no_flows')}</div>}
        <div className="c6-legend"><span><i style={{ background: 'var(--ink)' }} />{t('ws.inv.legend_neg')}</span><span><i style={{ background: 'var(--ok)' }} />{t('ws.inv.legend_pos')}</span><span><i style={{ background: 'var(--warn)' }} />{t('ws.inv.legend_pv', { rate: (inputComps[0] ? inputComps[0].rate : 0), npv: money0(an.npv) })}</span></div>
        <div className="c6-scroll" style={{ maxHeight: 200, marginTop: 8 }}><table className="c6-tbl" data-testid="f73-flow-table"><thead><tr><th>{t('ws.cost.period')}</th><th className="n">{t('ws.inv.net')} {cur}</th><th className="n">{t('ws.inv.factor')}</th><th className="n">PV {cur}</th><th className="n">{t('ws.inv.cum')} {cur}</th></tr></thead>
          <tbody>{an.rows.map((r: any) => <tr key={r.i} data-testid={'f73-flow-' + r.i}><td className="c6-mono">{st.period === 'year' ? 'Y' + r.i : 'P' + r.i}</td><td className="n">{money0(r.net)}</td><td className="n">{r.factor == null ? '–' : r.factor.toFixed(4)}</td><td className="n">{money0(r.pv)}</td><td className="n">{money0(r.cum)}</td></tr>)}
            <tr className="tot"><td>{t('ws.cost.total')}</td><td className="n">{money0(an.net.reduce((s: any, v?: any) => s + v, 0))}</td><td /><td className="n">{money0(an.npv)}</td><td /></tr></tbody></table></div>
        <div className="c6-row" style={{ marginTop: 6 }}><Btn onClick={() => download(api, 'investment-cash-flow.csv', csvOf([['period', 'net', 'factor', 'pv', 'cum'], ...an.rows.map((r: any) => [r.i, r.net, r.factor, r.pv.toFixed(2), r.cum])]))} testid="f73-csv">CSV</Btn></div>
      </Sec>
    );
  };

  const codes = comps.map((c: any) => ({ code: c.code, capitalise: !!c.capitalise }));
  const scriptText = script == null ? K.commandsFor(st, codes) : script;
  const runScript = () => {
    const r = K.runCommands(scriptText, st, (s: any) => ({ components: K.applyRules(flowsOf(), s) }));
    setOut(r);
    if (JSON.stringify(r.settings) !== JSON.stringify(st)) setSettings(r.settings, t('ws.inv.commands'));
  };
  const renderCommands = () => (
    <Sec title={t('ws.inv.commands')} sub={t('ws.inv.commands_sub')} testid="f73-commands">
      <textarea className="c6-code" style={{ width: '100%', minHeight: 92, border: 'none', resize: 'vertical' }} value={scriptText} onChange={(e: any) => setScript(e.target.value)} spellCheck={false} data-testid="f73-script" title={t('ws.tipfix.script')} />
      <div className="c6-row" style={{ marginTop: 6 }}><Btn kind="primary" onClick={runScript} testid="f73-run">{t('ws.inv.run')}</Btn><Btn onClick={() => { setScript(null); setOut(null); }} testid="f73-reset">{t('ws.inv.reset')}</Btn>
        <Btn onClick={() => { try { navigator.clipboard.writeText(K.commandsFor(st, codes)); } catch (e) { bestEffort('clipboard blocked')(e); } setNote(t('ws.inv.copied')); }} testid="f73-copy">{t('ws.inv.copy')}</Btn></div>
      {out ? <div style={{ marginTop: 6 }} data-testid="f73-output">{out.output.map((l: any, i?: any) => <div key={i} className="c6-eq" style={{ marginBottom: 2 }}>{l}</div>)}{out.errors.map((l: any, i?: any) => <div key={'e' + i} className="c6-err" style={{ marginBottom: 2 }} data-testid="f73-cmd-error">{l}</div>)}</div> : null}
      <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.inv.commands_note')}</div>
    </Sec>
  );

  // ---------------- the payment generator
  const setPay = (patch: any) => edit({ pay: { ...o, ...patch } }, t('ws.pay.title'));
  const phaseExists = (project as any).activities.some((a: any) => a.wbs === o.phaseName);
  const commitPay = (nextProject: any, nextRows?: any, label?: any) => {
    const next = { ...nextProject, ext: { ...((project as any).ext || {}), F73: { ...ext, generated: nextRows, pay: o } } };
    const res = api.commit(next, label);
    if (!res.ok) { setMsg(res.error); return false; }
    setMsg(null); return true;
  };
  const generate = () => {
    if (!plan || !plan.rows.length) { setMsg(t('ws.pay.nothing')); return; }
    if (!(+o.contract > 0)) { setMsg(t('ws.pay.no_contract')); return; }
    const r = P.rerun(project, ctx, ext.generated, plan, o);
    if (commitPay(r.project, r.rows, rows.some((x: any) => x.state !== 'missing') ? t('ws.pay.rerun') : t('ws.pay.generate'))) setNote(t('ws.pay.done', { n: r.rows.filter((x: any) => x.source === 'generated').length, kept: r.kept.length }));
  };
  const editRow = (row: any, patch?: any) => {
    if (patch.amount != null) { edit({ generated: ext.generated.map((x: any) => (x.id === row.id ? { ...x, amount: patch.amount, source: x.source === 'manual' ? 'manual' : 'edited' } : x)) }, t('ws.pay.edit')); return; }
    const np = P.editMilestone(project, S.startIso, row.id, patch);
    commitPay(np, ext.generated.map((x: any) => (x.id === row.id ? { ...x, ...(patch.label != null ? { label: patch.label } : {}), ...(patch.due != null ? { due: patch.due } : {}), source: x.source === 'manual' ? 'manual' : 'edited' } : x)), t('ws.pay.edit'));
  };
  const removeRow = (row: any) => commitPay(P.removeActivities(project, [row.id]), ext.generated.filter((x: any) => x.id !== row.id), t('ws.pay.remove'));
  const addManual = () => {
    if (!man.due) { setMsg(t('ws.pay.due_needed')); return; }
    const r = P.addManualMilestone(project, S.startIso, { label: man.label, due: man.due, phaseName: o.phaseName, cal: o.cal || undefined });
    if (commitPay(r.project, [...ext.generated, r.row], t('ws.pay.add_manual'))) setMan({ label: '', due: '' });
  };
  const shown = rows.filter((r: any) => r.state !== 'missing');
  const total = shown.reduce((s: any, r?: any) => s + (+r.amount || 0), 0);
  const first = shown.length ? shown.map((r: any) => r.due).sort()[0] : S.startIso, last = shown.length ? shown.map((r: any) => r.due).sort().pop() : S.startIso;
  const span = Math.max(1, isoToDay(S.startIso, last) - isoToDay(S.startIso, first) + 20);
  const cals = Object.keys((project as any).calendars || {});
  const renderGenerator = () => (
    <Sec title={t('ws.pay.title')} sub={t('ws.pay.sub')} testid="f73-payments">
      <div className="c6-cols eq" style={{ gap: 10 }}>
        <div className="c6-field"><span className="c6-lbl">{t('ws.pay.phase_name')}</span><Txt label={t('ws.pay.phase_name')} value={o.phaseName} onCommit={(v: any) => { setPay({ phaseName: v.trim() || 'Payment' }); return null; }} testid="f73-phase" /></div>
        <div className="c6-field"><span className="c6-lbl">{t('ws.pay.contract')} {cur}</span><Num label={t('ws.pay.contract')} value={o.contract || null} dec={2} grouped testid="f73-contract" onCommit={(v: any) => { setPay({ contract: v == null ? 0 : v }); return null; }} /></div>
      </div>
      <div className="c6-row" style={{ margin: '8px 0' }}><span className="c6-lbl">{t('ws.pay.milestones')}</span><Seg testid="f73-mode" value={o.mode} onChange={(v: any) => setPay({ mode: v })} options={[{ v: 'period', label: t('ws.pay.by_period') }, { v: 'phases', label: t('ws.pay.by_phases') }]} /></div>
      <div className="c6-cols eq" style={{ gap: 10 }}>
        <div className="c6-field"><span className="c6-lbl">{t('ws.pay.period')}</span><Sel label={t('ws.pay.period')} value={o.period} disabled={o.mode !== 'period'} options={P.PAYMENT_PERIODS.map((x: any) => ({ v: x, label: t('ws.inv.p_' + x) }))} onChange={(v: any) => setPay({ period: v })} testid="f73-pay-period" /></div>
        <div className="c6-field"><span className="c6-lbl">{t('ws.pay.fixed')}</span><Num value={o.fixed} dec={2} disabled={o.mode !== 'period'} placeholder={plan ? money0(plan.each) + ' ' + t('ws.pay.each') : ''} testid="f73-fixed" onCommit={(v: any) => { setPay({ fixed: v }); return null; }} /></div>
        <div className="c6-field"><span className="c6-lbl">{t('ws.pay.advance')}</span><div className="c6-row"><Seg testid="f73-adv-type" value={o.advance.type} onChange={(v: any) => setPay({ advance: { ...o.advance, type: v } })} options={[{ v: 'amount', label: t('ws.pay.amount') }, { v: 'pct', label: '%' }]} /><Num label={t('ws.pay.advance')} value={o.advance.value} dec={2} width={80} testid="f73-adv-value" onCommit={(v: any) => { setPay({ advance: { ...o.advance, value: v == null ? 0 : v } }); return null; }} /></div></div>
        <div className="c6-field"><span className="c6-lbl">{t('ws.pay.advance_amount')}</span><span className="c6-in c6-mono" style={{ border: '1px solid var(--line-2)', background: 'var(--card)' }} data-testid="f73-adv-amount">{plan ? money0(plan.advance) : '–'}</span></div>
        <div className="c6-field"><span className="c6-lbl">{t('ws.pay.delay')}</span><Num label={t('ws.pay.delay')} value={o.delayHours} dec={2} testid="f73-delay" onCommit={(v: any) => { setPay({ delayHours: v == null ? 0 : v }); return null; }} /></div>
        <div className="c6-field"><span className="c6-lbl">{t('ws.pay.calendar')}</span><Sel label={t('ws.pay.calendar')} value={o.cal || (project as any).defaultCal} options={cals.map((c: any) => ({ v: c, label: ((project as any).calendars[c].name || c) }))} onChange={(v: any) => setPay({ cal: v })} testid="f73-cal" /></div>
      </div>
      <div className="c6-note" style={{ marginTop: 6 }} data-testid="f73-delay-note">{t('ws.pay.delay_note', { h: o.delayHours, d: plan ? plan.delayDays : 0 })}</div>
      <div className="c6-row" style={{ margin: '8px 0' }}><Btn kind="accent" onClick={generate} testid="f73-generate">{shown.length ? t('ws.pay.rerun') : t('ws.pay.generate')}</Btn>
        {plan ? <Chip kind={plan.balanced ? 'good' : 'warn'} testid="f73-plan-chip">{t('ws.pay.plan_total', { n: plan.rows.length, total: money0(plan.total) })}{plan.balanced ? ' = ' + t('ws.pay.contract_l') : ' ≠ ' + t('ws.pay.contract_l')}</Chip> : null}</div>
      {plan && plan.afterFinish ? <div className="c6-callout" style={{ marginBottom: 6 }} data-testid="f73-after-finish">{t('ws.pay.after_finish', { last: fmtDate(plan.lastDue), finish: fmtDate(plan.finishIso) })}</div> : null}
      <Err text={msg} testid="f73-msg" />{note ? <div className="c6-ok" style={{ marginBottom: 6 }} data-testid="f73-note">{note}</div> : null}
      <table className="c6-tbl" data-testid="f73-gen-table"><thead><tr><th>#</th><th>{t('ws.pay.milestone')}</th><th>{t('ws.pay.due')}</th><th className="n">{cur}</th><th>{t('ws.pay.source')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead><tbody>
        {shown.map((r: any, i?: any) => (
          <tr key={r.id} data-testid={'f73-row-' + r.id} className={r.state === 'edited' ? 'sel' : ''}>
            <td className="c6-mono">{r.id}</td>
            <td><Txt value={r.label} onCommit={(v: any) => { editRow(r, { label: v }); return null; }} testid={'f73-label-' + r.id} /></td>
            <td><DateCell value={r.due} onCommit={(d: any) => editRow(r, { due: d })} testid={'f73-due-' + r.id} /></td>
            <td className="n"><Num value={r.amount} dec={2} grouped width={110} testid={'f73-amount-' + r.id} onCommit={(v: any) => { editRow(r, { amount: v == null ? 0 : v }); return null; }} /></td>
            <td><Chip kind={r.state === 'generated' ? 'good' : r.state === 'edited' ? 'warn' : 'ink'} testid={'f73-state-' + r.id}>{t('ws.pay.st_' + r.state)}</Chip></td>
            <td><Del title={t('ws.cost.remove')} testid={'f73-del-' + r.id} onClick={() => removeRow(r)} /></td></tr>
        ))}
        {!shown.length ? <tr><td colSpan={6} className="c6-note">{t('ws.pay.none')}</td></tr> : null}
        {shown.length ? <tr className="tot"><td colSpan={3}>{t('ws.pay.total_generated')}</td><td className="n" data-testid="f73-gen-total">{money0(total)}</td><td colSpan={2}>{Math.abs(total - (+o.contract || 0)) < 0.5 ? <Chip kind="good">= {t('ws.pay.contract_l')}</Chip> : <Chip kind="warn">{t('ws.pay.differs', { d: money0(total - (+o.contract || 0)) })}</Chip>}</td></tr> : null}
      </tbody></table>
      <div className="c6-row" style={{ marginTop: 8 }}>
        <input className="c6-in text" style={{ width: 160, border: '1px solid var(--line-2)' }} placeholder={t('ws.pay.milestone')} value={man.label} onChange={(e: any) => setMan((m: any) => ({ ...m, label: e.target.value }))} data-testid="f73-man-label" />
        <input type="date" className="c6-in" style={{ width: 140, border: '1px solid var(--line-2)' }} value={man.due} onChange={(e: any) => setMan((m: any) => ({ ...m, due: e.target.value }))} data-testid="f73-man-due" title={t('ws.tipfix.due')} />
        <Btn onClick={addManual} testid="f73-man-add">+ {t('ws.pay.manual')}</Btn>
      </div>
      <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.pay.rerun_note')}</div>
      {shown.length ? (
        <svg className="c6-chart" viewBox={'0 0 560 52'} style={{ marginTop: 8 }} data-testid="f73-strip" role="img" aria-label={t('ws.pay.preview')}>
          <line x1="14" x2="546" y1="26" y2="26" stroke="#C9BC9C" />
          {shown.map((r: any) => { const x = 14 + (isoToDay(S.startIso, r.due) - isoToDay(S.startIso, first) + 10) / span * 532; return <g key={r.id}><path d={'M' + x + ',16 l7,10 l-7,10 l-7,-10 z'} fill={r.state === 'generated' ? '#C2410C' : r.state === 'edited' ? '#C88A2D' : '#171717'} /><text x={x} y={48} textAnchor="middle">{r.id}</text></g>; })}
        </svg>
      ) : null}
    </Sec>
  );

  return (
    <div className="c6" data-testid="f73">
      <div className="c6-head"><span className="c6-title">{t('ws.inv.title')}</span><span className="c6-sub">{(project && (project as any).name) || ''} · {cur} · {t('ws.inv.options_stated')}</span><span className="c6-grow" /><Chip kind="good" testid="f73-opts-chip">{optText}</Chip></div>
      <div className="c6-body">
        <div className="c6-cols eq">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>{renderOptions()}{renderResults()}{renderChart()}{renderCommands()}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>{renderGenerator()}</div>
        </div>
      </div>
      {fields ? <F73Fields t={t} components={flowsOf()} settings={st} viewer={api.role() === 'viewer'} currency={cur} onClose={() => setFields(false)}
        onApply={(next: any) => { setSettings({ npv: next.npv, applyTypes: next.applyTypes }, t('ws.inv.nf_title')); setFields(false); }}
        onCopy={(text: any) => { try { navigator.clipboard.writeText(text); } catch (e) { bestEffort('clipboard blocked')(e); } setNote(t('ws.inv.copied')); }} /> : null}
    </div>
  );
}
