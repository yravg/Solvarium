import { withBaselineRevision } from './baselineRevision.ts';
import { escHtml, printPage, printTable } from './print.ts';
import { calOf, claimStatus, ldDate, MIP_EOT, registerTotals, withNoticeDefault } from './eot.ts';
import { dataDateIso, dmy, finishActivity, finishIso, prep, sgn } from './rev.ts';
import { asPlannedAsBuilt } from './asBuilt.ts';
import { tiaNarrative } from './tia.js';
import { computeWindowAttribution, normalizeParty } from './windowAttribution.ts';
import { computeForensicDrag } from './dragAnalysis.ts';

export interface ClaimsPackInput {
  projectName: string;
  project?: Record<string, any> | null;
  revisions?: any[];
  events?: any[];
  tiaRun?: Record<string, any> | null;
  register?: Record<string, any> | null;
  generatedAt?: string;
}

export interface ClaimsPackData {
  version: 1;
  generatedAt: string;
  projectName: string;
  dataDate: string;
  mipMethods: string[];
  summary: {
    totalObservedDelayWd: number;
    tiaExplainedWd: number;
    employerDelayWd: number;
    contractorDelayWd: number;
    neutralDelayWd: number;
    concurrentDelayWd: number;
    compensableDelayWd: number;
    netEotEntitlementWd: number;
    eotClaimedWd: number;
    eotAwardedWd: number;
    eotPendingCount: number;
    eotExcludedCount: number;
    criticalActivities: number;
    totalCriticalDragWd: number;
    totalDragCost: number;
    currency: string;
  };
  tia: {
    mip: string;
    narrative: string[];
    rows: Array<{
      window: string;
      eventId: string;
      title: string;
      date: string;
      party: string;
      into: string;
      before: string;
      after: string;
      finishDeltaWd: number;
      finishDeltaCd: number;
      runningTotalWd: number;
      milestones: Array<{ id: string; days: number | null }>;
    }>;
  };
  windows: Array<{
    label: string;
    pair: string;
    fromDd: string;
    toDd: string;
    totalDelayWd: number;
    employerWd: number;
    contractorWd: number;
    neutralWd: number;
    concurrentWd: number;
    compensableWd: number;
    netEotWd: number;
    concurrencyFlag: boolean;
    overlap: string;
  }>;
  asPlannedAsBuilt: {
    baseLabel: string;
    currentLabel: string;
    completionBefore: string;
    completionAfter: string;
    completionDeltaWd: number;
    completionDeltaCd: number;
    slippedCount: number;
    totalCount: number;
    topSlips: Array<{
      id: string;
      name: string;
      state: string;
      plannedFinish: string;
      builtFinish: string;
      finishVarWd: number;
    }>;
  } | null;
  criticalPathDrag: {
    unit: string;
    dayCost: number;
    currency: string;
    rows: Array<{
      id: string;
      name: string;
      dur: number;
      dragWd: number;
      dragCost: number;
      floatWd: number;
      note: string;
    }>;
  } | null;
  eotRegister: Array<{
    milestoneId: string;
    milestoneName: string;
    activityId: string;
    contractDate: string;
    revisedLdDate: string;
    claimedWd: number;
    awardedWd: number;
    claims: Array<{
      eventId: string;
      claimedWd: number | null;
      awardedWd: number | null;
      noticeRef: string;
      status: string;
    }>;
  }>;
}

const finite = (v: unknown, fallback = 0): number => (Number.isFinite(Number(v)) ? Number(v) : fallback);

export function buildClaimsPackData(input: ClaimsPackInput): ClaimsPackData {
  const revs = withBaselineRevision(input.revisions || [], input.project, input.revisions?.[0]?.startDate).map((r) => {
    try { return prep(r); } catch { return null; }
  }).filter(Boolean);
  const events = input.events || [];
  const lastRev = revs.length ? revs[revs.length - 1] : null;
  const reg = withNoticeDefault(input.register || { milestones: [] });
  const cal = calOf(reg);
  const regTotals = registerTotals(reg);
  const dataDate = lastRev ? dataDateIso(lastRev) : new Date().toISOString().slice(0, 10);

  const winAttr = revs.length >= 2 ? computeWindowAttribution(revs, events) : null;
  const abRaw = revs.length >= 2 ? (() => {
    try { return asPlannedAsBuilt(revs[0], revs[revs.length - 1]); } catch { return null; }
  })() : null;

  const projectForDrag = input.project || (lastRev ? lastRev.project : null);
  const dragSum = projectForDrag ? (() => {
    try { return computeForensicDrag(projectForDrag, { mode: 'cpm' }); } catch { return null; }
  })() : null;

  const tiaRun = input.tiaRun || null;
  const tiaRowsOut = ((tiaRun && tiaRun.rows) || []).map((x: Record<string, any>) => ({
    window: x.window ? `W${x.window.n} ${x.window.a} -> ${x.window.b}` : 'Single base',
    eventId: String(x.ev?.id || ''),
    title: String(x.ev?.title || x.error || ''),
    date: String(x.ev?.date || ''),
    party: normalizeParty(x.ev?.tag),
    into: String(x.into?.label || '—'),
    before: String(x.finish?.before || '—'),
    after: String(x.finish?.after || '—'),
    finishDeltaWd: finite(x.finish?.days, 0),
    finishDeltaCd: finite(x.finish?.cd, 0),
    runningTotalWd: finite(x.sum, 0),
    milestones: (x.rows || []).map((m: Record<string, any>) => ({ id: String(m.id), days: m.days == null ? null : finite(m.days, 0) })),
  }));
  const tiaExplainedWd = tiaRowsOut.length ? tiaRowsOut[tiaRowsOut.length - 1].runningTotalWd : 0;

  const eotRegister = (reg.milestones || []).map((m: Record<string, any>) => {
    const ld = ldDate(m, cal);
    return {
      milestoneId: String(m.id || ''),
      milestoneName: String(m.name || ''),
      activityId: String(m.act || ''),
      contractDate: String(m.contract || ''),
      revisedLdDate: String(ld.iso || ''),
      claimedWd: (m.claims || []).reduce((s: number, c: Record<string, any>) => s + finite(c.claimed, 0), 0),
      awardedWd: finite(ld.awarded, 0),
      claims: (m.claims || []).map((c: Record<string, any>) => ({
        eventId: String(c.ev || ''),
        claimedWd: c.claimed == null ? null : finite(c.claimed, 0),
        awardedWd: c.awarded == null ? null : finite(c.awarded, 0),
        noticeRef: String(c.notice || ''),
        status: String(claimStatus(c)),
      })),
    };
  });

  const employerDelayWd = winAttr ? winAttr.totals.employerWd : tiaRowsOut.filter((r: any) => r.party === 'employer').reduce((s: number, r: any) => s + Math.max(0, r.finishDeltaWd), 0);
  const contractorDelayWd = winAttr ? winAttr.totals.contractorWd : tiaRowsOut.filter((r: any) => r.party === 'contractor').reduce((s: number, r: any) => s + Math.max(0, r.finishDeltaWd), 0);
  const neutralDelayWd = winAttr ? winAttr.totals.neutralWd : tiaRowsOut.filter((r: any) => r.party === 'neutral').reduce((s: number, r: any) => s + Math.max(0, r.finishDeltaWd), 0);
  const concurrentDelayWd = winAttr ? winAttr.totals.concurrentWd : 0;
  const compensableDelayWd = winAttr ? winAttr.totals.compensableWd : Math.max(0, employerDelayWd - concurrentDelayWd);
  const netEotEntitlementWd = winAttr ? winAttr.totals.netEotWd : employerDelayWd + neutralDelayWd;
  const totalObservedDelayWd = abRaw ? finite(abRaw.completion.wd, 0) : winAttr ? winAttr.totals.totalDelayWd : 0;

  const finAct = lastRev ? finishActivity(lastRev) : null;
  const curFinishIso = lastRev && finAct ? finishIso(lastRev, finAct) : null;

  return {
    version: 1,
    generatedAt: input.generatedAt || new Date().toISOString(),
    projectName: String(input.projectName || 'Schedule'),
    dataDate,
    mipMethods: ['AACE 29R-03 MIP 3.1/3.2 (As-Planned vs As-Built)', 'AACE 29R-03 MIP 3.3 (Update Windows)', `AACE 29R-03 ${tiaRun?.mip || 'MIP 3.7'} (TIA)`, `EoT Register (${MIP_EOT})`],
    summary: {
      totalObservedDelayWd,
      tiaExplainedWd,
      employerDelayWd,
      contractorDelayWd,
      neutralDelayWd,
      concurrentDelayWd,
      compensableDelayWd,
      netEotEntitlementWd,
      eotClaimedWd: finite(regTotals.claimed, 0),
      eotAwardedWd: finite(regTotals.awarded, 0),
      eotPendingCount: finite(regTotals.pending, 0),
      eotExcludedCount: finite(regTotals.excluded, 0),
      criticalActivities: dragSum ? dragSum.criticalCount : 0,
      totalCriticalDragWd: dragSum ? dragSum.totalDragWd : 0,
      totalDragCost: dragSum ? Math.round(dragSum.totalDragCost) : 0,
      currency: dragSum ? dragSum.currency : '$',
    },
    tia: {
      mip: String(tiaRun?.mip || 'MIP 3.7'),
      narrative: tiaRun && Array.isArray(tiaRun.rows) && tiaRun.rows.length
        ? tiaNarrative(tiaRun)
        : (curFinishIso ? [`Current forecast finish as of ${dmy(dataDate)}: ${dmy(curFinishIso)}.`] : []),
      rows: tiaRowsOut,
    },
    windows: (winAttr?.windows || []).map((w) => ({
      label: w.label,
      pair: `${w.fromLabel} -> ${w.toLabel}`,
      fromDd: w.fromDd,
      toDd: w.toDd,
      totalDelayWd: w.totalDelayWd,
      employerWd: w.employerWd,
      contractorWd: w.contractorWd,
      neutralWd: w.neutralWd,
      concurrentWd: w.concurrentWd,
      compensableWd: w.compensableWd,
      netEotWd: w.netEotWd,
      concurrencyFlag: w.concurrencyFlag,
      overlap: w.overlapFrom && w.overlapTo ? `${dmy(w.overlapFrom)} - ${dmy(w.overlapTo)}` : '—',
    })),
    asPlannedAsBuilt: abRaw ? {
      baseLabel: abRaw.base,
      currentLabel: abRaw.cur,
      completionBefore: abRaw.completion.before || '—',
      completionAfter: abRaw.completion.after || '—',
      completionDeltaWd: finite(abRaw.completion.wd, 0),
      completionDeltaCd: finite(abRaw.completion.cd, 0),
      slippedCount: abRaw.slipped.length,
      totalCount: abRaw.rows.length,
      topSlips: abRaw.slipped.slice(0, 15).map((r: Record<string, any>) => ({
        id: String(r.id),
        name: String(r.name),
        state: String(r.state),
        plannedFinish: String(r.plannedFinish || '—'),
        builtFinish: String(r.builtFinish || '—'),
        finishVarWd: finite(r.finishVar, 0),
      })),
    } : null,
    criticalPathDrag: dragSum ? {
      unit: dragSum.unit,
      dayCost: dragSum.dayCost,
      currency: dragSum.currency,
      rows: dragSum.rows.filter(r => r.critical || r.dragWd !== 0).slice(0, 20).map(r => ({
        id: r.id,
        name: r.name,
        dur: r.dur,
        dragWd: r.dragWd,
        dragCost: Math.round(r.dragCost),
        floatWd: r.floatWd,
        note: r.note,
      })),
    } : null,
    eotRegister,
  };
}

export function claimsPackJson(data: ClaimsPackData): string {
  return JSON.stringify(data, null, 2) + '\n';
}

export function claimsPackHtml(data: ClaimsPackData): string {
  const s = data.summary;
  const parts: string[] = [
    `<h1>${escHtml(data.projectName)} — EoT &amp; Forensic Delay Claims Pack</h1>`,
    `<p><span class="tag">${escHtml(data.tia.mip)}</span><span class="tag">Data date ${escHtml(dmy(data.dataDate))}</span>Generated ${escHtml(data.generatedAt.slice(0, 19).replace('T', ' '))} UTC</p>`,
    '<h2>1. Executive Delay Attribution Summary</h2>',
    '<p>For review only. Party totals count tagged working days on the longest path. Potential compensation excludes concurrent contractor days. Potential EoT counts employer and neutral days once. Neither determines contractual entitlement.</p>',
    printTable(
      ['Observed Delay', 'Modelled TIA', 'Employer (Excusable)', 'Contractor (Non-Excusable)', 'Neutral', 'Concurrent', 'Compensable', 'Net EoT', 'EoT Claimed / Awarded'],
      [[`${sgn(s.totalObservedDelayWd)} wd`, `${sgn(s.tiaExplainedWd)} wd`, `${s.employerDelayWd} wd`, `${s.contractorDelayWd} wd`, `${s.neutralDelayWd} wd`, `${s.concurrentDelayWd} wd`, `${s.compensableDelayWd} wd`, `${s.netEotEntitlementWd} wd`, `${s.eotClaimedWd} / ${s.eotAwardedWd} wd`]],
    ),
  ];

  parts.push('<h2>2. Time Impact Analysis (TIA) &amp; Milestone Deltas</h2>');
  if (data.tia.rows.length) {
    parts.push(printTable(
      ['Window', 'Event', 'Title', 'Date', 'Attribution', 'Inserted Into', 'Before', 'After', 'Delta (wd)', 'Delta (cd)', 'Running Total'],
      data.tia.rows.map(r => [r.window, r.eventId, r.title, dmy(r.date), r.party, r.into, r.before === '—' ? '—' : dmy(r.before), r.after === '—' ? '—' : dmy(r.after), `${sgn(r.finishDeltaWd)} wd`, `${sgn(r.finishDeltaCd)} cd`, `${sgn(r.runningTotalWd)} wd`]),
    ));
  } else {
    parts.push('<p>No TIA delay events recorded in this snapshot.</p>');
  }
  const deltas = data.tia.rows.flatMap(r => r.milestones.map(m => [r.eventId, m.id, m.days == null ? '—' : sgn(m.days) + ' wd']));
  if (deltas.length) parts.push(printTable(['Event', 'Milestone', 'Finish change'], deltas));
  if (data.tia.narrative.length) {
    parts.push(...data.tia.narrative.map(line => `<p>${escHtml(line)}</p>`));
  }

  parts.push('<h2>3. Windows Analysis &amp; Concurrency Attribution</h2>');
  if (data.windows.length) {
    parts.push(printTable(
      ['Window', 'Updates', 'Period', 'Total Delay', 'Employer', 'Contractor', 'Neutral', 'Concurrent', 'Compensable', 'Net EoT', 'Concurrency'],
      data.windows.map(w => [w.label, w.pair, `${dmy(w.fromDd)} -> ${dmy(w.toDd)}`, `${sgn(w.totalDelayWd)} wd`, `${w.employerWd} wd`, `${w.contractorWd} wd`, `${w.neutralWd} wd`, `${w.concurrentWd} wd`, `${w.compensableWd} wd`, `${w.netEotWd} wd`, w.concurrencyFlag ? `Flag (${w.overlap})` : 'None']),
    ));
  } else {
    parts.push('<p>Save two or more schedule versions (or a baseline) to populate window-by-window attribution.</p>');
  }

  parts.push('<h2>4. As-Planned vs As-Built Summary</h2>');
  if (data.asPlannedAsBuilt) {
    const ab = data.asPlannedAsBuilt;
    parts.push(`<p>${escHtml(ab.baseLabel)} vs ${escHtml(ab.currentLabel)}: completion ${escHtml(dmy(ab.completionBefore))} -&gt; ${escHtml(dmy(ab.completionAfter))} (${escHtml(sgn(ab.completionDeltaWd))} wd / ${escHtml(sgn(ab.completionDeltaCd))} cd), ${ab.slippedCount} of ${ab.totalCount} activities slipped.</p>`);
    if (ab.topSlips.length) {
      parts.push(printTable(
        ['ID', 'Activity', 'State', 'Planned Finish', 'As-Built Finish', 'Finish Variance'],
        ab.topSlips.map(r => [r.id, r.name, r.state, dmy(r.plannedFinish), dmy(r.builtFinish), `${sgn(r.finishVarWd)} wd`]),
      ));
    }
  } else {
    parts.push('<p>No baseline/comparison version available for As-Planned vs As-Built table.</p>');
  }

  parts.push('<h2>5. Critical Path Drag &amp; Drag Cost</h2>');
  if (data.criticalPathDrag && data.criticalPathDrag.rows.length) {
    const d = data.criticalPathDrag;
    parts.push(printTable(
      ['ID', 'Activity', 'Duration', 'Total Float', `Drag (${d.unit})`, `Drag Cost (${d.currency})`, 'Parallel Float Bound'],
      d.rows.map(r => [r.id, r.name, `${r.dur} d`, `${r.floatWd} d`, `${sgn(r.dragWd)} ${d.unit}`, `${d.currency}${r.dragCost.toLocaleString('en-US')}`, r.note]),
    ));
  } else {
    parts.push('<p>No positive critical path drag rows computed.</p>');
  }

  parts.push('<h2>6. Contract EoT Register &amp; LD Dates</h2>');
  if (data.eotRegister.length) {
    const rows: unknown[][] = [];
    for (const m of data.eotRegister) {
      rows.push([`${m.milestoneId} ${m.milestoneName}`, m.activityId || '—', dmy(m.contractDate), dmy(m.revisedLdDate), `${m.claimedWd} wd`, `${m.awardedWd} wd`, m.claims.length ? `${m.claims.length} claim(s)` : '—']);
      for (const c of m.claims) {
        rows.push([`  ↳ ${c.eventId}`, '—', '—', '—', c.claimedWd == null ? '—' : `${c.claimedWd} wd`, c.awardedWd == null ? 'pending' : `${c.awardedWd} wd`, `${c.noticeRef || '—'} · ${c.status}`]);
      }
    }
    parts.push(printTable(['Milestone / Claim', 'Activity', 'Contract Date', 'Revised LD Date', 'Claimed', 'Awarded', 'Notice / Status'], rows));
  } else {
    parts.push('<p>No contract milestones recorded in the EoT Register yet.</p>');
  }

  return printPage(`${data.projectName} — Claims Pack`, parts.join('\n'), `Solvarium Forensic Claims Pack · ${data.projectName} · DD ${dmy(data.dataDate)}`);
}
