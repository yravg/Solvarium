// Resource Gantt rows (Spider-style): department roll-ups, one block per resource (assignments stacked into lanes, histogram strip), the resource centre.
// Pure view model for ganttView.ganttVals: everything it reads comes in through `c`; `app` supplies the date format and the selection state.
import { departments, bucketize, sumSeries, dailySeries } from './resource.js';
import { getLocale } from '../../i18n/index.js';
import { assignmentNums, sumNums, barSegments, MG } from './expandRows.js';

const num = (n) => (Math.round(n * 10) / 10).toLocaleString(getLocale());

export function resourceGanttRows(app, c) {
  const { p, dd, gs, geom, st, ppd, win, day0, isConG, calG } = c;
  const gtResRows = [];
  const txtOn = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#16261F'; const n = parseInt(m[1], 16); const L = (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; return L > 0.6 ? '#16261F' : '#F2EBDD'; };
  const histPath = (bk, histH, sc) => bk.map((b, i) => (i ? 'L' : 'M') + (b.t0 * ppd).toFixed(1) + ',' + (histH - b.avail * sc).toFixed(1) + ' L' + (b.t1 * ppd).toFixed(1) + ',' + (histH - b.avail * sc).toFixed(1)).join(' ');
  const showActs = gs.resActs !== false, fold = gs.resFold || {}, ddate = p.dataDate | 0;
  const toggled = (k) => { const o = { ...fold }; if (o[k]) delete o[k]; else o[k] = true; return o; };
  // a child row: one activity of the resource above, its own units / hours / duration / cost and its own bar (grey before the data date, cyan after)
  const childRow = (r, it, nm, parentKey) => ({
    key: 'ra_' + r.id + '_' + it.a.id, isChild: true, level: 2, aid: it.a.id, parentKey, color: r.color, h: 22,
    name: it.a.id + ' · ' + it.a.name, nAsg: '', cap: '', peak: num(nm.units), peakColor: MG.childText, over: '', util: '', utilPct: 0,
    qty: num(nm.hours) + 'h', rdur: String(nm.dur), cost: nm.cost ? num(nm.cost / 1000) + 'k' : '—', raw: { hours: nm.hours, dur: nm.dur, cost: nm.cost },
    segs: barSegments(it.S, it.F, ddate, ppd, 'child'), selected: st.selection === it.a.id,
    tip: it.a.id + ' — ' + it.a.name + ' · ' + nm.units + '×' + r.id + ' · ' + app.fmtDate(it.S) + ' → ' + app.fmtDate(it.F - 1),
    onSelect: () => app.setState({ selection: st.selection === it.a.id ? null : it.a.id }), onReveal: () => app.gtRevealActivity(it.a.id),
  });
  const buildRes = (r) => {
    const u = dd.usage[r.id] || [];
    let peak = 0, busy = 0, over = 0;
    for (let t = 0; t < win; t++) { const v = u[t] || 0; if (v > peak) peak = v; busy += v; if (v > r.cap) over += v - r.cap; }
    let wdN = 0;
    if (isConG) { for (const t of calG.workList) { if (t < dd.makespan) wdN++; else break; } } else wdN = dd.makespan;
    const utilPct = Math.min(100, Math.round((busy / Math.max(1, r.cap * wdN)) * 100));
    const asg = p.activities.filter(a => a.req && a.req[r.id] > 0 && a.dur > 0 && dd.S[a.id] !== undefined)
      .map(a => ({ a, S: dd.S[a.id], F: dd.F[a.id] })).sort((q, z) => q.S - z.S || q.F - z.F);
    const laneEnd = [], placedBars = [];
    for (const it of asg) {
      let li = laneEnd.findIndex(e => e <= it.S);
      if (li === -1) { li = laneEnd.length; laneEnd.push(it.F); } else laneEnd[li] = it.F;
      placedBars.push({ ...it, lane: li });
    }
    const lanes = Math.max(1, laneEnd.length);
    const laneH = lanes > 12 ? 9 : lanes > 6 ? 12 : 15;
    const histH = 22;
    const h = 5 + lanes * laneH + histH + 7;
    const barTxt = txtOn(r.color);
    const bars = placedBars.map(it => {
      const bx = it.S * ppd, bw = Math.max(2, (it.F - it.S) * ppd), bh = Math.max(5, laneH - 3);
      const isCrit = geom.crit.has(it.a.id);
      const isSel = st.selection === it.a.id;
      return {
        key: r.id + '_' + it.a.id,
        tip: it.a.id + ' — ' + it.a.name + ' · ' + it.a.req[r.id] + '×' + r.id + ' · ' + app.fmtDate(it.S) + ' → ' + app.fmtDate(it.F - 1),
        style: 'position:absolute; left:' + bx.toFixed(1) + 'px; top:' + (5 + it.lane * laneH) + 'px; width:' + bw.toFixed(1) + 'px; height:' + bh + 'px; border-radius:2px; background:' + r.color + '; box-shadow:' + (isSel ? 'inset 0 0 0 2px #16261F' : isCrit ? 'inset 0 0 0 1.5px #D9482B' : 'inset 0 0 0 1px rgba(22,38,31,.22)') + '; z-index:2; display:flex; align-items:center; justify-content:center; overflow:hidden; color:' + barTxt + '; font-family:\'IBM Plex Mono\',monospace; font-size:8.5px; font-weight:600; cursor:pointer; transition:left .3s cubic-bezier(.4,0,.2,1), width .3s cubic-bezier(.4,0,.2,1);',
        lbl: bw >= 24 && bh >= 8 ? it.a.id : '',
        onClick: () => app.setState({ selection: st.selection === it.a.id ? null : it.a.id }),
      };
    });
    const series = dailySeries(p, r, dd.usage, win, gs.histMode);
    const bk = bucketize(series, r.cap, gs.histBucket, day0, gs.histMode);
    const vmax = Math.max(1, ...bk.map(b => Math.max(b.v, b.avail)));
    const sc = (histH - 2) / vmax;
    const hist = [], overBands = [];
    bk.forEach((b, i) => {
      if (!b.v) return;
      const base = Math.min(b.v, b.avail), ov = b.v - base, w = Math.max(0.8, (b.t1 - b.t0) * ppd - 0.35), x = +(b.t0 * ppd).toFixed(1);
      hist.push({ key: 'h' + i, x, y: +(histH - base * sc).toFixed(1), w, h: +(base * sc).toFixed(2), f: r.color, o: 0.5 });
      if (ov > 0) hist.push({ key: 'o' + i, x, y: +(histH - b.v * sc).toFixed(1), w, h: +(ov * sc).toFixed(2), f: '#D9482B', o: 1 });
    });
    if (gs.highlightOver) for (let t = 0; t < win; t++) if ((u[t] || 0) > r.cap) overBands.push({ key: 'ob' + t, x: +(t * ppd).toFixed(1), w: Math.max(1, ppd) });
    const nums = asg.map(it => assignmentNums(it.a, r)), { hours, dur: durSum, cost } = sumNums(nums);
    return {
      key: r.id, name: r.name, color: r.color, cap: String(r.cap),
      peak: String(peak), peakColor: peak > r.cap ? '#D9482B' : '#3E4B41',
      over: over ? over + 'd' : '—', overColor: over ? '#D9482B' : '#8A8264',
      util: utilPct + '%', utilPct, utilColor: utilPct > 85 ? '#B4451F' : '#2F6B4F',
      qty: num(hours) + 'h', rdur: String(durSum), cost: cost ? num(cost / 1000) + 'k' : '—',
      rowBg: gs.highlightOver && over ? '#FBEDE8' : '#FBF7EE', overBands,
      h, bars, hist, histH, capY: +(histH - r.cap * sc).toFixed(1), availPath: gs.histAvail ? histPath(bk, histH, sc) : '',
      nAsg: asg.length + (asg.length === 1 ? ' assignment' : ' assignments'),
      raw: { hours, dur: durSum, cost }, asg, nums,
    };
  };
  for (const d of departments(p, dd.S, dd.F)) {
    gtResRows.push({ key: 'dept_' + d.name, isDept: true, name: d.name, h: 26, color: '#14332C', nAsg: d.resources.length + ' resources',
      qty: num(d.qty) + 'h', rdur: String(d.dur), cost: d.cost ? num(d.cost / 1000) + 'k' : '—',
      barStyle: d.first != null ? 'position:absolute; left:' + (d.first * ppd).toFixed(1) + 'px; top:10px; width:' + Math.max(2, (d.last - d.first) * ppd).toFixed(1) + 'px; height:6px; background:#14332C; border-radius:1px; z-index:2;' : 'display:none;' });
    for (const r of d.resources) {
      const row = buildRes(r); gtResRows.push(row);
      if (!showActs || !row.asg.length) continue;
      const fk = 'r:' + r.id, open = !fold[fk];
      Object.assign(row, { level: 1, expandable: true, open, foldKey: fk, onToggle: () => app.gtSet('resFold', toggled(fk)) });
      if (open) row.asg.forEach((it, i) => gtResRows.push(childRow(r, it, row.nums[i], fk)));
    }
  }
  if (gs.histCentre && p.resources.length > 1) {
    const series = sumSeries(p.resources.map(r => dailySeries(p, r, dd.usage, win, gs.histMode)));
    const capSum = p.resources.reduce((t, r) => t + r.cap, 0) * (gs.histMode === 'hours' ? 8 : 1);
    const bk = bucketize(series, capSum, gs.histBucket, day0, gs.histMode);
    const histH = 30, vmax = Math.max(1, ...bk.map(b => Math.max(b.v, b.avail))), sc = (histH - 2) / vmax, hist = [];
    bk.forEach((b, i) => { if (!b.v) return; const w = Math.max(0.8, (b.t1 - b.t0) * ppd - 0.35), x = +(b.t0 * ppd).toFixed(1), base = Math.min(b.v, b.avail); hist.push({ key: 'c' + i, x, y: +(histH - base * sc).toFixed(1), w, h: +(base * sc).toFixed(2), f: '#3E7CB1', o: 0.55 }); if (b.v > base) hist.push({ key: 'co' + i, x, y: +(histH - b.v * sc).toFixed(1), w, h: +((b.v - base) * sc).toFixed(2), f: '#D9482B', o: 1 }); });
    gtResRows.push({ key: 'centre', name: 'Resource centre (all resources)', color: '#3E7CB1', cap: String(capSum), peak: String(Math.max(0, ...series)), peakColor: '#3E4B41', over: '', overColor: '#8A8264', util: '', utilPct: 0, utilColor: '#2F6B4F', qty: '', rdur: '', cost: '', rowBg: '#F6F0E2', overBands: [], h: histH + 12, bars: [], hist, histH, capY: +(histH - capSum * sc).toFixed(1), availPath: gs.histAvail ? histPath(bk, histH, sc) : '', nAsg: 'group sum' });
  }
  return gtResRows;
}
