// Local star of the knowledge network: focus in the centre, one-hop neighbours on a ring.
import React from 'react';

export interface BrainNode {
  id: string;
  label: string;
  kind: string;
  degree: number;
  focus?: boolean;
}

export interface BrainEdge {
  s: string;
  t: string;
}

export interface BrainGraph {
  nodes: BrainNode[];
  edges: BrainEdge[];
}

export interface BrainViewProps {
  graph?: BrainGraph | null;
  onFocus: (id: string) => void;
}

const COLOR: Record<string, string> = { project: '#171717', version: '#636363', wbs: '#7D5BA6', activity: '#2F6B4F', resource: '#3E7CB1', scope: '#C88A2D', lesson: '#C2410C' };

export default function BrainView({ graph, onFocus }: BrainViewProps) {
  if (!graph || !graph.nodes.length) return <div style={{ padding: 20, fontSize: 12, color: 'var(--muted)' }}>Building the network…</div>;
  const W = 720, H = 440, cx = W / 2, cy = H / 2;
  const focus = graph.nodes.find(n => n.focus) || graph.nodes[0];
  const ring = graph.nodes.filter(n => n !== focus).slice(0, 40);
  const R = Math.min(W, H) / 2 - 60;
  const pos = new Map<string, [number, number]>([[focus.id, [cx, cy]]]);
  ring.forEach((n, i) => { const a = (i / ring.length) * Math.PI * 2 - Math.PI / 2; pos.set(n.id, [cx + R * Math.cos(a), cy + R * Math.sin(a)]); });
  return (
    <svg data-testid="agent-network" viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: '100%', background: 'var(--panel)' }}>
      {graph.edges.filter(e => pos.has(e.s) && pos.has(e.t)).map((e, i) => {
        const [x1, y1] = pos.get(e.s)!, [x2, y2] = pos.get(e.t)!;
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#D4D4D4" strokeWidth={e.s === focus.id || e.t === focus.id ? 1.4 : 0.6} />;
      })}
      {[focus, ...ring].map(n => {
        const [x, y] = pos.get(n.id)!; const r = n === focus ? 16 : 6 + Math.min(6, n.degree / 4);
        return (
          <g key={n.id} onClick={() => onFocus(n.id)} style={{ cursor: 'pointer' }}>
            <circle cx={x} cy={y} r={r} fill={COLOR[n.kind] || 'var(--dim)'} stroke="var(--panel)" strokeWidth={2} />
            <text x={x} y={y + r + 11} textAnchor="middle" fontSize={n === focus ? 11 : 9} fontFamily="var(--font-mono)" fill="#171717">{n.label.length > 22 ? n.label.slice(0, 21) + '…' : n.label}</text>
          </g>
        );
      })}
    </svg>
  );
}
