// I-01 (RPT-002) "Transfer data to results statistics": a dialog of the F47 window. One run (CPM on screen, levelled plan, last Monte Carlo run) is written as one row of
// the results statistics store (project.ext.F47.stats; logic/resultsStats.js). The write goes through api.setExt, so undo, version save and the viewer refusal apply.
import React, { useState } from 'react';
import * as RSt from '../logic/resultsStats.js';
import { Chip, Btn, Sec, Check } from './c10kit.tsx';
import { Dialog, Select } from './imexKit.tsx';

const n0 = (v: number | null | undefined): string => (v == null ? '—' : Math.round(v).toLocaleString('en-US'));
const hhmm = (d: Date): string => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');

export interface StatsRow {
  id: string;
  label: string;
  taken: string;
  finish: string;
  durWd?: number | null;
  cost?: number | null;
  critical?: { n: number; of?: number } | null;
  _new?: boolean;
}

export interface StatsTableProps {
  t: (key: string, vars?: Record<string, unknown>) => string;
  rows: StatsRow[];
  adding?: StatsRow | null;
  testid?: string;
}

/** the table of the stored rows (and the row about to be added, when given) */
export function StatsTable({ t, rows, adding, testid = 'f47-stats-store' }: StatsTableProps) {
  const all: StatsRow[] = adding ? [...rows.filter(r => r.label.trim().toLowerCase() !== adding.label.trim().toLowerCase()), { ...adding, _new: true }] : rows;
  return (
    <div className="c10-tbl-wrap">
      <table className="c4-tbl" data-testid={testid}>
        <thead><tr><th scope="col">{t('ws.imx.st_row')}</th><th scope="col">{t('ws.imx.st_taken')}</th><th scope="col">{t('ws.imx.st_finish')}</th><th scope="col" className="n">{t('ws.imx.st_dur')}</th><th scope="col" className="n">{t('ws.imx.st_cost')}</th><th scope="col" className="n">{t('ws.imx.st_crit')}</th></tr></thead>
        <tbody>
          {all.map((r, i) => (
            <tr key={r.id + i} className={r._new ? 'sel' : ''} data-testid={'f47-stats-row-' + i}>
              <td>{r._new ? <b>+ {r.label}</b> : r.label} {r._new ? <Chip kind="info">{'i ' + t('ws.imx.st_new')}</Chip> : null}</td>
              <td>{RSt.fmtDate(r.taken)}</td><td className="imx-mono">{RSt.fmtDate(r.finish)}</td>
              <td className="n">{r.durWd != null ? r.durWd : '—'}</td><td className="n">{n0(r.cost)}</td><td className="n">{r.critical ? r.critical.n : '—'}</td>
            </tr>))}
        </tbody>
      </table>
    </div>
  );
}

interface TransferValues {
  finish: string;
  finishTime?: string;
  durWd: number;
  durD: number;
  cost: number;
  critical?: { n: number; of: number } | null;
  peaks: { id: string; peak: number; cap: number }[];
  p?: Record<number, number> | null;
  [k: string]: unknown;
}

export interface F47TransferProps {
  api: {
    t: (key: string, vars?: Record<string, unknown>) => string;
    role: () => string;
    ext: (id: string) => unknown;
    setExt: (id: string, val: unknown, label?: string) => { ok?: boolean; error?: unknown } | undefined;
    log: (kind: string, title: string, msg: string) => void;
    toast: (msg: string) => void;
  };
  ctx: { project?: { name?: string }; [k: string]: unknown };
  rows: StatsRow[];
  onClose: () => void;
  onSaved: (stats: StatsRow[]) => void;
}

export default function F47Transfer({ api, ctx, rows, onClose, onSaved }: F47TransferProps) {
  const t = api.t, can = api.role() !== 'viewer', takenIso = RSt.takenOf() as string;
  const name = (ctx.project && ctx.project.name) || 'Project';
  const [openedAt] = useState(() => new Date()); // the CPM on screen is live: "calculated" is the moment the dialog reads it
  const [source, setSource] = useState('cpm');
  const [label, setLabel] = useState(() => RSt.defaultLabel(name, 'cpm', takenIso) as string);
  const [touched, setTouched] = useState(false);
  const [inc, setInc] = useState(() => new Set(['finish', 'duration', 'cost', 'critical', 'peaks']));
  const av = Object.fromEntries((RSt.SOURCES as string[]).map(s => [s, RSt.availability(s, ctx) as { ok: boolean; reason?: string }]));
  const pickSource = (s: string) => {
    if (!av[s].ok) return;
    setSource(s);
    if (!touched) setLabel(RSt.defaultLabel(name, s, takenIso) as string);
    setInc(cur => { const n = new Set(cur); if (s === 'mc') n.add('p'); else n.delete('p'); return n; });
  };
  const ls = RSt.labelState(rows, label) as { ok: boolean; reason?: string };
  const vals = av[source].ok ? (RSt.valuesOf(source, ctx) as TransferValues) : null;
  const row = vals ? (RSt.buildRow(source, ctx, { label: label || ' ', include: [...inc], takenIso, by: api.role() }) as unknown as StatsRow) : null;
  const toggle = (k: string, on: boolean) => setInc(cur => { const n = new Set(cur); if (on) n.add(k); else n.delete(k); return n; });
  const [err, setErr] = useState('');
  const blocked = !can ? <><span className="imx-assumed">{t('ws.imx.assumed')}</span> {t('ws.imx.tr_viewer')}</> : !av[source].ok ? t('ws.imx.av_' + av[source].reason) : '';
  const go = (replace: boolean) => {
    if (!row || blocked) return;
    const r = RSt.addRow(rows, row, { replace }) as { error?: string; stats: StatsRow[] };
    if (r.error) { setErr(t('ws.imx.err_' + r.error)); return; }
    const res = api.setExt('F47', RSt.withStats(api.ext('F47'), r.stats), t('ws.imx.tr_label', { label: row.label }));
    if (res && res.ok === false) { setErr(String(res.error)); return; }
    api.log('report', t('ws.imx.tr_title'), t('ws.imx.tr_log', { label: row.label, source: t('ws.imx.src_' + source) }));
    api.toast(t('ws.imx.tr_done', { label: row.label }));
    onSaved(r.stats);
  };
  const V = (k: string): string => {
    if (!vals) return '';
    if (k === 'finish') return RSt.fmtFinish(vals.finish, vals.finishTime) as string;
    if (k === 'duration') return vals.durWd + ' wd · ' + vals.durD + ' d';
    if (k === 'cost') return vals.cost.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (k === 'critical') return vals.critical ? t('ws.imx.v_of', { n: vals.critical.n, of: vals.critical.of }) : t('ws.imx.v_na');
    if (k === 'peaks') return vals.peaks.map(p => p.id + ' ' + p.peak + '/' + p.cap + (p.peak > p.cap ? ' ' + t('ws.imx.v_over') : '')).join(' · ') || '—';
    const tag = RSt.mcRunTag(ctx.project) as Record<string, unknown> | null;
    return vals.p ? 'P50 ' + vals.p[50] + ' wd · P80 ' + vals.p[80] + ' wd' : tag ? t('ws.imx.v_need_mc_run', tag) : t('ws.imx.v_need_mc');
  };
  const items: [string, string][] = [['finish', 'v_finish'], ['duration', 'v_duration'], ['cost', 'v_cost'], ['critical', 'v_critical'], ['peaks', 'v_peaks'], ['p', 'v_p']];
  return (
    <Dialog title={t('ws.imx.tr_title')} tag="RPT-002" sub={<><span className="imx-ell">{name}</span><span>{' · ' + t('ws.imx.tr_calc', { when: RSt.fmtDate(takenIso) + ' ' + hhmm(openedAt) })}</span></>} chip={<Chip kind="info" testid="tr-chip">{'i ' + t('ws.imx.chip_' + source)}</Chip>} onClose={onClose} chrome testid="f47-transfer">
      <Sec title={t('ws.imx.tr_s1')}>
        <div className="imx-col">
          <label className="imx-lab">{t('ws.imx.tr_source')}
            <Select value={source} onChange={pickSource} label={t('ws.imx.tr_source')} testid="tr-source" options={(RSt.SOURCES as string[]).map(s => ({ v: s, label: t('ws.imx.src_' + s) + (av[s].ok ? '' : ' (' + t('ws.imx.av_' + av[s].reason) + ')'), off: !av[s].ok }))} />
          </label>
          <label className="imx-lab">{t('ws.imx.tr_label_f')}
            <input className="c10-input imx-w-label" value={label} size={20} onChange={(e) => { setLabel(e.target.value); setTouched(true); setErr(''); }} aria-invalid={!ls.ok} aria-describedby="tr-label-msg" data-testid="tr-label" />
          </label>
        </div>
        {!ls.ok ? (
          <div className="imx-fail" id="tr-label-msg" role="alert" data-testid="tr-label-msg">
            {ls.reason === 'empty' ? t('ws.imx.err_empty') : t('ws.imx.err_exists')}
            {ls.reason === 'exists' ? <> <Btn tip="ws.imx.tip_replace" onClick={() => go(true)} disabled={!!blocked} testid="tr-replace">{t('ws.imx.tr_replace')}</Btn> <Btn tip="ws.imx.tip_rename" onClick={() => { const el = document.querySelector<HTMLInputElement>('[data-testid="tr-label"]'); if (el) { el.focus(); el.select(); } }} testid="tr-rename">{t('ws.imx.tr_rename')}</Btn></> : null}
          </div>) : <span id="tr-label-msg" />}
      </Sec>
      <Sec title={t('ws.imx.tr_s2')}>
        {items.map(([k, lk]) => <Check key={k} checked={inc.has(k) && !(k === 'p' && source !== 'mc')} off={(k === 'p' && source !== 'mc') || (k === 'critical' && !!vals && !vals.critical)} onChange={(on) => toggle(k, on)} label={t('ws.imx.' + lk)} sub={vals && vals[k === 'p' ? 'p' : k === 'critical' ? 'critical' : 'finish'] ? <span className="imx-mono">{V(k)}</span> : V(k)} testid={'tr-v-' + k} />)}
      </Sec>
      <Sec title={t('ws.imx.tr_s3')}>
        {!rows.length ? <div className="c10-note" data-testid="tr-empty"><Chip kind="muted">{'– ' + t('ws.imx.st_empty_chip')}</Chip> {t('ws.imx.tr_empty')} {t('ws.imx.tr_empty_cap')}</div> : null}
        {rows.length || row ? <StatsTable t={t} rows={rows} adding={row && ls.ok ? row : null} /> : null}
      </Sec>
      {blocked ? <div className="c10-note" role="status" data-testid="tr-blocked">{blocked}</div> : null}
      {err ? <div className="imx-fail" role="alert" data-testid="tr-err">{err}</div> : null}
      <div className="imx-acts">
        <Btn tip="ws.imx.tip_go" kind="primary" onClick={() => go(false)} disabled={!!blocked || !ls.ok} data-ro={!can ? '1' : undefined} testid="tr-go">{rows.length ? t('ws.imx.tr_go', { n: 1 }) : t('ws.imx.tr_first')}</Btn>
        <Btn tip="ws.imx.tip_cancel" onClick={onClose} testid="tr-cancel">{t('ws.imx.cancel')}</Btn>
        <span className="c4-grow" />
        <Btn tip="ws.imx.tip_open_stats" kind="link" onClick={onClose} testid="tr-open-stats">{t('ws.imx.tr_open')}</Btn>
      </div>
      <div className="c4-muted imx-foot" data-testid="tr-foot">{t('ws.imx.tr_foot')} <span className="imx-assumed">{t('ws.imx.assumed')}</span> {t('ws.imx.tr_foot2')}</div>
    </Dialog>
  );
}
