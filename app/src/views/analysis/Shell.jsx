import React, { useMemo } from 'react';
import { headerScore } from '../../analysis/quality/scorecard.js';
import { AREAS } from '../../analysis/context.js';
import parity from './parity/index.js';
import quality from './quality/index.js';
import forensics from './forensics/index.js';
import timecost from './timecost/index.js';
import risk from './risk/index.js';
import reports from './reports/index.js';
import projects from './projects/index.js';
import { tr, useLocale, setLocale, LOCALES, isFallback } from '../../i18n/index.js';

export const REGISTRY = { parity, quality, forensics, timecost, risk, reports, projects };

export function componentFor(sub) {
  return sub && sub.area ? (REGISTRY[sub.area] || {})[sub.key] || null : null;
}

function ParityTag({ p }) {
  if (p.state === 'passed') return <span className="tag ok" data-testid="parity-tag"><span className="dot" />{tr('shell.parity_passed_mismatches', { mismatches: p.mismatches, rev: p.rev })}</span>;
  if (p.state === 'failed') return <span className="tag bad" data-testid="parity-tag"><span className="dot" />{tr('shell.parity_failed_mismatches', { mismatches: p.mismatches, rev: p.rev })}</span>;
  if (p.state === 'rejected') return <span className="tag bad" data-testid="parity-tag" title={p.reason || ''}><span className="dot" />{tr('shell.parity_rejected', { rev: p.rev })}</span>;
  if (p.state === 'loop') return <span className="tag bad" data-testid="parity-tag" title={p.reason || ''}><span className="dot" />{tr('shell.parity_logic_loop', { rev: p.rev })}</span>;
  return <span className="tag warn" data-testid="parity-tag"><span className="dot" />{tr('shell.parity_not_checked', { rev: p.rev })}</span>;
}

// Current score of what is on screen: the demo's figure, the real scorecard composite, or "not scored" on a loop.
function ScoreTag({ ctx }) {
  const h = useMemo(() => (ctx.isDemo ? { score: ctx.demo.quality.score, level: ctx.demo.quality.level } : headerScore(ctx.project, ctx.cpm)), [ctx.isDemo, ctx.project, ctx.cpm]);
  if (!h) return null;
  if (h.blocked || h.score == null) return <span className="tag warn" data-testid="score-tag"><span className="dot" />{tr('shell.score_not_scored')}</span>;
  return <span className={'tag ' + (h.score >= 65 ? 'ok' : h.score >= 40 ? 'warn' : 'bad')} data-testid="score-tag"><span className="dot" />{tr('shell.score_tag', { score: h.score.toFixed(1), level: h.level || '—' })}</span>;
}

// Sub-tab strip as every analysis artboard draws it: [area label] · cream seg · caption · spacer · tags · parity badge.
// A screen customises the middle with static `Comp.caption = ctx => node` and `Comp.tags = ctx => node`.
function SubStrip({ ctx, Comp }) {
  const area = AREAS[ctx.tab];
  const sub = area.subs.find(x => x.key === ctx.sub);
  const m = ctx.meta;
  return (
    <div className="an-strip" data-testid="analysis-strip">
      {sub.lbl ? <span className="lbl">{tr('shell.area_' + ctx.tab)}</span> : null}
      <div className="seg">
        {area.subs.map(x => <button key={x.key} onClick={() => ctx.go(ctx.tab, x.key)} className={'pill' + (x.key === ctx.sub ? ' on' : '')} data-testid={'sub-' + x.key}>{tr('shell.sub_' + ctx.tab + '_' + x.key)}</button>)}
      </div>
      {Comp && Comp.caption ? Comp.caption(ctx) : <span className="mono" style={{ fontSize: 10.5, color: '#5C6B60' }}>{tr('shell.data_date_2', { rev: m.rev, dataDate: m.dataDate, source: m.source })}</span>}
      <div style={{ flexGrow: 1 }} />
      {Comp && Comp.tags ? Comp.tags(ctx) : null}
      <ScoreTag ctx={ctx} />
      <ParityTag p={ctx.parity} />
      <LangPick />
    </div>
  );
}

// F40 language picker: each language in its own name. Locales without a table show English and say so.
function LangPick() {
  const loc = useLocale();
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      {isFallback(loc) ? <span className="tag warn" data-testid="lang-fallback" title={tr('shell.fallback_title')}><span className="dot" />{tr('shell.english_fallback')}</span> : null}
      <select className="mono" aria-label={tr('shell.language')} data-testid="lang-pick" value={loc} onChange={e => setLocale(e.target.value)}
        style={{ height: 22, fontSize: 10.5, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--text)' }}>
        {LOCALES.map(l => <option key={l.code} value={l.code} lang={l.code}>{l.name}</option>)}
      </select>
    </span>
  );
}

// Analysis tab body. `home` renders instead of a registry entry for Projects → Projects (the existing home).
export default function AnalysisShell({ ctx, home }) {
  useLocale(); // re-render every screen when the language changes
  const Comp = componentFor(AREAS[ctx.tab].subs.find(x => x.key === ctx.sub));
  return (
    <div className="an">
      <SubStrip ctx={ctx} Comp={Comp} />
      <div className="an-body">{Comp ? <Comp ctx={ctx} /> : home || null}</div>
    </div>
  );
}
