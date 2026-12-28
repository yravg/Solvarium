import React, { useMemo, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import './quality.css';
import { SCORECARD } from '../../../analysis/quality/demo.js';
import { scheduleOf } from '../../../analysis/quality/schedule.js';
import { runGuards } from '../../../analysis/quality/integrity.js';
import { buildScorecard, HEADLINE, DEFAULT_WEIGHTS, narrativeText, scorecardMarkdown, PRD_GROUPS, xerVersionOf } from '../../../analysis/quality/scorecard.ts';
import { scoreTrend, sparkline } from '../../../analysis/quality/trend.ts';
import { useRevisions } from '../forensics/useRevisions.js';
import { download } from '../../../analysis/quality/xlsx.js';
import { thresholdsOf, assureReadError } from './Quality.jsx';
import { schemeOf } from './Metrics.tsx';
import { healthInput } from '../../../agent/dcma.js';
import { tr } from '../../../i18n/index.js';
import { keyActivate } from '../../../util/keyActivate.js';

interface ScorecardOffending {
  title: string;
  ids: string[];
  no?: number | string;
}

interface ScorecardCtx {
  isDemo?: boolean;
  project?: {
    activities?: unknown[];
    assurance?: { weights?: Record<string | number, number>; thresholds?: Record<string, number>; [key: string]: unknown };
    [key: string]: unknown;
  } | null;
  cpm?: Record<string, unknown> | null;
  healthCpm?: Record<string, unknown> | null;
  healthOpts?: { profile?: string };
  meta?: { name?: string; rev?: string; dataDate?: string; [key: string]: unknown };
  startDate?: string;
  source?: { xer?: unknown };
  E?: unknown;
  v?: { smFileRef?: { current?: HTMLInputElement | null }; importError?: string };
  go: (tab: string, sub?: string) => void;
  setAn: (area: string, patch: Record<string, unknown>) => void;
  showInGantt?: (ids: string[], label: string) => void;
  toast: (msg: string) => void;
  [key: string]: unknown;
}

// Assurance · Scorecard (Scorecard.dc.html, F10): file facts, 12 headline checks, WBS L1, float and link profiles,
// weighted composite with maturity, and the auto-written reading of the file.
const EDGE: Record<string, string> = { pass: 'var(--ok-ink)', warn: 'var(--warn-ink)', fail: 'var(--bad)', 'n/c': 'var(--muted)' };
const INK: Record<string, string> = { pass: 'var(--ok-ink)', warn: 'var(--warn-ink)', fail: 'var(--bad-ink)', 'n/c': 'var(--muted)' };
const WCOLS = '40px minmax(0, 1fr) 76px 56px 64px 56px 150px';

const weightsOf = (p: ScorecardCtx['project']): Record<string | number, number> => (p && p.assurance && p.assurance.weights) || {};

// The scorecard model for an analysis ctx: the screen and the agent's health-score answer (T-28-11) read the same one.
export function scorecardModel(ctx: ScorecardCtx): Record<string, any> {
  if (ctx.isDemo) return SCORECARD;
  if (!ctx.project || !(ctx.project.activities || []).length) return { empty: true };
  const g = runGuards(ctx.project);
  if (g.blocked) return { blocked: g.blocked };
  const h = healthInput(ctx, schemeOf(ctx));
  return buildScorecard(scheduleOf(ctx.project, h.cpm), { meta: ctx.meta, startDate: ctx.startDate, thresholds: thresholdsOf(ctx.project), weights: weightsOf(ctx.project), scheme: h.scheme, xerVersion: xerVersionOf(ctx.project, ctx.source && (ctx.source.xer as string | null | undefined)) });
}

export default function Scorecard({ ctx }: { ctx: ScorecardCtx }): ReactElement {
  const [editing, setEditing] = useState<Record<string | number, string | number> | null>(null);
  const [runN, setRunN] = useState(0);
  const [offending, setOffending] = useState<ScorecardOffending | null>(null); // { title, ids, no? }: side list of the activities behind a number
  const [how, setHow] = useState(false); // 'How is this scored?' panel
  const { revs } = useRevisions(ctx); // saved versions of the open project, oldest first (empty for the demo)
  const trend = useMemo(() => (ctx.isDemo ? [] : scoreTrend(ctx.E, revs)), [ctx.isDemo, revs]);
  const saved = weightsOf(ctx.project);
  const scheme = ctx.isDemo ? null : schemeOf(ctx);
  const model = useMemo(() => scorecardModel(ctx), [ctx.isDemo, ctx.project, ctx.cpm, ctx.healthCpm, ctx.healthOpts && ctx.healthOpts.profile, JSON.stringify(saved), JSON.stringify(scheme), JSON.stringify(thresholdsOf(ctx.project)), runN]);
  // Empty, not-rated and read-error states (T-28-02): never a blank or partial score.
  const v = ctx.v || {};
  const importAnother = (): void => { const r = v.smFileRef && v.smFileRef.current; if (r) r.click(); else ctx.go('projects'); };
  const stateBox = (testid: string, head: string, body: string, actions: ReactNode): ReactElement => (
    <div className="anq"><div className="panel" data-testid={testid} style={{ padding: 14, fontSize: 12, color: 'var(--muted)', display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
      <b style={{ color: 'var(--bad-ink)', fontSize: 13 }}>{head}</b><span>{body}</span><div style={{ display: 'flex', gap: 6 }}>{actions}</div>
    </div></div>
  );
  const readErr = assureReadError(ctx, 'scorecard-read-error');
  if (readErr) return readErr;
  if (model.empty) return stateBox('scorecard-not-rated', tr('quality.sc_not_rated'), tr('quality.sc_no_activities'), <button className="btn primary sm" type="button" onClick={importAnother}>{tr('quality.sc_import_another')}</button>);
  if (model.blocked) {
    return <div className="anq"><div className="panel" style={{ padding: 14, fontSize: 12, color: 'var(--muted)' }} data-testid="scorecard-blocked"><b style={{ color: 'var(--bad-ink)' }}>{tr('quality.not_scored_circular_logic')}</b>{' '}{tr('quality.fix_the_loop_on_the_quality_screen_first', { v0: model.blocked.ids.join(' → '), v1: model.blocked.ids[0] })}</div></div>;
  }
  const openCheck = (no: number | string): void => { if (model.set) { ctx.go('assurance', 'metrics'); return; } ctx.setAn('quality', { openRow: no }); ctx.go('assurance', 'quality'); };
  const c = model.counts;
  const list = (title: string, ids?: string[], no?: number | string): void => setOffending({ title, ids: ids || [], no });
  const toGantt = (id: string): void => { if (ctx.showInGantt) ctx.showInGantt([id], id); };
  const maxBin = Math.max(1, ...model.floatBins.map((b: { n: number }) => b.n));
  const maxType = Math.max(1, ...model.types.map((t: { n: number }) => t.n));
  const saveWeights = (): void => {
    if (ctx.isDemo) { setEditing(null); ctx.toast(tr('quality.demo_project_weights_save_on_your_own')); return; }
    if (!editing || !ctx.project) return;
    const next: Record<number, number> = {};
    for (const h of HEADLINE) { const val = Math.max(0, Math.round(+editing[h.no] || 0)); if (val !== DEFAULT_WEIGHTS[h.no]) next[h.no] = val; }
    ctx.project.assurance = { ...(ctx.project.assurance || {}), weights: next };
    ctx.setAn('quality', { weights: next });
    setEditing(null);
    ctx.toast(tr('quality.weights_saved_with_this_project'));
  };
  const copy = (): void => {
    const t = narrativeText(model.narrative);
    if (typeof navigator !== 'undefined' && navigator.clipboard) navigator.clipboard.writeText(t).then(() => ctx.toast(tr('quality.reading_copied_paste_it_into_the_report')), () => ctx.toast(tr('quality.copy_blocked_by_the_browser')));
  };
  const markdown = (): void => {
    const m = ctx.meta || {};
    const safe = String(m.name || 'project').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
    download(`${safe}-${String(m.rev || 'rev').replace(/\s+/g, '')}-health.md`, scorecardMarkdown(model, m), 'text/markdown');
  };
  const scoreTxt: string = model.score == null ? '—' : model.score.toFixed(1);

  return (
    <div className="anq" data-testid="scorecard-screen">
      {ctx.isDemo ? (
        <div data-testid="scorecard-empty" className="anq-band warn anq-row">
          <span>{tr('quality.sc_no_project')}</span><div style={{ flexGrow: 1 }} />
          <button className="btn sm" type="button" onClick={() => ctx.go('projects')}>{tr('quality.sc_open_projects')}</button>
        </div>
      ) : null}
      {model.score == null ? <div data-testid="scorecard-unscored" className="anq-band warn">{tr('quality.sc_unscored')}</div> : null}
      <div className="anq-cards" role="group" aria-label={tr('quality.file_facts')} style={{ '--n': model.facts.length }}>
        {(model.facts as Array<[string, string, string?]>).map(([k, val, sub]) => (
          <div key={k} className="card"><span className="cap">{k}</span>
            <b className="anq-1l" title={sub ? val + ' ' + sub : val}>{val}{sub ? <span style={{ fontWeight: 400, color: 'var(--muted)' }}> {sub}</span> : null}</b></div>
        ))}
      </div>

      <div className="anq-split">
        <div className="anq-main">
          <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div className="ph"><span className="lbl">{tr('quality.headline_checks')}</span><span className="cap"><span style={{ color: 'var(--ok-ink)' }}>{tr('quality.pass_2', { pass: c.pass })}</span> · <span style={{ color: 'var(--warn-ink)' }}>{tr('quality.warn_2', { warn: c.warn })}</span> · <span style={{ color: 'var(--bad-ink)' }}>{tr('quality.fail_2', { fail: c.fail })}</span>{tr('quality.every_number_opens_its_activity_list', { v0: c['n/c'] ? tr('quality.not_computable_4', { v0: c['n/c'] }) : '' })}</span><div style={{ flexGrow: 1 }} />
              <button className="btn ghost sm" type="button" onClick={() => ctx.go('assurance', 'quality')}>{tr('quality.open_in_quality')}</button></div>
            {((model.groups && model.groups.length ? model.groups : [{ cat: null, cards: model.cards }]) as Array<{ cat: string | null; prd?: string; score?: number | null; pass?: number; warn?: number; fail?: number; cards: Array<{ no: number | string; lbl: string; value: string; sub: string; result: string; ids?: string[]; gao?: string; gaoTip?: string }> }>).map(gr => (
              <div key={gr.cat || 'all'} data-testid={gr.cat ? 'scorecard-group-' + gr.cat : undefined}>
                {gr.cat ? (
                  <div className="cat"><span>{gr.cat}</span><span className="cap">{gr.prd}</span><div style={{ flexGrow: 1 }} />
                    <span data-testid={'scorecard-group-score-' + gr.cat} style={{ fontWeight: 600, letterSpacing: '.04em', textTransform: 'none', color: 'var(--text)' }}>{gr.score == null ? '—' : tr('quality.sc_sub_score', { score: gr.score.toFixed(1) })}</span>
                    <span style={{ fontWeight: 400, letterSpacing: '.04em', textTransform: 'none', color: 'var(--muted)' }}>{gr.pass}/{gr.warn}/{gr.fail}</span></div>
                ) : null}
                <div className="anq-heads">
                  {gr.cards.map(k => (
                    <div key={k.no} className="card click" data-testid={'headline-' + k.no} onClick={() => list((model.set ? '' : '#') + k.no + ' ' + k.lbl, k.ids, k.no)} style={{ borderLeft: '3px solid ' + EDGE[k.result] }} role="button" tabIndex={0} onKeyDown={keyActivate(() => list((model.set ? '' : '#') + k.no + ' ' + k.lbl, k.ids, k.no))}>
                      <span className="cap">{k.lbl}</span><b style={{ fontSize: 14, lineHeight: '20px', color: INK[k.result] }}>{k.value}</b>
                      <span className="cap anq-1l">{k.sub}</span>
                      {k.gao ? <span className="mono" data-testid={'headline-gao-' + k.no} title={k.gaoTip} style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('quality.gao_short', { bp: k.gao })}</span> : null}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {model.groups && model.groups.length ? (
              <div className="cap anq-pad" data-testid="scorecard-prd-legend">
                {tr('quality.sc_prd_legend', { map: PRD_GROUPS.map(g => g.name + ' = ' + g.cats.join(', ')).join(' · ') })}</div>
            ) : null}
          </div>

          <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div className="ph"><span className="lbl">{tr('quality.wbs_level_1')}</span><span className="cap">{tr('quality.flags_activities_failing_any_headline')}</span><div style={{ flexGrow: 1 }} /></div>
            <div className="tr h" style={{ gridTemplateColumns: WCOLS }}><span>WBS</span><span>{tr('quality.name')}</span><span className="n">{tr('quality.activities')}</span><span className="n">{tr('quality.done')}</span><span className="n">{tr('quality.critical')}</span><span className="n">{tr('quality.flags')}</span><span>{tr('quality.window')}</span></div>
            {(model.wbs as Array<{ code: string; name: string; n: number; done: number; crit: number; flags: number; window: string; ids?: string[] }>).map(w => (
              <div key={w.code} className="tr" data-testid={'wbs-row-' + w.code} onClick={() => list(w.code + ' ' + w.name, w.ids)} style={{ gridTemplateColumns: WCOLS, cursor: 'pointer' }} role="button" tabIndex={0} onKeyDown={keyActivate(() => list(w.code + ' ' + w.name, w.ids))}><span className="m">{w.code}</span><span>{w.name}</span><span className="n">{w.n}</span><span className="n">{w.done}</span>
                <span className="n" style={w.crit ? { color: 'var(--bad-ink)' } : undefined}>{w.crit}</span><span className="n" style={w.flags ? { color: 'var(--bad-ink)' } : undefined}>{w.flags}</span><span className="m" style={{ color: 'var(--muted)' }}>{w.window}</span></div>
            ))}
            <div className="tr" style={{ gridTemplateColumns: WCOLS, borderBottom: 0, background: 'var(--card)', fontWeight: 700 }}><span></span><span>{tr('quality.total')}</span><span className="n">{model.total.n}</span><span className="n">{model.total.done}</span><span className="n">{model.total.crit}</span><span className="n">{model.total.flags}</span><span className="m" style={{ color: 'var(--muted)' }}>{model.total.window}</span></div>
          </div>

          <div className="anq-two">
            <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <div className="ph"><span className="lbl">{tr('quality.float_distribution')}</span><span className="cap">{tr('quality.incomplete_tf_wd_own_calendar', { incN: model.incN })}</span></div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, padding: '8px 16px 0', height: 104 }}>
                {(model.floatBins as Array<{ lbl: string; n: number; red?: boolean; ids?: string[] }>).map(b => (
                  <div key={b.lbl} data-testid="float-bar" onClick={() => list(tr('quality.float_distribution') + ' · ' + b.lbl, b.ids)} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', gap: 3, height: '100%', cursor: 'pointer' }} role="button" tabIndex={0} onKeyDown={keyActivate(() => list(tr('quality.float_distribution') + ' · ' + b.lbl, b.ids))}>
                    <span className="mono" style={{ fontSize: 11, ...(b.n ? { fontWeight: 600, color: b.red ? 'var(--bad-ink)' : undefined } : { color: 'var(--muted)' }) }}>{b.n}</span>
                    {b.n ? <div style={{ width: '100%', height: Math.round((70 * b.n) / Math.max(5, maxBin)), background: b.red ? 'var(--bad)' : 'var(--ink)', borderRadius: '2px 2px 0 0' }} /> : <div style={{ width: '100%', height: 2, background: 'var(--track)', borderRadius: 2 }} />}
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, padding: '4px 16px 8px', borderTop: '1px solid var(--line)' }}>
                {(model.floatBins as Array<{ lbl: string }>).map(b => <span key={b.lbl} className="mono" style={{ flex: 1, textAlign: 'center', fontSize: 11, color: 'var(--muted)' }}>{b.lbl}</span>)}
              </div>
            </div>

            <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <div className="ph"><span className="lbl">{tr('quality.relationships_constraints')}</span><span className="cap">{tr('quality.links_activities', { L: model.L, n: model.total.n })}</span></div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12, padding: '8px 14px 10px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
                  <span className="lbl">{tr('quality.type')}</span>
                  {(model.types as Array<{ t: string; n: number }>).map(t => (
                    <div key={t.t} style={{ display: 'grid', gridTemplateColumns: '26px 1fr 22px', alignItems: 'center', gap: 6 }}><b className="mono" style={{ fontSize: 11 }}>{t.t}</b>
                      <div style={{ height: 8, borderRadius: 4, background: t.t === 'FS' ? 'var(--text-2)' : t.n ? 'var(--text-2)' : 'var(--line)', width: Math.max(2, Math.round((88 * t.n) / maxType)) + '%' }} />
                      <span className="mono" style={{ fontSize: 11, textAlign: 'right' }}>{t.n}</span></div>
                  ))}
                  <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('quality.successor_incomplete_of_fs', { fsPop: model.fsPop, linkPop: model.linkPop })}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
                  <span className="lbl">{tr('quality.constraints')}</span>
                  {(model.cstr as Array<{ lbl: string; n: number; hard?: boolean; none?: boolean }>).map(k => (
                    <div key={k.lbl} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...(k.none ? { color: 'var(--muted)' } : null) }}>{k.lbl}</span>
                      <b className="mono" style={{ fontSize: 11, color: k.hard ? 'var(--bad-ink)' : k.none ? 'var(--muted)' : undefined }}>{k.n}</b></div>
                  ))}
                  <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('quality.primary_secondary_slots')}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <aside className="anq-rail">
          <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div className="ph"><span className="lbl">{tr('quality.composite_score')}</span><span className="cap">{model.set ? tr('quality.sc_set_weighted', { name: model.set.name, n: model.set.n }) : tr('quality.weighted_12_checks_pass_1_warn_fail_0')}</span><div style={{ flexGrow: 1 }} /><button className="btn ghost sm" type="button" data-testid="scorecard-how-toggle" aria-expanded={how} onClick={() => setHow(!how)}>{tr('quality.sc_how_scored')}</button></div>
            {how ? (
              <div data-testid="scorecard-how" style={{ padding: '8px 14px', fontSize: 12, lineHeight: 1.5, color: 'var(--text-2)', borderBottom: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span>{tr('quality.sc_how_formula')}</span>
                <span>{tr('quality.sc_how_nc')}</span>
                <span className="mono" style={{ fontSize: 11 }}>{HEADLINE.map(h => h.short + ' ' + model.weights[h.no]).join(' · ')}</span>
                <span>{tr('quality.sc_how_levels')}</span>
              </div>
            ) : null}
            <div style={{ display: 'flex', alignItems: 'center', gap: 18, padding: '10px 14px 6px' }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}><b style={{ fontSize: 20, lineHeight: '26px', fontVariantNumeric: 'tabular-nums' }} data-testid="composite">{scoreTxt}</b><span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>/100</span></div>
              <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><span className="lbl">{tr('quality.maturity')}</span><b>{model.maturity ? model.maturity.code + ' · ' + model.maturity.name : '—'}</b></div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 3 }}>
                  {[1, 2, 3, 4, 5].map(l => { const m = model.maturity ? model.maturity.level : 0; return <div key={l} style={{ height: 4, borderRadius: 2, background: l < m ? 'var(--text-2)' : l === m ? 'var(--bad)' : 'var(--line)' }} />; })}
                </div>
                <div className="mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 3 }}>
                  {['L1 <40', 'L2 40', 'L3 65', 'L4 80', 'L5 90'].map((t, i) => <span key={t} style={{ fontSize: 11, ...(model.maturity && model.maturity.level === i + 1 ? { color: 'var(--text-2)', fontWeight: 600 } : { color: 'var(--muted)' }) }}>{t}</span>)}
                </div>
              </div>
            </div>
            {(() => {
              const sp = sparkline(trend, 200, 40);
              return (
                <div data-testid="scorecard-trend" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '4px 14px 8px' }}>
                  <span className="lbl">{tr('quality.sc_trend')}</span>
                  {sp ? <>
                    <svg width="200" height="40" viewBox="0 0 200 40" role="img" aria-label={tr('quality.sc_trend')} data-testid="scorecard-trend-line">
                      <polyline points={sp.points} fill="none" stroke="var(--ink)" strokeWidth="1.6" />
                      {sp.dots.map((d, i) => <circle key={i} cx={d.x} cy={d.y} r={i === sp.dots.length - 1 ? 3 : 2} fill={i === sp.dots.length - 1 ? 'var(--bad)' : 'var(--text-2)'}><title>{d.label + ' · ' + Math.round(d.score)}</title></circle>)}
                    </svg>
                    <span className="mono" style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.4 }}>{tr('quality.sc_trend_cap', { n: sp.dots.length })}<br />{Math.round(sp.first) + ' → ' + Math.round(sp.last) + ' (' + (sp.delta > 0 ? '+' : sp.delta < 0 ? '−' : '±') + Math.abs(sp.delta).toFixed(1) + ')'}</span>
                  </> : <span className="mono" data-testid="scorecard-trend-none" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('quality.sc_trend_none')}</span>}
                </div>
              );
            })()}
            {model.set ? (
              <div data-testid="scorecard-set" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 14px 9px', borderTop: '1px solid var(--line)', background: 'var(--card)', fontSize: 11, color: 'var(--muted)' }}>
                <span>{tr('quality.sc_set_weights', { name: model.set.name, w: model.set.weights })}</span><div style={{ flexGrow: 1 }} />
                <button className="btn sm" type="button" onClick={() => ctx.go('assurance', 'metrics')}>{tr('quality.sc_set_edit')}</button>
              </div>
            ) : <>
            <div className="mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '3px 10px', padding: '6px 14px 8px', fontSize: 11 }}>
              {HEADLINE.map(h => {
                const ch = (model.changed as Array<{ lbl: string }>).some(x => x.lbl === h.short);
                return editing ? (
                  <label key={h.no} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>{h.short}
                    <input className="inp" type="number" min="0" max="50" aria-label={h.short + ' weight'} value={editing[h.no]} onChange={e => setEditing({ ...editing, [h.no]: e.target.value })} style={{ width: 44, height: 20, fontSize: 11, padding: '0 4px' }} /></label>
                ) : <span key={h.no} style={ch ? { color: 'var(--bad-ink)' } : undefined}>{h.short} <b>{model.weights[h.no]}</b></span>;
              })}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 14px 9px', borderTop: '1px solid var(--line)', background: 'var(--card)', fontSize: 11, color: 'var(--muted)' }}>
              {model.changed.length ? <><span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--bad)', flex: 'none' }} /><span>{(model.changed as Array<{ lbl: string; from: number; to: number }>).map((x, i) => <React.Fragment key={x.lbl}>{i ? ' · ' : ''}{x.lbl} <b>{x.from} → {x.to}</b></React.Fragment>)}{' '}{tr('quality.score_2')}{' '}<b>{model.scoreDefault == null ? '—' : model.scoreDefault.toFixed(1)} → {scoreTxt}</b></span></>
                : <span>{tr('quality.default_weights_sum', { v0: HEADLINE.reduce((a, h) => a + model.weights[h.no], 0) })}</span>}
              <div style={{ flexGrow: 1 }} />
              {editing ? <><button className="btn ghost sm" type="button" onClick={() => setEditing(null)}>{tr('quality.cancel')}</button><button className="btn primary sm" type="button" onClick={saveWeights}>{tr('quality.save_weights')}</button></>
                : <button className="btn sm" type="button" onClick={() => setEditing({ ...model.weights })}>{tr('quality.edit_weights')}</button>}
            </div>
            </>}
          </div>

          {offending ? (
            <div className="panel" data-testid="scorecard-offending" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', maxHeight: 260 }}>
              <div className="ph"><span className="lbl">{offending.title}</span><span className="cap">{tr('quality.sc_offending_n', { n: offending.ids.length })}</span><div style={{ flexGrow: 1 }} />
                {offending.no ? <button className="btn ghost sm" type="button" onClick={() => openCheck(offending.no!)}>{tr('quality.open_in_quality')}</button> : null}
                <button className="btn ghost sm" type="button" aria-label={tr('quality.cancel')} onClick={() => setOffending(null)}>×</button></div>
              <div style={{ overflowY: 'auto', fontSize: 12 }}>
                {offending.ids.length ? offending.ids.map(id => {
                  const a = (model.acts || {})[id] || [];
                  return <div key={id} className="tr" data-testid="offending-act" title={tr('quality.sc_open_in_gantt')} onClick={() => toGantt(id)} style={{ gridTemplateColumns: '80px minmax(0, 1fr) minmax(0, 0.8fr)', cursor: 'pointer' }} role="button" tabIndex={0} onKeyDown={keyActivate(() => toGantt(id))}><span className="m">{id}</span><span>{a[0] || ''}</span><span style={{ color: 'var(--muted)' }}>{a[1] || ''}</span></div>;
                }) : <div style={{ padding: '8px 14px', color: 'var(--muted)' }}>{ctx.isDemo ? tr('quality.sc_offending_demo') : tr('quality.sc_offending_none')}</div>}
              </div>
            </div>
          ) : null}
          <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flexGrow: 1, minHeight: 0 }}>
            <div className="ph"><span className="lbl">{tr('quality.reading_the_file')}</span><span className="tag warn"><span className="dot" />{tr('quality.auto_written_review_before_issue')}</span><div style={{ flexGrow: 1 }} /></div>
            <div style={{ padding: '10px 14px 4px', display: 'flex', flexDirection: 'column', gap: 7, fontSize: 12, lineHeight: 1.55, color: 'var(--text-2)' }} data-testid="scorecard-reading">
              <b style={{ fontSize: 13, lineHeight: '18px', color: 'var(--text)' }}>{model.narrative.head}</b>
              {(model.narrative.lines as Array<{ text: string; cites: Array<{ no?: number | string; text: string }> }>).map((l, i) => (
                <span key={i}>{l.text} {l.cites.map((ci, j) => <React.Fragment key={j}>{j ? ' ' : ''}{ci.no ? <button type="button" className="cite" onClick={() => openCheck(ci.no!)}>{ci.text}</button> : <span className="cite">{ci.text}</span>}</React.Fragment>)}</span>
              ))}
            </div>
            <div style={{ flexGrow: 1 }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px 10px', borderTop: '1px solid var(--line)' }}><span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('quality.chips_open_the_metric')}</span><div style={{ flexGrow: 1 }} />
              <button className="btn ghost sm" type="button" onClick={copy}>{tr('quality.copy_to_report')}</button>
              <button className="btn ghost sm" type="button" data-testid="scorecard-markdown" onClick={markdown}>{tr('quality.sc_markdown')}</button>
              <button className="btn ink sm" type="button" onClick={() => { setRunN(n => n + 1); ctx.toast(ctx.isDemo ? tr('quality.demo_reading_rewritten_on_your_own') : tr('quality.reading_rewritten_from', { rev: ctx.meta?.rev })); }}>{tr('quality.rewrite')}</button></div>
          </div>
        </aside>
      </div>
    </div>
  );
}
