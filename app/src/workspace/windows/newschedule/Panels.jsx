// F190 New schedule: the non-question screens: summary, drop-in (zone, reading, mapping preview), thinking, merge review, result.
import React from 'react';
import { QUESTIONS } from '../../../analysis/newschedule/questions.js';
import { sourceBadge, reviewModel, dcmaCard, barModel, missingKeys } from '../../logic/newScheduleUi.js';

export const Badge = ({ t, source }) => { const b = sourceBadge(source); return <span className={'ns-chip src-' + b} data-testid={'ns-src-' + b}>{t('ws.ns.src_' + b)}</span>; };
const reduced = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const fmt = (k, v, t) => {
  if (v == null) return '';
  if (k === 'identity') return v.name + (v.code ? ' (' + v.code + ')' : '') + (v.pack && v.pack !== 'none' ? ', ' + v.pack : '');
  if (k === 'dates') return [v.start, v.dataDate, v.target].filter(Boolean).join(' / ');
  if (k === 'week') return v.workdays + ' d, ' + v.hoursPerDay + ' h';
  if (k === 'holidays') return v.holidays.length + ' + ' + v.extra.length;
  if (k === 'units') return v.currency + ' ' + v.dateFormat;
  if (k === 'structure') return v.levels + ' / ' + v.prefix + v.step;
  if (k === 'resources') return String(v.resources.length);
  if (k === 'materials') return String(v.materials.length);
  if (k === 'contract') return (v.form || '-') + ', ' + v.milestones.length;
  if (k === 'quality') return 'DCMA ' + (v.dcma ? 'on' : 'off') + ', >' + v.highFloat + ' d';
  if (k === 'scope') return (v.scope || '-') + (v.km ? ', ' + v.km + ' km' : '');
  return t ? JSON.stringify(v) : '';
};

export function Summary({ t, rows, onEdit }) {
  return (
    <div className="ns-card" data-testid="ns-summary">
      <div className="ns-eyebrow">{t('ws.ns.summary')}</div>
      <h3>{t('ws.ns.summary_t')}</h3>
      <p className="ns-what"><b>{t('ws.ns.what')}</b>{t('ws.ns.summary_what')}</p>
      <table className="ns-tbl"><tbody>
        {rows.map((r, i) => (
          <tr key={r.key} style={{ '--i': i }} data-testid={'ns-sum-' + r.key}>
            <td>{t('ws.ns.q.' + r.key)}</td><td>{fmt(r.key, r.value, t)}{r.cite ? <div className="ns-cite">{t('ws.ns.cite', { cite: r.cite })}</div> : null}</td>
            <td><Badge t={t} source={r.source} /></td>
            <td><button type="button" className="btn" onClick={() => onEdit(r.key)}>{t('ws.ns.edit')}</button></td>
          </tr>))}
      </tbody></table>
    </div>
  );
}

export function DropIn({ t, drop, busy, error, st, onFile, onUse }) {
  const [over, setOver] = React.useState(false), input = React.useRef(null);
  const take = (f) => { if (f) onFile(f); };
  const ok = drop && drop.ok;
  const filled = ok ? QUESTIONS.filter(q => drop.partial && q.key in drop.partial) : [];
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
      {ok ? (
        <section data-testid="ns-map" aria-label={t('ws.ns.map_t', { name: drop.name })} style={{ display: 'grid', gap: 8 }}>
          <b>{t('ws.ns.map_t', { name: drop.name })}</b>
          <div className="ns-chips"><span className="ns-chip src-file">{drop.kind}</span>{drop.rows ? <span className="ns-chip" data-testid="ns-map-rows">{t('ws.ns.map_rows', { n: drop.rows })}</span> : null}</div>
          {drop.source === 'pdf' ? <div className="ns-cite">{t('ws.ns.map_pdf')}</div> : null}
          {filled.length ? (
            <table className="ns-tbl"><thead><tr><th>{t('ws.ns.map_filled')}</th><th /></tr></thead><tbody>
              {filled.map((q, i) => <tr key={q.key} style={{ '--i': i }} data-testid={'ns-map-' + q.key}><td>{t('ws.ns.q.' + q.key)}</td><td className="ns-cite">{drop.cites && drop.cites[q.key] ? drop.cites[q.key] : ''}</td></tr>)}
            </tbody></table>) : <div className="ns-cite">{t('ws.ns.map_none')}</div>}
          {drop.unmapped && drop.unmapped.length ? <div className="ns-cite" data-testid="ns-map-unmapped">{t('ws.ns.map_unmapped', { list: drop.unmapped.join(', ') })}</div> : null}
          {drop.project ? <div className="ns-cite">{t('ws.ns.map_base')}</div> : null}
          {(drop.warnings || []).slice(0, 5).map((w, i) => <div key={i} className="ns-warn">{t('ws.ns.warn_' + w.kind, { id: w.id || w.row || '', pred: '' })}</div>)}
          <div className="ns-cite">{t('ws.ns.map_missing', { n: missingKeys(st).filter(k => !(drop.partial && k in drop.partial)).length })}</div>
          <div><button type="button" className="btn primary" data-testid="ns-use" onClick={onUse}>{t('ws.ns.map_use')}</button></div>
        </section>) : null}
    </div>
  );
}

export function Thinking({ t, merging }) {
  const lines = ['ws.ns.think_1', ...(merging ? ['ws.ns.think_2'] : []), 'ws.ns.think_3'];
  return (
    <div className="ns-card ns-think" data-testid="ns-thinking" role="status" aria-live="polite">
      <h3>{t('ws.ns.think_t')}</h3>
      <ul>{lines.map(k => <li key={k}>{t(k)}</li>)}</ul>
    </div>
  );
}

function useTick(n) {
  const [v, setV] = React.useState(reduced() ? n : 0);
  React.useEffect(() => {
    if (reduced()) { setV(n); return undefined; }
    let raf, t0;
    const step = (ts) => { t0 = t0 || ts; const p = Math.min(1, (ts - t0) / 500); setV(Math.round(n * p)); if (p < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [n]);
  return v;
}
const Tile = ({ t, k, n }) => <div className="ns-tile" data-testid={'ns-c-' + k}><b>{useTick(n)}</b><span>{t('ws.ns.c_' + k)}</span></div>;

export function Review({ t, plan, keep, onKeep }) {
  const m = reviewModel(plan);
  return (
    <div className="ns-card" data-testid="ns-review">
      <h3>{t('ws.ns.review_t')}</h3>
      <div className="ns-tiles">{['matched', 'added', 'kept', 'dropped'].map(k => <Tile key={k} t={t} k={k} n={m.counts[k]} />)}</div>
      <table className="ns-tbl"><thead><tr><th>{t('ws.ns.th_row')}</th><th>{t('ws.ns.th_status')}</th><th>{t('ws.ns.th_change')}</th></tr></thead><tbody>
        {m.rows.map((r, i) => <tr key={r.status + r.id} style={{ '--i': i }}><td>{r.id}</td><td><span className={'ns-pill ' + r.status}>{t('ws.ns.st_' + r.status)}</span></td><td>{r.change.map(c => t(c.key, c.vals)).join(', ')}</td></tr>)}
      </tbody></table>
      {m.more ? <div className="ns-cite">{t('ws.ns.more_rows', { n: m.more })}</div> : null}
      <label className="ns-check"><input type="checkbox" checked={keep} data-testid="ns-keep" onChange={e => onKeep(e.target.checked)} />{t('ws.ns.keep_unmatched')}</label>
      {m.warnings.length ? <div><b>{t('ws.ns.assump')}</b><ul className="ns-list">{m.warnings.slice(0, 6).map((w, i) => <li key={i} className="ns-warn">{t(w.key, w.vals)}</li>)}</ul></div> : null}
      <p className="ns-cite">{t('ws.ns.review_nothing')}</p>
    </div>
  );
}

export function Result({ t, res, quality, onFix, error }) {
  if (!res.ok) {
    return (
      <div className="ns-card" data-testid="ns-problems" role="alert">
        <h3>{t('ws.ns.problems_t')}</h3>
        <ul className="ns-list">{res.problems.slice(0, 8).map((p, i) => <li key={i}>{t('ws.ns.prob_' + p.kind, { id: p.id, pred: p.pred || '' })}</li>)}</ul>
        <div><button type="button" className="btn" onClick={() => onFix(res.problems[0].kind === 'bad_start' ? 'dates' : 'identity')}>{t('ws.ns.edit')}</button></div>
      </div>);
  }
  const acts = res.project.activities, bars = barModel(res.project, res.dates, res.crit), card = dcmaCard(res.dcma), C = 2 * Math.PI * 34;
  return (
    <div className="ns-card" data-testid="ns-result">
      <h3>{t('ws.ns.result_t', { n: acts.length, date: res.finish })}</h3>
      <div className="ns-result">
        <div className="ns-bars" role="img" aria-label={t('ws.ns.bars', { n: bars.length, total: acts.length })} data-testid="ns-bars">
          {bars.map((b, i) => <div className="ns-bar" key={b.id}><span title={b.name}>{b.name}</span><span className="ns-track"><i className={b.crit ? 'crit' : ''} style={{ left: b.x + '%', width: b.w + '%', '--i': i }} /></span></div>)}
        </div>
        <div className="ns-dcma" data-testid="ns-dcma-card">
          <b>{t('ws.ns.dcma_t')}</b>
          {quality && quality.dcma === false ? <div className="ns-cite">{t('ws.ns.dcma_off')}</div>
            : !card.scored ? <div className="ns-cite">{t('ws.ns.dcma_none')}</div> : (<>
              <svg className="ns-ring" viewBox="0 0 84 84" role="img" aria-label={t('ws.ns.dcma_ratio', { p: card.passed, n: card.scored })}>
                <circle className="tr" cx="42" cy="42" r="34" />
                <circle className="fg" cx="42" cy="42" r="34" strokeDasharray={C} strokeDashoffset={C * (1 - card.ratio)} style={{ '--ns-len': C }} />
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
