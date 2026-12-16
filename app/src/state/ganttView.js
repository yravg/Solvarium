// Gantt tab values: the P6-style activity table, timeline geometry, links, bands and filters, computed for renderVals. Mixed into App (T-08-01).
// Spider parity (F47-F53): every display option comes from st.gantt through analysis/gantt/settings.js, so a saved layout reproduces the view.
import { S } from './shared.js';
import { dayMonth, monthShort } from '../i18n/format.js';
import { exportTimelinePng } from '../views/TimelineView.jsx';
import { getLocale, tr } from '../i18n/index.js';
import { acwpExtra } from '../analysis/gantt/acwpExtra.js';
import { actionMarker } from '../analysis/xlg/fieldActions.js';
import { layoutTimeline } from '../views/timelineLayout.js';
import { linkPath } from '../analysis/gantt/linkPath.js';
import { ganttLinkPaint } from '../workspace/logic/logicReview.js';
import { LAZY, lastOnly } from '../analysis/gantt/rowWindow.js';
import { progressPct, pctTypeNote, activityBac } from '../analysis/gantt/progress.js';
import { normalizeSettings, PANE_H, ASG_COLS } from '../analysis/gantt/settings.js';
import { withPanes, paneRange, niceAxis, SPIDER_SET, NOTE_ACTION, paneKey, paneShapes } from '../analysis/gantt/diagrams.js';
import { descPaneResult } from '../dashboard/panes.js';
import { spiderTrendPanel, spiderActExpenses } from '../analysis/gantt/spiderPanes.js';
import { resolvePpd, resolveRange, buildTiers, nonWorkBands, shadingCalendar, dataDateLine } from '../analysis/gantt/timescale.js';
import { freeFloats, floatOf, floatSpan, floatTail, alapBar, flexLine, constraintMarks, drivingLinkSet, longestPathLinks, fragnetTieIns, TIE_LINK, splitGaps, resourceDependencies, cpmSourceLabel, minuteFloatText } from '../analysis/gantt/layers.js';
import { getPanels } from '../workspace/logic/panels.js';
import { pauseGapsDays, pieceGapsDays, stageRows } from '../workspace/logic/interruptions.js';
import { interruptGeometry, interruptItems, interruptionsAvailable, stageCheck } from '../analysis/gantt/interrupt.js';
import { cancelledBar, branchCaption } from '../workspace/logic/ganttBranch.js';
import { ruleFor, colorOf, legendOf, fieldValue, groupSegments, labelText, tooltipText, rowHeightFor, labelBox } from '../analysis/gantt/colors.js';
import { filterActivities, groupKeyOf, blockKeys, groupVisibility, openEndSets, OPEN_LABEL } from '../analysis/gantt/filters.js';
import { bandTree, bandLabel, bandColor } from '../analysis/gantt/groupSort.js';
import { layColumns, layCellsOf, rollCells, activityRowPx, rowChrome } from '../workspace/p6bp/layouts.js';
import { bandClickPatch } from '../workspace/shell/adapter.js';
import { resourceGanttRows } from '../analysis/gantt/resourceRows.js';
import { materialGanttRows, matCols, MAT_COL_W } from '../analysis/gantt/materialRows.js';
import { MG } from '../analysis/gantt/expandRows.js';
import { materialActRows, legacyAsgRows, MAT_GREEN } from '../analysis/gantt/actSubRows.js';
import { costPanel, workloadPanel, trendPanel, seriesPath } from '../analysis/gantt/resource.js';
import { ganttSvgPages, toCsv, ganttXlsxSheets, placeAnnotations } from '../analysis/gantt/svgExport.js';
import { messageCounts, managerTexts } from '../workspace/logic/ganttExtraCols.js';
import { elementCounts } from '../bim/counts.js';
import { fieldColumns } from '../workspace/logic/spiderFieldList.js';
import { ganttViewHelpers } from './ganttViewHelpers.js';
import { writeXlsx, download, XLSX_MIME } from '../analysis/quality/xlsx.js';
import { daygridAnalysis } from '../workspace/logic/reserveView.js';
import { ganttMaterials, materialsReadable } from '../workspace/logic/materials.js';
import { lockOf } from '../workspace/logic/editions.js';
import { makeCtx as matCtx } from '../workspace/logic/ctx.js';
import { reasonText } from '../workspace/logic/whyReason.js';
import { signalsOf, markerOf, typeColor, ganttLine, lineCss, typeOf } from '../workspace/logic/signals.js';
import { userPref, critKind, critCss, evaColor } from '../util/userPrefs.js';
import { paletteOf, lineColorsOf, phaseTextOf, isHammock, linkFilter, asgRows, paneAxis, statusLine, dcmaCounts, evaPane, acwpPanel, scenarioTrendPanel, probTrendPanel, mcTrendPanel, materialPanel, userFieldPanel, cashFlowPanel } from '../workspace/logic/ganttPanes.js';
import { computeTable } from '../workspace/logic/userFields.js';
import { SPIDER_COLS, ASG_COL_DEFS, CHOOSABLE_COLS, LEVEL_ONLY_COLS, spiderCell, spiderSortValue, fmtFloatValue, sortCodes } from '../analysis/gantt/spiderCols.js';
import { finishDayOf, actFinishDay, actStartDay, spanDays } from '../util/finishDay.js';
import { spiderSummary } from '../analysis/parity/spiderFloats.js';
import { readAssignments } from '../workspace/logic/resModel.js';
import { barRects, overModelOf } from '../analysis/gantt/overloadBar.js';
import { shapes as markerShapes } from '../analysis/gantt/markers.js';
import { asgTree, asgExpenses, asgVolume, isAsgOpen, fmtAmount } from '../analysis/gantt/asgTree.js';

const T = (k, v) => tr('gs.' + k, v);
const DAYMS = 86400000;
export const ganttViewActions = {
  ...ganttViewHelpers,
  ganttVals({ crash, dd, geom, overN, p, playback, spanShown, st, unit, sdv }) {
    // ------- gantt tab (P6-style table + timeline) -------
    const gt = st.gantt || { zoom: 'week', links: null };
    const gs = withPanes(normalizeSettings(gt), !!p.spiderSource); // the diagram strip: a Spider project shows Spider's three panes unless the switch is off
    if (!gs.rcpHighlight && dd.kind !== 'cpm' && !dd.crashed && this.baseline) geom = { ...geom, crit: this.baseline.critical }; // F44: a levelled plan shows the CPM critical path instead of the resource critical path
    const nAct = p.activities.length;
    const lc = lineColorsOf(p.ext); // F40: data-date line colour / dash and the root row
    const pal = paletteOf(p.ext); // F07: the bar colours of this project (defaults = the classic look)
    const barCol = (k, d) => (gs.barColors && gs.barColors[k]) || d; // P6BP-235: a P6 layout's bar colours win over the palette
    const gtLinksOn = gt.links == null ? nAct <= 60 : gt.links;
    let gtv = { ganttVisible: false, gtRows: [], gtMonths: [], gtT2: [], gtVLines: [], gtBands: [], gtLinks: [], gtHeadCols: [], gtZoomChips: [], gtLegend: [], gtTableW: 490, gtChartW: 200, gtTotalW: 690, gtRowH: 24, gtLinksTop: 76, gtLinksH: 10, gtHasDl: false, gtDlX: 0, gtDlLabel: '', gtCaption: '', gtFootLeft: '', gtFootRight: '', gtSum: { name: '', dur: '', sd: '', fd: '', barStyle: 'display:none;', lbl: '', lblStyle: 'display:none;' }, gtLinksToggle: () => {}, gtLinksLabel: '', gtLinksStyle: '', gtActMode: true, gtResMode: false, gtModeChips: [], gtResRows: [], gtNameW: 194, gtSumNameW: 234, gtGrpNameW: 234, gtResNameW: 180, gtHasWbs: false, gtWbsToggle: () => {}, gtWbsLabel: '', gtWbsStyle: '', gtColDown: () => {} };
    if (st.tab === 'gantt' || st.f203View === 'gantt') {
      const isConG = p.defaultCal === 'wd5';
      const calG = p.calendars[p.defaultCal];
      const dlElapsed = p.deadlineWd ? (calG.workList[Math.min(p.deadlineWd - 1, calG.workList.length - 1)] + 1) : null;
      const day0 = this.startUTC();
      const DAY = DAYMS;
      const DT = t => new Date(day0 + t * DAY);
      const actMk = actionMarker(p.ext, DT(p.dataDate | 0).toISOString().slice(0, 10)); // XLG-135: open MOM actions on their activity rows
      const bl = dd.crashed ? dd.res : this.baseline; // crashed display: float and critical follow the crash step
      const showBase = dd.kind !== 'cpm';
      // compared schedule (SPG-09): the CPM baseline, or any stored revision (loaded by gtLoadRevs)
      const revCmp = gs.showCompared && gs.compareKey !== 'baseline' ? this.gtCompared(gs.compareKey, p, st.startDate) : null;
      const cmpFinish = revCmp ? Math.max(0, ...Object.values(revCmp.F)) : 0;
      const fullSpan = Math.max(dd.makespan, this.baseline.makespan, dlElapsed || 0, this.leveled ? this.leveled.makespan : 0, cmpFinish);
      const ppd = resolvePpd(gs, { fullSpan, viewW: Math.max(160, (st.gtViewW || 1000) - 40), dataDate: p.dataDate | 0 });
      const range = resolveRange(gs, { fullSpan, day0 });
      const win = Math.max(range.to, fullSpan + Math.max(7, Math.round(fullSpan * 0.05)));
      const tableW0 = Math.max(380, Math.min(760, Math.round(gt.tableW || 520)));
      const chgOn = !!this.changeBaseline;
      const chgW = chgOn ? 56 : 0;
      const codeW = 48;
      // T-18-12: a P6 file whose parity passed shows its minute-resolution CPM dates in the table (baseline CPM view;
      // AIRL leveled dates stay on the engine's day grid). Bars keep the day grid geometry; the date columns widen.
      const mv = dd.kind === 'cpm' && !dd.crashed && !sdv ? this.minuteView() : null, md = mv && mv.passed ? mv : null;
      // Spider profile: the table shows the Spider minute dates (state/spider.js), formatted in the header's display unit like the P6 minute view
      const matBad = (gt.view === 'mat' || gs.showMaterials) && !materialsReadable(p.ext && p.ext.F59); // G-01 Error state: invalid material rows keep the Gantt on Activities (no material rows, no mode) and say so
      const matCount = (m => (Array.isArray(m) ? m.length : 0))(p.ext && p.ext.F59 && p.ext.F59.materials), matLock = lockOf('F68', tr('ws.gt.mode_mat')); // G-01: the chip's two reasons to be off
      const matInvalid = !materialsReadable(p.ext && p.ext.F59);
      const matx = gt.view === 'mat' && !matBad && gs.resActs !== false; // Spider Material Gantt: material > the activities that use it (gantt.resActs; off = the activity table below)
      const view0 = gt.view === 'res' || matx ? 'res' : gt.view === 'tl' ? 'tl' : 'act';
      const matMode = gt.view === 'mat' && !matBad && !matx; // F68 Material Gantt: the activity table limited to the work that uses material, with its material rows and the balance of each material
      const spFmt = sdv ? this.spiderFmt() : null, spU = gs.floatUnit, spDrag = sdv && gs.spiderCols.includes('drag') && !sdv.run ? this.spiderDragState() : null;
      // audit v2 B2: the project row shows the header's finish (App renderVals this._finishKpi), else the plan on screen
      const finishText = (this._finishKpi && this._finishKpi.value) || (sdv ? spFmt.date(sdv.run ? sdv.run.finish : sdv.a.finish) : md ? md.date(md.a.finish) : this.fmtDate(finishDayOf(dd.makespan)));
      // F06: a project without a Spider source can still show the Spider reserve columns the user chose (gantt.reserveCols), computed on the day grid schedule
      // GNT-017: a large schedule keeps one stub per activity and builds the full row when it is drawn (gtRowOf); the minute CPM of the reserve columns runs once a column is chosen
      const lazy = view0 === 'act' && nAct > Math.min(LAZY.rows, LAZY.view);
      const dgCan = !sdv && !p.spiderSource && view0 === 'act' && dd.kind === 'cpm' && !dd.crashed, dgLater = dgCan && lazy && !gs.reserveCols.length;
      const dgv = dgCan && !dgLater ? daygridAnalysis(p, st.startDate) : null, dgOk = !!(dgv && dgv.ok);
      const dgDrag = dgOk && gs.reserveCols.includes('drag') ? this.dgDragState(dgv.a) : null;
      const spRc = sdv && sdv.run ? sdv.run.rows : null;
      const wide = md ? { d: 0, 'h:mm': 1, 'h:mm:ss': 2 }[md.disp] || 0 : spFmt ? { d: 0, 'h:mm': 1, 'h:mm:ss': 2 }[spFmt.disp] || 0 : 0;
      const dateW = [82, 116, 134][wide], durW = [52, 84, 100][wide], tfW = [40, 84, 100][wide];
      const nameW = Math.max(220, tableW0 - 296 - chgW - codeW), resNameW = tableW0 - 310;
      // every table column is draggable (gantt.colW overrides); the table is the sum of its columns
      const cwv = (k, d) => Math.max(28, Math.min(700, (gt.colW || {})[k] ?? d));
      const eW = { id: cwv('id', 40), name: cwv('name', nameW), code: cwv('code', codeW), dur: cwv('dur', durW), sd: cwv('sd', dateW), fd: cwv('fd', dateW), tf: cwv('tf', tfW), chg: chgOn ? cwv('chg', 56) : 0, rname: cwv('rname', resNameW), cap: cwv('cap', 46), peak: cwv('peak', 46), over: cwv('over', 52), util: cwv('util', 166), qty: cwv('qty', 64), rdur: cwv('rdur', 52), cost: cwv('cost', 72) };
      const view = view0;
      const layDefs = view === 'act' && (gs.layCols || []).length ? layColumns(gs.layCols, gs.colW) : null;
      const layOn = !!layDefs;
      // the Spider columns the chooser selected (a levelled Spider plan adds RC float and the delay reason)
      const spKeys = sdv && view === 'act' ? [...CHOOSABLE_COLS.filter(k => !LEVEL_ONLY_COLS.includes(k) && gs.spiderCols.includes(k)), ...(sdv.run ? LEVEL_ONLY_COLS : gs.spiderCols.includes('dly') ? ['dly'] : [])] : dgOk && view === 'act' ? CHOOSABLE_COLS.filter(k => !LEVEL_ONLY_COLS.includes(k) && gs.reserveCols.includes(k)) : [];
      const whyOn = view === 'act' && gs.whyCol, whyMap = whyOn ? (this.whyReasons() || {}).byId : null; // F53: the reason-of-delay column follows the plan on screen
      if (whyOn && !spKeys.includes('why')) spKeys.push('why');
      const xMsg = view === 'act' && gs.msgCol ? this.memo('xMsg', [p.ext], () => messageCounts(p)) : null, xMgr = view === 'act' && gs.mgrCol ? this.memo('xMgr', [p.ext], () => managerTexts(p)) : null; // E2: messages / managers columns
      if (xMsg) spKeys.push('msgs'); if (xMgr) spKeys.push('mgr');
      const xElm = view === 'act' && gs.elmCol ? this.memo('xElm', [p.ext], () => elementCounts(p)) : null; // F187: elements linked to the activity
      if (xElm) spKeys.push('elm');
      // Select fields (Columns...): the Spider fields chosen in the window, after the fixed columns (logic/spiderFieldList.js)
      // f_DRAGH / f_DRAGD: the drag the Spider columns use (the levelled run's, else the Spider CPM's, else the day grid's), computed after the first render
      const fDrag = view === 'act' && gs.fieldCols.some(c => /^f_DRAG[HD]/.test(c)) ? (sdv ? (sdv.run ? sdv.run.drag : this.spiderDragState().map) : dgOk ? this.dgDragState(dgv.a).map : null) : null;
      const fld = view === 'act' && gs.fieldCols.length ? this.memo('gtFld', [p, dd, bl, sdv, dgv, st.startDate, JSON.stringify(gs.fieldCols), fDrag], () => fieldColumns(p, gs.fieldCols, { cpm: { ...dd, TF: bl && bl.TF, critical: bl && bl.critical }, early: bl, unit: 'wd', day0, fmtDay: (d) => this.fmtDate(d), currency: p.currency || '', compared: this.changeBaseline || null, drag: fDrag ? (id) => fDrag.get(id) : null, sp: sdv ? (id) => sdv.a.byCode.get(id) : dgOk ? (id) => dgv.a.byCode.get(id) : null })) : null;
      const fldBy = new Map(fld ? fld.cols.map(r => ['f:' + r.id, r]) : []);
      for (const k of fldBy.keys()) spKeys.push(k);
      // W7: assignments under the activities (asgTree.js, display only): the rows of an opened activity and, on a Spider project with assignments, the columns that go with them
      const asgNew = view === 'act' && !!gs.asgShow;
      const AA = asgNew ? this.memo('asgA', [p, p.activities, p.resources, p.spiderSource], () => readAssignments(p)) : null;
      if (asgNew && sdv && AA.byAct.size) for (const k of ASG_COLS) if (gs.asgCols.includes(k)) spKeys.push(k);
      const asgCache = asgNew ? this.memo('asgTrees', [p, p.activities, p.resources, p.spiderSource, AA], () => new Map()) : null;
      const spExp = asgCache && p.spiderSource ? this.memo('spExp', [p, p.activities, p.spiderSource], () => spiderActExpenses(p)) : null; // AUD2-B5: the Expenses cell = Spider's Expenses cost center, as the BCWS
      const asgOfId = (id) => { let t = asgCache.get(id); if (!t) asgCache.set(id, t = asgTree(p, id, AA)); return t; };
      const spCols = spKeys.map(k => { const fr = fldBy.get(k); if (fr) return { k, key: 'sp_' + k, label: fr.name, title: fr.code + (fr.riskNa ? ' · ' + tr('ws.gsf.risk_na') : fr.field ? '' : ' · ' + tr(fr.fromFile ? 'ws.gsf.from_file' : 'ws.gsf.no_value')), w: cwv('sp_' + k, (fr.field && fr.field.w) || 90), num: !!(fr.field && fr.field.num) };
        const D = SPIDER_COLS[k] || ASG_COL_DEFS[k]; return { k, key: 'sp_' + k, label: tr(D.label), title: tr(D.title), w: cwv('sp_' + k, D.w), num: D.num }; });
      const spW0 = spCols.reduce((t, c) => t + c.w, 0);
      // FEAT-04: the P6 dates of the imported file (P6 Start / P6 Finish with their hours, the delta to the engine), on by default, hidden with gantt.p6Dates
      const p6v = view === 'act' && this.p6DatesView ? this.p6DatesView() : null;
      const p6dw = p6v ? (p6v.disp === 'd' ? 84 : p6v.disp === 'h:mm:ss' ? 140 : 120) : 0, p6W = p6v ? { s: cwv('p6s', p6dw), f: cwv('p6f', p6dw), d: cwv('p6d', p6v.disp === 'd' ? 60 : 86) } : null;
      const spW = spW0 + (p6W ? p6W.s + p6W.f + p6W.d : 0); // the table width counts the P6 columns with the reserve columns
      const mW = matx ? { lvl: cwv('m_lvl', MAT_COL_W.lvl), name: cwv('m_name', MAT_COL_W.name), code: cwv('m_code', MAT_COL_W.code), nums: matCols().map(c => ({ ...c, w: cwv('m_' + c.k, MAT_COL_W.num) })) } : null;
      const tableW = layOn ? layDefs.reduce((t, c) => t + c.w, 0) : gt.view === 'tl' ? tableW0 : matx ? mW.lvl + mW.name + mW.code + mW.nums.reduce((t, c) => t + c.w, 0) : gt.view === 'res' ? eW.rname + eW.cap + eW.peak + eW.over + eW.util + eW.qty + eW.rdur + eW.cost : eW.id + eW.name + eW.code + eW.dur + eW.sd + eW.fd + eW.tf + spW + eW.chg;
      const chartW = Math.max(Math.ceil(win * ppd) + 170, Math.max(0, st.gtViewW || 0));
      const tierWin = ppd > 0 ? Math.max(win, Math.ceil(chartW / ppd)) : win;
      // Spider-style split: the table pane has its own width (gantt.paneW, dragged on the divider) and scrolls its columns (gantt.tableX) apart from the chart
      // Activity view: two table panes side by side (ID, Activity, Code | the rest), each with its own width and scroll, as in Spider Project
      const two = view === 'act' && !matx && !layOn;
      const leftCols = two ? eW.id + eW.name + eW.code : 0, rightCols = tableW - leftCols;
      const defCap = st.gtHostW >= 720 ? Math.max(300, Math.round(st.gtHostW * 0.40)) : 0;
      const defL = two ? (defCap && tableW > defCap ? Math.min(leftCols, Math.max(160, defCap - 120)) : leftCols) : 0;
      const defR = two ? (defCap && tableW > defCap ? Math.max(80, Math.min(rightCols, defCap - defL)) : rightCols) : 0;
      const paneL = two ? (gt.paneL > 0 ? Math.max(40, Math.min(leftCols, Math.round(gt.paneL))) : defL) : 0;
      const paneR = two ? (gt.paneW > 0 ? Math.max(0, Math.min(rightCols, Math.round(gt.paneW))) : defR) : 0;
      const tableXL = Math.max(0, Math.min(leftCols - paneL, Math.round(gt.tableXL || 0)));
      const paneW = two ? paneL + paneR : gt.view !== 'tl' && gt.paneW > 0 ? Math.max(120, Math.min(tableW, Math.round(gt.paneW))) : (defCap && gt.view !== 'tl' && tableW > defCap ? defCap : tableW);
      const tableX = Math.max(0, Math.min(two ? rightCols - paneR : tableW - paneW, Math.round(gt.tableX || 0)));
      const denseK = getPanels().get('header').density === 'compact' ? 0.82 : 1; // U10 density: compact rows
      const crk = critKind(); // F56: hatched / outline on critical bars
      const baseRowH = activityRowPx(gt.rowH, userPref('density', 'auto'), nAct, denseK); // layout rowH wins; the density pref is only read
      const rowH = rowHeightFor(baseRowH, gs.rowsPerCell);
      const fsN = nAct <= 45 ? 11.5 : nAct <= 80 ? 10.5 : 9.5;
      const headerH = 46, sumH = 30;
      // header tiers (SPG-03): year / quarter / month / week / day / hour, project-relative numbering optional
      const MO = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'], en = getLocale() === 'en';
      const mon = (m) => (en ? MO[m] : monthShort(m)); // T-17-08: the Gantt axis follows the locale
      // The rows in play: the focus list, then the open-end / resource / selection filters (SPG-24). The same set
      // drives the rows below and the shading calendar (SPG-04: one calendar in view shades with its own).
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
      const isWorkDay = t => (t <= calShade.horizon ? !!calShade.isWork[t] : !!calShade.week[(calShade.day0 + t) % 7]);
      const tiers = buildTiers({ day0, win: tierWin, ppd, weekNumbering: gs.weekNumbering, monthNumbering: gs.monthNumbering, dayFmt: (ms) => dayMonth(ms), monthName: mon, isWorkDay: gs.shadeNonWork ? isWorkDay : () => true, shade: gs.shadeNonWork, major: gs.timescale && gs.timescale.major, minor: gs.timescale && gs.timescale.minor });
      const months = tiers.top, t2 = tiers.bottom, vlines = tiers.vlines.slice();
      const bands = gs.shadeNonWork ? nonWorkBands(calShade, tierWin, ppd) : [];
      const chrome = rowChrome(baseRowH), barH = chrome.barH;
      // with more than one row per cell the bar sits in the lower line and labels may sit above it
      const yPad = chrome.yPad + (gs.rowsPerCell > 1 ? rowH - baseRowH : 0);
      const showLbl = nAct <= 60 || gs.rowsPerCell > 1 || gs.labelFields.join() !== 'name';
      const hasWbs = p.activities.some(a => a.wbs);
      const useWbs = gs.structure !== 'wbs' ? true : hasWbs && gt.wbs !== false;
      const collapsed = gt.collapsed || {}, blockOf = gs.structure === 'block' ? blockKeys(p) : null; // blockOf: site canvas blocks as row bands (G36 C-08)
      const chgBase = this.changeBaseline;
      const fmtChg = (d) => (d == null || d === 0 ? null : (d > 0 ? '+' : '−') + Math.abs(d) + 'd');
      // layers read the ONE cpm the Validation tab scores (never a second calculation)
      const layersOn = dd.kind === 'cpm' && !dd.crashed && bl && bl.ok !== false;
      const sigs = signalsOf(p.ext), sigCode = gs.colorSignal || 'SIG_TF', sigDef = (gs.colorSignal || gs.signalMarkers || gs.spiderCols.includes('sig') || gs.reserveCols.includes('sig')) ? sigs[sigCode] : null; // F52
      const ffMap = layersOn && (gs.floatKind === 'ff' || (sigDef && sigDef.field === 'ff') || gs.tipFields.includes('ff') || gs.labelFields.includes('ff')) ? this.memoCpm('gtFf', [p, bl], () => freeFloats(p, bl)) : null;
      const rates = Object.fromEntries((p.resources || []).map(r => [r.id, +r.rate || 0]));
      const resColors = Object.fromEntries((p.resources || []).map(r => [r.id, r.color]));
      const rule = (() => { const r = ruleFor(gs); return r ? JSON.parse(JSON.stringify(r)) : null; })();
      const fieldCtx = { tf: (id) => (bl.TF ? bl.TF[id] : undefined), pct: (a) => progressPct(a, gs.progressField, { bac: 1 }) };
      // IMP-007: whole-schedule scans run once per project, not once per render
      const has = this.memo('gtHas', [p], () => ({ bac: p.activities.some(a => activityBac(a, rates) > 0), hammock: p.activities.some(isHammock), ms: p.activities.some(a => a.dur === 0), cstr: p.activities.some(a => constraintMarks(a).length), ties: fragnetTieIns(p) }));
      const hasBac = has.bac;
      const mainRes = (a) => { const k = Object.keys(a.req || {}).sort((x, y) => (a.req[y] || 0) - (a.req[x] || 0))[0]; return k ? ((p.resources || []).find(r => r.id === k) || { name: k }).name : ''; };
      let actById = null;
      const rebuild = (id) => { actById = actById || this.actMap(); const a = actById.get(id); if (a) mkActRow(a); };
      const rowGeo = lazy ? lastOnly(rebuild) : new Map(); // id -> geometry for the SVG export
      const fvs = lazy ? lastOnly(rebuild) : new Map(); // id -> the formatted field values of its row (the styled tooltip reads them)
      const mkActRow = (a, lvl = 0) => {
        const Sv = dd.S[a.id], Fv = dd.F[a.id];
        const mr = md ? md.a.byCode.get(a.id) : null;
        const sr = sdv ? sdv.a.byCode.get(a.id) : null, lr = sr && spRc ? spRc.get(a.id) : null;
        const dsr = dgOk ? dgv.a.byCode.get(a.id) : null;
        // F52: the value the signal reads for this activity (float in working days, duration, % complete or a coded user value)
        const sigVal = !sigDef ? null : sigDef.field === 'tf' ? (sr ? sr.tfD : dsr ? dsr.tfD : bl.TF[a.id]) : sigDef.field === 'ff' ? (ffMap ? ffMap[a.id] : null) : sigDef.field === 'dur' ? a.dur : sigDef.field === 'pct' ? progressPct(a, gs.progressField, { bac: hasBac ? 1 : 0 }) : sigDef.field === 'user' ? (a.sig == null ? null : a.sig) : null;
        const sigMark = sigDef && sigVal != null ? markerOf(sigDef, sigVal) : null;
        const spOpt = { unit: spU, drag: sdv && sdv.run ? sdv.run.drag : spDrag && spDrag.map, pending: !!(spDrag && spDrag.pending) || (!!sdv && !!sdv.run && !sdv.run.drag), rc: spRc, delayText: lr ? this.spiderDelayText(lr) : sr && sr.delayReason ? sr.delayReason.text : '' };
        const sigCell = () => (sigMark ? { text: sigMark.glyph + ' ' + sigMark.code, num: sigVal, color: sigMark.color, title: sigDef.code + ' · ' + sigVal } : { text: '—', num: null, color: '#6B6B6B' });
        const whyCell = () => {
          const r = whyMap && whyMap.get(a.id), text = reasonText(r, (d) => this.fmtDate(d));
          return { text: text || '—', num: null, color: r && r.kind === 'resource' ? '#B4451F' : r && r.kind === 'constraint' ? '#7A5314' : r && r.kind ? '#404040' : '#6B6B6B', title: text || '' };
        };
        const asgCellOf = (k) => {
          if (k === 'unit' || k === 'vol') { const av = asgVolume(p, a.id); return k === 'unit' ? { text: av.unit || '', color: '#636363' } : { text: av.vol == null ? '' : fmtAmount(av.vol, getLocale()), color: '#404040' }; }
          const t = k === 'exp' ? asgOfId(a.id) : [];
          const e = k === 'exp' && spExp ? spExp.get(a.id) : null;
          return { text: e > 0 ? fmtAmount(e, getLocale()) : t.length ? fmtAmount(asgExpenses(t), getLocale()) : '', color: '#404040' };
        };
        const cellOf = (c) => (fldBy.has(c.k) ? { text: fld.text(fldBy.get(c.k), a), color: '#404040' } : ASG_COL_DEFS[c.k] ? asgCellOf(c.k) : c.k === 'why' ? whyCell() : c.k === 'sig' ? sigCell() : c.k === 'msgs' ? { text: String(xMsg.get(a.id) || ''), num: xMsg.get(a.id) || 0, color: '#404040' } : c.k === 'mgr' ? { text: xMgr.get(a.id) || '', color: '#404040' } : c.k === 'elm' ? { text: String(xElm.get(a.id) || ''), num: xElm.get(a.id) || 0, color: '#404040' } : sr ? spiderCell(c.k, sr, { ...spOpt, delayText: c.k === 'dly' ? spOpt.delayText : '' }) : dsr ? spiderCell(c.k, dsr, { unit: spU, drag: dgDrag && dgDrag.map, pending: !!(dgDrag && dgDrag.pending) }) : { text: '—', num: null, color: '#6B6B6B' });
        const spCells = spCols.map(cellOf);
        const p6r = p6v ? p6v.row(a.id, this.p6EngineOf(a.id, dd, md)) : null;
        const p6Cells = p6v ? (p6r ? [{ text: p6r.start, title: p6r.early || '' }, { text: p6r.finish, title: p6r.late ? tr('ws.p6d.late') + ' ' + p6r.late : '' },
          { text: p6r.df.differs || !p6r.ds.differs ? p6r.df.text : tr('ws.p6d.delta_s', { d: p6r.ds.text }), title: tr('ws.p6d.delta_t', { s: p6r.ds.text, f: p6r.df.text }), differs: p6r.differs, color: p6r.differs ? '#B4451F' : '#6B6B6B' }]
          : [{ text: '—' }, { text: '—' }, { text: '' }]) : null;
        const placed = Sv !== undefined;
        const isCrit = geom.crit.has(a.id);
        const isMs = a.dur === 0;
        const sel = st.selection === a.id;
        const x = placed ? Sv * ppd : 0, w = placed ? Math.max(2, (Fv - Sv) * ppd) : 0;
        const sd = sr ? spFmt.date(lr ? lr.start : sr.ES) : mr ? md.date(mr.ES) : placed ? this.fmtDate(actStartDay(a, Sv)) : '—';
        const fd = sr ? spFmt.date(lr ? lr.F : sr.EF) : mr ? md.date(mr.EF) : placed ? this.fmtDate(actFinishDay(a, Fv)) : '—';
        const spDurH = sr ? sdv.a.net.tasks[sr.i].dur / (3600000 / sdv.a.unit) : null;
        const durTxt = sr ? fmtFloatValue(spU === 'd' ? spDurH / sr.dayH : spDurH, spU) : mr ? md.work(md.a.net.tasks[mr.i].dur, mr) : (dd.crashed && dd.crashDur && dd.crashDur[a.id] != null ? dd.crashDur[a.id] : a.dur) + unit;
        const tfv = bl.TF[a.id];
        const aCal = p.calendars && (p.calendars[a.cal || p.defaultCal] || p.calendars[p.defaultCal]);
        const flv = layersOn ? floatOf(gs.floatKind, a.id, bl, ffMap, aCal) : undefined;
        const tail = layersOn && placed && !isMs ? floatTail(Sv, Fv, floatSpan(aCal, Sv, Fv, flv), ppd) : null; // float is working days; the tail is drawn in calendar time
        const alap = layersOn && gs.showAlap && placed && !isMs ? alapBar(bl, a.id, ppd) : null;
        const flex = layersOn && gs.showFlex && placed && !isMs ? flexLine(bl, a.id, ppd) : null;
        let cmp = null;
        if (gs.showCompared && !isMs && placed) {
          if (revCmp) { if (revCmp.S[a.id] !== undefined) cmp = { x: revCmp.S[a.id] * ppd, w: Math.max(2, (revCmp.F[a.id] - revCmp.S[a.id]) * ppd) }; }
          else if (gs.compareKey === 'baseline' && showBase && bl.S[a.id] !== undefined) cmp = { x: bl.S[a.id] * ppd, w: Math.max(2, (bl.F[a.id] - bl.S[a.id]) * ppd) };
        }
        let change = '—', changeColor = null, changed = false;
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
        const barEdge = (changed ? 'box-shadow:inset 0 0 0 1.5px var(--warn-ink);' : '') + (cut ? 'outline:1.5px dashed #C2410C; outline-offset:1px;' : '');
        const shortCode = (a.codes || []).find(c => /^[A-Z]{2,5}$/.test(String(c)))
          || (a.codes || [])[0]
          || '';
        const pct = progressPct(a, gs.progressField, { bac: hasBac ? 1 : 0 }), pNote = pctTypeNote(a);
        const ruleColor = rule ? colorOf(rule, fieldValue(rule.field, a, fieldCtx), resColors) : null;
        const typeCol = typeColor(p.ext, a, pal), tType = typeOf(a);
        const fill = ruleColor || (gs.colorSignal && sigMark ? sigMark.color : null) || (isHammock(a) ? typeCol : isCrit ? barCol('critical', pal.critical) : (tType === 'Duration' ? barCol('normal', typeCol) : typeCol)); // rule, then signal, then the type (criticality still shows red)
        const lineForm = ganttLine(p.ext, a);
        const twoTone = gs.twoTone && pct != null && pct > 0 && a.dur > 0;
        const bg = twoTone ? 'linear-gradient(to right,' + barCol('actual', '#9A9A92') + ' 0,' + barCol('actual', '#9A9A92') + ' ' + pct + '%,' + fill + ' ' + pct + '%,' + fill + ' 100%)' : fill;
        // label / tooltip template (SPG-20/21)
        const fv = { name: a.name, id: a.id, dur: durTxt, tf: sr ? spiderCell('tf', sr, spOpt).text : tfv === undefined ? '' : (mr ? md.work(mr.TF, mr) : tfv + unit), ff: mr ? minuteFloatText('ff', md, mr) : ffMap && ffMap[a.id] !== undefined ? ffMap[a.id] + unit : '', sd, fd, pct: pct == null ? '' : pct + '%', res: mainRes(a), wbs: a.wbs || '', es: sd + ' → ' + fd,
          code: (a.codes || []).join(', '),
          ls: bl.LS && bl.LS[a.id] !== undefined ? this.fmtDate(bl.LS[a.id]) + ' → ' + this.fmtDate(Math.max(bl.LS[a.id], bl.LF[a.id] - 1)) : '' };
        fvs.set(a.id, fv);
        const lblTxt = showLbl && placed ? labelText(gs.labelFields, fv) : '';
        const pos = gs.labelPos === 'above' && gs.rowsPerCell < 2 ? 'beside' : gs.labelPos;
        const lb = labelBox(pos, x, w, rowH, yPad, barH, fsN - 1.5);
        const tailEnd = tail && !tail.neg ? tail.w : 0;
        const lblLeft = isMs && pos === 'beside' ? x + 9 : pos === 'beside' ? x + w + tailEnd + 7 : lb.left;
        const marks = gs.showConstraints && placed ? constraintMarks(a).map(c => ({ x: c.day * ppd, glyph: c.glyph, title: c.type + (c.day != null ? ' ' + this.fmtDate(c.day) : '') })) : [];
        // F69 (SP-06-25): the pauses between the stages of an interruptible activity are cut out of the bar, like the calendar gaps
        const ig = gs.interruptions !== 'bar' && placed && !isMs ? interruptGeometry(p, a, dd, this.E, ppd) : null; // G-02: Pieces / Detailed
        const gaps = [...(gs.minGap > 0 && placed && !isMs ? splitGaps(p.calendars[a.cal || p.defaultCal], Sv, Fv, gs.minGap) : []), ...(placed && !isMs ? (ig && ig.bad ? (dd.kind === 'airl' ? pieceGapsDays(dd.res, a.id) : []) : pauseGapsDays(p, a, dd, this.E)) : [])]; // planned stages and levelling splits (day grid or Spider); a satellite hammock cuts like its main (ACT-005)
        // F61 (SP-20-07): a cancelled branch activity keeps a dashed grey bar of its own duration (the day grid holds it at zero)
        const cxb = placed ? cancelledBar(p, a, Sv, this.E) : null;
        const tipBase = tooltipText(gs.tipFields, fv);
        rowGeo.set(a.id, { bar: placed && !isMs ? { x, w, color: fill, crit: isCrit ? crk : '' } : null, ms: placed && isMs && gs.showMilestones ? { x, color: isCrit ? barCol('critical', '#C2410C') : barCol('milestone', '#171717') } : null, alap, tail, flex, cmp, pct: pct || 0, label: lblTxt, labelX: lblLeft, labelInside: lb.inside && pos === 'inside', labelY: pos === 'beside' ? undefined : lb.top + fsN, marks: marks.map(m => ({ x: m.x, glyph: m.glyph })), barTop: yPad, barH });
        const arow = {
          key: a.id, aid: a.id, isAct: true, isGroup: false, h: rowH, dayS: Sv, dayF: Fv, placed, isMs, barTop: yPad, barH, wbs: a.wbs || '', canHandle: placed && !isMs, id: a.id, name: a.name, dur: durTxt, sd, fd, minute: !!mr, lvl,
          code: shortCode, codeTitle: (a.codes || []).join(', '),
          change, changeColor,
          nameColor: a.cancelled ? '#9A9A92' : changed ? '#B4451F' : '#404040', actMark: placed ? actMk(a.id, DT(Sv).toISOString().slice(0, 10)) : null,
          tf: sr ? spiderCell('tf', sr, spOpt).text : mr && (gs.floatKind === 'tf' || gs.floatKind === 'ff') ? minuteFloatText(gs.floatKind, md, mr) : flv === undefined ? (tfv === undefined ? '—' : tfv + unit) : flv + unit, tfColor: sr ? spiderCell('tf', sr, spOpt).color : flv < 0 ? '#C2410C' : (mr ? mr.critical : tfv === 0) ? '#C2410C' : '#6B6B6B',
          spCells, p6Cells,
          idColor: isCrit ? '#C2410C' : '#636363', fs: fsN,
          tblBg: sel ? '#F0F0F0' : '#FFFFFF', selected: sel,
          chartBg: sel ? 'rgba(239,230,212,.5)' : 'transparent',
          onClick: () => this.setState({ selection: sel ? null : a.id }),
          tip: tipBase + (lr && lr.delay ? ' · ' + this.spiderDelayText(lr) : '') + (changed ? ' · change ' + change : '') + (cut ? ' · crashed −' + cut + ' wd' : '') + (pNote ? ' · ' + pNote : ''),
          crashed: cut ? '−' + cut : '',
          pct, pctFillStyle: pct && placed && !isMs && !twoTone ? 'position:absolute; left:' + x.toFixed(1) + 'px; top:' + (yPad + Math.floor(barH / 2) - 1) + 'px; width:' + (w * pct / 100).toFixed(1) + 'px; height:3px; background:rgba(255,255,255,.85); z-index:3; pointer-events:none;' : 'display:none;',
          barStyle: placed && !isMs ? 'position:absolute; left:' + x.toFixed(1) + 'px; top:' + yPad + 'px; width:' + w.toFixed(1) + 'px; height:' + barH + 'px; border-radius:2px; ' + (lineForm !== 'solid' && !twoTone ? lineCss(lineForm, fill) : 'background:' + bg + ';') + ' z-index:2; ' + (isCrit ? critCss(crk, lineForm === 'solid' && !twoTone ? bg : '') : '') + barEdge + ' transition:left .3s cubic-bezier(.4,0,.2,1), width .3s cubic-bezier(.4,0,.2,1);' : 'display:none;',
          cxStyle: cxb ? 'position:absolute; left:' + (cxb.x0 * ppd).toFixed(1) + 'px; top:' + yPad + 'px; width:' + Math.max(2, (cxb.x1 - cxb.x0) * ppd).toFixed(1) + 'px; height:' + barH + 'px; box-sizing:border-box; border:1.5px dashed #9A9A92; border-radius:2px; background:repeating-linear-gradient(135deg,rgba(154,154,146,.28) 0,rgba(154,154,146,.28) 4px,rgba(154,154,146,.08) 4px,rgba(154,154,146,.08) 8px); z-index:2; pointer-events:none;' : 'display:none;', cancelled: !!a.cancelled,
          msStyle: placed && isMs && gs.showMilestones && !a.cancelled ? 'position:absolute; left:' + (x - 4.5).toFixed(1) + 'px; top:' + (yPad + barH / 2 - 4.5).toFixed(1) + 'px; width:9px; height:9px; transform:rotate(45deg); background:' + (isCrit ? barCol('critical', '#C2410C') : barCol('milestone', '#171717')) + '; z-index:2;' + (isCrit ? ' box-shadow:0 0 0 1.5px #FFFFFF, 0 0 0 3px #C2410C;' : '') : 'display:none;', msCrit: !!(isCrit && isMs), // QA-19: a critical milestone carries a ring, not only the red fill
          ghostStyle: cmp ? 'position:absolute; left:' + cmp.x.toFixed(1) + 'px; bottom:1px; width:' + cmp.w.toFixed(1) + 'px; height:3px; border-radius:1px; background:' + barCol('baseline', '#C2B695') + '; z-index:1;' : 'display:none;',
          floatStyle: tail ? 'position:absolute; left:' + tail.x.toFixed(1) + 'px; top:' + (yPad + Math.floor(barH / 2)) + 'px; width:' + tail.w.toFixed(1) + 'px; height:0; border-top:2px solid ' + (tail.neg ? '#C2410C' : barCol('float', '#C9BCA2')) + '; z-index:1;' : 'display:none;',
          alapStyle: alap ? 'position:absolute; left:' + alap.x.toFixed(1) + 'px; top:' + (yPad - 1) + 'px; width:' + alap.w.toFixed(1) + 'px; height:' + (barH + 2) + 'px; border:1px dashed #6B6B6B; box-sizing:border-box; border-radius:2px; z-index:1; pointer-events:none;' : 'display:none;',
          flexStyle: flex ? 'position:absolute; left:' + flex.x.toFixed(1) + 'px; top:' + (yPad + barH + 2) + 'px; width:' + flex.w.toFixed(1) + 'px; height:0; border-top:1px solid #7D5BA6; z-index:1; pointer-events:none;' : 'display:none;',
          sigMark: gs.signalMarkers && sigMark && placed && !isMs ? { glyph: sigMark.glyph, color: sigMark.color, code: sigMark.code, x: x + 3, top: yPad + Math.floor(barH / 2) - 6 } : null,
          gaps: gaps.map((g, i) => ({ key: 'gp' + i, style: 'position:absolute; left:' + (g.x0 * ppd).toFixed(1) + 'px; top:' + yPad + 'px; width:' + ((g.x1 - g.x0) * ppd).toFixed(1) + 'px; height:' + barH + 'px; background:#FFFFFF; z-index:3; pointer-events:none;' })),
          irr: ig ? interruptItems(ig, { mode: gs.interruptions, ppd, yPad, barH, color: fill, id: a.id, date: (d) => this.fmtDate(d), t: tr }) : null,
          marks: marks.map((m, i) => ({ key: 'mk' + i, glyph: m.glyph, title: m.title, style: 'position:absolute; left:' + (m.x - 4).toFixed(1) + 'px; top:' + (yPad + barH - 1) + 'px; font-size:9px; line-height:9px; color:var(--warn-ink); z-index:4; pointer-events:none;' })),
          lbl: lblTxt,
          lblStyle: lblTxt ? 'position:absolute; left:' + lblLeft.toFixed(1) + 'px; top:' + lb.top.toFixed(1) + 'px; line-height:' + (fsN + 1) + 'px; font-size:' + (fsN - 1.5) + 'px; color:' + (lb.inside && pos === 'inside' ? '#FFFFFF' : '#6B6B6B') + '; white-space:nowrap; z-index:3; pointer-events:none;' : 'display:none;',
        };
        if (layOn) arow.layCells = layCellsOf(p, a, layDefs, { sd, fd, dur: durTxt, tf: arow.tf });
        return arow;
      };
      const spColBy = new Map();
      for (const c of spCols) { spColBy.set(c.key, c); spColBy.set(c.k, c); }
      const colTextOf = (col, a) => {
        if (!a) return '';
        const k = String(col == null ? '' : col);
        if (k === 'id') return String(a.id ?? '');
        if (k === 'name') return String(a.name ?? '');
        if (k === 'code') return String((a.codes || []).find(c => /^[A-Z]{2,5}$/.test(String(c))) || (a.codes || [])[0] || '');
        if (k === 'dur') {
          const sr = sdv ? sdv.a.byCode.get(a.id) : null;
          if (sr) { const h = sdv.a.net.tasks[sr.i].dur / (3600000 / sdv.a.unit); return fmtFloatValue(spU === 'd' ? h / sr.dayH : h, spU); }
          const mr = md ? md.a.byCode.get(a.id) : null;
          if (mr) return md.work(md.a.net.tasks[mr.i].dur, mr);
          return String((dd.crashed && dd.crashDur && dd.crashDur[a.id] != null ? dd.crashDur[a.id] : a.dur) + unit);
        }
        if (k === 'sd') {
          const sr = sdv ? sdv.a.byCode.get(a.id) : null, lr = sr && spRc ? spRc.get(a.id) : null;
          if (sr) return spFmt.date(lr ? lr.start : sr.ES);
          const mr = md ? md.a.byCode.get(a.id) : null;
          if (mr) return md.date(mr.ES);
          const Sv = dd.S[a.id];
          return Sv !== undefined ? this.fmtDate(actStartDay(a, Sv)) : '—';
        }
        if (k === 'fd') {
          const sr = sdv ? sdv.a.byCode.get(a.id) : null, lr = sr && spRc ? spRc.get(a.id) : null;
          if (sr) return spFmt.date(lr ? lr.F : sr.EF);
          const mr = md ? md.a.byCode.get(a.id) : null;
          if (mr) return md.date(mr.EF);
          const Fv = dd.F[a.id];
          return Fv !== undefined ? this.fmtDate(actFinishDay(a, Fv)) : '—';
        }
        if (k === 'tf') {
          const sr = sdv ? sdv.a.byCode.get(a.id) : null, lr = sr && spRc ? spRc.get(a.id) : null;
          if (sr) {
            const spOpt = { unit: spU, drag: sdv && sdv.run ? sdv.run.drag : spDrag && spDrag.map, pending: !!(spDrag && spDrag.pending) || (!!sdv && !!sdv.run && !sdv.run.drag), rc: spRc, delayText: '' };
            return spiderCell('tf', sr, spOpt).text;
          }
          const mr = md ? md.a.byCode.get(a.id) : null;
          if (mr && (gs.floatKind === 'tf' || gs.floatKind === 'ff')) return minuteFloatText(gs.floatKind, md, mr);
          const tfv = bl.TF[a.id], aCal = p.calendars && (p.calendars[a.cal || p.defaultCal] || p.calendars[p.defaultCal]);
          const flv = layersOn ? floatOf(gs.floatKind, a.id, bl, ffMap, aCal) : undefined;
          return flv === undefined ? (tfv === undefined ? '—' : tfv + unit) : flv + unit;
        }
        if (k === 'chg') {
          if (chgBase && chgBase.byId && chgBase.byId[a.id]) {
            const b = chgBase.byId[a.id], Sv = dd.S[a.id], Fv = dd.F[a.id];
            const dDur = a.dur - (b.dur ?? a.dur), dS = (Sv != null && b.S != null) ? Sv - b.S : 0, dF = (Fv != null && b.F != null) ? Fv - b.F : 0;
            if (dDur || dS || dF) return fmtChg(dS) || fmtChg(dDur) || fmtChg(dF) || '—';
          }
          return '—';
        }
        if (p6v && (k === 'p6s' || k === 'p6f' || k === 'p6d')) {
          const p6r = p6v.row(a.id, this.p6EngineOf(a.id, dd, md));
          if (!p6r) return k === 'p6d' ? '' : '—';
          return k === 'p6s' ? p6r.start : k === 'p6f' ? p6r.finish : (p6r.df.differs || !p6r.ds.differs ? p6r.df.text : tr('ws.p6d.delta_s', { d: p6r.ds.text }));
        }
        const spC = spColBy.get(k);
        if (spC) {
          if (fldBy.has(spC.k)) return String(fld.text(fldBy.get(spC.k), a) ?? '');
          if (ASG_COL_DEFS[spC.k]) {
            if (spC.k === 'unit' || spC.k === 'vol') { const av = asgVolume(p, a.id); return spC.k === 'unit' ? (av.unit || '') : (av.vol == null ? '' : fmtAmount(av.vol, getLocale())); }
            const t = spC.k === 'exp' ? asgOfId(a.id) : [], e = spC.k === 'exp' && spExp ? spExp.get(a.id) : null;
            return e > 0 ? fmtAmount(e, getLocale()) : t.length ? fmtAmount(asgExpenses(t), getLocale()) : '';
          }
          if (spC.k === 'why') return reasonText(whyMap && whyMap.get(a.id), (d) => this.fmtDate(d)) || '—';
          if (spC.k === 'msgs') return String(xMsg.get(a.id) || '');
          if (spC.k === 'mgr') return xMgr.get(a.id) || '';
          if (spC.k === 'elm') return String(xElm.get(a.id) || '');
          const sr = sdv ? sdv.a.byCode.get(a.id) : null, lr = sr && spRc ? spRc.get(a.id) : null, dsr = dgOk ? dgv.a.byCode.get(a.id) : null;
          if (spC.k === 'sig') {
            const sigVal = !sigDef ? null : sigDef.field === 'tf' ? (sr ? sr.tfD : dsr ? dsr.tfD : bl.TF[a.id]) : sigDef.field === 'ff' ? (ffMap ? ffMap[a.id] : null) : sigDef.field === 'dur' ? a.dur : sigDef.field === 'pct' ? progressPct(a, gs.progressField, { bac: hasBac ? 1 : 0 }) : sigDef.field === 'user' ? (a.sig == null ? null : a.sig) : null;
            const sigMark = sigDef && sigVal != null ? markerOf(sigDef, sigVal) : null;
            return sigMark ? sigMark.glyph + ' ' + sigMark.code : '—';
          }
          if (sr) return spiderCell(spC.k, sr, { unit: spU, drag: sdv && sdv.run ? sdv.run.drag : spDrag && spDrag.map, pending: !!(spDrag && spDrag.pending) || (!!sdv && !!sdv.run && !sdv.run.drag), rc: spRc, delayText: spC.k === 'dly' ? (lr ? this.spiderDelayText(lr) : sr.delayReason ? sr.delayReason.text : '') : '' }).text;
          if (dsr) return spiderCell(spC.k, dsr, { unit: spU, drag: dgDrag && dgDrag.map, pending: !!(dgDrag && dgDrag.pending) }).text;
          return '—';
        }
        return undefined;
      };
      const mkOnlyRow = (o) => ({
        key: 'only_' + o.id, aid: null, isAct: true, isGroup: false, h: rowH, id: o.id, name: o.name + ' · ' + T('cmpOnly'), dur: '', sd: this.fmtDate(o.S), fd: this.fmtDate(Math.max(o.S, o.F - 1)), code: '', codeTitle: '', change: '—', changeColor: 'var(--muted)', nameColor: '#6B6B6B', tf: '—', tfColor: '#6B6B6B', idColor: '#6B6B6B', fs: fsN, tblBg: '#F7F7F7', chartBg: 'transparent',
        onClick: () => {}, tip: o.id + ' — ' + o.name + ' · ' + T('cmpOnly'), crashed: '', pct: 0, pctFillStyle: 'display:none;',
        barStyle: 'position:absolute; left:' + (o.S * ppd).toFixed(1) + 'px; top:' + yPad + 'px; width:' + Math.max(2, (o.F - o.S) * ppd).toFixed(1) + 'px; height:' + barH + 'px; border:1px dashed #6B6B6B; box-sizing:border-box; border-radius:2px; background:rgba(194,182,149,.35); z-index:2;',
        msStyle: 'display:none;', ghostStyle: 'display:none;', floatStyle: 'display:none;', alapStyle: 'display:none;', flexStyle: 'display:none;', gaps: [], marks: [], lbl: '', lblStyle: 'display:none;',
      });
      // ---- rows: filters (SPG-24), structure (SPG-25), hierarchy levels (SPG-22/23) ----
      const { all: gtActs0, kept: gtKept, selSet } = rowsInView();
      let gtActs = gtKept;
      let openSets = null;
      if (gs.openFilter !== 'none' && gs.openFilter !== 'normal' && bl && bl.ok !== false) openSets = openEndSets(p, bl);
      const indentTo = (n) => (gs.groupIndent ? n - gs.groupNoIndent.filter(l => l <= n).length : 0); // P6 Indent per WBS level: levels in groupNoIndent add no step
      // the Spider dates the activity rows show (levelled when a run is on screen) and the working time with an activity executing (spiderSummary, as the project row)
      const spGroup = (acts) => {
        const ids = acts.map(a => a.id).filter(id => sdv.a.byCode.has(id)), rows = ids.map(id => sdv.a.byCode.get(id));
        if (!rows.length) return null;
        const at = (id, k) => { const l = spRc && spRc.get(id); return l ? l[k === 'ES' ? 'S' : 'F'] : sdv.a.byCode.get(id)[k]; };
        const base = sdv.run ? { ES: sdv.run.res.S, EF: sdv.run.res.F, LS: [], LF: [] } : sdv.a.res;
        const sum = spiderSummary(sdv.a.net, base, rows.map(r => r.i));
        return { dur: fmtFloatValue(sum ? (spU === 'd' ? sum.durPlanD : sum.durPlanH) : 0, spU), sd: spFmt.date(Math.min(...ids.map(id => at(id, 'ES')))), fd: spFmt.date(Math.max(...ids.map(id => at(id, 'EF')))) };
      };
      const groupRowFor = (node, isCol, showRow) => {
        let minS = Infinity, maxF = -Infinity, placedN = 0, gdur = 0;
        for (const a of node.all) { const Sv = dd.S[a.id]; if (Sv === undefined) continue; placedN++; if (Sv < minS) minS = Sv; if (dd.F[a.id] > maxF) maxF = dd.F[a.id]; }
        const placed = placedN > 0;
        if (placed) { if (isConG) { for (const t of calG.workList) { if (t >= maxF) break; if (t >= minS) gdur++; } } else gdur = maxF - minS; }
        const gx = placed ? minS * ppd : 0, gw2 = placed ? Math.max(2, (maxF - minS) * ppd) : 0;
        const segs = isCol ? groupSegments(gs.groupInsight, node.all, { crit: geom.crit, S: dd.S, F: dd.F, ppd, groupOf: a => groupKeyOf(gs.structure, a, blockOf), childColor: (g) => colorOf(rule || { field: 'wbs', kind: 'value', values: {} }, g, resColors) || pal.group }) : [];
        const geo = { bar: placed && gs.showGroupBars && gs.groupTotals ? { x: gx, w: gw2, color: barCol('summary', pal.group) } : null, segs, barTop: 10, barH: 6 };
        const spg = sdv && placed ? spGroup(node.all) : null; // B4: a WBS row of the Spider view in the activity rows' date look and duration unit
        const grow = {
          key: 'g_' + node.key, isGroup: true, isAct: false, h: Math.round(26 * denseK), lvl: indentTo(node.level - 1), gKey: node.key, gOpen: !isCol, showRow, geo, tint: gs.groupTint, band: bandColor(node.level, gs),
          gName: (isCol ? '▸ ' : '▾ ') + bandLabel(p, node.key, gs), gCount: isCol ? tr('ws.gt.g_hidden', { n: node.all.length }) : tr('ws.gt.g_activities', { n: node.all.length }),
          dur: !gs.groupTotals ? '' : spg ? spg.dur : placed ? gdur + unit : '—', sd: !gs.groupTotals ? '' : spg ? spg.sd : placed ? this.fmtDate(minS) : '—', fd: !gs.groupTotals ? '' : spg ? spg.fd : placed ? this.fmtDate(spanDays(node.all, dd.S, dd.F).finish) : '—',
          change: '—', changeColor: null, spCells: [],
          onClick: (e) => {
            const g = this.state.gantt || {};
            const collapsed = e && e.shiftKey && gs.structure === 'wbs' ? this.gtExpandOne(g.collapsed || {}, node.key, this._gtKeys || []) : { ...(g.collapsed || {}), [node.key]: !isCol };
            this.setState(bandClickPatch({ gantt: { ...g, selGroup: node.key, expandLevel: null, collapsed } }));
          },
          gBarStyle: placed && gs.showGroupBars && gs.groupTotals ? 'position:absolute; left:' + gx.toFixed(1) + 'px; top:10px; width:' + gw2.toFixed(1) + 'px; height:6px; border-radius:1px; background:' + barCol('summary', pal.group) + '; z-index:2; transition:left .3s cubic-bezier(.4,0,.2,1), width .3s cubic-bezier(.4,0,.2,1);' : 'display:none;',
          gSegs: segs.map((sg, i) => ({ key: 'sg' + i, style: 'position:absolute; left:' + sg.x.toFixed(1) + 'px; top:8px; width:' + sg.w.toFixed(1) + 'px; height:10px; border-radius:1px; background:' + sg.color + '; z-index:3; opacity:.95; pointer-events:none;' })),
        };
        if (layOn) grow.layCells = rollCells(p, node.all, layDefs, { name: grow.gName, sd: grow.sd, fd: grow.fd, dur: grow.dur });
        return grow;
      };
      let gtRows = [];
      const actRow = lazy ? (a, lvl = 0) => ({ key: a.id, aid: a.id, isAct: true, isGroup: false, h: rowH, lvl, name: a.name, a }) : mkActRow;
      let groupOfAct = new Map(); // id -> the collapsed group node that hides it
      // a header click orders the table by that column (a flat list, the WBS groups stay out of the way; a second click reverses, a third clears)
      const spSortOpt = { unit: spU, drag: sdv && sdv.run ? sdv.run.drag : spDrag && spDrag.map, rc: spRc };
      const sortVal = (a) => {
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
      if (view === 'act' && gs.sortKey && !useWbs) {
        const byId = new Map(gtActs.map(a => [a.id, a]));
        this._gtKeys = [];
        gtRows = sortCodes(gtActs.map(a => a.id), id => sortVal(byId.get(id)), gs.sortDir).map(id => actRow(byId.get(id)));
      } else if (view === 'act') {
        const build = () => {
        if (useWbs) {
          // group tree (Group and sort, analysis/gantt/groupSort.js): WBS paths nest by ' / ', the other structures are one level; the header sort orders each band
          const sortIn = gs.sortKey ? (l) => { const m = new Map(l.map(a => [a.id, a])); return sortCodes(l.map(a => a.id), id => sortVal(m.get(id)), gs.sortDir).map(id => m.get(id)); } : null;
          const { nodes, order } = bandTree(p, gtActs, gs, a => groupKeyOf(gs.structure, a, blockOf), sortIn);
          this._gtKeys = order;
          const emit = (key) => {
            const n = nodes.get(key), user = collapsed[key];
            const gv = groupVisibility(n.level, gs, user);
            if (gv.hidden) return;
            const kids = order.filter(k => nodes.get(k).parent === key);
            if (gv.showRow) gtRows.push(groupRowFor(n, gv.collapsed, true));
            if (gv.collapsed) { for (const a of n.all) groupOfAct.set(a.id, n); return; }
            if (gs.summariesOnly) for (const a of n.own) groupOfAct.set(a.id, n); else for (const a of n.own) gtRows.push(actRow(a, Math.max(1, indentTo(n.level))));
            for (const k of kids) emit(k);
          };
          for (const k of order) if (!nodes.get(k).parent) emit(k);
        } else { this._gtKeys = []; gtRows = gtActs.map(a => actRow(a)); }
        if (revCmp && gs.showOnlyInCompared && gs.showCompared) for (const o of revCmp.only) gtRows.push(mkOnlyRow(o));
        return { rows: gtRows, keys: this._gtKeys, hid: groupOfAct };
        };
        // IMP-007: at lazy size the row list (stubs and group rows) survives a render that changes none of its inputs (a selection, a toast)
        const m = lazy ? this.memo('gtRowList', [p, gtActs, dd.S, dd.F, gt, ppd, unit, rowH, denseK, geom.crit, revCmp, pal.group, this.fmtDate(0), getLocale()], build) : build();
        gtRows = m.rows; this._gtKeys = m.keys; groupOfAct = m.hid;
      }
      // F07: assignment rows under the activities (one row per resource assignment, units on the bar), for every activity or the ones opened with the chevron
      const asgH = Math.max(15, Math.round(rowH * 0.7));
      const asgOf = (r, a) => {
        if (asgNew) { // the tree of asgTree.js: + / - on the activity, the rows come from asgNewRows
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
      // one row per crew, skill pool, member and resource of an opened activity: Name, Unit, Duration, Start, Finish, Expenses of its own and its usage bar; a click selects the activity
      const asgNewRows = (r, a) => {
        const act = r.a ? mkActRow(r.a, r.lvl) : r, S0 = dd.S[a.id], F0 = dd.F[a.id], bTop = yPad, own = !(sdv && sdv.run); // a levelled Spider plan moved the activity: the bars follow it
        return asgOfId(a.id).map(q => {
          const filed = own && q.start != null && q.fin != null, bs = filed ? Math.max(0, Math.floor((q.start - day0) / DAY)) : S0, bf = filed ? Math.max(bs + 1, Math.floor((q.fin - 1 - day0) / DAY) + 1) : F0;
          const nm = sdv || q.code === q.name ? q.name : q.code + ' · ' + q.name; // a day-grid project has no resource names column: the code goes with the name
          const bx = bs * ppd, bw = Math.max(2, (bf - bs) * ppd), color = q.color || (q.kind === 'res' && resColors[q.code]) || '#6B6B6B';
          const sd = filed ? (spFmt ? spFmt.date(q.start) : this.fmtDate(bs)) : act.sd, fd = filed ? (spFmt ? spFmt.date(q.fin) : this.fmtDate(Math.max(bs, bf - 1))) : act.fd;
          const spCells = spCols.map(c => (fldBy.has(c.k) ? { text: fld.text(fldBy.get(c.k), a, q), color: '#404040' } : { text: c.k === 'unit' ? q.unit : c.k === 'exp' ? fmtAmount(q.cost, getLocale()) : c.k === 'prod' && q.prod != null ? fmtAmount(q.prod, getLocale()) : '', color: '#404040' }));
          return { key: 'asg_' + q.key, isAsg: true, asgNew: true, isAct: false, isGroup: false, aid: null, parentId: a.id, h: rowH, lvl: (r.lvl || 0) + q.lvl, ind: q.lvl, id: q.code, name: nm, label: nm, kind: q.kind, tint: q.tint, color, fs: fsN, dur: q.kind === 'res' ? act.dur : '', sd, fd, spCells, onMenu: (e) => this.gtAsgMenu(e, a.id, q),
            tip: tr('ws.gt.asg_tip', { act: a.id + ' ' + a.name, kind: tr('ws.gt.asg_kind_' + q.kind), name: q.name, n: q.number, s: sd, f: fd, x: fmtAmount(q.cost, getLocale()) }),
            onClick: () => this.setState(s => (s.selection === a.id ? null : { selection: a.id })),
            geo: { bar: { x: bx, w: bw, color }, barTop: bTop, barH },
            barStyle: 'position:absolute; left:' + bx.toFixed(1) + 'px; top:' + bTop + 'px; width:' + bw.toFixed(1) + 'px; height:' + barH + 'px; border-radius:2px; background:' + color + '; opacity:.85; z-index:2;' };
        });
      };
      const rowOf = (r) => { if (!r.a) return r; const f = mkActRow(r.a, r.lvl); asgOf(f, r.a); return f; };
      if (view === 'act' && gtRows.length && !(lazy && !gs.asgRows && !Object.keys(gs.asgOpen || {}).length)) { // stubs with no assignment rows open: nothing to add
        const byId = lazy ? null : new Map(p.activities.map(a => [a.id, a])), out = [];
        for (const r of gtRows) {
          out.push(r);
          if (!(r.isAct && r.aid)) continue;
          const a = r.a || byId.get(r.aid);
          if (r.a && !(asgNew ? isAsgOpen(gs, a.id) : gs.asgRows || (gs.asgOpen || {})[a.id])) continue; // a stub gets its assignment flags when it is drawn
          const list = asgOf(r, a);
          if (!r.asgOpen || dd.S[a.id] === undefined) continue;
          if (asgNew) { out.push(...asgNewRows(r, a)); continue; }
          if (a.dur <= 0) continue;
          out.push(...legacyAsgRows({ list, a, r, asgH, ppd, fmtDate: (d) => this.fmtDate(d) }));
        }
        gtRows = out;
      }
      // F59 / F68 material rows: one row per material under the activity bar (Ctrl+M, gantt.showMaterials) and the Material Gantt mode (gt.view 'mat').
      // Numbers are logic/materials.js on the schedule drawn here; the balance summary rows flag a material that goes negative. Display only.
      let matStatus = '', matNote = null, matNeg = false; // G-01: matNote = the Materials-mode pill + helper line (activities that use material of all activities)
      if (view === 'act' && gtRows.length && ((gs.showMaterials && !matBad) || matMode)) {
        const mm = ganttMaterials(p.ext && p.ext.F59, matCtx(p, dd, new Date(day0).toISOString().slice(0, 10)));
        const mr = materialActRows({ rows: gtRows, mm, matMode, dd, ppd, asgH, fmtDate: (d) => this.fmtDate(d) });
        matNote = mr.matNote; matStatus = mr.status; matNeg = mm.summary.some(sm => sm.negative); // G-01: a material that goes negative is drawn red, the legend says so
        if (matMode || mm.byAct.size) gtRows = mr.rows;
      }
      const yMid = new Map(); let rowsH = 0; const rowTop = new Map(), grpRow = new Map(), needY = !lazy || gtLinksOn || gs.annotations.length;
      for (const r of gtRows) {
        if (needY && r.isAct && r.aid) { yMid.set(r.aid, rowsH + yPad + barH / 2); rowTop.set(r.aid, rowsH); }
        if (r.isGroup) { r.top = rowsH; grpRow.set(r.gKey, r); }
        rowsH += r.h;
      }
      // a member of a collapsed group attaches to the group's summary bar (SPG-15)
      const linkEnd = (id) => {
        if (yMid.has(id) && dd.S[id] !== undefined) return { S: dd.S[id] * ppd, F: dd.F[id] * ppd, y: yMid.get(id), g: null };
        const n = groupOfAct.get(id); if (!n || !gs.linksCollapsed) return null;
        const gr = grpRow.get(n.key); if (!gr || !gr.geo || !gr.geo.bar) return null;
        return { S: gr.geo.bar.x, F: gr.geo.bar.x + gr.geo.bar.w, y: gr.top + 13, g: n.key };
      };
      const gtLinks = [];
      const drv = gs.drivingBold && layersOn ? this.memo('gtDrv', [p, bl], () => drivingLinkSet(p, bl)) : null;
      const lpath = gs.longestPath && layersOn ? this.memo('gtLp', [p, bl], () => longestPathLinks(p, bl)) : null;
      const ties = has.ties; // GNT-020
      const lfSet = view === 'act' && layersOn && (gs.linkDrivingOnly || (gs.linkBeam && st.selection)) ? linkFilter(p, bl, { beamOf: gs.linkBeam ? st.selection : null, drivingOnly: gs.linkDrivingOnly }) : null;
      if (gtLinksOn && view === 'act') {
        const seen = new Set();
        for (const a of p.activities) {
          const b2 = linkEnd(a.id); if (!b2) continue;
          for (const pr of a.preds) {
            const b1 = linkEnd(pr.id); if (!b1) continue;
            if (b1.g && b1.g === b2.g) continue;
            const ty = pr.type || 'FS';
            if (b1.g || b2.g) { const key = (b1.g || pr.id) + '>' + (b2.g || a.id) + ':' + ty; if (seen.has(key)) continue; seen.add(key); }
            const lagPx = gs.shiftLags && pr.lag ? pr.lag * ppd : 0;
            const dPath = linkPath(gs.linkStyle, ty, { S: b1.S, F: b1.F, y: b1.y }, { S: b2.S, F: b2.F, y: b2.y }, { rowH, barH, shift: lagPx });
            const isCl = geom.crit.has(a.id) && geom.crit.has(pr.id);
            const lk = pr.id + '>' + a.id;
            if (lfSet && !lfSet.has(lk)) continue; // F07 link filter
            const isDrv = !!(drv && drv.has(lk)), isLp = !!(lpath && lpath.links.has(lk));
            gtLinks.push({ key: pr.id + '>' + a.id + ':' + ty + (b1.g || b2.g ? ':g' : ''), d: dPath, ...ganttLinkPaint(pr, { critical: isCl, longest: isLp, driving: isDrv }), mk: isCl ? 'url(#garrR)' : 'url(#garrG)', ...(ties && ties.has(lk) ? TIE_LINK : null), soft: !!pr.soft });
          }
        }
        if ((gs.resDeps || (sdv && sdv.run)) && this.leveled) {
          const deps = sdv && sdv.run ? sdv.run.links.map(l => ({ from: l.pred, to: l.succ })) : resourceDependencies(p, this.leveled); // Spider's generated finish-to-start resource dependencies
          for (const rd of deps) {
            const b1 = linkEnd(rd.from), b2 = linkEnd(rd.to); if (!b1 || !b2) continue;
            gtLinks.push({ key: 'rd:' + rd.from + '>' + rd.to, d: linkPath('spider', 'FS', { S: b1.S, F: b1.F, y: b1.y }, { S: b2.S, F: b2.F, y: b2.y }, { rowH, barH }), stroke: geom.crit.has(rd.from) && geom.crit.has(rd.to) ? '#C2410C' : '#7D5BA6', op: 0.9, w: geom.crit.has(rd.from) && geom.crit.has(rd.to) ? 2.2 : 1.4, dash: true, mk: 'url(#garrG)' });
          }
        }
      }
      // ---- resource gantt (Spider-style): department roll-ups, one block per resource, assignments stacked into lanes, histogram strip ----
      const mgr = matx ? materialGanttRows(this, { p, gs, st, ppd, ctx: matCtx(p, dd, new Date(day0).toISOString().slice(0, 10)) }) : null; // analysis/gantt/materialRows.js
      const gtResRows = mgr ? mgr.rows : view === 'res' ? resourceGanttRows(this, { p, dd, gs, geom, st, ppd, win, day0, isConG, calG }) : []; // analysis/gantt/resourceRows.js
      if (mgr) matNote = { pill: tr('ws.gt.mat_pill', { n: mgr.nActs, m: mgr.nAll }), help: tr('ws.gt.mat_help_x') };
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
      const chipG = (on) => S({ fontSize: '11px', fontWeight: 600, padding: '4px 10px', borderRadius: '5px', border: 'none', cursor: 'pointer', background: on ? 'var(--text)' : 'transparent', color: on ? 'var(--surface)' : 'var(--muted)' });
      // ---- diagram strip under the Activity Gantt (SPG-28/29) ----
      const gtPanels = [];
      const fqn = (x) => (x == null ? '—' : Math.round(x).toLocaleString(getLocale())), f2 = (x) => x.toLocaleString(getLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const spT = (m, rest) => { const r = p.spiderSource ? spiderTrendPanel(p, m, day0) : null; return r && r.series ? r : rest(); }; // Spider's own trend rows when the file has them
      const acwpReadout = (r) => ({ nums: ['ACWP ' + fqn(r.ac), 'BCWP ' + fqn(r.ev), 'BCWS ' + fqn(r.pv)].join(' · '), cv: r.cv == null ? '' : tr('ws.gt.acwp_cv', { cv: (r.cv > 0 ? '+' : '') + fqn(r.cv), cpi: r.cpi == null ? '—' : r.cpi.toFixed(2) }), over: r.over ? tr('ws.gt.acwp_over', { date: this.fmtDate(r.dd) }) : '' }); // G-04: the readout at the data date; over budget is text, not only colour
      const paneKeys = matMode && gs.diagrams !== false && matCount ? ['material'] : gs.panels; // G-01: Materials mode shows its own lower pane, the material balance (the layout's panes come back on leaving the mode)
      if (view === 'act' && paneKeys.length) {
        const startIso = new Date(day0).toISOString().slice(0, 10);
        const dataP = this.gtCostPlan(p, bl);
        const evaOf = (ac) => evaPane(p, bl, dataP, { startIso, day0, spider: dd, ac }); // workspace/logic/ganttPanes.js: the one EVA composition (the dashboard query uses it too)
        const overModel = () => this.memoCpm('gtOver', [p, bl, this.leveled], () => overModelOf(this, p)); // Resource overloads indicator, built only when the pane is on
        const panelDefs = { cost: () => costPanel(p, bl, dataP, false), scurve: () => costPanel(p, bl, dataP, true), eva: () => evaOf(true),
          acwp: () => acwpPanel(p, startIso, evaOf(false), { ac: evaColor('acwp', '#C2410C'), ev: evaColor('ev', '#2F6B4F'), pv: evaColor('pv', '#A3A3A3') }, p.spiderSource && p.spiderSource.project && +p.spiderSource.project.CurTime ? (+p.spiderSource.project.CurTime * 1000 - day0) / 86400000 : null), // G-04: the actual cost pane (a Spider file's data date = its CurTime)
          workload: () => workloadPanel(p, dd.usage, win, gs.panelRes, gs.histMode, gs.histCentre), overload: () => ({ note: '', overModel: overModel() }), trend: () => trendPanel(this._gtTrend || []), trendscen: () => spT('3 scenarios', () => scenarioTrendPanel(p)), trendprob: () => probTrendPanel(p), trendmc: () => spT('monte carlo', () => mcTrendPanel(p)),
          material: () => materialPanel(p, matCtx(p, bl, startIso), gs.panelMat, Math.max(1, Math.ceil(bl.makespan))),
          userfield: () => userFieldPanel(p, bl, computeTable(p, { cpm: bl, day0 }).values, gs.panelField),
          cashflow: () => cashFlowPanel(p, bl, dataP, startIso) };
        const descCtx = { priced: dataP, startIso, day0, usage: dd.usage, win, revisions: this._gtTrend || [] }; // DSH step 3: a { desc } pane is the dashboard query on the Gantt timescale
        for (const pe of paneKeys) {
          const key = paneKey(pe), desc = typeof pe === 'string' ? null : pe.desc;
          const h = (gs.panelHs || {})[key] || (desc && desc.options.height) || PANE_H[key] || gs.panelH, res = desc ? descPaneResult(p, bl, desc, descCtx) : (panelDefs[key] || (() => ({ note: '' })))();
          const col = (gs.panelColors || {})[key];
          const all = (res.series || []).flatMap(s => s.pts.map(q => q.v));
          const shp = desc ? paneShapes(desc.form, res.series || [], res.indexed ? Math.max(ppd, 20) : ppd, h, paneRange(res, all)) : null; // DSH (D05): a description pane draws by its form
          const [vmin, vmax] = shp ? shp.range : paneRange(res, all); // from 0 up (cash and stock may go below); a Spider trend pane is fitted to its data
          const paths = (res.series || []).map((s, i) => (s.point
            ? { key: key + i, dot: { x: s.pts[0].t * ppd, y: h - 6 - ((s.pts[0].v - vmin) / (vmax - vmin)) * (h - 12) }, color: col || s.color, name: s.name }
            : { key: key + i, d: seriesPath(s.pts, res.indexed ? Math.max(ppd, 20) : ppd, h, vmax, vmin), color: i === 0 && col ? col : s.color, name: s.name, dash: s.dash, bar: !!shp && shp.barred.has(i) }));
          const noteTxt = res.note === 'cost not set up (F42)' ? T('pnote.cost') : res.note === 'no resources' ? T('pnote.res') : res.note === 'needs at least two stored revisions' ? T('pnote.trend') : res.note === 'no scenarios' ? tr('ws.f07.pnote_scen') : res.note === 'no success probability' ? tr('ws.f07.pnote_prob') : res.note === 'no monte carlo' ? tr('ws.f07.pnote_mc') : res.note === 'no materials' ? tr('ws.f07.pnote_material') : res.note === 'no numeric user field' ? tr('ws.f07.pnote_userfield') : res.note === 'no funding' ? tr('ws.f07.pnote_cashflow') : res.note === 'no actual cost' ? tr('ws.f07.pnote_acwp') : (res.note || '');
          const LEG = { PV: 'BCWS', EV: 'BCWP', AC: 'ACWP' };
          const axis0 = res.fit ? niceAxis(vmin, vmax, h) : paneAxis(vmax, h, vmin), axis = SPIDER_SET.includes(key) ? axis0.map(t => ({ ...t, label: f2(t.v) })) : axis0, na = NOTE_ACTION[res.note];
          // the days the workload is over the capacity: a red band across the pane (the resource view draws the same on its rows)
          const title = desc ? desc.title || desc.id : p.spiderSource && SPIDER_SET.includes(key) ? tr('ws.panes.t_' + key) : ['trendscen', 'trendprob', 'trendmc', 'material', 'userfield', 'cashflow', 'acwp'].includes(key) ? tr('ws.f07.pane_' + key) : key === 'overload' ? tr('ws.wc.ov_pane') : T('pn.' + key);
          const overBands = key === 'workload' && gs.highlightOver && res.cap != null && res.series ? res.series[0].pts.filter(q => q.v > res.cap).map(q => ({ key: 'pob' + q.t, x: +(q.t * ppd).toFixed(1), w: Math.max(1, ppd) })) : [];
          gtPanels.push({ ...acwpExtra(key, res, h, vmin, vmax, ppd), key, legend: (res.series || []).map((q, i) => ({ name: LEG[q.name] || q.name, color: i === 0 && col ? col : q.color, dash: q.dash, end: SPIDER_SET.includes(key) && q.pts.length ? f2(q.pts[q.pts.length - 1].v) : '' })), axis, vmax, onClose: () => this.gtPaneEdit(!!p.spiderSource, 'toggle', key), onMove: (d) => this.gtPaneEdit(!!p.spiderSource, 'move', { key, d }), onPlace: () => this.gtPlacePanes([pe], [title]), title: title + (res.spi != null ? ' · SPI ' + res.spi : '') + (res.cap ? ' · cap ' + res.cap : ''), h, paths, note: noteTxt, readout: res.read ? acwpReadout(res.read) : null, onNote: na && typeof this.wsOpen === 'function' ? () => this.wsOpen(na[0]) : null, noteLabel: na && na[1] ? tr('ws.panes.' + na[1]) : null, overBands, ...(key === 'overload' ? { overBars: res.overModel ? barRects(res.overModel, ppd) : [], overNote: res.overModel && !res.overModel.windows.length ? tr('ws.wc.ov_none') : '', onOverMenu: (b) => typeof this.wsOpen === 'function' && this.wsOpen('F14', { tab: 'over', range: [b.from, b.to], view: this.leveled ? 'leveled' : 'unleveled' }) } : {}), capY: res.cap != null ? h - 6 - ((res.cap - vmin) / (vmax - vmin)) * (h - 12) : null, bars: shp ? shp.bars : null, band: shp && shp.band ? { d: shp.band, color: (res.series[0] || {}).color } : null });
        }
      }
      // ---- table header, columns and legend ----
      const floatHead = { tf: 'TF', ff: 'FF', tff: 'TF-F' }[gs.floatKind];
      const headCols = (view === 'act' && layOn ? layDefs.map(c => ({ k: c.key, sortKey: c.sortKey, label: tr(c.label), title: tr(c.label), w: c.w, just: c.just })) : view === 'act' ? [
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
      ]).map((c, i) => ({ ...c, key: 'hc' + i }));
      const swatchColor = (sw) => (/background:(#[0-9A-Fa-f]{6})/.exec(sw) || /border-top:[\d.]+px solid (#[0-9A-Fa-f]{6})/.exec(sw) || [])[1] || '#6B6B6B';
      const ruleLegend = rule ? legendOf(rule).map((l, i) => ({ key: 'rl' + i, label: l.label, swatch: 'width:10px; height:10px; border-radius:2px; background:' + l.color + '; display:inline-block;' })) : [];
      const actLegend = [
        ...(rule ? ruleLegend : [
          { key: 'a', label: tr('ws.gt.lg_activity'), swatch: 'width:10px; height:10px; border-radius:2px; background:' + barCol('normal', '#3F76A6') + '; display:inline-block;' },
          { key: 'c', label: tr('ws.gt.lg_critical'), swatch: 'width:10px; height:10px; border-radius:2px; background:' + barCol('critical', '#C2410C') + '; display:inline-block;' }]),
        ...(matMode ? [{ key: 'mu', label: tr('ws.gt.lg_material'), swatch: 'width:10px; height:10px; border-radius:2px; background:' + MAT_GREEN + '; display:inline-block;' }, ...(matNeg ? [{ key: 'mn', label: tr('ws.gt.lg_material_neg'), swatch: 'width:10px; height:10px; border-radius:2px; background:#C2410C; display:inline-block;' }] : [])] : []),
        ...(gs.showGroupBars && gtRows.some(r => r.isGroup) ? [{ key: 'ph', label: tr('ws.f07.lg_phase'), swatch: 'width:12px; height:6px; border-radius:1px; background:' + barCol('summary', pal.group) + '; display:inline-block;' }] : []),
        { key: 'rt', label: tr('ws.f07.lg_root'), swatch: 'width:12px; height:8px; border-radius:2px; background:' + pal.root + '; display:inline-block;' },
        ...(has.hammock ? [{ key: 'hm', label: tr('ws.f07.lg_hammock'), swatch: 'width:12px; height:8px; border-radius:2px; background:' + pal.hammock + '; display:inline-block;' }] : []),
        ...(gs.showMilestones && has.ms ? [{ key: 'ms', label: tr('ws.f07.lg_milestone'), swatch: 'width:8px; height:8px; transform:rotate(45deg); background:' + barCol('milestone', '#171717') + '; display:inline-block;' }] : []),
        ...(gs.showConstraints && has.cstr ? [{ key: 'nn', label: 'NET ▲ NLT ▼', swatch: 'width:12px; height:0; border-top:2px solid var(--warn-ink); display:inline-block;' }] : []),
        ...(gs.interruptions !== 'bar' && interruptionsAvailable(p).ok ? [ // G-02: the pieces of an interrupted activity (the mock's legend row)
          ...(gs.interruptions === 'detailed' ? [{ key: 'is', label: tr('ws.gt.lg_stage'), swatch: 'width:12px; height:8px; border-radius:2px; background:#3F76A6; display:inline-block;' },
            { key: 'il', label: tr('ws.gt.lg_lag'), swatch: 'width:12px; height:8px; border:1px dashed #3F76A6; background:repeating-linear-gradient(45deg, #3F76A6 0 1px, transparent 1px 3px); display:inline-block;' }] : []),
          ...(dd.kind === 'airl' ? [{ key: 'ipc', label: tr('ws.gt.lg_piece'), swatch: 'width:12px; height:8px; border-radius:2px; background:#C2410C; display:inline-block;' }] : []),
          { key: 'ip', label: tr('ws.gt.lg_pause'), swatch: 'width:12px; height:0; border-top:2px dotted #171717; display:inline-block;' }] : []),
        ...(gs.dataDateLine ? [{ key: 'dl', label: tr('ws.f07.lg_datadate'), swatch: 'width:0; height:10px; border-left:2px solid #C2410C; display:inline-block;' }] : []),
        ...(showBase && gs.showCompared && gs.compareKey === 'baseline' ? [{ key: 'g', label: tr('ws.rvux.cpm_dates'), swatch: 'width:12px; height:3px; border-radius:1px; background:' + barCol('baseline', '#C2B695') + '; display:inline-block;' }] : []),
        ...(revCmp ? [{ key: 'rc', label: tr('ws.gt.lg_revision'), swatch: 'width:12px; height:3px; border-radius:1px; background:' + barCol('baseline', '#C2B695') + '; display:inline-block;' }] : []),
        ...(layersOn && gs.showAlap ? [{ key: 'al', label: 'ALAP', swatch: 'width:10px; height:8px; border:1px dashed #6B6B6B; display:inline-block;' }] : []),
        ...(layersOn && gs.showFlex ? [{ key: 'fx', label: 'FLEX', swatch: 'width:12px; height:0; border-top:1px solid #7D5BA6; display:inline-block;' }] : []),
        ...(gtPanels.some(q => q.overBands.length) ? [{ key: 'ov', label: tr('ws.gt.lg_overload'), swatch: 'width:10px; height:10px; background:rgba(217,72,43,.25); display:inline-block;' }] : []),
        ...(!gs.twoTone && p.activities.some(a => (progressPct(a, gs.progressField, { bac: hasBac ? 1 : 0 }) || 0) > 0) ? [{ key: 'pg', label: tr('ws.f07.lg_progress'), swatch: 'width:12px; height:3px; background:#F2F2F2; border:1px solid #8F8F8F; display:inline-block;' }] : []),
        ...(gs.twoTone ? [{ key: 'tt', label: tr('ws.gt.lg_actual'), swatch: 'width:10px; height:10px; border-radius:2px; background:' + barCol('actual', '#9A9A92') + '; display:inline-block;' }] : []),
        ...(gs.drivingBold ? [{ key: 'dv', label: tr('ws.gt.lg_driving'), swatch: 'width:12px; height:0; border-top:2.5px solid #8F8F8F; display:inline-block;' }] : []),
        ...(gs.longestPath ? [{ key: 'lp', label: tr('ws.gt.lg_longest'), swatch: 'width:12px; height:0; border-top:2.5px solid #7D5BA6; display:inline-block;' }] : []),
        ...(chgBase ? [{ key: 'ch', label: tr('ws.gt.lg_change'), swatch: 'width:10px; height:10px; border-radius:2px; box-shadow:inset 0 0 0 1.5px var(--warn-ink); display:inline-block;' }] : []),
        ...(crash ? [{ key: 'cr', label: tr('ws.gt.lg_crashed', { n: Object.keys(crash.cuts).length }), swatch: 'width:10px; height:10px; border-radius:2px; outline:1.5px dashed #C2410C; outline-offset:1px; display:inline-block;' }] : []),
        ...(dlElapsed ? [{ key: 'd', label: tr('ws.gt.lg_deadline'), swatch: 'width:0; height:10px; border-left:2px dashed #B4451F; display:inline-block;' }] : []),
      ];
      // ---- data-date line (SPG-05) and notes (SPG-33) ----
      const ddl0 = gs.dataDateLine ? dataDateLine(p.dataDate | 0, ppd, (t) => this.fmtDate(t)) : null, ddl = gs.dataDateLine ? { ...ddl0, ...(ddl0 ? { label: tr('ws.gt.dd_label', { d: this.fmtDate(p.dataDate | 0) }) } : {}), color: lc.dataDate, dash: lc.dash } : null; // SPG-05: drawn whenever the layer is on (day 0 when no status)
      const gtMarkers = gs.showMarkers && p.ext && p.ext.F52 && p.ext.F52.markerTable ? markerShapes(p.ext.F52.markerTable, day0, 0, tierWin, ppd) : []; // markers from the Marker table (F52)
      const notes = placeAnnotations(gs.annotations, { dayOf: (iso) => (Date.parse(iso + 'T00:00:00Z') - day0) / DAY, ppd, rowTop });
      // ---- export model (SPG-31/32): whole range, table columns, scale, legend, data date, links, notes, strip ----
      const buildModel = () => {
        const cols = headCols.map(c => ({ label: c.label, w: c.w, just: c.just }));
        const rowsM = gtRows.filter(r => !(r.isGroup && r.showRow === false)).map(r => {
          r = rowOf(r);
          if (layOn) return { kind: r.isGroup ? 'group' : 'act', h: r.h, cells: r.layCells || [], ...(r.isGroup ? { bar: r.geo && r.geo.bar, segs: r.geo && r.geo.segs, barTop: 10, barH: 6 } : (rowGeo.get(r.aid) || {})) };
          const p6E = p6W ? ['', '', ''] : [], chgE = chgOn ? [''] : []; // FEAT-04: the P6 columns of the table, in the same place as on screen
          if (r.asgNew) return { kind: 'act', h: r.h, cells: ['', '    '.repeat(r.ind) + r.label, '', r.dur, r.sd, r.fd, '', ...r.spCells.map(c => c.text), ...p6E, ...chgE], ...r.geo };
          if (r.isAsg) return { kind: 'act', h: r.h, cells: ['', '    ' + r.label, '', '', '', '', '', ...spCols.map(() => ''), ...p6E, ...chgE], ...r.geo };
          if (r.isGroup) return { kind: 'group', h: r.h, cells: ['', r.gName + '  ' + r.gCount, '', r.dur, r.sd, r.fd, '', ...spCols.map(() => ''), ...p6E, ...chgE], bar: r.geo && r.geo.bar, segs: r.geo && r.geo.segs, barTop: 10, barH: 6 };
          const p6c = p6W ? (r.p6Cells || [{ text: '' }, { text: '' }, { text: '' }]) : [];
          return { kind: 'act', h: r.h, cells: [r.id, r.name, r.code, r.dur, r.sd, r.fd, r.tf, ...(r.spCells || []).map(c => c.text), ...p6c.map(c => c.text), ...(chgOn ? [r.change] : [])], cellColors: [null, null, null, null, null, null, null, ...(r.spCells || []).map((c, i) => (spCols[i] && spCols[i].k === 'sig' && c.num != null ? c.color : null)), ...p6c.map(c => (c.differs ? '#FBF1DF' : null)), ...chgE.map(() => null)], ...(rowGeo.get(r.aid) || {}) };
        });
        return { title: (p.name || 'Gantt') + ' — ' + this.fmtDate(0) + ' — ' + this.calcStamp(), cols, rows: rowsM, top: months, bottom: t2, bands, vlines: vlines.map(v => ({ x: v.x, color: v.color })),
          links: gtLinks.map(l => ({ d: l.d, stroke: l.stroke, width: l.w, dash: l.dash })), dd: ddl, deadline: dlElapsed ? { x: dlElapsed * ppd } : null,
          legend: actLegend.map(l => ({ label: l.label, color: swatchColor(l.swatch) })),
          annotations: notes, chartW, headH: 46, panels: gtPanels.map(pn => ({ title: pn.title, h: pn.h, note: pn.note, paths: pn.paths.filter(q => q.d && !q.bar).map(q => ({ d: q.d, color: q.color })), bars: pn.bars, band: pn.band })) };
      };
      const p6Item = view === 'act' && this.p6DatesHas && this.p6DatesHas() ? [{ key: 'p6', label: tr('ws.p6d.col_item'), title: tr('ws.p6d.toggle_t'), on: !!p6v, locked: false, onClick: () => this.p6DatesToggle() }] : []; // FEAT-04
      const fileBase = (p.name || 'gantt').replace(/[^\w.-]+/g, '_');
      const gtSumObj = {
        name: p.name, dur: sdv ? fmtFloatValue(spU === 'd' ? (sdv.run ? sdv.run.summary : sdv.a.project).durPlanD : (sdv.run ? sdv.run.summary : sdv.a.project).durPlanH, spU) : spanShown + unit,
        sd: sdv ? spFmt.date(sdv.run ? sdv.run.start : sdv.a.project.ES) : md && md.a.rows.length ? md.date(Math.min(...md.a.rows.map(r => r.ES))) : this.fmtDate(0), fd: finishText,
        layCells: layOn ? rollCells(p, p.activities, layDefs, { name: p.name, sd: sdv ? spFmt.date(sdv.run ? sdv.run.start : sdv.a.project.ES) : this.fmtDate(0), fd: finishText, dur: sdv ? '' : spanShown + unit }) : null,
        barStyle: 'position:absolute; left:0; top:11px; width:' + sumW.toFixed(1) + 'px; height:8px; background:' + pal.root + '; border-radius:2px; z-index:2; transition:width .3s;',
        lbl: finishText, lblStyle: 'position:absolute; left:' + (sumW + 8).toFixed(1) + 'px; top:0; line-height:30px; font-family:\'IBM Plex Mono\',monospace; font-size:9px; color:#636363; white-space:nowrap; z-index:3;',
      };
      gtv = {
        ganttVisible: true,
        gtMarkers, gtRows, gtRowOf: lazy ? rowOf : null, gtBarOf: (id) => { const s = dd.S[id], f = dd.F[id]; return s == null ? null : { x: s * ppd, w: Math.max(2, ((f != null ? f : s) - s) * ppd) }; }, gtMonths: months, gtT2: t2, gtVLines: vlines, gtBands: bands, gtLinks,
        gtActMode: view === 'act', gtResMode: view === 'res', gtTlMode: view === 'tl', gtResRows,
        gtTl, gtTlSel: st.selection, gtTlUnit: unit,
        // T-17-14 (UX-14 / QA-17): the treegrid keys select a row (never toggle it off) and open its properties without edit mode too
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
          const off = k === 'mat' && !on && (!!matLock || (!matCount && !matInvalid)); // unreadable rows keep the chip on: the click shows the red box that names the cause // G-01: stays visible, says why it is off (edition lock first, then no materials)
          return { key: k, label, on, off, lock: k === 'mat' && !on && !!matLock, reason: off ? (matLock ? matLock.tip : tr('ws.gt.mat_none')) : '', onClick: () => this.setState({ gantt: { ...gt, view: k } }), style: chipG(on) };
        }),
        gtMatInfo: matBad ? { kind: 'error', open: typeof this.wsOpen === 'function' ? () => this.wsOpen('F59') : null } : view === 'act' && !matMode && matLock ? { kind: 'locked' } : view === 'act' && !matMode && !matCount && !matInvalid ? { kind: 'empty', open: typeof this.wsOpen === 'function' ? () => this.wsOpen('F59') : null } : null, // G-01 states under the toolbar: invalid rows, edition lock, no materials
        gtIdW: eW.id, gtNameW: eW.name, gtCodeW: eW.code, gtSdW: eW.sd, gtFdW: eW.fd, gtDurW: eW.dur, gtTfW: eW.tf, gtSumNameW: eW.id + eW.name, gtGrpNameW: eW.id + eW.name, gtResNameW: eW.rname, gtChgW: eW.chg,
        gtCapW: eW.cap, gtPeakW: eW.peak, gtOverW: eW.over, gtUtilW: eW.util, gtQtyW: eW.qty, gtRdurW: eW.rdur, gtCostW: eW.cost,
        gtHasWbs: hasWbs && view === 'act',
        gtWbsToggle: () => this.setState({ gantt: { ...gt, wbs: !useWbs } }),
        gtGroupOpen: () => this.setState({ gtGroupDlg: true }),
        gtWbsLabel: tr(useWbs ? 'ws.gt.wbs_on' : 'ws.gt.wbs_off'), gtWbsOn: !!useWbs,
        gtWbsStyle: S({ fontSize: '11px', fontWeight: 600, padding: '4px 10px', borderRadius: '5px', border: '1px solid ' + (useWbs ? 'var(--text)' : 'var(--line-2)'), background: useWbs ? 'var(--text)' : 'transparent', color: useWbs ? 'var(--surface)' : 'var(--muted)', cursor: 'pointer' }),
        gtColDown: (k, w, e) => this.gtColDown(k, w, e),
        gtHeadCols: headCols,
        gtWhy: st.why && view === 'act' ? { model: this.whyModel(st.why.id, st.why.field), fmt: (d) => this.fmtDate(d), currency: p.currency || '', onField: (f) => this.whyField(f), onJump: (id) => this.whyOpen(id, st.why.field), onClose: () => this.whyClose(), onReports: () => this.whyGoReports(st.why.id), onForensics: () => this.whyGoForensics(), onWindow: typeof this.wsOpen === 'function' ? () => this.wsOpen('F53', { id: st.why.id, field: st.why.field }) : null } : null,
        gtWhyClick: gs.whyClick !== false && view === 'act', gtWhyOpen: (id, field) => this.whyOpen(id, field),
        gtAsg: view === 'act' ? { on: asgNew, has: !!(AA && AA.byAct.size), all: !!gs.asgRows } : null, // the Assignments switch and the expand / collapse all buttons
        gtAsgAll: (open) => this.setState(s => ({ gantt: { ...(s.gantt || {}), asgRows: !!open, asgOpen: {}, asgShut: {} } })),
        gtAsgShow: (on) => this.gtSet('asgShow', !!on),
        gtLayOn: layOn,
        gtSpActive: !!sdv || dgOk || dgLater, gtSpCols: spCols, gtSpW: spW, gtSpUnit: spU,
        gtP6Cols: p6W ? [{ key: 'p6s', w: p6W.s }, { key: 'p6f', w: p6W.f }, { key: 'p6d', w: p6W.d }] : null,
        gtP6Toggle: view === 'act' && this.p6DatesHas && this.p6DatesHas() ? { on: !!p6v, onClick: () => this.p6DatesToggle(), label: tr('ws.p6d.toggle'), title: tr('ws.p6d.toggle_t') } : null,
        gtIntr: view === 'act' ? (() => { const av = interruptionsAvailable(p), selA = st.selection && p.activities.find(x => x.id === st.selection), chk = selA && stageCheck(selA), g = chk && interruptGeometry(p, selA, dd, this.E, ppd), rows = chk && chk.ok ? stageRows(p, selA) : [];
          return { mode: gs.interruptions, off: !av.ok, reason: av.ok ? '' : tr('ws.gt.intr_' + av.reason) + (av.reason === 'none' ? ' ' + tr('ws.gt.intr_none_name', { name: p.name || '' }) : ''), why: av.reason, f69: tr('ws.gt.intr_f69'), loading: tr('ws.gt.intr_loading'), busy: !!st.gtIntrBusy, label: tr('ws.gt.intr_label'),
            chips: ['bar', 'pieces', 'detailed'].map(k => ({ key: k, label: tr('ws.gt.intr_' + k), on: gs.interruptions === k, onClick: () => this.gtIntrPick(k, p.activities.length) })),
            table: chk && (gs.interruptions === 'detailed' || (gs.interruptions === 'pieces' && !chk.ok)) ? { id: selA.id, title: tr('ws.gt.intr_tbl_title', { id: selA.id, name: selA.name }), note: tr('ws.gt.intr_tbl_note', { d: selA.dur }), bad: chk.ok ? '' : tr('ws.gt.intr_bad_banner', { id: selA.id, n: chk.n, sum: chk.sum }),
              head: ['stage', 'vol', 'work', 'lag', 'start', 'end'].map(k => tr('ws.gt.intr_col_' + k)), total: tr('ws.gt.intr_total'),
              rows: rows.map((r, i) => { const q = g && g.stages[i]; return { key: r.stage, cells: [r.stage, +r.pct.toFixed(2), r.workD.toFixed(2), r.lag.toFixed(1) + ' d', q ? this.fmtDate(q.s) : '', q ? this.fmtDate(Math.max(q.s, q.f - 1)) : ''] }; }),
              sum: rows.length ? [100, rows.reduce((t, r) => t + r.workD, 0).toFixed(2), rows.reduce((t, r) => t + r.lag, 0).toFixed(1) + ' d'] : null } : null }; })() : null,
        gtSpUnitChips: ['h', 'd'].map(k => ({ key: k, label: tr('spider.unit_' + k), title: tr('spider.unit_' + k + '_title'), onClick: () => this.gtSet('floatUnit', k), on: spU === k })),
        gtSpChooser: dgOk || dgLater ? {
          items: [...CHOOSABLE_COLS.filter(k => !LEVEL_ONLY_COLS.includes(k)).map(k => ({ key: k, label: tr(SPIDER_COLS[k].label), title: tr(SPIDER_COLS[k].title), on: gs.reserveCols.includes(k), locked: false, onClick: () => this.gtToggleIn('reserveCols', k) })), ...p6Item],
          dragCals: ['activity', 'project', '24h'].map(k => ({ key: k, label: tr('spider.dragcal_' + k), on: gs.dragCal === k, onClick: () => this.gtSet('dragCal', k) })),
          onReset: () => { this.gtSet('reserveCols', []); this.gtSet('floatUnit', 'h'); this.gtSet('dragCal', 'activity'); },
        } : sdv ? {
          items: [...CHOOSABLE_COLS.filter(k => !LEVEL_ONLY_COLS.includes(k) || sdv.run || k === 'dly').map(k => ({ key: k, label: tr(SPIDER_COLS[k].label), title: tr(SPIDER_COLS[k].title), on: sdv.run && LEVEL_ONLY_COLS.includes(k) ? true : gs.spiderCols.includes(k), locked: !!sdv.run && LEVEL_ONLY_COLS.includes(k), onClick: () => this.gtToggleIn('spiderCols', k) })), ...p6Item],
          dragCals: ['activity', 'project', '24h'].map(k => ({ key: k, label: tr('spider.dragcal_' + k), on: gs.dragCal === k, onClick: () => this.gtSet('dragCal', k) })),
          onReset: () => { this.gtSet('spiderCols', ['ff', 'drag', 'crit']); this.gtSet('floatUnit', 'h'); this.gtSet('dragCal', 'activity'); },
        } : null,
        gtSort: { key: gs.sortKey, dir: gs.sortDir, onSort: (k) => this.gtSortBy(k), onClear: () => this.gtSet('sortKey', null), label: gs.sortKey ? tr('spider.sorted_by', { col: (headCols.find(c => c.sortKey === gs.sortKey) || { label: gs.sortKey }).label, dir: tr('spider.dir_' + gs.sortDir) }) : '' },
        gtZoomChips: [['hour', T('z.hour')], ['day', T('z.day')], ['week', T('z.week')], ['month', T('z.month')], ['quarter', T('z.quarter')], ['year', T('z.year')], ['whole', T('z.whole')], ['fromDD', T('z.fromDD')]].map(([k, label]) => ({
          key: k, label, onClick: () => this.gtSetZoom(k), style: chipG(gs.ppd == null && gs.zoom === k),
        })),
        gtZoomKey: gs.ppd == null ? gs.zoom : null, // the one toolbar's timescale select (UX-01); null = a custom slider zoom
        gtPpdValue: +ppd.toFixed(2), gtPpdSlider: (val) => this.gtSet('ppd', val),
        // narrow host (rail + settings + agent open): under 240 px of chart beside a sticky table, the table scrolls with the chart so the scale and bars stay reachable
        gtStick: (st.gtViewW || 1000) >= (matx ? paneW + 240 : 240),
        gtSetViewW: (w) => {
          const hw = w > 0 ? w + paneW : paneW > 420 ? Math.round(paneW * 0.8) : 0;
          const dw = Math.abs((this.state.gtViewW || 0) - w) > 2;
          const dh = hw > 0 && Math.abs((this.state.gtHostW || 0) - hw) > 2;
          if (dw || dh) this.setState({ gtViewW: w, ...(hw > 0 ? { gtHostW: hw } : {}) });
        },
        gtScroll: gs.zoom === 'fromDD' ? { key: 'dd' + (p.dataDate | 0) + ':' + ppd.toFixed(2), x: (p.dataDate | 0) * ppd } : range.from > 0 ? { key: 'rg' + range.from + ':' + ppd.toFixed(2), x: range.from * ppd } : null,
        gtScaleMenu: gt.scaleMenu || null, gtScaleMenuOpen: (x, y) => this.setState(s => ({ gantt: { ...(s.gantt || {}), scaleMenu: { x, y } } })), gtScaleMenuClose: () => this.setState(s => ({ gantt: { ...(s.gantt || {}), scaleMenu: null } })),
        gtLegend: view === 'tl' ? [
          { key: 'a', label: gt.style === 'planlab' ? tr('ws.gt.lg_activity') : tr('ws.gt.lg_act_lane'), swatch: 'width:10px; height:10px; border-radius:2px; background:' + (gt.style === 'planlab' ? '#6D5DE7' : '#3F76A6') + '; display:inline-block;' },
          { key: 'c', label: tr('ws.gt.lg_critical'), swatch: 'width:10px; height:10px; border-radius:2px; background:' + (gt.style === 'planlab' ? '#E8636F' : '#C2410C') + '; display:inline-block;' },
          ...(showBase ? [{ key: 'g', label: tr('ws.gt.lg_ghost'), swatch: 'width:10px; height:10px; border-radius:2px; border:1px dashed #3F76A6; background:rgba(47,83,71,.14); display:inline-block;' }] : []),
          { key: 'm', label: tr('ws.gt.lg_finish'), swatch: 'width:12px; height:0; border-top:2px dashed #B4451F; display:inline-block;' },
        ] : view === 'act' ? actLegend : [
          ...(gs.resActs !== false ? [{ key: 'xa', label: tr('ws.gt.mc_act'), swatch: 'width:10px; height:10px; border-radius:2px; background:' + MG.actual + '; display:inline-block;' }, { key: 'xr', label: tr('ws.gt.mc_rem'), swatch: 'width:10px; height:10px; border-radius:2px; background:' + MG.remaining + '; display:inline-block;' }] : []),
          ...(matx ? [{ key: 'xt', label: tr('ws.gt.mc_tot'), swatch: 'width:10px; height:10px; border-radius:2px; background:' + MG.parent + '; display:inline-block;' }] : [{ key: 'as', label: tr('ws.gt.lg_asg'), swatch: 'width:10px; height:10px; border-radius:2px; background:#5C8A72; display:inline-block;' },
          { key: 'cr', label: tr('ws.gt.lg_critical'), swatch: 'width:10px; height:10px; border-radius:2px; background:#FFFFFF; box-shadow:inset 0 0 0 1.5px #C2410C; display:inline-block;' },
          { key: 'ov', label: tr('ws.gt.lg_overload'), swatch: 'width:10px; height:10px; border-radius:2px; background:#C2410C; display:inline-block;' },
          { key: 'cp', label: gs.histAvail ? 'availability' : 'capacity', swatch: 'width:12px; height:0; border-top:2px dashed #171717; display:inline-block;' },
        ])],
        gtTableW: paneW, gtColsW: tableW, gtTableX: tableX,
        gtTwo: two ? { l: paneL, r: paneR, lCols: leftCols, rCols: rightCols, xl: tableXL, setXL: (x) => { if (Math.round(x) !== tableXL) this.gtSet('tableXL', Math.round(x)); },
          onDownL: (e) => this.gtPaneDown('paneL', paneL, leftCols, e), onFitL: () => { if (!(this._gtEd && this._gtEd.autofitAll())) this.setState(s => ({ gantt: { ...(s.gantt || {}), paneL: null, tableXL: 0 } })); },
          onNudgeL: (dx) => { const w = Math.max(40, Math.round(paneL + dx)); this.setState(s => ({ gantt: { ...(s.gantt || {}), paneL: w >= leftCols ? null : w } })); } } : null, gtChartW: chartW, gtTotalW: paneW + chartW,
        gtSetTableX: (x) => { if (Math.round(x) !== tableX) this.gtSet('tableX', Math.round(x)); },
        gtRowH: rowH, gtLinksTop: headerH + sumH, gtLinksH: Math.max(10, rowsH),
        gtHasDl: !!dlElapsed, gtDlX: +((dlElapsed || 0) * ppd).toFixed(1), gtDlLabel: 'deadline wd' + (p.deadlineWd || ''),
        gtChanges: view === 'act' && !dd.crashed && !lazy ? this.gtChangeTrack({ p, dd, cpm: bl }) : null, gtReduced: this.gtReduced(), gtCollapseCmd: (cmd) => this.gtCollapseCmd(cmd),
        gtEdit: view === 'act' ? this.gtEditApi({ p, cpm: this.cpmForView() || bl, dd, ppd, fvs, gs, rows: gtRows, cols: headCols, lists: { sp: spCols, lay: layDefs }, expand: rowOf, colText: colTextOf, sum: gtSumObj }) : null,
        gtDateAt: (t) => this.fmtDate(Math.max(0, Math.floor(t))), gtShowCursor: gs.showCursor && view === 'act',
        gtMatNote: matNote,
        gtResX: (gt.view === 'res' || gt.view === 'mat') && !matBad ? this.gtResXModel({ matx, view, gs, rows: gtResRows, mats: mgr ? mgr.data.mats : null }) : null, // expandable resource / material rows: the switch, expand all, collapse all
        gtStatus: statusLine({ n: nAct, dataDate: p.dataDate > 0 ? this.fmtDate(p.dataDate) : '', linkBeam: gs.linkBeam ? (st.selection || '—') : null, drivingOnly: gs.linkDrivingOnly, counts: layersOn ? this.memoCpm('gtDcma', [p, bl], () => dcmaCounts(p, bl)) : null, tableW, ppd, materials: view === 'act' && !matMode && !matCount && !matInvalid && !matBad && !matLock ? '' /* the foot pill says it */ : gs.showMaterials ? (matStatus || tr('ws.f07.lg_nomaterials')) : (matMode ? matStatus : view === 'act' && !matCount ? tr('ws.f07.lg_nomaterials') : '') }),
        // the divider between the table pane and the chart: drag sets the pane width (all columns wide = no stored width), double-click shows every column
        gtSplit: view !== 'tl' ? {
          w: paneW, onDown: (e) => two ? this.gtPaneDown('paneW', paneR, rightCols, e) : this.gtPaneDown('paneW', paneW, tableW, e),
          onFit: () => { if (view === 'act' && this._gtEd && this._gtEd.autofitAll()) return; this.setState(s => ({ gantt: { ...(s.gantt || {}), paneW: null, tableX: 0 } })); },
          onNudge: (dx) => { const cur = two ? paneR : paneW, max = two ? rightCols : tableW, w = Math.max(40, Math.round(cur + dx)); this.setState(s => ({ gantt: { ...(s.gantt || {}), paneW: w >= max ? null : w } })); },
        } : null,
        gtToggleMaterials: () => this.gtSet('showMaterials', !gs.showMaterials),
        gtDd: ddl, gtRootRow: lc.rootRow, gtPhaseText: phaseTextOf(p.ext), gtNotes: notes.map(n => ({ ...n, key: n.id })), gtPanels, gtAcwpRows: (gtPanels.find(q => q.key === 'acwp' && q.rows != null) || {}).rows ?? null, gtPaneCount: gtPanels.length, gtDiagrams: { panes: gs.panels, on: gs.diagrams !== false, spider: !!p.spiderSource, edit: (a, arg) => this.gtPaneEdit(!!p.spiderSource, a, arg) }, gtOnlyCount: revCmp ? revCmp.only.length : 0,
        gtCaption: tr('ws.gt.cap_' + (dd.kind === 'cpm' ? 'cpm' : dd.kind === 'placing' ? 'placing' : dd.kind === 'search' ? 'search' : 'leveled')) + ' · ' + tr('ws.gt.cap_start', { d: this.fmtDate(0) }) + (md ? ' · ' + tr('nav.gantt_minute_dates') : '') + (sdv ? ' · ' + tr('spider.gantt_minute_dates') + ' · ' + this.calcStamp() : ' · ' + T(md ? 'cpmSrc.min' : 'cpmSrc.day')) + (gs.openFilter !== 'none' && openSets ? ' · ' + T('of.' + gs.openFilter) + ' ' + gtActs.length : '') + this.memo('gtBranch', [p, tr('ws.switch.counts')], () => branchCaption(p, tr)),
        gtFootLeft: view === 'tl'
          ? tr('ws.gt.foot_tl', { n: nAct, lane: tr('ws.gt.lane_' + tlLaneMode + '_n') }) + (gtTl && gtTl.hists.length ? ' · ' + tr('ws.gt.foot_tl_hist') : '')
          : view === 'act'
          ? (sdv ? tr('ws.gt.g_activities', { n: nAct }) + ' · ' + tr('spider.foot_left', { unit: spU === 'd' ? tr('spider.unit_d') : tr('spider.unit_h') }) : tr('ws.gt.foot_act', { n: nAct, tf: floatHead })) + (chgBase ? ' · ' + tr('ws.gt.foot_change') : '') + ' · ' + tr(showBase ? 'ws.gt.foot_base' : 'ws.gt.foot_float')
          : matx ? tr('ws.gt.mode_mat') + ' · ' + mgr.data.mats.length
          : tr('ws.gt.foot_res', { n: p.resources.length, what: tr(gs.histAvail ? 'ws.gt.availability' : 'ws.gt.capacity') }),
        gtFootRight: view === 'tl'
          ? tr('ws.gt.right_tl', { d: this.fmtDate(finishDayOf(dd.makespan)) })
          : view === 'act'
          ? tr('ws.gt.right_act', { d: this.fmtDate(finishDayOf(dd.makespan)) })
          : matx ? tr('ws.gt.mat_pill', { n: mgr.nActs, m: mgr.nAll })
          : (overN ? tr('ws.gt.right_over', { n: overN }) : tr('ws.gt.right_ok')) + ' · ' + tr('ws.gt.right_res'),
        gtPpd: ppd, // the S-curve strip under the Gantt draws on this axis (T-44-04)
        gtPlay: playback && playback.t != null && playback.t >= 0 && playback.t <= win ? { x: +(playback.t * ppd).toFixed(1), label: (playback.playing ? '▶ ' : '⏸ ') + playback.date } : null,
        gtFocus: gt.focus ? { label: gt.focus.label, n: gtActs.length, of: gt.focus.ids.length, back: gt.focus.from ? this.ganttBack(gt.focus.from) : null, onClear: () => this.setState(s => ({ gantt: { ...(s.gantt || {}), focus: null } })) } : null,
        gtHasChangeBaseline: !!chgBase,
        gtSetBaseline: this.setChangeBaselineNow,
        gtSum: gtSumObj,
        gtExportSvg: () => { const pages = ganttSvgPages(buildModel(), gs.pageSize); pages.forEach((svg, i) => download(fileBase + '-gantt' + (pages.length > 1 ? '-p' + (i + 1) : '') + '.svg', svg, 'image/svg+xml')); },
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
