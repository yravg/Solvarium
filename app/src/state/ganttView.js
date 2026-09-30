// Gantt tab values: the P6-style activity table, timeline geometry, links, bands and filters, computed for renderVals. Mixed into App (T-08-01).
import { S } from './shared.js';
import { dayMonth, monthShort } from '../i18n/format.js';
import { exportTimelinePng } from '../views/TimelineView.jsx';
import { getLocale, tr } from '../i18n/index.js';
import { layoutTimeline } from '../views/timelineLayout.js';

export const ganttViewActions = {
  ganttVals({ crash, dd, geom, overN, p, playback, spanShown, st, unit }) {
    // ------- gantt tab (P6-style table + timeline) -------
    const gt = st.gantt || { zoom: 'week', links: null };
    const nAct = p.activities.length;
    const gtLinksOn = gt.links == null ? nAct <= 60 : gt.links;
    let gtv = { ganttVisible: false, gtRows: [], gtMonths: [], gtT2: [], gtVLines: [], gtBands: [], gtLinks: [], gtHeadCols: [], gtZoomChips: [], gtLegend: [], gtTableW: 490, gtChartW: 200, gtTotalW: 690, gtRowH: 24, gtLinksTop: 76, gtLinksH: 10, gtHasDl: false, gtDlX: 0, gtDlLabel: '', gtCaption: '', gtFootLeft: '', gtFootRight: '', gtSum: { name: '', dur: '', sd: '', fd: '', barStyle: 'display:none;', lbl: '', lblStyle: 'display:none;' }, gtLinksToggle: () => {}, gtLinksLabel: '', gtLinksStyle: '', gtActMode: true, gtResMode: false, gtModeChips: [], gtResRows: [], gtNameW: 194, gtSumNameW: 234, gtGrpNameW: 234, gtResNameW: 180, gtHasWbs: false, gtWbsToggle: () => {}, gtWbsLabel: '', gtWbsStyle: '', gtColDown: () => {} };
    if (st.tab === 'gantt') {
      const ppd = { month: 2.8, week: 7, day: 20 }[gt.zoom] || 7;
      const isConG = p.defaultCal === 'wd5';
      const calG = p.calendars[p.defaultCal];
      const dlElapsed = p.deadlineWd ? (calG.workList[Math.min(p.deadlineWd - 1, calG.workList.length - 1)] + 1) : null;
      const fullSpan = Math.max(dd.makespan, this.baseline.makespan, dlElapsed || 0, this.leveled ? this.leveled.makespan : 0);
      const win = fullSpan + Math.max(7, Math.round(fullSpan * 0.05));
      const tableW0 = Math.max(380, Math.min(760, Math.round(gt.tableW || 520)));
      const chgW = 56;
      const codeW = 48;
      // T-18-12: a P6 file whose parity passed shows its minute-resolution CPM dates in the table (baseline CPM view;
      // AIRL leveled dates stay on the engine's day grid). Bars keep the day grid geometry; the date columns widen.
      const mv = dd.kind === 'cpm' ? this.minuteView() : null, md = mv && mv.passed ? mv : null;
      const wide = md ? { d: 0, 'h:mm': 1, 'h:mm:ss': 2 }[md.disp] || 0 : 0;
      const dateW = [82, 116, 134][wide], durW = [52, 84, 100][wide], tfW = [40, 84, 100][wide];
      const nameW = tableW0 - 296 - chgW - codeW, resNameW = tableW0 - 310;
      // every table column is draggable (gantt.colW overrides); the table is the sum of its columns
      const cwv = (k, d) => Math.max(28, Math.min(700, (gt.colW || {})[k] ?? d));
      const eW = { id: cwv('id', 40), name: cwv('name', nameW), code: cwv('code', codeW), dur: cwv('dur', durW), sd: cwv('sd', dateW), fd: cwv('fd', dateW), tf: cwv('tf', tfW), chg: cwv('chg', chgW), rname: cwv('rname', resNameW), cap: cwv('cap', 46), peak: cwv('peak', 46), over: cwv('over', 52), util: cwv('util', 166) };
      const tableW = gt.view === 'tl' ? tableW0 : gt.view === 'res' ? eW.rname + eW.cap + eW.peak + eW.over + eW.util : eW.id + eW.name + eW.code + eW.dur + eW.sd + eW.fd + eW.tf + eW.chg;
      const chartW = Math.ceil(win * ppd) + 170;
      const rowH = nAct <= 45 ? 26 : nAct <= 80 ? 22 : 19;
      const fsN = nAct <= 45 ? 11.5 : nAct <= 80 ? 10.5 : 9.5;
      const headerH = 46, sumH = 30;
      const day0 = this.startUTC();
      const DAY = 86400000;
      const DT = t => new Date(day0 + t * DAY);
      const MO = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'], en = getLocale() === 'en';
      const mon = (m) => (en ? MO[m] : monthShort(m)); // T-17-08: the Gantt axis follows the locale
      const months = [];
      { const d0 = DT(0); let cur = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), 1);
        while ((cur - day0) / DAY < win) {
          const cd = new Date(cur), next = Date.UTC(cd.getUTCFullYear(), cd.getUTCMonth() + 1, 1);
          const t0 = Math.max(0, (cur - day0) / DAY), t1 = Math.min(win, (next - day0) / DAY);
          const w = (t1 - t0) * ppd;
          if (w > 0) months.push({ key: 'm' + cur, x: +(t0 * ppd).toFixed(1), w: +w.toFixed(1), label: w >= 74 ? mon(cd.getUTCMonth()) + ' ' + cd.getUTCFullYear() : w >= 28 ? mon(cd.getUTCMonth()) : '' });
          cur = next;
        } }
      const t2 = [], vlines = [], bands = [];
      for (let t = 0; t < win; t++) {
        const dw = DT(t).getUTCDay();
        if (gt.zoom === 'day') t2.push({ key: 't' + t, x: t * ppd, w: ppd, label: String(DT(t).getUTCDate()), bg: dw === 0 || dw === 6 ? '#EDE3D0' : 'transparent' });
        if (dw === 1) {
          if (gt.zoom === 'week') { const d = DT(t); t2.push({ key: 't' + t, x: t * ppd, w: 7 * ppd, label: dayMonth(d.getTime()), bg: 'transparent' }); }
          vlines.push({ key: 'v' + t, x: +(t * ppd).toFixed(1), color: gt.zoom === 'day' ? '#E0D6C2' : '#EAE0CC' });
        }
        if (isConG && ppd >= 6) {
          if (dw === 6) bands.push({ key: 'b' + t, x: t * ppd, w: Math.min(2, win - t) * ppd });
          if (t === 0 && dw === 0) bands.push({ key: 'b0', x: 0, w: ppd });
        }
      }
      for (const m of months) if (m.x > 0) vlines.push({ key: 'vm' + m.x, x: m.x, color: '#D8CDB8' });
      const view = gt.view === 'res' ? 'res' : gt.view === 'tl' ? 'tl' : 'act';
      const bl = this.baseline;
      const showBase = dd.kind !== 'cpm';
      const barH = Math.max(7, rowH - 12);
      const yPad = Math.floor((rowH - barH) / 2);
      const showLbl = nAct <= 60;
      const hasWbs = p.activities.some(a => a.wbs);
      const useWbs = hasWbs && gt.wbs !== false;
      const collapsed = gt.collapsed || {};
      const chgBase = this.changeBaseline;
      const fmtChg = (d) => {
        if (d == null || d === 0) return null;
        return (d > 0 ? '+' : '−') + Math.abs(d) + 'd';
      };
      const mkActRow = (a) => {
        const Sv = dd.S[a.id], Fv = dd.F[a.id];
        const mr = md ? md.a.byCode.get(a.id) : null;
        const placed = Sv !== undefined;
        const isCrit = geom.crit.has(a.id);
        const isMs = a.dur === 0;
        const sel = st.selection === a.id;
        const x = placed ? Sv * ppd : 0, w = placed ? Math.max(2, (Fv - Sv) * ppd) : 0;
        const sd = mr ? md.date(mr.ES) : placed ? this.fmtDate(Sv) : '—';
        const fd = mr ? md.date(mr.EF) : placed ? this.fmtDate(a.dur > 0 ? Fv - 1 : Fv) : '—';
        const durTxt = mr ? md.work(md.a.net.tasks[mr.i].dur, mr) : a.dur + unit;
        const tfv = bl.TF[a.id];
        const fl = !isMs && placed && bl.LF[a.id] !== undefined ? Math.max(0, (bl.LF[a.id] - Fv) * ppd) : 0;
        let change = '—', changeColor = '#B3A88C', changed = false;
        if (chgBase && chgBase.byId && chgBase.byId[a.id]) {
          const b = chgBase.byId[a.id];
          const dDur = a.dur - (b.dur ?? a.dur);
          const dS = (Sv != null && b.S != null) ? Sv - b.S : 0;
          const dF = (Fv != null && b.F != null) ? Fv - b.F : 0;
          if (dDur || dS || dF) {
            changed = true;
            change = fmtChg(dS) || fmtChg(dDur) || fmtChg(dF) || '—';
            changeColor = (dS > 0 || dDur > 0 || dF > 0) ? '#B4451F' : '#2F6B4F';
          }
        }
        const cut = crash ? crash.cuts[a.id] || 0 : 0;
        const barEdge = (changed ? 'box-shadow:inset 0 0 0 1.5px #C88A2D;' : '') + (cut ? 'outline:1.5px dashed #D9482B; outline-offset:1px;' : '');
        const shortCode = (a.codes || []).find(c => /^[A-Z]{2,5}$/.test(String(c)))
          || (a.codes || [])[0]
          || '';
        return {
          key: a.id, aid: a.id, isAct: true, isGroup: false, h: rowH, id: a.id, name: a.name, dur: durTxt, sd, fd, minute: !!mr,
          code: shortCode, codeTitle: (a.codes || []).join(', '),
          change, changeColor,
          nameColor: changed ? '#B4451F' : '#3E4B41',
          tf: mr ? md.work(mr.TF, mr) : tfv === undefined ? '—' : tfv + 'd', tfColor: (mr ? mr.critical : tfv === 0) ? '#D9482B' : '#8A8264',
          idColor: isCrit ? '#D9482B' : '#5C6B60', fs: fsN,
          tblBg: sel ? '#EFE6D4' : '#FBF7EE',
          chartBg: sel ? 'rgba(239,230,212,.5)' : 'transparent',
          onClick: () => this.setState({ selection: sel ? null : a.id }),
          tip: a.id + ' — ' + a.name + ' · ' + durTxt + ' · ' + sd + ' → ' + fd + (shortCode ? ' · ' + shortCode : '') + (changed ? ' · change ' + change : '') + (cut ? ' · crashed −' + cut + ' wd' : ''),
          crashed: cut ? '−' + cut : '',
          barStyle: placed && !isMs ? 'position:absolute; left:' + x.toFixed(1) + 'px; top:' + yPad + 'px; width:' + w.toFixed(1) + 'px; height:' + barH + 'px; border-radius:2px; background:' + (isCrit ? '#D9482B' : '#2F5347') + '; z-index:2; ' + barEdge + ' transition:left .3s cubic-bezier(.4,0,.2,1), width .3s cubic-bezier(.4,0,.2,1);' : 'display:none;',
          msStyle: placed && isMs ? 'position:absolute; left:' + (x - 4.5).toFixed(1) + 'px; top:' + (rowH / 2 - 4.5).toFixed(1) + 'px; width:9px; height:9px; transform:rotate(45deg); background:' + (isCrit ? '#D9482B' : '#16261F') + '; z-index:2;' : 'display:none;',
          ghostStyle: showBase && bl.S[a.id] !== undefined && !isMs ? 'position:absolute; left:' + (bl.S[a.id] * ppd).toFixed(1) + 'px; bottom:1px; width:' + Math.max(2, (bl.F[a.id] - bl.S[a.id]) * ppd).toFixed(1) + 'px; height:3px; border-radius:1px; background:#C2B695; z-index:1;' : 'display:none;',
          floatStyle: dd.kind === 'cpm' && fl > 0.5 ? 'position:absolute; left:' + (x + w).toFixed(1) + 'px; top:' + Math.floor(rowH / 2) + 'px; width:' + fl.toFixed(1) + 'px; height:0; border-top:2px solid #C9BCA2; z-index:1;' : 'display:none;',
          lbl: showLbl && placed ? a.name : '',
          lblStyle: showLbl && placed ? 'position:absolute; left:' + (isMs ? x + 9 : x + w + (dd.kind === 'cpm' && fl > 0.5 ? fl : 0) + 7).toFixed(1) + 'px; top:0; line-height:' + rowH + 'px; font-size:' + (fsN - 1.5) + 'px; color:#8A8264; white-space:nowrap; z-index:3; pointer-events:none;' : 'display:none;',
        };
      };
      const focusIds = gt.focus ? new Set(gt.focus.ids) : null;
      const gtActs = focusIds ? p.activities.filter(a => focusIds.has(a.id)) : p.activities;
      let gtRows = [];
      if (view === 'act') {
        if (useWbs) {
          const order = [], byG = new Map();
          for (const a of gtActs) { const k = a.wbs || 'Other'; if (!byG.has(k)) { byG.set(k, []); order.push(k); } byG.get(k).push(a); }
          for (const g of order) {
            const list = byG.get(g);
            const isCol = !!collapsed[g];
            let minS = Infinity, maxF = -Infinity, placedN = 0;
            for (const a of list) { const Sv = dd.S[a.id]; if (Sv === undefined) continue; placedN++; if (Sv < minS) minS = Sv; if (dd.F[a.id] > maxF) maxF = dd.F[a.id]; }
            const placed = placedN > 0;
            let gdur = 0;
            if (placed) { if (isConG) { for (const t of calG.workList) { if (t >= maxF) break; if (t >= minS) gdur++; } } else gdur = maxF - minS; }
            const gx = placed ? minS * ppd : 0, gw2 = placed ? Math.max(2, (maxF - minS) * ppd) : 0;
            gtRows.push({
              key: 'g_' + g, isGroup: true, isAct: false, h: 26,
              gName: (isCol ? '▸ ' : '▾ ') + g, gCount: isCol ? list.length + ' hidden' : list.length + ' activities',
              dur: placed ? gdur + unit : '—', sd: placed ? this.fmtDate(minS) : '—', fd: placed ? this.fmtDate(Math.max(minS, maxF - 1)) : '—',
              change: '—', changeColor: '#B3A88C',
              onClick: () => this.setState({ gantt: { ...gt, collapsed: { ...collapsed, [g]: !isCol } } }),
              gBarStyle: placed ? 'position:absolute; left:' + gx.toFixed(1) + 'px; top:10px; width:' + gw2.toFixed(1) + 'px; height:6px; border-radius:1px; background:#14332C; z-index:2; transition:left .3s cubic-bezier(.4,0,.2,1), width .3s cubic-bezier(.4,0,.2,1);' : 'display:none;',
            });
            if (!isCol) for (const a of list) gtRows.push(mkActRow(a));
          }
        } else gtRows = gtActs.map(mkActRow);
      }
      const yMid = new Map(); let rowsH = 0;
      for (const r of gtRows) { if (r.isAct) yMid.set(r.aid, rowsH + r.h / 2); rowsH += r.h; }
      const gtLinks = [];
      if (gtLinksOn && view === 'act') {
        for (const a of p.activities) {
          const y2 = yMid.get(a.id), Sa = dd.S[a.id], Fa = dd.F[a.id];
          if (Sa === undefined || y2 === undefined) continue;
          for (const pr of a.preds) {
            const y1 = yMid.get(pr.id);
            const Sp = dd.S[pr.id], Fp = dd.F[pr.id]; if (Sp === undefined || y1 === undefined) continue;
            const ty = pr.type || 'FS';
            let x1, x2, intoLeft = true;
            if (ty === 'FS') { x1 = Fp * ppd; x2 = Sa * ppd; }
            else if (ty === 'SS') { x1 = Sp * ppd; x2 = Sa * ppd; }
            else if (ty === 'FF') { x1 = Fp * ppd; x2 = Fa * ppd; intoLeft = false; }
            else { x1 = Sp * ppd; x2 = Fa * ppd; intoLeft = false; }
            let dPath;
            const ymid = y1 < y2 ? y1 + rowH / 2 : y1 - rowH / 2;
            if (intoLeft) {
              // down-first routing: short stub at the pred row, drop to the successor's
              // row, then run horizontally into its left edge — never a long run at y1.
              const stub = ty === 'SS' ? x1 - 5 : x1 + 5;
              if (x2 - 2 >= stub) dPath = 'M' + x1.toFixed(1) + ',' + y1 + ' L' + stub.toFixed(1) + ',' + y1 + ' L' + stub.toFixed(1) + ',' + y2 + ' L' + x2.toFixed(1) + ',' + y2;
              else dPath = 'M' + x1.toFixed(1) + ',' + y1 + ' L' + stub.toFixed(1) + ',' + y1 + ' L' + stub.toFixed(1) + ',' + ymid + ' L' + (x2 - 6).toFixed(1) + ',' + ymid + ' L' + (x2 - 6).toFixed(1) + ',' + y2 + ' L' + x2.toFixed(1) + ',' + y2;
            } else {
              // into the right edge (FF/SF): stub, slip between rows, then approach from the right
              const ext = Math.max(x1 + 3, x2) + 7;
              dPath = 'M' + x1.toFixed(1) + ',' + y1 + ' L' + (x1 + 3).toFixed(1) + ',' + y1 + ' L' + (x1 + 3).toFixed(1) + ',' + ymid + ' L' + ext.toFixed(1) + ',' + ymid + ' L' + ext.toFixed(1) + ',' + y2 + ' L' + x2.toFixed(1) + ',' + y2;
            }
            const isCl = geom.crit.has(a.id) && geom.crit.has(pr.id);
            gtLinks.push({ key: pr.id + '>' + a.id + ':' + (pr.type || 'FS'), d: dPath, stroke: isCl ? '#D9482B' : '#9A9078', op: isCl ? 0.8 : 0.5, mk: isCl ? 'url(#garrR)' : 'url(#garrG)' });
          }
        }
      }
      // resource gantt (Spider-style): one block per resource, assignments stacked
      // into lanes by time overlap, demand-vs-capacity strip at the bottom
      const gtResRows = [];
      if (view === 'res') {
        const txtOn = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#16261F'; const n = parseInt(m[1], 16); const L = (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; return L > 0.6 ? '#16261F' : '#F2EBDD'; };
        for (const r of p.resources) {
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
          const histH = 16;
          const h = 5 + lanes * laneH + histH + 7;
          const barTxt = txtOn(r.color);
          const bars = placedBars.map(it => {
            const bx = it.S * ppd, bw = Math.max(2, (it.F - it.S) * ppd), bh = Math.max(5, laneH - 3);
            const isCrit = geom.crit.has(it.a.id);
            const isSel = st.selection === it.a.id;
            return {
              key: r.id + '_' + it.a.id,
              tip: it.a.id + ' — ' + it.a.name + ' · ' + it.a.req[r.id] + '×' + r.id + ' · ' + this.fmtDate(it.S) + ' → ' + this.fmtDate(it.F - 1),
              style: 'position:absolute; left:' + bx.toFixed(1) + 'px; top:' + (5 + it.lane * laneH) + 'px; width:' + bw.toFixed(1) + 'px; height:' + bh + 'px; border-radius:2px; background:' + r.color + '; box-shadow:' + (isSel ? 'inset 0 0 0 2px #16261F' : isCrit ? 'inset 0 0 0 1.5px #D9482B' : 'inset 0 0 0 1px rgba(22,38,31,.22)') + '; z-index:2; display:flex; align-items:center; justify-content:center; overflow:hidden; color:' + barTxt + '; font-family:\'IBM Plex Mono\',monospace; font-size:8.5px; font-weight:600; cursor:pointer; transition:left .3s cubic-bezier(.4,0,.2,1), width .3s cubic-bezier(.4,0,.2,1);',
              lbl: bw >= 24 && bh >= 8 ? it.a.id : '',
              onClick: () => this.setState({ selection: st.selection === it.a.id ? null : it.a.id }),
            };
          });
          const scaleH = (histH - 2) / Math.max(r.cap, peak, 1);
          const hist = [];
          for (let t = 0; t < win; t++) {
            const v = u[t] || 0; if (!v) continue;
            const base = Math.min(v, r.cap), ov = v - base;
            hist.push({ key: 'h' + t, x: +(t * ppd).toFixed(1), y: +(histH - base * scaleH).toFixed(1), w: Math.max(0.8, ppd - 0.35), h: +(base * scaleH).toFixed(2), f: r.color, o: 0.5 });
            if (ov > 0) hist.push({ key: 'o' + t, x: +(t * ppd).toFixed(1), y: +(histH - v * scaleH).toFixed(1), w: Math.max(0.8, ppd - 0.35), h: +(ov * scaleH).toFixed(2), f: '#D9482B', o: 1 });
          }
          gtResRows.push({
            key: r.id, name: r.name, color: r.color, cap: String(r.cap),
            peak: String(peak), peakColor: peak > r.cap ? '#D9482B' : '#3E4B41',
            over: over ? over + 'd' : '—', overColor: over ? '#D9482B' : '#8A8264',
            util: utilPct + '%', utilPct, utilColor: utilPct > 85 ? '#B4451F' : '#2F6B4F',
            h, bars, hist, histH, capY: +(histH - r.cap * scaleH).toFixed(1),
            nAsg: asg.length + (asg.length === 1 ? ' assignment' : ' assignments'),
          });
        }
      }
      // vertical timeline (PlanLab-style): time down the y axis, one column per lane.
      // Layout memoized on the class instance keyed by schedule identity + zoom + lane mode + links.
      let gtTl = null;
      const tlLaneMode = gt.lane || (hasWbs ? 'wbs' : (p.resources.length ? 'res' : 'crit'));
      if (view === 'tl') {
        const tlPpd = { month: 3, week: 7, day: 18 }[gt.zoom] || 7;
        const tlKey = [p, dd.res, dd.kind, dd.makespan, gt.zoom, tlLaneMode, gtLinksOn, this.leveled, st.startDate, dd.partial ? dd.partial.size : -1];
        const cache = this._tlCache;
        if (cache && cache.key.length === tlKey.length && cache.key.every((k, i) => k === tlKey[i])) gtTl = cache.out;
        else {
          gtTl = layoutTimeline({
            activities: p.activities, resources: p.resources, S: dd.S, F: dd.F, crit: geom.crit, laneMode: tlLaneMode,
            ppd: tlPpd, win, makespan: dd.makespan, baseline: showBase ? { S: bl.S, F: bl.F } : null, linksOn: gtLinksOn,
            usage: p.resources.length <= 12 ? dd.usage : null, dayOf: DT, zoom: gt.zoom,
          });
          this._tlCache = { key: tlKey, out: gtTl };
        }
      }
      const sumW = Math.max(2, dd.makespan * ppd);
      const chipG = (on) => S({ fontSize: '11px', fontWeight: 600, padding: '4px 10px', borderRadius: '5px', border: 'none', cursor: 'pointer', background: on ? '#14332C' : 'transparent', color: on ? '#F2EBDD' : '#5C6B60' });
      gtv = {
        ganttVisible: true,
        gtRows, gtMonths: months, gtT2: t2, gtVLines: vlines, gtBands: bands, gtLinks,
        gtActMode: view === 'act', gtResMode: view === 'res', gtTlMode: view === 'tl', gtResRows,
        gtTl, gtTlSel: st.selection, gtTlUnit: unit, gtTlFmt: (t) => this.fmtDate(t), gtTlTF: bl.TF,
        gtTlMakespanLabel: spanShown + unit + ' · ' + this.fmtDate(dd.makespan),
        gtTlSelect: (id) => this.setState(s => ({ selection: s.selection === id ? null : id })),
        gtTlLaneChips: [['wbs', 'WBS'], ['res', 'Resource'], ['crit', 'Critical']].filter(([k]) => k !== 'wbs' || hasWbs || tlLaneMode === 'wbs').map(([k, label]) => ({
          key: k, label, onClick: () => this.setState({ gantt: { ...gt, lane: k } }), style: chipG(tlLaneMode === k),
        })),
        gtTlTheme: gt.style || 'airl',
        gtTlStyleChips: [['airl', 'AIRL'], ['planlab', 'PlanLab']].map(([k, label]) => ({
          key: k, label, onClick: () => this.setState({ gantt: { ...gt, style: k } }), style: chipG((gt.style || 'airl') === k),
        })),
        gtTlExportPng: () => exportTimelinePng((p.name || 'timeline').replace(/[^\w.-]+/g, '_') + '-timeline.png'),
        gtModeChips: [['act', 'Activities'], ['res', 'Resources'], ['tl', 'Timeline']].map(([k, label]) => ({
          key: k, label, onClick: () => this.setState({ gantt: { ...gt, view: k } }), style: chipG(view === k),
        })),
        gtIdW: eW.id, gtNameW: eW.name, gtCodeW: eW.code, gtSdW: eW.sd, gtFdW: eW.fd, gtDurW: eW.dur, gtTfW: eW.tf, gtSumNameW: eW.id + eW.name, gtGrpNameW: eW.id + eW.name, gtResNameW: eW.rname, gtChgW: eW.chg,
        gtCapW: eW.cap, gtPeakW: eW.peak, gtOverW: eW.over, gtUtilW: eW.util,
        gtHasWbs: hasWbs && view === 'act',
        gtWbsToggle: () => this.setState({ gantt: { ...gt, wbs: !useWbs } }),
        gtWbsLabel: useWbs ? '▦ WBS on' : '▦ WBS off',
        gtWbsStyle: S({ fontSize: '11px', fontWeight: 600, padding: '4px 10px', borderRadius: '5px', border: '1px solid ' + (useWbs ? '#14332C' : '#D8CDB8'), background: useWbs ? '#14332C' : 'transparent', color: useWbs ? '#F2EBDD' : '#5C6B60', cursor: 'pointer' }),
        gtColDown: (k, w, e) => this.gtColDown(k, w, e),
        gtHeadCols: (view === 'act' ? [
          { k: 'id', label: 'ID', w: eW.id, just: 'center' }, { k: 'name', label: 'ACTIVITY', w: eW.name, just: 'flex-start' },
          { k: 'code', label: 'CODE', w: eW.code, just: 'center' },
          { k: 'dur', label: 'DUR', w: eW.dur, just: 'flex-end' }, { k: 'sd', label: 'START', w: eW.sd, just: 'flex-end' },
          { k: 'fd', label: 'FINISH', w: eW.fd, just: 'flex-end' }, { k: 'tf', label: 'TF', w: eW.tf, just: 'flex-end' },
          { k: 'chg', label: 'CHANGE', w: eW.chg, just: 'flex-end' },
        ] : [
          { k: 'rname', label: 'RESOURCE', w: eW.rname, just: 'flex-start' }, { k: 'cap', label: 'CAP', w: eW.cap, just: 'flex-end' },
          { k: 'peak', label: 'PEAK', w: eW.peak, just: 'flex-end' }, { k: 'over', label: 'OVER', w: eW.over, just: 'flex-end' },
          { k: 'util', label: 'UTILISATION', w: eW.util, just: 'flex-start' },
        ]).map((c, i) => ({ ...c, key: 'hc' + i })),
        gtZoomChips: [['month', 'Month'], ['week', 'Week'], ['day', 'Day']].map(([k, label]) => ({
          key: k, label, onClick: () => this.setState({ gantt: { ...gt, zoom: k } }), style: chipG(gt.zoom === k),
        })),
        gtLegend: view === 'tl' ? [
          { key: 'a', label: gt.style === 'planlab' ? 'activity' : 'activity (lane colour)', swatch: 'width:10px; height:10px; border-radius:2px; background:' + (gt.style === 'planlab' ? '#6D5DE7' : '#2F5347') + '; display:inline-block;' },
          { key: 'c', label: 'critical', swatch: 'width:10px; height:10px; border-radius:2px; background:' + (gt.style === 'planlab' ? '#E8636F' : '#D9482B') + '; display:inline-block;' },
          ...(showBase ? [{ key: 'g', label: 'CPM early start (ghost)', swatch: 'width:10px; height:10px; border-radius:2px; border:1px dashed #2F5347; background:rgba(47,83,71,.14); display:inline-block;' }] : []),
          { key: 'm', label: 'finish', swatch: 'width:12px; height:0; border-top:2px dashed #B4451F; display:inline-block;' },
        ] : view === 'act' ? [
          { key: 'a', label: 'activity', swatch: 'width:10px; height:10px; border-radius:2px; background:#2F5347; display:inline-block;' },
          { key: 'c', label: 'critical', swatch: 'width:10px; height:10px; border-radius:2px; background:#D9482B; display:inline-block;' },
          ...(showBase ? [{ key: 'g', label: 'CPM baseline', swatch: 'width:12px; height:3px; border-radius:1px; background:#C2B695; display:inline-block;' }] : []),
          ...(chgBase ? [{ key: 'ch', label: 'Change = vs last accept', swatch: 'width:10px; height:10px; border-radius:2px; box-shadow:inset 0 0 0 1.5px #C88A2D; display:inline-block;' }] : []),
          ...(crash ? [{ key: 'cr', label: 'crashed (' + Object.keys(crash.cuts).length + ')', swatch: 'width:10px; height:10px; border-radius:2px; outline:1.5px dashed #D9482B; outline-offset:1px; display:inline-block;' }] : []),
          ...(dlElapsed ? [{ key: 'd', label: 'deadline', swatch: 'width:0; height:10px; border-left:2px dashed #B4451F; display:inline-block;' }] : []),
        ] : [
          { key: 'as', label: 'assignment (resource colour)', swatch: 'width:10px; height:10px; border-radius:2px; background:#5C8A72; display:inline-block;' },
          { key: 'cr', label: 'critical', swatch: 'width:10px; height:10px; border-radius:2px; background:#FBF7EE; box-shadow:inset 0 0 0 1.5px #D9482B; display:inline-block;' },
          { key: 'ov', label: 'overload', swatch: 'width:10px; height:10px; border-radius:2px; background:#D9482B; display:inline-block;' },
          { key: 'cp', label: 'capacity', swatch: 'width:12px; height:0; border-top:2px dashed #16261F; display:inline-block;' },
        ],
        gtTableW: tableW, gtChartW: chartW, gtTotalW: tableW + chartW,
        gtRowH: rowH, gtLinksTop: headerH + sumH, gtLinksH: Math.max(10, rowsH),
        gtHasDl: !!dlElapsed, gtDlX: +((dlElapsed || 0) * ppd).toFixed(1), gtDlLabel: 'deadline wd' + (p.deadlineWd || ''),
        gtCaption: (dd.kind === 'cpm' ? 'CPM earliest dates — capacity-blind' : dd.kind === 'placing' ? 'AIRL placement in progress' : dd.kind === 'search' ? 'live candidate from ordering search' : 'AIRL leveled — resource-feasible') + ' · start ' + this.fmtDate(0) + (md ? ' · ' + tr('nav.gantt_minute_dates') : ''),
        gtFootLeft: view === 'tl'
          ? nAct + ' activities · time flows down · lanes by ' + ({ wbs: 'WBS phase', res: 'main resource', crit: 'criticality' }[tlLaneMode]) + ' · overlapping activities split into sub-columns' + (gtTl && gtTl.hists.length ? ' · right strips = daily demand vs capacity' : '')
          : view === 'act'
          ? nAct + ' activities · TF = total float from the CPM logic pass' + (chgBase ? ' · Change = vs last accepted scenario baseline' : '') + (showBase ? ' · thin bar = CPM baseline dates' : ' · thin line after a bar = float to late finish')
          : p.resources.length + ' resources · overlapping assignments stack into lanes · bottom strip = daily demand vs capacity',
        gtFootRight: view === 'tl'
          ? 'finish ' + this.fmtDate(dd.makespan) + ' · hover a bar for dates/float · click to select · PNG exports the chart'
          : view === 'act'
          ? 'finish ' + this.fmtDate(dd.makespan) + ' · click a row to highlight it here and in Simulate'
          : (overN ? overN + ' res-days over capacity — Level or Optimize to clear' : 'all demand within capacity') + ' · click a bar to select the activity',
        gtPpd: ppd, // the S-curve strip under the Gantt draws on this axis (T-44-04)
        gtPlay: playback && playback.t != null && playback.t >= 0 && playback.t <= win ? { x: +(playback.t * ppd).toFixed(1), label: (playback.playing ? '▶ ' : '⏸ ') + playback.date } : null,
        gtFocus: gt.focus ? { label: gt.focus.label, n: gtActs.length, of: gt.focus.ids.length, back: gt.focus.from ? this.ganttBack(gt.focus.from) : null, onClear: () => this.setState(s => ({ gantt: { ...(s.gantt || {}), focus: null } })) } : null,
        gtHasChangeBaseline: !!chgBase,
        gtSetBaseline: this.setChangeBaselineNow,
        gtSum: {
          name: p.name, dur: spanShown + unit, sd: md && md.a.rows.length ? md.date(Math.min(...md.a.rows.map(r => r.ES))) : this.fmtDate(0), fd: md ? md.date(md.a.finish) : this.fmtDate(dd.makespan),
          barStyle: 'position:absolute; left:0; top:11px; width:' + sumW.toFixed(1) + 'px; height:8px; background:#16261F; border-radius:2px; z-index:2; transition:width .3s;',
          lbl: this.fmtDate(dd.makespan), lblStyle: 'position:absolute; left:' + (sumW + 8).toFixed(1) + 'px; top:0; line-height:30px; font-family:\'IBM Plex Mono\',monospace; font-size:9px; color:#5C6B60; white-space:nowrap; z-index:3;',
        },
        gtLinksToggle: () => this.setState({ gantt: { ...gt, links: !gtLinksOn } }),
        gtLinksLabel: gtLinksOn ? '⇄ links on' : '⇄ links off',
        gtLinksStyle: S({ fontSize: '11px', fontWeight: 600, padding: '4px 10px', borderRadius: '5px', border: '1px solid ' + (gtLinksOn ? '#14332C' : '#D8CDB8'), background: gtLinksOn ? '#14332C' : 'transparent', color: gtLinksOn ? '#F2EBDD' : '#5C6B60', cursor: 'pointer' }),
      };
    }
    return { gtv };
  },
};
