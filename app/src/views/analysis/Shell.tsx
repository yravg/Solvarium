import { useMemo, useState, useEffect } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { setExportStamp, setCalcStamp } from '../../analysis/parity/stamp.ts';
import { headerScore } from '../../analysis/quality/scorecard.ts';
import { activeScheme } from '../../analysis/quality/schemeStore.ts';
import { healthInput } from '../../agent/dcma.js';
import { AREAS, ANALYSIS_TABS } from '../../analysis/context.ts';
import { REGISTRY, loadArea, loadAllAreas } from './areas.lazy.ts';
import { tr, useLocale } from '../../i18n/index.js';
import TermPopover from '../../help/TermPopover.tsx';
import { LazyBody } from '../../workspace/shell/LazyBody.jsx';
import { Skeleton } from '../../design/ui/index.jsx';

export interface AnalysisSub {
  key: string;
  area?: string;
}

export interface AnalysisParity {
  state?: string;
  mismatches?: number | null;
  rev?: string;
  reason?: string;
}

export interface AnalysisMeta {
  rev?: string;
  dataDate?: string;
  source?: string;
  [key: string]: unknown;
}

export interface AnalysisScreenComponent {
  (props: { ctx: AnalysisCtx }): ReactElement | null;
  caption?: (ctx: AnalysisCtx) => ReactNode;
  tags?: (ctx: AnalysisCtx) => ReactNode;
  stripRow?: (ctx: AnalysisCtx) => ReactNode;
}

export interface AnalysisCtx {
  tab: string;
  sub: string;
  isDemo?: boolean;
  demo?: { quality?: { score?: number; level?: string }; [key: string]: unknown };
  project?: Record<string, unknown> | null;
  cpm?: Record<string, unknown> | null;
  healthCpm?: Record<string, unknown> | null;
  healthOpts?: { profile?: string; [key: string]: unknown };
  an?: Record<string, Record<string, unknown> | undefined>;
  meta: AnalysisMeta;
  parity?: AnalysisParity | null;
  calc?: Record<string, unknown> | null;
  openDemo?: () => void;
  v?: {
    agFabInline?: boolean;
    agDrawerOpen?: boolean;
    onAgDrawer?: () => void;
    [key: string]: unknown;
  };
  go?: (tab: string, sub?: string, extra?: Record<string, unknown>) => void;
  demoInputs?: { state?: string; reason?: string };
  retryDemoInputs?: () => void;
  [key: string]: unknown;
}

export interface AnalysisShellProps {
  ctx: AnalysisCtx;
  home?: ReactNode;
  noStrip?: boolean;
}

interface ScoreSummary {
  blocked?: boolean;
  score?: number | null;
  level?: string;
}

// T-08-11: each area's screens are their own chunk (areas.lazy.ts); REGISTRY[area] fills in once the area has loaded.
export { REGISTRY, loadAllAreas };

const Popover = TermPopover as (props: { term: string; testid?: string; children?: ReactNode }) => ReactElement;
const areaRegistry = REGISTRY as Record<string, Record<string, AnalysisScreenComponent> | undefined>;
const areaDefs = AREAS as Record<string, { subs: AnalysisSub[] }>;
const analysisTabIds = ANALYSIS_TABS as string[];

export function componentFor(sub: AnalysisSub | null | undefined): AnalysisScreenComponent | null {
  return sub && sub.area ? (areaRegistry[sub.area] || {})[sub.key] || null : null;
}

function ParityTag({ p }: { p: AnalysisParity }): ReactElement {
  if (p.state === 'passed') return <span className="tag ok" data-testid="parity-tag"><span className="dot" />{tr('shell.parity_passed_mismatches', { mismatches: p.mismatches, rev: p.rev })}</span>;
  if (p.state === 'failed') return <span className="tag bad" data-testid="parity-tag"><span className="dot" />{tr('shell.parity_failed_mismatches', { mismatches: p.mismatches, rev: p.rev })}</span>;
  if (p.state === 'rejected') return <span className="tag bad" data-testid="parity-tag" title={p.reason || ''}><span className="dot" />{tr('shell.parity_rejected', { rev: p.rev })}</span>;
  if (p.state === 'loop') return <span className="tag bad" data-testid="parity-tag" title={p.reason || ''}><span className="dot" />{tr('shell.parity_logic_loop', { rev: p.rev })}</span>;
  return <span className="tag warn" data-testid="parity-tag"><span className="dot" />{tr('shell.parity_not_checked', { rev: p.rev })}</span>;
}

// Current score of what is on screen: the demo's fixed figure (marked, it is no score of the open schedule), the real scorecard composite, "not scored" when nothing is rated, or the loop sentence when scoring is blocked.
function ScoreTag({ ctx }: { ctx: AnalysisCtx }): ReactElement | null {
  const h = useMemo<ScoreSummary | null>(() => {
    if (ctx.isDemo) return { score: ctx.demo?.quality?.score, level: ctx.demo?.quality?.level };
    const { cpm, scheme } = healthInput(ctx, activeScheme(ctx));
    return headerScore(ctx.project, cpm, scheme) as ScoreSummary | null;
  }, [ctx.isDemo, ctx.project, ctx.cpm, ctx.healthCpm, ctx.healthOpts && ctx.healthOpts.profile, ctx.an && ctx.an.quality && ctx.an.quality.scheme]);
  if (!h) return null;
  if (h.blocked) return <span className="tag warn" data-testid="score-tag"><span className="dot" />{tr('shell.score_not_scored')}</span>;
  if (h.score == null) return <span className="tag warn" data-testid="score-tag"><span className="dot" />{tr('shell.score_none')}</span>;
  if (ctx.isDemo) return <span className="tag warn" data-testid="score-tag" title={tr('shell.score_demo_title')}><span className="dot" />{tr('shell.score_tag_demo', { score: h.score.toFixed(1), level: h.level || '—' })}</span>;
  return <span className={'tag ' + (h.score >= 65 ? 'ok' : h.score >= 40 ? 'warn' : 'bad')} data-testid="score-tag"><span className="dot" />{tr('shell.score_tag', { score: h.score.toFixed(1), level: h.level || '—' })}</span>;
}

// Strip under the screen's sub-tabs: caption · spacer · tags · parity badge. The sub-tab pills sit under the ribbon
// (Ribbon.jsx AreaSubs, owner 2026-11-14), so the Projects home, which has only those, draws no strip.
// A screen customises the middle with static `Comp.caption = ctx => node` and `Comp.tags = ctx => node`.
function SubStrip({ ctx, Comp, home }: { ctx: AnalysisCtx; Comp: AnalysisScreenComponent | null; home: boolean }): ReactElement | null {
  const m = ctx.meta;
  if (home) return null;
  return (
    <div className="an-strip" data-testid="analysis-strip">
      {Comp && Comp.caption ? Comp.caption(ctx) : <span className="mono" title={tr('shell.data_date_2', { rev: m.rev, dataDate: m.dataDate, source: m.source })} style={{ fontSize: 10.5, color: 'var(--muted)' }}>{tr('shell.data_date_2', { rev: m.rev, dataDate: m.dataDate, source: m.source })}</span>}
      <div style={{ flexGrow: 1 }} />
      {Comp && Comp.tags ? Comp.tags(ctx) : null}
      {/* AUD2-A1 (decision #11): no screen opens a project by itself; on the built-in sample the demo is one explicit click */}
      {ctx.isDemo && ctx.openDemo && analysisTabIds.includes(ctx.tab) ? <button type="button" className="btn ghost sm" data-testid="an-open-demo" onClick={ctx.openDemo}>{tr('projects.demo_open')}</button> : null}
      <ScoreTag ctx={ctx} />
      <ParityTag p={ctx.isDemo ? { state: 'unknown', mismatches: null, rev: (ctx.parity && ctx.parity.rev) || (ctx.meta && ctx.meta.rev) } : (ctx.parity || {})} />
      {ctx.v && ctx.v.agFabInline ? <button type="button" className="btn ghost sm" data-testid="agent-fab" aria-expanded={ctx.v.agDrawerOpen} onClick={ctx.v.onAgDrawer} aria-label={tr('agentdrawer.agent')} title={tr('agentdrawer.schedule_agent')}><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 2.5l1.3 3.7 3.7 1.3-3.7 1.3L8 12.5 6.7 8.8 3 7.5l3.7-1.3z" /></svg></button> : null}
    </div>
  );
}

// Language lives in Settings (views/LangPick.tsx LangSettings, T-17-01).

// Amber banner on every analysis screen but P6 parity itself while the open version has not passed parity.
function ParityBanner({ ctx }: { ctx: AnalysisCtx }): ReactElement | null {
  const p = ctx.parity;
  if (!p || p.state === 'passed' || !analysisTabIds.includes(ctx.tab) || (ctx.tab === 'assurance' && ctx.sub === 'parity')) return null;
  const revClean = String(p.rev || '').replace(/\s*\(not saved\)\s*/i, ' — unsaved').trim();
  const stateTxt = tr('shell.parity_state_' + (['rejected', 'loop'].includes(p.state || '') ? p.state : 'unknown'));
  const text = p.state === 'failed'
    ? tr('shell.parity_banner_failed', { rev: revClean, n: p.mismatches ?? '?' })
    : tr('shell.parity_banner_other', { rev: revClean, state: stateTxt });
  return (
    <div role="status" data-testid="parity-banner" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, margin: '8px 14px 0', padding: '6px 10px', border: '1px solid var(--warn-line)', borderRadius: 6, background: 'var(--card)', fontSize: 'var(--fs-xs)', lineHeight: 1.5, color: 'var(--warn-ink)' }}>
      <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--warn)', flex: 'none' }} />
      <span title={text} style={{ flexGrow: 1, minWidth: 0, whiteSpace: 'normal', overflowWrap: 'break-word' }}>{text}{' '}</span>
      <Popover term="p6_date_check" testid="parity-banner-help">
        <button type="button" className="btn ghost sm" data-testid="parity-banner-why" onClick={() => ctx.go && ctx.go('assurance', 'parity')}>{tr('shell.open_parity')}</button>
      </Popover>
    </div>
  );
}

// T-22-03: the demo inputs failed to generate. The analysis screen shows this row (PortfolioBoard "Could not read"
// row) instead of a half-filled screen; the schedule itself still opens. Retry re-runs the generator.
function DemoInputsError({ ctx }: { ctx: AnalysisCtx }): ReactElement {
  return (
    <div role="alert" data-testid="demo-inputs-error" style={{ display: 'flex', alignItems: 'center', gap: 10, margin: 14, padding: '10px 14px', borderRadius: 6, background: 'var(--bad-soft)' }}>
      <span className="tag bad"><span className="dot" />{tr('shell.demo_inputs_failed')}</span>
      <span style={{ fontSize: 11, color: 'var(--muted)', flexGrow: 1, minWidth: 0 }}>{ctx.demoInputs?.reason}</span>
      <button type="button" className="btn ghost sm" data-testid="demo-inputs-retry" onClick={ctx.retryDemoInputs}>{tr('projects.retry')}</button>
    </div>
  );
}

// Analysis tab body. `home` renders instead of a registry entry for Projects → Projects (the existing home).
// `noStrip`: the Model ribbon is open and draws its own sub-tab strip (Ribbon.jsx ModelSubs), so this one stays out.
export default function AnalysisShell({ ctx, home, noStrip }: AnalysisShellProps): ReactElement {
  setExportStamp(ctx.meta, ctx.parity);
  setCalcStamp(ctx.calc);
  useLocale(); // re-render every screen when the language changes
  const sub = areaDefs[ctx.tab].subs.find(x => x.key === ctx.sub);
  const Comp = componentFor(sub);
  const [loadErr, setLoadErr] = useState<unknown>(null);
  const [, loaded] = useState(0);
  const waiting = !!(sub && sub.area && !areaRegistry[sub.area]);
  useEffect(() => {
    if (waiting && sub?.area) loadArea(sub.area).then(() => loaded(n => n + 1), (e: unknown) => setLoadErr(e));
  }, [waiting, sub && sub.area]);
  const failed = ctx.demoInputs && ctx.demoInputs.state === 'error' && analysisTabIds.includes(ctx.tab);
  const body = failed ? <DemoInputsError ctx={ctx} /> : Comp ? <Comp ctx={ctx} />
    : waiting ? (loadErr ? <div className="ws-failed" role="alert" data-testid="an-load-failed"><b>{tr('shell.area_load_failed', { name: tr('shell.area_' + ctx.tab) })}</b> <button type="button" className="btn sm" onClick={() => { setLoadErr(null); if (sub?.area) loadArea(sub.area).then(() => loaded(n => n + 1), setLoadErr); }}>{tr('shell.area_retry')}</button></div>
      : <div className="ws-loading" data-testid="an-loading"><Skeleton lines={6} label={tr('shell.area_loading', { name: tr('shell.area_' + ctx.tab) })} /></div>) : home || null;
  return (
    <div className="an">
      {noStrip ? null : <SubStrip ctx={ctx} Comp={Comp} home={body === home && !!home} />}
      {Comp && Comp.stripRow ? Comp.stripRow(ctx) : null}
      {body === home && home ? null : <ParityBanner ctx={ctx} />}
      <div className="an-body"><LazyBody key={ctx.tab + ':' + ctx.sub} name={tr('shell.sub_' + ctx.tab + '_' + ctx.sub)}>{body}</LazyBody></div>
    </div>
  );
}
