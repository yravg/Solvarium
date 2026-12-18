import React from 'react';
import { explainLevelling } from '../../analysis/explain/levellingExplain.js';
import { resourceDependencies } from '../../analysis/gantt/layers.js';
import { showInGantt, Chip, Btn } from './c04kit.jsx';

export default function LevellingSummaryCard({ api, testid = 'lev-explain', compact = false }) {
  const app = api && api.app;
  const project = app && app.project;
  const baseline = app && app.baseline;
  const leveled = app && app.leveled;
  const E = app && app.E;

  const summary = React.useMemo(() => {
    if (!project || !baseline || !leveled || !leveled.S) return null;
    const cal = project.calendars && project.calendars[project.defaultCal];
    const wdBetween = E && E.wdBetween && cal ? (s, f) => E.wdBetween(cal, s, f) : undefined;
    let links = [];
    try {
      links = resourceDependencies(project, leveled) || [];
    } catch {
      links = [];
    }
    return explainLevelling({
      project,
      baseline,
      leveled,
      links,
      fmtDate: app.fmtDate ? (d) => app.fmtDate(d) : undefined,
      wdBetween,
      topN: 10,
    });
  }, [project, baseline, leveled, E, app]);

  if (!summary || !summary.hasLevelling) return null;

  return (
    <div className="c4-lev-sum" data-testid={testid}>
      <div className="c4-lev-sum-head">
        <span className="c4-lev-sum-title">Plain-language levelling summary</span>
        <div className="c4-lev-sum-chips">
          <Chip kind={summary.movedCount > 0 ? 'warn' : 'good'} testid={testid + '-moved'}>
            {summary.movedCount} moved
          </Chip>
          <Chip kind={summary.finishDelay > 0 ? 'bad' : 'good'} testid={testid + '-delay'}>
            {summary.finishDelay > 0 ? `+${summary.finishDelay}d finish delay` : '0d finish delay'}
          </Chip>
          {summary.bottlenecks[0] ? (
            <Chip kind="warn" testid={testid + '-bottleneck'}>
              Bottleneck: {summary.bottlenecks[0].name} ({summary.bottlenecks[0].peakDemand}/{summary.bottlenecks[0].limit})
            </Chip>
          ) : null}
        </div>
      </div>
      <div className="c4-lev-sum-headline" data-testid={testid + '-headline'}>{summary.headline}</div>
      {summary.topMoved.length > 0 ? (
        <div className="c4-lev-sum-list" data-testid={testid + '-list'}>
          <div className="c4-lev-sum-sub">
            Top {summary.topMoved.length} moved activit{summary.topMoved.length === 1 ? 'y' : 'ies'}:
          </div>
          {summary.topMoved.map(item => (
            <div key={item.id} className="c4-lev-sum-row" data-testid={testid + '-row-' + item.id}>
              <div className="c4-exp-col">
                <div className="c4-exp-main">
                  <b>{item.id}</b> {item.name !== item.id ? <span className="c4-muted">({item.name})</span> : null} — {item.summary}.
                </div>
              </div>
              {!compact ? (
                <Btn kind="link" onClick={() => showInGantt(api, [item.id])} data-testid={testid + '-show-' + item.id}>
                  Show
                </Btn>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
      <div className="c4-lev-sum-fix" data-testid={testid + '-fix'}>
        <span><b>Suggested fix:</b> {summary.suggestedFix}</span>
        <span className="c4-lev-sum-actions">
          <Btn kind="link" onClick={() => api.open('F17')} data-testid={testid + '-open-f17'}>Resources (F17)</Btn>
          <Btn kind="link" onClick={() => api.open('F44')} data-testid={testid + '-open-f44'}>Full report (F44)</Btn>
        </span>
      </div>
    </div>
  );
}
