import React, { useMemo } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import w3b from '../../i18n/ws/p6Wave3b.json' with { type: 'json' };
import { selectedIds } from '../shell/adapter.js';
import { buildTraceLogic } from './dockPanes.js';
import '../windows/p6Wave3b.css';

addStrings(w3b);

export interface TraceLogicPaneProps {
  app: Record<string, any>;
}

interface TraceNode {
  id: string;
  name: string;
  dur: number;
  tf: number;
  relType?: string;
  lag?: number;
  critical?: boolean;
  driving?: boolean;
}

function TraceCard({ node, selected, onSelect }: { node: TraceNode; selected: boolean; onSelect: (id: string) => void }) {
  const relBadge = node.relType && !selected ? `(${node.relType}${node.lag ? (node.lag > 0 ? `+${node.lag}d` : `${node.lag}d`) : ''})` : '';
  return (
    <button
      type="button"
      className={'p6w3-trace-node' + (node.critical || node.driving ? ' crit' : '') + (selected ? ' sel' : '')}
      data-testid={'p6bp-trace-node-' + node.id}
      onClick={() => onSelect(node.id)}
    >
      <div className="p6w3-mono">
        <b>{node.id}</b> {relBadge}
      </div>
      <div>{node.name}</div>
      <div className="p6w3-mono">{tr('ws.w3b.trace_meta', { dur: node.dur, tf: node.tf })}</div>
    </button>
  );
}

export default function TraceLogicPane({ app }: TraceLogicPaneProps) {
  const ids = selectedIds(app);
  const actId: string = ids[0] || (app.project && app.project.activities && app.project.activities[0] && app.project.activities[0].id) || '';
  const cpm = useMemo(() => {
    try { return app.wsApi().cpm(); } catch { return {}; }
  }, [app]);
  const trace: { selected: TraceNode | null; pred2: TraceNode[]; preds: TraceNode[]; succs: TraceNode[]; succ2: TraceNode[] } = useMemo(() => buildTraceLogic(app.project, actId, cpm), [app.project, actId, cpm]);
  const pick = (id: string) => {
    if (!id) return;
    if (app.wsApi) app.wsApi().select([id]);
    else if (app.setState) app.setState({ selection: id });
  };

  if (!trace.selected) {
    return <div className="p6w3-wrap" data-testid="p6bp-trace-pane" data-feature="PXO53">{tr('ws.w3b.trace_empty')}</div>;
  }

  return (
    <div className="p6w3-trace" data-testid="p6bp-trace-pane" data-feature="PXO53" data-selected={trace.selected.id}>
      {trace.pred2.length ? (
        <div className="p6w3-trace-col">
          <div className="p6w3-mono">{tr('ws.w3b.trace_up', { n: trace.pred2.length })}</div>
          {trace.pred2.slice(0, 6).map((n, i) => <TraceCard key={JSON.stringify([n.id, n.relType, n.lag, i])} node={n} selected={false} onSelect={pick} />)}
        </div>
      ) : null}
      <div className="p6w3-trace-col">
        <div className="p6w3-mono">{tr('ws.w3b.trace_pred', { n: trace.preds.length })}</div>
        {trace.preds.length ? trace.preds.map((n, i) => <TraceCard key={JSON.stringify([n.id, n.relType, n.lag, i])} node={n} selected={false} onSelect={pick} />) : <span className="p6w3-pill">{tr('ws.w3b.none')}</span>}
      </div>
      <div className="p6w3-trace-col">
        <div className="p6w3-mono">{tr('ws.w3b.trace_sel')}</div>
        <TraceCard node={trace.selected} selected onSelect={pick} />
      </div>
      <div className="p6w3-trace-col">
        <div className="p6w3-mono">{tr('ws.w3b.trace_succ', { n: trace.succs.length })}</div>
        {trace.succs.length ? trace.succs.map((n, i) => <TraceCard key={JSON.stringify([n.id, n.relType, n.lag, i])} node={n} selected={false} onSelect={pick} />) : <span className="p6w3-pill">{tr('ws.w3b.none')}</span>}
      </div>
      {trace.succ2.length ? (
        <div className="p6w3-trace-col">
          <div className="p6w3-mono">{tr('ws.w3b.trace_down', { n: trace.succ2.length })}</div>
          {trace.succ2.slice(0, 6).map((n, i) => <TraceCard key={JSON.stringify([n.id, n.relType, n.lag, i])} node={n} selected={false} onSelect={pick} />)}
        </div>
      ) : null}
    </div>
  );
}
