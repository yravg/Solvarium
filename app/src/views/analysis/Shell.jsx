import React from 'react';
import { AREAS } from '../../analysis/context.js';
import parity from './parity/index.js';
import quality from './quality/index.js';
import forensics from './forensics/index.js';
import timecost from './timecost/index.js';
import risk from './risk/index.js';
import reports from './reports/index.js';
import projects from './projects/index.js';

export const REGISTRY = { parity, quality, forensics, timecost, risk, reports, projects };

export function componentFor(sub) {
  return sub && sub.area ? (REGISTRY[sub.area] || {})[sub.key] || null : null;
}

function ParityTag({ p }) {
  if (p.state === 'passed') return <span className="tag ok" data-testid="parity-tag"><span className="dot" />Parity passed · {p.mismatches} mismatches · {p.rev}</span>;
  if (p.state === 'failed') return <span className="tag bad" data-testid="parity-tag"><span className="dot" />Parity failed · {p.mismatches} mismatches · {p.rev}</span>;
  if (p.state === 'rejected') return <span className="tag bad" data-testid="parity-tag" title={p.reason || ''}><span className="dot" />Parity rejected · {p.rev}</span>;
  if (p.state === 'loop') return <span className="tag bad" data-testid="parity-tag" title={p.reason || ''}><span className="dot" />Parity: logic loop · {p.rev}</span>;
  return <span className="tag warn" data-testid="parity-tag"><span className="dot" />Parity not checked · {p.rev}</span>;
}

// Sub-tab strip as every analysis artboard draws it: [area label] · cream seg · caption · spacer · tags · parity badge.
// A screen customises the middle with static `Comp.caption = ctx => node` and `Comp.tags = ctx => node`.
function SubStrip({ ctx, Comp }) {
  const area = AREAS[ctx.tab];
  const sub = area.subs.find(x => x.key === ctx.sub);
  const m = ctx.meta;
  return (
    <div className="an-strip" data-testid="analysis-strip">
      {sub.lbl ? <span className="lbl">{area.label}</span> : null}
      <div className="seg">
        {area.subs.map(x => <button key={x.key} onClick={() => ctx.go(ctx.tab, x.key)} className={'pill' + (x.key === ctx.sub ? ' on' : '')} data-testid={'sub-' + x.key}>{x.label}</button>)}
      </div>
      {Comp && Comp.caption ? Comp.caption(ctx) : <span className="mono" style={{ fontSize: 10.5, color: '#5C6B60' }}>{m.rev} · data date {m.dataDate} · {m.source}</span>}
      <div style={{ flexGrow: 1 }} />
      {Comp && Comp.tags ? Comp.tags(ctx) : null}
      <ParityTag p={ctx.parity} />
    </div>
  );
}

// Analysis tab body. `home` renders instead of a registry entry for Projects → Projects (the existing home).
export default function AnalysisShell({ ctx, home }) {
  const Comp = componentFor(AREAS[ctx.tab].subs.find(x => x.key === ctx.sub));
  return (
    <div className="an">
      <SubStrip ctx={ctx} Comp={Comp} />
      <div className="an-body">{Comp ? <Comp ctx={ctx} /> : home || null}</div>
    </div>
  );
}
