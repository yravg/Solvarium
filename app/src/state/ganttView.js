import {canEdit,getRole} from '../projects/role.ts';
import {savedBar,savedLink,savedPhaseEndpoint} from '../analysis/gantt/spiderBars.ts';
import {savedTiers} from '../analysis/gantt/spiderAxis.ts';
import { defaultColumnView } from '../analysis/gantt/spiderDefaults.ts';
import { startPositions, comparisonBar, originalBars, savedLabel, savedSummary, phaseMembers } from '../analysis/gantt/spiderDates.ts';
import { emptyBands, savedExceptions, objectRows, spiderBand, spiderCell as savedCell, savedSchedule, sourceSpan, savedSplit, savedBeginFraction, savedLeadDays, savedColumns, savedGroup, savedObjectCells, sessionMode } from '../analysis/gantt/spiderView.ts';
// Gantt tab values: the P6-style activity table, timeline geometry, links, bands and filters, computed for renderVals. Mixed into App (T-08-01).
// Spider parity (F47-F53): every display option comes from st.gantt through analysis/gantt/settings.js, so a saved layout reproduces the view.
import { S } from './shared.ts';
import { dayMonth, monthShort } from '../i18n/format.js';
import { exportTimelinePng } from '../views/TimelineView.tsx';
import { getLocale, tr } from '../i18n/index.js';
import { actionMarker } from '../analysis/xlg/fieldActions.ts';
import { layoutTimeline } from '../views/timelineLayout.ts';
import { linkPath } from '../analysis/gantt/linkPath.ts';
import { ganttLinkPaint } from '../workspace/logic/logicReview.js';
import { LAZY, lastOnly } from '../analysis/gantt/rowWindow.ts';
import { progressPct, pctTypeNote, activityBac } from '../analysis/gantt/progress.ts';
import { normalizeSettings, ASG_COLS } from '../analysis/gantt/settings.js';
import { withPanes } from '../analysis/gantt/diagrams.js';
import { spiderTrendPanel, spiderActExpenses } from '../analysis/gantt/spiderPanes.ts';
import { resolvePpd, resolveRange, buildTiers, nonWorkBands, shadingCalendar } from '../analysis/gantt/timescale.ts';
import { freeFloats, floatOf, floatSpan, floatTail, alapBar, flexLine, constraintMarks, drivingLinkSet, longestPathLinks, fragnetTieIns, TIE_LINK, splitGaps, resourceDependencies, minuteFloatText } from '../analysis/gantt/layers.ts';
import { getPanels } from '../workspace/logic/panels.js';
import { pauseGapsDays, pieceGapsDays } from '../workspace/logic/interruptions.js';
import { interruptGeometry, interruptItems } from '../analysis/gantt/interrupt.ts';
import { cancelledBar, branchCaption } from '../workspace/logic/ganttBranch.js';
import { ruleFor, colorOf, fieldValue, groupSegments, labelText, tooltipText, rowHeightFor, labelBox, showBarLabels, labelRowsPerCell, resolvedLabelPos } from '../analysis/gantt/colors.ts';
import { filterActivities, groupKeyOf, blockKeys, groupVisibility, openEndSets } from '../analysis/gantt/filters.ts';
import { bandTree, bandLabel, bandColor, classicWbsBand, dateIntervalBandTree } from '../analysis/gantt/groupSort.ts';
import { layColumns, layCellsOf, rollCells, activityRowPx, rowChrome } from '../workspace/p6bp/layouts.js';
import { bandClickPatch } from '../workspace/shell/adapter.js';
import { resourceGanttRows } from '../analysis/gantt/resourceRows.ts';
import { materialGanttRows, matCols, MAT_COL_W } from '../analysis/gantt/materialRows.ts';
import { MG } from '../analysis/gantt/expandRows.ts';
import { materialActRows, legacyAsgRows } from '../analysis/gantt/actSubRows.ts';
import { costPanel, workloadPanel, trendPanel } from '../analysis/gantt/resource.ts';
import { ganttSvgPages, toCsv, ganttXlsxSheets } from '../analysis/gantt/svgExport.ts';
import { messageCounts, managerTexts } from '../workspace/logic/ganttExtraCols.js';
import { outOfSequence } from '../analysis/forensics/oos.ts';
import { explainActivity } from '../analysis/explain/scheduleExplain.js';
import { elementCounts } from '../bim/counts.js';
import { fieldColumns } from '../workspace/logic/spiderFieldList.js';
import { ganttViewHelpers } from './ganttViewHelpers.ts';
import { writeXlsx, download, XLSX_MIME } from '../analysis/quality/xlsx.ts';
import { daygridAnalysis } from '../workspace/logic/reserveView.js';
import { ganttMaterials, materialsReadable } from '../workspace/logic/materials.js';
import { lockOf } from '../workspace/logic/editions.js';
import { makeCtx as matCtx } from '../workspace/logic/ctx.js';
import { signalsOf, typeColor, ganttLine, lineCss, typeOf } from '../workspace/logic/signals.js';
import { userPref, critKind, critCss, evaColor } from '../util/userPrefs.ts';
import { GANTT_THEME_PRESETS, ganttThemeOf, SCHEDULING_LAYOUT_PRESETS, schedulingLayoutOf, p6ThemeContext, phaseTextOf, isHammock, linkFilter, asgRows, statusLine, dcmaCounts, evaPane, acwpPanel, scenarioTrendPanel, probTrendPanel, mcTrendPanel, materialPanel, userFieldPanel, cashFlowPanel } from '../workspace/logic/ganttPanes.js';
import { computeTable } from '../workspace/logic/userFields.js';
import { SPIDER_COLS, ASG_COL_DEFS, CHOOSABLE_COLS, LEVEL_ONLY_COLS, spiderCell, fmtFloatValue, sortCodes } from '../analysis/gantt/spiderCols.ts';
import { finishDayOf, actFinishDay, actStartDay, spanDays } from '../util/finishDay.js';
import { readAssignments } from '../workspace/logic/resModel.js';
import { overModelOf } from '../analysis/gantt/overloadBar.ts';
import { asgTree, isAsgOpen } from '../analysis/gantt/asgTree.ts';
import { makeColTextOf, buildActLegend, buildGanttLegend, tfCellColor } from '../workspace/logic/ganttColText.js';
import { computePaneSplit, buildActRowCells, buildActRowDiff, buildCompareOnlyRow, buildSpiderGroupSpan, makeGanttSortVal, buildAsgSubRows, buildGanttLowerPanes, buildGanttHeadCols, buildGanttOverlays, buildGanttExportModel, buildGanttSummary, buildGanttIntrModel, buildGanttSpChooser, buildGanttFooters } from '../workspace/logic/ganttViewModel.js';

const T = (k, v) => tr('gs.' + k, v);
const DAYMS = 86400000;
export const ganttViewActions = {
  ...ganttViewHelpers,
  ganttVals({ crash, dd, geom, overN, p, playback, spanShown, st, unit, sdv, printDiagrams }) {
    const gt = defaultColumnView(st.gantt || { zoom: 'week', links: null },p);
    const gs = withPanes(normalizeSettings(printDiagrams === 'all' ? {...gt, diagrams:true} : gt), !!p.spiderSource);
    if (!gs.rcpHighlight && dd.kind !== 'cpm' && !dd.crashed && this.baseline) geom = { ...geom, crit: this.baseline.critical };
    const nAct = p.activities.length;
    const { p6Mode, p6Skin, p6Classic, p6Chrome, p6ChromeClassic, themeId, themePreset, themeActive, lc, pal } = p6ThemeContext(getPanels().get('header'), gt, st, p.ext);
    const barCol = (k, d) => (gs.barColors && gs.barColors[k]) || d;
    const gtLinksOn = gt.links == null ? nAct <= 60 : gt.links;
    let gtv = { ganttVisible: false, gtRows: [], gtMonths: [], gtT2: [], gtVLines: [], gtBands: [], gtLinks: [], gtHeadCols: [], gtZoomChips: [], gtLegend: [], gtTableW: 490, gtChartW: 200, gtTotalW: 690, gtRowH: 24, gtLinksTop: 76, gtLinksH: 10, gtHasDl: false, gtDlX: 0, gtDlLabel: '', gtCaption: '', gtFootLeft: '', gtFootRight: '', gtSum: { name: '', dur: '', sd: '', fd: '', barStyle: 'display:none;', lbl: '', lblStyle: 'display:none;' }, gtLinksToggle: () => {}, gtLinksLabel: '', gtLinksStyle: '', gtActMode: true, gtResMode: false, gtModeChips: [], gtResRows: [], gtNameW: 194, gtSumNameW: 234, gtGrpNameW: 234, gtResNameW: 180, gtHasWbs: false, gtWbsToggle: () => {}, gtWbsLabel: '', gtWbsStyle: '', gtColDown: () => {} };
    if (st.tab === 'gantt' || st.f203View === 'gantt' || printDiagrams) {
      const isConG = p.defaultCal === 'wd5';
      const calG = p.calendars[p.defaultCal];
      const dlElapsed = p.deadlineWd ? (calG.workList[Math.min(p.deadlineWd - 1, calG.workList.length - 1)] + 1) : null;
      const day0 = this.startUTC(), DAY = DAYMS, DT = t => new Date(day0 + t * DAY);
      const sourceMode = gt.layoutId?.startsWith?.('m:') && gt.spiderFields?.length;
      if (sourceMode) dd = savedSchedule(p, dd, day0);
      const actMk = actionMarker(p.ext, DT(p.dataDate | 0).toISOString().slice(0, 10));
      const base = dd.crashed ? dd.res : this.baseline;
      const bl = sourceMode && base ? savedSchedule(p, base, day0, true) : base;
      const showBase = dd.kind !== 'cpm';
      const revCmp = gs.showCompared && gs.compareKey !== 'baseline' ? this.gtCompared(gs.compareKey, p, st.startDate) : null;
      const cmpFinish = revCmp ? Math.max(0, ...Object.values(revCmp.F)) : 0;
      const fullSpan = Math.max(dd.makespan, this.baseline.makespan, dlElapsed || 0, this.leveled ? this.leveled.makespan : 0, cmpFinish);
      const ppd = resolvePpd(gs, { fullSpan, viewW: Math.max(160, (st.gtViewW || 1000) - 40), dataDate: p.dataDate | 0 });
      const range = resolveRange(gs, { fullSpan, day0 });
      const win = Math.max(range.to, fullSpan + Math.max(7, Math.round(fullSpan * 0.05)));
      const tableW0 = Math.max(380, Math.min(760, Math.round(gt.tableW || 520)));
      const chgOn = !!this.changeBaseline, chgW = chgOn ? 56 : 0, codeW = 48;
      const mv = dd.kind === 'cpm' && !dd.crashed && !sdv ? this.minuteView() : null, md = mv && mv.passed ? mv : null;
      const matBad = (gt.view === 'mat' || gs.showMaterials) && !materialsReadable(p.ext && p.ext.F59);
      const matCount = (m => (Array.isArray(m) ? m.length : 0))(p.ext && p.ext.F59 && p.ext.F59.materials), matLock = lockOf('F68', tr('ws.gt.mode_mat'));
      const matInvalid = !materialsReadable(p.ext && p.ext.F59);
      const matx = gt.view === 'mat' && !matBad && gs.resActs !== false;
      const view = gt.view === 'res' || matx ? 'res' : gt.view === 'tl' ? 'tl' : 'act';
      const matMode = gt.view === 'mat' && !matBad && !matx;
      const spFmt = sdv ? this.spiderFmt() : null, spU = gs.floatUnit, spDrag = sdv && gs.spiderCols.includes('drag') && !sdv.run ? this.spiderDragState() : null;
      const finishText = (this._finishKpi && this._finishKpi.value) || (sdv ? spFmt.date(sdv.run ? sdv.run.finish : sdv.a.finish) : md ? md.date(md.a.finish) : this.fmtDate(finishDayOf(dd.makespan)));
      const lazy = view === 'act' && nAct > Math.min(LAZY.rows, LAZY.view);
      const dgCan = !sdv && !p.spiderSource && view === 'act' && dd.kind === 'cpm' && !dd.crashed, dgLater = dgCan && lazy && !gs.reserveCols.length;
      const dgv = dgCan && !dgLater ? daygridAnalysis(p, st.startDate) : null, dgOk = !!(dgv && dgv.ok);
      const dgDrag = dgOk && gs.reserveCols.includes('drag') ? this.dgDragState(dgv.a) : null;
      const spRc = sdv && sdv.run ? sdv.run.rows : null;
      const wide = md ? { d: 0, 'h:mm': 1, 'h:mm:ss': 2 }[md.disp] || 0 : spFmt ? { d: 0, 'h:mm': 1, 'h:mm:ss': 2 }[spFmt.disp] || 0 : 0;
      const dateW = [82, 116, 134][wide], durW = [52, 84, 100][wide], tfW = [40, 84, 100][wide];
      const nameW = Math.max(220, tableW0 - 296 - chgW - codeW), resNameW = tableW0 - 310;
      const cwv = (k, d) => Math.max(28, Math.min(700, (gt.colW || {})[k] ?? d));
      const eW = { id: cwv('id', 40), name: cwv('name', nameW), code: cwv('code', codeW), dur: cwv('dur', durW), sd: cwv('sd', dateW), fd: cwv('fd', dateW), tf: cwv('tf', tfW), chg: chgOn ? cwv('chg', 56) : 0, rname: cwv('rname', resNameW), cap: cwv('cap', 46), peak: cwv('peak', 46), over: cwv('over', 52), util: cwv('util', 166), qty: cwv('qty', 64), rdur: cwv('rdur', 52), cost: cwv('cost', 72) };
      const spKeys = sdv && view === 'act' ? [...CHOOSABLE_COLS.filter(k => !LEVEL_ONLY_COLS.includes(k) && gs.spiderCols.includes(k)), ...(sdv.run ? LEVEL_ONLY_COLS : gs.spiderCols.includes('dly') ? ['dly'] : [])] : dgOk && view === 'act' ? CHOOSABLE_COLS.filter(k => !LEVEL_ONLY_COLS.includes(k) && gs.reserveCols.includes(k)) : [];
      const whyOn = view === 'act' && gs.whyCol, whyMap = whyOn ? (this.whyReasons() || {}).byId : null;
      if (whyOn && !spKeys.includes('why')) spKeys.push('why');
      const xMsg = view === 'act' && gs.msgCol ? this.memo('xMsg', [p.ext], () => messageCounts(p)) : null, xMgr = view === 'act' && gs.mgrCol ? this.memo('xMgr', [p.ext], () => managerTexts(p)) : null;
      if (xMsg) spKeys.push('msgs'); if (xMgr) spKeys.push('mgr');
      const xElm = view === 'act' && gs.elmCol ? this.memo('xElm', [p.ext], () => elementCounts(p)) : null;
      if (xElm) spKeys.push('elm');
      const fDrag = view === 'act' && gs.fieldCols.some(c => /^f_DRAG[HD]/.test(c)) ? (sdv ? (sdv.run ? sdv.run.drag : this.spiderDragState().map) : dgOk ? this.dgDragState(dgv.a).map : null) : null;
      const fld = view === 'act' && gs.fieldCols.length ? this.memo('gtFld', [p, dd, bl, sdv, dgv, st.startDate, JSON.stringify(gs.fieldCols), fDrag], () => fieldColumns(p, gs.fieldCols, { cpm: { ...dd, TF: bl && bl.TF, critical: bl && bl.critical }, early: bl, unit: 'wd', day0, fmtDay: (d) => this.fmtDate(d), currency: p.currency || '', compared: this.changeBaseline || null, drag: fDrag ? (id) => fDrag.get(id) : null, sp: sdv ? (id) => sdv.a.byCode.get(id) : dgOk ? (id) => dgv.a.byCode.get(id) : null })) : null;
      const saved = savedColumns(gt, fld, p);
      const layDefs = saved || (view === 'act' && (gs.layCols || []).length ? layColumns(gs.layCols, gs.colW) : null), layOn = !!layDefs;
      const fldBy = new Map(fld ? fld.cols.map(r => ['f:' + r.id, r]) : []);
      for (const k of fldBy.keys()) spKeys.push(k);
      const asgNew = view === 'act' && !!gs.asgShow;
      const AA = asgNew ? this.memo('asgA', [p, p.activities, p.resources, p.spiderSource], () => readAssignments(p)) : null;
      if (asgNew && sdv && AA.byAct.size) for (const k of ASG_COLS) if (gs.asgCols.includes(k)) spKeys.push(k);
      const asgCache = asgNew ? this.memo('asgTrees', [p, p.activities, p.resources, p.spiderSource, AA], () => new Map()) : null;
      const spExp = asgCache && p.spiderSource ? this.memo('spExp', [p, p.activities, p.spiderSource], () => spiderActExpenses(p)) : null;
      const asgOfId = (id) => { let t = asgCache.get(id); if (!t) asgCache.set(id, t = asgTree(p, id, AA)); return t; };
      const spCols = spKeys.map(k => { const fr = fldBy.get(k); if (fr) return { k, key: 'sp_' + k, label: fr.name, title: fr.code + (fr.riskNa ? ' · ' + tr('ws.gsf.risk_na') : fr.field ? '' : ' · ' + tr(fr.fromFile ? 'ws.gsf.from_file' : 'ws.gsf.no_value')), w: cwv('sp_' + k, (fr.field && fr.field.w) || 90), num: !!(fr.field && fr.field.num) };
        const D = SPIDER_COLS[k] || ASG_COL_DEFS[k]; return { k, key: 'sp_' + k, label: tr(D.label), title: tr(D.title), w: cwv('sp_' + k, D.w), num: D.num }; });
      const spW0 = spCols.reduce((t, c) => t + c.w, 0);
      const p6v = view === 'act' && this.p6DatesView ? this.p6DatesView() : null;
      const p6dw = p6v ? (p6v.disp === 'd' ? 84 : p6v.disp === 'h:mm:ss' ? 140 : 120) : 0, p6W = p6v ? { s: cwv('p6s', p6dw), f: cwv('p6f', p6dw), d: cwv('p6d', p6v.disp === 'd' ? 60 : 86) } : null;
      const spW = spW0 + (p6W ? p6W.s + p6W.f + p6W.d : 0);
      const mW = matx ? { lvl: cwv('m_lvl', MAT_COL_W.lvl), name: cwv('m_name', MAT_COL_W.name), code: cwv('m_code', MAT_COL_W.code), nums: matCols().map(c => ({ ...c, w: cwv('m_' + c.k, MAT_COL_W.num) })) } : null;
      const chartW = Math.max(Math.ceil(win * ppd) + 170, Math.max(0, st.gtViewW || 0));
      const tierWin = ppd > 0 ? Math.max(win, Math.ceil(chartW / ppd)) : win;
      const timeline = sourceMode && sourceSpan(gt.spiderGroups?.['0'],day0);
      const lead = savedLeadDays(gt, day0), fraction = sourceMode && lead ? savedBeginFraction(gt) : 0;
      const originals = saved && p.ext?.SPMODES?.viewDates ? p.spiderSource : null;
      const comparison = sourceMode && p.ext?.SPMODES?.values; const priorActivities = originalBars(originals?.activities,day0,ppd);
      const priorGroups = originalBars(originals?.wbsCont,day0,ppd);
      const startMarks = sourceMode ? startPositions(p.spiderSource?.activities,day0,ppd) : null;
      const { tableW, two, leftCols, rightCols, paneL, paneR, tableXL, paneW: contentW, tableX } = savedSplit(gt, saved, computePaneSplit({ view, matx, layOn, gtView: gt.view, eW, spW, mW, layDefs, tableW0, gt, hostW: st.gtHostW || 0 }));
      const gutter = saved ? 69 : 0, paneW = contentW + gutter;
      const denseK = getPanels().get('header').density === 'compact' ? 0.82 : 1;
      const crk = critKind();
      const baseRowH = saved && !gt.rowH ? 19 : p6Classic && !gt.rowH ? 24 : activityRowPx(gt.rowH, userPref('density', 'auto'), nAct, denseK);
      const labelRows = labelRowsPerCell(gs), rowH = rowHeightFor(baseRowH, labelRows);
      const fsN = nAct <= 45 ? 11.5 : nAct <= 80 ? 10.5 : 9.5;
      const headerH = saved ? 51 : 46, sumH = saved ? 0 : p6Classic ? 24 : 30;
      const MO = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'], en = getLocale() === 'en';
      const mon = (m) => (en ? MO[m] : monthShort(m));
      const rowsInView = () => {
        const focusIds = gt.focus ? new Set(gt.focus.ids) : null;
        const all = focusIds ? p.activities.filter(a => focusIds.has(a.id)) : p.activities;
        const selSet = st.selection ? new Set([st.selection]) : new Set();
        if (view === 'act' && ((gs.openFilter !== 'none' && gs.openFilter !== 'normal') || gs.filterRes || gs.selMode !== 'all') && bl && bl.ok !== false) {
          const kept = new Set(filterActivities(p, bl, gs, selSet).map(a => a.id));
          return { all, kept: all.filter(a => kept.has(a.id)), selSet };
        }
        return { all, kept: all, selSet };
      };
      const kept0 = rowsInView().kept, calShade = this.memo('gtShade', [p, kept0], () => shadingCalendar(p, kept0));
      const isWorkDay = t => (t >= 0 && t <= calShade.horizon ? !!calShade.isWork[t] : !!calShade.week[(calShade.day0 + t % 7 + 7) % 7]);
      const explicitTimeScale=gt.timeStripZoom && gt.ppd==null;
      const tierOptions = { weekNumbering: gs.weekNumbering, monthNumbering: gs.monthNumbering, dayFmt: (ms) => dayMonth(ms), monthName: mon, isWorkDay: saved || gs.shadeNonWork ? (t) => isWorkDay(t - lead) : () => true, shade: gs.shadeNonWork, major: !explicitTimeScale && gs.timescale?.major || null, minor: !explicitTimeScale && gs.timescale?.minor || null };
      const tiers = sourceMode && !explicitTimeScale
        ? savedTiers(day0 - lead * DAY, tierWin + lead, ppd, t => isWorkDay(t - lead), fraction)
        : lead
          ? buildTiers({ day0: day0 - lead * DAY, win: tierWin + lead, ppd, ...tierOptions })
          : buildTiers({ day0, win: tierWin, ppd, ...tierOptions });
      if(sourceMode && explicitTimeScale && fraction){
        for(const cell of [...tiers.top,...tiers.bottom,...tiers.vlines])cell.x-=fraction*ppd;
      }
      const months = tiers.top, t2 = tiers.bottom, vlines = saved ? t2.map(t=>({key:t.key,x:t.x,color:'#cccccc'})) : tiers.vlines.slice();
      const bands = !saved && gs.shadeNonWork ? nonWorkBands(calShade, tierWin, ppd) : [];
      const chrome = rowChrome(baseRowH), barH = saved ? 8 : p6Classic ? 11 : chrome.barH;
      const yPad = saved ? 5 : (p6Classic ? 3 : chrome.yPad) + (labelRows > 1 ? rowH - baseRowH : 0);
      const showLbl = showBarLabels(gs);
      const emptyTree = sourceMode && !p.activities.length && Array.isArray(gt.spiderOrder) && gt.spiderOrder.length;
      const hasWbs = !!emptyTree || p.activities.some(a => a.wbs), useWbs = gs.structure !== 'wbs' ? true : hasWbs && gt.wbs !== false;
      const collapsed = gt.collapsed || {}, blockOf = gs.structure === 'block' ? blockKeys(p) : null;
      const chgBase = this.changeBaseline;
      const fmtChg = (d) => (d == null || d === 0 ? null : (d > 0 ? '+' : '−') + Math.abs(d) + 'd');
      const layersOn = !saved && dd.kind === 'cpm' && !dd.crashed && bl && bl.ok !== false;
      const sigs = signalsOf(p.ext), sigCode = gs.colorSignal || 'SIG_TF', sigDef = (gs.colorSignal || gs.signalMarkers || gs.spiderCols.includes('sig') || gs.reserveCols.includes('sig')) ? sigs[sigCode] : null;
      const ffMap = layersOn && (gs.floatKind === 'ff' || (sigDef && sigDef.field === 'ff') || gs.tipFields.includes('ff') || gs.labelFields.includes('ff')) ? this.memoCpm('gtFf', [p, bl], () => freeFloats(p, bl)) : null;
      const rates = Object.fromEntries((p.resources || []).map(r => [r.id, +r.rate || 0]));
      const resColors = Object.fromEntries((p.resources || []).map(r => [r.id, r.color]));
      const rule = (() => { const r = ruleFor(gs); return r ? JSON.parse(JSON.stringify(r)) : null; })();
      const fieldCtx = { tf: (id) => (bl.TF ? bl.TF[id] : undefined), pct: (a) => progressPct(a, gs.progressField, { bac: 1 }) };
      const has = this.memo('gtHas', [p], () => ({ bac: p.activities.some(a => activityBac(a, rates) > 0), hammock: p.activities.some(isHammock), ms: p.activities.some(a => a.dur === 0), cstr: p.activities.some(a => constraintMarks(a).length), ties: fragnetTieIns(p) }));
      const oosBySuccessor = this.memo('gtOos', [p], () => {
        const bySuccessor = new Map();
        try {
          for (const row of outOfSequence(p)) {
            const rows = bySuccessor.get(row.to) || [];
            rows.push(row);
            bySuccessor.set(row.to, rows);
          }
        } catch { return new Map(); }
        return bySuccessor;
      });
      const hasBac = has.bac;
      const mainRes = (a) => { const k = Object.keys(a.req || {}).sort((x, y) => (a.req[y] || 0) - (a.req[x] || 0))[0]; return k ? ((p.resources || []).find(r => r.id === k) || { name: k }).name : ''; };
      const actById = this.actMap();
      const rebuild = (id) => { const a = actById.get(id); if (a) mkActRow(a); };
      const rowGeo = lazy ? lastOnly(rebuild) : new Map();
      const fvs = lazy ? lastOnly(rebuild) : new Map();
      const mkActRow = (a, lvl = 0) => {
        const Sv = dd.S[a.id], Fv = dd.F[a.id];
        const mr = md ? md.a.byCode.get(a.id) : null;
        const sr = sdv ? sdv.a.byCode.get(a.id) : null, lr = sr && spRc ? spRc.get(a.id) : null;
        const dsr = dgOk ? dgv.a.byCode.get(a.id) : null;
        const { sigMark, spOpt, spCells, p6Cells } = buildActRowCells({ p, a, sr, lr, dsr, gs, bl, sdv, spRc, spU, spDrag, dgDrag, sigDef, ffMap, hasBac, whyMap, fmtDate: (d) => this.fmtDate(d), asgOfId, spExp, fldBy, fld, xMsg, xMgr, xElm, spCols, p6v, p6EngineOf: (id) => this.p6EngineOf(id, dd, md), spiderDelayText: (r) => this.spiderDelayText(r) });
        const placed = Sv !== undefined, isCrit = saved && p.ext?.SPMODES?.values?.f_Critical ? p.ext.SPMODES.values.f_Critical[a.id] === '1' : geom.crit.has(a.id), isMs = a.dur === 0, sel = st.selection === a.id;
        const x = placed ? Sv * ppd : 0, w = placed ? Math.max(2, (Fv - Sv) * ppd) : 0;
        const sd = sr ? spFmt.date(lr ? lr.start : sr.ES) : mr ? md.date(mr.ES) : placed ? this.fmtDate(actStartDay(a, Sv)) : '—';
        const fd = sr ? spFmt.date(lr ? lr.F : sr.EF) : mr ? md.date(mr.EF) : placed ? this.fmtDate(actFinishDay(a, Fv)) : '—';
        const spDurH = sr ? sdv.a.net.tasks[sr.i].dur / (3600000 / sdv.a.unit) : null;
        const durTxt = sr ? fmtFloatValue(spU === 'd' ? spDurH / sr.dayH : spDurH, spU) : mr ? md.work(md.a.net.tasks[mr.i].dur, mr) : (dd.crashed && dd.crashDur && dd.crashDur[a.id] != null ? dd.crashDur[a.id] : a.dur) + unit;
        const tfv = bl.TF[a.id];
        const aCal = p.calendars && (p.calendars[a.cal || p.defaultCal] || p.calendars[p.defaultCal]);
        const flv = layersOn ? floatOf(gs.floatKind, a.id, bl, ffMap, aCal) : undefined;
        const tail = layersOn && placed && !isMs ? floatTail(Sv, Fv, floatSpan(aCal, Sv, Fv, flv), ppd) : null;
        const alap = layersOn && gs.showAlap && placed && !isMs ? alapBar(bl, a.id, ppd) : null;
        const flex = layersOn && gs.showFlex && placed && !isMs ? flexLine(bl, a.id, ppd) : null;
        const { cmp, change, changeColor, changed, cut, barEdge, shortCode } = buildActRowDiff({ a, Sv, Fv, isMs, placed, gs, revCmp, showBase, p6Classic, bl, ppd, chgBase, fmtChg, crash });
        const pct = progressPct(a, gs.progressField, { bac: hasBac ? 1 : 0 }), pNote = pctTypeNote(a);
        const ruleColor = rule ? colorOf(rule, fieldValue(rule.field, a, fieldCtx), resColors) : null;
        const typeCol = typeColor(p.ext, a, pal), tType = typeOf(a);
        const fill = saved ? (isCrit ? '#ff0000' : isHammock(a) ? '#ffff00' : '#8cff8c') : ruleColor || (gs.colorSignal && sigMark ? sigMark.color : null) || (isHammock(a) ? typeCol : isCrit ? barCol('critical', pal.critical) : (tType === 'Duration' ? barCol('normal', typeCol) : typeCol));
        const lineForm = ganttLine(p.ext, a);
        const twoTone = (gs.twoTone || p6Classic) && pct != null && pct > 0 && a.dur > 0;
        const actCol = barCol('actual', p6Classic ? pal.actual : '#9A9A92');
        const bg = twoTone ? (pct >= 100 ? actCol : 'linear-gradient(to right,' + actCol + ' 0,' + actCol + ' ' + pct + '%,' + fill + ' ' + pct + '%,' + fill + ' 100%)') : fill;
        const fv = { name: a.name, id: a.id, dur: durTxt, tf: sr ? spiderCell('tf', sr, spOpt).text : tfv === undefined ? '' : (mr ? md.work(mr.TF, mr) : tfv + unit), ff: mr ? minuteFloatText('ff', md, mr) : ffMap && ffMap[a.id] !== undefined ? ffMap[a.id] + unit : '', sd, fd, pct: pct == null ? '' : pct + '%', res: mainRes(a), wbs: a.wbs || '', es: sd + ' → ' + fd,
          code: (a.codes || []).join(', '),
          ls: bl.LS && bl.LS[a.id] !== undefined ? this.fmtDate(bl.LS[a.id]) + ' → ' + this.fmtDate(Math.max(bl.LS[a.id], bl.LF[a.id] - 1)) : '' };
        fvs.set(a.id, fv);
        const lblTxt = saved && placed ? a.name : showLbl && placed ? labelText(gs.labelFields, fv) : '';
        const pos = resolvedLabelPos(gs);
        const lb = labelBox(pos, x, w, rowH, yPad, barH, fsN - 1.5);
        const tailEnd = tail && !tail.neg ? tail.w : 0;
        const lblLeft = isMs && pos === 'beside' ? x + 9 : pos === 'beside' ? x + w + tailEnd + 7 : lb.left;
        const marks = gs.showConstraints && placed ? constraintMarks(a).map(c => ({ x: c.day * ppd, glyph: c.glyph, title: c.type + (c.day != null ? ' ' + this.fmtDate(c.day) : '') })) : [];
        const ig = gs.interruptions !== 'bar' && placed && !isMs ? interruptGeometry(p, a, dd, this.E, ppd) : null;
        const gaps = [...(gs.minGap > 0 && placed && !isMs ? splitGaps(p.calendars[a.cal || p.defaultCal], Sv, Fv, gs.minGap) : []), ...(placed && !isMs ? (ig && ig.bad ? (dd.kind === 'airl' ? pieceGapsDays(dd.res, a.id) : []) : pauseGapsDays(p, a, dd, this.E)) : [])];
        const cxb = placed ? cancelledBar(p, a, Sv, this.E) : null;
        const tipBase = tooltipText(gs.tipFields, fv);
        const explainTip = placed ? (explainActivity({ project: p, cpm: bl, activityId: a.id, totalFloat: tfv, freeFloat: ffMap ? ffMap[a.id] : undefined, critical: isCrit, fmtDate: (d) => this.fmtDate(d), oosRows: oosBySuccessor.get(a.id) || [], activitiesById: actById }) || {}).hoverSummary || '' : '';
        rowGeo.set(a.id, { bar: placed && !isMs ? { x, w, color: fill, crit: isCrit ? crk : '' } : null, ms: placed && isMs && gs.showMilestones ? { x, color: isCrit ? barCol('critical', '#C2410C') : barCol('milestone', '#171717') } : null, alap, tail, flex, cmp, pct: pct || 0, label: lblTxt, labelX: lblLeft, labelInside: lb.inside && pos === 'inside', labelY: pos === 'beside' ? undefined : lb.top + fsN, marks: marks.map(m => ({ x: m.x, glyph: m.glyph })), barTop: yPad, barH });
        const arow = {
          key: a.id, aid: a.id, isAct: true, isGroup: false, h: rowH, dayS: Sv, dayF: Fv, placed, isMs, barTop: yPad, barH, wbs: a.wbs || '', canHandle: placed && !isMs, id: a.id, name: a.name, dur: durTxt, sd, fd, minute: !!mr, lvl,
          code: shortCode, codeTitle: (a.codes || []).join(', '), change, changeColor,
          nameColor: a.cancelled ? '#9A9A92' : sel && p6Classic ? lc.selInk : changed ? '#B4451F' : '#404040', actMark: placed ? actMk(a.id, DT(Sv).toISOString().slice(0, 10)) : null,
          tf: sr ? spiderCell('tf', sr, spOpt).text : mr && (gs.floatKind === 'tf' || gs.floatKind === 'ff') ? minuteFloatText(gs.floatKind, md, mr) : flv === undefined ? (tfv === undefined ? '—' : tfv + unit) : flv + unit, tfColor: tfCellColor({ spColor: sr ? spiderCell('tf', sr, spOpt).color : null, flv, mr, isCrit, critColor: p6Classic ? pal.critical : '#C2410C' }),
          spCells, p6Cells,
          savedCritical: !!saved && isCrit, idColor: sel && p6Classic ? lc.selInk : isCrit ? (p6Classic ? pal.critical : '#C2410C') : '#636363', fs: fsN,
          tblBg: sel ? (p6Classic ? lc.selBg : '#F0F0F0') : '#FFFFFF', selected: sel,
          chartBg: sel ? (p6Classic ? 'var(--p6c-sel-tint)' : 'rgba(239,230,212,.5)') : 'transparent',
          onClick: () => this.setState({ selection: sel ? null : a.id }),
          tip: tipBase + (explainTip ? ' · ' + explainTip : '') + (lr && lr.delay ? ' · ' + this.spiderDelayText(lr) : '') + (changed ? ' · change ' + change : '') + (cut ? ' · crashed −' + cut + ' wd' : '') + (pNote ? ' · ' + pNote : ''),
          crashed: cut ? '−' + cut : '',
          pct, pctFillStyle: pct && placed && !isMs && !twoTone ? 'position:absolute; left:' + x.toFixed(1) + 'px; top:' + (yPad + Math.floor(barH / 2) - 1) + 'px; width:' + (w * pct / 100).toFixed(1) + 'px; height:3px; background:rgba(255,255,255,.85); z-index:3; pointer-events:none;' : 'display:none;',
          barStyle: saved && placed && !isMs && !a.cancelled ? savedBar(x,w,fill,false) : placed && !isMs ? 'position:absolute; left:' + x.toFixed(1) + 'px; top:' + yPad + 'px; width:' + w.toFixed(1) + 'px; height:' + barH + 'px; border-radius:' + (p6Classic ? '0' : '2px') + '; ' + (lineForm !== 'solid' && !twoTone ? lineCss(lineForm, fill) : 'background:' + bg + ';') + ' z-index:2; ' + (isCrit && !p6Classic ? critCss(crk, lineForm === 'solid' && !twoTone ? bg : '') : '') + barEdge + ' transition:left .3s cubic-bezier(.4,0,.2,1), width .3s cubic-bezier(.4,0,.2,1);' : 'display:none;',
          cxStyle: cxb ? 'position:absolute; left:' + (cxb.x0 * ppd).toFixed(1) + 'px; top:' + yPad + 'px; width:' + Math.max(2, (cxb.x1 - cxb.x0) * ppd).toFixed(1) + 'px; height:' + barH + 'px; box-sizing:border-box; border:1.5px dashed #9A9A92; border-radius:2px; background:repeating-linear-gradient(135deg,rgba(154,154,146,.28) 0,rgba(154,154,146,.28) 4px,rgba(154,154,146,.08) 4px,rgba(154,154,146,.08) 8px); z-index:2; pointer-events:none;' : 'display:none;', cancelled: !!a.cancelled,
          msStyle: saved && placed && isMs && gs.showMilestones && !a.cancelled ? savedBar(x,8,fill,true) : placed && isMs && gs.showMilestones && !a.cancelled ? 'position:absolute; left:' + (x - (p6Classic ? 5 : 4.5)).toFixed(1) + 'px; top:' + (yPad + barH / 2 - (p6Classic ? 5 : 4.5)).toFixed(1) + 'px; ' + (p6Classic ? 'width:10px; height:10px' : 'width:9px; height:9px') + '; transform:rotate(45deg); background:' + (p6Classic ? barCol('milestone', '#171717') : isCrit ? barCol('critical', '#C2410C') : barCol('milestone', '#171717')) + '; z-index:2;' + (isCrit && !p6Classic ? ' box-shadow:0 0 0 1.5px #FFFFFF, 0 0 0 3px #C2410C;' : '') : 'display:none;', msCrit: !!(isCrit && isMs),
          compareStyle: comparison && placed && (!isMs || (gs.showMilestones && !a.cancelled)) ? comparisonBar(comparison.Start_COMP?.[a.id],comparison.Fin_COMP?.[a.id],day0,ppd,isMs) : undefined, priorStyle: placed && !isMs ? priorActivities.get(a.id) : undefined,
          ghostStyle: cmp ? 'position:absolute; left:' + cmp.x.toFixed(1) + 'px; ' + (p6Classic ? 'top:16px; height:4px; border:1px solid ' + lc.baselineEdge + '; box-sizing:border-box; border-radius:0;' : 'bottom:1px; height:3px; border-radius:1px;') + ' width:' + cmp.w.toFixed(1) + 'px; background:' + barCol('baseline', pal.baseline) + '; z-index:1;' : 'display:none;',
          floatStyle: tail ? 'position:absolute; left:' + tail.x.toFixed(1) + 'px; top:' + (yPad + Math.floor(barH / 2)) + 'px; width:' + tail.w.toFixed(1) + 'px; height:0; border-top:2px solid ' + (tail.neg ? '#C2410C' : barCol('float', '#C9BCA2')) + '; z-index:1;' : 'display:none;',
          alapStyle: alap ? 'position:absolute; left:' + alap.x.toFixed(1) + 'px; top:' + (yPad - 1) + 'px; width:' + alap.w.toFixed(1) + 'px; height:' + (barH + 2) + 'px; border:1px dashed #6B6B6B; box-sizing:border-box; border-radius:2px; z-index:1; pointer-events:none;' : 'display:none;',
          flexStyle: flex ? 'position:absolute; left:' + flex.x.toFixed(1) + 'px; top:' + (yPad + barH + 2) + 'px; width:' + flex.w.toFixed(1) + 'px; height:0; border-top:1px solid #7D5BA6; z-index:1; pointer-events:none;' : 'display:none;',
          sigMark: gs.signalMarkers && sigMark && placed && !isMs ? { glyph: sigMark.glyph, color: sigMark.color, code: sigMark.code, x: x + 3, top: yPad + Math.floor(barH / 2) - 6 } : null,
          gaps: gaps.map((g, i) => ({ key: 'gp' + i, style: 'position:absolute; left:' + (g.x0 * ppd).toFixed(1) + 'px; top:' + yPad + 'px; width:' + ((g.x1 - g.x0) * ppd).toFixed(1) + 'px; height:' + barH + 'px; background:#FFFFFF; z-index:3; pointer-events:none;' })),
          irr: ig ? interruptItems(ig, { mode: gs.interruptions, ppd, yPad, barH, color: fill, id: a.id, date: (d) => this.fmtDate(d), t: tr }) : null,
          savedStart: saved && placed ? startMarks?.get(a.id) : null,
          marks: saved && startMarks?.has(a.id) ? [] : marks.map((m, i) => ({ key: 'mk' + i, glyph: m.glyph, title: m.title, style: 'position:absolute; left:' + (m.x - 4).toFixed(1) + 'px; top:' + (yPad + barH - 1) + 'px; font-size:9px; line-height:9px; color:var(--warn-ink); z-index:4; pointer-events:none;' })),
          lbl: lblTxt,
          lblStyle: saved && lblTxt ? savedLabel(x + (isMs ? 6 : w + 4)) : lblTxt ? 'position:absolute; left:' + lblLeft.toFixed(1) + 'px; top:' + lb.top.toFixed(1) + 'px; line-height:' + (fsN + 1) + 'px; font-size:' + (fsN - 1.5) + 'px; color:' + (lb.inside && pos === 'inside' ? '#FFFFFF' : themeActive ? themePreset.ink : '#6B6B6B') + '; white-space:nowrap; z-index:3; pointer-events:none;' : 'display:none;',
        };
        if (layOn) arow.layCells = saved ? saved.map(c => c.text(a)) : layCellsOf(p, a, layDefs, { sd, fd, dur: durTxt, tf: arow.tf });
        return arow;
      };
      const colTextOf = makeColTextOf({
        spCols, sdv, spU, md, dd, unit, spRc, spFmt, fmtDate: (d) => this.fmtDate(d), spDrag, gs, bl, p,
        layersOn, ffMap, chgBase, fmtChg, p6v, p6EngineOf: (id) => this.p6EngineOf(id, dd, md), fldBy, fld,
        asgOfId, spExp, whyMap, xMsg, xMgr, xElm, dgOk, dgv, sigDef, hasBac, dgDrag,
        spiderDelayText: (lr) => this.spiderDelayText(lr),
      });
      const { kept: gtActs } = rowsInView();
      const complete = saved && gt.spiderPaths && gs.structure==='wbs' && gtActs.length<p.activities.length ? phaseMembers(p.activities,gt.spiderPaths) : null;
      const openSets = gs.openFilter !== 'none' && gs.openFilter !== 'normal' && bl && bl.ok !== false ? openEndSets(p, bl) : null;
      const indentTo = (n) => (gs.groupIndent ? n - gs.groupNoIndent.filter(l => l <= n).length : 0);
      const groupRowFor = (node, isCol, showRow) => {
        let minS = Infinity, maxF = -Infinity, placedN = 0, gdur = 0;
        for (const a of node.all) { const Sv = dd.S[a.id]; if (Sv === undefined) continue; placedN++; if (Sv < minS) minS = Sv; if (dd.F[a.id] > maxF) maxF = dd.F[a.id]; }
        const span = saved && sourceSpan(gt.spiderGroups?.[node.key], day0);
        if (span) { minS = span.start; maxF = span.finish; }
        const placed = !!span || placedN > 0;
        if (placed) { if (isConG) { for (const t of calG.workList) { if (t >= maxF) break; if (t >= minS) gdur++; } } else gdur = maxF - minS; }
        const gx = placed ? minS * ppd : 0, gw2 = placed ? Math.max(2, (maxF - minS) * ppd) : 0;
        const segs = isCol && (!saved || gs.linksCollapsed) ? groupSegments(gs.groupInsight, node.all, { crit: saved && p.ext?.SPMODES?.values?.f_Critical ? new Set(node.all.filter(a=>p.ext.SPMODES.values.f_Critical[a.id]==="1").map(a=>a.id)) : geom.crit, S: dd.S, F: dd.F, ppd, groupOf: a => (saved && savedGroup(gt, gs.structure, a.id)) || groupKeyOf(gs.structure, a, blockOf), childColor: (g) => colorOf(rule || { field: 'wbs', kind: 'value', values: {} }, g, resColors) || pal.group }) : [];
        const geo = { bar: placed && gs.showGroupBars && gs.groupTotals ? { x: gx, w: gw2, color: barCol('summary', pal.group) } : null, segs, barTop: 10, barH: 6 };
        const spg = sdv && placed ? buildSpiderGroupSpan({ acts: node.all, sdv, spRc, spU, spFmt }) : null;
        const band = saved ? spiderBand(node.level) : p6Classic ? (gs.bandColors && gs.bandPalette !== 'classic' ? bandColor(node.level, gs) : classicWbsBand(node.level)) : bandColor(node.level, gs);
        const wbsLvl = Math.min(4, Math.max(1, node.level)), gLabel = bandLabel(p, node.key, gs);
        const grow = {
          key: 'g_' + node.key, isGroup: true, isAct: false, h: saved ? rowH : p6Classic ? 24 : Math.round(26 * denseK), lvl: indentTo(node.level - 1), wbsLvl, gKey: node.key, gOpen: !isCol, showRow, geo, tint: gs.groupTint, band,
          gName: p6Classic ? gLabel : (isCol ? '▸ ' : '▾ ') + gLabel, gCount: isCol ? tr('ws.gt.g_hidden', { n: node.all.length }) : tr('ws.gt.g_activities', { n: node.all.length }),
          dur: !gs.groupTotals ? '' : spg ? spg.dur : placed ? gdur + unit : '—', sd: !gs.groupTotals ? '' : spg ? spg.sd : placed ? this.fmtDate(minS) : '—', fd: !gs.groupTotals ? '' : spg ? spg.fd : placed ? this.fmtDate(spanDays(node.all, dd.S, dd.F).finish) : '—',
          change: '—', changeColor: null, spCells: [],
          onClick: (e) => {
            const g = this.state.gantt || {};
            const collapsed = e && e.shiftKey && gs.structure === 'wbs' ? this.gtExpandOne(g.collapsed || {}, node.key, this._gtKeys || []) : { ...(g.collapsed || {}), [node.key]: !isCol };
            this.setState(bandClickPatch({ gantt: { ...g, selGroup: node.key, expandLevel: null, collapsed } }));
          },
          gBarStyle: saved && geo.bar ? 'position:absolute;left:'+gx+'px;top:9px;height:3px;width:'+gw2+'px;background:'+band.bar+';border-bottom:1px solid #000;z-index:2;' : placed && gs.showGroupBars && gs.groupTotals ? 'position:absolute; left:' + gx.toFixed(1) + 'px; top:' + (p6Classic ? 5 : 10) + 'px; width:' + gw2.toFixed(1) + 'px; height:' + (p6Classic ? 5 : 6) + 'px; border-radius:' + (p6Classic ? '0' : '1px') + '; background:' + (saved ? band.bar : barCol('summary', pal.group)) + '; z-index:2; transition:left .3s cubic-bezier(.4,0,.2,1), width .3s cubic-bezier(.4,0,.2,1);' : 'display:none;',
          compareStyle: sourceMode && placed ? comparisonBar(gt.spiderGroups?.[node.key]?.Start_COMP,gt.spiderGroups?.[node.key]?.Fin_COMP,day0,ppd) : undefined, priorStyle: placed ? priorGroups.get(gt.spiderGroups?.[node.key]?.Code) : undefined,
          savedSummary: saved ? savedSummary(complete?.get(node.key) || node.all,dd,ppd,geo.bar,gt.spiderGroups?.[node.key]?.Name || gLabel,isCol ? startMarks : undefined) : null,
          gSegs: segs.map((sg, i) => ({ key: 'sg' + i, style: saved ? 'position:absolute;left:'+sg.x+'px;top:7px;width:'+sg.w+'px;height:8px;background:#ff0000;z-index:3;border-bottom:1px solid #222;' : 'position:absolute; left:' + sg.x.toFixed(1) + 'px; top:8px; width:' + sg.w.toFixed(1) + 'px; height:10px; border-radius:1px; background:' + sg.color + '; z-index:3; opacity:.95; pointer-events:none;' })),
        };
        if (saved && gt.spiderGroups?.[node.key]) grow.layCells = saved.map(c => savedCell(c.field,gt.spiderGroups[node.key][c.field],p.ext?.SPMODES?.numericFields)); else if (layOn) grow.layCells = rollCells(p, node.all, layDefs, { name: grow.gName, sd: grow.sd, fd: grow.fd, dur: grow.dur });
        return grow;
      };
      let gtRows = [], groupOfAct = new Map();
      const actRow = lazy ? (a, lvl = 0) => ({ key: a.id, aid: a.id, isAct: true, isGroup: false, h: rowH, lvl, name: a.name, a }) : mkActRow;
      const sortVal = makeGanttSortVal({ gs, sdv, spRc, dgOk, dgv, spU, spDrag, dgDrag, fldBy, fld, dd, bl });
      if (view === 'act' && gs.sortKey && !useWbs) {
        const byId = new Map(gtActs.map(a => [a.id, a]));
        this._gtKeys = [];
        gtRows = sortCodes(gtActs.map(a => a.id), id => sortVal(byId.get(id)), gs.sortDir).map(id => actRow(byId.get(id)));
      } else if (view === 'act') {
        const build = () => {
          if (useWbs || gs.groupInterval === 'week' || gs.groupInterval === 'month') {
            const sortIn = gs.sortKey ? (l) => { const m = new Map(l.map(a => [a.id, a])); return sortCodes(l.map(a => a.id), id => sortVal(m.get(id)), gs.sortDir).map(id => m.get(id)); } : saved && gt.spiderRank ? l => [...l].sort((a,b)=>(gt.spiderRank[a.id] ?? Infinity)-(gt.spiderRank[b.id] ?? Infinity)) : null;
            const { nodes, order } = emptyTree ? emptyBands(gt.spiderOrder) : (gs.groupInterval === 'week' || gs.groupInterval === 'month')
              ? dateIntervalBandTree(gtActs, (a) => (dd.S[a.id] ?? 0), this.startUTC(), gs.groupInterval, gs, sortIn)
              : bandTree(saved && gt.spiderOrder ? { ...p, wbsOrder: gt.spiderOrder } : p, gtActs, gs, a => (saved && savedGroup(gt, gs.structure, a.id)) || groupKeyOf(gs.structure, a, blockOf), sortIn);
            this._gtKeys = order;
            const emit = (key) => {
              const n = nodes.get(key), gv = groupVisibility(n.level, gs, collapsed[key]);
              if (gv.hidden) return;
              const kids = order.filter(k => nodes.get(k).parent === key);
              if (gv.showRow) gtRows.push(groupRowFor(n, gv.collapsed, true));
              if (gv.collapsed) { for (const a of n.all) groupOfAct.set(a.id, n); return; }
              if (gs.summariesOnly) for (const a of n.own) groupOfAct.set(a.id, n); else for (const a of n.own) gtRows.push(actRow(a, Math.max(1, indentTo(n.level))));
              for (const k of kids) emit(k);
            };
            for (const k of order) if (!nodes.get(k).parent) emit(k);
          } else { this._gtKeys = []; gtRows = gtActs.map(a => actRow(a)); }
          if (revCmp && gs.showOnlyInCompared && gs.showCompared) for (const o of revCmp.only) gtRows.push(buildCompareOnlyRow({ o, rowH, fsN, ppd, yPad, barH, fmtDate: (d) => this.fmtDate(d) }));
          return { rows: gtRows, keys: this._gtKeys, hid: groupOfAct };
        };
        const m = lazy ? this.memo('gtRowList', [p, gtActs, dd.S, dd.F, gt, ppd, unit, rowH, denseK, geom.crit, revCmp, pal.group, this.fmtDate(0), getLocale()], build) : build();
        gtRows = m.rows; this._gtKeys = m.keys; groupOfAct = m.hid;
      }
      const asgH = Math.max(15, Math.round(rowH * 0.7));
      const asgOf = (r, a) => {
        if (asgNew) {
          const n = (AA.byAct.get(a.id) || []).length;
          r.hasAsg = n > 0; r.asgOpen = n > 0 && isAsgOpen(gs, a.id); r.asgPlus = true;
          r.onAsgToggle = () => this.setState(s => { const g = s.gantt || {}, k = g.asgRows ? 'asgShut' : 'asgOpen', o = { ...(g[k] || {}) }; if (o[a.id]) delete o[a.id]; else o[a.id] = true; return { gantt: { ...g, [k]: o } }; });
          return [];
        }
        const list = asgRows(p, a, dd.S, dd.F, resColors);
        r.hasAsg = list.length > 0; r.asgOpen = !!(gs.asgRows || (gs.asgOpen || {})[a.id]);
        r.onAsgToggle = () => this.setState(s => { const g = s.gantt || {}, o = { ...(g.asgOpen || {}) }; if (o[a.id]) delete o[a.id]; else o[a.id] = true; return { gantt: { ...g, asgOpen: o } }; });
        return list;
      };
      const rowOf = (r) => { if (!r.a) return r; const f = mkActRow(r.a, r.lvl); asgOf(f, r.a); return f; };
      if (view === 'act' && gtRows.length && !(lazy && !gs.asgRows && !Object.keys(gs.asgOpen || {}).length)) {
        const byId = lazy ? null : new Map(p.activities.map(a => [a.id, a])), out = [];
        for (const r of gtRows) {
          out.push(r);
          if (!(r.isAct && r.aid)) continue;
          const a = r.a || byId.get(r.aid);
          if (r.a && !(asgNew ? isAsgOpen(gs, a.id) : gs.asgRows || (gs.asgOpen || {})[a.id])) continue;
          const list = asgOf(r, a);
          if (!r.asgOpen || dd.S[a.id] === undefined) continue;
          if (asgNew) { out.push(...buildAsgSubRows({ asgList: asgOfId(a.id), r, a, act: r.a ? mkActRow(r.a, r.lvl) : r, dd, sdv, day0, ppd, resColors, spFmt, fmtDate: (d) => this.fmtDate(d), spCols, fldBy, fld, yPad, rowH, barH, fsN, onMenu: (e, aid, q) => this.gtAsgMenu(e, aid, q), onSelect: (aid) => this.setState(s => (s.selection === aid ? null : { selection: aid })) })); continue; }
          if (a.dur <= 0) continue;
          out.push(...legacyAsgRows({ list, a, r, asgH, ppd, fmtDate: (d) => this.fmtDate(d) }));
        }
        gtRows = out;
      }
      let matStatus = '', matNote = null, matNeg = false;
      if (view === 'act' && gtRows.length && ((gs.showMaterials && !matBad) || matMode)) {
        const mm = ganttMaterials(p.ext && p.ext.F59, matCtx(p, dd, new Date(day0).toISOString().slice(0, 10)));
        const mr = materialActRows({ rows: gtRows, mm, matMode, dd, ppd, asgH, fmtDate: (d) => this.fmtDate(d) });
        matNote = mr.matNote; matStatus = mr.status; matNeg = mm.summary.some(sm => sm.negative);
        if (matMode || mm.byAct.size) gtRows = mr.rows;
      }
      const yMid = new Map(), rowTop = new Map(), grpRow = new Map(), needY = !lazy || gtLinksOn || gs.annotations.length;
      let rowsH = 0;
      for (const r of gtRows) {
        if (needY && r.isAct && r.aid) { yMid.set(r.aid, rowsH + yPad + barH / 2); rowTop.set(r.aid, rowsH); }
        if (r.isGroup) { r.top = rowsH; grpRow.set(r.gKey, r); }
        rowsH += r.h;
      }
      const linkEnd = (id) => {
        if (yMid.has(id) && dd.S[id] !== undefined) return { S: dd.S[id] * ppd, F: dd.F[id] * ppd, y: yMid.get(id), g: null };
        const n = groupOfAct.get(id); if (!n || !gs.linksCollapsed) return null;
        const gr = grpRow.get(n.key); if (!gr || !gr.geo || !gr.geo.bar) return null;
        if (sourceMode) return savedPhaseEndpoint(id,dd,ppd,gr,n.key);
        return { S: gr.geo.bar.x, F: gr.geo.bar.x + gr.geo.bar.w, y: gr.top + 13, g: n.key };
      };
      const gtLinks = [];
      const drv = gs.drivingBold && layersOn ? this.memo('gtDrv', [p, bl], () => drivingLinkSet(p, bl)) : null;
      const lpath = gs.longestPath && layersOn ? this.memo('gtLp', [p, bl], () => longestPathLinks(p, bl)) : null;
      const ties = has.ties;
      const lfSet = view === 'act' && layersOn && (gs.linkDrivingOnly || (gs.linkBeam && st.selection)) ? linkFilter(p, bl, { beamOf: gs.linkBeam ? st.selection : null, drivingOnly: gs.linkDrivingOnly }) : null;
      if (gtLinksOn && view === 'act') {
        const seen = new Set(), linkKeys = new Set();
        for (const a of p.activities) {
          const b2 = linkEnd(a.id); if (!b2) continue;
          for (const [predIndex,pr] of a.preds.entries()) {
            const b1 = linkEnd(pr.id); if (!b1) continue;
            if (b1.g && b1.g === b2.g) continue;
            const ty = pr.type || 'FS';
            if (b1.g || b2.g) { const key = (b1.g || pr.id) + '>' + (b2.g || a.id) + ':' + ty + (sourceMode ? ':' + savedLink(ty,b1,b2) : ''); if (seen.has(key)) continue; seen.add(key); }
            const lagPx = gs.shiftLags && pr.lag ? pr.lag * ppd : 0;
            const dPath = sourceMode ? savedLink(ty,b1,b2) : linkPath(p6Classic ? 'p6' : gs.linkStyle, ty, { S: b1.S, F: b1.F, y: b1.y }, { S: b2.S, F: b2.F, y: b2.y }, { rowH, barH, shift: lagPx });
            const isCl = geom.crit.has(a.id) && geom.crit.has(pr.id), lk = pr.id + '>' + a.id;
            if (lfSet && !lfSet.has(lk)) continue;
            const isDrv = !!(drv && drv.has(lk)), isLp = !!(lpath && lpath.links.has(lk));
            const lp = ganttLinkPaint(pr, { critical: isCl, longest: isLp, driving: isDrv });
            const p6Paint = themeActive ? { ...lp, stroke: isCl || isDrv ? lc.linkCrit : lc.link, op: isCl || isDrv ? 0.95 : 0.85, w: isCl || isDrv ? 1.5 : 1.2 } : lp;
            const grouped = !!(b1.g || b2.g), suffix = grouped ? ':g' : '';
            const legacyKey = lk + ':' + ty + suffix;
            const key = sourceMode ? JSON.stringify([pr.id,a.id,ty,predIndex,grouped])
              : linkKeys.has(legacyKey) ? JSON.stringify([pr.id,a.id,ty,predIndex]) + suffix : legacyKey;
            linkKeys.add(legacyKey);
            gtLinks.push({ key, d: dPath, ...p6Paint, mk: isCl || (themeActive && isDrv) ? 'url(#garrR)' : 'url(#garrG)', ...(ties && ties.has(lk) ? TIE_LINK : null), soft: !!pr.soft, ...(sourceMode?{stroke:'#111',op:1,w:1,mk:'url(#garrSaved)'}:{}) });
          }
        }
        if ((gs.resDeps || (sdv && sdv.run)) && this.leveled) {
          const deps = sdv && sdv.run ? sdv.run.links.map(l => ({ from: l.pred, to: l.succ })) : resourceDependencies(p, this.leveled);
          for (const rd of deps) {
            const b1 = linkEnd(rd.from), b2 = linkEnd(rd.to); if (!b1 || !b2) continue;
            gtLinks.push({ key: 'rd:' + rd.from + '>' + rd.to, d: linkPath('spider', 'FS', { S: b1.S, F: b1.F, y: b1.y }, { S: b2.S, F: b2.F, y: b2.y }, { rowH, barH }), stroke: geom.crit.has(rd.from) && geom.crit.has(rd.to) ? '#C2410C' : '#7D5BA6', op: 0.9, w: geom.crit.has(rd.from) && geom.crit.has(rd.to) ? 2.2 : 1.4, dash: true, mk: 'url(#garrG)' });
          }
        }
      }
      const mgr = matx ? materialGanttRows(this, { p, gs, st, ppd, ctx: matCtx(p, dd, new Date(day0).toISOString().slice(0, 10)) }) : null;
      const objectBase = mgr ? mgr.rows : view === 'res' ? resourceGanttRows(this, { p, dd, gs, geom, st, ppd, win, day0, isConG, calG }) : [];
      const gtResRows = saved && view === 'res' ? objectRows(objectBase,p,gt,day0,ppd,fold=>this.gtSet('resFold',fold)) : objectBase;
      if (mgr) matNote = { pill: tr('ws.gt.mat_pill', { n: mgr.nActs, m: mgr.nAll }), help: tr('ws.gt.mat_help_x') };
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
      const chipG = (on) => S({ fontSize: '11px', fontWeight: 600, padding: '4px 10px', borderRadius: '5px', border: 'none', cursor: 'pointer', background: on ? 'var(--text)' : 'transparent', color: on ? 'var(--surface)' : 'var(--muted)' });
      const spT = (m, rest) => { const r = p.spiderSource ? spiderTrendPanel(p, m, day0) : null; return r && r.series ? r : rest(); };
      const paneKeys = matMode && gs.diagrams !== false && matCount ? ['material'] : gs.panels;
      let gtPanels = [];
      if ((view === 'act' || saved) && paneKeys.length) {
        const startIso = new Date(day0).toISOString().slice(0, 10), dataP = this.gtCostPlan(p, bl);
        const evaOf = (ac) => evaPane(p, bl, dataP, { startIso, day0, spider: dd, ac });
        const overModel = () => this.memoCpm('gtOver', [p, bl, this.leveled], () => overModelOf(this, p));
        const panelDefs = { cost: () => costPanel(p, bl, dataP, false), scurve: () => costPanel(p, bl, dataP, true), eva: () => evaOf(true),
          acwp: () => acwpPanel(p, startIso, evaOf(false), { ac: evaColor('acwp', '#C2410C'), ev: evaColor('ev', '#2F6B4F'), pv: evaColor('pv', '#A3A3A3') }, p.spiderSource && p.spiderSource.project && +p.spiderSource.project.CurTime ? (+p.spiderSource.project.CurTime * 1000 - day0) / 86400000 : null),
          workload: (mode, resource) => workloadPanel(p, dd.usage, win, resource || gs.panelRes, mode || gs.histMode, gs.histCentre), overload: () => ({ note: '', overModel: overModel() }), trend: () => trendPanel(this._gtTrend || []), trendscen: () => spT('3 scenarios', () => scenarioTrendPanel(p)), trendprob: () => probTrendPanel(p), trendmc: () => spT('monte carlo', () => mcTrendPanel(p)),
          material: () => materialPanel(p, matCtx(p, bl, startIso), gs.panelMat, Math.max(1, Math.ceil(bl.makespan))),
          userfield: () => userFieldPanel(p, bl, computeTable(p, { cpm: bl, day0 }).values, gs.panelField),
          cashflow: () => cashFlowPanel(p, bl, dataP, startIso) };
        const descCtx = { viewSchedule: sourceMode ? dd : null, baselineSchedule:this.changeBaseline?.S ? {...bl,...this.changeBaseline} : bl, comparedSchedule:revCmp?.S ? {...bl,...revCmp} : null, priced: dataP, startIso, day0, usage: dd.usage, win, revisions: this._gtTrend || [] };
        gtPanels = buildGanttLowerPanes({ paneKeys, panelDefs, descCtx, p, bl, gs, ppd, fmtDate: (d) => this.fmtDate(d), onToggle: (k) => this.gtPaneEdit(!!p.spiderSource, 'toggle', k), onMove: (k, d) => this.gtPaneEdit(!!p.spiderSource, 'move', { key: k, d }), onPlace: canEdit(getRole()) ? (pe, title) => this.gtPlacePanes([pe], [title]) : undefined, wsOpen: typeof this.wsOpen === 'function' ? (id, arg) => this.wsOpen(id, arg) : null, isLeveled: () => !!this.leveled });
      }
      if (printDiagrams) return { gtv: { gtPanels, gtPpd: ppd } };
      const floatHead = { tf: 'TF', ff: 'FF', tff: 'TF-F' }[gs.floatKind];
      const headCols = saved || buildGanttHeadCols({ view, layOn, layDefs, eW, sdv, floatHead, spCols, p6W, chgOn, matx, mW });
      const actLegend = buildActLegend({ rule, barCol, matMode, matNeg, gs, gtRows, pal, has, p, dd, showBase, revCmp, layersOn, gtPanels, hasBac, chgBase, crash, dlElapsed });
      const { ddl, gtMarkers, notes, gtCurtains, gtTextAttachments, gtSpotlight, gtProgressLine } = buildGanttOverlays({ gs, gt, p, bl, range, ppd, rowH, day0, tierWin, rowTop, lc, fmtDate: (d) => this.fmtDate(d) });
      const buildModel = () => buildGanttExportModel({ p, fmtDate0: this.fmtDate(0), calcStamp: this.calcStamp(), headCols, gtRows, rowOf, layOn, rowGeo, p6W, chgOn, spCols, months, t2, bands, vlines, gtLinks, ddl, dlElapsed, ppd, actLegend, notes, chartW, gtPanels });
      const p6Item = view === 'act' && this.p6DatesHas && this.p6DatesHas() ? [{ key: 'p6', label: tr('ws.p6d.col_item'), title: tr('ws.p6d.toggle_t'), on: !!p6v, locked: false, onClick: () => this.p6DatesToggle() }] : [];
      const fileBase = (p.name || 'gantt').replace(/[^\w.-]+/g, '_');
      const gtSumObj = buildGanttSummary({ p, sdv, spU, spFmt, md, spanShown, unit, fmtDate0: this.fmtDate(0), finishText, layOn, layDefs, p6Classic, sumW, pal, sumH, lc });
      const { gtCaption, gtFootLeft, gtFootRight } = buildGanttFooters({ view, nAct, tlLaneMode, gtTl, sdv, spU, floatHead, chgBase, showBase, matx, mgr, p, gs, dd, overN, fmtDate: (d) => this.fmtDate(d), md, calcStamp: () => this.calcStamp(), openSets, gtActsLen: gtActs.length, branchText: this.memo('gtBranch', [p, tr('ws.switch.counts')], () => branchCaption(p, tr)) });
      gtv = {
        ganttVisible: true,
        gtP6Mode: p6Mode, gtP6Classic: p6Classic, gtP6Skin: p6Skin, gtP6Chrome: p6Chrome, gtP6ChromeClassic: p6ChromeClassic,
        gtGanttTheme: themeId, gtThemeActive: themeActive, gtThemePresets: GANTT_THEME_PRESETS,
        gtLayoutTemplates: SCHEDULING_LAYOUT_PRESETS,
        gtSetP6Skin: (skin) => { const next = skin === 'modern' ? 'modern' : 'classic'; getPanels().patch('header', { p6Skin: next, p6Chrome: next }); this.gtSet('p6Skin', next); }, gtSetP6Chrome: (ch) => { getPanels().patch('header', { p6Chrome: ch === 'modern' ? 'modern' : 'classic' }); },
        gtSetGanttTheme: (id) => { const next = ganttThemeOf(id).id; getPanels().patch('header', { ganttTheme: next }); this.gtSet('ganttTheme', next); },
        gtApplyLayoutTemplate: (id) => { const tpl = schedulingLayoutOf(id); if (!tpl) return; const h = { ...(tpl.p6Skin ? { p6Skin: tpl.p6Skin, p6Chrome: tpl.p6Skin } : {}), ...(tpl.ganttTheme ? { ganttTheme: tpl.ganttTheme } : {}) }; if (Object.keys(h).length) getPanels().patch('header', h); this.setState(s => ({ gantt: { ...(s.gantt || {}), ...(tpl.gantt || {}), ...h } })); },
        gtSavedExceptions:sourceMode?savedExceptions(p,gt.spiderExceptions,day0,ppd):[],
        gtSavedEdges: timeline ? [timeline.start*ppd,timeline.finish*ppd] : [], gtMarkers, gtRows, gtRowOf: lazy ? rowOf : null, gtBarOf: (id) => { const s = dd.S[id], f = dd.F[id]; return s == null ? null : { x: s * ppd, w: Math.max(2, ((f != null ? f : s) - s) * ppd) }; }, gtMonths: months, gtT2: t2, gtVLines: vlines, gtBands: bands, gtLinks,
        gtActMode: view === 'act', gtResMode: view === 'res', gtTlMode: view === 'tl', gtResRows,
        gtTl, gtTlSel: st.selection, gtTlUnit: unit,
        gtSelectRow: (id) => this.setState({ selection: id }),
        gtOpenRow: (id) => { this.setState({ selection: id }); if (typeof this.wsOpen === 'function') this.wsOpen('F01', { id }); else this.setState({ tab: 'data' }); }, gtTlFmt: (t) => this.fmtDate(t), gtTlTF: bl.TF,
        gtTlMakespanLabel: spanShown + unit + ' · ' + this.fmtDate(finishDayOf(dd.makespan)),
        gtTlSelect: (id) => this.setState(s => ({ selection: s.selection === id ? null : id })),
        gtTlLaneChips: [['wbs', 'WBS'], ['res', tr('ws.gt.lane_res')], ['crit', tr('ws.gt.lane_crit')]].filter(([k]) => k !== 'wbs' || hasWbs || tlLaneMode === 'wbs').map(([k, label]) => ({
          key: k, label, onClick: () => this.setState({ gantt: { ...gt, lane: k } }), style: chipG(tlLaneMode === k),
        })),
        gtTlTheme: gt.style || 'airl',
        gtTlStyleChips: [['airl', 'AIRL'], ['planlab', 'PlanLab']].map(([k, label]) => ({
          key: k, label, onClick: () => this.setState({ gantt: { ...gt, style: k } }), style: chipG((gt.style || 'airl') === k),
        })),
        gtTlExportPng: () => exportTimelinePng((p.name || 'timeline').replace(/[^\w.-]+/g, '_') + '-timeline.png'),
        gtModeChips: [['act', tr('ws.gt.mode_act')], ['res', tr('ws.gt.mode_res')], ['tl', tr('ws.gt.mode_tl')], ['mat', tr('ws.gt.mode_mat')]].map(([k, label]) => {
          const on = k === 'mat' ? gt.view === 'mat' && !matBad : k === 'act' ? view === 'act' && !matMode : k === 'res' ? view === 'res' && !matx : view === k;
          const off = k === 'mat' && !on && (!!matLock || (!matCount && !matInvalid));
          return { key: k, label, on, off, lock: k === 'mat' && !on && !!matLock, reason: off ? (matLock ? matLock.tip : tr('ws.gt.mat_none')) : '', onClick: () => { if (saved) sessionMode(this, null); this.setState({ gantt: saved ? { view: k, zoom: 'week', links: null } : { ...gt, view: k } }); }, style: chipG(on) };
        }),
        gtMatInfo: matBad ? { kind: 'error', open: typeof this.wsOpen === 'function' ? () => this.wsOpen('F59') : null } : view === 'act' && !matMode && matLock ? { kind: 'locked' } : view === 'act' && !matMode && !matCount && !matInvalid ? { kind: 'empty', open: typeof this.wsOpen === 'function' ? () => this.wsOpen('F59') : null } : null,
        gtIdW: eW.id, gtNameW: eW.name, gtCodeW: eW.code, gtSdW: eW.sd, gtFdW: eW.fd, gtDurW: eW.dur, gtTfW: eW.tf, gtSumNameW: eW.id + eW.name, gtGrpNameW: eW.id + eW.name, gtResNameW: eW.rname, gtChgW: eW.chg,
        gtCapW: eW.cap, gtPeakW: eW.peak, gtOverW: eW.over, gtUtilW: eW.util, gtQtyW: eW.qty, gtRdurW: eW.rdur, gtCostW: eW.cost,
        gtHasWbs: hasWbs && view === 'act',
        gtWbsToggle: () => this.setState({ gantt: { ...gt, wbs: !useWbs } }),
        gtGroupOpen: () => this.setState({ gtGroupDlg: true }),
        gtWbsLabel: tr(useWbs ? 'ws.gt.wbs_on' : 'ws.gt.wbs_off'), gtWbsOn: !!useWbs,
        gtWbsStyle: S({ fontSize: '11px', fontWeight: 600, padding: '4px 10px', borderRadius: '5px', border: '1px solid ' + (useWbs ? 'var(--text)' : 'var(--line-2)'), background: useWbs ? 'var(--text)' : 'transparent', color: useWbs ? 'var(--surface)' : 'var(--muted)', cursor: 'pointer' }),
        gtColDown: (k, w, e) => this.gtColDown(k, w, e),
        gtHeadCols: headCols, gtObjectCells: saved && view === 'res' ? rr => savedObjectCells(rr, saved, p, d => this.fmtDate(d)) : null,
        gtWhy: st.why && view === 'act' ? { model: this.whyModel(st.why.id, st.why.field), fmt: (d) => this.fmtDate(d), currency: p.currency || '', onField: (f) => this.whyField(f), onJump: (id) => this.whyOpen(id, st.why.field), onClose: () => this.whyClose(), onReports: () => this.whyGoReports(st.why.id), onForensics: () => this.whyGoForensics(), onWindow: typeof this.wsOpen === 'function' ? () => this.wsOpen('F53', { id: st.why.id, field: st.why.field }) : null } : null,
        gtWhyClick: gs.whyClick !== false && view === 'act', gtWhyOpen: (id, field) => this.whyOpen(id, field),
        gtAsg: view === 'act' ? { on: asgNew, has: !!(AA && AA.byAct.size), all: !!gs.asgRows } : null,
        gtAsgAll: (open) => this.setState(s => ({ gantt: { ...(s.gantt || {}), asgRows: !!open, asgOpen: {}, asgShut: {} } })),
        gtAsgShow: (on) => this.gtSet('asgShow', !!on),
        gtLayOn: layOn, gtSavedLayout: !!saved, gtTokenLayout: !!saved && getPanels().get('header').mode !== 'spider',
        gtSpActive: !!sdv || dgOk || dgLater, gtSpCols: spCols, gtSpW: spW, gtSpUnit: spU,
        gtP6Cols: p6W ? [{ key: 'p6s', w: p6W.s }, { key: 'p6f', w: p6W.f }, { key: 'p6d', w: p6W.d }] : null,
        gtP6Toggle: view === 'act' && this.p6DatesHas && this.p6DatesHas() ? { on: !!p6v, onClick: () => this.p6DatesToggle(), label: tr('ws.p6d.toggle'), title: tr('ws.p6d.toggle_t') } : null,
        gtIntr: view === 'act' ? buildGanttIntrModel({ p, st, gs, dd, E: this.E, ppd, fmtDate: (d) => this.fmtDate(d), onPick: (k, n) => this.gtIntrPick(k, n) }) : null,
        gtSpUnitChips: ['h', 'd'].map(k => ({ key: k, label: tr('spider.unit_' + k), title: tr('spider.unit_' + k + '_title'), onClick: () => this.gtSet('floatUnit', k), on: spU === k })),
        gtSpChooser: buildGanttSpChooser({ dgOk, dgLater, sdv, gs, p6Item, onToggleIn: (col, k) => this.gtToggleIn(col, k), onSet: (k, v) => this.gtSet(k, v) }),
        gtSort: { key: gs.sortKey, dir: gs.sortDir, onSort: (k) => this.gtSortBy(k), onClear: () => this.gtSet('sortKey', null), label: gs.sortKey ? tr('spider.sorted_by', { col: (headCols.find(c => c.sortKey === gs.sortKey) || { label: gs.sortKey }).label, dir: tr('spider.dir_' + gs.sortDir) }) : '' },
        gtZoomChips: [['hour', T('z.hour')], ['day', T('z.day')], ['week', T('z.week')], ['month', T('z.month')], ['quarter', T('z.quarter')], ['year', T('z.year')], ['whole', T('z.whole')], ['fromDD', T('z.fromDD')]].map(([k, label]) => ({
          key: k, label, onClick: () => this.gtSetZoom(k), style: chipG(gs.ppd == null && gs.zoom === k),
        })),
        gtZoomKey: gs.ppd == null ? gs.zoom : null,
        gtPpdValue: +ppd.toFixed(2), gtPpdSlider: (val) => this.gtSet('ppd', val),
        gtStick: (st.gtViewW || 1000) >= (matx ? paneW + 240 : 240),
        gtSetViewW: (w) => {
          const hw = w > 0 ? w + paneW : paneW > 420 ? Math.round(paneW * 0.8) : 0;
          const dw = Math.abs((this.state.gtViewW || 0) - w) > 2;
          const dh = hw > 0 && Math.abs((this.state.gtHostW || 0) - hw) > 2;
          if (dw || dh) this.setState({ gtViewW: w, ...(hw > 0 ? { gtHostW: hw } : {}) });
        },
        gtScroll: gs.ppd == null && ['fromDD','whole'].includes(gs.zoom)
          ? { key: [gt.layoutId,gs.zoom,p.dataDate,ppd].join(':'), x: (lead - fraction + (gs.zoom==='fromDD' ? p.dataDate | 0 : 0))*ppd + 20 }
          : saved ? { key: gt.layoutId, x: range.from * ppd + 20 } : range.from > 0 ? { key: 'rg' + range.from + ':' + ppd.toFixed(2), x: range.from * ppd } : null,
        gtScaleMenu: gt.scaleMenu || null, gtScaleMenuOpen: (x, y) => this.setState(s => ({ gantt: { ...(s.gantt || {}), scaleMenu: { x, y } } })), gtScaleMenuClose: () => this.setState(s => ({ gantt: { ...(s.gantt || {}), scaleMenu: null } })),
        gtOpenTimeSettings: () => { this.gtOpenPanel(); this.gtSetTab('time'); },
        gtSetZoom: (z) => this.setState(s => ({gantt:{...s.gantt,zoom:z,ppd:null,timeStripZoom:true}})),
        gtLegend: buildGanttLegend({ view, gtStyle: gt.style, showBase, actLegend, gs, matx, MG }),
        gtTableW: paneW, gtGutter: gutter, gtColsW: tableW + gutter, gtTableX: tableX,
        gtTwo: two ? { bound: saved && gt.spiderBound, l: paneL, r: paneR, lCols: leftCols, rCols: rightCols, xl: tableXL, setXL: (x) => { if (Math.round(x) !== tableXL) this.gtSet('tableXL', Math.round(x)); },
          onDownL: (e) => this.gtPaneDown('paneL', paneL, leftCols, e), onFitL: () => { if (!(this._gtEd && this._gtEd.autofitAll())) this.setState(s => ({ gantt: { ...(s.gantt || {}), paneL: null, tableXL: 0 } })); },
          onNudgeL: (dx) => { const w = Math.max(40, Math.round(paneL + dx)); this.setState(s => ({ gantt: { ...(s.gantt || {}), paneL: w >= leftCols ? null : w } })); } } : null, gtChartW: chartW, gtLead: (lead-fraction) * ppd, gtTotalW: paneW + chartW + (lead-fraction) * ppd,
        gtSetTableX: (x) => { if (Math.round(x) !== tableX) this.gtSet('tableX', Math.round(x)); },
        gtRowH: rowH, gtLinksTop: headerH + sumH, gtLinksH: Math.max(10, rowsH),
        gtHasDl: !!dlElapsed, gtDlX: +((dlElapsed || 0) * ppd).toFixed(1), gtDlLabel: 'deadline wd' + (p.deadlineWd || ''),
        gtChanges: view === 'act' && !dd.crashed && !lazy ? this.gtChangeTrack({ p, dd, cpm: bl }) : null, gtReduced: this.gtReduced(), gtCollapseCmd: (cmd) => this.gtCollapseCmd(cmd),
        gtEdit: view === 'act' ? this.gtEditApi({ p, cpm: this.cpmForView() || bl, dd, ppd, fvs, gs, rows: gtRows, cols: headCols, lists: { sp: spCols, lay: layDefs }, expand: rowOf, colText: colTextOf, sum: gtSumObj }) : null,
        gtDateAt: (t) => this.fmtDate(Math.max(0, Math.floor(t))), gtShowCursor: gs.showCursor && view === 'act',
        gtMatNote: saved ? null : matNote,
        gtResX: (gt.view === 'res' || gt.view === 'mat') && !matBad ? this.gtResXModel({ matx, view, gs, rows: gtResRows, mats: mgr ? mgr.data.mats : null }) : null,
        gtStatus: statusLine({ n: nAct, dataDate: p.dataDate > 0 ? this.fmtDate(p.dataDate) : '', linkBeam: gs.linkBeam ? (st.selection || '—') : null, drivingOnly: gs.linkDrivingOnly, counts: layersOn ? this.memoCpm('gtDcma', [p, bl], () => dcmaCounts(p, bl)) : null, tableW, ppd, materials: view === 'act' && !matMode && !matCount && !matInvalid && !matBad && !matLock ? '' : gs.showMaterials ? (matStatus || tr('ws.f07.lg_nomaterials')) : (matMode ? matStatus : view === 'act' && !matCount ? tr('ws.f07.lg_nomaterials') : '') }),
        gtSplit: view !== 'tl' ? {
          w: paneW, onDown: (e) => two ? this.gtPaneDown('paneW', paneR, rightCols, e) : this.gtPaneDown('paneW', paneW, tableW, e),
          onFit: () => { if (view === 'act' && this._gtEd && this._gtEd.autofitAll()) return; this.setState(s => ({ gantt: { ...(s.gantt || {}), paneW: null, tableX: 0 } })); },
          onNudge: (dx) => { const cur = two ? paneR : paneW, max = two ? rightCols : tableW, w = Math.max(40, Math.round(cur + dx)); this.setState(s => ({ gantt: { ...(s.gantt || {}), paneW: w >= max ? null : w } })); },
        } : null,
        gtToggleMaterials: () => this.gtSet('showMaterials', !gs.showMaterials),
        gtDd: saved ? null : ddl, gtCurtains, gtTextAttachments, gtSightLines: !!gs.sightLines, gtLineNumbers: !!gs.lineNumbers, gtAutoSchedule: gs.autoSchedule !== false, gtSpotlight, gtProgressLine, gtRootRow: lc.rootRow, gtPhaseText: phaseTextOf(p.ext), gtNotes: notes.map(n => ({ ...n, key: n.id })), gtPanels, gtAcwpRows: (gtPanels.find(q => q.key === 'acwp' && q.rows != null) || {}).rows ?? null, gtPaneCount: gtPanels.length, gtDiagrams: { panes: gs.panels, on: gs.diagrams !== false, spider: !!p.spiderSource, edit: (a, arg) => this.gtPaneEdit(!!p.spiderSource, a, arg) }, gtOnlyCount: revCmp ? revCmp.only.length : 0,
        gtCaption, gtFootLeft, gtFootRight,
        gtPpd: ppd,
        gtPlay: playback && playback.t != null && playback.t >= 0 && playback.t <= win ? { x: +(playback.t * ppd).toFixed(1), label: (playback.playing ? '▶ ' : '⏸ ') + playback.date } : null,
        gtFocus: gt.focus ? { label: gt.focus.label, n: gtActs.length, of: gt.focus.ids.length, back: gt.focus.from ? this.ganttBack(gt.focus.from) : null, onClear: () => this.setState(s => ({ gantt: { ...(s.gantt || {}), focus: null } })) } : null,
        gtHasChangeBaseline: !!chgBase,
        gtSetBaseline: this.setChangeBaselineNow,
        gtSum: gtSumObj,
        gtExportSvg: () => { const pages = ganttSvgPages({ ...buildModel(), ...(p6Mode ? { theme: themeId, skin: p6Skin } : {}) }, gs.pageSize); pages.forEach((svg, i) => download(fileBase + '-gantt' + (pages.length > 1 ? '-p' + (i + 1) : '') + '.svg', svg, 'image/svg+xml')); },
        gtExportCsv: () => { const m = buildModel(); download(fileBase + '-gantt.csv', '# ' + m.title + '\r\n' + toCsv(m.cols, m.rows), 'text/csv'); },
        gtExportXlsx: () => { const m = buildModel(); download(fileBase + '-gantt.xlsx', writeXlsx(ganttXlsxSheets(m, this.calcStamp())), XLSX_MIME); },
        gtBuildModel: buildModel, gtCpmSource: T(md ? 'cpmSrc.min' : 'cpmSrc.day'), gtHasBac: hasBac, ...this.ganttPanelVals(gt, { hasBac, hasWbs, p }),
        gtLinksToggle: () => this.setState({ gantt: { ...gt, links: !gtLinksOn } }),
        gtLinksLabel: tr(gtLinksOn ? 'ws.gt.links_on' : 'ws.gt.links_off'), gtLinksOn: !!gtLinksOn,
        gtLinksStyle: S({ fontSize: '11px', fontWeight: 600, padding: '4px 10px', borderRadius: '5px', border: '1px solid ' + (gtLinksOn ? '#171717' : '#D4D4D4'), background: gtLinksOn ? '#171717' : 'transparent', color: gtLinksOn ? '#F2F2F2' : '#636363', cursor: 'pointer' }),
      };
    }
    return { gtv };
  },
};
