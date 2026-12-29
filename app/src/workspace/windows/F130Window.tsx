// F130 Contract dates (XLG-167..173, boards 61 and 62): the CD register of the contract (one record per CD with basis, required, stated, delta,
// actual or driver forecast, LD reference and the milestone it maps to), the NTP register and key dates, the CD history (append-only, kept on
// the project), the scope tree with the instructions that strike an item, and the calculation of one CD as terms beside the four bases.
// Numbers: analysis/xlg/cdRegister.js on project.contract, else the synthetic PFCC demo (workspace/logic/xlgContract.js).
import React, { useState, useMemo } from 'react';
import type { ReactNode } from 'react';
import { cdRegister, ntpRegister, keyDates, scopeTree, strikeEffect, basesTable, cdTerms, cdHistory, addHistory } from '../../analysis/xlg/cdRegister.ts';
import { writeXlsx, XLSX_MIME } from '../../analysis/quality/xlsx.ts';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/xlgcd.json' with { type: 'json' };
import { contractOf, saveState, withOpenSchedule, driverOf, dmy, registerSheets } from '../logic/xlgContract.js';
import { useAppRev, Sec, Kpi, Chip, Btn, Tabs, signed, downloadBytes } from './c08kit.tsx';
import { useHostView } from '../logic/hostView.js';
import { keyActivate } from '../../util/keyActivate.js';

addStrings(strings);
type TranslateFn = (k: string, v?: Record<string, unknown>) => string;

interface CdRow {
  key: string;
  phase: string;
  platforms: string;
  basis: string;
  required: string;
  stated: string;
  delta: number;
  actual?: string | null;
  forecast?: string | null;
  status: string;
  days?: number | null;
  maps?: { p6?: string; spider?: string } | null;
  ldRef?: string | null;
}

interface NtpRow {
  id: string;
  phase: string;
  issued?: string | null;
  stated?: string | null;
  chain?: string | null;
  delta: number | null;
  interval: number;
  gap: number | null;
  flag?: boolean;
  next?: string | null;
  platforms?: unknown[];
}

interface KdRow {
  id: string;
  label: string;
  months: number;
  draft?: boolean;
  due: string;
  actual?: string | null;
  forecast?: string | null;
  status: string;
  days?: number | null;
}

interface ContractLine {
  id: string;
  ntp: string;
  cd: string;
  code?: string;
  days: number | null;
  reason: string;
  status: string;
}

interface ContractData {
  id: string;
  name: string;
  standard: string;
  basis: string;
  dataDate?: string;
  sources?: { id: string; label?: string; status?: string }[];
  ntps: Array<{ id: string; phase: string; issued?: string; platforms: unknown[]; [k: string]: unknown }>;
  lines?: ContractLine[];
  [k: string]: unknown;
}

export interface F130Api {
  t: TranslateFn;
  project: () => unknown;
  cpm: () => unknown;
  app?: { day0ISO?: () => string; calcStamp?: () => string; [k: string]: unknown };
  [k: string]: unknown;
}

export interface F130WindowProps {
  api: F130Api;
  props?: Record<string, unknown>;
}

const KIND: Record<string, string> = { achieved: 'good', float: 'good', late: 'bad', open: 'na' };
const VIEWS = ['cdreg', 'cdntp', 'cdscope', 'cdcalc'] as const;

export default function F130Window({ api, props }: F130WindowProps) {
  useAppRev(api);
  const t = api.t, { contract: base, demo, state } = contractOf(api), app = api.app || {};
  const contract = useMemo<ContractData>(() => withOpenSchedule(base, api.project(), api.cpm(), app.day0ISO && app.day0ISO(), { label: t('ws.xlgcd.open_src'), stamp: app.calcStamp ? app.calcStamp() : '' }) as ContractData, [base, api.project(), api.cpm()]); // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = useHostView(props, VIEWS, 'cdreg') as [string, (v: string) => void];
  const [sel, setSel] = useState<string>('E#5/CD2');
  const [ntp, setNtp] = useState<string>('E#5');
  const [form, setForm] = useState<{ date: string; source: string; change: string; effect: string }>({ date: contract.dataDate || '', source: '', change: '', effect: '' });
  const [err, setErr] = useState<string>('');
  const driver = driverOf(contract, state);
  let model: { error?: string; reg?: { rows: CdRow[]; cds: number; ntps: number }; ntps?: NtpRow[]; kd?: KdRow[]; added?: unknown[] };
  try {
    const reg = cdRegister(contract as never, { driver });
    model = { reg: reg as unknown as { rows: CdRow[]; cds: number; ntps: number }, ntps: ntpRegister(contract as never) as NtpRow[], kd: keyDates(contract as never) as KdRow[], added: state.history || [] };
  } catch (e) { model = { error: String((e && (e as Error).message) || e) }; }
  const wrap = (body: ReactNode) => <div className="c4" data-testid="f130" data-help="F130"><div className="c4-body">{body}</div></div>;
  if (model.error || !model.reg) return wrap(<div className="c4-note c4-bad" role="alert" data-testid="f130-error">{model.error}</div>);
  if (!model.reg.rows.length) return wrap(<div className="c4-note" data-testid="f130-empty">{t('ws.xlgcd.no_cds')}</div>);
  const rows = model.reg.rows, cur = rows.find((r) => r.key === sel) || rows[0], hist = cdHistory(contract as never, cur.key, (model.added || []) as never) as { date: string; source: string; change: string; effect: string }[];
  const add = () => {
    try { const list = addHistory((model.added || []) as never, { ...form, cd: cur.key }); saveState(api, state, { history: list }, t('ws.xlgcd.hist_added', { cd: cur.key })); setErr(''); setForm((f) => ({ ...f, source: '', change: '', effect: '' })); }
    catch (e) { setErr(String((e && (e as Error).message) || e)); }
  };
  const allHist = rows.flatMap((r) => cdHistory(contract as never, r.key, (model.added || []) as never));
  const exportXlsx = () => downloadBytes(api, `${contract.id}-CD-register.xlsx`, writeXlsx(registerSheets(rows, allHist)), XLSX_MIME);
  const status = (r: { status: string; days?: number | null }) => <Chip kind={KIND[r.status]}>{t('ws.xlgcd.st_' + r.status)}{r.days != null && r.status !== 'achieved' ? ' ' + Math.abs(r.days) + ' d' : ''}</Chip>;
  const src = (contract.sources || []).find((s) => s.id === driver) || {} as { label?: string; status?: string };
  return (
    <div className="c4" data-testid="f130" data-help="F130">
      <div className="c4-head">
        <span className="c4-title">{t('ws.xlgcd.f130_title')}</span>
        <span className="c4-sub">{contract.name} · {contract.standard}</span>
        <span className="c4-grow" />
        <Btn onClick={exportXlsx} title={t('ws.xlgcd.export_reg_tip')} data-testid="f130-export">{t('ws.xlgcd.export_reg')}</Btn>
      </div>
      <div className="c4-body">
        {demo ? <div className="c4-note" data-testid="f130-demo">{t('ws.xlgcd.demo')}</div> : null}
        <div className="c4-kpis">
          <Kpi label={t('ws.xlgcd.k_cds')} value={model.reg.cds} testid="f130-cds" />
          <Kpi label={t('ws.xlgcd.k_ntps')} value={model.reg.ntps} testid="f130-ntps" />
          <Kpi label={t('ws.xlgcd.k_late')} value={rows.filter((r) => r.status === 'late').length} testid="f130-late" />
          <Kpi label={t('ws.xlgcd.k_driver')} value={src.label || '—'} sub={src.status} testid="f130-driver" />
        </div>
        <Tabs value={tab} onChange={setTab} tabs={[{ v: 'cdreg', label: t('ws.xlgcd.tab_reg') }, { v: 'cdntp', label: t('ws.xlgcd.tab_ntp') }, { v: 'cdscope', label: t('ws.xlgcd.tab_scope') }, { v: 'cdcalc', label: t('ws.xlgcd.tab_calc') }]} />
        {tab === 'cdreg' ? (<>
          <Sec title={t('ws.xlgcd.reg_title', { basis: contract.basis })} testid="f130-reg">
            <table className="c4-tbl"><thead><tr>{['cd', 'platforms', 'basis', 'required', 'stated', 'delta', 'at', 'status', 'maps', 'ld'].map((k) => <th key={k}>{t('ws.xlgcd.c_' + k)}</th>)}</tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.key} className={r.key === cur.key ? 'c4-sel' : ''} onClick={() => setSel(r.key)} data-testid={'f130-row-' + r.key} title={t('ws.xlgcd.row_tip')} style={{ cursor: 'pointer' }} tabIndex={0} onKeyDown={keyActivate(() => setSel(r.key))} aria-selected={r.key === cur.key}>
                  <td className="c4-mono">{r.key}</td><td>{r.platforms}</td><td>{r.basis}</td><td className="n">{dmy(r.required)}</td><td className="n">{dmy(r.stated)}</td>
                  <td className="n">{signed(r.delta)}</td><td className="n">{r.actual ? 'A ' + dmy(r.actual) : r.forecast ? 'F ' + dmy(r.forecast) : '—'}</td><td>{status(r)}</td>
                  <td className="c4-mono">{r.maps ? [r.maps.p6, r.maps.spider].filter(Boolean).join(' · ') : '—'}</td><td>{r.ldRef || '—'}</td></tr>))}</tbody></table>
          </Sec>
          <Sec title={t('ws.xlgcd.hist_title', { cd: cur.key, n: hist.length })} testid="f130-hist">
            <table className="c4-tbl"><thead><tr><th>{t('ws.xlgcd.h_date')}</th><th>{t('ws.xlgcd.h_source')}</th><th>{t('ws.xlgcd.h_change')}</th><th>{t('ws.xlgcd.h_effect')}</th></tr></thead>
              <tbody>{hist.map((h, i) => <tr key={i} data-testid="f130-hist-row"><td className="n">{dmy(h.date)}</td><td>{h.source}</td><td>{h.change}</td><td>{h.effect}</td></tr>)}</tbody></table>
            <div className="c4-row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              <input type="date" value={form.date || ''} onChange={(e) => setForm({ ...form, date: e.target.value })} title={t('ws.xlgcd.h_date')} aria-label={t('ws.xlgcd.h_date')} data-testid="f130-h-date" />
              <input value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} placeholder={t('ws.xlgcd.h_source')} title={t('ws.xlgcd.h_source')} data-testid="f130-h-source" />
              <input value={form.change} onChange={(e) => setForm({ ...form, change: e.target.value })} placeholder={t('ws.xlgcd.h_change')} title={t('ws.xlgcd.h_change')} data-testid="f130-h-change" style={{ flex: 1, minWidth: 160 }} />
              <input value={form.effect} onChange={(e) => setForm({ ...form, effect: e.target.value })} placeholder={t('ws.xlgcd.h_effect')} title={t('ws.xlgcd.h_effect')} data-testid="f130-h-effect" />
              <Btn kind="primary" onClick={add} title={t('ws.xlgcd.h_add_tip')} data-testid="f130-h-add">{t('ws.xlgcd.h_add')}</Btn>
            </div>
            {err ? <div className="c4-note c4-bad" role="alert" data-testid="f130-h-error">{err}</div> : null}
          </Sec>
        </>) : null}
        {tab === 'cdntp' ? (<>
          <Sec title={t('ws.xlgcd.ntp_title')} testid="f130-ntpreg">
            <table className="c4-tbl"><thead><tr>{['ntp', 'issued', 'stated_eff', 'chain_eff', 'delta', 'interval', 'gap'].map((k) => <th key={k}>{t('ws.xlgcd.n_' + k)}</th>)}</tr></thead>
              <tbody>{(model.ntps || []).map((n) => (
                <tr key={n.id} data-testid={'f130-ntp-' + n.id}><td className="c4-mono">{n.id}</td><td className="n">{dmy(n.issued)}</td><td className="n">{dmy(n.stated)}</td><td className="n">{dmy(n.chain)}</td>
                  <td className="n">{signed(n.delta)}</td><td className="n">{n.interval}</td>
                  <td className="n">{n.gap == null ? '—' : n.gap}{n.flag ? <> <Chip kind="bad" title={t('ws.xlgcd.gap_tip', { a: n.id, b: n.next, n: n.interval })} testid={'f130-gap-' + n.id}>{t('ws.xlgcd.gap_flag')}</Chip></> : null}</td></tr>))}</tbody></table>
            <div className="c4-muted">{t('ws.xlgcd.ntp_note')}</div>
          </Sec>
          <Sec title={t('ws.xlgcd.kd_title')} testid="f130-kd">
            <table className="c4-tbl"><thead><tr>{['id', 'rule', 'due', 'at', 'status'].map((k) => <th key={k}>{t('ws.xlgcd.kd_' + k)}</th>)}</tr></thead>
              <tbody>{(model.kd || []).map((k) => (
                <tr key={k.id} data-testid={'f130-kd-' + k.id}><td className="c4-mono">{k.id}</td><td>{k.label} +{k.months} m{k.draft ? <> <Chip kind="warn" title={t('ws.xlgcd.draft_tip')}>{t('ws.xlgcd.draft')}</Chip></> : null}</td>
                  <td className="n">{dmy(k.due)}</td><td className="n">{k.actual ? 'A ' + dmy(k.actual) : k.forecast ? 'F ' + dmy(k.forecast) : '—'}</td><td>{status(k)}</td></tr>))}</tbody></table>
          </Sec>
        </>) : null}
        {tab === 'cdscope' ? <Scope t={t} contract={contract} ntp={ntp} setNtp={setNtp} /> : null}
        {tab === 'cdcalc' ? <Calc t={t} contract={contract} cdKey={cur.key} rows={rows} setSel={setSel} /> : null}
      </div>
    </div>
  );
}

function NtpPick({ t, contract, value, onChange }: { t: TranslateFn; contract: ContractData; value: string; onChange: (v: string) => void }) {
  return (
    <label className="c4-field">{t('ws.xlgcd.pick_ntp')}
      <select value={value} onChange={(e) => onChange(e.target.value)} data-testid="f130-ntp-pick">{contract.ntps.filter((n) => n.issued && n.platforms.length).map((n) => <option key={n.id} value={n.id}>{n.id}</option>)}</select>
    </label>
  );
}

function Scope({ t, contract, ntp, setNtp }: { t: TranslateFn; contract: ContractData; ntp: string; setNtp: (v: string) => void }) {
  let tree: { cd1: string; cd2: string; platforms: { id: string; part: string; days: number; items: { struck?: string; code?: string; qty?: number; label?: string; days: number }[] }[] };
  try { tree = scopeTree(contract as never, ntp) as typeof tree; } catch (e) { return <div className="c4-note c4-bad" role="alert">{String((e && (e as Error).message) || e)}</div>; }
  const strikes = (contract.lines || []).filter((l) => l.ntp === ntp && l.code).map((l) => strikeEffect(contract as never, l.id)) as { line: string; key: string; with: string; without: string; delta: number }[];
  return (
    <Sec title={t('ws.xlgcd.scope_title', { ntp, cd1: dmy(tree.cd1), cd2: dmy(tree.cd2) })} right={<NtpPick t={t} contract={contract} value={ntp} onChange={setNtp} />} testid="f130-scope">
      <table className="c4-tbl"><thead><tr><th>{t('ws.xlgcd.s_platform')}</th><th>{t('ws.xlgcd.s_part')}</th><th>{t('ws.xlgcd.s_items')}</th><th>{t('ws.xlgcd.s_days')}</th></tr></thead>
        <tbody>{tree.platforms.map((p) => (
          <tr key={p.id} data-testid={'f130-pf-' + p.id}><td className="c4-mono">{p.id}</td><td>{t('ws.xlgcd.part_' + p.part)}</td>
            <td>{p.items.map((it, i) => <span key={i} style={it.struck ? { textDecoration: 'line-through', opacity: 0.6 } : undefined} title={it.struck ? t('ws.xlgcd.struck_by', { id: it.struck }) : t('ws.xlgcd.col', { c: it.code, q: it.qty })} data-testid={it.struck ? 'f130-struck' : undefined}>{(i ? ' · ' : '') + (it.label || it.code) + ' ' + signed(it.days)}</span>)}</td>
            <td className="n">{signed(p.days)}</td></tr>))}</tbody></table>
      {strikes.length ? <table className="c4-tbl" data-testid="f130-strikes"><thead><tr><th>{t('ws.xlgcd.l_line')}</th><th>{t('ws.xlgcd.c_cd')}</th><th>{t('ws.xlgcd.s_with')}</th><th>{t('ws.xlgcd.s_without')}</th><th>{t('ws.xlgcd.c_delta')}</th></tr></thead>
        <tbody>{strikes.map((s) => <tr key={s.line} data-testid={'f130-strike-' + s.line}><td className="c4-mono">{s.line}</td><td>{s.key}</td><td className="n">{dmy(s.with)}</td><td className="n">{dmy(s.without)}</td><td className="n">{signed(s.delta)}</td></tr>)}</tbody></table> : null}
    </Sec>
  );
}

function Calc({ t, contract, cdKey, rows, setSel }: { t: TranslateFn; contract: ContractData; cdKey: string; rows: CdRow[]; setSel: (k: string) => void }) {
  let c: { effective: string; from?: { id: string; effective: string; interval: number } | null; months: number; base: string; terms: { struck?: string; platform?: string; label?: string; days: number; code?: string; status?: string; qty?: number }[]; required: string; stated: string; differs?: string | null; delta: number };
  let bt: { bases: { id: string; label: string; contract?: boolean }[]; rows: { ntp: string; values: Record<string, string>; delta: number }[] };
  try { c = cdTerms(contract as never, cdKey) as typeof c; const ph = rows.find((r) => r.key === cdKey)!.phase; bt = basesTable(contract as never, { phase: ph, cd: cdKey.split('/')[1] }) as typeof bt; }
  catch (e) { return <div className="c4-note c4-bad" role="alert">{String((e && (e as Error).message) || e)}</div>; }
  return (<>
    <Sec title={t('ws.xlgcd.calc_title', { cd: cdKey })} right={<label className="c4-field">{t('ws.xlgcd.pick_cd')}<select value={cdKey} onChange={(e) => setSel(e.target.value)} data-testid="f130-cd-pick">{rows.map((r) => <option key={r.key} value={r.key}>{r.key}</option>)}</select></label>} testid="f130-calc">
      <table className="c4-tbl"><tbody>
        <tr><td>{t('ws.xlgcd.t_effective')}</td><td className="n">{dmy(c.effective)}</td><td className="c4-muted">{c.from ? t('ws.xlgcd.t_from', { id: c.from.id, d: dmy(c.from.effective), n: c.from.interval }) : t('ws.xlgcd.t_stated')}</td></tr>
        <tr><td>{t('ws.xlgcd.t_base', { m: c.months })}</td><td className="n">{dmy(c.base)}</td><td className="c4-muted">{t('ws.xlgcd.t_edate')}</td></tr>
        {c.terms.map((x, i) => <tr key={i} data-testid="f130-term" style={x.struck ? { textDecoration: 'line-through', opacity: 0.6 } : undefined}><td>{x.platform ? x.platform + ' · ' : ''}{x.label}</td><td className="n">{signed(x.days)}</td><td className="c4-muted">{x.struck ? t('ws.xlgcd.struck_by', { id: x.struck }) : x.code === 'EXT' ? t('ws.xlgcd.ls_' + x.status) : t('ws.xlgcd.col', { c: x.code, q: x.qty })}</td></tr>)}
        <tr><td><b>{t('ws.xlgcd.c_required')}</b></td><td className="n" data-testid="f130-required"><b>{dmy(c.required)}</b></td><td /></tr>
        <tr><td>{t('ws.xlgcd.c_stated')}</td><td className="n">{dmy(c.stated)}</td><td className="c4-muted">{c.differs ? t('ws.xlgcd.differs_' + c.differs, { d: signed(c.delta) }) : t('ws.xlgcd.same')}</td></tr>
      </tbody></table>
    </Sec>
    <Sec title={t('ws.xlgcd.bases_title')} testid="f130-bases">
      <table className="c4-tbl"><thead><tr><th>{t('ws.xlgcd.n_ntp')}</th>{bt.bases.map((b) => <th key={b.id}>{b.label}{b.contract ? <> <Chip kind="good">{t('ws.xlgcd.contract_basis')}</Chip></> : null}</th>)}<th>{t('ws.xlgcd.c_delta')}</th></tr></thead>
        <tbody>{bt.rows.map((r) => <tr key={r.ntp} data-testid={'f130-basis-' + r.ntp}><td className="c4-mono">{r.ntp}</td>{bt.bases.map((b) => <td key={b.id} className="n">{dmy(r.values[b.id])}</td>)}<td className="n">{signed(r.delta)}</td></tr>)}</tbody></table>
    </Sec>
    <Sec title={t('ws.xlgcd.lines_title')} testid="f130-lines">
      <table className="c4-tbl"><thead><tr><th>{t('ws.xlgcd.l_line')}</th><th>{t('ws.xlgcd.c_cd')}</th><th>{t('ws.xlgcd.l_days')}</th><th>{t('ws.xlgcd.l_reason')}</th><th>{t('ws.xlgcd.l_status')}</th></tr></thead>
        <tbody>{(contract.lines || []).map((l) => <tr key={l.id} data-testid={'f130-line-' + l.id}><td className="c4-mono">{l.id}</td><td>{l.ntp}/{l.cd}</td><td className="n">{l.days == null ? t('ws.xlgcd.strikes', { code: l.code }) : signed(l.days)}</td><td>{l.reason}</td>
          <td><Chip kind={l.status === 'approved' ? 'good' : l.status === 'instruction' ? 'na' : 'warn'} title={l.status === 'submitted' ? t('ws.xlgcd.submitted_tip') : undefined}>{t('ws.xlgcd.ls_' + l.status)}</Chip></td></tr>)}</tbody></table>
    </Sec>
  </>);
}
