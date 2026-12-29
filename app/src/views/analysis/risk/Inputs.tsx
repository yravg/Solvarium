import React, { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ChangeEvent, Dispatch, SetStateAction } from 'react';
import { RiskStyle, riskState, riskCaption, modelStore, inputsKey, matrixProblem, branchProblem, currentResult, templateInputs, download, fmtFinish, pctS, saveInputs, saveRiskModel } from './common.tsx';
import type { RiskContext, RiskStateData } from './common.tsx';
import { checkOmlp, DISTS, pct } from '../../../analysis/risk/sample.ts';
import { TEMPLATES, applyTemplate, coverage } from '../../../analysis/risk/uncertainty.ts';
import { tr } from '../../../i18n/index.js';
import { FilterChips, Fold, Section, Select, StatusPill, Table, Th } from '../../../design/ui';
import { spearman, checkMatrix } from '../../../analysis/risk/correlate.ts';
import { uncertaintyToWorkbook, readUncertaintyWorkbook } from '../../../io/xlsxGantt.js';
import { XLSX_MIME } from '../../../analysis/quality/xlsx.ts';
import AcumenRun from './AcumenRun.tsx';

export interface ImportReviewRow {
  row: number;
  id: string;
  name?: string;
  o: number;
  ml: number;
  p: number;
  dist: string;
  basis?: string;
}

export interface ImportSkippedRow {
  row: number;
  id: string;
  reason: string;
  detail?: string;
}

export interface ImportReviewState {
  name: string;
  rows: ImportReviewRow[];
  skipped: ImportSkippedRow[];
}

export interface ParsedCsvRow {
  id: string;
  o: number;
  ml: number;
  p: number;
  basis: string;
  dist: string;
}

// Excel import review (F25): parsed rows that will be applied and the rows skipped with their reason.
// Nothing reaches the ranges until Apply; Apply saves to the open version like Save does.
const SKIP_KEY: Record<string, string> = { unknown: 'risk.skip_unknown', complete: 'risk.skip_complete', numbers: 'risk.skip_numbers', duplicate: 'risk.skip_duplicate' };
export function ImportReview({ review, onApply, onCancel }: { review: ImportReviewState; onApply: () => void; onCancel: () => void }) {
  const G: CSSProperties = { display: 'grid', gridTemplateColumns: '44px 70px minmax(0, 1fr) 50px 50px 50px 70px', alignItems: 'center', gap: 6, padding: '0 14px', fontSize: 11, minHeight: 22 };
  return <div className="panel" style={{ marginTop: 8, overflow: 'hidden' }} data-testid="risk-import-review">
    <div className="hd"><span className="lbl">{tr('risk.import_review')}</span><span className="cap">{tr('risk.import_review_cap', { file: review.name, n: review.rows.length, k: review.skipped.length })}</span><div style={{ flexGrow: 1 }} />
      <button type="button" className="btn cream sm" onClick={onCancel}>{tr('risk.import_cancel')}</button>
      <button type="button" className="btn ink sm" data-testid="risk-import-apply" disabled={!review.rows.length} onClick={onApply}>{tr('risk.import_apply', { n: review.rows.length })}</button></div>
    <div style={{ maxHeight: 220, overflow: 'auto' }}>
      <div className="th" style={G}><span className="lbl">{tr('risk.row')}</span><span className="lbl">ID</span><span className="lbl">{tr('risk.activity')}</span><span className="lbl">O</span><span className="lbl">ML</span><span className="lbl">P</span><span className="lbl">{tr('risk.dist')}</span></div>
      {review.rows.map(r => <div key={'r' + r.row} style={{ ...G, borderBottom: '1px solid var(--line)' }}><span className="mono">{r.row}</span><span className="mono">{r.id}</span><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</span><span className="mono">{r.o}</span><span className="mono">{r.ml}</span><span className="mono">{r.p}</span><span className="mono">{(DISTS as Record<string, string>)[r.dist] || r.dist}</span></div>)}
      {review.skipped.map(r => <div key={'s' + r.row} data-testid="risk-import-skip" style={{ ...G, gridTemplateColumns: '44px 70px minmax(0, 1fr)', borderBottom: '1px solid var(--line)', background: 'var(--card)' }}><span className="mono">{r.row}</span><span className="mono">{r.id}</span><span style={{ color: 'var(--warn-ink)' }}>{r.reason === 'range' ? r.detail : tr(SKIP_KEY[r.reason] || 'risk.skip_numbers')}</span></div>)}
    </div>
  </div>;
}

// Risk · uncertainty inputs (F25) with correlation groups and conditional branches (F31).
// Edits stay in a draft until Save; any O/ML/P error names the activity and blocks saving.
const live = (P: Record<string, any> | null | undefined): Array<Record<string, any>> => (P ? (P.activities as Array<Record<string, any>>).filter(a => a.status !== 'Complete' && a.kind !== 'LOE' && !(a.dur === 0 && !a.remain)) : []);
const mlOf = (a: Record<string, any>): number => (a.status === 'Active' ? (a.remain ?? a.dur) : a.dur);

export function parseCsv(text: string): ParsedCsvRow[] {
  const rows = String(text).replace(/\r/g, '').split('\n').filter(l => l.trim() && !l.startsWith('#'));
  const head = (rows.shift() || '').split(',').map(h => h.trim().toLowerCase());
  const col = (k: string): number => head.indexOf(k);
  return rows.map(l => {
    const c = l.split(',');
    return { id: (c[col('activity_id')] || '').trim(), o: +c[col('o')], ml: +c[col('ml')], p: +c[col('p')], basis: (c[col('basis')] || '').trim(), dist: (c[col('dist')] || 'tri').trim() || 'tri' };
  }).filter(r => r.id);
}

const GRID_COLS: Array<number | null> = [58, null, 54, 66, 66, 66, 112, 104, 34];
const DIST_OPTIONS = Object.entries(DISTS as Record<string, string>).map(([value, label]) => ({ value, label }));
function Grid({ ctx, draft, setDraft, errors }: { ctx: RiskContext; draft: Record<string, Record<string, any>>; setDraft: Dispatch<SetStateAction<Record<string, Record<string, any>>>>; errors: Record<string, string> }) {
  const acts = live(ctx.project);
  const set = (id: string, k: string, v: string): void => setDraft(d => ({ ...d, [id]: { ...(d[id] || { dist: 'tri', basis: 'analyst' }), [k]: k === 'dist' || k === 'basis' ? v : v === '' ? undefined : +v } }));
  const clear = (id: string): void => setDraft(d => { const n = { ...d }; delete n[id]; return n; });
  const n = Object.keys(errors).length;
  return (
    <Section testid="risk-input-grid" title={tr('risk.duration_uncertainty')} meta={tr('risk.remaining_working_days_o_ml_p')} actions={n ? <StatusPill tone="bad" testid="risk-input-errors">{tr('risk.error_save_blocked', { length: n, v1: n > 1 ? 's' : '' })}</StatusPill> : null}>
      <Table label={tr('ws.rk.grid_label')} sheet className="rk-table" style={{ minWidth: 560 }}>
        <colgroup>{GRID_COLS.map((w, i) => <col key={i} style={w ? { width: w } : undefined} />)}</colgroup>
        <thead><tr><Th>ID</Th><Th>{tr('risk.activity')}</Th><Th num>{tr('risk.dur')}</Th><Th num>O</Th><Th num>ML</Th><Th num>P</Th><Th>{tr('risk.dist')}</Th><Th>{tr('risk.basis')}</Th><Th><span className="sr-only">{tr('risk.leave_deterministic')}</span></Th></tr></thead>
        <tbody>{acts.map(a => {
          const r = draft[a.id], e = errors[a.id];
          return <React.Fragment key={a.id}>
            <tr className={ctx.an.risk && ctx.an.risk.focus === a.id ? 'focus' : undefined}>
              <td className="t"><b style={{ fontWeight: 600 }}>{a.id}</b></td><td className="t" title={a.name}>{a.name}</td><td className="t num" style={{ color: 'var(--muted)' }}>{mlOf(a)}</td>
              {['o', 'ml', 'p'].map(k => <td key={k}><input aria-label={`${a.id} ${k.toUpperCase()}`} className={'rk-ci' + (e && ((k === 'o' && /O \(/.test(e)) || (k === 'ml' && /ML \(/.test(e)) || /numbers/.test(e)) ? ' err' : '')} value={r && r[k] != null && isFinite(r[k]) ? r[k] : ''} placeholder={r ? '' : '—'} onChange={ev => set(a.id, k, ev.target.value)} /></td>)}
              <td><Select quiet aria-label={`${a.id} distribution`} value={(r && r.dist) || 'tri'} disabled={!r} onChange={(ev: ChangeEvent<HTMLSelectElement>) => set(a.id, 'dist', ev.target.value)} options={DIST_OPTIONS} /></td>
              <td><input className="rk-ci l" aria-label={`${a.id} basis`} value={(r && r.basis) || ''} disabled={!r} onChange={ev => set(a.id, 'basis', ev.target.value)} /></td>
              <td style={{ textAlign: 'center' }}>{r ? <button type="button" className="rk-ico" aria-label={tr('ws.rk.remove_row', { id: a.id })} title={tr('risk.leave_deterministic')} onClick={() => clear(a.id)}>×</button> : <span className="cap" title={tr('risk.unmodelled_deterministic')}>{tr('risk.det')}</span>}</td>
            </tr>
            {e ? <tr className="err"><td colSpan={9}>{e}</td></tr> : null}
          </React.Fragment>;
        })}</tbody>
      </Table>
      {acts.length ? null : <div className="cap" style={{ padding: '10px 12px' }}>{ctx.isDemo ? tr('risk.demo_view_the_riverside_inputs_are') : tr('risk.open_a_schedule_to_enter_o_ml_p')}</div>}
    </Section>
  );
}

function Templates({ ctx, draft, setDraft }: { ctx: RiskContext; draft: Record<string, Record<string, any>>; setDraft: Dispatch<SetStateAction<Record<string, Record<string, any>>>> }) {
  const acts = live(ctx.project);
  const wbs = [...new Set(acts.map(a => a.wbs || tr('risk.all_activities')))];
  const [t, setT] = useState({ wbs: 'all', tpl: 'custom', lo: 90, hi: 140 });
  const [proposal, setProposal] = useState<Record<string, Record<string, any>> | null>(null);
  const [over, setOver] = useState(false);
  // single-step Undo: offered only while the draft is still exactly what the last Accept produced
  const [undo, setUndo] = useState<{ prev: Record<string, Record<string, any>>; after: Record<string, Record<string, any>>; n: number } | null>(null);
  const accept = (): void => { const { next, applied } = applyTemplate(draft, proposal, over); setUndo({ prev: draft, after: next, n: applied.length }); setDraft(next); setProposal(null); };
  const pick = (id: string): void => { const x = (TEMPLATES as Array<{ id: string; lo: number; hi: number }>).find(y => y.id === id); if (!x) return; setT({ ...t, tpl: id, lo: Math.round(x.lo * 100), hi: Math.round(x.hi * 100) }); setProposal(null); };
  const propose = (): void => {
    const p = templateInputs(ctx.project, t.lo / 100, t.hi / 100, 1, ((a: Record<string, any>) => t.wbs === 'all' || (a.wbs || 'All activities') === t.wbs) as any) as Record<string, Record<string, any>>;
    for (const k of Object.keys(p)) p[k].basis = `template ${t.lo}/100/${t.hi}`;
    setProposal(p);
  };
  const rows = proposal ? Object.entries(proposal) : [];
  return (
    <Fold testid="risk-templates" title={tr('risk.templates_by_activity_type')} meta={tr('risk.applied_as_proposals')}>
      <FilterChips testid="risk-template-list" label={tr('risk.templates_by_activity_type')} selected={[t.tpl]} onToggle={pick} items={(TEMPLATES as Array<{ id: string; lo: number; hi: number }>).map(x => ({ value: x.id, label: tr('risk.tpl_' + x.id) + (x.id === 'custom' ? '' : ` ${Math.round(x.lo * 100)}/100/${Math.round(x.hi * 100)}`) }))} />
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 8, flexWrap: 'wrap', fontSize: 11, color: 'var(--muted)' }}>
        <span style={{ flex: '0 1 150px', minWidth: 110 }}><Select aria-label={tr('risk.template_wbs')} value={t.wbs} onChange={(e: ChangeEvent<HTMLSelectElement>) => { setT({ ...t, wbs: e.target.value }); setProposal(null); }}><option value="all">{tr('risk.all_live_activities')}</option>{wbs.map(w => <option key={w} value={w}>{w}</option>)}</Select></span>
        <span className="mono">O <input className="cell mono" style={{ width: 44, textAlign: 'right' }} aria-label={tr('risk.template_o')} value={t.lo} onChange={e => setT({ ...t, tpl: 'custom', lo: +e.target.value || 0 })} /> %</span>
        <span className="mono">P <input className="cell mono" style={{ width: 44, textAlign: 'right' }} aria-label={tr('risk.template_p')} value={t.hi} onChange={e => setT({ ...t, tpl: 'custom', hi: +e.target.value || 0 })} /> %</span>
        <span className="rk-grow" />
        <button type="button" className="btn cream sm" onClick={propose} disabled={!ctx.project}>{tr('risk.propose')}</button>
      </div>
      {proposal ? <div style={{ marginTop: 8 }}>
        <div style={{ marginBottom: 6 }}><b>{Object.keys(proposal).length}</b>{' '}{tr('risk.activities_proposed', { v0: !over && Object.keys(proposal).filter(id => draft[id]).length ? tr('risk.already_have_values_and_are_kept', { length: Object.keys(proposal).filter(id => draft[id]).length }) : '' })}</div>
        <div data-testid="risk-template-preview" style={{ marginBottom: 6, maxHeight: 150, overflow: 'auto', border: '1px solid var(--line)' }}><div className="th" style={{ gridTemplateColumns: '60px minmax(0, 1fr) 44px 44px 44px 70px', padding: '0 6px' }}><span className="lbl">ID</span><span className="lbl">{tr('risk.activity')}</span><span className="lbl">O</span><span className="lbl">ML</span><span className="lbl">P</span><span /></div>{rows.slice(0, 40).map(([id, r]) => <div key={id} className="tr mono" style={{ display: 'grid', gridTemplateColumns: '60px minmax(0, 1fr) 44px 44px 44px 70px', padding: '0 6px', alignItems: 'center', color: draft[id] && !over ? 'var(--muted)' : undefined }}><span>{id}</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'inherit' }}>{(acts.find(a => a.id === id) || {}).name}</span><span>{r.o}</span><span>{r.ml}</span><span>{r.p}</span>{draft[id] ? <span className={'tag sm' + (over ? ' warn' : '')}>{tr(over ? 'risk.tpl_replaced' : 'risk.tpl_kept')}</span> : <span />}</div>)}{rows.length > 40 ? <div className="cap" style={{ padding: '2px 6px' }}>{tr('risk.corr_matrix_more', { n: rows.length - 40 })}</div> : null}{!rows.length ? <div className="cap" style={{ padding: '4px 6px' }}>{tr('risk.tpl_none_match')}</div> : null}</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="btn ink sm" data-testid="risk-template-accept" onClick={accept}>{tr('risk.accept_proposal')}</button>
          <button type="button" className="btn cream ghost sm" onClick={() => setProposal(null)}>{tr('risk.reject')}</button>
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 'auto' }}><input type="checkbox" data-testid="risk-template-overwrite" checked={over} onChange={e => setOver(e.target.checked)} />{tr('risk.tpl_overwrite')}</label>
        </div></div> : null}
      {undo && undo.after === draft ? <div data-testid="risk-template-undo" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}><span>{tr('risk.tpl_applied', { n: undo.n })}</span><button type="button" className="btn cream sm" onClick={() => { setDraft(undo.prev); setUndo(null); }}>{tr('risk.tpl_undo')}</button></div> : null}
    </Fold>
  );
}

// Fragnet of one branch: the branch activity, then its steps in chain order, tied back into `rejoin`
// (or into every successor of the activity it follows). Simulation only: never on the Gantt.
function Fragnet({ b, ids, onChange }: { b: Record<string, any>; ids: Set<string>; onChange: (patch: Record<string, unknown>) => void }) {
  const steps: Array<Record<string, any>> = b.steps || [];
  const setStep = (k: number, patch: Record<string, unknown>): void => onChange({ steps: steps.map((s, j) => (j === k ? { ...s, ...patch } : s)) });
  const G: CSSProperties = { display: 'grid', gridTemplateColumns: '34px minmax(0, 1fr) 40px 40px 40px 26px', gap: 6, alignItems: 'center' };
  return (
    <div style={{ gridColumn: '1 / -1', margin: '2px 0 4px 34px', borderLeft: '2px solid var(--line)', paddingLeft: 8 }} data-testid="risk-fragnet">
      <div className="cap">{tr('risk.fragnet_chain', { v0: [b.after || '?', b.name, ...steps.map(s => s.name || '…'), b.rejoin || tr('risk.successors_of', { id: b.after || '?' })].join(' → ') })}</div>
      {steps.map((s, k) => <div key={k} style={G}>
        <span className="mono" style={{ color: 'var(--muted)' }}>+{k + 1}</span>
        <input className="cell" aria-label={`${b.id} step ${k + 1} name`} value={s.name || ''} onChange={e => setStep(k, { name: e.target.value })} />
        {['o', 'ml', 'p'].map(x => <input key={x} className={'cell mono' + (checkOmlp(b.id, s) ? ' err' : '')} aria-label={`${b.id} step ${k + 1} ${x}`} value={s[x] ?? ''} onChange={e => setStep(k, { [x]: +e.target.value })} />)}
        <button type="button" className="rk-ico" aria-label={tr('risk.remove')} onClick={() => onChange({ steps: steps.filter((_, j) => j !== k) })}>×</button>
      </div>)}
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 2 }}>
        <button type="button" className="btn cream ghost sm" onClick={() => onChange({ steps: [...steps, { name: tr('risk.step_n', { n: steps.length + 1 }), o: 1, ml: 2, p: 4 }] })}>{tr('risk.add_step')}</button>
        <span className="cap">{tr('risk.ties_back_into')}</span>
        <input className={'cell mono' + (b.rejoin && !ids.has(b.rejoin) ? ' err' : '')} style={{ width: 70 }} aria-label={`${b.id} rejoin`} placeholder="—" value={b.rejoin || ''} onChange={e => onChange({ rejoin: e.target.value.trim() || undefined })} />
      </div>
    </div>
  );
}

// Store rows: removed ones are deleted, valid ones upserted; a half-typed row stays in the session until valid.
function sync(prev: Array<Record<string, any>>, next: Array<Record<string, any>>, save: (x: Record<string, any>) => unknown, del: (id: string) => unknown): void {
  const keep = new Set(next.map(x => x.id));
  for (const x of prev) if (!keep.has(x.id)) del(x.id);
  for (const x of next) save({ ...x, name: x.name || x.id });
}

// T-46-10: critical-path coverage strip. One block per critical activity in ES order, green when it carries
// O/ML/P, amber when it stays deterministic; reads the draft so it follows edits before Save.
function CritCoverage({ ctx, draft }: { ctx: RiskContext; draft: Record<string, Record<string, any>> }) {
  const cv = coverage(ctx.project, draft, ctx.cpm && ctx.cpm.critical, ctx.cpm && ctx.cpm.ES);
  if (!cv.crit.length) return <div className="rk-bar thin">{riskCaption(ctx)}</div>;
  const cr = (cv.crit as Array<{ id: string; ranged: boolean }>).filter(x => x.ranged).length;
  return (
    <div className="rk-bar thin" data-testid="risk-crit-coverage">
      <span className="cap">{tr('risk.crit_coverage')}</span>
      <StatusPill tone={cr === cv.crit.length ? 'ok' : 'warn'}>{tr('risk.crit_coverage_count', { r: cr, n: cv.crit.length })}</StatusPill>
      {riskCaption(ctx)}
      <div className="rk-grow" style={{ display: 'flex', gap: 1, minWidth: 120 }} role="img" aria-label={tr('risk.crit_coverage_count', { r: cr, n: cv.crit.length })}>
        {(cv.crit as Array<{ id: string; ranged: boolean }>).map(x => <span key={x.id} title={x.id + ' · ' + (x.ranged ? tr('risk.crit_ranged') : tr('risk.det'))} style={{ flex: 1, height: 8, minWidth: 2, background: x.ranged ? 'var(--ok-ink)' : 'var(--warn)' }} />)}
      </div>
    </div>
  );
}

// F31 matrix the groups imply (Spearman ρs per pair), a consistency banner, and when the strengths contradict
// each other the nearest valid values as a preview. The run stays blocked until the analyst changes them.
function CorrMatrix({ groups }: { groups: Array<Record<string, any>> }) {
  const m = checkMatrix((groups || []).filter(g => new Set(g.acts).size >= 2) as any);
  if (!m.ids.length) return null;
  const ids = m.ids.slice(0, 12), sug = m.suggestion && m.suggestion.rho;
  const clash = new Set(m.conflicts.flatMap(c => [c.a + '|' + c.b, c.b + '|' + c.a]));
  const cell = (v: number): string | undefined => (v > 0 ? `rgba(47,107,85,${0.12 + 0.5 * v})` : v < 0 ? `rgba(217,72,43,${0.12 - 0.5 * v})` : undefined);
  return (
    <div style={{ marginTop: 6, fontSize: 11 }} data-testid="risk-corr-matrix">
      <div data-testid={m.ok ? 'risk-corr-consistent' : 'risk-corr-inconsistent'} className="mono" style={{ padding: '4px 8px', marginBottom: 4, background: m.ok ? 'var(--card)' : 'var(--bad-soft)', color: m.ok ? 'var(--ok-ink)' : 'var(--bad-ink)' }}>
        {m.ok ? tr('risk.corr_matrix_ok', { n: m.ids.length }) : matrixProblem(groups)}
      </div>
      <div style={{ overflow: 'auto' }}>
        <table className="mono" style={{ borderCollapse: 'collapse', fontSize: 11 }}>
          <thead><tr><th />{ids.map(id => <th key={id} style={{ padding: '1px 4px', color: 'var(--muted)', fontWeight: 600 }}>{id}</th>)}</tr></thead>
          <tbody>{ids.map((a, i) => <tr key={a}><th style={{ padding: '1px 4px', color: 'var(--muted)', fontWeight: 600, textAlign: 'left' }}>{a}</th>
            {ids.map((b, j) => {
              const v = m.rho[i][j], to = sug && i !== j && Math.abs(sug[i][j] - v) >= 0.005 ? sug[i][j] : null;
              return <td key={b} title={clash.has(a + '|' + b) ? tr('risk.corr_matrix_clash') : ''} style={{ padding: '1px 4px', textAlign: 'right', border: '1px solid var(--line)', background: clash.has(a + '|' + b) ? 'var(--bad-soft)' : i === j ? 'var(--card)' : cell(v), color: i === j ? 'var(--muted)' : undefined }}>
                {i === j ? '1' : v ? v.toFixed(2) : '·'}{to != null ? <span style={{ color: 'var(--ok-ink)' }}> → {to.toFixed(2)}</span> : null}</td>;
            })}</tr>)}</tbody>
        </table>
      </div>
      {m.ids.length > ids.length ? <div className="cap">{tr('risk.corr_matrix_more', { n: m.ids.length - ids.length })}</div> : null}
      {m.suggestion && m.suggestion.changes.length ? <div data-testid="risk-corr-repair" style={{ marginTop: 4 }}>
        <span className="lbl">{tr('risk.corr_repair_preview')}</span>{' '}<span className="cap">{tr('risk.corr_repair_note')}</span>
        {m.suggestion.changes.map(c => <div key={c.a + c.b} className="mono">{c.a} – {c.b}: {c.from.toFixed(2)} → <b>{c.to.toFixed(2)}</b></div>)}
      </div> : null}
    </div>
  );
}

// F31 results: scatter of two group members' sampled durations (measured vs set ρs) and the finish
// distribution with and without correlation from the same seed. Reads the last run only.
function CorrResults({ ctx, st, res }: { ctx: RiskContext; st: RiskStateData; res: Record<string, any> | null }) {
  const [k, setK] = useState(0);
  const gd = res && res.groupDurs;
  const pairs: Array<{ g: Record<string, any>; a: string; b: string }> = [];
  if (gd) for (const g of st.groups) {
    const m = (g.acts as string[]).filter(id => gd[id]);
    for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) pairs.push({ g, a: m[i], b: m[j] });
  }
  if (!pairs.length) return null;
  const p = pairs[Math.min(k, pairs.length - 1)], xs: number[] = gd[p.a], ys: number[] = gd[p.b];
  const measured = spearman(xs, ys);
  const W = 200, H = 130, pad = 18, rng = (a: number[]): [number, number] => { let lo = Infinity, hi = -Infinity; for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi > lo ? hi : lo + 1]; };
  const [x0, x1] = rng(xs), [y0, y1] = rng(ys), step = Math.max(1, Math.floor(xs.length / 600));
  // integer durations overlap: a fixed golden-ratio jitter of ±0.3 wd keeps the cloud readable
  const jit = (i: number): number => (((i * 0.618034) % 1) - 0.5) * 0.6;
  const dots: React.ReactElement[] = [];
  for (let i = 0; i < xs.length; i += step) dots.push(<circle key={i} r="1.4" cx={pad + ((xs[i] + jit(i) - x0) / (x1 - x0)) * (W - pad - 6)} cy={H - pad - ((ys[i] + jit(i + 7) - y0) / (y1 - y0)) * (H - pad - 6)} fill="var(--ok-ink)" fillOpacity="0.35" />);
  const cdf = res && res.noCorr ? [res.finish[0], res.noCorr.finish0].map(a => Array.from(a as ArrayLike<number>).sort((x, y) => x - y)) : null;
  let compare: React.ReactElement | null = null;
  if (cdf) {
    const lo = Math.min(cdf[0][0], cdf[1][0]), hi = Math.max(cdf[0][cdf[0].length - 1], cdf[1][cdf[1].length - 1], lo + 1), n = cdf[0].length;
    const X = (v: number): number => pad + ((v - lo) / (hi - lo)) * (W - pad - 6), Y = (q: number): number => H - pad - q * (H - pad - 6);
    const line = (a: number[]): string => a.filter((_, i) => i % Math.max(1, Math.floor(n / 200)) === 0 || i === n - 1).map((v, i, arr) => `${X(v).toFixed(1)},${Y(arr.length > 1 ? i / (arr.length - 1) : 1).toFixed(1)}`).join(' ');
    const p80 = cdf.map(a => pct(a, 0.8));
    compare = <div data-testid="risk-corr-compare" style={{ flex: '1 1 200px' }}>
      <div className="lbl" style={{ marginBottom: 2 }}>{tr('risk.corr_compare_title')}</div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={tr('risk.corr_compare_title')}>
        <line x1={pad} y1={H - pad} x2={W - 6} y2={H - pad} stroke="var(--line-2)" /><line x1={pad} y1={6} x2={pad} y2={H - pad} stroke="var(--line-2)" />
        <line x1={pad} x2={W - 6} y1={Y(0.8)} y2={Y(0.8)} stroke="var(--line-2)" strokeDasharray="3 3" /><text x={pad + 2} y={Y(0.8) - 2} fontSize="8" fill="var(--dim)">P80</text>
        <polyline points={line(cdf[1])} fill="none" stroke="var(--dim)" strokeWidth="1.5" strokeDasharray="4 2" />
        <polyline points={line(cdf[0])} fill="none" stroke="var(--ink)" strokeWidth="1.5" />
      </svg>
      <div className="mono" style={{ fontSize: 11 }}><span style={{ color: 'var(--text)' }}>━ {tr('risk.corr_with')} {fmtFinish(ctx.startDate, p80[0], 'd')}</span>{' · '}<span style={{ color: 'var(--muted)' }}>┅ {tr('risk.corr_without')} {fmtFinish(ctx.startDate, p80[1], 'd')}</span></div>
    </div>;
  }
  return (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 6, fontSize: 11 }}>
      <div data-testid="risk-corr-scatter" style={{ flex: '1 1 200px' }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 2 }}>
          <span className="lbl">{tr('risk.corr_scatter_title')}</span>
          {pairs.length > 1 ? <Select aria-label={tr('risk.corr_scatter_pair')} value={Math.min(k, pairs.length - 1)} onChange={(e: ChangeEvent<HTMLSelectElement>) => setK(+e.target.value)} options={pairs.map((q, i) => ({ value: i, label: `${q.g.id}: ${q.a} × ${q.b}` }))} /> : <span className="mono">{p.g.id}: {p.a} × {p.b}</span>}
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${p.a} × ${p.b}`}>
          <line x1={pad} y1={H - pad} x2={W - 6} y2={H - pad} stroke="var(--line-2)" /><line x1={pad} y1={6} x2={pad} y2={H - pad} stroke="var(--line-2)" />
          {dots}
          <text x={W - 6} y={H - 4} fontSize="8" textAnchor="end" fill="var(--dim)">{p.a} (wd)</text>
          <text x={2} y={10} fontSize="8" fill="var(--dim)">{p.b}</text>
        </svg>
        <div className="mono" style={{ fontSize: 11 }} data-testid="risk-corr-measured">{tr('risk.corr_measured', { m: measured.toFixed(2), s: (+p.g.rho).toFixed(2) })}{' '}
          <span className={'tag sm ' + (Math.abs(measured - p.g.rho) <= 0.1 ? 'ok' : 'warn')}>{Math.abs(measured - p.g.rho) <= 0.1 ? tr('risk.corr_within') : tr('risk.corr_off')}</span></div>
      </div>
      {compare}
    </div>
  );
}

const BRANCH_COLS = '30px minmax(0, 1fr) 56px 44px 38px 38px 38px 22px';
function Groups({ ctx, st }: { ctx: RiskContext; st: RiskStateData }) {
  const ms = modelStore(ctx);
  const set = (patch: { groups?: Array<Record<string, any>>; branches?: Array<Record<string, any>> }): void => {
    saveRiskModel(ctx, patch, st.groups, st.branches);
    if (ms) try {
      if (patch.groups) sync(ms.groups(), patch.groups, ms.saveGroup, ms.deleteGroup);
      if (patch.branches) sync(ms.branches(), patch.branches, ms.saveBranch, ms.deleteBranch);
    } catch (e) { ctx.toast(tr('risk.model_not_saved', { error: e instanceof Error ? e.message : String(e) })); }
  };
  const res = currentResult(ctx, st);
  let effect: { with: number; without: number } | null = null;
  if (res && res.noCorr) {
    const s = (a: ArrayLike<number>): number => pct(Array.from(a).sort((x, y) => x - y), 0.8);
    effect = { with: s(res.finish[0]), without: s(res.noCorr.finish0) };
  }
  const ids = new Set<string>(live(ctx.project).map(a => a.id));
  const upd = (i: number, patch: Record<string, unknown>): void => set({ groups: st.groups.map((g, k) => (k === i ? { ...g, ...patch } : g)) });
  const updB = (i: number, patch: Record<string, unknown>): void => set({ branches: st.branches.map((b, k) => (k === i ? { ...b, ...patch } : b)) });
  return (
    <div data-testid="risk-correlation">
      <Fold title={tr('risk.correlation_groups')} meta={tr('risk.spearman_rank_shared_cause')} actions={<button type="button" className="btn cream sm" onClick={() => set({ groups: [...st.groups, { id: 'G' + (st.groups.length + 1), acts: [], rho: 0.6 }] })}>{tr('risk.group')}</button>}>
        {st.groups.map((g, i) => {
          const bad = (g.acts as string[]).filter(id => !ids.has(id));
          return <div key={i} style={{ display: 'grid', gridTemplateColumns: '40px minmax(0, 1fr) 54px 22px', gap: 6, alignItems: 'center', padding: '2px 0' }}>
            <span className="mono">{g.id}</span>
            <input className={'cell mono' + (bad.length ? ' err' : '')} aria-label={`${g.id} activities`} placeholder="A18, A28" value={(g.acts as string[]).join(', ')} title={bad.length ? tr('risk.unknown', { v0: bad.join(', ') }) : ''} onChange={e => upd(i, { acts: e.target.value.split(/[\s,]+/).filter(Boolean) })} />
            <input className={'cell mono' + (!(g.rho > -1 && g.rho < 1 && g.rho !== 0) ? ' err' : '')} aria-label={`${g.id} rho`} value={g.rho} onChange={e => upd(i, { rho: +e.target.value })} />
            <button type="button" className="rk-ico" aria-label={tr('risk.remove')} onClick={() => set({ groups: st.groups.filter((_, k) => k !== i) })}>×</button>
            {bad.length ? <span className="tag warn sm" data-testid="risk-group-missing" style={{ gridColumn: '2 / 4', justifySelf: 'start' }}>{tr('risk.missing_left_out', { v0: bad.join(', ') })}</span> : null}</div>;
        })}
        {!st.groups.length ? <p style={{ margin: '0 0 4px', color: 'var(--text-2)' }}>{tr('risk.no_groups_activity_uncertainties_are')}</p> : null}
        <CorrMatrix groups={st.groups} />
        <div style={{ marginTop: 4 }} data-testid="risk-corr-effect">{effect ? <>{tr('risk.p80_with_correlation')}{' '}<b className="mono">{fmtFinish(ctx.startDate, effect.with, 'd')}</b>{' '}{tr('risk.without')}{' '}<b className="mono">{fmtFinish(ctx.startDate, effect.without, 'd')}</b>{' '}{tr('risk.same_seed', { seed: res!.seed })}</> : <span className="cap">{tr('risk.run_with_at_least_one_group_to_see_p80')}</span>}</div>
        <CorrResults ctx={ctx} st={st} res={res} />
      </Fold>
      <Fold title={tr('risk.conditional_branches')} meta={tr('risk.fragnet_inserted_after_an_activity_when')} actions={<button type="button" className="btn cream sm" onClick={() => set({ branches: [...st.branches, { id: 'B' + (st.branches.length + 1), name: 'Rework loop', prob: 0.2, after: '', o: 2, ml: 4, p: 8 }] })}>{tr('risk.branch')}</button>}>
        {st.branches.length ? <div className="cap" style={{ display: 'grid', gridTemplateColumns: BRANCH_COLS, gap: 6 }}><span>ID</span><span>{tr('risk.name')}</span><span>{tr('risk.after')}</span><span>{tr('risk.prob')}</span><span>O</span><span>ML</span><span>P</span><span /></div> : null}
        {st.branches.map((b, i) => <div key={i} style={{ display: 'grid', gridTemplateColumns: BRANCH_COLS, gap: 6, alignItems: 'center', padding: '2px 0' }}>
          <span className="mono">{b.id}</span><input className="cell" aria-label={`${b.id} name`} value={b.name} onChange={e => updB(i, { name: e.target.value })} />
          <input className={'cell mono' + (b.after && !ids.has(b.after) ? ' err' : '')} aria-label={`${b.id} after`} value={b.after} onChange={e => updB(i, { after: e.target.value.trim() })} />
          <input className={'cell mono' + (!(b.prob >= 0 && b.prob <= 1) ? ' err' : '')} aria-label={`${b.id} probability`} value={b.prob} onChange={e => updB(i, { prob: +e.target.value })} />
          {['o', 'ml', 'p'].map(k => <input key={k} className={'cell mono' + (checkOmlp(b.id, b) ? ' err' : '')} aria-label={`${b.id} ${k}`} value={b[k]} onChange={e => updB(i, { [k]: +e.target.value })} />)}
          <button type="button" className="rk-ico" aria-label={tr('risk.remove')} onClick={() => set({ branches: st.branches.filter((_, k) => k !== i) })}>×</button>
          {b.after && !ids.has(b.after) ? <span className="tag warn sm" data-testid="risk-branch-missing" style={{ gridColumn: '2 / 6', justifySelf: 'start' }}>{tr('risk.missing_left_out', { v0: b.after })}</span> : null}
          <Fragnet b={b} ids={ids} onChange={patch => updB(i, patch)} /></div>)}
        {branchProblem(ctx.project, st.branches) ? <div className="mono" data-testid="risk-branch-problem" style={{ marginTop: 4, fontSize: 11, color: 'var(--bad-ink)' }}>{branchProblem(ctx.project, st.branches)}</div> : null}
        {res && res.branches && res.branches.length ? <div className="cap" style={{ marginTop: 4 }}>{tr('risk.last_run', { v0: (res.branches as Array<{ id: string; fired: number }>).map(b => tr('risk.fired_in', { id: b.id, v1: pctS(b.fired / res.iterations) })).join(' · ') })}</div> : null}
        {!st.branches.length ? <p style={{ margin: 0, color: 'var(--text-2)' }}>{tr('risk.no_branches_a_branch_at_probability_0')}</p> : null}
      </Fold>
    </div>
  );
}

export default function Inputs({ ctx }: { ctx: RiskContext }) {
  const st = riskState(ctx);
  const curKey = inputsKey(ctx);
  const [draft, setDraft] = useState<Record<string, Record<string, any>>>(st.inputs);
  useEffect(() => { setDraft(riskState(ctx).inputs); }, [curKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const acts = live(ctx.project);
  const errors: Record<string, string> = {};
  for (const [id, r] of Object.entries(draft)) { const e = checkOmlp(id, r); if (e) errors[id] = e; }
  const dirty = JSON.stringify(draft) !== JSON.stringify(st.inputs);
  const unmodelled = acts.filter(a => !draft[a.id] && mlOf(a) > 0);
  const save = (): void => { if (Object.keys(errors).length) { ctx.toast(Object.values(errors)[0]); return; } if (!saveInputs(ctx, draft)) { ctx.toast(tr('risk.inputs_not_saved')); return; } ctx.toast(`Saved O/ML/P for ${Object.keys(draft).length} activities`); };
  const exportCsv = (): void => download(`uncertainty-template-${(ctx.meta.rev || 'rev').replace(/\s+/g, '')}.csv`,
    ['activity_id,name,duration,O,ML,P,dist,basis', ...acts.map(a => { const r = draft[a.id] || {}; return [a.id, '"' + String(a.name).replace(/"/g, "'") + '"', mlOf(a), r.o ?? '', r.ml ?? '', r.p ?? '', r.dist || '', r.basis || ''].join(','); })].join('\n'));
  const [review, setReview] = useState<ImportReviewState | null>(null);
  const exportXlsx = (): void => download(`uncertainty-template-${(ctx.meta.rev || 'rev').replace(/\s+/g, '')}.xlsx`, uncertaintyToWorkbook(ctx.project, draft), XLSX_MIME);
  const applyReview = (): void => {
    if (!review) return;
    const next = { ...draft };
    for (const r of review.rows) next[r.id] = { o: r.o, ml: r.ml, p: r.p, dist: r.dist, basis: r.basis };
    if (!saveInputs(ctx, next)) { ctx.toast(tr('risk.inputs_not_saved')); return; }
    setDraft(next); setReview(null); ctx.toast(tr('risk.import_applied', { n: review.rows.length, k: review.skipped.length }));
  };
  const importCsv = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    if (/\.xlsx$/i.test(f.name)) {
      const res = readUncertaintyWorkbook(new Uint8Array(await f.arrayBuffer()), ctx.project); e.target.value = '';
      if (!res.ok) { ctx.toast(tr(res.reason === 'no-header' ? 'risk.import_no_header' : 'risk.import_not_workbook')); return; }
      setReview({ name: f.name, rows: res.rows, skipped: res.skipped }); return;
    }
    // an Excel workbook (.xlsx/.xlsm/.xls, or any zip) is refused whole instead of read as garbage rows
    if (!/\.csv$/i.test(f.name) || new Uint8Array(await f.slice(0, 2).arrayBuffer()).join() === '80,75') { e.target.value = ''; ctx.toast(tr('risk.import_csv_only')); return; }
    const rows = parseCsv((await f.text()).replace(/"[^"]*"/g, ''));
    const ids = new Set<string>(acts.map(a => a.id));
    const next = { ...draft }; let n = 0, skipped = 0;
    for (const r of rows) { if (!ids.has(r.id) || !isFinite(r.ml)) { skipped++; continue; } next[r.id] = { o: r.o, ml: r.ml, p: r.p, dist: r.dist in DISTS ? r.dist : 'tri', basis: r.basis || 'import' }; n++; }
    setDraft(next); ctx.toast(`Imported ${n} rows${skipped ? ` · ${skipped} skipped` : ''} · review, then Save`);
    e.target.value = '';
  };
  const [unmodOpen, setUnmodOpen] = useState(true), unmodRef = useRef<HTMLDivElement>(null);
  return (
    <div className="rk rk-page" data-testid="risk-inputs">
      <RiskStyle />
      <div className="rk-bar" data-testid="risk-prerun">
        <b style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{tr('ws.rk.modelled_n', { n: acts.length - unmodelled.length })}</b>
        <StatusPill tone={unmodelled.length ? 'warn' : 'ok'} testid="risk-unmodelled-count">{tr('risk.unmodelled_deterministic_2', { length: unmodelled.length })}</StatusPill>
        <button type="button" className="lnk" onClick={() => { setUnmodOpen(true); unmodRef.current?.scrollIntoView({ block: 'nearest' }); }}>{tr('ws.rk.show_list')}</button>
        {ctx.isDemo && !ctx.an.risk?.inputs ? <span className="tag sm">{tr('risk.demo_value_10_40_template')}</span> : null}
        <span className="rk-grow" />
        <label className="btn cream ghost sm rk-file" style={{ cursor: 'pointer' }}>{tr('risk.import_file')}<input className="sr-only" type="file" accept=".csv,.xlsx,text/csv" onChange={importCsv} /></label>
        <button type="button" className="btn cream ghost sm" data-testid="risk-xlsx-template" onClick={exportXlsx} disabled={!ctx.project}>{tr('risk.xlsx_template')}</button>
        <button type="button" className="btn cream ghost sm" onClick={exportCsv} disabled={!ctx.project}>{tr('risk.csv_template')}</button>
        <span className="rk-vr" />
        <button type="button" className="btn cream sm" disabled={!dirty} onClick={() => setDraft(st.inputs)}>{tr('risk.discard')}</button>
        <button type="button" className="btn ink sm" data-testid="risk-inputs-save" disabled={!dirty || Object.keys(errors).length > 0} onClick={save}>{tr('risk.save')}</button>
      </div>
      <CritCoverage ctx={ctx} draft={draft} />
      {review ? <ImportReview review={review} onApply={applyReview} onCancel={() => setReview(null)} /> : null}
      <div className="rk-main">
        <Grid ctx={ctx} draft={draft} setDraft={setDraft} errors={errors} />
        <aside className="rk-rail" aria-label={tr('ws.rk.model_settings')}>
          <Templates ctx={ctx} draft={draft} setDraft={setDraft} />
          <div className="rk-rule"><Groups ctx={ctx} st={st} /></div>
          <div className="rk-rule" ref={unmodRef}><Fold testid="risk-unmodelled-list" open={unmodOpen} onToggle={setUnmodOpen} title={tr('risk.unmodelled')} meta={tr('risk.stay_deterministic_in_every_iteration')}>
            <div className="mono" style={{ color: 'var(--text-2)', maxHeight: 120, overflow: 'auto' }}>{unmodelled.length ? unmodelled.map(a => `${a.id} ${a.name}`).join(' · ') : tr('risk.every_live_activity_carries_o_ml_p')}</div>
          </Fold></div>
          <div className="rk-rule"><AcumenRun ctx={ctx} /></div>
        </aside>
      </div>
    </div>
  );
}
Inputs.caption = () => null;
Inputs.tags = () => null;
