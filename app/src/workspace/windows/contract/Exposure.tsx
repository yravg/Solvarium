// Contract tab, Exposure (CT-07): LD exposure now (per milestone, live schedule), per update period (saved versions) and per saved scenario.
// Thin view: the numbers come from analysis/contract/exposure.js (milestoneView joins the three LD sources); nothing here edits the schedule.
import React, { useEffect, useMemo, useState } from 'react';
import type { ButtonHTMLAttributes } from 'react';
import type { Ct01Context } from './useCt01.ts';
import { EmptyState, KpiBand, KpiTile, Meter, Section, Skeleton, StatusPill, Table, Th } from '../../../design/ui';
import { addStrings } from '../../../i18n/index.js';
import S from '../../../i18n/ws/contractExposure.json' with { type: 'json' };
import { exposureFor, exposureByPeriod, exposureByScenario, exposureSummary, forecastOf, toExposureMilestones } from '../../../analysis/contract/exposure.ts';
import { milestoneView } from '../../../analysis/contract/view.ts';
import { baseOf, inputsFor } from '../../../analysis/timecost/model.js';
import { wholeKey } from '../../../analysis/timecost/costs.js';
import { loadRegister, contractCalendar } from '../../../analysis/forensics/eot.js';
import { prep, dmy } from '../../../analysis/forensics/rev.js';
import { projectKey } from '../../../analysis/forensics/stores.js';
import { loadRevisions } from '../../../views/analysis/forensics/useRevisions.js';
import { useAppRev } from '../c04kit.tsx';
addStrings(S);

const TONE: Record<string, string> = { 'on time': 'ok', late: 'warn', capped: 'bad', 'no forecast': 'none' };
const msg = (e: unknown): string => (e instanceof Error && e.message) || String(e);

type ExposureMilestone = ReturnType<typeof toExposureMilestones>[number];
type ExposureReport = ReturnType<typeof exposureFor>;
type PeriodExposure = ReturnType<typeof exposureByPeriod>[number];
type ScenarioExposure = ReturnType<typeof exposureByScenario>[number];

export type ExposureCtx = Ct01Context;

interface ExposureAppLike {
  analysisCtx?: (vals: unknown) => { startDate: string; [k: string]: unknown };
  renderVals?: () => unknown;
  scenarios?: { name: string; project?: { calendars?: unknown; [k: string]: unknown } }[];
  [k: string]: unknown;
}

interface LiveModelResult {
  error?: string;
  actx?: Parameters<typeof loadRevisions>[0];
  ms?: ExposureMilestone[];
  cal?: { name?: string; [k: string]: unknown };
  live?: ExposureReport;
  warnings?: string[];
  scenarios?: (ScenarioExposure | { name: string; error: string })[];
}

// everything the section reads from the open schedule; shortcut: the live and scenario forecasts use the day-grid CPM (prep), not the Spider profile; upgrade if the two ever differ for LD dates
function liveModel(ctx: Ct01Context): LiveModelResult {
  const { api, ct01 } = ctx, app = api.app as ExposureAppLike, project = api.project() as { calendars?: unknown; [k: string]: unknown };
  const actx = app.analysisCtx!(app.renderVals!()) as unknown as Parameters<typeof loadRevisions>[0] & { startDate: string };
  const inputs = inputsFor(baseOf(actx)), reg = loadRegister(projectKey(actx), project, actx.startDate) as { calendar?: { name?: string } } | null;
  const cal = (reg && reg.calendar) || (contractCalendar(project, actx.startDate) as { name?: string });
  const view = milestoneView(project, inputs, reg, ct01) as { warnings?: string[] }, ms = toExposureMilestones(view as Parameters<typeof toExposureMilestones>[0], wholeKey(inputs) as string);
  const solved = prep({ project, startDate: actx.startDate, label: ctx.t('ws.ct.exposure.live') });
  const live = exposureFor({ milestones: ms, forecast: forecastOf(solved, ms) as Record<string, string | number>, calendar: cal });
  const scenarios = (app.scenarios || []).filter((s) => s && s.project).map((s) => {
    try {
      const sp = prep({ project: { ...s.project!, calendars: s.project!.calendars || project.calendars }, startDate: actx.startDate, label: s.name });
      return { name: s.name, forecast: forecastOf(sp, ms) as Record<string, string | number> };
    } catch (e) { return { name: s.name, error: msg(e) }; }
  });
  const okScens = scenarios.filter((s): s is { name: string; forecast: Record<string, string | number> } => !('error' in s));
  const priced = exposureByScenario(okScens, ms, cal);
  return { actx, ms, cal, live, warnings: view.warnings || [], scenarios: scenarios.map((s) => ('error' in s ? { name: s.name, error: s.error! } : priced.shift()!)) };
}

export default function Exposure({ ctx }: { ctx: ExposureCtx }) {
  const { t } = ctx, api = ctx.api as ExposureCtx['api'] & { role?: () => string };
  const ct01 = ctx.ct01 as { agreement?: { currency?: string }; [k: string]: unknown } | null;
  const rev = useAppRev(api), cur = (ct01 && ct01.agreement && ct01.agreement.currency) || '';
  const m = useMemo<LiveModelResult>(() => { try { return api.project?.() ? liveModel(ctx) : { error: t('ws.fx2.no_project') }; } catch (e) { return { error: msg(e) }; } }, [rev, ct01]); // eslint-disable-line react-hooks/exhaustive-deps
  const [revs, setRevs] = useState<{ tia?: boolean; [k: string]: unknown }[] | null>(null), [sel, setSel] = useState('live');
  useEffect(() => {
    if (!m.actx) return undefined;
    let dead = false;
    loadRevisions(m.actx).then((r: { tia?: boolean }[]) => { if (!dead) setRevs(r.filter((x) => !x.tia)); }, () => { if (!dead) setRevs([]); });
    return () => { dead = true; };
  }, [m.actx]);
  const periods = useMemo<PeriodExposure[] | { error: string } | null>(() => {
    if (!m.ms || !revs || revs.length < 2) return null;
    try { return exposureByPeriod(revs as Parameters<typeof exposureByPeriod>[0], m.ms, m.cal as Parameters<typeof exposureByPeriod>[2]); } catch (e) { return { error: msg(e) }; }
  }, [revs, m]);

  const fmt = (n: number | null | undefined): string => (n == null ? '—' : n.toLocaleString('en-GB', { maximumFractionDigits: 0 }) + (cur ? ' ' + cur : ''));
  const pct = (n: number | null | undefined): string => (n == null ? '—' : n.toLocaleString('en-GB', { maximumFractionDigits: 1 }) + ' %');
  if (m.error || !m.live || !m.cal) return <div role="alert" className="c4-note c4-bad" data-testid="ct-exposure-error">{t('ws.ct.exposure.error', { m: m.error })}</div>;

  const pe: PeriodExposure[] | null = periods && !('error' in periods) ? periods : null;
  const scList = m.scenarios || [];
  const scPick = sel[0] === 's' ? scList[+sel.slice(1)] : undefined;
  const shown: ExposureReport & { label?: string; name?: string } = sel === 'live' ? m.live : sel[0] === 'p' ? (pe && pe[+sel.slice(1)]) || m.live : (scPick && !('error' in scPick) ? scPick : m.live);
  const sum = exposureSummary(shown);
  const label = sel === 'live' ? t('ws.ct.exposure.view_live') : sel[0] === 'p' ? t('ws.ct.exposure.view_p', { n: shown.label }) : t('ws.ct.exposure.view_s', { n: shown.name });
  const pick = (id: string, name: string): ButtonHTMLAttributes<HTMLButtonElement> & Record<string, unknown> => ({ type: 'button', className: 'btn ghost sm', 'aria-pressed': sel === id, 'aria-label': t('ws.ct.exposure.pick', { n: name }), onClick: () => setSel(id), 'data-testid': 'ct-exposure-pick-' + id });
  const barMax = (list: { total: number }[]) => Math.max(1, ...list.map((x) => x.total));
  const nothing = !m.live.rows.length && !m.live.drafts.length;

  return (
    <div data-testid="ct-sec-exposure" style={{ display: 'grid', gap: 12 }}>
      {(m.warnings || []).map((w) => <StatusPill key={w} tone="warn" testid="ct-exposure-warning">{t('ws.ct.exposure.warn', { m: w })}</StatusPill>)}
      <KpiBand cols={4} label={t('ws.ct.exposure.k.total')} testid="ct-exposure-kpis">
        <KpiTile label={t('ws.ct.exposure.k.total')} value={fmt(sum.total)} tone={sum.capped ? 'bad' : sum.total > 0 ? 'warn' : undefined} hero testid="ct-exposure-total" />
        <KpiTile label={t('ws.ct.exposure.k.cap')} value={pct(sum.pctCapUsed)} note={sum.capTotal ? t('ws.ct.exposure.k.cap_n', { c: fmt(sum.capTotal) }) : t('ws.ct.exposure.k.cap_none')} testid="ct-exposure-cap" />
        <KpiTile label={t('ws.ct.exposure.k.late')} value={`${sum.late} / ${shown.rows.length}`} note={t('ws.ct.exposure.k.late_n', { n: sum.capped })} testid="ct-exposure-late" />
        <KpiTile label={t('ws.ct.exposure.k.drafts')} value={sum.drafts} note={t('ws.ct.exposure.k.drafts_n')} testid="ct-exposure-drafts" />
      </KpiBand>
      <div className="c4-note" data-testid="ct-exposure-basis">{t('ws.ct.exposure.basis', { cal: m.cal.name || t('ws.ct.exposure.cal_default') })}</div>

      {nothing ? (
        <EmptyState title={t('ws.ct.exposure.empty_t')} body={t('ws.ct.exposure.empty_b')} testid="ct-exposure-empty">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button type="button" className="btn primary sm" data-testid="ct-exposure-goto-ms" onClick={() => ctx.openSection('milestones')}>{t('ws.ct.cta_milestones')}</button>
            {!ct01 && <button type="button" className="btn sm" data-testid="ct-exposure-goto-agreement" onClick={() => ctx.openSection('agreement')}>{t('ws.ct.cta_agreement')}</button>}
            {!ct01 && api.role?.() !== 'viewer' && <button type="button" className="btn sm" data-testid="ct-exposure-load-sample" onClick={() => ctx.loadSample()}>{t('ws.ct.cta_sample')}</button>}
          </div>
        </EmptyState>
      ) : (
        <Section title={t('ws.ct.exposure.ms_title')} meta={label} actions={sel === 'live' ? null : <button type="button" className="btn sm" onClick={() => setSel('live')} data-testid="ct-exposure-back">{t('ws.ct.exposure.back')}</button>} testid="ct-exposure-ms">
          <Table label={t('ws.ct.exposure.ms_label')} dense testid="ct-exposure-ms-table">
            <thead><tr><Th>{t('ws.ct.exposure.c.ms')}</Th><Th>{t('ws.ct.exposure.c.due')}</Th><Th>{t('ws.ct.exposure.c.fc')}</Th><Th num>{t('ws.ct.exposure.c.late')}</Th><Th num>{t('ws.ct.exposure.c.rate')}</Th><Th num>{t('ws.ct.exposure.c.cap')}</Th><Th num>{t('ws.ct.exposure.c.exp')}</Th><Th num>{t('ws.ct.exposure.c.pct')}</Th><Th>{t('ws.ct.exposure.c.st')}</Th></tr></thead>
            <tbody>{shown.rows.map((r) => (
              <tr key={r.id} data-testid={'ct-exposure-row-' + r.id}>
                <td title={r.name}><b>{r.id}</b> {r.name}</td><td>{dmy(r.due)}</td><td>{dmy(typeof r.forecast === 'string' ? r.forecast : null)}</td>
                <td className="num">{r.daysLate == null ? '—' : r.daysLate}</td>
                <td className="num">{r.rate == null ? '—' : fmt(r.rate) + ' ' + t(r.unit === 'week' ? 'ws.ct.exposure.per_week' : 'ws.ct.exposure.per_day')}</td>
                <td className="num">{r.cap == null ? t('ws.ct.exposure.uncapped') : fmt(r.cap)}</td><td className="num"><b>{fmt(r.exposure)}</b></td><td className="num">{pct(r.pctCap)}</td>
                <td><StatusPill tone={TONE[r.status]} title={r.status === 'no forecast' ? t('ws.ct.exposure.no_forecast_why') : undefined}>{t('ws.ct.exposure.st.' + r.status.replace(' ', '_'))}</StatusPill></td>
              </tr>))}</tbody>
          </Table>
        </Section>)}

      {m.live.drafts.length ? (
        <Section title={t('ws.ct.exposure.drafts_title')} testid="ct-exposure-draft-list">
          <Table label={t('ws.ct.exposure.drafts_label')} dense>
            <tbody>{m.live.drafts.map((d) => <tr key={d.id} data-testid={'ct-exposure-draft-' + d.id}><td><b>{d.id}</b> {d.name}</td><td><StatusPill tone="warn">{t('ws.ct.exposure.drafts_note')}</StatusPill></td></tr>)}</tbody>
          </Table>
        </Section>) : null}

      <Section title={t('ws.ct.exposure.p_title')} testid="ct-exposure-periods">
        {!revs ? <Skeleton lines={3} label={t('ws.ct.exposure.loading')} /> : periods && 'error' in periods ? <div role="alert" className="c4-note c4-bad" data-testid="ct-exposure-period-error">{t('ws.ct.exposure.p_error', { m: periods.error })}</div>
          : !pe ? <EmptyState title={t('ws.ct.exposure.p_empty_t')} body={t('ws.ct.exposure.p_empty_b')} testid="ct-exposure-period-empty" /> : (<>
            <div className="c4-note">{t('ws.ct.exposure.p_basis')}</div>
            <Table label={t('ws.ct.exposure.p_label')} dense testid="ct-exposure-period-table">
              <thead><tr><Th>{t('ws.ct.exposure.c.period')}</Th><Th>{t('ws.ct.exposure.c.finish')}</Th><Th num>{t('ws.ct.exposure.c.exp')}</Th><Th num>{t('ws.ct.exposure.c.pct')}</Th><Th>{t('ws.ct.exposure.c.trend')}</Th></tr></thead>
              <tbody>{pe.map((p, i) => { const s = exposureSummary(p); return (
                <tr key={i} data-testid={'ct-exposure-period-' + i}>
                  <td><button {...pick('p' + i, p.label)}>{p.label}</button></td><td>{dmy(p.finish)}</td><td className="num">{fmt(p.total)}</td><td className="num">{pct(s.pctCapUsed)}</td>
                  <td style={{ minWidth: 90 }}><Meter value={p.total} max={s.capTotal || barMax(pe)} tone={s.capped ? 'bad' : undefined} label={p.label + ' ' + fmt(p.total)} /></td>
                </tr>); })}</tbody>
            </Table></>)}
      </Section>

      <Section title={t('ws.ct.exposure.s_title')} testid="ct-exposure-scenarios">
        {!scList.length ? <EmptyState title={t('ws.ct.exposure.s_empty_t')} body={t('ws.ct.exposure.s_empty_b')} testid="ct-exposure-scen-empty" /> : (<>
          <div className="c4-note">{t('ws.ct.exposure.s_basis')}</div>
          <Table label={t('ws.ct.exposure.s_label')} dense testid="ct-exposure-scen-table">
            <thead><tr><Th>{t('ws.ct.exposure.c.scen')}</Th><Th num>{t('ws.ct.exposure.c.exp')}</Th><Th num>{t('ws.ct.exposure.c.delta')}</Th><Th num>{t('ws.ct.exposure.c.pct')}</Th></tr></thead>
            <tbody>{scList.map((s, i) => 'error' in s
              ? <tr key={i} data-testid={'ct-exposure-scen-' + i}><td title={s.name}>{s.name}</td><td colSpan={3}><StatusPill tone="warn">{t('ws.ct.exposure.s_fail', { m: s.error })}</StatusPill></td></tr>
              : (<tr key={i} data-testid={'ct-exposure-scen-' + i}>
                <td><button {...pick('s' + i, s.name)}>{s.name}</button></td><td className="num">{fmt(s.total)}</td>
                <td className="num" data-testid={'ct-exposure-scen-delta-' + i}>{(s.total - m.live!.total > 0 ? '+' : '') + fmt(s.total - m.live!.total)}</td><td className="num">{pct(exposureSummary(s).pctCapUsed)}</td>
              </tr>))}</tbody>
          </Table></>)}
      </Section>
    </div>
  );
}
