import {
  E, obj, out, str, int, num, bool, arr,
  PROJECT, ENGINE, CHANGE, ann, load, stage, plan, planOut, applyChanges, editRow,
} from './tools.mjs';
import {
  evaluateProjectValue,
  diffProjectValue,
  computeActivityValueImpact,
  evaluateValueDistribution,
  attributeValueDelta,
  optimizeValue,
  computeSdpmLifecycleState,
} from '../../app/src/analysis/value/valueFunction.js';
import { fixTargets, bufferState, trendPoint } from '../../app/src/workspace/logic/riskTargets.js';

const SINCE = '1.8.0';
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function buildSpecOverrides(p, args) {
  const f222 = (p && p.ext && p.ext.F222) || {};
  const o = { ...f222 };
  if (args.projection) o.projection = args.projection;
  if (args.valuePerDay != null) o.valuePerDay = args.valuePerDay;
  if (args.targetConfidence != null) o.targetConfidence = args.targetConfidence;
  if (args.targetFinishWd != null) o.targetFinishWd = args.targetFinishWd;
  if (args.baselineFinishWd != null) o.baselineFinishWd = args.baselineFinishWd;
  if (args.seed != null) o.seed = args.seed;
  if (args.iterations != null) o.mcIterations = args.iterations;
  return o;
}

function planWithTf(p, res, engine, rec) {
  const cpm = engine === 'cpm' ? res : E.solveCPM(p);
  const span = res.makespanWd ?? res.makespan ?? 0;
  const tf = res.TF
    ? res.TF
    : Object.fromEntries((p.activities || []).map((a) => {
      const f = res.F && res.F[a.id] != null ? res.F[a.id] : span;
      return [a.id, Math.max(0, span - f)];
    }));
  return { ...res, ok: true, makespan: res.makespan, makespanWd: span, TF: (engine === 'cpm' && cpm && cpm.TF) || tf };
}

const WATERFALL_BAR = out({
  key: str('component key'),
  label: str('component label'),
  delta: num('signed dollar contribution'),
}, ['key', 'label', 'delta']);

const DRIVER_OUT = out({
  id: str('activity id'),
  name: str('activity name'),
  deltaDragWd: num('change in DRAG working days'),
  deltaCi: num('change in criticality index'),
  deltaPDragWd: num('change in pDRAG working days'),
  deltaV: num('attributed value delta ($)'),
}, ['id', 'name', 'deltaDragWd', 'deltaCi', 'deltaPDragWd', 'deltaV']);

export const valueTools = [
  {
    name: 'solv.value.evaluate',
    since: SINCE,
    title: 'Evaluate schedule value & SDPM distribution',
    annotations: ann.RO,
    description: 'Deterministically evaluate Client NPV, Contractor Margin, and Joint Project Value plus seeded Monte Carlo E[V], P50/P80, P(target), and SDPM buffer consumption on a staged schedule without mutating it.',
    input: obj({
      project: PROJECT,
      engine: ENGINE,
      projection: { type: 'string', enum: ['client', 'contractor', 'joint'], default: 'joint', description: 'Value projection lens' },
      valuePerDay: num('Commercial value of 1 day ($/d)', { minimum: 0 }),
      targetConfidence: num('Required SDPM target confidence (0.5..0.99)', { minimum: 0.5, maximum: 0.99 }),
      targetFinishWd: num('Optional fixed target finish (working days)', { minimum: 0 }),
      baselineFinishWd: num('Optional fixed baseline finish (working days)', { minimum: 0 }),
      iterations: int('Seeded Monte Carlo iterations', { minimum: 20, maximum: 500, default: 160 }),
      seed: int('Deterministic PRNG seed', { minimum: 0, maximum: 2147483647, default: 20261218 }),
      dryRun: bool('Read-only evaluation on an in-memory copy (--dry-run)', true),
    }, ['project']),
    output: out({
      project: PROJECT,
      dryRun: { type: 'boolean' },
      proposeOnly: { type: 'boolean' },
      plan: { type: 'object' },
      projection: str('active projection'),
      finishWd: num('forecast finish (working days)'),
      baselineWd: num('baseline finish (working days)'),
      targetWd: num('target finish (working days)'),
      valuePerDay: num('commercial value per day ($/d)'),
      value: num('active projection value ($)'),
      projections: { type: 'object' },
      components: { type: 'object' },
      distribution: { type: 'object' },
    }, ['project', 'dryRun', 'proposeOnly', 'projection', 'value', 'projections', 'distribution']),
    run(a, { ws }) {
      const { rec, p } = load(ws, a.project);
      const res = plan(p, a.engine, rec);
      const pl = planWithTf(p, res, a.engine, rec);
      const spec = buildSpecOverrides(p, a);
      const dist = evaluateValueDistribution(p, pl, spec, { iterations: a.iterations, seed: a.seed });
      const ev = evaluateProjectValue(p, pl, { ...spec, baselineFinishWd: dist.baselineWd, targetFinishWd: dist.targetWd });
      const { bins: _bins, ...distSummary } = dist;
      return {
        project: a.project,
        dryRun: true,
        proposeOnly: true,
        plan: planOut(rec, res, a.engine),
        projection: ev.projection,
        finishWd: ev.finishWd,
        baselineWd: dist.baselineWd,
        targetWd: dist.targetWd,
        valuePerDay: ev.valuePerDay,
        value: ev.value,
        projections: ev.projections,
        components: ev.components,
        distribution: distSummary,
      };
    },
  },
  {
    name: 'solv.value.pdrag',
    since: SINCE,
    title: 'Probabilistic DRAG & Value-Criticality (pDRAG)',
    annotations: ann.RO,
    description: 'Compute deterministic 5-step Value-Based Planning activity impact: DRAG, Criticality Index (CI), pDRAG = CI × DRAG, ΔV = pDRAG × Vd, 1-day acceleration net ROI, and activity buffer share in days and hours.',
    input: obj({
      project: PROJECT,
      engine: ENGINE,
      valuePerDay: num('Override commercial value per day ($/d)', { minimum: 0 }),
      criticalOnly: bool('Return only value-critical activities', false),
      limit: int('Maximum activities to return', { minimum: 1, maximum: 5000, default: 100 }),
      dryRun: bool('Read-only calculation (--dry-run)', true),
    }, ['project']),
    output: out({
      project: PROJECT,
      dryRun: { type: 'boolean' },
      engine: str('cpm or airl'),
      valuePerDay: num('value per day ($/d)'),
      totalPDragWd: num('sum of pDRAG across all activities (wd)'),
      totalDeltaV: num('sum of value impact ($)'),
      totalRows: int('matching activity count'),
      rows: arr(out({
        id: str('activity id'),
        name: str('activity name'),
        wbs: str('wbs'),
        durWd: num('duration (wd)'),
        tfWd: num('total float (wd)'),
        dragWd: num('DRAG (wd)'),
        ci: num('criticality index (0..1)'),
        pDragWd: num('probabilistic DRAG (wd)'),
        valuePerDay: num('Vd ($/d)'),
        deltaV: num('expected value impact ($)'),
        crashCost: num('estimated crash budget ($)'),
        accelNetRoi: num('1-day acceleration net payoff ($)'),
        bufferShareWd: num('activity buffer share (wd)'),
        bufferHours: num('activity buffer share (hours)'),
        isValueCritical: { type: 'boolean' },
      }, ['id', 'name', 'dragWd', 'ci', 'pDragWd', 'deltaV', 'bufferHours'])),
    }, ['project', 'dryRun', 'valuePerDay', 'totalPDragWd', 'totalDeltaV', 'rows']),
    run(a, { ws }) {
      const { rec, p } = load(ws, a.project);
      const res = plan(p, a.engine, rec);
      const pl = planWithTf(p, res, a.engine, rec);
      const ids = new Set(p.activities.map((x) => x.id));
      const order = rec.order && rec.order.length === ids.size ? rec.order : undefined;
      let dragMap;
      try {
        const dt = E.computeDragTable(p, { mode: a.engine, order });
        dragMap = Object.fromEntries(((dt && dt.rows) || []).map((r) => [r.id, Number(r.dragWd ?? r.drag ?? 0)]));
      } catch (_e) {
        dragMap = undefined;
      }
      const spec = buildSpecOverrides(p, a);
      const imp = computeActivityValueImpact(p, pl, spec, dragMap ? { dragMap } : {});
      const hpd = Number(p.hoursPerDay) || 8;
      const enriched = imp.rows
        .filter((r) => !a.criticalOnly || r.isValueCritical)
        .map((r) => ({ ...r, bufferHours: round2(r.bufferShareWd * hpd) }));
      return {
        project: a.project,
        dryRun: true,
        engine: a.engine,
        valuePerDay: imp.valuePerDay,
        totalPDragWd: imp.totalPDragWd,
        totalDeltaV: imp.totalDeltaV,
        totalRows: enriched.length,
        rows: enriched.slice(0, a.limit),
      };
    },
  },
  {
    name: 'solv.value.whatif_rank',
    since: SINCE,
    title: 'Rank counterfactual What-If branches by Expected Value',
    annotations: ann.STAGE,
    description: 'Generate and rank counterfactual schedule recovery branches (top-pDRAG acceleration, RCPSP-RL resequencing, second-shift crew, plus optional candidate changesets) by Expected Value E[V] with reconciled 6-bar value waterfalls and top-5 Why ΔV? drivers. Enforces propose-only / --dry-run by default: the source staged project is never mutated.',
    input: obj({
      project: PROJECT,
      engine: ENGINE,
      projection: { type: 'string', enum: ['client', 'contractor', 'joint'], default: 'joint' },
      valuePerDay: num('Override commercial value per day ($/d)', { minimum: 0 }),
      seed: int('Deterministic PRNG seed', { minimum: 0, maximum: 2147483647, default: 20261218 }),
      schedules: int('RCPSP-RL candidate schedule budget', { minimum: 16, maximum: 2000, default: 64 }),
      candidates: arr(obj({
        id: str('Candidate branch id', { minLength: 1, maxLength: 64 }),
        label: str('Candidate branch label', { minLength: 1, maxLength: 120 }),
        changes: arr(CHANGE, 'Proposed schedule changes', { minItems: 1, maxItems: 100 }),
        extraDirectCost: num('Direct or crash spend ($)', { minimum: 0, default: 0 }),
      }, ['id', 'label', 'changes']), 'Optional candidate changesets evaluated alongside engine branches', { maxItems: 32, default: [] }),
      dryRun: bool('Propose-only preview (--dry-run): evaluate on copies without staging any project', true),
      stageBest: bool('When dryRun is false, stage the highest-value non-baseline candidate as a child project (never mutates source)', false),
    }, ['project']),
    output: out({
      project: PROJECT,
      dryRun: { type: 'boolean' },
      proposeOnly: { type: 'boolean' },
      stagedProject: { type: ['string', 'null'] },
      bestBranchId: str('top-ranked branch id'),
      baselineValue: num('baseline joint value ($)'),
      baselineExpectedV: num('baseline E[V] ($)'),
      branches: arr(out({
        rank: int('1-based rank'),
        id: str('branch id'),
        label: str('branch label'),
        strategy: str('strategy kind'),
        engine: str('solver engine'),
        verified: { type: 'boolean' },
        finishWd: num('forecast finish (wd)'),
        extraDirectCost: num('direct/crash cost ($)'),
        jointValue: num('deterministic joint value ($)'),
        expectedV: num('Monte Carlo expected value E[V] ($)'),
        deltaExpectedV: num('E[V] delta vs baseline ($)'),
        pTarget: num('SDPM target hit probability (%)'),
        bufferConsumedPct: num('SDPM buffer consumed (%)'),
        waterfall: out({
          baseV: num('base joint value'),
          altV: num('branch joint value'),
          deltaV: num('joint deltaV'),
          sumBars: num('sum of 6 additive bars'),
          reconciled: { type: 'boolean' },
          bars: arr(WATERFALL_BAR),
        }, ['baseV', 'altV', 'deltaV', 'reconciled', 'bars']),
        drivers: arr(DRIVER_OUT),
        proposedEdits: arr({ type: 'object' }),
      }, ['rank', 'id', 'label', 'verified', 'finishWd', 'jointValue', 'expectedV', 'waterfall', 'drivers'])),
    }, ['project', 'dryRun', 'proposeOnly', 'stagedProject', 'bestBranchId', 'branches']),
    run(a, { ws }) {
      const { rec, p } = load(ws, a.project);
      const baseRes = plan(p, a.engine, rec);
      const basePlan = planWithTf(p, baseRes, a.engine, rec);
      const baseSpec0 = buildSpecOverrides(p, a);
      const baseDist = evaluateValueDistribution(p, basePlan, baseSpec0, { iterations: 80, seed: a.seed });
      const anchorSpec = { ...baseSpec0, baselineFinishWd: baseDist.baselineWd, targetFinishWd: baseDist.targetWd };
      const baseEval = evaluateProjectValue(p, basePlan, anchorSpec);
      const opt = optimizeValue(p, anchorSpec, { basePlan, schedules: a.schedules });

      const copyByBranch = new Map();
      const scored = opt.branches.map((br) => {
        const brPlan = { ...basePlan, makespan: br.finishWd, makespanWd: br.finishWd };
        const dist = evaluateValueDistribution(p, brPlan, { ...anchorSpec, extraDirectCost: br.extraDirectCost }, { iterations: 80, seed: a.seed });
        return {
          id: br.id,
          label: br.label,
          strategy: br.strategy,
          engine: br.engine,
          verified: !!br.verified,
          finishWd: br.finishWd,
          extraDirectCost: br.extraDirectCost,
          jointValue: br.eval.projections.joint.value,
          expectedV: dist.expectedV,
          deltaExpectedV: round2(dist.expectedV - baseDist.expectedV),
          pTarget: dist.pTarget,
          bufferConsumedPct: dist.bufferConsumedPct,
          waterfall: br.diff,
          drivers: br.drivers || [],
          proposedEdits: [],
        };
      });

      for (const cand of a.candidates || []) {
        const { edits, after } = applyChanges(p, rec, cand.changes);
        const cRes = plan(after, a.engine, rec);
        const cPlan = planWithTf(after, cRes, a.engine, rec);
        const cSpec = { ...anchorSpec, extraDirectCost: cand.extraDirectCost || 0 };
        const cEval = evaluateProjectValue(after, cPlan, cSpec);
        const cDist = evaluateValueDistribution(after, cPlan, cSpec, { iterations: 80, seed: a.seed });
        const wf = diffProjectValue(baseEval, cEval);
        const drivers = attributeValueDelta(p, basePlan, cPlan, cSpec);
        copyByBranch.set(cand.id, { after, label: cand.label, edits });
        scored.push({
          id: cand.id,
          label: cand.label,
          strategy: 'changeset',
          engine: a.engine,
          verified: true,
          finishWd: cEval.finishWd,
          extraDirectCost: cand.extraDirectCost || 0,
          jointValue: cEval.projections.joint.value,
          expectedV: cDist.expectedV,
          deltaExpectedV: round2(cDist.expectedV - baseDist.expectedV),
          pTarget: cDist.pTarget,
          bufferConsumedPct: cDist.bufferConsumedPct,
          waterfall: wf,
          drivers,
          proposedEdits: edits.map(editRow),
        });
      }

      scored.sort((x, y) => (y.expectedV - x.expectedV) || (y.jointValue - x.jointValue) || x.id.localeCompare(y.id));
      const ranked = scored.map((br, idx) => ({ rank: idx + 1, ...br }));
      const dry = a.dryRun !== false;
      let stagedProject = null;
      if (!dry && a.stageBest && ranked[0]) {
        const hit = copyByBranch.get(ranked[0].id);
        if (hit) {
          stagedProject = stage(ws, hit.after, {
            name: hit.label,
            format: rec.format,
            startDate: rec.startDate,
            dataDate: rec.dataDate,
            parent: a.project,
            note: 'value.whatif_rank (' + ranked[0].id + ')',
          }).id;
        }
      }
      return {
        project: a.project,
        dryRun: dry,
        proposeOnly: true,
        stagedProject,
        bestBranchId: ranked[0] ? ranked[0].id : 'B0_Baseline',
        baselineValue: baseEval.projections.joint.value,
        baselineExpectedV: baseDist.expectedV,
        branches: ranked,
      };
    },
  },
  {
    name: 'solv.sdpm.fever_status',
    since: SINCE,
    title: 'SDPM Fever Chart, Buffer Consumption & Success Probability',
    annotations: ann.RO,
    description: 'Compute fixed-target Success Driven Project Management (SDPM) buffer consumption %, fever zone (ok / watch / over), schedule and cost target success probabilities P(T <= T*) and P(C <= C*), fever trajectory points, and COD/RFSU milestone gates.',
    input: obj({
      project: PROJECT,
      engine: ENGINE,
      targetConfidence: num('Required SDPM target confidence (0.5..0.99)', { minimum: 0.5, maximum: 0.99, default: 0.75 }),
      targetFinishWd: num('Optional fixed target finish (working days)', { minimum: 0 }),
      baselineFinishWd: num('Optional fixed baseline finish (working days)', { minimum: 0 }),
      iterations: int('Seeded Monte Carlo iterations', { minimum: 20, maximum: 500, default: 160 }),
      seed: int('Deterministic PRNG seed', { minimum: 0, maximum: 2147483647, default: 20261218 }),
      dryRun: bool('Read-only SDPM fever check (--dry-run)', true),
    }, ['project']),
    output: out({
      project: PROJECT,
      dryRun: { type: 'boolean' },
      feverZone: str('ok | watch | over'),
      scopePct: num('completed scope (%)'),
      forecastFinishWd: num('current forecast finish (wd)'),
      baselineFinishWd: num('baseline finish (wd)'),
      targetFinishWd: num('fixed target finish (wd)'),
      recommendedReserveWd: num('recommended time reserve (wd)'),
      bufferTotalWd: num('total schedule buffer (wd)'),
      bufferConsumedWd: num('consumed schedule buffer (wd)'),
      bufferConsumedPct: num('consumed schedule buffer (%)'),
      finishSuccessProb: num('probability of meeting finish target (%)'),
      costSuccessProb: num('probability of meeting cost target (%)'),
      expectedValue: num('expected project value E[V] ($)'),
      jointValue: num('deterministic joint project value ($)'),
      feverPoints: arr({ type: 'object' }),
      milestones: arr({ type: 'object' }),
      stages: arr({ type: 'object' }),
    }, ['project', 'dryRun', 'feverZone', 'bufferConsumedPct', 'finishSuccessProb', 'costSuccessProb', 'expectedValue']),
    run(a, { ws }) {
      const { rec, p } = load(ws, a.project);
      const res = plan(p, a.engine, rec);
      const pl = planWithTf(p, res, a.engine, rec);
      const spec = buildSpecOverrides(p, a);
      const life = computeSdpmLifecycleState(p, pl, spec, { iterations: a.iterations, seed: a.seed });
      let costProb = life.dist.pTarget;
      try {
        const fixed = fixTargets(p, { prob: Math.round(a.targetConfidence * 100) });
        const tp = trendPoint(p, fixed);
        const bs = bufferState(fixed, p, 'project');
        if (tp && Number.isFinite(tp.costProb)) costProb = round2(tp.costProb);
        void bs;
      } catch (_e) {
        costProb = life.dist.pTarget;
      }
      return {
        project: a.project,
        dryRun: true,
        feverZone: life.dist.bufferZone,
        scopePct: life.evalNow.scopePct,
        forecastFinishWd: life.evalNow.finishWd,
        baselineFinishWd: life.dist.baselineWd,
        targetFinishWd: life.dist.targetWd,
        recommendedReserveWd: life.dist.recommendedReserveWd,
        bufferTotalWd: life.dist.bufferTotalWd,
        bufferConsumedWd: life.dist.bufferConsumedWd,
        bufferConsumedPct: life.dist.bufferConsumedPct,
        finishSuccessProb: life.dist.pTarget,
        costSuccessProb: costProb,
        expectedValue: life.dist.expectedV,
        jointValue: life.evalNow.projections.joint.value,
        feverPoints: life.feverPoints,
        milestones: life.milestones,
        stages: life.stages,
      };
    },
  },
];
