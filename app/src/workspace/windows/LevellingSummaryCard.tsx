import React, { useMemo } from 'react';
import { tr, useLocale } from '../../i18n/index.js';
import { explainLevelling } from '../../analysis/explain/levellingExplain.ts';
import { resourceDependencies } from '../../analysis/gantt/layers.ts';
import { showInGantt, Chip, Btn } from './c04kit.tsx';
import type { C04Api } from './c04kit.tsx';

interface LevellingBottleneck {
  name: string;
  peakDemand: number;
  limit: number;
}

interface LevellingMovedItem {
  id: string;
  name: string;
  summary: string;
}

interface LevellingSummary {
  hasLevelling: boolean;
  movedCount: number;
  finishDelay: number;
  bottlenecks: LevellingBottleneck[];
  headline: string;
  topMoved: LevellingMovedItem[];
  suggestedFix: string;
}

export interface LevellingSummaryCardProps {
  api: C04Api & {
    open: (id: string) => void;
    app?: {
      project?: { calendars?: Record<string, unknown>; defaultCal?: string } | null;
      baseline?: unknown;
      leveled?: { S?: unknown } | null;
      E?: { wdBetween?: (cal: unknown, s: number, f: number) => number };
      fmtDate?: (d: number) => string;
    };
  };
  testid?: string;
  compact?: boolean;
}

export default function LevellingSummaryCard({ api, testid = 'lev-explain', compact = false }: LevellingSummaryCardProps) {
  const loc = useLocale();
  const app = api && api.app;
  const project = app && app.project;
  const baseline = app && app.baseline;
  const leveled = app && app.leveled;
  const E = app && app.E;

  const summary = useMemo<LevellingSummary | null>(() => {
    if (!project || !baseline || !leveled || !leveled.S) return null;
    const cal = project.calendars && project.defaultCal ? project.calendars[project.defaultCal] : undefined;
    const wdBetween = E && E.wdBetween && cal ? (s: number, f: number) => E.wdBetween!(cal, s, f) : undefined;
    let links: unknown[] = [];
    try {
      links = (resourceDependencies(project, leveled) as unknown[]) || [];
    } catch {
      links = [];
    }
    return (explainLevelling as (args: Record<string, unknown>) => LevellingSummary | null)({
      project,
      baseline,
      leveled,
      links,
      fmtDate: app?.fmtDate ? (d: number) => app.fmtDate!(d) : undefined,
      wdBetween,
      topN: 10,
    });
  }, [project, baseline, leveled, E, app, loc]);

  if (!summary || !summary.hasLevelling) return null;

  return (
    <div className="c4-lev-sum" data-testid={testid}>
      <div className="c4-lev-sum-head">
        <span className="c4-lev-sum-title">{tr('ws.ph.exp_lev_title')}</span>
        <div className="c4-lev-sum-chips">
          <Chip kind={summary.movedCount > 0 ? 'warn' : 'good'} testid={testid + '-moved'}>
            {tr('ws.ph.exp_lev_moved_chip', { n: summary.movedCount })}
          </Chip>
          <Chip kind={summary.finishDelay > 0 ? 'bad' : 'good'} testid={testid + '-delay'}>
            {summary.finishDelay > 0 ? tr('ws.ph.exp_lev_delay_chip', { d: summary.finishDelay }) : tr('ws.ph.exp_lev_delay_zero')}
          </Chip>
          {summary.bottlenecks[0] ? (
            <Chip kind="warn" testid={testid + '-bottleneck'}>
              {tr('ws.ph.exp_lev_bottleneck_chip', { name: summary.bottlenecks[0].name, peak: summary.bottlenecks[0].peakDemand, limit: summary.bottlenecks[0].limit })}
            </Chip>
          ) : null}
        </div>
      </div>
      <div className="c4-lev-sum-headline" data-testid={testid + '-headline'}>{summary.headline}</div>
      {summary.topMoved.length > 0 ? (
        <div className="c4-lev-sum-list" data-testid={testid + '-list'}>
          <div className="c4-lev-sum-sub">
            {summary.topMoved.length === 1 ? tr('ws.ph.exp_lev_top_one') : tr('ws.ph.exp_lev_top_many', { n: summary.topMoved.length })}
          </div>
          {summary.topMoved.map((item) => (
            <div key={item.id} className="c4-lev-sum-row" data-testid={testid + '-row-' + item.id}>
              <div className="c4-exp-col">
                <div className="c4-exp-main">
                  <b>{item.id}</b> {item.name !== item.id ? <span className="c4-muted">({item.name})</span> : null} — {item.summary}.
                </div>
              </div>
              {!compact ? (
                <Btn kind="link" onClick={() => showInGantt(api, [item.id])} data-testid={testid + '-show-' + item.id}>
                  {tr('ws.ph.exp_lev_show')}
                </Btn>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      <div className="c4-lev-sum-fix" data-testid={testid + '-fix'}>
        <span><b>{tr('ws.ph.exp_suggested_fix')}</b> {summary.suggestedFix}</span>
        <span className="c4-lev-sum-actions">
          <Btn kind="link" onClick={() => api.open('F17')} data-testid={testid + '-open-f17'}>{tr('ws.ph.exp_lev_resources_btn')}</Btn>
          <Btn kind="link" onClick={() => api.open('F44')} data-testid={testid + '-open-f44'}>{tr('ws.ph.exp_lev_full_report_btn')}</Btn>
        </span>
      </div>
    </div>
  );
}
