import { getLocale, tr } from '../../i18n/index.js';
import { progressPct } from '../../analysis/gantt/progress.js';
import { floatOf, minuteFloatText } from '../../analysis/gantt/layers.js';
import { interruptionsAvailable } from '../../analysis/gantt/interrupt.js';
import { legendOf } from '../../analysis/gantt/colors.js';
import { MAT_GREEN } from '../../analysis/gantt/actSubRows.js';
import { ASG_COL_DEFS, spiderCell, fmtFloatValue } from '../../analysis/gantt/spiderCols.js';
import { actFinishDay, actStartDay } from '../../util/finishDay.js';
import { asgExpenses, asgVolume, fmtAmount } from '../../analysis/gantt/asgTree.js';
import { reasonText } from './whyReason.js';
import { markerOf } from './signals.js';

export function makeColTextOf(ctx) {
  const {
    spCols, sdv, spU, md, dd, unit, spRc, spFmt, fmtDate, spDrag, gs, bl, p,
    layersOn, ffMap, chgBase, fmtChg, p6v, p6EngineOf, fldBy, fld, asgOfId,
    spExp, whyMap, xMsg, xMgr, xElm, dgOk, dgv, sigDef, hasBac, dgDrag,
    spiderDelayText,
  } = ctx;
  const spColBy = new Map();
  for (const c of spCols) { spColBy.set(c.key, c); spColBy.set(c.k, c); }
  return (col, a) => {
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
      return Sv !== undefined ? fmtDate(actStartDay(a, Sv)) : '—';
    }
    if (k === 'fd') {
      const sr = sdv ? sdv.a.byCode.get(a.id) : null, lr = sr && spRc ? spRc.get(a.id) : null;
      if (sr) return spFmt.date(lr ? lr.F : sr.EF);
      const mr = md ? md.a.byCode.get(a.id) : null;
      if (mr) return md.date(mr.EF);
      const Fv = dd.F[a.id];
      return Fv !== undefined ? fmtDate(actFinishDay(a, Fv)) : '—';
    }
    if (k === 'tf') {
      const sr = sdv ? sdv.a.byCode.get(a.id) : null;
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
      const p6r = p6v.row(a.id, p6EngineOf(a.id));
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
      if (spC.k === 'why') return reasonText(whyMap && whyMap.get(a.id), fmtDate) || '—';
      if (spC.k === 'msgs') return String(xMsg.get(a.id) || '');
      if (spC.k === 'mgr') return xMgr.get(a.id) || '';
      if (spC.k === 'elm') return String(xElm.get(a.id) || '');
      const sr = sdv ? sdv.a.byCode.get(a.id) : null, lr = sr && spRc ? spRc.get(a.id) : null, dsr = dgOk ? dgv.a.byCode.get(a.id) : null;
      if (spC.k === 'sig') {
        const sigVal = !sigDef ? null : sigDef.field === 'tf' ? (sr ? sr.tfD : dsr ? dsr.tfD : bl.TF[a.id]) : sigDef.field === 'ff' ? (ffMap ? ffMap[a.id] : null) : sigDef.field === 'dur' ? a.dur : sigDef.field === 'pct' ? progressPct(a, gs.progressField, { bac: hasBac ? 1 : 0 }) : sigDef.field === 'user' ? (a.sig == null ? null : a.sig) : null;
        const sigMark = sigDef && sigVal != null ? markerOf(sigDef, sigVal) : null;
        return sigMark ? sigMark.glyph + ' ' + sigMark.code : '—';
      }
      if (sr) return spiderCell(spC.k, sr, { unit: spU, drag: sdv && sdv.run ? sdv.run.drag : spDrag && spDrag.map, pending: !!(spDrag && spDrag.pending) || (!!sdv && !!sdv.run && !sdv.run.drag), rc: spRc, delayText: spC.k === 'dly' ? (lr ? spiderDelayText(lr) : sr.delayReason ? sr.delayReason.text : '') : '' }).text;
      if (dsr) return spiderCell(spC.k, dsr, { unit: spU, drag: dgDrag && dgDrag.map, pending: !!(dgDrag && dgDrag.pending) }).text;
      return '—';
    }
    return undefined;
  };
}

export function buildActLegend({ rule, barCol, matMode, matNeg, gs, gtRows, pal, has, p, dd, showBase, revCmp, layersOn, gtPanels, hasBac, chgBase, crash, dlElapsed }) {
  const ruleLegend = rule ? legendOf(rule).map((l, i) => ({ key: 'rl' + i, label: l.label, swatch: 'width:10px; height:10px; border-radius:2px; background:' + l.color + '; display:inline-block;' })) : [];
  return [
    ...(rule ? ruleLegend : [
      { key: 'a', label: tr('ws.gt.lg_activity'), swatch: 'width:10px; height:10px; border-radius:2px; background:' + barCol('normal', '#3F76A6') + '; display:inline-block;' },
      { key: 'c', label: tr('ws.gt.lg_critical'), swatch: 'width:10px; height:10px; border-radius:2px; background:' + barCol('critical', '#C2410C') + '; display:inline-block;' }]),
    ...(matMode ? [{ key: 'mu', label: tr('ws.gt.lg_material'), swatch: 'width:10px; height:10px; border-radius:2px; background:' + MAT_GREEN + '; display:inline-block;' }, ...(matNeg ? [{ key: 'mn', label: tr('ws.gt.lg_material_neg'), swatch: 'width:10px; height:10px; border-radius:2px; background:#C2410C; display:inline-block;' }] : [])] : []),
    ...(gs.showGroupBars && gtRows.some(r => r.isGroup) ? [{ key: 'ph', label: tr('ws.f07.lg_phase'), swatch: 'width:12px; height:6px; border-radius:1px; background:' + barCol('summary', pal.group) + '; display:inline-block;' }] : []),
    { key: 'rt', label: tr('ws.f07.lg_root'), swatch: 'width:12px; height:8px; border-radius:2px; background:' + pal.root + '; display:inline-block;' },
    ...(has.hammock ? [{ key: 'hm', label: tr('ws.f07.lg_hammock'), swatch: 'width:12px; height:8px; border-radius:2px; background:' + pal.hammock + '; display:inline-block;' }] : []),
    ...(gs.showMilestones && has.ms ? [{ key: 'ms', label: tr('ws.f07.lg_milestone'), swatch: 'width:8px; height:8px; transform:rotate(45deg); background:' + barCol('milestone', '#171717') + '; display:inline-block;' }] : []),
    ...(gs.showConstraints && has.cstr ? [{ key: 'nn', label: 'NET ▲ NLT ▼', swatch: 'width:12px; height:0; border-top:2px solid var(--warn-ink); display:inline-block;' }] : []),
    ...(gs.interruptions !== 'bar' && interruptionsAvailable(p).ok ? [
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
    ...(gs.longestPath ? [{ key: 'lp', label: tr('ws.gt.lg_longest'), swatch: 'width:12px; height:0; border-top:2px solid #7D5BA6; display:inline-block;' }] : []),
    ...(chgBase ? [{ key: 'ch', label: tr('ws.gt.lg_change'), swatch: 'width:10px; height:10px; border-radius:2px; box-shadow:inset 0 0 0 1.5px var(--warn-ink); display:inline-block;' }] : []),
    ...(crash ? [{ key: 'cr', label: tr('ws.gt.lg_crashed', { n: Object.keys(crash.cuts).length }), swatch: 'width:10px; height:10px; border-radius:2px; outline:1.5px dashed #C2410C; outline-offset:1px; display:inline-block;' }] : []),
    ...(dlElapsed ? [{ key: 'd', label: tr('ws.gt.lg_deadline'), swatch: 'width:0; height:10px; border-left:2px dashed #B4451F; display:inline-block;' }] : []),
  ];
}

export function tfCellColor({ spColor = null, flv, mr, isCrit, critColor = '#C2410C' }) {
  if (spColor) return spColor;
  if (flv < 0 || (mr ? mr.critical : isCrit)) return critColor;
  return '#6B6B6B';
}

export function buildGanttLegend({ view, gtStyle, showBase, actLegend, gs, matx, MG }) {
  if (view === 'tl') return [
    { key: 'a', label: gtStyle === 'planlab' ? tr('ws.gt.lg_activity') : tr('ws.gt.lg_act_lane'), swatch: 'width:10px; height:10px; border-radius:2px; background:' + (gtStyle === 'planlab' ? '#6D5DE7' : '#3F76A6') + '; display:inline-block;' },
    { key: 'c', label: tr('ws.gt.lg_critical'), swatch: 'width:10px; height:10px; border-radius:2px; background:' + (gtStyle === 'planlab' ? '#E8636F' : '#C2410C') + '; display:inline-block;' },
    ...(showBase ? [{ key: 'g', label: tr('ws.gt.lg_ghost'), swatch: 'width:10px; height:10px; border-radius:2px; border:1px dashed #3F76A6; background:rgba(47,83,71,.14); display:inline-block;' }] : []),
    { key: 'm', label: tr('ws.gt.lg_finish'), swatch: 'width:12px; height:0; border-top:2px dashed #B4451F; display:inline-block;' },
  ];
  if (view === 'act') return actLegend;
  return [
    ...(gs.resActs !== false ? [{ key: 'xa', label: tr('ws.gt.mc_act'), swatch: 'width:10px; height:10px; border-radius:2px; background:' + MG.actual + '; display:inline-block;' }, { key: 'xr', label: tr('ws.gt.mc_rem'), swatch: 'width:10px; height:10px; border-radius:2px; background:' + MG.remaining + '; display:inline-block;' }] : []),
    ...(matx ? [{ key: 'xt', label: tr('ws.gt.mc_tot'), swatch: 'width:10px; height:10px; border-radius:2px; background:' + MG.parent + '; display:inline-block;' }] : [{ key: 'as', label: tr('ws.gt.lg_asg'), swatch: 'width:10px; height:10px; border-radius:2px; background:#5C8A72; display:inline-block;' },
    { key: 'cr', label: tr('ws.gt.lg_critical'), swatch: 'width:10px; height:10px; border-radius:2px; background:#FFFFFF; box-shadow:inset 0 0 0 1.5px #C2410C; display:inline-block;' },
    { key: 'ov', label: tr('ws.gt.lg_overload'), swatch: 'width:10px; height:10px; border-radius:2px; background:#C2410C; display:inline-block;' },
    { key: 'cp', label: gs.histAvail ? 'availability' : 'capacity', swatch: 'width:12px; height:0; border-top:2px dashed #171717; display:inline-block;' }]),
  ];
}
