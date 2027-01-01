// F131 Time to CD (XLG-175..178, board 63): one row per open CD with the forecast and float of every schedule (P6, Spider, Excel, AIRL and
// the open schedule when a CD milestone maps to one of its activities), days left to the driver's data date, time used against progress and
// the countdown band; the Driver picker (saved on the project, shared with F130 / F132); a large countdown for the selected CD, the spread
// between sources, the driving path into its milestone with drag (click selects it in the Gantt), and the interfaces that move a CD.
// Numbers: analysis/xlg/cdMonitor.js; live path: workspace/logic/xlgContract.js livePath on the engine's CPM.
import React, { useMemo, useReducer, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { monitorRows, sourceSpread, drivingPath, interfaces } from '../../analysis/xlg/cdMonitor.ts';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/xlgcd.json' with { type: 'json' };
import { contractOf, saveState, withOpenSchedule, driverOf, liveTarget, livePath, dmy } from '../logic/xlgContract.ts';
import { useAppRev, Sec, Kpi, Chip, Radio, Bar, signed, showInGantt } from './c08kit.tsx';
import { useHostScroll } from '../logic/hostView.ts';
import { keyActivate } from '../../util/keyActivate.ts';

addStrings(strings);

interface PathNode {
  id: string;
  name: string;
  finish: number;
  tf: number;
  drag?: number | null;
}

// one CPM re-solve per path activity: keep the path per solved CPM and target, so a re-render does not re-solve
const PATHS = new WeakMap<object, Map<string, PathNode[]>>();
const cachedPath = (E: unknown, project: unknown, cpm: object, day0: string | undefined, target: unknown): PathNode[] => {
  const per = PATHS.get(cpm) || new Map<string, PathNode[]>();
  const k = day0 + '|' + target;
  if (!per.has(k)) per.set(k, livePath(E, project, cpm, day0, target) as PathNode[]);
  PATHS.set(cpm, per);
  return per.get(k)!;
};
const BAND: Record<string, [string, string]> = { overdue: ['bad', 'overdue'], '<=30': ['warn', 'le30'], '31-90': ['na', 'mid'], '>90': ['good', 'gt90'] };

const SECTIONS = { countdown: 'f131-count', forecast: 'f131-mon', driver: 'f131-driver', path: 'f131-path' };

interface ContractSource {
  id: string;
  label: string;
  status?: string;
  file?: string;
  dataDate?: number;
  stamp?: string;
}

interface MonitorContract {
  name?: string;
  sources: ContractSource[];
  paths?: Record<string, { id: string }[]>;
}

interface MonitorForecast {
  source: string;
  finish?: number | null;
  float?: number | null;
}

interface MonitorRow {
  key: string;
  milestone?: string;
  required: number;
  forecasts: MonitorForecast[];
  float: number | null | undefined;
  left: number;
  used: number;
  progress: number | null;
  band: string;
}

type MonitorModel = { error?: undefined; dataDate: number; rows: MonitorRow[] } | { error: string; rows?: undefined };

interface InterfacesModel {
  interchange?: { label: string; other: string; rftDue: number; margin: number | null };
  storage?: { item: string; freeDays: number; freeEnd: string | number; paid: number | null };
  seasonal?: { from: string; to: string; clause: string; status: string; cds: { key: string; required: number; inside: boolean }[] };
}

export interface F131WindowProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    project: () => unknown;
    cpm: () => object | null | undefined;
    engine: () => unknown;
    app?: { day0ISO?: () => string; calcStamp?: () => string };
  };
  props?: Record<string, unknown>;
}

export default function F131Window({ api, props }: F131WindowProps) {
  useAppRev(api);
  const box = useHostScroll(props, SECTIONS) as RefObject<HTMLDivElement>;
  const t = api.t;
  const { contract: base, demo, state } = contractOf(api) as { contract: MonitorContract; demo: boolean; state: unknown };
  const app = api.app || {};
  const project = api.project();
  const cpm = api.cpm();
  const day0 = app.day0ISO && app.day0ISO();
  const contract = useMemo<MonitorContract>(
    () => withOpenSchedule(base, project, cpm, day0, { label: t('ws.xlgcd.open_src'), stamp: app.calcStamp ? app.calcStamp() : '' }) as MonitorContract,
    [base, project, cpm, day0] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [sel, setSel] = useState('F#2/CD2');
  const [err, setErr] = useState('');
  const [, bump] = useReducer((n: number) => n + 1, 0); // setExt is not React state: re-read the saved driver
  const driver = driverOf(contract, state) as string;
  let m: MonitorModel;
  try { m = monitorRows(contract, { driver }) as MonitorModel; } catch (e: unknown) { m = { error: e instanceof Error ? e.message : String(e) }; }
  const wrap = (body: ReactNode) => <div className="c4" data-testid="f131" data-help="F131" ref={box}><div className="c4-body">{body}</div></div>;
  if (m.error !== undefined) return wrap(<div className="c4-note c4-bad" role="alert" data-testid="f131-error">{m.error}</div>);
  if (!m.rows.length) return wrap(<div className="c4-note" data-testid="f131-empty">{t('ws.xlgcd.no_open')}</div>);
  const cur = m.rows.find((r) => r.key === sel) || m.rows[0];
  const spread = (sourceSpread([cur]) as { spread: number | null; earliest?: number; latest?: number }[])[0];
  const ifc = interfaces(contract, { driver }) as InterfacesModel;
  const target = liveTarget(contract, project, cur.key);
  let path: PathNode[] | null = null;
  let pathErr = '';
  try {
    path = target && cpm ? cachedPath(api.engine(), project, cpm, day0, target) : contract.paths && contract.paths[cur.key] ? (drivingPath(contract.paths[cur.key], contract.paths[cur.key][0].id) as PathNode[]) : null;
  } catch (e: unknown) { pathErr = e instanceof Error ? e.message : String(e); }
  const pickDriver = (v: string) => {
    const r = saveState(api, state, { driver: v }, t('ws.xlgcd.driver_set', { d: v })) as { ok?: boolean; error?: string } | null;
    setErr(r && r.ok === false ? r.error || '' : '');
    bump();
  };
  const pct = (v: number | null | undefined) => (v == null ? '—' : Math.round(v * 100) + ' %');
  return (
    <div className="c4" data-testid="f131" data-help="F131" ref={box}>
      <div className="c4-head">
        <span className="c4-title">{t('ws.xlgcd.f131_title')}</span>
        <span className="c4-sub">{contract.name} · {t('ws.xlgcd.data_date', { d: dmy(m.dataDate) })}</span>
      </div>
      <div className="c4-body">
        {demo ? <div className="c4-note" data-testid="f131-demo">{t('ws.xlgcd.demo')}</div> : null}
        <Sec title={t('ws.xlgcd.driver')} testid="f131-driver">
          <Radio value={driver} onChange={pickDriver} testid="f131-drv" options={contract.sources.map((s) => ({ v: s.id, label: s.label, sub: [s.status, s.file, t('ws.xlgcd.data_date', { d: dmy(s.dataDate) })].filter(Boolean).join(' · '), title: s.stamp }))} />
          {err ? <div className="c4-note c4-bad" role="alert">{err}</div> : null}
        </Sec>
        <Sec title={t('ws.xlgcd.mon_title')} testid="f131-mon">
          <table className="c4-tbl"><thead><tr><th>{t('ws.xlgcd.c_cd')}</th><th>{t('ws.xlgcd.c_required')}</th>
            {contract.sources.map((s) => <th key={s.id} title={s.stamp}>{s.label}</th>)}<th>{t('ws.xlgcd.m_float')}</th><th>{t('ws.xlgcd.m_left')}</th><th>{t('ws.xlgcd.m_used')}</th><th>{t('ws.xlgcd.m_band')}</th></tr></thead>
            <tbody>{m.rows.map((r) => (
              <tr key={r.key} className={r.key === cur.key ? 'c4-sel' : ''} onClick={() => setSel(r.key)} title={t('ws.xlgcd.row_tip')} style={{ cursor: 'pointer' }} data-testid={'f131-row-' + r.key} tabIndex={0} onKeyDown={keyActivate(() => setSel(r.key))} aria-selected={r.key === cur.key}>
                <td className="c4-mono">{r.key}</td><td className="n">{dmy(r.required)}</td>
                {r.forecasts.map((f) => <td key={f.source} className="n" style={f.source === driver ? { fontWeight: 600 } : undefined} data-testid={'f131-fc-' + f.source}>{f.finish ? dmy(f.finish) + ' (' + signed(f.float) + ')' : '—'}</td>)}
                <td className="n" data-testid="f131-float">{signed(r.float)}</td><td className="n" data-testid="f131-left">{r.left < 0 ? '−' + -r.left : r.left}</td>
                <td style={{ minWidth: 110 }}><Bar pct={Math.min(100, r.used * 100)} /> <span className="c4-muted">{pct(r.used)} / {pct(r.progress)}</span></td>
                <td><Chip kind={BAND[r.band][0]} testid="f131-band">{t('ws.xlgcd.band_' + BAND[r.band][1])}</Chip></td></tr>))}</tbody></table>
        </Sec>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <Sec title={cur.key + (cur.milestone ? ' · ' + cur.milestone : '')} testid="f131-count">
            <div className="c4-kpis">
              <Kpi label={t('ws.xlgcd.m_left')} value={<span style={{ fontSize: 28 }} data-testid="f131-big">{cur.left < 0 ? '−' + -cur.left : cur.left}</span>} sub={t('ws.xlgcd.to_req', { d: dmy(cur.required) })} />
              <Kpi label={t('ws.xlgcd.m_used')} value={pct(cur.used)} sub={t('ws.xlgcd.vs_prog', { p: pct(cur.progress) })} />
              <Kpi label={t('ws.xlgcd.spread')} value={spread.spread == null ? '—' : spread.spread + ' d'} sub={spread.earliest ? dmy(spread.earliest) + ' – ' + dmy(spread.latest) : ''} testid="f131-spread" />
            </div>
            <table className="c4-tbl"><thead><tr><th scope="col">{t('ws.xlgcd.h_source')}</th><th scope="col">{t('ws.xlgcd.p_finish')}</th><th scope="col">{t('ws.xlgcd.m_float')}</th><th scope="col">{t('ws.xlgcd.x_basis')}</th></tr></thead><tbody>{cur.forecasts.map((f) => { const s = contract.sources.find((x) => x.id === f.source); return (
              <tr key={f.source}><td>{s?.label}</td><td className="n">{dmy(f.finish)}</td><td className="n">{signed(f.float)}</td><td className="c4-stamp">{s?.stamp}</td></tr>); })}</tbody></table>
          </Sec>
          <Sec title={t('ws.xlgcd.path_title', { src: target ? t('ws.xlgcd.open_src') : (contract.sources.find((s) => s.id === 'p6') || { label: '' }).label || '' })} testid="f131-path">
            {pathErr ? <div className="c4-note c4-bad" role="alert">{pathErr}</div> : !path ? <div className="c4-muted">{t('ws.xlgcd.no_path')}</div> : (
              <table className="c4-tbl"><thead><tr><th>{t('ws.xlgcd.p_act')}</th><th>{t('ws.xlgcd.p_finish')}</th><th>{t('ws.xlgcd.p_tf')}</th><th>{t('ws.xlgcd.p_drag')}</th></tr></thead>
                <tbody>{path.map((a) => (
                  <tr key={a.id} onClick={() => showInGantt(api, [a.id])} title={t('ws.xlgcd.path_tip')} style={{ cursor: 'pointer' }} data-testid={'f131-path-' + a.id} tabIndex={0} onKeyDown={keyActivate(() => showInGantt(api, [a.id]))}>
                    <td><span className="c4-mono">{a.id}</span> {a.name}</td><td className="n">{dmy(a.finish)}</td><td className="n">{signed(a.tf)}</td><td className="n">{a.drag == null ? '—' : a.drag}</td></tr>))}</tbody></table>)}
          </Sec>
        </div>
        <Sec title={t('ws.xlgcd.ifc_title')} testid="f131-ifc">
          <table className="c4-tbl"><thead><tr><th scope="col">{t('ws.xlgcd.x_item')}</th><th scope="col">{t('ws.xlgcd.x_due')}</th><th scope="col">{t('ws.xlgcd.l_status')}</th></tr></thead><tbody>
            {ifc.interchange ? <tr data-testid="f131-rft"><td>{t('ws.xlgcd.ifc_rft', { l: ifc.interchange.label, o: ifc.interchange.other })}</td><td className="n">{dmy(ifc.interchange.rftDue)}</td>
              <td>{ifc.interchange.margin == null ? '—' : <Chip kind={ifc.interchange.margin < 0 ? 'bad' : 'good'}>{t('ws.xlgcd.margin', { n: ifc.interchange.margin })}</Chip>}</td></tr> : null}
            {ifc.storage ? <tr data-testid="f131-storage"><td>{t('ws.xlgcd.ifc_storage', { i: ifc.storage.item, n: ifc.storage.freeDays })}</td><td className="n">{dmy(ifc.storage.freeEnd)}</td>
              <td>{ifc.storage.paid == null ? '—' : <Chip kind={ifc.storage.paid > 0 ? 'warn' : 'good'}>{t('ws.xlgcd.paid', { n: ifc.storage.paid, d: dmy(ifc.storage.freeEnd) })}</Chip>}</td></tr> : null}
            {ifc.seasonal ? ifc.seasonal.cds.filter((c) => c.inside).map((c) => <tr key={c.key} data-testid={'f131-season-' + c.key}><td>{t('ws.xlgcd.ifc_season', { cd: c.key, f: ifc.seasonal!.from, to: ifc.seasonal!.to, cl: ifc.seasonal!.clause })}</td><td className="n">{dmy(c.required)}</td>
              <td><Chip kind="warn">{t('ws.xlgcd.inside')}</Chip>{ifc.seasonal!.status === 'draft' ? <> <Chip kind="warn" title={t('ws.xlgcd.draft_tip')}>{t('ws.xlgcd.draft')}</Chip></> : null}</td></tr>) : null}
          </tbody></table>
        </Sec>
      </div>
    </div>
  );
}
