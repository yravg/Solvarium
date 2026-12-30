import { useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import './quality.css';
import { scheduleOf } from '../../../analysis/quality/schedule.ts';
import { negativeFloatGroups, constraintFloat } from '../../../analysis/quality/floatDiag.ts';
import { tr } from '../../../i18n/index.js';
import { keyActivate } from '../../../util/keyActivate.ts';
import FloatPathsPanel from '../FloatPathsPanel.tsx';
import type { ProjectLikeForFloatPaths, CpmLikeForFloatPaths } from '../floatPathsEngine.ts';

interface NegFloatRow {
  id: string;
  name: string;
  wbs: string;
  tfWd: number | null;
}

interface NegFloatGroup {
  key: string;
  lbl: string;
  n: number;
  ids: string[];
  rows: NegFloatRow[];
}

interface ConstraintFloatRow {
  id: string;
  name: string;
  types: string;
  tfWd: number | null;
  relaxedWd: number | null;
  gainWd: number | null;
}

interface FloatDiagModel {
  neg: { total: number; groups: NegFloatGroup[] };
  cf: { total: number; rows: ConstraintFloatRow[]; capped?: boolean; cap?: number };
}

export interface FloatDiagnosticsProps {
  ctx: {
    project?: ProjectLikeForFloatPaths | null;
    cpm?: CpmLikeForFloatPaths | null;
    showInGantt?: (ids: string[], label: string) => void;
  };
}

// PRD US-DG02 on the Quality screen: negative float grouped by magnitude (click a group for its activities) and every hard
// constraint with its TF and the TF with that constraint relaxed. Both read the same CPM the DCMA table scores.
const NCOLS = '56px minmax(0, 1fr) 70px 54px';
const CCOLS = '56px minmax(0, 1fr) 44px 44px 54px';
const sgn = (v: number | null | undefined): string => (v == null ? '—' : v > 0 ? '+' + v : String(v).replace('-', '−'));

export default function FloatDiagnostics({ ctx }: FloatDiagnosticsProps): ReactElement | null {
  const [grp, setGrp] = useState<string | null>(null);
  const m = useMemo<FloatDiagModel | null>(() => {
    if (!ctx.project || !ctx.cpm) return null;
    try { const s = scheduleOf(ctx.project, ctx.cpm); return { neg: negativeFloatGroups(s), cf: constraintFloat(s) }; } catch { return null; }
  }, [ctx.project, ctx.cpm]);
  if (!m) return null;
  const { neg, cf } = m;
  const open = neg.groups.find(g => g.key === grp);
  const gantt = (ids: string[], label: string): void => { if (ids.length && ctx.showInGantt) ctx.showInGantt(ids, label); };
  return (
    <>
      <div className="panel" data-testid="negfloat-panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div className="ph"><span className="lbl">{tr('quality.negfloat')}</span><span className="cap">{tr('quality.negfloat_cap', { n: neg.total })}</span></div>
        {neg.total ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, padding: '8px 14px' }}>
            {neg.groups.map(g => (
              <button key={g.key} type="button" data-testid={'negfloat-group-' + g.key} className={'card' + (g.n ? ' click' : '')} disabled={!g.n} onClick={() => setGrp(grp === g.key ? null : g.key)}
                style={{ display: 'flex', flexDirection: 'column', gap: 1, textAlign: 'left', fontFamily: 'inherit', fontSize: 'inherit', borderColor: grp === g.key ? 'var(--bad-ink)' : undefined }}>
                <span className="lbl">{g.lbl}</span><b style={{ fontSize: 16, color: g.n ? 'var(--bad-ink)' : 'var(--muted)' }}>{g.n}</b>
              </button>
            ))}
          </div>
        ) : <div data-testid="negfloat-none" style={{ padding: '8px 14px', fontSize: 11.5, color: 'var(--ok-ink)' }}>{tr('quality.negfloat_none')}</div>}
        {open ? (
          <div data-testid="negfloat-list" style={{ borderTop: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 14px' }}><span className="lbl">{tr('quality.negfloat_list', { lbl: open.lbl, n: open.n })}</span><div style={{ flexGrow: 1 }} />
              <button type="button" className="btn ghost sm" data-testid="negfloat-gantt" onClick={() => gantt(open.ids, tr('quality.negfloat') + ' ' + open.lbl)}>{tr('forensics.show_in_gantt')}</button></div>
            <div className="tr h" style={{ gridTemplateColumns: NCOLS, padding: '0 14px' }}><span>ID</span><span>{tr('quality.name')}</span><span>WBS</span><span className="n">TF</span></div>
            <div style={{ maxHeight: 200, overflow: 'auto' }}>
              {open.rows.map(r => (
                <div key={r.id} className="tr click" data-testid="negfloat-row" onClick={() => gantt([r.id], r.id)} style={{ gridTemplateColumns: NCOLS, padding: '0 14px' }} role="button" tabIndex={0} onKeyDown={keyActivate(() => gantt([r.id], r.id))}>
                  <span className="m">{r.id}</span><span>{r.name}</span><span className="m" style={{ color: 'var(--muted)' }}>{r.wbs}</span><span className="n" style={{ color: 'var(--bad-ink)' }}>{sgn(r.tfWd)}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div className="panel" data-testid="constraint-float-panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div className="ph"><span className="lbl">{tr('quality.cf_title')}</span><span className="cap">{tr('quality.cf_cap', { n: cf.total })}</span></div>
        {cf.total ? <>
          <div className="tr h" style={{ gridTemplateColumns: CCOLS, padding: '0 14px' }}><span>ID</span><span>{tr('quality.p6_constraint')}</span><span className="n">TF</span><span className="n" title={tr('quality.cf_relaxed')}>TF*</span><span className="n">Δ</span></div>
          <div style={{ maxHeight: 220, overflow: 'auto' }}>
            {cf.rows.map(r => (
              <div key={r.id} className="tr click" data-testid="constraint-float-row" onClick={() => gantt([r.id], r.id)} title={r.name} style={{ gridTemplateColumns: CCOLS, padding: '0 14px' }} role="button" tabIndex={0} onKeyDown={keyActivate(() => gantt([r.id], r.id))}>
                <span className="m">{r.id}</span><span className="m" style={{ color: 'var(--muted)' }}>{r.types}</span>
                <span className="n" style={r.tfWd != null && r.tfWd < 0 ? { color: 'var(--bad-ink)' } : undefined}>{sgn(r.tfWd)}</span><span className="n">{sgn(r.relaxedWd)}</span><span className="n" style={{ color: 'var(--ok-ink)' }}>{sgn(r.gainWd)}</span>
              </div>
            ))}
          </div>
          <div data-testid="constraint-float-note" style={{ padding: '7px 14px 10px', borderTop: '1px solid var(--line)', fontSize: 11, lineHeight: 1.45, color: 'var(--muted)' }}>
            TF* = {tr('quality.cf_relaxed')}{cf.capped ? ' · ' + tr('quality.cf_capped', { cap: cf.cap, n: cf.total }) : ''}</div>
        </> : <div style={{ padding: '8px 14px', fontSize: 11.5, color: 'var(--ok-ink)' }}>{tr('quality.cf_none')}</div>}
      </div>

      <FloatPathsPanel
        project={ctx.project ?? null}
        cpm={ctx.cpm ?? null}
        onHighlightPath={(ids, pathNo) => { if (ids.length) gantt(ids, pathNo ? 'Path ' + pathNo : 'Float Path'); }}
        onSelectActivity={(aid) => gantt([aid], aid)}
      />
    </>
  );
}
