import {savedComparison,savedComparisonSource,sourceSeries} from '../../dashboard/spiderLoads.ts';
import {savedTicks,savedPeriodLabels,savedStepEnd} from '../../analysis/gantt/spiderAxis.ts';
// Contract: pure view-model builders for state/ganttView.js -> plain row, pane, column, overlay, chooser, footer and export descriptors.
// Units: days are integer day-grid indices from project start (day0 UTC ms); x/w/h are CSS pixels; durations follow project unit or floatUnit ('h' | 'd').
// Refuses: never throws on missing optional project extensions or empty schedules; returns empty arrays / null descriptors when a layer is off.
// Source of rule: extracted unchanged from state/ganttView.js (T-08-01 800-line state-module cap; SPG-05..SPG-33, G-01..G-04, F52, F69, FEAT-04).
import { getLocale, tr } from '../../i18n/index.js';
import { acwpExtra } from '../../analysis/gantt/acwpExtra.ts';
import { progressPct } from '../../analysis/gantt/progress.ts';
import { PANE_H } from '../../analysis/gantt/settings.js';
import { savedCostSteps, savedBars, savedCapacity, overloadPath, capacityLine } from '../../analysis/gantt/spiderBars.ts';
import { paneRange, niceAxis, SPIDER_SET, NOTE_ACTION, paneKey, paneShapes } from '../../analysis/gantt/diagrams.js';
import { descPaneResult } from '../../dashboard/panes.js';
import { dataDateLine } from '../../analysis/gantt/timescale.ts';
import { stageRows } from './interruptions.js';
import { interruptGeometry, interruptionsAvailable, stageCheck } from '../../analysis/gantt/interrupt.ts';
import { rollCells } from '../p6bp/layouts.js';
import { seriesPath } from '../../analysis/gantt/resource.ts';
import { placeAnnotations } from '../../analysis/gantt/svgExport.ts';
import { reasonText } from './whyReason.js';
import { markerOf } from './signals.js';
import { paneAxis } from './ganttPanes.js';
import { SPIDER_COLS, ASG_COL_DEFS, CHOOSABLE_COLS, LEVEL_ONLY_COLS, spiderCell, spiderSortValue, fmtFloatValue } from '../../analysis/gantt/spiderCols.ts';
import { finishDayOf } from '../../util/finishDay.js';
import { spiderSummary } from '../../analysis/parity/spiderFloats.ts';
import { barRects } from '../../analysis/gantt/overloadBar.ts';
import { shapes as markerShapes } from '../../analysis/gantt/markers.ts';
import { asgExpenses, asgVolume, fmtAmount } from '../../analysis/gantt/asgTree.ts';
import { spotlightActivities, progressLinePoints } from '../../analysis/progress/p6Progress.ts';

const T = (k, v) => tr('gs.' + k, v);
const DAYMS = 86400000;

export function computePaneSplit({ view, matx, layOn, gtView, eW, spW, mW, layDefs, tableW0, gt, hostW }) {
  const tableW = layOn ? layDefs.reduce((t, c) => t + c.w, 0) : gtView === 'tl' ? tableW0 : matx ? mW.lvl + mW.name + mW.code + mW.nums.reduce((t, c) => t + c.w, 0) : gtView === 'res' ? eW.rname + eW.cap + eW.peak + eW.over + eW.util + eW.qty + eW.rdur + eW.cost : eW.id + eW.name + eW.code + eW.dur + eW.sd + eW.fd + eW.tf + spW + eW.chg;
  const two = view === 'act' && !matx && !layOn;
  const leftCols = two ? eW.id + eW.name + eW.code : 0, rightCols = tableW - leftCols;
  const defCap = hostW >= 720 ? Math.max(300, Math.round(hostW * 0.40)) : 0;
  const defL = two ? (defCap && tableW > defCap ? Math.min(leftCols, Math.max(160, defCap - 120)) : leftCols) : 0;
  const defR = two ? (defCap && tableW > defCap ? Math.max(80, Math.min(rightCols, defCap - defL)) : rightCols) : 0;
  const paneL = two ? (gt.paneL > 0 ? Math.max(40, Math.min(leftCols, Math.round(gt.paneL))) : defL) : 0;
  const paneR = two ? (gt.paneW > 0 ? Math.max(0, Math.min(rightCols, Math.round(gt.paneW))) : defR) : 0;
  const tableXL = Math.max(0, Math.min(leftCols - paneL, Math.round(gt.tableXL || 0)));
  const paneW = two ? paneL + paneR : gtView !== 'tl' && gt.paneW > 0 ? Math.max(120, Math.min(tableW, Math.round(gt.paneW))) : (defCap && gtView !== 'tl' && tableW > defCap ? defCap : tableW);
  const tableX = Math.max(0, Math.min(two ? rightCols - paneR : tableW - paneW, Math.round(gt.tableX || 0)));
  return { tableW, two, leftCols, rightCols, paneL, paneR, tableXL, paneW, tableX };
}

export function buildActRowCells({ p, a, sr, lr, dsr, gs, bl, sdv, spRc, spU, spDrag, dgDrag, sigDef, ffMap, hasBac, whyMap, fmtDate, asgOfId, spExp, fldBy, fld, xMsg, xMgr, xElm, spCols, p6v, p6EngineOf, spiderDelayText }) {
  const sigVal = !sigDef ? null : sigDef.field === 'tf' ? (sr ? sr.tfD : dsr ? dsr.tfD : bl.TF[a.id]) : sigDef.field === 'ff' ? (ffMap ? ffMap[a.id] : null) : sigDef.field === 'dur' ? a.dur : sigDef.field === 'pct' ? progressPct(a, gs.progressField, { bac: hasBac ? 1 : 0 }) : sigDef.field === 'user' ? (a.sig == null ? null : a.sig) : null;
  const sigMark = sigDef && sigVal != null ? markerOf(sigDef, sigVal) : null;
  const spOpt = { unit: spU, drag: sdv && sdv.run ? sdv.run.drag : spDrag && spDrag.map, pending: !!(spDrag && spDrag.pending) || (!!sdv && !!sdv.run && !sdv.run.drag), rc: spRc, delayText: lr ? spiderDelayText(lr) : sr && sr.delayReason ? sr.delayReason.text : '' };
  const sigCell = () => (sigMark ? { text: sigMark.glyph + ' ' + sigMark.code, num: sigVal, color: sigMark.color, title: sigDef.code + ' · ' + sigVal } : { text: '—', num: null, color: '#6B6B6B' });
  const whyCell = () => {
    const r = whyMap && whyMap.get(a.id), text = reasonText(r, fmtDate);
    return { text: text || '—', num: null, color: r && r.kind === 'resource' ? '#B4451F' : r && r.kind === 'constraint' ? '#7A5314' : r && r.kind ? '#404040' : '#6B6B6B', title: text || '' };
  };
  const asgCellOf = (k) => {
    if (k === 'unit' || k === 'vol') { const av = asgVolume(p, a.id); return k === 'unit' ? { text: av.unit || '', color: '#636363' } : { text: av.vol == null ? '' : fmtAmount(av.vol, getLocale()), color: '#404040' }; }
    const t = k === 'exp' ? asgOfId(a.id) : [], e = k === 'exp' && spExp ? spExp.get(a.id) : null;
    return { text: e > 0 ? fmtAmount(e, getLocale()) : t.length ? fmtAmount(asgExpenses(t), getLocale()) : '', color: '#404040' };
  };
  const cellOf = (c) => (fldBy.has(c.k) ? { text: fld.text(fldBy.get(c.k), a), color: '#404040' } : ASG_COL_DEFS[c.k] ? asgCellOf(c.k) : c.k === 'why' ? whyCell() : c.k === 'sig' ? sigCell() : c.k === 'msgs' ? { text: String(xMsg.get(a.id) || ''), num: xMsg.get(a.id) || 0, color: '#404040' } : c.k === 'mgr' ? { text: xMgr.get(a.id) || '', color: '#404040' } : c.k === 'elm' ? { text: String(xElm.get(a.id) || ''), num: xElm.get(a.id) || 0, color: '#404040' } : sr ? spiderCell(c.k, sr, { ...spOpt, delayText: c.k === 'dly' ? spOpt.delayText : '' }) : dsr ? spiderCell(c.k, dsr, { unit: spU, drag: dgDrag && dgDrag.map, pending: !!(dgDrag && dgDrag.pending) }) : { text: '—', num: null, color: '#6B6B6B' });
  const spCells = spCols.map(cellOf);
  const p6r = p6v ? p6v.row(a.id, p6EngineOf(a.id)) : null;
  const p6Cells = p6v ? (p6r ? [{ text: p6r.start, title: p6r.early || '' }, { text: p6r.finish, title: p6r.late ? tr('ws.p6d.late') + ' ' + p6r.late : '' },
    { text: p6r.df.differs || !p6r.ds.differs ? p6r.df.text : tr('ws.p6d.delta_s', { d: p6r.ds.text }), title: tr('ws.p6d.delta_t', { s: p6r.ds.text, f: p6r.df.text }), differs: p6r.differs, color: p6r.differs ? '#B4451F' : '#6B6B6B' }]
    : [{ text: '—' }, { text: '—' }, { text: '' }]) : null;
  return { sigMark, spOpt, spCells, p6Cells };
}

export function buildActRowDiff({ a, Sv, Fv, isMs, placed, gs, revCmp, showBase, p6Classic, bl, ppd, chgBase, fmtChg, crash }) {
  let cmp = null;
  if (gs.showCompared && !isMs && placed) {
    if (revCmp) { if (revCmp.S[a.id] !== undefined) cmp = { x: revCmp.S[a.id] * ppd, w: Math.max(2, (revCmp.F[a.id] - revCmp.S[a.id]) * ppd) }; }
    else if (gs.compareKey === 'baseline' && (showBase || p6Classic) && bl.S[a.id] !== undefined) cmp = { x: bl.S[a.id] * ppd, w: Math.max(2, (bl.F[a.id] - bl.S[a.id]) * ppd) };
  }
  let change = '—', changeColor = null, changed = false;
  if (chgBase && chgBase.byId && chgBase.byId[a.id]) {
    const b = chgBase.byId[a.id], dDur = a.dur - (b.dur ?? a.dur);
    const dS = (Sv != null && b.S != null) ? Sv - b.S : 0, dF = (Fv != null && b.F != null) ? Fv - b.F : 0;
    if (dDur || dS || dF) {
      changed = true;
      change = fmtChg(dS) || fmtChg(dDur) || fmtChg(dF) || '—';
      changeColor = (dS > 0 || dDur > 0 || dF > 0) ? '#B4451F' : '#2F6B4F';
    }
  }
  const cut = crash ? crash.cuts[a.id] || 0 : 0;
  const barEdge = (changed ? 'box-shadow:inset 0 0 0 1.5px var(--warn-ink);' : '') + (cut ? 'outline:1.5px dashed #C2410C; outline-offset:1px;' : '');
  const shortCode = (a.codes || []).find(c => /^[A-Z]{2,5}$/.test(String(c))) || (a.codes || [])[0] || '';
  return { cmp, change, changeColor, changed, cut, barEdge, shortCode };
}

export function buildCompareOnlyRow({ o, rowH, fsN, ppd, yPad, barH, fmtDate }) {
  return {
    key: 'only_' + o.id, aid: null, isAct: true, isGroup: false, h: rowH, id: o.id, name: o.name + ' · ' + T('cmpOnly'), dur: '', sd: fmtDate(o.S), fd: fmtDate(Math.max(o.S, o.F - 1)), code: '', codeTitle: '', change: '—', changeColor: 'var(--muted)', nameColor: '#6B6B6B', tf: '—', tfColor: '#6B6B6B', idColor: '#6B6B6B', fs: fsN, tblBg: '#F7F7F7', chartBg: 'transparent',
    onClick: () => {}, tip: o.id + ' — ' + o.name + ' · ' + T('cmpOnly'), crashed: '', pct: 0, pctFillStyle: 'display:none;',
    barStyle: 'position:absolute; left:' + (o.S * ppd).toFixed(1) + 'px; top:' + yPad + 'px; width:' + Math.max(2, (o.F - o.S) * ppd).toFixed(1) + 'px; height:' + barH + 'px; border:1px dashed #6B6B6B; box-sizing:border-box; border-radius:2px; background:rgba(194,182,149,.35); z-index:2;',
    msStyle: 'display:none;', ghostStyle: 'display:none;', floatStyle: 'display:none;', alapStyle: 'display:none;', flexStyle: 'display:none;', gaps: [], marks: [], lbl: '', lblStyle: 'display:none;',
  };
}

export function buildSpiderGroupSpan({ acts, sdv, spRc, spU, spFmt }) {
  const ids = acts.map(a => a.id).filter(id => sdv.a.byCode.has(id)), rows = ids.map(id => sdv.a.byCode.get(id));
  if (!rows.length) return null;
  const at = (id, k) => { const l = spRc && spRc.get(id); return l ? l[k === 'ES' ? 'S' : 'F'] : sdv.a.byCode.get(id)[k]; };
  const base = sdv.run ? { ES: sdv.run.res.S, EF: sdv.run.res.F, LS: [], LF: [] } : sdv.a.res;
  const sum = spiderSummary(sdv.a.net, base, rows.map(r => r.i));
  return { dur: fmtFloatValue(sum ? (spU === 'd' ? sum.durPlanD : sum.durPlanH) : 0, spU), sd: spFmt.date(Math.min(...ids.map(id => at(id, 'ES')))), fd: spFmt.date(Math.max(...ids.map(id => at(id, 'EF')))) };
}

export function makeGanttSortVal({ gs, sdv, spRc, dgOk, dgv, spU, spDrag, dgDrag, fldBy, fld, dd, bl }) {
  const spSortOpt = { unit: spU, drag: sdv && sdv.run ? sdv.run.drag : spDrag && spDrag.map, rc: spRc };
  return (a) => {
    const k = gs.sortKey, sr = sdv ? sdv.a.byCode.get(a.id) : null, lr = sr && spRc ? spRc.get(a.id) : null, dr = dgOk ? dgv.a.byCode.get(a.id) : null;
    if (k === 'id') return a.id;
    if (k === 'name') return a.name;
    if (fldBy.has(k)) return fld.value(fldBy.get(k), a);
    if (k === 'dur') return sr ? sdv.a.net.tasks[sr.i].dur : a.dur;
    if (k === 'sd') return sr ? (lr ? lr.start : sr.ES) : dd.S[a.id];
    if (k === 'fd') return sr ? (lr ? lr.F : sr.EF) : dd.F[a.id];
    if (k === 'tf') return sr ? spiderSortValue('tf', sr, spSortOpt) : bl.TF[a.id];
    return sr ? spiderSortValue(k, sr, { ...spSortOpt, delayText: '' }) : dr ? spiderSortValue(k, dr, { unit: spU, drag: dgDrag && dgDrag.map }) : null;
  };
}

export function buildAsgSubRows({ asgList, r, a, act, dd, sdv, day0, ppd, resColors, spFmt, fmtDate, spCols, fldBy, fld, yPad, rowH, barH, fsN, onMenu, onSelect }) {
  const S0 = dd.S[a.id], F0 = dd.F[a.id], own = !(sdv && sdv.run);
  return asgList.map(q => {
    const filed = own && q.start != null && q.fin != null, bs = filed ? Math.max(0, Math.floor((q.start - day0) / DAYMS)) : S0, bf = filed ? Math.max(bs + 1, Math.floor((q.fin - 1 - day0) / DAYMS) + 1) : F0;
    const nm = sdv || q.code === q.name ? q.name : q.code + ' · ' + q.name;
    const bx = bs * ppd, bw = Math.max(2, (bf - bs) * ppd), color = q.color || (q.kind === 'res' && resColors[q.code]) || '#6B6B6B';
    const sd = filed ? (spFmt ? spFmt.date(q.start) : fmtDate(bs)) : act.sd, fd = filed ? (spFmt ? spFmt.date(q.fin) : fmtDate(Math.max(bs, bf - 1))) : act.fd;
    const spCells = spCols.map(c => (fldBy.has(c.k) ? { text: fld.text(fldBy.get(c.k), a, q), color: '#404040' } : { text: c.k === 'unit' ? q.unit : c.k === 'exp' ? fmtAmount(q.cost, getLocale()) : c.k === 'prod' && q.prod != null ? fmtAmount(q.prod, getLocale()) : '', color: '#404040' }));
    return { key: 'asg_' + q.key, isAsg: true, asgNew: true, isAct: false, isGroup: false, aid: null, parentId: a.id, h: rowH, lvl: (r.lvl || 0) + q.lvl, ind: q.lvl, id: q.code, name: nm, label: nm, kind: q.kind, tint: q.tint, color, fs: fsN, dur: q.kind === 'res' ? act.dur : '', sd, fd, spCells, onMenu: (e) => onMenu(e, a.id, q),
      tip: tr('ws.gt.asg_tip', { act: a.id + ' ' + a.name, kind: tr('ws.gt.asg_kind_' + q.kind), name: q.name, n: q.number, s: sd, f: fd, x: fmtAmount(q.cost, getLocale()) }),
      onClick: () => onSelect(a.id),
      geo: { bar: { x: bx, w: bw, color }, barTop: yPad, barH },
      barStyle: 'position:absolute; left:' + bx.toFixed(1) + 'px; top:' + yPad + 'px; width:' + bw.toFixed(1) + 'px; height:' + barH + 'px; border-radius:2px; background:' + color + '; opacity:.85; z-index:2;' };
  });
}

export function buildGanttLowerPanes({ paneKeys, panelDefs, descCtx, p, bl, gs, ppd, fmtDate, onToggle, onMove, onPlace, wsOpen, isLeveled }) {
  const fqn = (x) => (x == null ? '—' : Math.round(x).toLocaleString(getLocale()));
  const f2 = (x) => x.toLocaleString(getLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const acwpReadout = (r) => ({ nums: ['ACWP ' + fqn(r.ac), 'BCWP ' + fqn(r.ev), 'BCWS ' + fqn(r.pv)].join(' · '), cv: r.cv == null ? '' : tr('ws.gt.acwp_cv', { cv: (r.cv > 0 ? '+' : '') + fqn(r.cv), cpi: r.cpi == null ? '—' : r.cpi.toFixed(2) }), over: r.over ? tr('ws.gt.acwp_over', { date: fmtDate(r.dd) }) : '' });
  const LEG = { PV: 'BCWS', EV: 'BCWP', AC: 'ACWP' }, out = [];
  for (const pe of paneKeys) {
    const key = paneKey(pe), paneOpts = gs.panelOpts?.[key] || {};
    const {period,cumulative,histMode,resource,version}=paneOpts;
    const source = typeof pe === 'string' ? null : pe.desc;
    const resourcePane=key==='workload' || source?.query?.source==='resource';
    const query=source && {...source.query,
      ...(period?{period}:{}),...(cumulative==null?{}:{cumulative})};
    const nativeQuery=!!query?.raw?.diag;
    const chosen=resource && p.resources?.find(r=>r.id===resource);
    if(resourcePane && query){
      if(chosen && nativeQuery){
        const nativeCodes=new Set((p.spiderSource?.resources || []).map(r=>r.Code));
        const code=nativeCodes.has(chosen.code)?chosen.code:chosen.id;
        const current=sourceSeries(query);
        if(current.length!==1 || current[0].kind!=='Resource' || current[0].code!==code){
          query.raw={...query.raw,resourceSelection:{code,name:chosen.name}};
        }
      }else if(chosen){
        Object.assign(query,{ids:[chosen.id],split:null});
      }
      if(histMode)query.measure=histMode;
    }
    const importedComparison=nativeQuery && (savedComparison(p,query) || savedComparisonSource(p,query));
    const nativeVersion=nativeQuery && ['baseline','compared'].includes(version);
    const selected=nativeQuery?null:version==='baseline'?descCtx?.baselineSchedule:version==='compared'?descCtx?.comparedSchedule:null;
    if(nativeVersion)query.raw={...query.raw,comparisonOnly:true};
    if(query && (version==='current' || selected))query.baseline=null;
    const desc = source && {...source,query,options:{...source.options,colors:{...source.options.colors,...paneOpts.seriesColors}}};
    const h = (gs.panelHs || {})[key] || (desc && desc.options.height) || PANE_H[key] || gs.panelH;
    const schedule=selected || (['material','cost'].includes(query?.source) && descCtx?.viewSchedule) || bl;
    const queryContext={...descCtx,...(selected?{usage:selected.usage}:{}),includePeriodSeries:paneOpts.showValues===true};
    let res = desc ? descPaneResult(p, schedule, desc, queryContext) : (panelDefs[key] || (() => ({ note: '' })))(histMode,resource);
    const genericCapacity=resourcePane && res.series?.find(series=>series.name==='Capacity');
    if(res.series){
      const from=paneOpts.from ? (Date.parse(paneOpts.from)-descCtx.day0)/86400000 : -Infinity;
      const until=paneOpts.to ? (Date.parse(paneOpts.to)-descCtx.day0)/86400000+1 : Infinity;
      const visible=(items)=>items.map(series=>({
        ...series,color:paneOpts.seriesColors?.[series.name] || series.color,
        pts:res.indexed || (!paneOpts.from && !paneOpts.to) ? series.pts : series.pts.filter(pt=>pt.t>=from && pt.t<until)
      })).filter(series=>series.pts.length);
      res={...res,series:visible(res.series.filter(series=>paneOpts.showAvailability!==false || series!==genericCapacity)),
        periodSeries:res.periodSeries?visible(res.periodSeries.filter(series=>paneOpts.showAvailability!==false || series.name!==genericCapacity?.name)):null};
    }
    const col = (gs.panelColors || {})[key], all = (res.series || []).flatMap(s => s.pts.map(q => q.v));
    const recordedCapacity = savedCapacity(p,desc?.query);
    const capacity=recordedCapacity && {...recordedCapacity,background:paneOpts.showAvailability ?? recordedCapacity.background};
    if (capacity?.background) all.push(capacity.limit);
    const range = paneRange(res, all);
    if(descCtx?.viewSchedule && desc?.query?.raw?.diag && all.length && all.some(v=>v!==0))range[1]=all.reduce((peak,value)=>Math.max(peak,value),0);
    const nativeValues=String(desc?.query?.raw?.diag?.sf_ShowDigits)==='0' && descCtx?.viewSchedule;
    const showValues=paneOpts.showValues ?? nativeValues;
    const strip = showValues && h>=80 ? 14 : 0;
    const monthEnd=nativeQuery && !res.indexed && query.period==='month' ? t=>savedStepEnd(descCtx.day0,t,'month') : undefined;
    const shp = desc ? paneShapes(desc.form, res.series || [], res.indexed ? Math.max(ppd, 20) : ppd, h-strip, range, monthEnd) : null;
    const [vmin, vmax] = shp ? shp.range : paneRange(res, all);
    const costSteps = descCtx?.viewSchedule && savedCostSteps(res.series || [],desc?.query);
    const paths = (res.series || []).map((s, i) => (s.point
      ? { key: key + i, dot: { x: s.pts[0].t * ppd, y: h - 6 - ((s.pts[0].v - vmin) / (vmax - vmin)) * (h - 12) }, color: col || s.color, name: s.name }
      : { key: key + i, d: seriesPath(costSteps?.[i] || s.pts, res.indexed ? Math.max(ppd, 20) : ppd, h, vmax, vmin), color: i === 0 && col ? col : s.color, name: s.name, dash: s.dash, bar: !!shp && shp.barred.has(i) }));
    const noteTxt = res.note === 'cost not set up (F42)' ? T('pnote.cost') : res.note === 'no resources' ? T('pnote.res') : res.note === 'needs at least two stored revisions' ? T('pnote.trend') : res.note === 'no scenarios' ? tr('ws.f07.pnote_scen') : res.note === 'no success probability' ? tr('ws.f07.pnote_prob') : res.note === 'no monte carlo' ? tr('ws.f07.pnote_mc') : res.note === 'no materials' ? tr('ws.f07.pnote_material') : res.note === 'no numeric user field' ? tr('ws.f07.pnote_userfield') : res.note === 'no funding' ? tr('ws.f07.pnote_cashflow') : res.note === 'no actual cost' ? tr('ws.f07.pnote_acwp') : (res.note || '');
    if(paneOpts.showOverload!==false && desc?.form==='line' && desc.query?.raw?.stepped && desc.query.source==='resource'){
      for(const [i,series] of (res.series || []).entries()){
        const cap=savedCapacity(p,desc.query,i);
        if(!cap)continue;
        const d=overloadPath(series.pts,cap.limit,ppd,h,vmin,vmax);
        if(d)paths.push({key:key+'-excess-'+i,d,color:'#ff0000'});
      }
    }
    if(key==='workload' && paneOpts.showOverload && res.cap>0 && res.series?.length){
      const d=overloadPath(res.series[0].pts,res.cap,ppd,h,vmin,vmax);
      if(d)paths.push({key:key+'-excess',d,color:'var(--bad)'});
    }
    const savedDiag = !!(descCtx?.viewSchedule && desc?.query?.raw?.diag);
    const hasNonZero = all.some(v => v !== 0);
    const axis0 = res.fit ? niceAxis(vmin, vmax, h) : paneAxis(vmax, h, vmin), axis = savedDiag ? savedTicks(hasNonZero ? vmin : 0, hasNonZero ? vmax : 0, h - strip).map(t => ({ ...t, y: t.y + strip })) : SPIDER_SET.includes(key) ? axis0.map(t => ({ ...t, label: f2(t.v) })) : axis0, na = NOTE_ACTION[res.note];
    const baseTitle = desc ? desc.title || desc.id : p.spiderSource && SPIDER_SET.includes(key) ? tr('ws.panes.t_' + key) : ['trendscen', 'trendprob', 'trendmc', 'material', 'userfield', 'cashflow', 'acwp'].includes(key) ? tr('ws.f07.pane_' + key) : key === 'overload' ? tr('ws.wc.ov_pane') : T('pn.' + key);
    const title = paneOpts.title || baseTitle;
    const overBands = key === 'workload' && gs.highlightOver && res.cap != null && res.series ? res.series[0].pts.filter(q => q.v > res.cap).map(q => ({ key: 'pob' + q.t, x: +(q.t * ppd).toFixed(1), w: Math.max(1, ppd) })) : [];
    const bars=shp ? savedBars(shp.bars,desc?.query,capacity,h-strip,vmin,vmax,strip,paneOpts.showOverload!==false).map(b=>strip?{...b,y:b.y+strip}:b) : null;
    const labelBars=strip && (shp?.bars.length ? shp.bars : paneOpts.showValues===true
      ? paneShapes('histogram',res.periodSeries || res.series || [],ppd,h-strip,range,monthEnd).bars : []);
    const periods=labelBars ? savedPeriodLabels(labelBars,paneOpts.decimals,res.explicitAccrual && query?.period!=='day') : null;
    out.push({ ...acwpExtra(key, res, h, vmin, vmax, ppd), key, desc, opts: paneOpts, canSetParams: !!desc || key === 'workload', hasPeriods: (res.series || []).some(s=>!s.point), showValues: !!showValues, hasLine:paths.some(path=>!path.bar && path.d), canShowAvailability:!!(recordedCapacity || genericCapacity || res.cap!=null), canShowOverload:!!(recordedCapacity || res.cap!=null || (query?.raw?.stepped && query?.measure==='units')), showAvailability:!!(capacity?.background || genericCapacity || res.cap!=null), showOverload:!!recordedCapacity || (query?.source==='resource' && !!query?.raw?.stepped), resourcePane, resources:resourcePane?p.resources:[], versions:desc?{layout:!!source.query.baseline,baseline:nativeQuery?!!importedComparison:!!descCtx?.baselineSchedule,compared:nativeQuery?!!importedComparison:!!descCtx?.comparedSchedule}:null, histMode: histMode || query?.measure || gs.histMode, legend: (res.series || []).map((q, i) => ({ name: LEG[q.name] || q.name, color: i === 0 && col ? col : q.color, dash: q.dash, end: SPIDER_SET.includes(key) && q.pts.length ? f2(q.pts[q.pts.length - 1].v) : '' })), axis, vmax, onClose: () => onToggle(key), onMove: (d) => onMove(key, d), onPlace: onPlace ? () => onPlace(desc ? {desc:{...desc,title}} : pe, title) : undefined, title: title + (res.spi != null ? ' · SPI ' + res.spi : '') + (res.cap ? ' · cap ' + res.cap : ''), h, paths, note: noteTxt, readout: res.read ? acwpReadout(res.read) : null, onNote: na && wsOpen ? () => wsOpen(na[0]) : null, noteLabel: na && na[1] ? tr('ws.panes.' + na[1]) : null, overBands, ...(key === 'overload' ? { overBars: res.overModel ? barRects(res.overModel, ppd) : [], overNote: res.overModel && !res.overModel.windows.length ? tr('ws.wc.ov_none') : '', onOverMenu: (b) => wsOpen && wsOpen('F14', { tab: 'over', range: [b.from, b.to], view: isLeveled() ? 'leveled' : 'unleveled' }) } : {}), capY: paneOpts.showAvailability!==false && res.cap != null ? h - 6 - ((res.cap - vmin) / (vmax - vmin)) * (h - 12) : null, periods, bars, capacityLine:capacityLine(bars,h,strip), band: shp && shp.band ? { d: shp.band, color: (res.series[0] || {}).color } : null });
  }
  return out;
}

export function buildGanttHeadCols({ view, layOn, layDefs, eW, sdv, floatHead, spCols, p6W, chgOn, matx, mW }) {
  const raw = view === 'act' && layOn ? layDefs.map(c => ({ k: c.key, sortKey: c.sortKey, label: tr(c.label), title: tr(c.label), w: c.w, just: c.just })) : view === 'act' ? [
    { k: 'id', sortKey: 'id', label: 'ID', w: eW.id, just: 'center' }, { k: 'name', sortKey: 'name', label: tr('ws.gt.h_activity'), w: eW.name, just: 'flex-start' },
    { k: 'code', label: tr('ws.gt.h_code'), w: eW.code, just: 'center' },
    { k: 'dur', sortKey: 'dur', label: tr('ws.gt.h_dur'), w: eW.dur, just: 'flex-end' }, { k: 'sd', sortKey: 'sd', label: sdv && sdv.run ? tr('spider.col_lev_start') : tr('ws.gt.h_start'), w: eW.sd, just: 'flex-end' },
    { k: 'fd', sortKey: 'fd', label: sdv && sdv.run ? tr('spider.col_lev_finish') : tr('ws.gt.h_finish'), w: eW.fd, just: 'flex-end' }, { k: 'tf', sortKey: 'tf', label: sdv ? tr('spider.col_tf') : floatHead, title: sdv ? tr('spider.col_tf_title') : undefined, w: eW.tf, just: 'flex-end' },
    ...spCols.map(c => ({ k: c.key, sortKey: ASG_COL_DEFS[c.k] ? undefined : c.k, label: c.label, title: c.title, w: c.w, just: c.num ? 'flex-end' : 'flex-start' })),
    ...(p6W ? [{ k: 'p6s', label: tr('ws.p6d.h_start'), title: tr('ws.p6d.h_start_t'), w: p6W.s, just: 'flex-end', hideable: true }, { k: 'p6f', label: tr('ws.p6d.h_finish'), title: tr('ws.p6d.h_finish_t'), w: p6W.f, just: 'flex-end', hideable: true },
      { k: 'p6d', label: tr('ws.p6d.h_delta'), title: tr('ws.p6d.h_delta_t'), w: p6W.d, just: 'flex-end', hideable: true }] : []),
    ...(chgOn ? [{ k: 'chg', label: tr('ws.gt.h_change'), w: eW.chg, just: 'flex-end' }] : []),
  ] : matx ? [
    { k: 'm_lvl', label: tr('ws.gt.mc_level'), w: mW.lvl, just: 'center' }, { k: 'm_name', label: tr('ws.gt.mc_name'), w: mW.name, just: 'flex-start' }, { k: 'm_code', label: tr('ws.gt.h_code'), w: mW.code, just: 'center' },
    ...mW.nums.map(c => ({ k: 'm_' + c.k, label: c.label, w: c.w, just: 'flex-end', wrap: true })),
  ] : [
    { k: 'rname', label: tr('ws.gt.h_resource'), w: eW.rname, just: 'flex-start' }, { k: 'cap', label: tr('ws.gt.h_cap'), w: eW.cap, just: 'flex-end' },
    { k: 'peak', label: tr('ws.gt.h_peak'), w: eW.peak, just: 'flex-end' }, { k: 'over', label: tr('ws.gt.h_over'), w: eW.over, just: 'flex-end' },
    { k: 'qty', label: tr('ws.gt.h_qty'), w: eW.qty, just: 'flex-end' }, { k: 'rdur', label: tr('ws.gt.h_dur'), w: eW.rdur, just: 'flex-end' }, { k: 'cost', label: tr('ws.gt.h_cost'), w: eW.cost, just: 'flex-end' },
    { k: 'util', label: tr('ws.gt.h_util'), w: eW.util, just: 'flex-start' },
  ];
  return raw.map((c, i) => ({ ...c, key: 'hc' + i }));
}

export function buildGanttOverlays({ gs, gt, p, bl, range, ppd, rowH, day0, tierWin, rowTop, lc, fmtDate }) {
  const ddl0 = gs.dataDateLine ? dataDateLine(p.dataDate | 0, ppd, fmtDate) : null;
  const ddl = gs.dataDateLine ? { ...ddl0, ...(ddl0 ? { label: tr('ws.gt.dd_label', { d: fmtDate(p.dataDate | 0) }) } : {}), color: lc.dataDate, dash: lc.dash } : null;
  const gtMarkers = gs.showMarkers && p.ext && p.ext.F52 && p.ext.F52.markerTable ? markerShapes(p.ext.F52.markerTable, day0, 0, tierWin, ppd) : [];
  const notes = placeAnnotations(gs.annotations || [], { dayOf: (iso) => (Date.parse(iso + 'T00:00:00Z') - day0) / DAYMS, ppd, rowTop });
  const gtCurtains = (gs.curtains || []).filter((c) => c.visible !== false).map((c) => ({ ...c, x: Math.max(0, (Number(c.startDay || 0) - range.from) * ppd), w: Math.max(12, Math.max(1, Number(c.endDay || 0) - Number(c.startDay || 0)) * ppd) }));
  const gtTextAttachments = (gs.textAttachments || []).map((ta) => ({ ...ta, x: Math.max(0, (Number(ta.day || 0) - range.from) * ppd), y: Math.max(24, Number(ta.rowIdx || 0) * rowH + 6) }));
  const gtSpotlight = gs.progressSpotlight ? (() => { const sp = spotlightActivities(p, bl, { startDay: p.dataDate | 0, endDay: (p.dataDate | 0) + (gt.spotlightDays || 5) }); return { x: Math.max(0, (sp.startDay - range.from) * ppd), w: Math.max(12, (sp.endDay - sp.startDay) * ppd), count: sp.ids.length }; })() : null;
  const gtProgressLine = gs.progressLine ? progressLinePoints(p.activities, bl, p.dataDate | 0).map((pt, idx) => `${Math.max(0, Math.round((pt.xDay - range.from) * ppd))},${Math.round(idx * rowH + rowH / 2)}`).join(' ') : '';
  return { ddl, gtMarkers, notes, gtCurtains, gtTextAttachments, gtSpotlight, gtProgressLine };
}

const swatchColor = (sw) => (/background:(#[0-9A-Fa-f]{6})/.exec(sw) || /border-top:[\d.]+px solid (#[0-9A-Fa-f]{6})/.exec(sw) || [])[1] || '#6B6B6B';

export function buildGanttExportModel({ p, fmtDate0, calcStamp, headCols, gtRows, rowOf, layOn, rowGeo, p6W, chgOn, spCols, months, t2, bands, vlines, gtLinks, ddl, dlElapsed, ppd, actLegend, notes, chartW, gtPanels }) {
  const cols = headCols.map(c => ({ label: c.label, w: c.w, just: c.just }));
  const rowsM = gtRows.filter(r => !(r.isGroup && r.showRow === false)).map(r => {
    r = rowOf(r);
    if (layOn) return { kind: r.isGroup ? 'group' : 'act', h: r.h, cells: r.layCells || [], ...(r.isGroup ? { bar: r.geo && r.geo.bar, segs: r.geo && r.geo.segs, barTop: 10, barH: 6 } : (rowGeo.get(r.aid) || {})) };
    const p6E = p6W ? ['', '', ''] : [], chgE = chgOn ? [''] : [];
    if (r.asgNew) return { kind: 'act', h: r.h, cells: ['', '    '.repeat(r.ind) + r.label, '', r.dur, r.sd, r.fd, '', ...r.spCells.map(c => c.text), ...p6E, ...chgE], ...r.geo };
    if (r.isAsg) return { kind: 'act', h: r.h, cells: ['', '    ' + r.label, '', '', '', '', '', ...spCols.map(() => ''), ...p6E, ...chgE], ...r.geo };
    if (r.isGroup) return { kind: 'group', h: r.h, cells: ['', r.gName + '  ' + r.gCount, '', r.dur, r.sd, r.fd, '', ...spCols.map(() => ''), ...p6E, ...chgE], bar: r.geo && r.geo.bar, segs: r.geo && r.geo.segs, barTop: 10, barH: 6 };
    const p6c = p6W ? (r.p6Cells || [{ text: '' }, { text: '' }, { text: '' }]) : [];
    return { kind: 'act', h: r.h, cells: [r.id, r.name, r.code, r.dur, r.sd, r.fd, r.tf, ...(r.spCells || []).map(c => c.text), ...p6c.map(c => c.text), ...(chgOn ? [r.change] : [])], cellColors: [null, null, null, null, null, null, null, ...(r.spCells || []).map((c, i) => (spCols[i] && spCols[i].k === 'sig' && c.num != null ? c.color : null)), ...p6c.map(c => (c.differs ? '#FBF1DF' : null)), ...chgE.map(() => null)], ...(rowGeo.get(r.aid) || {}) };
  });
  return { title: (p.name || 'Gantt') + ' — ' + fmtDate0 + ' — ' + calcStamp, cols, rows: rowsM, top: months, bottom: t2, bands, vlines: vlines.map(v => ({ x: v.x, color: v.color })),
    links: gtLinks.map(l => ({ d: l.d, stroke: l.stroke, width: l.w, dash: l.dash })), dd: ddl, deadline: dlElapsed ? { x: dlElapsed * ppd } : null,
    legend: actLegend.map(l => ({ label: l.label, color: swatchColor(l.swatch) })),
    annotations: notes, chartW, headH: 46, panels: gtPanels.map(pn => ({ title: pn.title, h: pn.h, note: pn.note, paths: pn.paths.filter(q => q.d && !q.bar).map(q => ({ d: q.d, color: q.color })), bars: pn.bars, band: pn.band })) };
}

export function buildGanttSummary({ p, sdv, spU, spFmt, md, spanShown, unit, fmtDate0, finishText, layOn, layDefs, p6Classic, sumW, pal, sumH, lc }) {
  return {
    name: p.name, dur: sdv ? fmtFloatValue(spU === 'd' ? (sdv.run ? sdv.run.summary : sdv.a.project).durPlanD : (sdv.run ? sdv.run.summary : sdv.a.project).durPlanH, spU) : spanShown + unit,
    sd: sdv ? spFmt.date(sdv.run ? sdv.run.start : sdv.a.project.ES) : md && md.a.rows.length ? md.date(Math.min(...md.a.rows.map(r => r.ES))) : fmtDate0, fd: finishText,
    layCells: layOn ? rollCells(p, p.activities, layDefs, { name: p.name, sd: sdv ? spFmt.date(sdv.run ? sdv.run.start : sdv.a.project.ES) : fmtDate0, fd: finishText, dur: sdv ? '' : spanShown + unit }) : null,
    barStyle: 'position:absolute; left:0; top:' + (p6Classic ? 5 : 11) + 'px; width:' + sumW.toFixed(1) + 'px; height:' + (p6Classic ? 5 : 8) + 'px; background:' + pal.root + '; border-radius:' + (p6Classic ? '0' : '2px') + '; z-index:2; transition:width .3s;',
    lbl: finishText, lblStyle: 'position:absolute; left:' + (sumW + 8).toFixed(1) + 'px; top:0; line-height:' + sumH + 'px; font-family:\'IBM Plex Mono\',monospace; font-size:9px; color:#636363; white-space:nowrap; z-index:3;',
    h: sumH, ink: p6Classic ? lc.rootInk : null,
  };
}

export function buildGanttIntrModel({ p, st, gs, dd, E, ppd, fmtDate, onPick }) {
  const av = interruptionsAvailable(p), selA = st.selection && p.activities.find(x => x.id === st.selection);
  const chk = selA && stageCheck(selA), g = chk && interruptGeometry(p, selA, dd, E, ppd), rows = chk && chk.ok ? stageRows(p, selA) : [];
  return { mode: gs.interruptions, off: !av.ok, reason: av.ok ? '' : tr('ws.gt.intr_' + av.reason) + (av.reason === 'none' ? ' ' + tr('ws.gt.intr_none_name', { name: p.name || '' }) : ''), why: av.reason, f69: tr('ws.gt.intr_f69'), loading: tr('ws.gt.intr_loading'), busy: !!st.gtIntrBusy, label: tr('ws.gt.intr_label'),
    chips: ['bar', 'pieces', 'detailed'].map(k => ({ key: k, label: tr('ws.gt.intr_' + k), on: gs.interruptions === k, onClick: () => onPick(k, p.activities.length) })),
    table: chk && (gs.interruptions === 'detailed' || (gs.interruptions === 'pieces' && !chk.ok)) ? { id: selA.id, title: tr('ws.gt.intr_tbl_title', { id: selA.id, name: selA.name }), note: tr('ws.gt.intr_tbl_note', { d: selA.dur }), bad: chk.ok ? '' : tr('ws.gt.intr_bad_banner', { id: selA.id, n: chk.n, sum: chk.sum }),
      head: ['stage', 'vol', 'work', 'lag', 'start', 'end'].map(k => tr('ws.gt.intr_col_' + k)), total: tr('ws.gt.intr_total'),
      rows: rows.map((r, i) => { const q = g && g.stages[i]; return { key: r.stage, cells: [r.stage, +r.pct.toFixed(2), r.workD.toFixed(2), r.lag.toFixed(1) + ' d', q ? fmtDate(q.s) : '', q ? fmtDate(Math.max(q.s, q.f - 1)) : ''] }; }),
      sum: rows.length ? [100, rows.reduce((t, r) => t + r.workD, 0).toFixed(2), rows.reduce((t, r) => t + r.lag, 0).toFixed(1) + ' d'] : null } : null };
}

export function buildGanttSpChooser({ dgOk, dgLater, sdv, gs, p6Item, onToggleIn, onSet }) {
  const dragCals = ['activity', 'project', '24h'].map(k => ({ key: k, label: tr('spider.dragcal_' + k), on: gs.dragCal === k, onClick: () => onSet('dragCal', k) }));
  if (dgOk || dgLater) return {
    items: [...CHOOSABLE_COLS.filter(k => !LEVEL_ONLY_COLS.includes(k)).map(k => ({ key: k, label: tr(SPIDER_COLS[k].label), title: tr(SPIDER_COLS[k].title), on: gs.reserveCols.includes(k), locked: false, onClick: () => onToggleIn('reserveCols', k) })), ...p6Item],
    dragCals, onReset: () => { onSet('reserveCols', []); onSet('floatUnit', 'h'); onSet('dragCal', 'activity'); },
  };
  if (sdv) return {
    items: [...CHOOSABLE_COLS.filter(k => !LEVEL_ONLY_COLS.includes(k) || sdv.run || k === 'dly').map(k => ({ key: k, label: tr(SPIDER_COLS[k].label), title: tr(SPIDER_COLS[k].title), on: sdv.run && LEVEL_ONLY_COLS.includes(k) ? true : gs.spiderCols.includes(k), locked: !!sdv.run && LEVEL_ONLY_COLS.includes(k), onClick: () => onToggleIn('spiderCols', k) })), ...p6Item],
    dragCals, onReset: () => { onSet('spiderCols', ['ff', 'drag', 'crit']); onSet('floatUnit', 'h'); onSet('dragCal', 'activity'); },
  };
  return null;
}

export function buildGanttFooters({ view, nAct, tlLaneMode, gtTl, sdv, spU, floatHead, chgBase, showBase, matx, mgr, p, gs, dd, overN, fmtDate, md, calcStamp, openSets, gtActsLen, branchText }) {
  const fin = fmtDate(finishDayOf(dd.makespan));
  const ofLbl = gs.openFilter !== 'none' && openSets ? (T('of.' + gs.openFilter) || OPEN_LABEL[gs.openFilter] || gs.openFilter) : '';
  const gtCaption = tr('ws.gt.cap_' + (dd.kind === 'cpm' ? 'cpm' : dd.kind === 'placing' ? 'placing' : dd.kind === 'search' ? 'search' : 'leveled')) + ' · ' + tr('ws.gt.cap_start', { d: fmtDate(0) }) + (md ? ' · ' + tr('nav.gantt_minute_dates') : '') + (sdv ? ' · ' + tr('spider.gantt_minute_dates') + ' · ' + calcStamp() : ' · ' + T(md ? 'cpmSrc.min' : 'cpmSrc.day')) + (ofLbl ? ' · ' + ofLbl + ' ' + gtActsLen : '') + branchText;
  const gtFootLeft = view === 'tl'
    ? tr('ws.gt.foot_tl', { n: nAct, lane: tr('ws.gt.lane_' + tlLaneMode + '_n') }) + (gtTl && gtTl.hists.length ? ' · ' + tr('ws.gt.foot_tl_hist') : '')
    : view === 'act'
    ? (sdv ? tr('ws.gt.g_activities', { n: nAct }) + ' · ' + tr('spider.foot_left', { unit: spU === 'd' ? tr('spider.unit_d') : tr('spider.unit_h') }) : tr('ws.gt.foot_act', { n: nAct, tf: floatHead })) + (chgBase ? ' · ' + tr('ws.gt.foot_change') : '') + ' · ' + tr(showBase ? 'ws.gt.foot_base' : 'ws.gt.foot_float')
    : matx ? tr('ws.gt.mode_mat') + ' · ' + mgr.data.mats.length
    : tr('ws.gt.foot_res', { n: p.resources.length, what: tr(gs.histAvail ? 'ws.gt.availability' : 'ws.gt.capacity') });
  const gtFootRight = view === 'tl' ? tr('ws.gt.right_tl', { d: fin }) : view === 'act' ? tr('ws.gt.right_act', { d: fin }) : matx ? tr('ws.gt.mat_pill', { n: mgr.nActs, m: mgr.nAll }) : (overN ? tr('ws.gt.right_over', { n: overN }) : tr('ws.gt.right_ok')) + ' · ' + tr('ws.gt.right_res');
  return { gtCaption, gtFootLeft, gtFootRight };
}
