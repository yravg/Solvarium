import { useMemo, useState } from 'react';
import { computeSimpleKpis } from '../../analysis/reports/simpleBrief.ts';
import { isoAddDays } from '../../util/dates.ts';
import { moneyText } from '../../util/money.ts';
import { L } from './simpleLabels.ts';

export interface SimpleChecksTabProps {
  health: any[];
  onFocusActivities: (ids: string[], label: string) => void;
}

export interface SimpleDashTabProps {
  project: any;
  cpm: any;
  health: any[];
  startISO: string;
}

export interface SimpleTimelineTabProps {
  project: any;
  cpm: any;
  startISO: string;
}

export interface SimpleDataTabProps {
  project: any;
  cpm: any;
  startISO: string;
  onEditActivity: (id: string, field: string, value: number) => void;
}

export interface SimpleNewTabProps {
  onOpenKind: (kind: string) => void;
}

const fmtDay = (startISO: string, d: number | null | undefined): string => {
  if (d == null || !Number.isFinite(d)) return '—';
  try { return isoAddDays(startISO || '2026-06-15', Math.round(d)); } catch { return 'D' + d; }
};

export function SimpleChecksTab({ health, onFocusActivities }: SimpleChecksTabProps) {
  const scored = (health || []).filter((h) => h.no != null);
  const passCount = scored.filter((h) => h.status === 'pass').length;
  return (
    <div className="smw-scroll" data-screen="S05" data-testid="smw-checks-tab" data-feature="SMW26">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <b>{`${L.dcma14} (${passCount}/${scored.length || 14})`}</b>
        <span className="smw-pill acc">{L.dcmaTip}</span>
      </div>
      {scored.map((c) => {
        const ids: string[] = (c.ids || c.acts || c.items || []).map((x: any) => (typeof x === 'string' ? x : x.id)).filter(Boolean);
        const slug = String(c.id || c.name || '');
        const friendly = c.title || c.label || (L.dcmaSlugTitles as Record<string, string>)[slug] || (L.dcmaTitles as Record<number, string>)[c.no] || slug;
        return (
          <div key={c.no + '-' + slug} className="smw-card" data-testid={'smw-dcma-row-' + c.no} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: '9px 12px' }}>
            <div>
              <b data-testid={'smw-dcma-title-' + c.no}>{`#${c.no} ${friendly}`}</b>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>{c.detail || c.desc || String(c.limit || c.target || 'DCMA')}</div>
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <span className={'smw-pill ' + (c.status === 'pass' ? 'ok' : c.status === 'warn' ? 'warn' : 'bad')}>
                {`${c.value != null ? String(c.value) : (c.pct != null ? c.pct + '%' : '')} · ${String(c.status || 'info').toUpperCase()}`}
              </span>
              {ids.length > 0 ? (
                <button type="button" className="smw-btn sm" data-testid={'smw-dcma-focus-' + c.no} onClick={() => onFocusActivities(ids, friendly)}>
                  {`${ids.length} →`}
                </button>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SimpleDashTab({ project, cpm, health, startISO }: SimpleDashTabProps) {
  const k = useMemo(() => computeSimpleKpis(project, cpm, health, startISO), [project, cpm, health, startISO]);
  // MONEY-01: the one on-screen money notation (util/money.ts) - the project's currency code labels the amount.
  const cur = String((project && (project as any).currency) || '');
  const money = (v: any) => moneyText(v == null ? 0 : +v, cur);
  const acts: any[] = (project && project.activities) || [];
  const floatBuckets = useMemo(() => {
    let neg = 0, low = 0, med = 0, high = 0;
    for (const a of acts) {
      const tf = cpm && cpm.TF ? cpm.TF[a.id] : 0;
      if (tf < 0) neg++;
      else if (tf <= 10) low++;
      else if (tf <= 44) med++;
      else high++;
    }
    const mx = Math.max(1, neg, low, med, high);
    return [
      { lbl: '<0d', n: neg, pct: Math.round((neg / mx) * 85), over: true },
      { lbl: '0-10d', n: low, pct: Math.round((low / mx) * 85), over: false },
      { lbl: '11-44d', n: med, pct: Math.round((med / mx) * 85), over: false },
      { lbl: '>44d', n: high, pct: Math.round((high / mx) * 85), over: false },
    ];
  }, [acts, cpm]);
  const milestones = acts.filter((a) => a.milestone || (a.dur || 0) === 0);

  return (
    <div className="smw-scroll" data-screen="S05" data-testid="smw-dash-tab" data-feature="SMW27">
      <div className="smw-grid4">
        <div className="smw-card"><span className="smw-kpi-l">{L.fcstFinish}</span><span className="smw-kpi-v">{k.finishISO}</span><span>{`BL: ${k.blFinishISO}`}</span></div>
        <div className="smw-card"><span className="smw-kpi-l">{L.critRatio}</span><span className="smw-kpi-v">{`${Math.round((k.critical / Math.max(1, k.total)) * 100)}%`}</span><span>{`${k.critical} / ${k.total}`}</span></div>
        <div className="smw-card"><span className="smw-kpi-l">{L.spiCpi}</span><span className="smw-kpi-v">{`${k.spi ?? '—'} / ${k.cpi ?? '—'}`}</span><span>{`BAC ${money(k.bac)}`}</span></div>
        <div className="smw-card"><span className="smw-kpi-l">{L.dcmaOver}</span><span className="smw-kpi-v">{`${k.dcmaPass}/${k.dcmaTotal}`}</span><span>{`${k.overloads} ${L.overloads}`}</span></div>
      </div>

      <div className="smw-grid2">
        <div className="smw-card">
          <b>{L.tfDist}</b>
          <div className="smw-hist" style={{ height: 110 }}>
            {floatBuckets.map((b) => (
              <div key={b.lbl} className="smw-hist-col">
                <div className={'smw-hist-bar' + (b.over ? ' over' : '')} style={{ height: Math.max(6, b.pct) + '%' }} />
                <span className="smw-hist-lbl">{`${b.lbl} (${b.n})`}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="smw-card">
          <b>{`${L.keyMiles} (${milestones.length})`}</b>
          {milestones.slice(0, 8).map((m) => (
            <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
              <span><b>{m.id}</b> {m.name}</span>
              <span>{fmtDay(startISO, cpm && cpm.F ? cpm.F[m.id] : 0)}</span>
            </div>
          ))}
          {!milestones.length ? <span style={{ color: 'var(--muted)' }}>{L.noMiles}</span> : null}
        </div>
      </div>
    </div>
  );
}

export function SimpleTimelineTab({ project, cpm, startISO }: SimpleTimelineTabProps) {
  const acts: any[] = (project && project.activities) || [];
  const span = Math.max(10, (cpm && cpm.makespan) || 60);
  const phases = useMemo(() => {
    const map = new Map<string, { wbs: string; minS: number; maxF: number; count: number; pctSum: number; miles: Array<{ id: string; name: string; day: number }> }>();
    for (const a of acts) {
      const w: string = a.wbs || 'General';
      const s = cpm && cpm.S ? cpm.S[a.id] : 0;
      const f = cpm && cpm.F ? cpm.F[a.id] : 0;
      const cur: { wbs: string; minS: number; maxF: number; count: number; pctSum: number; miles: Array<{ id: string; name: string; day: number }> } = map.get(w) || { wbs: w, minS: s, maxF: f, count: 0, pctSum: 0, miles: [] };
      cur.minS = Math.min(cur.minS, s);
      cur.maxF = Math.max(cur.maxF, f);
      cur.count++;
      cur.pctSum += Number(a.pct || 0);
      if (a.milestone || (a.dur || 0) === 0) cur.miles.push({ id: a.id, name: a.name, day: f });
      map.set(w, cur);
    }
    return [...map.values()];
  }, [acts, cpm]);

  return (
    <div className="smw-scroll" data-screen="S05" data-testid="smw-timeline-tab" data-feature="SMW28">
      <b>{`${L.tlHead} (${phases.length})`}</b>
      {phases.map((p) => {
        const left = Math.round((p.minS / span) * 100);
        const width = Math.max(4, Math.round(((p.maxF - p.minS + 1) / span) * 100));
        const avgPct = Math.round(p.pctSum / Math.max(1, p.count));
        return (
          <div key={p.wbs} className="smw-card">
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <b>{p.wbs}</b>
              <span>{`${fmtDay(startISO, p.minS)} → ${fmtDay(startISO, p.maxF)} · ${p.count} · ${avgPct}%`}</span>
            </div>
            <div style={{ height: 18, background: 'var(--card)', borderRadius: 'var(--radius-s)', position: 'relative' }}>
              <div style={{ position: 'absolute', left: left + '%', width: Math.min(100 - left, width) + '%', top: 3, height: 12, background: 'var(--accent)', borderRadius: 3 }} />
            </div>
            {p.miles.length > 0 ? (
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
                {p.miles.map((m) => `${m.id} ${m.name} (${fmtDay(startISO, m.day)})`).join(' · ')}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function SimpleDataTab({ project, cpm, startISO, onEditActivity }: SimpleDataTabProps) {
  const [sub, setSub] = useState<'acts' | 'links' | 'res' | 'cals'>('acts');
  const [q, setQ] = useState('');
  const acts: any[] = (project && project.activities) || [];
  const res: any[] = (project && project.resources) || [];
  const cals = Object.entries((project && project.calendars) || {}) as Array<[string, any]>;
  const links = useMemo(() => {
    const out: Array<{ pred: string; succ: string; type: string; lag: number }> = [];
    for (const a of acts) for (const p of (a.preds || [])) out.push({ pred: p.id, succ: a.id, type: p.type || 'FS', lag: p.lag || 0 });
    return out;
  }, [acts]);
  const ql = q.trim().toLowerCase();

  return (
    <div className="smw-view" data-screen="S05" data-testid="smw-data-tab" data-feature="SMW29">
      <div className="smw-bar">
        <button type="button" className={'smw-btn sm' + (sub === 'acts' ? ' on' : '')} onClick={() => setSub('acts')}>{`${L.dataActs} (${acts.length})`}</button>
        <button type="button" className={'smw-btn sm' + (sub === 'links' ? ' on' : '')} onClick={() => setSub('links')}>{`${L.dataLinks} (${links.length})`}</button>
        <button type="button" className={'smw-btn sm' + (sub === 'res' ? ' on' : '')} onClick={() => setSub('res')}>{`${L.dataRes} (${res.length})`}</button>
        <button type="button" className={'smw-btn sm' + (sub === 'cals' ? ' on' : '')} onClick={() => setSub('cals')}>{`${L.dataCals} (${cals.length})`}</button>
        <input className="smw-input" style={{ marginLeft: 'auto', width: 180 }} aria-label={L.filterDataAria} placeholder={L.filterDataPh} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="smw-scroll" style={{ padding: 0 }}>
        {sub === 'acts' ? (
          <table className="smw-tbl">
            <thead><tr><th>{L.colId}</th><th>{L.colName}</th><th>{L.colWbs}</th><th>{L.colDurEdit}</th><th>{L.colPctEdit}</th><th>{L.colStart}</th><th>{L.colFinish}</th><th>{L.colTf}</th></tr></thead>
            <tbody>
              {acts.filter((a) => !ql || `${a.id} ${a.name} ${a.wbs || ''}`.toLowerCase().includes(ql)).map((a) => (
                <tr key={a.id}>
                  <td>{a.id}</td>
                  <td>{a.name}</td>
                  <td>{a.wbs || '—'}</td>
                  <td><input className="smw-cell-in" style={{ width: 52 }} type="number" min="0" defaultValue={a.dur || 0} onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v !== a.dur) onEditActivity(a.id, 'dur', v); }} /></td>
                  <td><input className="smw-cell-in" style={{ width: 52 }} type="number" min="0" max="100" defaultValue={a.pct || 0} onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && v !== (a.pct || 0)) onEditActivity(a.id, 'pct', v); }} /></td>
                  <td>{fmtDay(startISO, cpm && cpm.S ? cpm.S[a.id] : 0)}</td>
                  <td>{fmtDay(startISO, cpm && cpm.F ? cpm.F[a.id] : 0)}</td>
                  <td>{`${cpm && cpm.TF ? cpm.TF[a.id] : 0}d`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {sub === 'links' ? (
          <table className="smw-tbl">
            <thead><tr><th>{L.colPred}</th><th>{L.colSucc}</th><th>{L.colType}</th><th>{L.colLag}</th></tr></thead>
            <tbody>{links.map((l, i) => <tr key={i}><td>{l.pred}</td><td>{l.succ}</td><td>{l.type}</td><td>{l.lag}</td></tr>)}</tbody>
          </table>
        ) : null}
        {sub === 'res' ? (
          <table className="smw-tbl">
            <thead><tr><th>{L.colId}</th><th>{L.colName}</th><th>{L.colMaxU}</th><th>{L.colRate}</th></tr></thead>
            <tbody>{res.map((r) => <tr key={r.id}><td>{r.id}</td><td>{r.name}</td><td>{r.cap ?? r.limit ?? 1}</td><td>{r.rate || 0}</td></tr>)}</tbody>
          </table>
        ) : null}
        {sub === 'cals' ? (
          <table className="smw-tbl">
            <thead><tr><th>{L.colCalId}</th><th>{L.colWdWk}</th></tr></thead>
            <tbody>{cals.map(([k, c]) => <tr key={k}><td>{k}</td><td>{`${Array.isArray(c.week) ? c.week.filter(Boolean).length : 5}d`}</td></tr>)}</tbody>
          </table>
        ) : null}
      </div>
    </div>
  );
}

export function SimpleNewTab({ onOpenKind }: SimpleNewTabProps) {
  return (
    <div className="smw-scroll" data-screen="S05" data-testid="smw-newtab" data-feature="SMW25">
      <b>{L.newTabHead}</b>
      <div className="smw-grid3">
        {L.newTabItems.map(([k, title, desc]) => (
          <button key={k} type="button" className="smw-pop-item" data-testid={'smw-open-tab-' + k} onClick={() => onOpenKind(k)}>
            <b>{title}</b>
            <small>{desc}</small>
          </button>
        ))}
      </div>
    </div>
  );
}
