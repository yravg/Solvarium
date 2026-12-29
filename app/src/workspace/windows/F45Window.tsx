// F45 Interchange fidelity: the format x entity matrix (Scheduled / Carried / Lost, both ways), live round trips on the open project and on the Riverside
// demo, the Spider-only attributes carried with their counts, the suites behind the claims, the .sprj message and the decision record, and the gated IFC card.
import React, { useMemo, useState } from 'react';
import * as FD from '../logic/fidelity.js';
import { useT, useRev, Chip, Btn, Sec, DropZone } from './c07kit.tsx';
import type { C07Api, ReadFile } from './c07kit.tsx';

const KIND: Record<string, string> = { S: 'good', C: 'info', L: 'bad' };

interface FidelityMatrixRow {
  id: string;
  label: string;
  cells: Record<string, { in: string; out: string; note?: string }>;
}

interface RoundTripRow {
  id: string;
  label: string;
  lossy?: boolean;
  ok: boolean;
  detail?: string;
  cpm: [number, number | null];
}

interface RoundTripState {
  which: string;
  name?: string;
  n?: number;
  rows?: RoundTripRow[];
  error?: string;
}

interface NativeFileInfo {
  other?: boolean;
  name: string;
  ext?: string;
  version?: string;
  text?: string;
  newer?: boolean;
  formatNo?: number;
  documented?: number;
  routes?: string[];
}

export interface F45WindowProps {
  api: Omit<C07Api, 'engine' | 'app'> & {
    open: (id: string) => void;
    toast: (msg: string) => void;
    engine: () => { datasets: { construction: () => { name?: string; activities: unknown[] } } };
    app: C07Api['app'] & { state?: { userName?: string; editRev?: number; tab?: string; display?: unknown } };
  };
}

export default function F45Window({ api }: F45WindowProps) {
  const t = useT(api), rev = useRev(api);
  const [rt, setRt] = useState<RoundTripState | null>(null);
  const [native, setNative] = useState<NativeFileInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const project = api.project(), m = useMemo(() => FD.matrix() as FidelityMatrixRow[], []);
  const so = useMemo(() => FD.spiderOnly(project) as { available: boolean; kept: number; carry?: { dropped?: boolean; chars: number } | null; list: { label: string; count: number }[] }, [rev, project]); // eslint-disable-line react-hooks/exhaustive-deps
  const ci = FD.CI_SUITES as { script: string; what: string }[];
  const run = (which: 'open' | 'demo') => {
    setBusy(true);
    setTimeout(() => { // let the busy state paint
      try {
        const E = api.engine(), start = api.app.day0ISO ? api.app.day0ISO() : '2024-07-15';
        const p = which === 'demo' ? E.datasets.construction() : project;
        setRt({ which, name: which === 'demo' ? 'Riverside' : project.name, rows: FD.roundTrips({ E, project: p, startISO: start }) as unknown as RoundTripRow[], n: p.activities.length });
      } catch (e) { setRt({ which, error: String(e instanceof Error ? e.message : e) }); }
      setBusy(false);
    }, 20);
  };
  const onSprj = (files: ReadFile[]) => { const f = files[0], msg = FD.nativeFileMessage(f.name, f.bytes) as Omit<NativeFileInfo, 'name'> | null; setNative(msg ? { ...msg, name: f.name } : { other: true, name: f.name }); };
  const dec = FD.decisionOf(project) as { decision: string; at?: string }, [editDec, setEditDec] = useState(false);
  const setDec = (d: string) => { try { api.setExt('F45', (FD.withDecision(project, d, { by: (api.app.state && api.app.state.userName) || '' }) as { F45: unknown }).F45, t('f45_decision_label')); setEditDec(false); } catch (e) { api.toast(String(e instanceof Error ? e.message : e)); } };
  const counts = FD.stateCounts() as { S: number; C: number; L: number };
  const entities = FD.ENTITIES as string[];

  return (
    <div className="c7" data-testid="f45">
      <div className="c7-head"><span className="c7-title">{t('f45_title')}</span><span className="c7-sub">{t('f45_sub')}</span></div>
      <div className="c7-body">
        <Sec title={t('f45_matrix')} testid="f45-matrix" right={<span className="c7-note">{t('f45_legend')}: <Chip kind="good">{t('f45_s')}</Chip> <Chip kind="info">{t('f45_c')}</Chip> <Chip kind="bad">{t('f45_l')}</Chip></span>}>
          <div className="c7-scroll" style={{ maxHeight: 360 }}>
            <table className="c7-tbl c7-matrix"><thead><tr><th>{t('f45_format')}</th>{entities.map(e => <th key={e}>{t('f45_e_' + e)}</th>)}</tr></thead>
              <tbody>{m.map(f => (
                <tr key={f.id} data-testid={'f45-row-' + f.id}><td>{f.label}</td>
                  {entities.map(e => { const c = f.cells[e]; return <td key={e} title={c.note} data-testid={'f45-cell-' + f.id + '-' + e}>
                    <Chip kind={KIND[c.in]} title={t('f45_in')}>{c.in}</Chip> <Chip kind={KIND[c.out]} title={t('f45_out')}>{c.out}</Chip></td>; })}</tr>))}</tbody></table>
          </div>
          <div className="c7-note" style={{ marginTop: 6 }}>{t('f45_counts', { s: counts.S, c: counts.C, l: counts.L })} {t('f45_hover')}</div>
        </Sec>

        <Sec title={t('f45_rt')} testid="f45-rt" right={<span className="c7-row"><Btn kind="primary" onClick={() => run('open')} disabled={busy} data-testid="f45-rt-open">{t('f45_rt_open')}</Btn><Btn onClick={() => run('demo')} disabled={busy} data-testid="f45-rt-demo">{t('f45_rt_demo')}</Btn></span>}>
          {!rt ? <div className="c7-note">{t('f45_rt_none')}</div> : rt.error ? <div data-testid="f45-rt-error">{rt.error}</div> : (
            <>
              <div className="c7-note" data-testid="f45-rt-title">{t('f45_rt_title', { name: rt.name, n: rt.n })}</div>
              <table className="c7-tbl"><thead><tr><th>{t('f45_format')}</th><th>{t('f45_result')}</th><th className="n">{t('f45_cpm')}</th></tr></thead>
                <tbody>{(rt.rows || []).map(r => <tr key={r.id} data-testid={'f45-rt-' + r.id}><td>{r.label}</td><td><Chip kind={r.lossy ? 'warn' : r.ok ? 'good' : 'bad'}>{r.lossy ? t('f45_lossy') : r.ok ? t('f45_pass') : t('f45_fail')}</Chip> {r.detail}</td><td className="n">{r.cpm[1] == null ? r.cpm[0] : r.cpm[0] + ' → ' + r.cpm[1]}</td></tr>)}</tbody></table>
            </>
          )}
        </Sec>

        <Sec title={t('f45_attrs')} testid="f45-attrs">
          {!so.available ? <div className="c7-note" data-testid="f45-attrs-none">{t('f45_attrs_none')}</div> : (
            <>
              <div className="c7-note">{t('f45_attrs_src', { kept: so.kept })} {so.carry ? (so.carry.dropped ? t('f45_carry_dropped', { kb: Math.round(so.carry.chars / 1024) }) : t('f45_carry_ok', { kb: Math.round(so.carry.chars / 1024) })) : ''}</div>
              <table className="c7-tbl"><tbody>{so.list.map(a => <tr key={a.label} data-testid="f45-attr"><td>{a.label}</td><td className="n">{a.count}</td></tr>)}</tbody></table>
              {!so.list.length ? <div className="c7-note">{t('f45_attrs_empty')}</div> : null}
            </>
          )}
        </Sec>

        <Sec title={t('f45_ci')} testid="f45-ci">
          <div className="c7-kpis">{ci.map(x => <div key={x.script} className="c7-kpi" data-testid={'f45-ci-' + x.script.replace(/:/g, '-')}><b className="c7-mono" style={{ fontSize: 12 }}>npm run {x.script}</b><span>{x.what}</span></div>)}</div>
          <div className="c7-note" style={{ marginTop: 6 }}>{t('f45_ci_n')}</div>
        </Sec>

        <Sec title={t('f45_native')} testid="f45-native">
          <DropZone onFiles={onSprj} label={t('f45_native_drop')} accept=".sprj,.sdoc" multiple={false} testid="f45-native-drop" />
          {native ? (
            native.other ? <div className="c7-note" data-testid="f45-native-other" style={{ marginTop: 8 }}>{t('f45_native_other', { name: native.name })}</div> : (
              <div style={{ marginTop: 8 }} data-testid="f45-native-card"><Chip kind="warn">{native.ext}</Chip> {native.version ? <Chip kind="info" testid="f45-native-ver">Spider {native.version}</Chip> : null}
                <div data-testid="f45-native-text" style={{ marginTop: 4 }}>{native.text}</div>
                {native.newer ? <div className="c7-note" data-testid="f45-native-newer"><Chip kind="warn">{t('f45_newer_h')}</Chip> {t('f45_newer', { name: native.name, n: native.formatNo, d: native.documented })}</div> : null}
                <div className="c7-row">{(native.routes || []).map(r => <Chip key={r} kind="good">{r}</Chip>)}<Btn onClick={() => api.open('F13')} data-testid="f45-open-f13">F13</Btn><Btn onClick={() => api.open('F16')} data-testid="f45-open-f16">F16</Btn></div></div>
            )
          ) : null}
          <div style={{ marginTop: 10 }} data-testid="f45-decision">
            <b>{FD.DECISION_SPRJ.title}</b> <Chip kind="info">{FD.DECISION_SPRJ.status}</Chip>
            {dec.at ? <span className="c7-note"> {t('f45_decided', { d: dec.decision === 'pursue' ? t('f45_pursue') : t('f45_rely'), at: dec.at })}</span> : null}
            <div className="c7-note" style={{ marginTop: 4 }}>{FD.DECISION_SPRJ.reason}</div>
            <div className="c7-row" data-testid="f45-decision-edit">{editDec ? <>
              <Btn kind={dec.decision === 'rely' ? 'primary' : ''} onClick={() => setDec('rely')} data-testid="f45-dec-rely">{t('f45_rely')}</Btn>
              <Btn kind={dec.decision === 'pursue' ? 'primary' : ''} onClick={() => setDec('pursue')} data-testid="f45-dec-pursue">{t('f45_pursue')}</Btn>
              <Btn kind="link" onClick={() => setEditDec(false)}>{t('f45_dec_cancel')}</Btn></> : <Btn kind="link" onClick={() => setEditDec(true)} data-testid="f45-dec-edit">{t('f45_dec_edit')}</Btn>}</div>
            {dec.decision === 'pursue' ? <div className="c7-note" data-testid="f45-pursue-note">{t('f45_pursue_n')}</div> : null}
            <div className="c7-note">{t('f45_revisit')}: {FD.DECISION_SPRJ.revisit}</div>
          </div>
        </Sec>

        <Sec title={t('f45_ifc')} testid="f45-ifc" kind="warn" right={<Chip kind="na">{t('f45_gated')}</Chip>}>
          <div className="c7-note">{FD.IFC.reason}</div>
        </Sec>
      </div>
    </div>
  );
}
