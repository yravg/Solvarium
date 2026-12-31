// F133 Exhibit C (XLG-183..186, board 65): every Exhibit C requirement as one check with its ExC4 clause, automatic (computed from the
// schedule facts) or manual (passes only with evidence attached and a tick, who and when kept on the project), the submission calendar from
// EFFECTIVE DATE / NTP with late items in red, and the 60-day look-ahead in the contract format with its A4 Excel export.
// Numbers: analysis/xlg/excChecks.js on project.exhibitC, else the synthetic PFDD pack.
import React, { useMemo, useReducer, useState } from 'react';
import type { ReactNode } from 'react';
import { autoChecks, manualChecks, attachEvidence, markPass, checkSummary, submissionCalendar, lookAhead } from '../../analysis/xlg/excChecks.ts';
import { writeXlsx, XLSX_MIME } from '../../analysis/quality/xlsx.ts';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/xlgcd.json' with { type: 'json' };
import { contractOf, saveState, dmy, lookAheadSheet } from '../logic/xlgContract.ts';
import { useAppRev, Sec, Kpi, Chip, Btn, Tabs, downloadBytes } from './c08kit.tsx';
import { useHostView } from '../logic/hostView.ts';

addStrings(strings);
const RES: Record<string, string> = { pass: 'good', warn: 'warn', fail: 'bad', open: 'na' };
const SUB: Record<string, string> = { approved: 'good', submitted: 'good', late: 'bad', due: 'na' };
const LA: Record<string, string> = { completed: 'good', overdue: 'bad', open: 'na' };

const VIEWS = ['excchk', 'excsub', 'excla'] as const;

interface ManualItem {
  id: string;
  clause: string;
  req: string;
  result: string;
  value: string;
  evidence: unknown[];
  ticked?: { by: string; at: string };
}

interface AutoItem {
  id: string;
  clause: string;
  req: string;
  result: string;
  value: string;
}

interface SubItem {
  id: string;
  label: string;
  basis: string;
  due: number;
  status: string;
  days: number;
}

interface LookAheadModel {
  from: string | number;
  to: string | number;
  overdue: number;
  rows: { cat: string; activity: string; start: number; finish: number; status: string; remarks: string }[];
  emptyCats: string[];
}

interface ExcPack {
  id?: string;
  dataDate?: number;
  manual?: ManualItem[];
}

interface ExcState {
  evidence?: Record<string, unknown[]>;
  ticks?: Record<string, { by: string; at: string }>;
}

type ExcModel =
  | { error?: undefined; auto: AutoItem[]; man: ManualItem[]; sub: SubItem[]; la: LookAheadModel }
  | { error: string; auto?: undefined };

export interface F133WindowProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    app?: { state?: { userName?: string } };
  };
  props?: Record<string, unknown>;
}

export default function F133Window({ api, props }: F133WindowProps) {
  useAppRev(api);
  const t = api.t;
  const { pack: base, packDemo, state } = contractOf(api) as { pack: ExcPack; packDemo: boolean; state: ExcState };
  const app = api.app || {};
  const [tab, setTab] = useHostView(props, VIEWS, 'excchk') as [string, (v: string) => void];
  const [err, setErr] = useState('');
  const [, bump] = useReducer((n: number) => n + 1, 0); // setExt is not React state: re-read the saved evidence
  // the user's evidence and ticks over the pack's own (append-only: a file is added, never replaced)
  const pack = useMemo<ExcPack>(() => ({
    ...base,
    manual: (base.manual || []).map((c) => {
      const files = (state.evidence || {})[c.id] || [];
      const tick = (state.ticks || {})[c.id];
      return { ...c, evidence: [...(c.evidence || []), ...files], ...(tick ? { ticked: tick } : {}) };
    }),
  }), [base, state]);
  let m: ExcModel;
  try {
    m = { auto: autoChecks(pack) as AutoItem[], man: manualChecks(pack) as ManualItem[], sub: submissionCalendar(pack) as SubItem[], la: lookAhead(pack) as LookAheadModel };
  } catch (e: unknown) {
    m = { error: e instanceof Error ? e.message : String(e) };
  }
  const wrap = (body: ReactNode) => <div className="c4" data-testid="f133" data-help="F133"><div className="c4-body">{body}</div></div>;
  if (m.error !== undefined) return wrap(<div className="c4-note c4-bad" role="alert" data-testid="f133-error">{m.error}</div>);
  const all = [...m.auto, ...m.man];
  const sum = checkSummary(all) as Record<string, number> & { total: number };
  const who = () => ({ by: (app.state && app.state.userName) || t('ws.xlgcd.planner'), at: new Date().toISOString().slice(0, 10) });
  const run = (fn: () => { ok?: boolean; error?: string } | null | undefined) => {
    try { const r = fn(); setErr(r && r.ok === false ? r.error || '' : ''); bump(); }
    catch (e: unknown) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  const attach = (id: string, file: File) => run(() => {
    const c = (pack.manual || []).find((x) => x.id === id);
    const next = attachEvidence(c, { name: file && file.name, ...who() }) as { evidence: unknown[] };
    const added = next.evidence[next.evidence.length - 1];
    return saveState(api, state, { evidence: { ...(state.evidence || {}), [id]: [...((state.evidence || {})[id] || []), added] } }, t('ws.xlgcd.ev_added', { id })) as { ok?: boolean; error?: string } | null;
  });
  const tick = (id: string) => run(() => {
    const c = markPass((pack.manual || []).find((x) => x.id === id), who()) as { ticked: { by: string; at: string } };
    return saveState(api, state, { ticks: { ...(state.ticks || {}), [id]: c.ticked } }, t('ws.xlgcd.ticked', { id })) as { ok?: boolean; error?: string } | null;
  });
  const exportLa = () => downloadBytes(api, `${pack.id || 'exhibit-c'}-look-ahead.xlsx`, writeXlsx([lookAheadSheet(m.la, t('ws.xlgcd.la_sheet', { p: pack.id || '' }))]), XLSX_MIME);
  const res = (r: string) => <Chip kind={RES[r]} testid="f133-res">{t('ws.xlgcd.res_' + r)}</Chip>;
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
            <table className="c4-tbl"><thead><tr><th>{t('ws.xlgcd.x_check')}</th><th>{t('ws.xlgcd.x_clause')}</th><th>{t('ws.xlgcd.x_req')}</th><th>{t('ws.xlgcd.x_result')}</th><th>{t('ws.xlgcd.x_evidence')}</th><th aria-label={t('ws.au.col_actions')} /></tr></thead>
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
                <tr key={s.id} data-testid={'f133-sub-' + s.id} style={s.status === 'late' ? { color: 'var(--c4-bad, #B42318)' } : undefined}><td>{s.label}</td><td>{s.basis}</td><td className="n">{dmy(s.due)}</td>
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
