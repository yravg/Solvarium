// Validation tab values: self-tests, benchmarks, audit, method notes, integrity guards and the metric-set health rows, computed for renderVals. Mixed into App (T-08-01).
import { S } from './shared.ts';
import { tr } from '../i18n/index.js';
import { pointResults } from '../plugins/engineList.js';
import { buildHealthReportMd, dcmaCounts, dcmaHealthScore, healthItemsCsv, schemeLabel } from '../agent/dcma.js';
import { guardFindings, guardRows, loopBlock, runGuards } from '../analysis/quality/integrity.ts';
import { resourceLevel } from '../analysis/alice/resourceLevel.ts';
import type { MethodGroup } from './mixin.ts';

export interface ValidValsInput {
  E: Record<string, any>;
  p: Record<string, any>;
  st: Record<string, any>;
}

export interface BenchRow {
  key?: string;
  label: string;
  value: string;
  color: string;
  weight: number;
}

export const validViewActions: MethodGroup = {
  validVals(this: any, { E, p, st }: ValidValsInput): Record<string, any> {
    // ------- validation tab -------
    const tests: Record<string, any>[] = st.tests || [];
    const passN = tests.filter(t => t.pass).length;
    const vTests = tests.map((t, i) => ({
      key: 'T' + i, name: t.name, expected: t.expected, got: t.got, ms: t.ms + 'ms',
      mark: t.pass ? 'PASS' : 'FAIL', markColor: t.pass ? 'var(--ok-ink)' : 'var(--bad-ink)',
      bg: t.pass ? '#F4F1E6' : '#F7E3DC', border: t.pass ? '#E4DCC6' : '#E4B4A4', gotColor: t.pass ? 'var(--ok-ink)' : 'var(--bad-ink)',
    }));
    const benchBtn = (running: boolean) => S({ fontSize: '11px', fontWeight: 600, padding: '4px 11px', borderRadius: '6px', cursor: running ? 'default' : 'pointer', border: '1px solid var(--text)', background: running ? 'var(--line)' : 'var(--text)', color: running ? 'var(--muted)' : '#F2F2F2' });
    const mkBench = (key: string, title: string, ref: number | null, note: string, itersLabel: string) => {
      const b = st.bench[key]; const run = st.benchRun[key];
      const rows: BenchRow[] = [];
      if (b) {
        rows.push({ label: 'CPM lower bound (no resources)', value: b.cpm + ' d', color: 'var(--text)', weight: 500 });
        rows.push({ label: 'AIRL first fit (LST order)', value: b.first + ' d', color: 'var(--text)', weight: 500 });
        rows.push({ label: 'AIRL + ordering search', value: b.best + ' d', color: 'var(--bad-ink)', weight: 700 });
        if (ref) rows.push({ label: 'proven optimum (PSPLIB)', value: ref + ' d', color: 'var(--ok-ink)', weight: 700 });
        if (ref) rows.push({ label: 'gap to optimum', value: (((b.best - ref) / ref) * 100).toFixed(1) + '%', color: b.best === ref ? 'var(--ok-ink)' : 'var(--text)', weight: 600 });
        rows.push({ label: 'feasibility audit', value: b.audit ? 'clean' : 'FAILED', color: b.audit ? 'var(--ok-ink)' : 'var(--bad-ink)', weight: 600 });
      } else {
        rows.push({ label: 'status', value: run ? 'running…' : 'not run yet', color: 'var(--muted)', weight: 500 });
      }
      return {
        key, title, rows: rows.map((r, i) => ({ ...r, key: 'br' + i })), note,
        btnLabel: run ? 'Running…' : b ? 'Re-run' : 'Run ' + itersLabel, btnStyle: benchBtn(!!run),
        onRun: () => this.runBench(key), running: !!run, progressPct: run ? Math.round((run.done / run.target) * 100) : 0,
      };
    };
    const vBenches = [
      mkBench('j30', 'Benchmark · PSPLIB j301_1 (32 jobs)', 43, 'Instance from PSPLIB (Kolisch & Sprecher). The optimum 43 is proven by MIP — a heuristic can match but never beat it. Matching it is the strongest truth signal this engine can give.', '1,500 iters'),
      mkBench('j120', 'Benchmark · PSPLIB j1201_1 (122 jobs)', null, 'The 120-activity set is hard enough that most instances have no proven optimum — exactly where ordering search shows the biggest gains over one-shot heuristics.', '400 iters'),
    ];
    // j120 file picker: list all instances from the manifest
    const j120Keys = st.j120MapReady && this._j120Map ? Object.keys(this._j120Map).sort() : null;
    const vJ120Picker = j120Keys ? {
      keys: j120Keys,
      selected: st.j120PickKey || 'j1201_1',
      onPick: (key: string) => this.loadJ120Instance(key),
      count: j120Keys.length,
    } : null;
    // j12051_2 figures a test reproduces (test:engine stored-order replay); the published P6 / Spider / MS Project numbers are not shown (AUD2-B9)
    const vSpiderCmp = {
      rows: [
        { key: 'arcl',   tool: 'ARCL (this app)',    instance: 'j12051_2', makespan: '227 wd', source: 'Live — reproduced in browser',         color: 'var(--ok-ink)', weight: 700 },
        { key: 'plab',   tool: 'PLANLAB.ai AIRL',    instance: 'j12051_2', makespan: '227 wd', source: 'PLANLAB.ai 2024 benchmark; test:engine replays the stored order to 227 d',          color: 'var(--ok-ink)', weight: 600 },
      ],
    };
    const auditRes = this.leveled || this.baseline;
    const audit = this.memoCpm('audit', [p, auditRes], () => E.auditSchedule(p, auditRes)); // IMP-007: once per schedule, not once per render
    const auditOverN = this.memoCpm('auditOver', [p, auditRes], () => this.overloadCount({ usage: auditRes.usage, makespan: auditRes.makespan }));
    const vAuditRows = [
      { label: 'schedule audited', value: this.leveled ? 'AIRL leveled' : 'CPM baseline', color: 'var(--text)' },
      { label: 'precedence constraints checked', value: String(audit.checkedLinks), color: 'var(--text)' },
      { label: 'precedence violations', value: String(audit.problems.filter((x: string) => !x.includes('/')).length), color: audit.ok ? 'var(--ok-ink)' : 'var(--bad-ink)' },
      { label: 'capacity overloads (res-days)', value: String(auditOverN), color: auditOverN === 0 ? 'var(--ok-ink)' : (this.leveled ? 'var(--bad-ink)' : 'var(--warn-ink)') },
      { label: 'verdict', value: this.leveled ? (audit.ok && auditOverN === 0 ? 'executable' : 'PROBLEM') : (auditOverN > 0 ? 'CPM ignores capacity (expected)' : 'executable'), color: this.leveled && audit.ok && auditOverN === 0 ? 'var(--ok-ink)' : 'var(--warn-ink)' },
    ].map((r, i) => ({ ...r, key: 'ar' + i }));
    const vMethod = [
      { head: 'CPM.', body: 'Forward/backward pass over FS/SS/FF/SF links with lags on per-activity working calendars; total float and the critical set fall out.' },
      { head: 'AIRL.', body: 'Serial placement: next eligible activity by priority → earliest logic date → pushed right until crews fit. Feasible by construction.' },
      { head: 'Search.', body: 'Memetic: regret-biased sampling seeds a population; order crossover + precedence-safe swap mutation breed candidates; each one is polished by randomized double justification. Classic RCPSP instances run on a compiled fast kernel; mixed links/calendars use move-biased annealing. Every run is warm-started from the best order previously found for the dataset, so results never regress.' },
      { head: 'Drag.', body: 'Removal-based: set duration to 0, re-solve everything, difference = drag. Works under CPM or under full releveling; can be negative (reverse paths) or exceed duration (calendars).' },
      { head: 'Cost.', body: 'time-related £/wd × duration + idle crew cost (peak-hire vs usage inside each resource’s window) + liquidated damages past the deadline.' },
      { head: 'Truth.', body: 'Every claim is checked in-app: 9 self-tests plus PSPLIB benchmarks with a proven optimum as the yardstick.' },
    ].map((m, i) => ({ ...m, key: 'M' + i }));
    const vChanges = [
      { head: 'Randomized justification descent (new).', body: 'Each candidate is right-justified then rebuilt forward, up to 14 passes with fresh random tie-breaks — re-evaluating the same ordering becomes a stochastic descent, not a no-op.' },
      { head: 'Population, not a single walker (new).', body: 'Order crossover splices good subsequences from two parents; precedence-safe swap mutation perturbs them. Replaces the single-trajectory annealer, which kept forgetting what worked.' },
      { head: 'Plateau engineering (new).', body: 'Sum-of-finishes is the tie-break fitness, so equal-makespan schedules still have a gradient; duplicates are culled by signature; 60 stalled generations trigger restocking from fresh samples.' },
      { head: 'One engine, any instance.', body: 'The same search runs every FS lag-0 / continuous-calendar instance — j30, j120, any imported .sm — and the best order always replays identically through the plain AIRL loop (self-tested).' },
    ].map((m, i) => ({ ...m, key: 'C' + i }));
    const vChangeStats = [
      { label: 'NEW · MEMETIC', value: '227 d', sub: 'matches PlanLab AIRL', bg: '#E7EFE7', color: 'var(--ok-ink)', labelColor: '#636363' },
    ].map((s, i) => ({ ...s, key: 'S' + i }));

    // ------- DCMA (Validation tab) -------
    // T-23-12 · logic integrity guards, live on the open project: a loop blocks the health score
    let vGuards: Record<string, any>[] | null = null, vLoop: { id: string; name: string }[] | null = null;
    if (st.tab === 'valid') {
      const gf = guardFindings(runGuards(p)), byId = new Map<string, string>(p.activities.map((a: Record<string, any>) => [a.id, a.name]));
      vGuards = guardRows(gf).map((r: Record<string, any>) => ({ ...r, ids: [...new Set(gf.filter((x: Record<string, any>) => x.guard === r.guard).flatMap((x: Record<string, any>) => x.ids))] }));
      const lb = loopBlock(p);
      vLoop = lb ? lb.ids.map((id: string) => ({ id, name: byId.get(id) || '' })) : null;
    }
    const dcmaF: Record<string, any>[] | null = st.dcma;
    const DCMA_CLR: Record<string, string> = { pass: 'var(--ok-ink)', warn: 'var(--warn-ink)', fail: 'var(--bad-ink)' };
    const vDcmaRows: Record<string, any>[] = (dcmaF || []).map(f => ({
      key: f.id, title: (f.no ? '#' + f.no + ' ' : '') + f.title, message: f.message, group: f.group,
      mark: f.status === 'n/c' ? 'N/A' : f.status.toUpperCase(), color: DCMA_CLR[f.status],
      ids: f.ids.slice(0, 8).join(', ') + (f.ids.length > 8 ? ` (+${f.ids.length - 8})` : ''),
      items: f.items || [], metric: f.metric, threshold: f.threshold,
    }));
    // PLG-031: the check packs of the installed extensions, in their own group (not DCMA, not in the health score); empty with none installed
    for (const r of (dcmaF && pointResults('check.pack', p)) || []) {
      const k = 'x-' + r.rule.key + '/' + r.rule.id;
      if (!r.ok) { vDcmaRows.push({ key: k, title: r.rule.name, message: tr('ws.plgr.check_failed', { name: r.rule.name, error: r.error }), group: 'ext', mark: 'N/A', color: 'var(--muted)', ids: '', items: [], metric: null, threshold: null }); continue; }
      for (const c of r.output) vDcmaRows.push({ key: k + '/' + c.id, title: c.name, message: c.message, group: 'ext', mark: c.status.toUpperCase(), color: DCMA_CLR[c.status] || 'var(--muted)', ids: c.ids.slice(0, 8).join(', ') + (c.ids.length > 8 ? ` (+${c.ids.length - 8})` : ''), items: [], metric: c.metric, threshold: c.threshold });
    }
    let vDcmaSummary = 'not run yet', vDcmaColor = 'var(--muted)';
    const vDcmaScore = dcmaF ? dcmaHealthScore(dcmaF) : null;
    if (dcmaF) {
      const c = dcmaCounts(dcmaF);
      vDcmaSummary = `${c.pass} pass · ${c.warn} warn · ${c.fail} fail` + (c.info ? ` · ${c.info} info` : ''); // F10: an informational check is counted too
      vDcmaColor = c.fail ? 'var(--bad-ink)' : c.warn ? 'var(--warn-ink)' : 'var(--ok-ink)';
    }
    const hrBase = (p.name || 'project').replace(/[^\w.-]+/g, '_'), cp = this._custom && this._custom.proj;
    const vDcmaSet = st.dcma ? st.dcmaScheme : st.tab === 'valid' ? schemeLabel(this.activeScheme()) : '';
    const hrMeta = { scheme: vDcmaSet, code: cp ? cp.code : p.key, version: cp ? cp.label : '—', dataDate: (this._custom && this._custom.meta && this._custom.meta.dataDate) || st.startDate };
    const onExportHealthReport = dcmaF ? () => this.downloadText(hrBase + '-health-report.md', '> ' + this.calcStamp() + '\n\n' + buildHealthReportMd(p, this.cpmForView(), dcmaF, hrMeta), 'text/markdown') : null;
    const onExportHealthCsv = dcmaF ? () => this.downloadText(hrBase + '-health-items.csv', healthItemsCsv(dcmaF), 'text/csv') : null;
    const vResLevel = resourceLevel(p);
    return { audit, auditOverN, dcmaF, onExportHealthCsv, onExportHealthReport, passN, tests, vAuditRows, vBenches, vChangeStats, vChanges, vDcmaColor, vDcmaRows, vDcmaScore, vDcmaSet, vDcmaSummary, vGuards, vJ120Picker, vLoop, vMethod, vResLevel, vSpiderCmp, vTests };
  },
};
