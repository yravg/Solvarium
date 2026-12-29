// F190 New schedule: the non-question screens: summary, drop-in (zone, reading, mapping preview), thinking, merge review, result.
import React, { useState, useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { QUESTIONS } from '../../../analysis/newschedule/questions.js';
import { sourceBadge, reviewModel, dcmaCard, barModel, missingKeys } from '../../logic/newScheduleUi.js';

type TranslateFn = (k: string, v?: Record<string, unknown>) => string;

interface SummaryRow {
  key: string;
  value: unknown;
  cite?: string;
  source?: string;
}

interface DropInfo {
  ok?: boolean;
  name?: string;
  kind?: string;
  rows?: number;
  source?: string;
  partial?: Record<string, unknown>;
  cites?: Record<string, string>;
  unmapped?: string[];
  project?: unknown;
  warnings?: { kind: string; id?: string; row?: string | number }[];
}

interface DropError {
  error?: string;
  detail?: string;
}

interface ReviewRow {
  id: string;
  status: string;
  change: { key: string; vals?: Record<string, unknown> }[];
}

interface ReviewModelData {
  counts: Record<string, number>;
  rows: ReviewRow[];
  more?: number;
  warnings: { key: string; vals?: Record<string, unknown> }[];
}

interface ResultData {
  ok: boolean;
  problems?: { kind: string; id?: string; pred?: string }[];
  project?: { activities: unknown[] };
  dates?: unknown;
  crit?: unknown;
  dcma?: unknown;
  finish?: string;
  warnings?: { kind: string; id?: string; pred?: string }[];
}

export const Badge = ({ t, source }: { t: TranslateFn; source?: string }) => { const b = sourceBadge(source); return <span className={'ns-chip src-' + b} data-testid={'ns-src-' + b}>{t('ws.ns.src_' + b)}</span>; };
const reduced = (): boolean => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const fmt = (k: string, v: unknown, t: TranslateFn): string => {
  if (v == null) return '';
  const o = v as Record<string, unknown>;
  if (k === 'identity') return String(o.name || '') + (o.code ? ' (' + o.code + ')' : '') + (o.pack && o.pack !== 'none' ? ', ' + o.pack : '');
  if (k === 'dates') return [o.start, o.dataDate, o.target].filter(Boolean).join(' / ');
  if (k === 'week') return o.workdays + ' d, ' + o.hoursPerDay + ' h';
  if (k === 'holidays') return (o.holidays as unknown[]).length + ' + ' + (o.extra as unknown[]).length;
  if (k === 'units') return o.currency + ' ' + o.dateFormat;
  if (k === 'structure') return o.levels + ' / ' + o.prefix + o.step;
  if (k === 'resources') return String((o.resources as unknown[]).length);
  if (k === 'materials') return String((o.materials as unknown[]).length);
  if (k === 'contract') return (o.form || '-') + ', ' + (o.milestones as unknown[]).length;
  if (k === 'quality') return 'DCMA ' + (o.dcma ? 'on' : 'off') + ', >' + o.highFloat + ' d';
  if (k === 'scope') return (o.scope || '-') + (o.km ? ', ' + o.km + ' km' : '');
  return JSON.stringify(v);
};

export function Summary({ t, rows, onEdit }: { t: TranslateFn; rows: SummaryRow[]; onEdit: (key: string) => void }) {
  return (
    <div className="ns-card" data-testid="ns-summary">
      <div className="ns-eyebrow">{t('ws.ns.summary')}</div>
      <h3>{t('ws.ns.summary_t')}</h3>
      <p className="ns-what"><b>{t('ws.ns.what')}</b>{t('ws.ns.summary_what')}</p>
      <table className="ns-tbl"><tbody>
        {rows.map((r, i) => (
          <tr key={r.key} style={{ '--i': i } as CSSProperties} data-testid={'ns-sum-' + r.key}>
            <td>{t('ws.ns.q.' + r.key)}</td><td>{fmt(r.key, r.value, t)}{r.cite ? <div className="ns-cite">{t('ws.ns.cite', { cite: r.cite })}</div> : null}</td>
            <td><Badge t={t} source={r.source} /></td>
            <td><button type="button" className="btn" onClick={() => onEdit(r.key)}>{t('ws.ns.edit')}</button></td>
          </tr>))}
      </tbody></table>
    </div>
  );
}

export function DropIn({ t, drop, busy, error, st, onFile, onUse }: { t: TranslateFn; drop: DropInfo | null; busy: string; error: DropError | null; st: unknown; onFile: (f: File) => void; onUse: () => void }) {
  const [over, setOver] = useState<boolean>(false);
  const input = useRef<HTMLInputElement | null>(null);
  const take = (f?: File | null) => { if (f) onFile(f); };
  const ok = !!(drop && drop.ok);
  const filled = ok ? (QUESTIONS as { key: string }[]).filter(q => drop!.partial && q.key in drop!.partial) : [];
  return (
    <div className="ns-card" data-testid="ns-drop">
      <div className="ns-eyebrow">{t('ws.ns.drop_btn')}</div>
      <h3>{t('ws.ns.drop_t')}</h3>
      <p className="ns-what">{t('ws.ns.drop_what')}</p>
      <div className="ns-zone" data-over={over ? '1' : '0'} data-testid="ns-zone"
        onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); take(e.dataTransfer.files && e.dataTransfer.files[0]); }}>
        <span role="status">{busy ? t('ws.ns.drop_reading', { name: busy }) : over ? t('ws.ns.drop_over') : t('ws.ns.drop_zone')}</span>
        <button type="button" className="btn" data-testid="ns-choose" onClick={() => input.current && input.current.click()}>{t('ws.ns.drop_choose')}</button>
        <input ref={input} type="file" hidden data-testid="ns-file" accept=".xlsx,.xlsm,.csv,.txt,.xer,.xml,.p6xml,.json,.sprj,.pdf" onChange={e => { take(e.target.files && e.target.files[0]); e.target.value = ''; }} />
      </div>
      {error ? <div className="ns-err" role="alert" data-testid="ns-drop-err">{t('ws.ns.e_' + error.error, { detail: error.detail || '' })}</div> : null}
      {ok && drop ? (
        <section data-testid="ns-map" aria-label={t('ws.ns.map_t', { name: drop.name })} style={{ display: 'grid', gap: 8 }}>
          <b>{t('ws.ns.map_t', { name: drop.name })}</b>
          <div className="ns-chips"><span className="ns-chip src-file">{drop.kind}</span>{drop.rows ? <span className="ns-chip" data-testid="ns-map-rows">{t('ws.ns.map_rows', { n: drop.rows })}</span> : null}</div>
          {drop.source === 'pdf' ? <div className="ns-cite">{t('ws.ns.map_pdf')}</div> : null}
          {filled.length ? (
            <table className="ns-tbl"><thead><tr><th>{t('ws.ns.map_filled')}</th><th /></tr></thead><tbody>
              {filled.map((q, i) => <tr key={q.key} style={{ '--i': i } as CSSProperties} data-testid={'ns-map-' + q.key}><td>{t('ws.ns.q.' + q.key)}</td><td className="ns-cite">{drop.cites && drop.cites[q.key] ? drop.cites[q.key] : ''}</td></tr>)}
            </tbody></table>) : <div className="ns-cite">{t('ws.ns.map_none')}</div>}
          {drop.unmapped && drop.unmapped.length ? <div className="ns-cite" data-testid="ns-map-unmapped">{t('ws.ns.map_unmapped', { list: drop.unmapped.join(', ') })}</div> : null}
          {drop.project ? <div className="ns-cite">{t('ws.ns.map_base')}</div> : null}
          {(drop.warnings || []).slice(0, 5).map((w, i) => <div key={i} className="ns-warn">{t('ws.ns.warn_' + w.kind, { id: w.id || w.row || '', pred: '' })}</div>)}
          <div className="ns-cite">{t('ws.ns.map_missing', { n: (missingKeys(st) as string[]).filter(k => !(drop.partial && k in drop.partial)).length })}</div>
          <div><button type="button" className="btn primary" data-testid="ns-use" onClick={onUse}>{t('ws.ns.map_use')}</button></div>
        </section>) : null}
    </div>
  );
}

export function Thinking({ t, merging }: { t: TranslateFn; merging: boolean }) {
  const lines = ['ws.ns.think_1', ...(merging ? ['ws.ns.think_2'] : []), 'ws.ns.think_3'];
  return (
    <div className="ns-card ns-think" data-testid="ns-thinking" role="status" aria-live="polite">
      <h3>{t('ws.ns.think_t')}</h3>
      <ul>{lines.map(k => <li key={k}>{t(k)}</li>)}</ul>
    </div>
  );
}

function useTick(n: number): number {
  const [v, setV] = useState<number>(reduced() ? n : 0);
  useEffect(() => {
    if (reduced()) { setV(n); return undefined; }
    let raf = 0, t0 = 0;
    const step = (ts: number) => { t0 = t0 || ts; const p = Math.min(1, (ts - t0) / 500); setV(Math.round(n * p)); if (p < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [n]);
  return v;
}
const Tile = ({ t, k, n }: { t: TranslateFn; k: string; n: number }) => <div className="ns-tile" data-testid={'ns-c-' + k}><b>{useTick(n)}</b><span>{t('ws.ns.c_' + k)}</span></div>;

export function Review({ t, plan, keep, onKeep }: { t: TranslateFn; plan: unknown; keep: boolean; onKeep: (v: boolean) => void }) {
  const m = reviewModel(plan) as ReviewModelData;
  return (
    <div className="ns-card" data-testid="ns-review">
      <h3>{t('ws.ns.review_t')}</h3>
      <div className="ns-tiles">{['matched', 'added', 'kept', 'dropped'].map(k => <Tile key={k} t={t} k={k} n={m.counts[k]} />)}</div>
      <table className="ns-tbl"><thead><tr><th>{t('ws.ns.th_row')}</th><th>{t('ws.ns.th_status')}</th><th>{t('ws.ns.th_change')}</th></tr></thead><tbody>
        {m.rows.map((r, i) => <tr key={r.status + r.id} style={{ '--i': i } as CSSProperties}><td>{r.id}</td><td><span className={'ns-pill ' + r.status}>{t('ws.ns.st_' + r.status)}</span></td><td>{r.change.map(c => t(c.key, c.vals)).join(', ')}</td></tr>)}
      </tbody></table>
      {m.more ? <div className="ns-cite">{t('ws.ns.more_rows', { n: m.more })}</div> : null}
      <label className="ns-check"><input type="checkbox" checked={keep} data-testid="ns-keep" onChange={e => onKeep(e.target.checked)} />{t('ws.ns.keep_unmatched')}</label>
      {m.warnings.length ? <div><b>{t('ws.ns.assump')}</b><ul className="ns-list">{m.warnings.slice(0, 6).map((w, i) => <li key={i} className="ns-warn">{t(w.key, w.vals)}</li>)}</ul></div> : null}
      <p className="ns-cite">{t('ws.ns.review_nothing')}</p>
    </div>
  );
}

export function Result({ t, res, quality, onFix, error }: { t: TranslateFn; res: ResultData; quality: unknown; onFix: (key: string) => void; error?: string }) {
  if (!res.ok) {
    const probs = res.problems || [];
    return (
      <div className="ns-card" data-testid="ns-problems" role="alert">
        <h3>{t('ws.ns.problems_t')}</h3>
        <ul className="ns-list">{probs.slice(0, 8).map((p, i) => <li key={i}>{t('ws.ns.prob_' + p.kind, { id: p.id, pred: p.pred || '' })}</li>)}</ul>
        <div><button type="button" className="btn" onClick={() => onFix(probs[0]?.kind === 'bad_start' ? 'dates' : 'identity')}>{t('ws.ns.edit')}</button></div>
      </div>);
  }
  const acts = res.project!.activities;
  const bars = barModel(res.project, res.dates as never, res.crit as never) as { id: string; name: string; crit?: boolean; x: number; w: number }[];
  const card = dcmaCard(res.dcma) as { scored: number; passed: number; ratio: number; findings: { no: string | number; name: string }[]; na: unknown[] };
  const C = 2 * Math.PI * 34;
  const qual = quality as { dcma?: boolean } | null;
  return (
    <div className="ns-card" data-testid="ns-result">
      <h3>{t('ws.ns.result_t', { n: acts.length, date: res.finish })}</h3>
      <div className="ns-result">
        <div className="ns-bars" role="img" aria-label={t('ws.ns.bars', { n: bars.length, total: acts.length })} data-testid="ns-bars">
          {bars.map((b, i) => <div className="ns-bar" key={b.id}><span title={b.name}>{b.name}</span><span className="ns-track"><i className={b.crit ? 'crit' : ''} style={{ left: b.x + '%', width: b.w + '%', '--i': i } as CSSProperties} /></span></div>)}
        </div>
        <div className="ns-dcma" data-testid="ns-dcma-card">
          <b>{t('ws.ns.dcma_t')}</b>
          {qual && qual.dcma === false ? <div className="ns-cite">{t('ws.ns.dcma_off')}</div>
            : !card.scored ? <div className="ns-cite">{t('ws.ns.dcma_none')}</div> : (<>
              <svg className="ns-ring" viewBox="0 0 84 84" role="img" aria-label={t('ws.ns.dcma_ratio', { p: card.passed, n: card.scored })}>
                <circle className="tr" cx="42" cy="42" r="34" />
                <circle className="fg" cx="42" cy="42" r="34" strokeDasharray={C} strokeDashoffset={C * (1 - card.ratio)} style={{ '--ns-len': C } as CSSProperties} />
                <text x="42" y="46" textAnchor="middle">{card.passed} / {card.scored}</text>
              </svg>
              <ul className="ns-list">{card.findings.map(f => <li key={f.no} className="ns-warn">{f.no} {f.name}</li>)}</ul>
              {card.na.length ? <div className="ns-cite">{t('ws.ns.dcma_na', { n: card.na.length })}</div> : null}
            </>)}
        </div>
      </div>
      {res.warnings && res.warnings.length ? <ul className="ns-list">{res.warnings.slice(0, 5).map((w, i) => <li key={i} className="ns-warn">{t('ws.ns.warn_' + w.kind, { id: w.id || '', pred: w.pred || '' })}</li>)}</ul> : null}
      <p className="ns-cite">{t('ws.ns.accept_note')}</p>
      {error ? <div className="ns-err" role="alert" data-testid="ns-accept-err">{t('ws.ns.accept_failed', { why: error })}</div> : null}
    </div>
  );
}
