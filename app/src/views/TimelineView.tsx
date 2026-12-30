// @ts-nocheck
import React from 'react';
import { tr } from '../i18n/index.js';

const mono = "var(--font-mono)";

// Two looks over the same layout: the AIRL cream look, and a PlanLab-style
// Time-Location look (white grid, violet activity blocks, red critical blocks,
// dark lane header, name-first labels, legend strip under the chart).
export const TL_THEMES = {
  airl: { bg: '#FFFFFF', head: '#F7F7F7', headText: '#171717', headSub: '#6B6B6B', line: '#D4D4D4', band: '#EDE3D0', grid: null,
    barFill: (b) => b.fill, ghostFill: (g) => g.fill, barText: '#FFFFFF', critText: '#FFFFFF', msText: '#171717', nameFirst: false, start: '#171717', finish: '#B4451F', sel: '#171717', laneAlt: 0.025 },
  planlab: { bg: '#FFFFFF', head: '#1F2D3D', headText: '#FFFFFF', headSub: '#B9C4D0', line: '#E3E3E3', band: '#F5F5F5', grid: '#ECECEC',
    barFill: (b) => (b.isCrit ? '#E8636F' : '#6D5DE7'), ghostFill: () => '#6D5DE7', barText: '#FFFFFF', critText: '#171717', msText: '#1F2D3D', nameFirst: true, start: '#1F2D3D', finish: '#E8636F', sel: '#111111', laneAlt: 0.02 },
};

// Serialize the timeline SVG → canvas → PNG download.
export function exportTimelinePng(filename = 'timeline.png') {
  const svg = document.getElementById('tl-svg');
  if (!svg) return;
  const w = +svg.getAttribute('width'), h = +svg.getAttribute('height');
  const clone = svg.cloneNode(true);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.style.fontFamily = "var(--font-sans)";
  const xml = new XMLSerializer().serializeToString(clone);
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
  const img = new Image();
  img.onload = () => {
    const scale = Math.min(2, Math.max(1, 4000 / Math.max(w, h)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(w * scale); canvas.height = Math.ceil(h * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale); ctx.drawImage(img, 0, 0);
    URL.revokeObjectURL(url);
    canvas.toBlob(blob => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = filename; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }, 'image/png');
  };
  img.onerror = () => URL.revokeObjectURL(url);
  img.src = url;
}

export default function TimelineView({ v }: Record<string, any>) {
  const L = v.gtTl;
  if (!L) return null;
  const { lanes, bars, ghosts, links, ticks, hlines, bands, hists, dims } = L;
  const sel = v.gtTlSel;
  const T = TL_THEMES[v.gtTlTheme] || TL_THEMES.airl;
  const onSel = v.gtTlSelect;
  const bodyTop = dims.headH, bodyBottom = dims.headH + dims.bodyH;
  const rightX = dims.totalW;
  return (
    <div style={{ position: 'relative', width: dims.totalW, height: dims.totalH }}>
      {/* full drawing (also the PNG export source) */}
      <svg id="tl-svg" width={dims.totalW} height={dims.totalH} style={{ position: 'absolute', left: 0, top: 0, display: 'block', fontFamily: mono }}>
        <defs>
          <marker id="tlArrG" viewBox="0 0 8 8" refX="6.5" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" fill="var(--dim)" /></marker>
          <marker id="tlArrR" viewBox="0 0 8 8" refX="6.5" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" fill="var(--bad)" /></marker>
        </defs>
        <rect x="0" y="0" width={dims.totalW} height={dims.totalH} fill={T.bg} />
        {/* weekend bands + grid */}
        <g pointerEvents="none">{bands.map(b => <rect key={b.key} x={dims.axisW} y={b.y} width={rightX - dims.axisW} height={b.h} fill={T.band} />)}
        {hlines.map(h => <line key={h.key} x1={dims.axisW} y1={h.y} x2={rightX} y2={h.y} stroke={T.grid || h.color} strokeWidth="1" />)}
        {/* lane backgrounds + separators (drawn in the SVG so the PNG has them) */}
        {lanes.map((ln, i) => (
          <g key={'lane' + ln.key}>
            {i % 2 === 1 ? <rect x={ln.x} y={bodyTop} width={ln.w} height={dims.bodyH} fill={T.start} fillOpacity={T.laneAlt} /> : null}
            <line x1={ln.x} y1={0} x2={ln.x} y2={bodyBottom} stroke={T.line} strokeWidth="1" />
            <rect x={ln.x} y={0} width={ln.w} height={dims.headH} fill={T.head} />
            <rect x={ln.x + 8} y={12} width={8} height={8} rx="2" fill={ln.color} />
            <text x={ln.x + 21} y={19} fontSize="10" fontWeight="600" fill={T.headText} style={{ letterSpacing: '.04em' }}>{ln.label.length > Math.floor(ln.w / 7) ? ln.label.slice(0, Math.max(3, Math.floor(ln.w / 7) - 1)) + '…' : ln.label}</text>
            <text x={ln.x + 8} y={32} fontSize="8.5" fill={T.headSub}>{tr('timelineview.act_col', { count: ln.count, nCols: ln.nCols })}</text>
          </g>
        ))}
        {/* axis */}
        <rect x="0" y="0" width={dims.axisW} height={dims.totalH} fill={T.head} />
        <line x1={dims.axisW} y1={0} x2={dims.axisW} y2={dims.totalH} stroke={T.line} strokeWidth="2" />
        <line x1={0} y1={dims.headH} x2={rightX} y2={dims.headH} stroke={T.line} strokeWidth="1" />
        <text x="8" y="19" fontSize="9" fill={T.headSub} style={{ letterSpacing: '.1em' }}>DAY</text>
        <text x="8" y="32" fontSize="9" fill={T.headSub} style={{ letterSpacing: '.1em' }}>DATE</text>
        {ticks.map(t => (
          <g key={t.key}>
            <line x1={dims.axisW - 6} y1={t.y} x2={dims.axisW} y2={t.y} stroke={t.major ? 'var(--dim)' : 'var(--line-2)'} strokeWidth="1" />
            <text x="8" y={t.y + 9} fontSize="8.5" fill={t.major ? T.headText : T.headSub} fontWeight={t.major ? 600 : 400}>{t.day}</text>
            <text x={dims.axisW - 9} y={t.y + 9} fontSize="8.5" fill={t.major ? T.headText : T.headSub} textAnchor="end">{t.label}</text>
          </g>
        ))}</g>
        {/* ghosts (CPM ES when a leveled schedule is shown) */}
        <g pointerEvents="none">{ghosts.map(g => <rect key={g.key} x={g.x} y={g.y} width={g.w} height={g.h} rx="2" fill={T.ghostFill(g)} fillOpacity="0.14" stroke={T.ghostFill(g)} strokeOpacity="0.4" strokeDasharray="3 2" />)}</g>
        {/* bars */}
        {bars.map(b => {
          const isSel = sel === b.id;
          const fill = T.barFill(b);
          const l1 = T.nameFirst ? b.name.slice(0, b.h >= 24 ? 15 : 13) : b.lbl;
          const l2 = T.nameFirst ? (b.id + ' · ' + b.dur + v.gtTlUnit) : b.lbl2;
          return (
            <g key={b.key} data-tl-bar={b.id} onClick={onSel ? () => onSel(b.id) : undefined} style={{ cursor: onSel ? 'pointer' : 'default' }}>
              <title>{b.id + ' — ' + b.name + '\ndur ' + b.dur + v.gtTlUnit + ' · ES ' + b.s + ' (' + v.gtTlFmt(b.s) + ') · EF ' + b.f + ' (' + v.gtTlFmt(Math.max(b.s, b.f - 1)) + ')\nTF ' + (v.gtTlTF[b.id] === undefined ? '—' : v.gtTlTF[b.id] + 'd') + ' · lane ' + b.laneLabel}</title>
              {b.isMs
                ? <path d={'M' + (b.x + b.w / 2) + ',' + (b.y - 5) + ' l5,5 l-5,5 l-5,-5 z'} fill={fill} stroke={isSel ? T.sel : 'none'} strokeWidth="2" />
                : <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="2" fill={fill} stroke={isSel ? T.sel : 'rgba(22,38,31,.25)'} strokeWidth={isSel ? 2.5 : 1} />}
              {b.showLbl ? <text x={b.x + 5} y={b.y + 9.5} fontSize="8.5" fontWeight="600" fill={b.isMs ? T.msText : (b.isCrit ? T.critText : T.barText)} style={{ pointerEvents: 'none' }}>{b.isMs ? b.id + ' ' + b.name.slice(0, 12) : l1}</text> : null}
              {l2 && !b.isMs && b.h >= 24 ? <text x={b.x + 5} y={b.y + 20} fontSize="8" fill={b.isCrit ? T.critText : T.barText} style={{ pointerEvents: 'none' }}>{l2}</text> : null}
            </g>
          );
        })}
        {/* links */}
        <g pointerEvents="none">{links.map(l => <path key={l.key} d={l.d} fill="none" stroke={l.stroke} strokeWidth="1.1" opacity={l.op} markerEnd={l.crit ? 'url(#tlArrR)' : 'url(#tlArrG)'} />)}</g>
        {/* start + makespan lines */}
        <g pointerEvents="none">
        <line x1={dims.axisW} y1={dims.startY} x2={rightX} y2={dims.startY} stroke={T.start} strokeWidth="1.5" />
        <text x={dims.axisW + 4} y={dims.startY - 3} fontSize="8.5" fontWeight="600" fill={T.start}>{tr('timelineview.start', { v0: v.gtTlFmt(0) })}</text>
        <line x1={dims.axisW} y1={dims.makespanY} x2={rightX} y2={dims.makespanY} stroke={T.finish} strokeWidth="1.5" strokeDasharray="5 3" />
        <text x={dims.axisW + 4} y={dims.makespanY + 11} fontSize="8.5" fontWeight="600" fill={T.finish}>{tr('timelineview.finish', { gtTlMakespanLabel: v.gtTlMakespanLabel })}</text>
        </g>
        {/* resource histogram strips */}
        {hists.map(hs => (
          <g key={hs.key}>
            <rect x={hs.x} y={0} width={hs.w} height={dims.headH} fill={T.head} />
            <rect x={hs.x + 4} y={12} width={8} height={8} rx="2" fill={hs.color} />
            <text x={hs.x + 15} y={19} fontSize="8" fontWeight="600" fill={T.headText}>{hs.id.length > 4 ? hs.id.slice(0, 4) : hs.id}</text>
            <text x={hs.x + 4} y={32} fontSize="8" fill={T.headSub}>{tr('timelineview.cap', { cap: hs.cap })}</text>
            <rect x={hs.x} y={bodyTop} width={hs.w} height={dims.bodyH} fill={T.start} fillOpacity="0.03" stroke={T.line} />
            {hs.rects.map(r => <rect key={r.key} x={r.x} y={r.y} width={r.w} height={r.h} fill={r.f} fillOpacity={r.o} />)}
            <line x1={hs.capX} y1={bodyTop} x2={hs.capX} y2={bodyBottom} stroke="var(--ink)" strokeWidth="1" strokeDasharray="3 3" opacity="0.45" />
            <title>{tr('timelineview.cap_peak', { name: hs.name, cap: hs.cap, peak: hs.peak })}</title>
          </g>
        ))}
      </svg>

      {/* sticky lane header (HTML overlay, duplicates the SVG header row) */}
      <div style={{ position: 'sticky', top: 0, zIndex: 30, height: dims.headH, width: dims.totalW, background: T.head, borderBottom: '1px solid ' + T.line }}>
        <div style={{ position: 'sticky', left: 0, zIndex: 40, width: dims.axisW, height: '100%', background: T.head, borderRight: '2px solid ' + T.line, fontFamily: mono, fontSize: 9, letterSpacing: '.1em', color: T.headSub, padding: '6px 8px', boxSizing: 'border-box', lineHeight: '13px' }}>DAY<br />DATE</div>
        {lanes.map(ln => (
          <div key={ln.key} title={ln.label + ' · ' + ln.count + ' activities'} style={{ position: 'absolute', left: ln.x, top: 0, width: ln.w, height: '100%', borderLeft: '1px solid ' + T.line, padding: '7px 8px', boxSizing: 'border-box', overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10.5, fontWeight: 700, color: T.headText, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><span style={{ width: 8, height: 8, borderRadius: 2, background: ln.color, flex: 'none' }} />{ln.label}</div>
            <div style={{ fontFamily: mono, fontSize: 8.5, color: T.headSub }}>{tr('timelineview.act_col', { count: ln.count, nCols: ln.nCols })}</div>
          </div>
        ))}
        {hists.map(hs => (
          <div key={hs.key} title={hs.name} style={{ position: 'absolute', left: hs.x, top: 0, width: hs.w, height: '100%', padding: '7px 4px', boxSizing: 'border-box', overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 3, fontFamily: mono, fontSize: 8, fontWeight: 600, color: T.headText, whiteSpace: 'nowrap' }}><span style={{ width: 8, height: 8, borderRadius: 2, background: hs.color, flex: 'none' }} />{hs.id.length > 4 ? hs.id.slice(0, 4) : hs.id}</div>
            <div style={{ fontFamily: mono, fontSize: 8, color: T.headSub, whiteSpace: 'nowrap' }}>{tr('timelineview.cap', { cap: hs.cap })}</div>
          </div>
        ))}
      </div>
      {/* sticky left axis (HTML overlay) */}
      <div style={{ position: 'sticky', left: 0, zIndex: 20, width: dims.axisW, height: dims.totalH - dims.headH, background: T.head, borderRight: '2px solid ' + T.line, overflow: 'hidden', pointerEvents: 'none' }}>
        {ticks.map(t => (
          <div key={t.key} style={{ position: 'absolute', left: 0, right: 0, top: t.y - dims.headH, height: 12, fontFamily: mono, fontSize: 8.5, color: t.major ? T.headText : T.headSub, fontWeight: t.major ? 600 : 400, borderTop: '1px solid ' + (t.major ? T.line : 'transparent'), display: 'flex', justifyContent: 'space-between', padding: '0 8px', lineHeight: '12px' }}>
            <span>{t.day}</span><span>{t.label}</span>
          </div>
        ))}
        <div style={{ position: 'absolute', left: 0, right: 0, top: dims.makespanY - dims.headH - 1, borderTop: '1.5px dashed ' + T.finish }} />
      </div>
    </div>
  );
}
