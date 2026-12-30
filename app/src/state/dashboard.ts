// Dashboard values, the Time-Cost playback clock, crash scenario rows, Gantt drill-downs and the shared analysis context. Mixed into App (T-08-01).
import { ANALYSIS_TABS, AREAS, makeAnalysisContext } from '../analysis/context.ts';
import { buildHealthReportMd, dcmaCoreFindings, dcmaCounts, dcmaHealthScore, floatHistogram, nearCritical } from '../agent/dcma.js';
import { listScenarios as listCrashScenarios } from '../analysis/timecost/model.ts';
import { thresholdCritical } from '../workspace/logic/critThreshold.ts';
import { pillText } from '../agent/mentions.js';
import { tick as playTick } from '../analysis/timecost/playback.ts';
import { activeProvider, providerReady, hasVision } from '../agent/models.js';
import { tr } from '../i18n/index.js';
import * as DC from '../workspace/logic/dashboardCompose.js';
import { ssiTornado } from '../analysis/risk/sensitivity.ts';
import { dateIdx } from '../analysis/timecost/model.ts';
import { demoChoice, openDemoProject } from '../projects/demo.ts';
import * as BD from '../dashboard/board.ts';
import { normalizeSettings } from '../analysis/gantt/settings.js';
import { withPanes, paneKey } from '../analysis/gantt/diagrams.js';
import { baselineOf as calcBaselineOf } from '../workspace/logic/calcBaseline.ts';
import { baselineOf as versionBaselineOf } from '../workspace/logic/versions.ts';
import { actStartDay } from '../util/finishDay.js';
import type { MethodGroup } from './mixin.ts';

export interface ModelChatHandle {
  name: string;
  vision: boolean;
  chat: (system: string, messages: unknown[]) => Promise<unknown>;
}

export interface GanttBackChip {
  label: string;
  onClick: () => void;
}

export interface DashVersionRow {
  label: string;
  report: number;
  S: Record<string, number>;
}

// the Critical card on a P6 view names P6's rule (state/spider.js p6Cpm): longest path, else total float <= the project's threshold in days of the project calendar
const p6CritSub = (pv: Record<string, any>, pct: number): string => {
  const o = pv.minuteAd.net.options, h = (pv.minuteAd.net.calMeta[o.projCal] || {}).hoursPerDay || 8;
  return o.criticalType === 'CT_DrivPath' ? tr('ws.fuse.crit_sub_lp', { pct }) : tr('ws.fuse.crit_sub_tf', { pct, d: Math.round(((o.criticalHours || 0) / h) * 100) / 100 });
};

export const dashboardActions: MethodGroup = {
  // ---------- dashboard (PlanLab-style overview) ----------
  dashVals(this: any, st: Record<string, any>, dd: Record<string, any>, statusText: string, statusBg: string, statusColor: string): Record<string, any> {
    // P6 profile with the parity passed: the P6 minute CPM the Gantt table shows (state/spider.js p6Cpm), in the day-grid shape; else the day-grid baseline
    const pv = dd.kind === 'cpm' && !dd.crashed ? this.p6Cpm() : null;
    const p = this.project, bl = pv || this.baseline, unit = this.unit();
    const dS = pv ? pv.S : dd.S, dF = pv ? pv.F : dd.F;
    const fmtD = (t: number): string => this.fmtDate(t);
    const cpmSpan = this.span(bl);
    // Spider profile: critical count, float histogram, duration and finish come from the Spider minute CPM (or the Spider RSC plan on screen)
    const sdv = this.spiderDisplay(dd), spFmt = sdv ? this.spiderFmt() : null;
    const spRow = (id: string): any => (sdv ? sdv.a.byCode.get(id) : null);
    const spLev = (id: string): any => (sdv && sdv.run ? sdv.run.rows.get(id) : null);
    const spDayH = (id: string): number => (spRow(id) ? spRow(id).dayH || 8 : 8);
    const tcs = sdv ? null : pv ? pv.critical : thresholdCritical(p, bl); // the saved critical threshold (F23, else F06) on the day grid; the P6 view keeps P6's own flags
    const isCrit = (a: Record<string, any>): boolean => (sdv ? (sdv.run ? !!(sdv.run.rows.get(a.id) && sdv.run.rows.get(a.id).rcCritical) : !!(spRow(a.id) && spRow(a.id).critical && !spRow(a.id).hammock)) : tcs ? tcs.has(a.id) : bl.TF[a.id] === 0);
    const critIds: any[] = p.activities.filter(isCrit);
    const spStart = (id: string): string => spFmt.date(spLev(id) ? spLev(id).S : spRow(id).ES);
    const spFin = (id: string): string => spFmt.date(spLev(id) ? spLev(id).F : spRow(id).EF);
    const spDurD = sdv ? (sdv.run ? sdv.run.summary : sdv.a.project).durPlanD : null, spDurH = sdv ? (sdv.run ? sdv.run.summary : sdv.a.project).durPlanH : null;
    const spFinish = sdv ? (sdv.run ? sdv.run.finish : sdv.a.finish) : null;
    const tfDays = (id: string): number | null => (sdv ? (sdv.run ? (spLev(id) && spLev(id).rcTfH != null ? spLev(id).rcTfH / spDayH(id) : null) : (spRow(id) ? spRow(id).tfD : null)) : bl.TF[id]);
    const dcmaF = st.dcma;
    const score = dcmaF ? dcmaHealthScore(dcmaF) : null;
    const c = dcmaF ? dcmaCounts(dcmaCoreFindings(dcmaF)) : null;
    const scoredN = c ? c.pass + c.warn + c.fail : 0;
    // resources: peak + utilisation over the shown schedule
    const resRows = p.resources.map((r: any) => {
      const u = dd.usage[r.id] || [];
      let peak = 0, used = 0, overDays = 0;
      for (let t = 0; t < dd.makespan; t++) { const x = u[t] || 0; if (x > peak) peak = x; used += Math.min(x, r.cap); if (x > r.cap) overDays++; }
      const utilPct = dd.makespan && r.cap ? Math.round((used / (r.cap * dd.makespan)) * 100) : 0;
      return { key: r.id, name: r.name, color: r.color, cap: r.cap, peak, overDays, utilPct, util: utilPct + '%', utilColor: utilPct > 85 ? '#B4451F' : '#2F6B4F', peakColor: peak > r.cap ? '#C2410C' : '#404040' };
    });
    const overRes = resRows.filter((r: any) => r.peak > r.cap).length;
    // milestones (dur 0) or, failing that, WBS phases
    const ms = p.activities.filter((a: any) => a.dur === 0);
    const tfOf = (id: string): string => { const tf = bl.TF[id]; return tf == null ? '—' : tf + unit; };
    let msRows: any[], msLabel: string;
    if (ms.length) {
      msLabel = 'Milestones';
      msRows = ms.map((a: any) => { const t = actStartDay(a, dS[a.id] ?? 0); const tfD = tfDays(a.id); return ({ key: a.id, t, name: a.name, date: sdv && spRow(a.id) ? spStart(a.id) : fmtD(t), tf: sdv ? (tfD == null ? '—' : Math.round(tfD * 10) / 10 + 'd') : tfOf(a.id), tfColor: isCrit(a) ? '#C2410C' : '#6B6B6B', color: isCrit(a) ? '#C2410C' : '#3F76A6', onClick: () => this.setState({ tab: 'gantt', selection: a.id }) }); })
        .sort((x: any, y: any) => x.t - y.t);
    } else {
      msLabel = 'WBS phases';
      const groups = new Map<string, { s: number; f: number; n: number; crit: number }>();
      for (const a of p.activities) { const k = a.wbs || '(no WBS)'; if (!groups.has(k)) groups.set(k, { s: Infinity, f: 0, n: 0, crit: 0 }); const g = groups.get(k)!; g.n++; g.s = Math.min(g.s, dS[a.id] ?? 0); g.f = Math.max(g.f, dF[a.id] ?? 0); if (bl.TF[a.id] === 0) g.crit++; }
      msRows = [...groups].map(([k, g]) => ({ key: k, t: g.s, name: k + ' · ' + g.n, date: fmtD(g.s) + ' → ' + fmtD(Math.max(g.s, g.f - 1)), tf: g.crit ? g.crit + ' crit' : '—', tfColor: g.crit ? '#C2410C' : '#6B6B6B', color: g.crit ? '#C2410C' : '#3F76A6', onClick: null }))
        .sort((x, y) => x.t - y.t);
    }
    const FLOAT_CLR: Record<string, string> = { neg: '#C2410C', zero: '#C2410C', low: '#C88A2D', mid: '#3E7CB1', high: '#2F6B4F' };
    const nAct = p.activities.length || 1;
    // Spider and P6 views: the bar is the engine's own critical flag, so a fractional float (P6: 0.5 d) is never counted as 0 d (critical)
    const floatTF = sdv ? { TF: Object.fromEntries(p.activities.filter((a: any) => tfDays(a.id) != null).map((a: any) => { const d = tfDays(a.id)!; return [a.id, d < -0.005 ? -1 : isCrit(a) ? 0 : Math.max(1, Math.floor(d))]; })) }
      : pv ? { TF: Object.fromEntries(p.activities.filter((a: any) => pv.TFx[a.id] != null).map((a: any) => { const d = pv.TFx[a.id]; return [a.id, d < 0 ? -1 : isCrit(a) ? 0 : Math.max(1, d)]; })) } : bl;
    const floatRows = floatHistogram(p, floatTF).map((b: any) => ({ key: b.key, label: b.label, count: b.count, pct: (b.count / nAct) * 100, color: FLOAT_CLR[b.key] }));
    const nc = nearCritical(p, sdv ? { TF: Object.fromEntries(p.activities.map((a: any) => [a.id, tfDays(a.id)])) } : pv ? { TF: pv.TFx } : bl);
    const nearCrit = nc.pct == null ? null : { ...nc, text: tr('ws.fuse.near_crit', { band: nc.band, pct: (nc.pct * 100).toFixed(1) + '%', n: nc.n, of: nc.of }) };
    const KIND_LBL: Record<string, string> = { accepted: 'ACCEPT', rejected: 'REJECT', level: 'LEVEL', optimize: 'OPTIMIZE', dcma: 'DCMA', data: 'DATA', loaded: 'LOAD', reset: 'RESET', version: 'VERSION', export: 'EXPORT' };
    const KIND_CLR: Record<string, string> = { accepted: '#2F6B4F', rejected: '#6B6B6B', level: '#3E7CB1', optimize: '#C2410C', dcma: '#7D5BA6', data: '#C88A2D' };
    const go = (tab: string) => () => this.setState({ tab, tour: -1 }), self = this;
    return {
      title: p.name || 'Project',
      subtitle: sdv ? tr('spider.dash_sub', { n: p.activities.length, r: p.resources.length, start: fmtD(0), src: tr(sdv.run ? 'spider.dash_src_rsc' : 'spider.dash_src_cpm') }) : `${p.activities.length} activities · ${p.resources.length} resources · start ${fmtD(0)} · ${dd.kind === 'cpm' ? 'CPM dates' : 'AIRL leveled dates'}`,
      status: statusText, statusBg, statusColor,
      compose: (() => { // composable pages (help wave C): saved in ext.DASH; the overview above is the default page and is never stored
        const api = this.wsApi(), risk = st.an && st.an.risk && st.an.risk.result;
        const ctx = { project: p, TF: bl.TF, usage: resRows.map((r: any) => ({ label: r.name, util: r.utilPct })), tornado: risk && risk.durStats ? ssiTornado(risk, 8).map((x: any) => ({ name: x.name || x.id, value: x.ssi })) : null };
        const raw = (p.ext && p.ext.DASH) || {}; // ext.DASH.boards (Board v2) rides along: a custom-page edit keeps the board pages
        return { state: DC.stateOf(p), ro: api.role() === 'viewer', save: (next: any, label: string) => api.setExt('DASH', raw.boards ? { ...next, boards: raw.boards } : next, label), data: (el: any) => DC.elementData(el, ctx), recalc: this.runDcmaChecks };
      })(),
      get board() { return self.dashBoard(dd, bl, resRows, dcmaF); }, // built when the Dashboard tab reads it, not for every dashVals caller
      indicators: this.indicatorInputs(), // F52: finish, cost, SPI, CPI, success probability and buffer, coloured by signals
      cards: [
        { key: 'crit', label: 'Critical', value: String(critIds.length), unit: ' act', sub: sdv ? tr('spider.dash_crit_sub', { pct: Math.round((critIds.length / nAct) * 100) }) : pv ? p6CritSub(pv, Math.round((critIds.length / nAct) * 100)) : Math.round((critIds.length / nAct) * 100) + '% of activities · zero float', color: '#C2410C', onClick: go('gantt') },
        { key: 'health', label: 'Health score', value: score == null ? '—' : String(score), unit: score == null ? '' : '/100', sub: c ? `${c.pass} pass · ${c.warn} warn · ${c.fail} fail${c.na ? ` · ${c.na} N/A` : ''}` : 'run health checks', color: score == null ? '#6B6B6B' : score >= 80 ? '#2F6B4F' : score >= 50 ? '#C88A2D' : '#C2410C', onClick: score == null ? this.runDcmaChecks : go('valid'), action: score == null ? { label: 'Run checks', onClick: this.runDcmaChecks } : null },
        { key: 'res', label: 'Over capacity', value: String(overRes), unit: ' res', sub: overRes ? 'peak demand above cap' : 'all within capacity', color: overRes ? '#C2410C' : '#2F6B4F', onClick: () => this.setState({ tab: 'gantt', gantt: { ...(st.gantt || {}), view: 'res' } }) },
        { key: 'scen', label: 'Scenarios', value: String((this.scenarios || []).length), unit: '', sub: this.activeScenarioId ? 'one active' : 'baseline shown', color: '#171717', onClick: go('agent') },
      ],
      healthLine: c ? `${c.pass}/${scoredN} pass${c.na ? ` · ${c.na} N/A` : ''}` : '',
      healthRows: (dcmaF || []).map((f: any) => ({ key: f.id, title: f.title, status: f.status, message: f.message, count: f.ids.length ? f.ids.length + ' act' : '' })),
      onRunChecks: this.runDcmaChecks,
      onReport: dcmaF ? () => this.downloadText((p.name || 'project').replace(/[^\w.-]+/g, '_') + '-health-report.md', '> ' + this.calcStamp() + '\n\n' + buildHealthReportMd(p, this.cpmForView(), dcmaF), 'text/markdown') : null,
      critLine: critIds.length + ' activities · ' + (sdv ? Math.round(spDurD * 10) / 10 + 'wd' : cpmSpan + unit),
      spiderLine: sdv ? tr('spider.dash_dur', { h: Math.round(spDurH * 100) / 100, finish: spFmt.dateLong(spFinish) }) : null,
      critRows: critIds.slice().sort((a, b) => (dS[a.id] ?? 0) - (dS[b.id] ?? 0)).slice(0, 40).map(a => ({ key: a.id, id: a.id, name: a.name, dates: sdv && spRow(a.id) ? spStart(a.id) + ' → ' + spFin(a.id) : fmtD(dS[a.id] ?? 0) + ' → ' + fmtD(Math.max(dS[a.id] ?? 0, (dF[a.id] ?? 0) - 1)), onClick: () => this.setState({ tab: 'gantt', selection: a.id }) })),
      onOpenGantt: go('gantt'), onOpenAgent: go('agent'),
      msLabel, msRows, floatRows, nearCrit,
      resLine: overRes ? overRes + ' over capacity' : 'within capacity',
      resRows,
      scenLine: (this.scenarios || []).length + ' forks' + (this.crashScenRows().length ? ' · ' + this.crashScenRows().length + ' crash' : ''),
      scenRows: (this.scenarios || []).map((s: any) => ({ key: s.id, name: s.name, active: s.id === this.activeScenarioId, when: new Date(s.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), onClick: () => this.restoreScenario(s.id) })).concat(this.crashScenRows()),
      updates: st.updates.slice(0, 30).map((u: any) => ({ key: u.t, title: u.title, detail: u.detail, kind: KIND_LBL[u.kind] || u.kind.toUpperCase(), color: KIND_CLR[u.kind] || '#636363', time: String(u.when.getHours()).padStart(2, '0') + ':' + String(u.when.getMinutes()).padStart(2, '0') })),
    };
  },
  // AD-63 MTA: the stored versions (the Gantt's loaded revisions, not the TIA ones) solved once, on this day grid: { label, report, S }
  dashVersions(this: any): DashVersionRow[] {
    if (typeof this.gtLoadRevs === 'function') this.gtLoadRevs();
    return this.memo('dashVersions', [this._gtRevs, this.state.startDate], () => (this._gtRevs || []).filter((r: any) => !r.tia).map((r: any) => {
      try { const c = this.E.solveCPM(r.project), sh = dateIdx(this.state.startDate, r.startDate) || 0; return c.ok ? { label: r.label, report: (r.project.dataDate | 0) + sh, S: Object.fromEntries(Object.entries<number>(c.S).map(([k, v]) => [k, v + sh])) } : null; } catch { return null; }
    }).filter(Boolean));
  },
  // DSH step 2: the board pages of ext.DASH (dashboard/Board.jsx). bl = the CPM the Gantt panes read, dd = the plan on screen (its usage).
  dashBoard(this: any, dd: Record<string, any>, bl: Record<string, any>, resRows: Array<Record<string, any>>, findings: unknown): Record<string, any> {
    const st = this.state, p = this.project, api = this.wsApi(), raw = (p.ext && p.ext.DASH) || {};
    const risk = st.an && st.an.risk && st.an.risk.result, blRec = calcBaselineOf(p), vb = versionBaselineOf(p), scen = (this.scenarios || []).find((x: any) => x.id === this.activeScenarioId);
    const day0 = Date.UTC(+st.startDate.slice(0, 4), +st.startDate.slice(5, 7) - 1, +st.startDate.slice(8, 10));
    const ctx = {
      priced: this.memo('dashPriced', [p, bl], () => this.gtCostPlan(p, bl)), startIso: st.startDate, day0, baseline: blRec ? { S: blRec.S, F: blRec.F } : null,
      findings: findings || undefined, revisions: this._gtTrend || [], versions: this.dashVersions(), win: Math.max(1, Math.ceil(dd.makespan)), usage: dd.usage, shown: dd,
      tornado: risk && risk.durStats ? ssiTornado(risk, 8).map((x: any) => ({ name: x.name || x.id, value: x.ssi })) : null, dash: { usage: resRows.map(r => ({ label: r.name, util: r.utilPct })) },
    };
    const evaluate = this.memo('dashEval', [p, bl, dd, ctx.priced, findings, risk, st.startDate, this._gtTrend], () => (desc: any, filters: any) => BD.evaluateWidget(desc, filters, { project: p, schedule: bl, shown: dd, ctx }));
    const short = (t: number): string => { const d = new Date(day0 + t * 86400000); return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0'); };
    // the signed-in user keys the personal copies, 'local' until known (state/ganttLayouts.js, resolved once); the node agent kit mixes no Gantt layouts
    const gtl = typeof this.gtUser === 'function'; if (gtl) this.gtResolveUser();
    // the activities behind one mark (DSH-005 drill-down, DFS-008 cross-filter): resource tiles draw the plan on screen, the others the CPM
    const idsOf = (desc: any, filters: any, mark: any): string[] => { const f = desc.options.followFilters ? filters : null; return BD.drillIds(BD.scopeFilters(p, dd, f).project, desc.query.source === 'resource' ? { ...dd, TF: bl.TF } : bl, desc, mark); };
    return {
      boards: BD.boardsOf(raw), ro: api.role() === 'viewer', code: this.agentProjectTag().project || p.key || 'project', user: gtl ? this.gtUser() : 'local', project: p, schedule: bl, ctx, evaluate,
      // one undo step for the board pages and, when a custom page is converted, the custom pages it leaves (DSH-013)
      save: (next: any, label: string, legacyPages?: any) => {
        const r = api.setExt('DASH', { ...raw, ...(legacyPages ? { pages: legacyPages } : {}), boards: { pages: next.pages } }, label);
        // AUTO-DASH A04: a form removed or switched away from is one lesson row; twice = autoDash avoids it (lazy: keeps the templates out of the first chunk)
        if (r && r.ok !== false && this.lessons) import('../dashboard/autoDash.ts').then(m => { for (const f of m.formsDropped(raw, { boards: { pages: next.pages } })) this.lessons.add({ kind: 'dash', project: p.code, record: { dropped: f } }); }).catch(() => { /* lessons are an aid, not data */ });
        return r;
      },
      title: p.name || 'Project', dataDate: this.fmtDate(p.dataDate | 0), dataDay: p.dataDate | 0, fmtD: (t: number) => this.fmtDate(t), fmtT: short,
      baseline: vb ? vb.version : blRec ? tr('ws.wc.db_last_calc') : '', scenario: scen ? scen.name : '', riskRun: !!risk, options: this.memo('dashOpts', [p], () => BD.filterOptions(p)),
      // the activities behind one mark (DSH-005 drill-down, DFS-008 cross-filter): resource tiles draw the plan on screen, the others the CPM
      ids: idsOf, drill: (desc: any, filters: any, mark: any) => { const ids = idsOf(desc, filters, mark); if (ids && ids.length) this.showInGantt(ids, desc.title || desc.id); },
      askAgent: (text: string) => this.setState((s: any) => ({ tab: 'agent', menu: null, agent: { ...s.agent, view: 'thread', draft: text, draftRev: s.agent.draftRev + 1 } })),
      modelChat: () => this.modelChatOf(), // AUTO-DASH step 8: recreate sends the picture to the active model (vision checked)
      api, // DSH step 7: add-in code tiles run in ExtFrame (makeApi), Open in Store, Share to the Showcase
      // canvas D11: the agent's open proposal is read from its card (state.agent.msgs, agent/dashApp.js openDashProposal): ghost tiles, and Change… (state.dashEdit) opens the widget editor on it
      msgs: st.agent.msgs, dash: p.ext && p.ext.DASH ? p.ext.DASH : null, propEdit: st.dashEdit || null,
      // canvas D04 "Show on Gantt as a pane": the widget's description on the Gantt panes (analysis/gantt/diagrams.js paneEdit, as the + Pane menu)
      ganttPane: (id: string) => withPanes(normalizeSettings(st.gantt || {}), !!p.spiderSource).panels.some((e: any) => paneKey(e) === 'd:' + id),
      setGanttPane: (on: boolean, desc: any) => this.gtPaneEdit(!!p.spiderSource, on ? 'add' : 'toggle', on ? desc : 'd:' + desc.id),
      reviseProposal: (t: any, desc: any) => import('../agent/dashApp.ts').then(m => m.dashRevise(this, t, desc)), closeProposalEdit: () => this.setState({ dashEdit: null }),
    };
  },
  // Time–Cost playback clock: runs here, not in the Playback panel, so it keeps going (and the Gantt follows) on any tab.
  syncPlayClock(this: any): void {
    const tc = this.state.an.timecost || {};
    const ms = tc.playing ? tc.playMs || 900 : 0;
    if (ms === (this._playMs || 0)) return;
    clearInterval(this._playH); this._playH = null; this._playMs = ms;
    if (!ms) return;
    this._playH = setInterval(() => this.setState((s: any) => {
      const t = s.an.timecost || {};
      if (!t.playing) return null;
      const n = playTick(t.playT ?? 0, t.playEnd ?? 0, t.playStep || undefined);
      return { an: { ...s.an, timecost: { ...t, playT: n, playing: n < (t.playEnd ?? 0) } } };
    }), ms);
  },
  // Crash scenarios saved on the Time–Cost tab, as rows for the app scenario lists (Dashboard, Agent).
  crashScenRows(this: any): Array<Record<string, any>> {
    const b = this._tcBase; if (!b) return [];
    const tc = this.state.an.timecost || {};
    return listCrashScenarios(b.projectId, b.cid).map((sc: any) => ({
      key: sc.id, id: sc.id, name: '⚡ ' + sc.name, active: !!(tc.scenario && tc.scenario.id === sc.id && tc.scenario.project === b.project),
      when: new Date(sc.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      onClick: () => this.setState((s: any) => ({ tab: 'timecost', menu: null, sub: { ...s.sub, timecost: 'crash' }, an: { ...s.an, timecost: { ...(s.an.timecost || {}), openScenario: sc.id } } })),
    }));
  },
  // Analysis drill-downs: open the Gantt (activity view) filtered to these activity ids; the chip clears it.
  // `from` remembers the analysis screen that sent the drill-down, for the Gantt's 'Back to …' return chip.
  showInGantt(this: any, ids: string[] | null | undefined, label?: string): void {
    this.setState((s: any) => ({ tab: 'gantt', menu: null, gantt: { ...(s.gantt || {}), view: 'act', focus: { ids: [...new Set(ids || [])], label: label || '', from: ANALYSIS_TABS.includes(s.tab) ? { tab: s.tab, sub: (s.sub || {})[s.tab] || null } : null } } }));
  },
  ganttBack(this: any, from: { tab: string; sub?: string | null }): GanttBackChip {
    const areas = AREAS as Record<string, { label?: string; subs: Array<{ key: string; label: string }> }>;
    const sub = from.sub && (areas[from.tab] || { subs: [] }).subs.find(x => x.key === from.sub);
    return {
      label: tr('gantt.back_to', { label: from.sub === 'quality' ? 'DCMA' : sub ? sub.label : (areas[from.tab] || {}).label || from.tab }),
      onClick: () => this.setState((s: any) => ({ tab: from.tab, menu: null, sub: from.sub ? { ...s.sub, [from.tab]: from.sub } : s.sub, gantt: { ...(s.gantt || {}), focus: null } })),
    };
  },
  // The connected model provider as one chat call, or null when none is ready (the same gate the Agent tab uses).
  modelChatOf(this: any): ModelChatHandle | null {
    const ag = this.state.agent, prov = ag.model && ag.model.on ? activeProvider(ag.model) : null;
    if (!prov || !providerReady(prov) || !this.modelStore) return null;
    return { name: prov.name + ' · ' + prov.model, vision: hasVision(prov), chat: (system: string, messages: unknown[]) => this.modelStore.chat(prov.id, prov.model, system, messages).finally(() => this.refreshAiUsage()) };
  },
  // One context object for every analysis screen (shape documented in analysis/context.ts).
  analysisCtx(this: any, v: Record<string, any>): any {
    const st = this.state;
    const c = this._custom;
    return makeAnalysisContext({
      tab: st.tab, subState: st.sub, v, E: this.E, project: this.project, cpm: this.baseline, p6Cpm: this.p6Cpm(), healthCpm: this.cpmForView(), healthOpts: this.healthOpts(), plan: this.leveled,
      order: this.order, orderRule: this.orderRule, spiderLevel: this.project && this.project.spiderSource ? this.calcState().level : null,
      startDate: st.startDate, datasetKey: st.datasetKey,
      // Spider profile: the analysis CPM of every screen is the Spider minute CPM of the (live) Spider source: one CPM, no second calculation
      source: c && this.project && this.project.key === 'custom' ? { kind: c.kind, name: c.name, xer: c.xer || null, spider: this.spiderOn() && this.spiderStaleInfo() === null && this.project.spiderSource ? this.project.spiderSource : null } : null,
      calc: this.calcStamp(),
      // WF-T04: a schedule not saved as a version is named by its file, never the demo's rev labels or a bare dash
      realMeta: { name: v.switchLabel, rev: c && c.proj ? c.proj.label : c && c.name ? tr('ws.wfver.not_saved', { name: c.name }) : '—', dataDate: (c && c.meta && c.meta.dataDate) || st.startDate, source: c ? c.kind : st.datasetKey, p6Dates: (c && c.meta && c.meta.p6Dates) || null },
      go: (tab: string, sub?: string) => this.setState((s: any) => ({ tab, menu: null, sub: sub ? { ...s.sub, [tab]: sub } : s.sub })),
      an: st.an,
      setAn: (area: string, patch: any) => this.setState((s: any) => { const prev = s.an[area] || {}; return { an: { ...s.an, [area]: { ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) } } }; }),
      toast: (text: string) => this.toastUndo(text),
      showInGantt: this.showInGantt, pushUpdate: (kind: string, title: string, detail: string) => this.pushUpdate(kind, title, detail),
      selection: st.selection, select: (id: string | null) => this.setState({ selection: id || null }),
      proposeEdits: this.proposeFromAnalysis,
      modelChat: this.modelChatOf(),
      // the analysis strip's Open demo button (chosen demo, 1km road #5 by default, projects/demo.ts); null before the store is up
      openDemo: this.projApi && this.state.ready && demoChoice() === 'spider' ? () => openDemoProject(this) : null,
      refAgent: (ids: string[]) => this.setState((s: any) => ({ tab: 'agent', menu: null, agent: { ...s.agent, view: 'thread', draft: [String(s.agent.draft || '').trim(), ...ids.map(pillText)].filter(Boolean).join(' ') + ' ', draftRev: s.agent.draftRev + 1 } })),
      store: this.projApi ? {
        api: this.projApi, rows: st.projRows, open: this.projGo, reload: () => this.projLoad(), openId: c && c.proj ? c.proj.id : null, openCutoffId: c && c.proj ? c.proj.cutoffId : null, exportXer: (cid: string, pid: string) => this.openXerDialog(cid, pid),
        saveOpen: () => this.projSaveOpen(), importNext: () => this.projImportNextClick(),
      } : null, // WF-T04: the forensic screens' Save / Import version
      commit: (nextProject: any, label: string) => this.wsCommit(nextProject, label),
      undo: () => this.undo(),
      canUndo: !!this._undo,
    } as any);
  },
};
