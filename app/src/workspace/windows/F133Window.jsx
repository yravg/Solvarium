// F133 Exhibit C (XLG-183..186, board 65): every Exhibit C requirement as one check with its ExC4 clause, automatic (computed from the
// schedule facts) or manual (passes only with evidence attached and a tick, who and when kept on the project), the submission calendar from
// EFFECTIVE DATE / NTP with late items in red, and the 60-day look-ahead in the contract format with its A4 Excel export.
// Numbers: analysis/xlg/excChecks.js on project.exhibitC, else the synthetic PFDD pack.
import React from 'react';
import { autoChecks, manualChecks, attachEvidence, markPass, checkSummary, submissionCalendar, lookAhead } from '../../analysis/xlg/excChecks.js';
import { writeXlsx, XLSX_MIME } from '../../analysis/quality/xlsx.js';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/xlgcd.js';
import { contractOf, saveState, dmy, lookAheadSheet } from '../logic/xlgContract.js';
import { useAppRev, Sec, Kpi, Chip, Btn, Tabs, downloadBytes } from './c08kit.jsx';
import { useHostView } from '../logic/hostView.js';
import F132Window from './F132Window.jsx';

addStrings(strings);
const RES = { pass: 'good', warn: 'warn', fail: 'bad', open: 'na' };
const SUB = { approved: 'good', submitted: 'good', late: 'bad', due: 'na' };
const LA = { completed: 'good', overdue: 'bad', open: 'na' };

const VIEWS = ['excchk', 'excsub', 'excla'];

// the ribbon's Exhibit C > Disputes (excdisp) opens the dispute readings, which F132 computes with the risk and LD
export default function F133Window(p) {
  return p.props && p.props.cmd === 'excdisp' ? <F132Window {...p} /> : <ExhibitC {...p} />;
}

function ExhibitC({ api, props }) {
  useAppRev(api);
  const t = api.t, { pack: base, packDemo, state } = contractOf(api), app = api.app || {};
  const [tab, setTab] = useHostView(props, VIEWS, 'excchk');
  const [err, setErr] = React.useState('');
  const [, bump] = React.useReducer((n) => n + 1, 0); // setExt is not React state: re-read the saved evidence
  // the user's evidence and ticks over the pack's own (append-only: a file is added, never replaced)
  const pack = React.useMemo(() => ({ ...base, manual: (base.manual || []).map((c) => {
    const files = ((state.evidence || {})[c.id]) || [], tick = (state.ticks || {})[c.id];
    return { ...c, evidence: [...(c.evidence || []), ...files], ...(tick ? { ticked: tick } : {}) };
  }) }), [base, state]);
  let m;
  try { m = { auto: autoChecks(pack), man: manualChecks(pack), sub: submissionCalendar(pack), la: lookAhead(pack) }; } catch (e) { m = { error: (e && e.message) || String(e) }; }
  const wrap = (body) => <div className="c4" data-testid="f133" data-help="F133"><div className="c4-body">{body}</div></div>;
  if (m.error) return wrap(<div className="c4-note c4-bad" role="alert" data-testid="f133-error">{m.error}</div>);
  const all = [...m.auto, ...m.man], sum = checkSummary(all), who = () => ({ by: (app.state && app.state.userName) || t('ws.xlgcd.planner'), at: new Date().toISOString().slice(0, 10) });
  const run = (fn) => { try { const r = fn(); setErr(r && r.ok === false ? r.error : ''); bump(); } catch (e) { setErr((e && e.message) || String(e)); } };
  const attach = (id, file) => run(() => {
    const c = pack.manual.find((x) => x.id === id), next = attachEvidence(c, { name: file && file.name, ...who() }), added = next.evidence[next.evidence.length - 1];
    return saveState(api, state, { evidence: { ...(state.evidence || {}), [id]: [...(((state.evidence || {})[id]) || []), added] } }, t('ws.xlgcd.ev_added', { id }));
  });
  const tick = (id) => run(() => { const c = markPass(pack.manual.find((x) => x.id === id), who()); return saveState(api, state, { ticks: { ...(state.ticks || {}), [id]: c.ticked } }, t('ws.xlgcd.ticked', { id })); });
  const exportLa = () => downloadBytes(api, `${pack.id || 'exhibit-c'}-look-ahead.xlsx`, writeXlsx([lookAheadSheet(m.la, t('ws.xlgcd.la_sheet', { p: pack.id || '' }))]), XLSX_MIME);
  const res = (r) => <Chip kind={RES[r]} testid="f133-res">{t('ws.xlgcd.res_' + r)}</Chip>;
  return (
    <div className="c4" data-testid="f133" data-help="F133">
      <div className="c4-head">
        <span className="c4-title">{t('ws.xlgcd.f133_title')}</span>
        <span className="c4-sub">{pack.id} · {t('ws.xlgcd.data_date', { d: dmy(pack.dataDate) })}</span>
      </div>
      <div className="c4-body">
        {packDemo ? <div className="c4-note" data-testid="f133-demo">{t('ws.xlgcd.demo_exc')}</div> : null}
        <div className="c4-kpis">
          {['pass', 'warn', 'fail', 'open'].map((k) => <Kpi key={k} label={t('ws.xlgcd.res_' + k)} value={sum[k]} sub={t('ws.xlgcd.of_n', { n: sum.total })} testid={'f133-sum-' + k} />)}
          <Kpi label={t('ws.xlgcd.k_sub_late')} value={m.sub.filter((s) => s.status === 'late').length} testid="f133-sub-late" />
        </div>
        <Tabs value={tab} onChange={setTab} tabs={[{ v: 'excchk', label: t('ws.xlgcd.tab_checks') }, { v: 'excsub', label: t('ws.xlgcd.tab_sub') }, { v: 'excla', label: t('ws.xlgcd.tab_la') }]} />
        {err ? <div className="c4-note c4-bad" role="alert" data-testid="f133-err">{err}</div> : null}
        {tab === 'excchk' ? (<>
          <Sec title={t('ws.xlgcd.auto_title')} testid="f133-auto">
            <table className="c4-tbl"><thead><tr><th>{t('ws.xlgcd.x_check')}</th><th>{t('ws.xlgcd.x_clause')}</th><th>{t('ws.xlgcd.x_req')}</th><th>{t('ws.xlgcd.x_result')}</th><th>{t('ws.xlgcd.x_value')}</th></tr></thead>
              <tbody>{m.auto.map((c) => <tr key={c.id} data-testid={'f133-c-' + c.id}><td className="c4-mono">{c.id}</td><td>{`ExC4-${c.clause}`}</td><td>{c.req}</td><td>{res(c.result)}</td><td>{c.value}</td></tr>)}</tbody></table>
          </Sec>
          <Sec title={t('ws.xlgcd.man_title')} testid="f133-man">
            <table className="c4-tbl"><thead><tr><th>{t('ws.xlgcd.x_check')}</th><th>{t('ws.xlgcd.x_clause')}</th><th>{t('ws.xlgcd.x_req')}</th><th>{t('ws.xlgcd.x_result')}</th><th>{t('ws.xlgcd.x_evidence')}</th><th /></tr></thead>
              <tbody>{m.man.map((c) => (
                <tr key={c.id} data-testid={'f133-c-' + c.id}><td className="c4-mono">{c.id}</td><td>{`ExC4-${c.clause}`}</td><td>{c.req}</td><td>{res(c.result)}</td>
                  <td>{c.value}{c.ticked ? <div className="c4-muted">{t('ws.xlgcd.ticked_by', { by: c.ticked.by, at: dmy(c.ticked.at) })}</div> : null}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <label className="c4-btn" title={t('ws.xlgcd.attach_tip')}>{t('ws.xlgcd.attach')}<input type="file" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) attach(c.id, f); }} data-testid={'f133-attach-' + c.id} /></label>
                    {' '}<Btn onClick={() => tick(c.id)} disabled={!!c.ticked} title={c.evidence.length ? t('ws.xlgcd.pass_tip') : t('ws.xlgcd.pass_need')} data-testid={'f133-pass-' + c.id}>{t('ws.xlgcd.pass')}</Btn></td></tr>))}</tbody></table>
          </Sec>
        </>) : null}
        {tab === 'excsub' ? (
          <Sec title={t('ws.xlgcd.sub_title')} testid="f133-sub">
            <table className="c4-tbl"><thead><tr><th>{t('ws.xlgcd.x_item')}</th><th>{t('ws.xlgcd.x_basis')}</th><th>{t('ws.xlgcd.x_due')}</th><th>{t('ws.xlgcd.l_status')}</th></tr></thead>
              <tbody>{m.sub.map((s) => (
                <tr key={s.id} data-testid={'f133-sub-' + s.id} style={s.status === 'late' ? { color: 'var(--c4-bad, #B42318)' } : null}><td>{s.label}</td><td>{s.basis}</td><td className="n">{dmy(s.due)}</td>
                  <td><Chip kind={SUB[s.status]}>{t('ws.xlgcd.sub_' + s.status, { n: s.days })}</Chip></td></tr>))}</tbody></table>
          </Sec>) : null}
        {tab === 'excla' ? (
          <Sec title={t('ws.xlgcd.la_title', { a: dmy(m.la.from), b: dmy(m.la.to), n: m.la.rows.length, o: m.la.overdue })} right={<Btn onClick={exportLa} title={t('ws.xlgcd.la_export_tip')} data-testid="f133-la-export">{t('ws.xlgcd.la_export')}</Btn>} testid="f133-la">
            <table className="c4-tbl"><thead><tr><th>{t('ws.xlgcd.x_cat')}</th><th>{t('ws.xlgcd.p_act')}</th><th>{t('ws.xlgcd.x_start')}</th><th>{t('ws.xlgcd.x_reqfin')}</th><th>{t('ws.xlgcd.l_status')}</th><th>{t('ws.xlgcd.x_remarks')}</th></tr></thead>
              <tbody>{m.la.rows.map((r, i) => <tr key={i} data-testid="f133-la-row"><td>({r.cat})</td><td>{r.activity}</td><td className="n">{dmy(r.start)}</td><td className="n">{dmy(r.finish)}</td><td><Chip kind={LA[r.status]}>{t('ws.xlgcd.la_' + r.status)}</Chip></td><td>{r.remarks}</td></tr>)}</tbody></table>
            {m.la.emptyCats.length ? <div className="c4-muted">{t('ws.xlgcd.la_empty', { c: m.la.emptyCats.join(', ') })}</div> : null}
          </Sec>) : null}
      </div>
    </div>
  );
}
