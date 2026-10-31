// Draws a diagram scene (workspace/logic/diagrams.js) as SVG: boxes, paths, texts. Click selects, double-click opens, the fold glyph of a tree box folds it,
// and (network) a drag from one box to another asks for a link. The export writes the same scene (sceneSvg), so the view and the file never differ.
import React from 'react';

const TONES = { crit: ['#FBEDE8', '#D9482B', '#B4451F'], normal: ['#FBF7EE', '#C9BDA3', '#14332C'], muted: ['#F6F0E2', '#E0D6C2', '#8A8264'] };
const titleMax = (b) => Math.max(8, Math.floor((b.w - 16 - (b.right ? String(b.right).length * 6 + 10 : 0)) / 6.7));
const clip = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

export default function SceneSvg({ scene, scale = 1, prefix = 'dg', onClick, onDouble, onFold, onDragLink, onContext, canDrag = true, margin = 20, title, grid = false }) {
  const ref = React.useRef(null);
  const [rub, setRub] = React.useState(null); // { from, x1, y1, x2, y2 } while dragging a link
  const W = Math.ceil(scene.width + margin * 2), H = Math.ceil(scene.height + margin * 2 + (title ? 22 : 0)), oy = margin + (title ? 22 : 0);

  const toSvg = (e) => { const r = ref.current.getBoundingClientRect(); return { x: (e.clientX - r.left) / scale - margin, y: (e.clientY - r.top) / scale - oy }; };
  const startDrag = (e, b) => {
    if (!onDragLink || !canDrag || b.frame || e.button !== 0 || e.target.closest('[data-fold]')) return;
    const p0 = toSvg(e); let moved = false;
    const onMove = (ev) => { const p = toSvg(ev); if (!moved && Math.hypot(p.x - p0.x, p.y - p0.y) < 6) return; moved = true; setRub({ from: b.id, x1: b.x + b.w, y1: b.y + b.h / 2, x2: p.x, y2: p.y }); };
    const onUp = (ev) => {
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp);
      setRub(null);
      if (!moved) return;
      const n = document.elementFromPoint(ev.clientX, ev.clientY), t = n && n.closest && n.closest('[data-box]');
      if (t && ref.current && ref.current.contains(t) && t.dataset.box !== b.id) onDragLink(b.id, t.dataset.box, { shift: ev.shiftKey, ctrl: ev.ctrlKey || ev.metaKey, alt: ev.altKey });
      const swallow = (c) => { c.stopPropagation(); c.preventDefault(); }; window.addEventListener('click', swallow, true); setTimeout(() => window.removeEventListener('click', swallow, true), 0);
    };
    window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp);
  };

  return (
    <svg ref={ref} data-testid={prefix + '-svg'} data-boxes={scene.boxes.length} width={W * scale} height={H * scale} viewBox={'0 0 ' + W + ' ' + H} onContextMenu={onContext ? (e) => { e.preventDefault(); onContext(null, e); } : undefined} style={{ display: 'block', background: 'var(--panel)', userSelect: 'none' }} role="img" aria-label={title || scene.kind}>
      <defs>
        <marker id={prefix + '-ar'} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="var(--dim)" /></marker>
        <marker id={prefix + '-arc'} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="var(--bad)" /></marker>
      </defs>
      {grid ? <pattern id={prefix + '-grid'} width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="var(--track)" strokeWidth="0.6" /></pattern> : null}
      {grid ? <rect data-testid={prefix + '-grid'} x="0" y="0" width={W} height={H} fill={'url(#' + prefix + '-grid)'} pointerEvents="none" /> : null}
      {title ? <text x={margin} y={margin + 6} fontSize="13" fontWeight="700" fill="var(--ink)">{title}</text> : null}
      <g transform={'translate(' + margin + ',' + oy + ')'}>
        {(scene.paths || []).map(p => (
          <g key={p.id} data-testid={prefix + '-edge-' + p.id} data-critical={p.crit ? '1' : '0'} data-traced={p.traced ? '1' : '0'}>
            <path d={p.d} fill="none" stroke={p.traced ? 'var(--ink)' : p.crit ? 'var(--bad)' : '#9A9078'} strokeWidth={p.traced ? 2.6 : p.crit ? 1.6 : 1.1} strokeDasharray={p.dash ? '4 3' : undefined} markerEnd={p.arrow ? 'url(#' + prefix + (p.crit ? '-arc' : '-ar') + ')' : undefined} />
            {p.label ? <text x={p.lx} y={p.ly} fontSize="9" fill="var(--dim)" textAnchor="middle">{p.label}</text> : null}
          </g>))}
        {(scene.boxes || []).map(b => {
          const t = TONES[b.tone] || TONES.normal;
          return (
            <g key={b.id + (b.role || '')} data-box={b.id} data-frame={b.frame ? '1' : undefined} data-testid={prefix + '-box-' + b.id} data-tone={b.tone} data-selected={b.selected ? '1' : '0'} data-traced={b.traced ? '1' : '0'} style={{ cursor: onDragLink && canDrag ? 'grab' : 'pointer' }}
              onPointerDown={(e) => startDrag(e, b)} onContextMenu={onContext ? (e) => { e.preventDefault(); e.stopPropagation(); onContext(b, e); } : undefined} onClick={() => onClick && onClick(b)} onDoubleClick={() => onDouble && onDouble(b)}>
              <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={b.rx != null ? b.rx : 6} fill={b.frame ? 'rgba(20,51,44,.035)' : b.fill || t[0]} stroke={b.selected ? 'var(--ink)' : b.traced ? '#2F6B4F' : t[1]} strokeWidth={b.selected ? 2.2 : b.traced ? 1.8 : 1.2} />
              <text x={b.x + 8} y={b.y + 16} fontSize="11" fontWeight="700" fill={t[2]} fontFamily="var(--font-mono)">
                {b.fold ? <tspan data-fold={b.id} data-testid={prefix + '-fold-' + b.id} style={{ cursor: 'pointer' }} onClick={(e) => { e.stopPropagation(); onFold && onFold(b); }}>{b.fold === 'open' ? '▾ ' : '▸ '}</tspan> : null}{clip(b.title, titleMax(b))}
              </text>
              {b.right ? <text x={b.x + b.w - 8} y={b.y + 16} fontSize="10" fill="var(--dim)" textAnchor="end" fontFamily="var(--font-mono)">{clip(b.right, 14)}</text> : null}
              {b.sub ? <text x={b.x + 8} y={b.y + 30} fontSize="10" fill="var(--text-2)">{clip(b.sub, 30)}</text> : null}
              {(b.lines || []).slice(0, 2).map((l, i) => (l ? <text key={i} x={b.x + 8} y={b.y + 42 + i * 12} fontSize="9.5" fill="var(--dim)" fontFamily="var(--font-mono)">{clip(l, 34)}</text> : null))}
            </g>);
        })}
        {(scene.texts || []).map((t, i) => <text key={i} x={t.x} y={t.y} fontSize={t.size || 10} fill={t.color || 'var(--dim)'} textAnchor={t.anchor}>{t.s}</text>)}
        {rub ? <g pointerEvents="none"><path data-testid={prefix + '-rubber'} d={'M' + rub.x1 + ',' + rub.y1 + ' L' + rub.x2 + ',' + rub.y2} stroke="#3E7CB1" strokeWidth="2" strokeDasharray="5 4" fill="none" /><circle cx={rub.x2} cy={rub.y2} r="4" fill="#3E7CB1" /></g> : null}
      </g>
    </svg>
  );
}
