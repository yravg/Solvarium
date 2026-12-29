import { engineApi } from '../../engine/engineApi.js';
import { runSlvScaleBench } from '../../engine/slvBench.ts';
import { computeDragTable, makeCalendar, solveCPM } from '../../engine/engine.js';
import { runGuards } from '../quality/integrity.ts';
import { constraintFloat, negativeFloatGroups, type FloatDiagSchedule } from '../quality/floatDiag.ts';
import { scheduleOf } from '../quality/schedule.ts';
import { measuredMile } from '../forensics/measuredMile.ts';
import { collapse, type CollapsedActivity, type CollapsedRevision } from '../forensics/collapsed.ts';
import { checkMatrix, spearman } from '../risk/correlate.ts';
import { monthlyWorkability, waitingTime } from '../risk/weather.ts';
import { detectShape, tailAnalysis } from '../risk/qsra.ts';
import { costTornado, histogram } from '../risk/sensitivity.ts';
import { ldSummary, ldHistogram, ldMoneyHistogram, ldDelayCurve, ldTradeoff } from '../risk/exposure.ts';
import { costSummary, costHistogram, jcl, lateBuckets } from '../risk/jcl.ts';
import { acumenSummary, acumenHistogram } from '../risk/acumen.ts';
import { scheduleContingency } from '../risk/contingency.ts';
import { paretoOptimal, type SolutionRecord } from '../optimize/solutionSet.ts';
import { stockCheck, cashCheck, type AliceMaterialProject, type AliceScheduleResult } from '../alice/materials.ts';
import { manpowerPeak } from '../reports/controlKpis.ts';
import { areaResult, type SpiderArea } from '../risk/spiderRisk.ts';
import { earnedScheduleAt, FLOAT_BANDS, bandOf } from '../forensics/trend.ts';
import { computeWbsTreeRollups, type WbsProjectLike, type WbsCpmLike } from '../wbs/wbsRollups.ts';
import { tightenFloat, type NetworkMeta } from '../../schedgen/generate/network.ts';
import { seedClassifier, classifyBatch } from '../../schedgen/learn/classify.ts';
import { inverseBatch, normInvBatch, normCdfBatch } from '../risk/sample.ts';
import { weatherDowntime } from '../xlg/weather.ts';
import { buildKernel, type CpmKernelOk } from '../risk/cpmKernel.ts';
import { aon, findLoop } from '../timecost/network.ts';
import { curveStats, learning } from '../xlg/rateProfile.ts';
import { compareCurve } from '../risk/benchmark.ts';
import { evaluateValueDistributionSamples } from '../value/valueFunction.js';
import { computeProgressSnapshots, threePoint } from '../../schedgen/generate/progress.ts';
import { computeFullBaselineEvm } from '../baselines/baselineSync.ts';
import { runDcma14 } from '../quality/dcma14.ts';
import { plannedCurve, actualCurve, forecastCurve, spoolCurve, type DsvDashStep } from '../xlg/dsvDash.ts';
import { mergeSegmentsSummary, orderOf, workDaysBatch } from '../parity/spiderFloats.ts';
import { computeNetMetrics } from '../../schedgen/learn/features.ts';
import { computeRealismDurFit } from '../../schedgen/eval/realism.ts';
import { costReport } from '../alice/costReport.ts';
import { sCurve as plvSCurve, vesselTimePlv, type PlvLineSpec, type PlvProgressEvent, type PlvLogRow } from '../xlg/plvDash.ts';
import { vesselUtilisation, type VesselTrackEntry } from '../xlg/vesselUse.ts';
import { vesselTime as hlvVesselTime, type HlvVesselTimeRow, TIME_CLASSES as HLV_TIME_CLASSES } from '../xlg/hlvDash.ts';
import { utmToLatLonBatch, distanceTable } from '../xlg/tracks.ts';
import { buildCalendar } from '../../schedgen/generate/calendar.ts';
import { rngOf } from '../../schedgen/rng.ts';
import {
  classRollup as stdCoreClassRollup,
  dayCheck as stdCoreDayCheck,
  ledger as stdCoreLedger,
  opMinutes as stdCoreOpMinutes,
  toDate as stdCoreToDate,
} from '../xlg/stdCore.ts';
import {
  evalChecks as rulesApplyEvalChecks,
  ldTotal as rulesApplyLdTotal,
  riskRun as rulesApplyRiskRun,
} from '../xlg/rulesApply.ts';
import {
  kmQty as rulesStdKmQty,
  sectionCounts as rulesStdSectionCounts,
  validate as rulesStdValidate,
} from '../xlg/rulesStd.ts';
import {
  computeActivityCriticalPath as p6EditCriticalPath,
  previewDissolveActivity as p6EditPreviewDissolve,
} from '../p6edit/p6EditOps.ts';
import { priceCuts as accelPriceCuts, snapPicks as accelSnapPicks } from '../timecost/accel.ts';
import { proposeCleanse } from '../quality/cleanse.ts';
import { scoreSubmission, topRiskCount } from '../reports/portfolio.ts';
import { computeForensicDelaySplit } from '../value/handoverDelay.ts';
import { computeSimpleKpis, computeStatusPack } from '../reports/simpleBrief.ts';
import { periodMetrics } from '../forensics/monthly.ts';
import { matchActivities } from '../forensics/diff.ts';
import { scoreOf as ribbonScoreOf, ribbonOrder } from '../quality/ribbon.ts';
import { addWd as eotAddWd, wdBetweenIso as eotWdBetween, registerTotals as eotRegisterTotals } from '../forensics/eot.ts';
import { planChanges as halfStepPlanChanges } from '../forensics/halfStep.ts';
import { p6Certificates } from '../parity/certify.ts';
import { hourKernelFor } from '../risk/hourKernel.ts';
import { interruptGeometry } from '../gantt/interrupt.ts';
import { statusUpdate } from '../progress/status.ts';
import { scenarioMap } from '../risk/threeScenarios.ts';
import { metricsOf as solMetricsOf } from '../optimize/solutionMetrics.ts';
import {
  revisionCompare as xlgBookRevisionCompare,
  ripplePreview as xlgBookRipplePreview,
} from '../xlg/xlgBook.ts';
import {
  freeFloats as ganttFreeFloats,
  resourceDependencies as ganttResourceDeps,
  splitGaps as ganttSplitGaps,
} from '../gantt/layers.ts';
import {
  alignDay as ganttAlignDay,
  nonWorkBands as ganttNonWorkBands,
  projectMonth as ganttProjectMonth,
} from '../gantt/timescale.ts';
import { mapRegister as riskMapRegister } from '../risk/registerMap.ts';
import {
  applyActivityProgressBatch as pmApplyBatch,
  effectiveProgressBatch as pmEffectiveBatch,
} from '../progress/progressModel.ts';
import {
  previewUpdateProgress as p6PreviewUpdateProgress,
  progressLinePoints as p6ProgressLinePoints,
  recalculateAssignmentCosts as p6RecalcAsgCosts,
  spotlightActivities as p6SpotlightActivities,
} from '../progress/p6Progress.ts';
import {
  p6DayBatch,
  p6DeltaBatch,
  p6ProjectFinish,
} from '../p6dates/p6dates.ts';
import {
  balanceDays as plvBalanceDays,
  lineQuantity as plvLineQuantity,
  production as plvProduction,
  specialOps as plvSpecialOps,
} from '../xlg/stdPlv.ts';
import {
  downtimeFlags as hlvDowntimeFlags,
  hookup as hlvStdHookup,
  liftRegister as hlvStdLiftRegister,
  limitWindows as hlvLimitWindows,
  pileRegister as hlvPileRegister,
  weightedWbs as hlvWeightedWbs,
} from '../xlg/stdHlv.ts';
import {
  diveLog as dsvStdDiveLog,
  simopsConflicts as dsvSimopsConflicts,
  spoolProgress as dsvSpoolProgress,
} from '../xlg/stdDsv.ts';
import { generateLogic, openCounts, type LogicProject } from '../logic/generate.ts';
import { sCurve as playbackSCurve, countCurve as playbackCountCurve } from '../timecost/playback.ts';
import {
  lineTable as xlgLineTable,
  sCurve as xlgRateSCurve,
  pearson as xlgRatePearson,
  downtimeSplit as xlgDowntimeSplit,
  repairRates as xlgRepairRates,
  histogram as xlgRateHistogram,
  matrix as xlgRateMatrix,
} from '../xlg/rateCurves.ts';
import { resourceLevel, type ResourceLevelProject } from '../alice/resourceLevel.ts';
import { exposureFor, type ContractMilestoneInput } from '../contract/exposure.ts';
import { mobilisation, buildObjective } from '../optimize/objective.ts';
import { compositeOf, groupCards, maturity, type ScorecardCard } from '../quality/scorecard.ts';
import type { DcmaRow } from '../quality/dcma14.ts';
import { shiftHours, checkMain, vesselPool, fuelPlan } from '../xlg/hlvSimops.ts';
import { earnedVsPlanned, rateAlarm, weeklyReport } from '../xlg/rateForecast.ts';
import { liftRegister, liftKpis } from '../xlg/hlvLifts.ts';
import { layLog, closeOut, dayRate } from '../xlg/plvLayLog.ts';
import { downtimeSummary, type DowntimeEvent } from '../xlg/fieldDowntime.ts';
import { pobCapacity, pobForecast, certChecks } from '../xlg/fieldPob.ts';
import { pDates, ldExposure, eotTracker } from '../xlg/cdRisk.ts';
import { checkGroups } from '../alice/adjacency.ts';
import { wasmAliceSpanningForest, wasmRateToDurationBatch } from '../../engine/analysisWasmBridge.ts';
import { deriveLog, dayCheck, breakdowns, charterTable, charterPeriod } from '../xlg/dsvLog.ts';
import { spoolStatus, tieInCounts, liftCheck, punchSummary } from '../xlg/dsvRegisters.ts';
import { cdFromNtp, ntpChain, timeToCd } from '../xlg/cdRules.ts';
import { cdRegister, keyDates } from '../xlg/cdRegister.ts';
import { checkSummary, submissionCalendar, lookAhead } from '../xlg/excChecks.ts';
import { actualsFromLog, forecastRerun, inWindow } from '../xlg/fieldActuals.ts';
import { counts as hookupCounts, delays as hookupDelays, stepPlan as hookupStepPlan, rollup as hookupRollup } from '../xlg/hlvHookup.ts';
import { mwsChain, passagePlans, handover } from '../xlg/fieldGates.ts';
import { sourceSpread, drivingPath, interfaces as cdInterfaces } from '../xlg/cdMonitor.ts';
import { rateToDuration, spiderFeed, airlFeed, riskFeed } from '../xlg/rateFeeds.ts';
import { benchmark as rateBenchmark, tenderEstimate } from '../xlg/rateBench.ts';
import { departments as ganttDepartments, bucketize as ganttBucketize, evaPanel as ganttEvaPanel, workloadPanel as ganttWorkloadPanel } from '../gantt/resource.ts';
import { crashModel, minCut } from '../timecost/crash.js';
import {
  wasmAcumenHistogram,
  wasmAcumenSummary,
  wasmCheckMatrix,
  wasmCollapse,
  wasmComputeDrag,
  wasmCostHistogram,
  wasmCostSummary,
  wasmCostTornadoEvents,
  wasmCrashCurve,
  wasmCumulativePlan,
  wasmDetectShape,
  wasmEarnedScheduleBatch,
  wasmFloatBands,
  wasmFloatDiag,
  wasmHistogram,
  wasmJcl,
  wasmLateBuckets,
  wasmLdDelayCurve,
  wasmLdHistogram,
  wasmLdMoneyHistogram,
  wasmLdSummary,
  wasmLdTradeoff,
  wasmManpowerPeak,
  wasmMeasuredMile,
  wasmMonthlyWorkability,
  wasmParetoOptimal,
  wasmRunGuards,
  wasmScheduleContingency,
  wasmSpearman,
  wasmSpiderArea,
  wasmStockCheck,
  wasmTailAnalysis,
  wasmWaitingTime,
  wasmWalkCash,
  wasmSpiderRscSegmentsBatch,
  wasmRiskMcStatsBatch,
  wasmQualityMetricsComposite,
  wasmParityNetworkOpenEndsAndWbs,
  wasmTimecostCostsSpreadUnion,
  wasmSpiderLevelStretchDurations,
  wasmRiskRegisterScoresAndHeat,
  wasmForensicsTiaFloatPaths,
  wasmGenGenerateTarjanScc,
  wasmSpiderOptimizeVerifyOcc,
  wasmSpiderParityScoreBatch,
  wasmSchedgenGeneratePeakCaps,
  wasmSchedgenLibraryMergeStats,
  wasmGenScopeSetsRangeMatch,
  wasmSpiderDragAdjustBounds,
  wasmForensicsWindowsLongestPath,
  wasmTlchartDeriveBands,
  wasmGenPeriodTaskReport,
  wasmGenRegenClassify,
  wasmSchedgenEnrichMissingLinks,
  wasmParityBenchmarkScore,
  wasmSchedgenRulesRankCols,
  wasmSpiderDelayFindDrivers,
  wasmProgressCreditBatch,
  wasmForensicsSnapshotMatrix,
  wasmXlgSequenceCheck,
  wasmAliceFormulaRange,
  wasmGenLevelRangePeaks,
  wasmXlgPlvKpStrip,
  wasmXlgPlvTallyCum,
  wasmGenCostVersionRollup,
  wasmForensicsRecoveryCritRank,
  wasmForensicsSpreadUnion,
  wasmReportsLdShareBatch,
  wasmAliceZonesGrid,
  wasmGenTaskActsBatch,
  wasmParityBranchState,
  wasmAliceOperationsBatch,
  wasmAliceWhatifCompareBatch,
  wasmSchedgenApplyPlan,
  wasmXlgPlvCrossings,
  wasmForensicsAsbuiltBatch,
  wasmAliceAutoparamModes,
  wasmAliceCrewsBounds,
  wasmAliceRatedurBatch,
  wasmAliceRoundUpDaysBatch,
  wasmGanttOverloadRects,
  wasmGanttProgressPctBatch,
  wasmGanttRowWindowBatch,
  wasmGenUnitsToDaysBatch,
  wasmParityElapsedAddBatch,
  wasmParityMspPresentBatch,
  wasmParityRscDragMap,
  wasmParitySpiderCostLimitsAgg,
  wasmParitySpiderPoolOrder,
  wasmParitySpiderProjectDuration,
  wasmProgressCheckDataDate,
  wasmQualityTrendSparkline,
  wasmRiskFnv1aBytes,
  wasmRiskSpiderMapDays,
  wasmRiskUncertaintyCoverage,
  wasmSaturateCaps,
  wasmSchedgenHoldoutDurEval,
  wasmSchedgenNormalBatch,
} from '../../engine/analysisWasmBridge.ts';

export type SlvSuiteId = 'slv-scale' | 'slv-codec' | 'slv-formats' | 'analysis-w2' | 'analysis-w3' | 'analysis-w4' | 'analysis-w5' | 'analysis-w6' | 'analysis-w7' | 'analysis-w8' | 'analysis-w9' | 'analysis-w10' | 'analysis-w11' | 'analysis-w12' | 'analysis-w13' | 'analysis-w14' | 'analysis-w15' | 'analysis-w16' | 'analysis-w17';

export interface SlvBenchCaseMeta {
  id: string;
  label: string;
  fixture: string;
  n?: number;
  seed?: number;
  format?: string;
  budgetMs: number | null;
}

export interface SlvSuiteMetaEntry {
  id: SlvSuiteId;
  name: string;
  short: string;
  description: string;
  cases: SlvBenchCaseMeta[];
}

export interface SlvBenchStats {
  runs: number;
  minMs: number;
  medianMs: number;
  meanMs: number;
  p95Ms: number;
  maxMs: number;
}

export interface SlvBenchResultRow {
  id: string;
  suiteId: SlvSuiteId;
  label: string;
  fixture: string;
  size: number;
  sizeUnit: string;
  warmup: number;
  runs: number;
  stats: SlvBenchStats;
  throughput: number;
  throughputUnit: string;
  budgetMs: number | null;
  parityOk: boolean | null;
  parityLabel?: string;
  wasmUnavailable?: boolean;
  digest: Record<string, unknown> | null;
}

export interface SlvBenchOptions {
  runs?: number;
  warmup?: number;
  seed?: number;
  wasm?: unknown;
  now?: () => number;
}

type AnyRecord = Record<string, any>;

export const SLV_SUITE_IDS: ReadonlyArray<SlvSuiteId> = Object.freeze(['slv-scale', 'slv-codec', 'slv-formats', 'analysis-w2', 'analysis-w3', 'analysis-w4', 'analysis-w5', 'analysis-w6', 'analysis-w7', 'analysis-w8', 'analysis-w9', 'analysis-w10', 'analysis-w11', 'analysis-w12', 'analysis-w13', 'analysis-w14', 'analysis-w15', 'analysis-w16', 'analysis-w17']);

export const SLV_SUITE_META: Readonly<Record<SlvSuiteId, SlvSuiteMetaEntry>> = Object.freeze({
  'slv-scale': {
    id: 'slv-scale',
    name: 'Rust ScaleArena (1k / 10k / 35k)',
    short: 'SLV Scale',
    description: 'Deterministic 1k/10k/35k activity Rust WASM CPM vs JS oracle with FNV-1a 64-bit checksum parity and SLV1 round-trip.',
    cases: [
      { id: 'slv-scale-1k', label: 'Scale 1k (WASM vs JS)', fixture: 'scale-1k', n: 1000, seed: 42, budgetMs: null },
      { id: 'slv-scale-10k', label: 'Scale 10k (WASM vs JS)', fixture: 'scale-10k', n: 10000, seed: 42, budgetMs: 150 },
      { id: 'slv-scale-35k', label: 'Scale 35k (WASM vs JS)', fixture: 'scale-35k', n: 35000, seed: 42, budgetMs: 600 },
    ],
  },
  'slv-codec': {
    id: 'slv-codec',
    name: 'SLV1 10-Domain Codec & SHA-256',
    short: 'SLV1 Codec',
    description: 'Full 10-domain SLV1 ZIP+JSON encode, SHA-256 manifest verification, decode, and deterministic byte-identical re-encode.',
    cases: [
      { id: 'slv-codec-10d', label: 'SLV1 10-domain encode/decode + SHA-256', fixture: 'slv-10domain', n: 10, seed: 42, budgetMs: 100 },
    ],
  },
  'slv-formats': {
    id: 'slv-formats',
    name: 'Multi-Format Round-Trip (6 Formats)',
    short: '6 Formats',
    description: 'Lossless Rust export + import round-trip across .slv, .sprj, .xer, P6 XML, MSPDI XML, and Solvarium JSON IR.',
    cases: [
      { id: 'fmt-slv', label: 'Round-trip .slv (SLV1)', fixture: 'format-slv', format: 'slv', budgetMs: 100 },
      { id: 'fmt-sprj', label: 'Round-trip .sprj (Spider)', fixture: 'format-sprj', format: 'sprj', budgetMs: 100 },
      { id: 'fmt-xer', label: 'Round-trip .xer (P6 XER)', fixture: 'format-xer', format: 'xer', budgetMs: 100 },
      { id: 'fmt-p6xml', label: 'Round-trip P6 XML', fixture: 'format-p6xml', format: 'p6xml', budgetMs: 100 },
      { id: 'fmt-mspdi', label: 'Round-trip MSPDI XML', fixture: 'format-mspdi', format: 'mspdi', budgetMs: 100 },
      { id: 'fmt-json', label: 'Round-trip JSON (SLV IR)', fixture: 'format-json', format: 'json', budgetMs: 100 },
    ],
  },
  'analysis-w2': {
    id: 'analysis-w2',
    name: 'Rust Analysis Wave 2 (5 Engines)',
    short: 'Analysis W2',
    description: '100% exact parity & speed benchmarks for Rust/WASM vs JS: Critical Path Drag, Logic Integrity Guards, Float Diagnostics, Measured Mile, and Phillips–Dessouky Time–Cost Crashing.',
    cases: [
      { id: 'w2-drag-200', label: 'Critical Path Drag (200 acts, WASM vs JS)', fixture: 'w2-drag', n: 200, seed: 42, budgetMs: 150 },
      { id: 'w2-integrity-500', label: 'F05 Logic Integrity Guards (500 acts)', fixture: 'w2-integrity', n: 500, seed: 42, budgetMs: 150 },
      { id: 'w2-floatdiag-300', label: 'Float Diagnostics + 40 Relaxations (300 acts)', fixture: 'w2-floatdiag', n: 300, seed: 42, budgetMs: 150 },
      { id: 'w2-measured-mile', label: 'Measured Mile Disruption (120 periods)', fixture: 'w2-mm', n: 120, seed: 42, budgetMs: 50 },
      { id: 'w2-crash-curve', label: 'Phillips–Dessouky Crash Curve (100 acts)', fixture: 'w2-crash', n: 100, seed: 42, budgetMs: 150 },
    ],
  },
  'analysis-w3': {
    id: 'analysis-w3',
    name: 'Rust Analysis Wave 3 (5 Engines + Measured Mile Typed)',
    short: 'Analysis W3',
    description: '100% exact parity & speed benchmarks for Wave 3 Rust/WASM vs JS: Typed Measured Mile, Collapsed As-Built MIP 3.8, Correlation PSD/Spearman, Weather Windows, QSRA Shape/Tail, and MC Sensitivity.',
    cases: [
      { id: 'w3-measured-mile', label: 'Measured Mile Typed (1000 periods)', fixture: 'w3-mm', n: 1000, seed: 42, budgetMs: 50 },
      { id: 'w3-collapsed', label: 'Collapsed As-Built MIP 3.8 (120 acts, 8 events)', fixture: 'w3-collapsed', n: 120, seed: 42, budgetMs: 150 },
      { id: 'w3-correlate', label: 'Correlation PSD + Spearman (18 vars / 10k)', fixture: 'w3-correlate', n: 10000, seed: 42, budgetMs: 100 },
      { id: 'w3-weather', label: 'Weather Workability & Waiting (14.6k rows)', fixture: 'w3-weather', n: 14600, seed: 42, budgetMs: 100 },
      { id: 'w3-qsra', label: 'QSRA Shape & Tail Analysis (10k iters)', fixture: 'w3-qsra', n: 10000, seed: 42, budgetMs: 100 },
      { id: 'w3-sensitivity', label: 'MC Cost Tornado & Histogram (10k iters)', fixture: 'w3-sensitivity', n: 10000, seed: 42, budgetMs: 100 },
    ],
  },
  'analysis-w4': {
    id: 'analysis-w4',
    name: 'Rust Analysis Wave 4 (WASM vs JS)',
    short: 'Rust W4',
    description: 'Head-to-head parity & speed gate for Wave 4 Rust/WASM analysis ports: LD Exposure & Tradeoff, JCL & Cost Risk, Acumen Risk Stats, Schedule Contingency, and 2D Pareto Frontier.',
    cases: [
      { id: 'w4-exposure', label: 'LD Exposure & Tradeoff (10k iters × 10 steps)', fixture: 'w4-exposure', n: 10000, seed: 42, budgetMs: 100 },
      { id: 'w4-jcl', label: 'JCL & Cost Risk Analytics (10k iters)', fixture: 'w4-jcl', n: 10000, seed: 42, budgetMs: 100 },
      { id: 'w4-acumen', label: 'Acumen Risk Summary & Histogram (10k iters)', fixture: 'w4-acumen', n: 10000, seed: 42, budgetMs: 100 },
      { id: 'w4-contingency', label: 'Schedule Contingency Pre/Post (10k iters)', fixture: 'w4-contingency', n: 10000, seed: 42, budgetMs: 100 },
      { id: 'w4-pareto', label: 'Multi-Objective Pareto Frontier (1.5k candidates)', fixture: 'w4-pareto', n: 1500, seed: 42, budgetMs: 100 },
    ],
  },
  'analysis-w5': {
    id: 'analysis-w5',
    name: 'Rust Analysis Wave 5 (WASM vs JS)',
    short: 'Rust W5',
    description: 'Head-to-head parity & speed gate for Wave 5 Rust/WASM analysis ports: ALICE Materials Stock/Cash Sweep, Manpower Peak Scanner, Spider Risk Area Filter, Earned Schedule & Float Bands, and WBS Hierarchy Rollups.',
    cases: [
      { id: 'w5-materials', label: 'ALICE Stock & Cash Sweep (20 mats × 1200d)', fixture: 'w5-materials', n: 2000, seed: 42, budgetMs: 100 },
      { id: 'w5-manpower', label: 'Manpower Peak & Combined (40 res × 1500d)', fixture: 'w5-manpower', n: 60000, seed: 42, budgetMs: 100 },
      { id: 'w5-spider-area', label: 'Spider Risk Scatter Area (10k iters)', fixture: 'w5-spider-area', n: 10000, seed: 42, budgetMs: 100 },
      { id: 'w5-earned-schedule', label: 'Earned Schedule S-Curve & Float Bands (5k acts)', fixture: 'w5-earned-schedule', n: 5000, seed: 42, budgetMs: 100 },
      { id: 'w5-wbs-rollups', label: 'WBS Hierarchy Rollups (2k acts, 4 levels)', fixture: 'w5-wbs-rollups', n: 2000, seed: 42, budgetMs: 100 },
    ],
  },
  'analysis-w6': {
    id: 'analysis-w6',
    name: 'Rust Analysis & SchedGen Wave 6 (WASM vs JS)',
    short: 'Rust W6',
    description: 'Head-to-head parity & speed gate for Wave 6 Rust/WASM ports: SchedGen Float Tightening, SchedGen Naive Bayes Classifier, Monte Carlo Inverse-CDF Samplers, XLG Offshore Weather Downtime, and Monte Carlo Batch CPM Kernel.',
    cases: [
      { id: 'w6-tighten-float', label: 'SchedGen Float Tightening (120 acts, 8 zones)', fixture: 'w6-tighten-float', n: 120, seed: 42, budgetMs: 100 },
      { id: 'w6-schedgen-classify', label: 'SchedGen Naive Bayes Classifier (1.5k acts)', fixture: 'w6-schedgen-classify', n: 1500, seed: 42, budgetMs: 100 },
      { id: 'w6-risk-sample', label: 'Risk Inverse-CDF & Normal Batch (20k draws)', fixture: 'w6-risk-sample', n: 20000, seed: 42, budgetMs: 100 },
      { id: 'w6-xlg-weather', label: 'XLG Marine Weather Downtime (300 acts × 3.6k d)', fixture: 'w6-xlg-weather', n: 300, seed: 42, budgetMs: 100 },
      { id: 'w6-cpm-kernel', label: 'Monte Carlo CPM Batch Kernel (250 acts × 200 iters)', fixture: 'w6-cpm-kernel', n: 50000, seed: 42, budgetMs: 100 },
    ],
  },
  'analysis-w7': {
    id: 'analysis-w7',
    name: 'Rust Analysis & SchedGen Wave 7 (WASM vs JS)',
    short: 'Rust W7',
    description: 'Head-to-head parity & speed gate for Wave 7 Rust/WASM ports: AON Lane Packing & Loop Detection, XLG Rate Curve & Learning Ramp, Risk Benchmark S-Curve Comparator, Value-Based Planning Distribution, and SchedGen Multi-Snapshot Progress & PERT.',
    cases: [
      { id: 'w7-aon-network', label: 'AON Lane Packing & DFS Cycle Check (1.5k acts)', fixture: 'w7-aon-network', n: 1500, seed: 42, budgetMs: 100 },
      { id: 'w7-xlg-rates', label: 'XLG Rate Curve Stats & Learning Ramp (25k pts)', fixture: 'w7-xlg-rates', n: 25000, seed: 42, budgetMs: 100 },
      { id: 'w7-risk-benchmark', label: 'Risk Benchmark S-Curve & CDF (20k iters)', fixture: 'w7-risk-benchmark', n: 20000, seed: 42, budgetMs: 100 },
      { id: 'w7-value-dist', label: 'Value-Based Planning Distribution (20k samples)', fixture: 'w7-value-dist', n: 20000, seed: 42, budgetMs: 100 },
      { id: 'w7-schedgen-progress', label: 'SchedGen Progress Snapshots & PERT (3k × 10)', fixture: 'w7-schedgen-progress', n: 30000, seed: 42, budgetMs: 100 },
    ],
  },
  'analysis-w8': {
    id: 'analysis-w8',
    name: 'Rust Analysis & SchedGen Wave 8 (WASM vs JS)',
    short: 'Rust W8',
    description: 'Head-to-head parity & speed gate for Wave 8 Rust/WASM ports: Baseline EVM & S-Curve, DCMA 14-Point Quality Evaluator, XLG DSV Progress & Spool S-Curves, Spider Interval Union / Topo / WorkDays, and SchedGen Network Metrics & Realism Duration Fit.',
    cases: [
      { id: 'w8-baseline-evm', label: 'Baseline EVM, WBS Rollup & S-Curve (5k acts)', fixture: 'w8-baseline-evm', n: 5000, seed: 42, budgetMs: 100 },
      { id: 'w8-dcma14-eval', label: 'DCMA 14-Point Quality Evaluator (4k acts, 6k links)', fixture: 'w8-dcma14-eval', n: 10000, seed: 42, budgetMs: 100 },
      { id: 'w8-dsv-curves', label: 'XLG DSV Planned/Actual/Forecast/Spool Curves (4k steps)', fixture: 'w8-dsv-curves', n: 4000, seed: 42, budgetMs: 100 },
      { id: 'w8-spider-summary', label: 'Spider Interval Union, Topo & WorkDays (6k segs)', fixture: 'w8-spider-summary', n: 6000, seed: 42, budgetMs: 100 },
      { id: 'w8-schedgen-features', label: 'SchedGen Net Smoothness & Realism Fit (6k acts)', fixture: 'w8-schedgen-features', n: 6000, seed: 42, budgetMs: 100 },
    ],
  },
  'analysis-w9': {
    id: 'analysis-w9',
    name: 'Rust Analysis & SchedGen Wave 9 (WASM vs JS)',
    short: 'Rust W9',
    description: 'Head-to-head parity & speed gate for Wave 9 Rust/WASM ports: ALICE Resource Cost & Utilization Report, XLG PLV S-Curve & Vessel Time, XLG Vessel Utilisation & HLV Time Breakdown, XLG WGS84 Geodesy & Distance Matrix, and SchedGen Calendar Scanner.',
    cases: [
      { id: 'w9-alice-cost', label: 'ALICE Resource Cost & Utilization (60 res × 1.5k d)', fixture: 'w9-alice-cost', n: 90000, seed: 42, budgetMs: 100 },
      { id: 'w9-plv-scurve', label: 'XLG PLV S-Curve & Vessel Time (20 lines, 120 pts)', fixture: 'w9-plv-scurve', n: 2400, seed: 42, budgetMs: 100 },
      { id: 'w9-vessel-use', label: 'XLG Vessel Utilisation & HLV Time (24 vessels × 365 d)', fixture: 'w9-vessel-use', n: 8760, seed: 42, budgetMs: 100 },
      { id: 'w9-xlg-geo', label: 'XLG WGS84 UTM-to-LatLon & Distance Matrix (80×80)', fixture: 'w9-xlg-geo', n: 6400, seed: 42, budgetMs: 100 },
      { id: 'w9-schedgen-cal', label: 'SchedGen Calendar Holiday & Weather Scan (3k d)', fixture: 'w9-schedgen-cal', n: 3000, seed: 42, budgetMs: 100 },
    ],
  },
  'analysis-w10': {
    id: 'analysis-w10',
    name: 'Rust Analysis & SchedGen Wave 10 (WASM vs JS)',
    short: 'Rust W10',
    description: 'Head-to-head parity & speed gate for Wave 10 Rust/WASM ports: Schedule Logic Generator & Open-End Graph, Time-Cost Playback Curves, XLG Production Rate Dashboard Curves, ALICE Resource Tagging Maturity Classifier, and Contract LD Exposure Calculator.',
    cases: [
      { id: 'w10-logic-gen', label: 'Schedule Logic Generator & Open-End Graph (600 acts)', fixture: 'w10-logic-gen', n: 600, seed: 42, budgetMs: 150 },
      { id: 'w10-playback-curves', label: 'Time-Cost Playback S-Curve & Count Curve (1.5k acts × 1k d)', fixture: 'w10-playback-curves', n: 1500, seed: 42, budgetMs: 100 },
      { id: 'w10-xlg-rate-curves', label: 'XLG Production Rate Curves, Pearson & Matrix (4k pts)', fixture: 'w10-xlg-rate-curves', n: 4000, seed: 42, budgetMs: 100 },
      { id: 'w10-alice-res-level', label: 'ALICE Resource Tagging Maturity Classifier (6k acts)', fixture: 'w10-alice-res-level', n: 6000, seed: 42, budgetMs: 100 },
      { id: 'w10-contract-exposure', label: 'Contract LD Exposure & Working-Day Gap (200 milestones)', fixture: 'w10-contract-exposure', n: 200, seed: 42, budgetMs: 100 },
    ],
  },
  'analysis-w11': {
    id: 'analysis-w11',
    name: 'Rust Analysis & SchedGen Wave 11 (WASM vs JS)',
    short: 'Rust W11',
    description: 'Head-to-head parity & speed gate for Wave 11 Rust/WASM ports (10 engines, 55 total): Objective Mobilisation & Rank Metrics, Scorecard Composite & Grouping, HLV SIMOPS & Vessel Pool, XLG Rate Forecast & Alarm, HLV Lift Register & KPIs, PLV Lay Log & Close-Out, Field Downtime Summary, Field POB Capacity/Forecast/Certs, CD Risk P-Dates/LD/EoT, and ALICE Adjacency Graph.',
    cases: [
      { id: 'w11-objective', label: 'Objective Mobilisation & Rank Metrics (80 res × 1.5k d)', fixture: 'w11-objective', n: 120000, seed: 42, budgetMs: 120 },
      { id: 'w11-scorecard', label: 'Scorecard Composite & Category Grouping (8k cards)', fixture: 'w11-scorecard', n: 8000, seed: 42, budgetMs: 100 },
      { id: 'w11-hlv-simops', label: 'HLV SIMOPS Shift/Main/VesselPool/Fuel (1.2k tasks)', fixture: 'w11-hlv-simops', n: 1200, seed: 42, budgetMs: 100 },
      { id: 'w11-rate-forecast', label: 'XLG Rate Forecast, Alarm & Weekly (2k days)', fixture: 'w11-rate-forecast', n: 2000, seed: 42, budgetMs: 100 },
      { id: 'w11-hlv-lifts', label: 'HLV Lift Register & DPR KPIs (4k lifts + 2k piles)', fixture: 'w11-hlv-lifts', n: 6000, seed: 42, budgetMs: 100 },
      { id: 'w11-plv-laylog', label: 'PLV Lay Log, Close-Out & Day Rate (3k shifts)', fixture: 'w11-plv-laylog', n: 3000, seed: 42, budgetMs: 100 },
      { id: 'w11-field-downtime', label: 'Field Downtime Campaign & Per-Day Summary (4k events)', fixture: 'w11-field-downtime', n: 4000, seed: 42, budgetMs: 120 },
      { id: 'w11-field-pob', label: 'Field POB Capacity, Forecast & Cert Checks (4k rows)', fixture: 'w11-field-pob', n: 4000, seed: 42, budgetMs: 120 },
      { id: 'w11-cd-risk', label: 'CD Risk P-Dates, LD Exposure & EoT (15k samples)', fixture: 'w11-cd-risk', n: 15000, seed: 42, budgetMs: 100 },
      { id: 'w11-alice-adj', label: 'ALICE Spatial Adjacency Check & Forest (600 nodes)', fixture: 'w11-alice-adj', n: 600, seed: 42, budgetMs: 100 },
    ],
  },
  'analysis-w12': {
    id: 'analysis-w12',
    name: 'Rust Analysis & SchedGen Wave 12 (WASM vs JS)',
    short: 'Rust W12',
    description: 'Head-to-head parity & speed gate for Wave 12 Rust/WASM ports (12 engines, 67 total): DSV Logbook & Charter Table, DSV Spools/Tie-ins/Lift/Punch Registers, CD Rules EDATE/Chain/TimeToCD, CD Register & Key Dates, Exhibit C Checks & Look-Ahead, Field Actuals & Forecast Rerun, HLV Hook-up Tracker, Field Gates MWS/Passage/Handover, CD Monitor & Driving Path, Rate Feeds, Rate Benchmark & Tender, and Gantt Resource Roll-ups/Buckets/EVA.',
    cases: [
      { id: 'w12-dsv-log', label: 'DSV Logbook Derive, DayCheck, Breakdowns & Charter (2k rows)', fixture: 'w12-dsv-log', n: 2000, seed: 42, budgetMs: 120 },
      { id: 'w12-dsv-registers', label: 'DSV Spools, Tie-Ins, Lift Check & Punch Summary (2k spools)', fixture: 'w12-dsv-registers', n: 2000, seed: 42, budgetMs: 120 },
      { id: 'w12-cd-rules', label: 'CD Rules EDATE, NTP Chain & Time-to-CD (1k NTPs)', fixture: 'w12-cd-rules', n: 1000, seed: 42, budgetMs: 100 },
      { id: 'w12-cd-register', label: 'CD Register & Key Dates Batch Evaluator (600 NTPs)', fixture: 'w12-cd-register', n: 600, seed: 42, budgetMs: 120 },
      { id: 'w12-exc-checks', label: 'Exhibit C Checks, Submission Calendar & Look-Ahead (3k items)', fixture: 'w12-exc-checks', n: 3000, seed: 42, budgetMs: 100 },
      { id: 'w12-field-actuals', label: 'Field Actuals, Forecast Rerun & Window Filter (3k rows)', fixture: 'w12-field-actuals', n: 3000, seed: 42, budgetMs: 120 },
      { id: 'w12-hlv-hookup', label: 'HLV Hook-up Counts, Delays, Step Plan & Rollup (3k steps)', fixture: 'w12-hlv-hookup', n: 3000, seed: 42, budgetMs: 100 },
      { id: 'w12-field-gates', label: 'Field Gates MWS Chain, Passage Plans & Handover (1k plans)', fixture: 'w12-field-gates', n: 1000, seed: 42, budgetMs: 100 },
      { id: 'w12-cd-monitor', label: 'CD Monitor Source Spread, Driving Path & Seasonal (4k acts)', fixture: 'w12-cd-monitor', n: 4000, seed: 42, budgetMs: 120 },
      { id: 'w12-rate-feeds', label: 'XLG Rate-to-Duration, Spider, AIRL & Risk Feeds (2k runs)', fixture: 'w12-rate-feeds', n: 2000, seed: 42, budgetMs: 100 },
      { id: 'w12-rate-bench', label: 'XLG Rate Benchmark & Tender Estimate (2k lines)', fixture: 'w12-rate-bench', n: 2000, seed: 42, budgetMs: 100 },
      { id: 'w12-gantt-resource', label: 'Gantt Resource Departments, Buckets, Workload & EVA (1.5k acts)', fixture: 'w12-gantt-resource', n: 1500, seed: 42, budgetMs: 120 },
    ],
  },
  'analysis-w13': {
    id: 'analysis-w13',
    name: 'Rust Analysis & SchedGen Wave 13 (WASM vs JS)',
    short: 'Rust W13',
    description: 'Head-to-head parity & speed gate for Wave 13 Rust/WASM ports (14 engines, 81 total): XLG Standard Core, Rules Apply (MC Risk/LD/Checks), Rules Standard, P6 Edit Ops (Critical Path/Dissolve), XLG Book Ripple/Revision Compare, Gantt Layers (FreeFloat/SplitGaps/ResDeps), Gantt Timescale, Risk Register Map, Progress Model, P6 Progress, P6 Exact Dates, XLG PLV Profile, XLG HLV Profile, and XLG DSV Profile.',
    cases: [
      { id: 'w13-std-core', label: 'XLG Standard Core Rollup, DayCheck, Ledger & ToDate (3k rows)', fixture: 'w13-std-core', n: 3000, seed: 42, budgetMs: 120 },
      { id: 'w13-rules-apply', label: 'XLG Rules Apply RiskRun MC (5k iters), LD Total & CD Checks', fixture: 'w13-rules-apply', n: 5000, seed: 42, budgetMs: 150 },
      { id: 'w13-rules-std', label: 'XLG Rules Standard Validate, SectionCounts & KmQty (3k rules)', fixture: 'w13-rules-std', n: 3000, seed: 42, budgetMs: 100 },
      { id: 'w13-p6-edit-ops', label: 'P6 Edit Ops Critical Path BFS & Dissolve Bridge (1.5k acts)', fixture: 'w13-p6-edit-ops', n: 1500, seed: 42, budgetMs: 120 },
      { id: 'w13-xlg-book', label: 'XLG Book Ripple Preview & Revision Compare (3k bars)', fixture: 'w13-xlg-book', n: 3000, seed: 42, budgetMs: 120 },
      { id: 'w13-gantt-layers', label: 'Gantt Layers FreeFloats, SplitGaps & ResourceDeps (2k acts)', fixture: 'w13-gantt-layers', n: 2000, seed: 42, budgetMs: 120 },
      { id: 'w13-gantt-timescale', label: 'Gantt Timescale NonWorkBands, ProjectMonth & AlignDay (5k days)', fixture: 'w13-gantt-timescale', n: 5000, seed: 42, budgetMs: 100 },
      { id: 'w13-register-map', label: 'Risk Register Map Numeric & Impact Validation (2k rows)', fixture: 'w13-register-map', n: 2000, seed: 42, budgetMs: 120 },
      { id: 'w13-progress-model', label: 'Progress Model Effective & Apply Batch (3k acts)', fixture: 'w13-progress-model', n: 3000, seed: 42, budgetMs: 120 },
      { id: 'w13-p6-progress', label: 'P6 Progress Line, Spotlight, Preview & Recalc Costs (3k acts)', fixture: 'w13-p6-progress', n: 3000, seed: 42, budgetMs: 120 },
      { id: 'w13-p6-dates', label: 'P6 Exact Dates Finish, Day & Delta Batch (4k acts)', fixture: 'w13-p6-dates', n: 4000, seed: 42, budgetMs: 100 },
      { id: 'w13-std-plv', label: 'XLG Standard PLV Production, LineQty, Balance & SpecialOps (2k)', fixture: 'w13-std-plv', n: 2000, seed: 42, budgetMs: 100 },
      { id: 'w13-std-hlv', label: 'XLG Standard HLV Lifts, Piles, Hookup, WBS & Windows (2k)', fixture: 'w13-std-hlv', n: 2000, seed: 42, budgetMs: 120 },
      { id: 'w13-std-dsv', label: 'XLG Standard DSV DiveLog, Spools & SIMOPS Conflicts (2k)', fixture: 'w13-std-dsv', n: 2000, seed: 42, budgetMs: 120 },
    ],
  },
  'analysis-w14': {
    id: 'analysis-w14',
    name: 'Rust Analysis & SchedGen Wave 14 (WASM vs JS)',
    short: 'Rust W14',
    description: 'Head-to-head parity & speed gate for Wave 14 Rust/WASM ports (16 engines, 97 total): Time-Cost Accel, Quality Cleanse, Portfolio Submittal/Risk, Handover Delay Split, Simple Brief KPIs/S-Curve, Forensics Monthly PMR, Forensics Diff Match, Quality Ribbon, Forensics EoT, Forensics Half-Step, P6 Certify, Risk Hour Kernel, Gantt Interruptions, Progress Status, Three Scenarios, and Solution Metrics.',
    cases: [
      { id: 'w14-timecost-accel', label: 'Time-Cost Accel PriceCuts & SnapPicks (2k cuts)', fixture: 'w14-timecost-accel', n: 2000, seed: 42, budgetMs: 120 },
      { id: 'w14-quality-cleanse', label: 'Quality Cleanse Open-End Graph Candidate Ranking (400 acts)', fixture: 'w14-quality-cleanse', n: 400, seed: 42, budgetMs: 150 },
      { id: 'w14-reports-portfolio', label: 'Reports Portfolio Submittal Gate & Top Risks (3k rows)', fixture: 'w14-reports-portfolio', n: 3000, seed: 42, budgetMs: 100 },
      { id: 'w14-handover-delay', label: 'Value Handover Forensic Delay Split & LD Relief (1k events)', fixture: 'w14-handover-delay', n: 1000, seed: 42, budgetMs: 120 },
      { id: 'w14-simple-brief', label: 'Simple Brief KPIs & S-Curve (2k acts)', fixture: 'w14-simple-brief', n: 2000, seed: 42, budgetMs: 120 },
      { id: 'w14-forensics-monthly', label: 'Forensics Monthly PMR Period Metrics (400 acts)', fixture: 'w14-forensics-monthly', n: 400, seed: 42, budgetMs: 150 },
      { id: 'w14-forensics-diff', label: 'Forensics Diff Activity Match & Renumber (2k acts)', fixture: 'w14-forensics-diff', n: 2000, seed: 42, budgetMs: 120 },
      { id: 'w14-quality-ribbon', label: 'Quality Ribbon ScoreOf & Row Order (4k cells)', fixture: 'w14-quality-ribbon', n: 4000, seed: 42, budgetMs: 100 },
      { id: 'w14-forensics-eot', label: 'Forensics EoT Calendar AddWd, WdBetween & Totals (2k claims)', fixture: 'w14-forensics-eot', n: 2000, seed: 42, budgetMs: 120 },
      { id: 'w14-forensics-halfstep', label: 'Forensics Half-Step Plan Changes & Classification (400 acts)', fixture: 'w14-forensics-halfstep', n: 400, seed: 42, budgetMs: 150 },
      { id: 'w14-parity-certify', label: 'P6 Certificates Fixed-Point Solver (1.5k tasks)', fixture: 'w14-parity-certify', n: 1500, seed: 42, budgetMs: 120 },
      { id: 'w14-risk-hour-kernel', label: 'Risk Hour Kernel Forward CPM Pass (2k tasks)', fixture: 'w14-risk-hour-kernel', n: 2000, seed: 42, budgetMs: 120 },
      { id: 'w14-gantt-interrupt', label: 'Gantt Interruption Stage Geometry & Merge (500 acts)', fixture: 'w14-gantt-interrupt', n: 500, seed: 42, budgetMs: 120 },
      { id: 'w14-progress-status', label: 'Progress Status Batch Conflict Detection (500 rows)', fixture: 'w14-progress-status', n: 500, seed: 42, budgetMs: 120 },
      { id: 'w14-three-scenarios', label: 'Three Scenarios PERT/Spider Curves & Buffers (1.5k acts)', fixture: 'w14-three-scenarios', n: 1500, seed: 42, budgetMs: 150 },
      { id: 'w14-solution-metrics', label: 'Optimize Solution Metrics Direct/Idle/Util (300 acts)', fixture: 'w14-solution-metrics', n: 300, seed: 42, budgetMs: 120 },
    ],
  },
  'analysis-w15': {
    id: 'analysis-w15',
    name: 'Rust Analysis & SchedGen Wave 15 (WASM vs JS)',
    short: 'Rust W15',
    description: 'Head-to-head parity & speed gate for Wave 15 Rust/WASM ports (18 engines, 115 total): Spider RSC Segments, Risk MC Aggregator, Quality Metrics Composite/Chain, Parity Network WBS/OpenEnds, Time-Cost Spread Union/LD, Spider Level Stretch, Risk Register Scores/Conflicts, Forensics TIA Float Paths, Gen Tarjan SCC, Spider Optimize Occ Verifier, Spider Parity Batch, SchedGen Peak Caps, SchedGen Library Welford Merge, Scope Sets Range Match, Spider Drag Adjust Bounds, Forensics Windows Longest Path, Time-Location Bands, and Gen Period Task Report.',
    cases: [
      { id: 'w15-spider-rsc', label: 'Spider RSC Working Segments Batch (2k queries)', fixture: 'w15-spider-rsc', n: 2000, seed: 42, budgetMs: 120 },
      { id: 'w15-risk-mc', label: 'Risk MC Aggregator Convergence & Correlations (4k iters)', fixture: 'w15-risk-mc', n: 4000, seed: 42, budgetMs: 150 },
      { id: 'w15-quality-metrics', label: 'Quality Metrics Composite Score (8k rows)', fixture: 'w15-quality-metrics', n: 8000, seed: 42, budgetMs: 100 },
      { id: 'w15-parity-network', label: 'Parity Network Open-Ends & WBS Subtree (2k tasks)', fixture: 'w15-parity-network', n: 2000, seed: 42, budgetMs: 120 },
      { id: 'w15-timecost-costs', label: 'Time-Cost Spread Interval Union & Allocation (400 spreads)', fixture: 'w15-timecost-costs', n: 400, seed: 42, budgetMs: 120 },
      { id: 'w15-spider-level', label: 'Spider Level Variable-Load Stretch Durations (2k tasks)', fixture: 'w15-spider-level', n: 2000, seed: 42, budgetMs: 120 },
      { id: 'w15-risk-register', label: 'Risk Register Scores, Heat & Sort (3k risks)', fixture: 'w15-risk-register', n: 3000, seed: 42, budgetMs: 120 },
      { id: 'w15-forensics-tia', label: 'Forensics TIA Float-Consumption Paths (1.5k acts)', fixture: 'w15-forensics-tia', n: 1500, seed: 42, budgetMs: 120 },
      { id: 'w15-gen-generate', label: 'Gen Schedule Tarjan SCC Cycle Detection (3k nodes)', fixture: 'w15-gen-generate', n: 3000, seed: 42, budgetMs: 120 },
      { id: 'w15-spider-optimize', label: 'Spider Optimize Sweep-Line Occ Verifier (200 res)', fixture: 'w15-spider-optimize', n: 200, seed: 42, budgetMs: 120 },
      { id: 'w15-spider-parity', label: 'Spider Parity 8-Field Batch Scorer (3k tasks)', fixture: 'w15-spider-parity', n: 3000, seed: 42, budgetMs: 120 },
      { id: 'w15-schedgen-generate', label: 'SchedGen CPM Peak Caps & Cost Rollup (2k acts)', fixture: 'w15-schedgen-generate', n: 2000, seed: 42, budgetMs: 120 },
      { id: 'w15-schedgen-library', label: 'SchedGen Library Welford Stat Merge (5k stats)', fixture: 'w15-schedgen-library', n: 5000, seed: 42, budgetMs: 100 },
      { id: 'w15-gen-scope-sets', label: 'Gen Scope Sets Range Match Matrix (1k items)', fixture: 'w15-gen-scope-sets', n: 1000, seed: 42, budgetMs: 120 },
      { id: 'w15-spider-drag', label: 'Spider Drag Adjust-Bounds Solver (2k adjusted)', fixture: 'w15-spider-drag', n: 2000, seed: 42, budgetMs: 120 },
      { id: 'w15-forensics-windows', label: 'Forensics Windows Longest Path Trace (3k acts)', fixture: 'w15-forensics-windows', n: 3000, seed: 42, budgetMs: 120 },
      { id: 'w15-tlchart-derive', label: 'Time-Location Band Deduplication & Sort (4k spans)', fixture: 'w15-tlchart-derive', n: 4000, seed: 42, budgetMs: 120 },
      { id: 'w15-gen-period', label: 'Gen Period Task Report Working-Day Rollup (600 acts)', fixture: 'w15-gen-period', n: 600, seed: 42, budgetMs: 120 },
    ],
  },
  'analysis-w16': {
    id: 'analysis-w16',
    name: 'Rust Analysis & SchedGen Wave 16 (WASM vs JS)',
    short: 'Rust W16',
    description: 'Head-to-head parity & speed gate for Wave 16 Rust/WASM ports (24 engines, 139 total): Gen Regen Classify, SchedGen Enrich Missing Links, Parity Benchmark Scorer, SchedGen Rules Rank Cols, Spider Delay Drivers, Progress Credit Batch, Forensics Snapshot Matrix, XLG Sequence Check, ALICE Formula RPN Range, Gen Level Range Peaks, XLG PLV KP Strip, XLG PLV Tally Cum, Gen Cost Version Rollup, Forensics Recovery Crit Rank, Forensics Spread Union, Reports LD Share Batch, ALICE Zones Grid, Gen Task Acts Batch, Parity Branch State, ALICE Operations Batch, ALICE What-If Compare, SchedGen Apply Plan, XLG PLV Crossings, and Forensics As-Built Batch.',
    cases: [
      { id: 'w16-gen-regen', label: 'Gen Regen Classify & Diff (8k acts)', fixture: 'w16-gen-regen', n: 8000, seed: 42, budgetMs: 120 },
      { id: 'w16-schedgen-enrich', label: 'SchedGen Enrich Missing Links (600 acts)', fixture: 'w16-schedgen-enrich', n: 600, seed: 42, budgetMs: 120 },
      { id: 'w16-parity-benchmark', label: 'Parity Benchmark Table Scorer (8k rows)', fixture: 'w16-parity-benchmark', n: 8000, seed: 42, budgetMs: 120 },
      { id: 'w16-schedgen-rules', label: 'SchedGen Rules Rank Columns (5k cols)', fixture: 'w16-schedgen-rules', n: 5000, seed: 42, budgetMs: 120 },
      { id: 'w16-spider-delay', label: 'Spider Delay Binding Drivers (4k tasks)', fixture: 'w16-spider-delay', n: 4000, seed: 42, budgetMs: 120 },
      { id: 'w16-progress-credit', label: 'Progress Rules-of-Credit Batch (8k rows)', fixture: 'w16-progress-credit', n: 8000, seed: 42, budgetMs: 120 },
      { id: 'w16-forensics-history', label: 'Forensics Snapshot Matrix (2k x 12)', fixture: 'w16-forensics-history', n: 2000, seed: 42, budgetMs: 120 },
      { id: 'w16-xlg-sequence', label: 'XLG Sequence Check (6k acts)', fixture: 'w16-xlg-sequence', n: 6000, seed: 42, budgetMs: 120 },
      { id: 'w16-alice-formula', label: 'ALICE Formula RPN Range (10k sets)', fixture: 'w16-alice-formula', n: 10000, seed: 42, budgetMs: 120 },
      { id: 'w16-gen-level-range', label: 'Gen Level Range Peaks (300d x 400 acts)', fixture: 'w16-gen-level-range', n: 400, seed: 42, budgetMs: 120 },
      { id: 'w16-xlg-plv-kp', label: 'XLG PLV KP Strip (10k shifts)', fixture: 'w16-xlg-plv-kp', n: 10000, seed: 42, budgetMs: 120 },
      { id: 'w16-xlg-plv-tally', label: 'XLG PLV Tally Cumulative (6k joints)', fixture: 'w16-xlg-plv-tally', n: 6000, seed: 42, budgetMs: 120 },
      { id: 'w16-gen-cost-versions', label: 'Gen Cost Version Rollup (12k rows)', fixture: 'w16-gen-cost-versions', n: 12000, seed: 42, budgetMs: 120 },
      { id: 'w16-forensics-recovery', label: 'Forensics Recovery Crit Rank (8k acts)', fixture: 'w16-forensics-recovery', n: 8000, seed: 42, budgetMs: 120 },
      { id: 'w16-forensics-spread', label: 'Forensics Spread Interval Union (4k spans)', fixture: 'w16-forensics-spread', n: 4000, seed: 42, budgetMs: 120 },
      { id: 'w16-reports-ld-share', label: 'Reports LD Share Batch (15k acts)', fixture: 'w16-reports-ld-share', n: 15000, seed: 42, budgetMs: 100 },
      { id: 'w16-alice-zones', label: 'ALICE Placeholder Zones Grid (10x20x20)', fixture: 'w16-alice-zones', n: 4000, seed: 42, budgetMs: 120 },
      { id: 'w16-gen-task-acts', label: 'Gen Task Activities Batch (4k tasks)', fixture: 'w16-gen-task-acts', n: 4000, seed: 42, budgetMs: 120 },
      { id: 'w16-parity-branches', label: 'Parity Switch/Trigger Branches (3k acts)', fixture: 'w16-parity-branches', n: 3000, seed: 42, budgetMs: 120 },
      { id: 'w16-alice-operations', label: 'ALICE Operations Continuity & OT (10k acts)', fixture: 'w16-alice-operations', n: 10000, seed: 42, budgetMs: 100 },
      { id: 'w16-alice-whatif', label: 'ALICE What-If Compare Batch (15k scens)', fixture: 'w16-alice-whatif', n: 15000, seed: 42, budgetMs: 100 },
      { id: 'w16-schedgen-apply', label: 'SchedGen Apply Merge Plan (15k rows)', fixture: 'w16-schedgen-apply', n: 15000, seed: 42, budgetMs: 100 },
      { id: 'w16-xlg-plv-cross', label: 'XLG PLV Crossings NCR Check (12k rows)', fixture: 'w16-xlg-plv-cross', n: 12000, seed: 42, budgetMs: 100 },
      { id: 'w16-forensics-asbuilt', label: 'Forensics As-Built Batch (6k acts)', fixture: 'w16-forensics-asbuilt', n: 6000, seed: 42, budgetMs: 120 },
    ],
  },
  'analysis-w17': {
    id: 'analysis-w17',
    name: 'Rust Analysis & SchedGen Wave 17 FINAL (WASM vs JS — 100% Compute)',
    short: 'Rust W17',
    description: 'Final Wave 17 parity & speed gate (22 engines, 164/164 = 100% pure compute in Rust): ALICE AutoParam, ALICE Crews Bounds, ALICE RateDur, ALICE RoundUp, Gantt Overload Bar, Gantt Progress, Gantt RowWindow, Gen Units, Parity LagCalendar, Parity MSP Progress, Parity RSC DragMap, Parity Spider Limits, Parity Spider Pools, Parity Spider Project Duration, Progress DataDate, Quality Trend Sparkline, Risk Fingerprint FNV-1a, Risk Spider Sampler, Risk Uncertainty Coverage, Saturate Lock Caps, SchedGen Holdout Eval, and SchedGen RNG Normal Batch.',
    cases: [
      { id: 'w17-alice-autoparam', label: 'ALICE AutoParam Modes (6k acts)', fixture: 'w17-alice-autoparam', n: 6000, seed: 42, budgetMs: 120 },
      { id: 'w17-alice-crews', label: 'ALICE Crews Bounds (20k reqs)', fixture: 'w17-alice-crews', n: 20000, seed: 42, budgetMs: 100 },
      { id: 'w17-alice-ratedur', label: 'ALICE RateDur Batch (8k acts)', fixture: 'w17-alice-ratedur', n: 8000, seed: 42, budgetMs: 100 },
      { id: 'w17-alice-roundup', label: 'ALICE RoundUp Batch (25k days)', fixture: 'w17-alice-roundup', n: 25000, seed: 42, budgetMs: 100 },
      { id: 'w17-gantt-overload', label: 'Gantt Overload Bar Rects (12k wins)', fixture: 'w17-gantt-overload', n: 12000, seed: 42, budgetMs: 100 },
      { id: 'w17-gantt-progress', label: 'Gantt Progress Pct Batch (20k acts)', fixture: 'w17-gantt-progress', n: 20000, seed: 42, budgetMs: 100 },
      { id: 'w17-gantt-rowwindow', label: 'Gantt RowWindow Batch (10k queries)', fixture: 'w17-gantt-rowwindow', n: 10000, seed: 42, budgetMs: 100 },
      { id: 'w17-gen-units', label: 'Gen Units ToDays Batch (25k hours)', fixture: 'w17-gen-units', n: 25000, seed: 42, budgetMs: 100 },
      { id: 'w17-lag-calendar', label: 'Parity LagCalendar Add Batch (25k ops)', fixture: 'w17-lag-calendar', n: 25000, seed: 42, budgetMs: 100 },
      { id: 'w17-msp-progress', label: 'Parity MSP Present Batch (15k tasks)', fixture: 'w17-msp-progress', n: 15000, seed: 42, budgetMs: 100 },
      { id: 'w17-rsc-drag-core', label: 'Parity RSC DragMap (20k tasks)', fixture: 'w17-rsc-drag-core', n: 20000, seed: 42, budgetMs: 100 },
      { id: 'w17-spider-limits', label: 'Parity Spider Cost Limits Agg (4k tasks)', fixture: 'w17-spider-limits', n: 4000, seed: 42, budgetMs: 120 },
      { id: 'w17-spider-pools', label: 'Parity Spider Pool Order (6k members)', fixture: 'w17-spider-pools', n: 6000, seed: 42, budgetMs: 100 },
      { id: 'w17-spider-project', label: 'Parity Spider Project Duration (4k tasks)', fixture: 'w17-spider-project', n: 4000, seed: 42, budgetMs: 120 },
      { id: 'w17-data-date', label: 'Progress DataDate Scan (40k actuals)', fixture: 'w17-data-date', n: 40000, seed: 42, budgetMs: 100 },
      { id: 'w17-quality-trend', label: 'Quality Trend Sparkline (20k pts)', fixture: 'w17-quality-trend', n: 20000, seed: 42, budgetMs: 100 },
      { id: 'w17-risk-fingerprint', label: 'Risk Fingerprint FNV-1a (200k bytes)', fixture: 'w17-risk-fingerprint', n: 200000, seed: 42, budgetMs: 100 },
      { id: 'w17-spider-sampler', label: 'Risk Spider Sampler MapDays (20k tasks)', fixture: 'w17-spider-sampler', n: 20000, seed: 42, budgetMs: 100 },
      { id: 'w17-uncertainty', label: 'Risk Uncertainty Coverage (15k acts)', fixture: 'w17-uncertainty', n: 15000, seed: 42, budgetMs: 100 },
      { id: 'w17-saturate-lock', label: 'Saturate Lock Caps (25k reqs)', fixture: 'w17-saturate-lock', n: 25000, seed: 42, budgetMs: 100 },
      { id: 'w17-schedgen-holdout', label: 'SchedGen Holdout Dur Eval (15k acts)', fixture: 'w17-schedgen-holdout', n: 15000, seed: 42, budgetMs: 100 },
      { id: 'w17-schedgen-rng', label: 'SchedGen RNG Normal Batch (25k draws)', fixture: 'w17-schedgen-rng', n: 25000, seed: 42, budgetMs: 100 },
    ],
  },
});

const r3 = (v: number): number => Math.round(v * 1000) / 1000;

function defaultNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : 0;
}

function base64ToBytes(b64: string): Uint8Array {
  const bufCtor = (globalThis as AnyRecord).Buffer;
  if (typeof bufCtor !== 'undefined') return Uint8Array.from(bufCtor.from(b64, 'base64'));
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function textToBytes(text: string): Uint8Array {
  return new TextEncoder().encode(String(text || ''));
}

function buildSyntheticSprjBytes(): Uint8Array {
  const parts: number[] = [];
  const pushU16 = (v: number): void => { parts.push(v & 0xff, (v >>> 8) & 0xff); };
  const pushU32 = (v: number): void => { parts.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff); };
  const pushAscii = (s: string): void => { for (let i = 0; i < s.length; i++) parts.push(s.charCodeAt(i) & 0xff); };
  const pushTagStr = (tag: number, s: string): void => { pushU16(tag); pushU16(5); pushU16(s.length); pushAscii(s); };
  pushU32(0x2E539A16);
  const sig = String.fromCharCode(83, 112, 105, 100, 101, 114, 32, 80, 114, 111, 106, 101, 99, 116);
  pushU32(sig.length);
  pushAscii(sig);
  pushU32(14);
  const name = 'Demo';
  pushU32(name.length);
  pushAscii(name);
  pushU32(24);
  pushTagStr(0x47, 'DEMO');
  pushTagStr(0x02, 'Demo Project');
  parts.push(111, 0x00, 0x0a);
  pushU32(4);
  parts.push(0x04);
  pushU16(0);
  pushU16(111);
  pushU32(24);
  pushTagStr(1, 'A1');
  pushTagStr(2, 'Excavation');
  parts.push(0, 0, 0, 0, 1, 2, 3, 4);
  parts.push(0, 0, 0, 0, 0x01, 0x00, 0x00, 0x00, 0x00, 0x10, 0x10, 0x00, 0x0a);
  return new Uint8Array(parts);
}

export function buildRichSlvDocument(): AnyRecord {
  return {
    manifest: {
      format: 'SLV1',
      schema_version: 1,
      created_by: 'solvarium-bench',
      origin_format: 'slv',
      sha256_ir: '',
      has_source_envelope: false,
    },
    project: {
      header: {
        id: 'BENCH-SLV-01',
        code: 'SLV-BENCH',
        name: 'Universal SLV1 10-Domain Benchmark Schedule',
        eps_node_id: 'EPS-BENCH',
        data_date_min: 0,
        plan_start_min: 0,
        must_finish_by_min: 200000,
        currency: 'USD',
        hours_per_day: 8.0,
        sched_options: {
          progress_mode: 'Retained logic',
          lag_cal_mode: 'rcal_Predecessor',
          float_type: 'FT_FF',
          critical_type: 'CT_TotFloat',
          critical_threshold_min: 0,
          use_expected_finish: true,
          use_must_finish_by: false,
          open_ends_critical: false,
          outer_depend: 'SD_None',
          ignore_other_projects: false,
          level_within_float: true,
          direction: 'ASAP',
        },
        access_meta: { owner: 'Benchmark', classification: 'public' },
      },
      wbs_structures: [
        {
          id: 'primary',
          name: 'Primary WBS',
          is_primary: true,
          nodes: [
            { id: 'W1', code: '1.0', name: 'Engineering', parent_id: null, structure_id: 'primary', sort_order: 1, obs_id: 'OBS1' },
            { id: 'W2', code: '2.0', name: 'Fabrication & Install', parent_id: null, structure_id: 'primary', sort_order: 2, obs_id: 'OBS2' },
          ],
        },
      ],
      calendars: [
        {
          id: 'cal_5d',
          name: '5-Day 8h',
          base_id: null,
          is_default: true,
          hours_per_day: 8.0,
          week_shifts: [[], [{ start_min: 480, end_min: 960 }], [{ start_min: 480, end_min: 960 }], [{ start_min: 480, end_min: 960 }], [{ start_min: 480, end_min: 960 }], [{ start_min: 480, end_min: 960 }], []],
          exceptions: {},
        },
      ],
      activities: [
        {
          id: 'A1', code: 'ENG-100', name: 'Detailed Engineering', kind: 'duration', status: 'NotStart',
          duration_type: 'fixed_dur_units', pct_type: 'physical', direction: 'ASAP',
          wbs_id: 'W1', extra_wbs_ids: {}, calendar_id: 'cal_5d', resource_calendar_id: null,
          orig_dur_min: 2400, rem_dur_min: 2400, act_dur_min: 0, phys_pct: 0,
          priority: 1, splittable: false, splits: [],
          volume: null, location_from: 0.0, location_to: 100.0, chainage_unit: 'm', bim_zone_refs: ['ZONE-A'],
          uncertainty: { opt_min: 1920, ml_min: 2400, pess_min: 3360, distribution: 'PERT' },
          crash_modes: [{ mode_id: 'FAST', dur_min: 1920, direct_cost: 45000, resource_reqs: { R1: 2 } }],
          hammock_members: [], steps: [{ id: 'ST1', name: 'IFC Issue', weight: 1.0, complete: false, pct_complete: 0, order: 1 }],
          notebooks: [{ topic_id: 'NB1', topic_name: 'Basis', text: 'Benchmark basis' }],
          codes: { DISC: 'STR' }, udfs: { area: 'Topsides' }, formulas: { score: 'dur * 2' },
        },
        {
          id: 'A2', code: 'FAB-200', name: 'Structural Welding', kind: 'productivity', status: 'NotStart',
          duration_type: 'fixed_dur_units', pct_type: 'physical', direction: 'ASAP',
          wbs_id: 'W2', extra_wbs_ids: {}, calendar_id: 'cal_5d', resource_calendar_id: null,
          orig_dur_min: 4800, rem_dur_min: 4800, act_dur_min: 0, phys_pct: 25,
          priority: 2, splittable: true, splits: [],
          volume: { plan: 160.0, fact: 40.0, unit: 'mt', prod_per_hr: 2.0 },
          location_from: 100.0, location_to: 350.0, chainage_unit: 'm', bim_zone_refs: ['ZONE-B'],
          uncertainty: { opt_min: 3600, ml_min: 4800, pess_min: 6200, distribution: 'Triangular' },
          crash_modes: [], hammock_members: [], steps: [], notebooks: [], codes: {}, udfs: {}, formulas: {},
        },
        {
          id: 'A3', code: 'TI-300', name: 'Heavy Lift Install', kind: 'duration', status: 'NotStart',
          duration_type: 'fixed_dur_units', pct_type: 'duration', direction: 'ASAP',
          wbs_id: 'W2', extra_wbs_ids: {}, calendar_id: 'cal_5d', resource_calendar_id: null,
          orig_dur_min: 1920, rem_dur_min: 1920, act_dur_min: 0, phys_pct: 0,
          priority: 1, splittable: false, splits: [],
          volume: null, location_from: 350.0, location_to: 500.0, chainage_unit: 'm', bim_zone_refs: ['ZONE-C'],
          uncertainty: null, crash_modes: [], hammock_members: [], steps: [], notebooks: [], codes: {}, udfs: {}, formulas: {},
        },
      ],
      relationships: [
        { id: 'L1', pred_id: 'A1', succ_id: 'A2', link_type: 'FS', lag_kind: 'time_min', lag_value: 0, lag_min: 0, use_in_sched: true },
        { id: 'L2', pred_id: 'A2', succ_id: 'A3', link_type: 'SS', lag_kind: 'vol_pct', lag_value: 50.0, lag_min: 0, use_in_sched: true },
      ],
      resources: [
        {
          id: 'R1', code: 'WELD-CREW', name: 'Structural Welding Crew', kind: 'Crew', max_units: 4.0,
          crew_members: ['W1', 'W2'], skill_tags: ['6G'],
          rate_tiers: [{ effective_from_min: 0, prices: [85, 95, 110, 125, 150], overtime_factor: 1.5, cost_per_use: 500, max_units_per_hr: 4 }],
          cost_components: [{ id: 'CC1', name: 'Labor', kind: 'direct', unit_cost: 85, fixed_cost: 0, currency: 'USD' }],
        },
      ],
      roles: [{ id: 'RL1', code: 'LEAD', name: 'Lead Engineer', rate_tiers: [{ effective_from_min: 0, prices: [120, 135, 150, 165, 180], overtime_factor: 1.5, cost_per_use: 0, max_units_per_hr: 1 }] }],
      assignments: [
        { id: 'AS1', activity_id: 'A1', resource_id: 'R1', role_id: 'RL1', target_units: 40, actual_units: 10, remaining_units: 30, target_cost: 0, actual_cost: 0, remaining_cost: 0, rate_tier: 1, rate_source: 'resource', lag_min: 0, overtime_factor: 1.0, curve_id: 'C_BELL', manual_period_units: {} },
        { id: 'AS2', activity_id: 'A2', resource_id: 'R1', role_id: null, target_units: 80, actual_units: 20, remaining_units: 60, target_cost: 0, actual_cost: 0, remaining_cost: 0, rate_tier: 0, rate_source: 'resource', lag_min: 0, overtime_factor: 1.0, curve_id: null, manual_period_units: {} },
      ],
      expenses: [{ id: 'EX1', activity_id: 'A3', cost_account_id: 'CA1', name: 'Crane Mob', accrual_type: 'Start', budgeted_cost: 250000, actual_cost: 50000, remaining_cost: 200000, auto_compute: false }],
      curves: [{ id: 'C_BELL', name: 'Bell Shaped', points: [0, 1, 2, 3, 5, 7, 8, 9, 10, 10, 10, 9, 8, 7, 5, 3, 2, 1, 0, 0, 0] }],
      financial_periods: [{ id: 'FP1', name: '2026-Q1', start_min: 0, end_min: 129600, locked: false }],
      step_templates: [{ id: 'STPL1', name: 'IFC Gate', steps: [{ id: 'S1', name: 'IDC', weight: 0.4, complete: false, pct_complete: 0, order: 1 }, { id: 'S2', name: 'IFC', weight: 0.6, complete: false, pct_complete: 0, order: 2 }] }],
      cost_accounts: [{ id: 'CA1', code: '5000', name: 'Marine Spread', parent_id: null, description: 'Heavy lift' }],
      code_types: [{ id: 'CT1', scope: 'activity', name: 'Discipline', values: [{ id: 'CV1', code: 'STR', name: 'Structural', parent_id: null, color: null }] }],
      udf_defs: [{ id: 'UDF1', scope: 'activity', name: 'Area', data_type: 'text', formula: null }],
      formulas: { risk_index: 'dur / 480' },
      registers: { issues: [{ id: 'ISS-1', title: 'Permit delay' }] },
      global_change_rules: [{ name: 'Tag Critical', ifAll: [], thenOps: [] }],
    },
    baselines: {
      project_slot: 'BL0',
      primary_slot: 'BL1',
      secondary_slot: null,
      tertiary_slot: null,
      snapshots: [{ id: 'BL0', name: 'Contract Baseline Rev 0', slot: 'project', data_date_min: 0, created_at_iso: '2026-12-17T00:00:00Z', activities: [{ id: 'A1', es_min: 0, ef_min: 2400 }], summary: { makespan_min: 8000 } }],
      evm_configs: { method: 'earned_value' },
    },
    risk: {
      distributions: [{ activity_id: 'A1', dist_type: 'PERT', opt_min: 1920, ml_min: 2400, pess_min: 3360, correlation_group_id: 'CG1' }],
      risk_register: [{ id: 'RSK1', code: 'R-01', title: 'Weather standby', kind: 'threat', probability: 0.4, impact_min: 2400, impact_cost: 120000, post_mitigation_prob: 0.2, post_mitigation_impact_min: 960, linked_activity_ids: ['A3'], status: 'open' }],
      correlation_groups: [{ id: 'CG1', name: 'Steel Supply', coefficient: 0.65, activity_ids: ['A1', 'A2'] }],
      weather_windows: [{ id: 'WW1', name: 'Monsoon', month_probabilities: [0.3, 0.2, 0.1, 0.05, 0.05, 0.1, 0.15, 0.15, 0.2, 0.25, 0.35, 0.4], activity_ids: ['A3'] }],
      mc_settings: { iterations: 2000, seed: 77, include_risk_register: true, include_weather: true, percentiles: [10, 50, 80, 90] },
      cached_outputs: { p50_min: 9600, p80_min: 11520 },
    },
    optimization: {
      airl_config: { mode: 'fast', seed: 42 },
      rcpsp_config: { multiMode: true },
      crashing_curves: [{ activity_id: 'A1', normal_dur_min: 2400, crash_dur_min: 1920, normal_cost: 30000, crash_cost: 45000 }],
      priority_rules: [{ id: 'PR1', name: 'Work First', kind: 'wasm', expression: '-(dur * units)' }],
      leveling_config: { withinFloat: true },
      pareto_scenarios: [{ id: 'PS1', label: 'Balanced', makespan_min: 8640, total_cost: 280000, peak_overload: 0, order: ['A1', 'A2', 'A3'], metrics: { hv: 0.84 } }],
    },
    forensics: {
      delay_events: [{ id: 'DE1', code: 'DE-001', title: 'Late Drawings', liability: 'employer', start_min: 480, duration_min: 1440, impacted_activity_ids: ['A2'], clause_ref: 'Clause 8.4' }],
      fragnets: [{ id: 'FG1', delay_event_id: 'DE1', name: 'AFC Fragnet', activities: [], relationships: [] }],
      tia_windows: [{ id: 'W01', name: 'Window 1', start_min: 0, end_min: 14400, baseline_id: 'BL0', update_id: 'UPD1', critical_delay_min: 1440 }],
      analyses: [{ id: 'FA1', method: 'TIA', name: 'TIA Windows', results: { eot_days: 3 } }],
      eot_claims: [{ id: 'EOT1', ref_no: 'EOT-01', title: 'AFC Steel Delay', claimed_days: 3.0, approved_days: 0.0, status: 'submitted', delay_event_ids: ['DE1'] }],
      contract_terms: { exhibit_c_cap_pct: 10 },
      ld_milestones: [{ id: 'LD1', name: 'Mechanical Completion', activity_id: 'A3', contract_date_min: 15000, daily_rate: 50000, cap_amount: 5000000 }],
      notices: [{ id: 'N1', ref: 'NOT-001', status: 'issued' }],
      claim_packs: [{ id: 'CP1', title: 'Claim Pack 01' }],
    },
    generative: {
      bim_ifc_refs: [{ id: 'BIM1', ifc_guid: '2O2Fr$t4X7Zf8NOew3FLOH', element_name: 'Jacket Leg A1', model_uri: 'models/jacket.ifc', activity_ids: ['A2'] }],
      spatial_zones: [{ id: 'ZONE-A', name: 'Yard Bay 1', max_crews: 3, adjacent_zone_ids: ['ZONE-B'] }],
      recipes: [{ id: 'REC1', name: 'Jacket Assembly', steps: [{ op: 'fitup' }, { op: 'weld' }] }],
      boq_items: [{ id: 'BOQ1', code: 'ST-01', description: 'Primary Steel', quantity: 160, unit: 'mt', unit_rate: 4200, activity_ids: ['A2'] }],
      crew_catalog: [{ id: 'CREW-1', size: 6 }],
      material_catalog: [{ id: 'MAT-1', name: 'S355 Steel' }],
      skedy_runs: [{ id: 'SK1', prompt: 'Accelerate welding by 15%' }],
      time_location: { axis_unit: 'm', min_station: 0, max_station: 500, time_buffer_min: 480, space_buffer: 25, zones: [] },
      xlg_graph: { nodes: ['A1', 'A2', 'A3'], edges: [['A1', 'A2']] },
    },
    quality_and_field: {
      dcma_thresholds: { missing_logic_max_pct: 5.0, high_float_max_pct: 5.0 },
      fuse_snapshots: [{ date: '2026-12-17', score: 94 }],
      global_change_rules: [{ id: 'GC1', name: 'Mark Heavy Lift' }],
      saved_filters: [{ id: 'FLT1', name: 'Critical Offshore' }],
      custom_reports: [{ id: 'RPT1', name: 'Weekly Progress' }],
      field_logs: [{ id: 'FL1', date: '2026-12-16', note: 'Crane certified' }],
      daily_records: [{ id: 'DR1', workers: 42 }],
      review_drafts: [{ id: 'RD1', status: 'open' }],
      provenance_log: [{ batch_id: 'B1', schema: 'solvarium-changes/1', actor: 'slv-bench', timestamp_iso: '2026-12-17T00:00:00Z', summary: 'Seed', op_count: 3 }],
    },
    views: {
      layouts: [{ id: 'LAY1', name: 'Classic Schedule', columns: ['code', 'name', 'orig_dur'] }],
      gantt_overlays: { progressLine: true, curtains: [{ label: 'Monsoon', start: 1000, end: 3000 }] },
      workspace_state: { activeTab: 'gantt', splitMode: 'horizontal' },
    },
    extensions: {
      namespaces: {
        F200: { schema_version: 1, payload: { signoffs: [{ id: 'S1', role: 'PCM', approved: true }] } },
        F212: { schema_version: 1, payload: { benchmark: true } },
      },
    },
    dictionaries: {
      schema_version: 3,
      calendars: [], resources: [], roles: [], cost_accounts: [], step_templates: [], curves: [], financial_periods: [], code_types: [], udf_defs: [],
      usage_index: { 'calendar:cal_5d': [{ project_id: 'BENCH-SLV-01', entity_count: 3 }] },
    },
    envelope: null,
  };
}

function makeStats(samples: number[]): SlvBenchStats {
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  const q = (p: number): number => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1))] || 0;
  return {
    runs: sorted.length,
    minMs: r3(sorted[0] || 0),
    medianMs: r3(q(0.5)),
    meanMs: r3(sorted.length ? sum / sorted.length : 0),
    p95Ms: r3(q(0.95)),
    maxMs: r3(sorted[sorted.length - 1] || 0),
  };
}

async function ensureWasmReady(opts: SlvBenchOptions | undefined): Promise<boolean> {
  if (opts && opts.wasm) {
    await (engineApi as AnyRecord).load(opts.wasm);
    return true;
  }
  const ok = await (engineApi as AnyRecord).load();
  return !!ok;
}

export async function runSlvScaleSuite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const runs = Math.max(1, Number(opts.runs) || 1);
  const warmup = Math.max(0, opts.warmup == null ? 0 : Number(opts.warmup));
  const seed = opts.seed ?? 42;
  const wasmMod = opts.wasm || null;
  const wasmReady = await ensureWasmReady(opts);
  const meta = SLV_SUITE_META['slv-scale'];
  const sizes = meta.cases.map((c) => c.n!);
  if (!wasmReady) {
    return meta.cases.map((c) => ({
      id: c.id,
      suiteId: 'slv-scale',
      label: c.label,
      fixture: c.fixture,
      size: c.n!,
      sizeUnit: 'activities',
      warmup: 0,
      runs: 0,
      stats: makeStats([0]),
      throughput: 0,
      throughputUnit: 'act/s',
      budgetMs: c.budgetMs,
      parityOk: null,
      wasmUnavailable: true,
      digest: { activities: c.n, wasmUnavailable: true },
    }));
  }
  if (warmup > 0) await runSlvScaleBench({ sizes: [sizes[0]], seed, wasm: wasmMod });
  const perCaseSamples = new Map<string, number[]>(meta.cases.map((c) => [c.id, []]));
  const lastRowByN = new Map<number, AnyRecord>();
  for (let i = 0; i < runs; i++) {
    const res = await runSlvScaleBench({ sizes, seed, wasm: wasmMod }) as { rows: AnyRecord[] };
    for (const row of res.rows) {
      const def = meta.cases.find((c) => c.n === row.activities);
      if (!def) continue;
      perCaseSamples.get(def.id)!.push(row.wasmCpmMs);
      lastRowByN.set(row.activities, row);
    }
  }
  return meta.cases.map((c) => {
    const row = lastRowByN.get(c.n!);
    const stats = makeStats(perCaseSamples.get(c.id)!);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const throughput = sec > 0 ? r3(c.n! / sec) : 0;
    const parityOk = !!(row && row.exactMatch && row.slvDecodedOk);
    return {
      id: c.id,
      suiteId: 'slv-scale',
      label: c.label,
      fixture: c.fixture,
      size: c.n!,
      sizeUnit: 'activities',
      warmup: 0,
      runs,
      stats,
      throughput,
      throughputUnit: 'act/s',
      budgetMs: c.budgetMs,
      parityOk,
      parityLabel: parityOk ? 'EXACT' : 'MISMATCH',
      digest: row ? {
        activities: row.activities,
        links: row.links,
        makespanMin: row.makespanMin,
        criticalCount: row.criticalCount,
        jsOracleMs: row.jsOracleMs,
        wasmCpmMs: row.wasmCpmMs,
        slvRoundtripMs: row.slvRoundtripMs,
        slvBytesLen: row.slvBytesLen,
        speedup: row.speedup,
        checksum: row.checksum,
        wasmChecksum: row.wasmChecksum,
        exactMatch: row.exactMatch,
        slvDecodedOk: row.slvDecodedOk,
      } : null,
    };
  });
}

export async function runSlvCodecSuite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const runs = Math.max(1, Number(opts.runs) || 3);
  const warmup = Math.max(0, opts.warmup == null ? 1 : Number(opts.warmup));
  const now = opts.now || defaultNow;
  const wasmReady = await ensureWasmReady(opts);
  const def = SLV_SUITE_META['slv-codec'].cases[0];
  if (!wasmReady) {
    return [{
      id: def.id,
      suiteId: 'slv-codec',
      label: def.label,
      fixture: def.fixture,
      size: 0,
      sizeUnit: 'bytes',
      warmup: 0,
      runs: 0,
      stats: makeStats([0]),
      throughput: 0,
      throughputUnit: 'KB/s',
      budgetMs: def.budgetMs,
      parityOk: null,
      wasmUnavailable: true,
      digest: { domains: 10, wasmUnavailable: true },
    }];
  }
  const doc = buildRichSlvDocument();
  const api = engineApi as AnyRecord;
  const runOnce = (): AnyRecord => {
    const enc = api.slvEncode(doc);
    if (!enc || !enc.ok) throw new Error((enc && enc.error) || 'slvEncode failed');
    const bytes = base64ToBytes(enc.base64);
    const val = api.slvValidate(bytes);
    const dec = api.slvDecode(bytes);
    const enc2 = dec && dec.ok ? api.slvEncode(dec.document) : null;
    const valid = !!(val && val.ok && val.report && val.report.valid);
    const checksumsVerified = (val && val.report && val.report.checksums_verified) || 0;
    const byteIdentical = !!(enc2 && enc2.ok && enc2.base64 === enc.base64);
    const domains = dec && dec.ok && dec.document ? 10 : 0;
    return {
      domains,
      byteLength: bytes.length,
      checksumsVerified,
      valid,
      byteIdentical,
      sha256Verified: valid && checksumsVerified >= 10,
    };
  };
  let digest: AnyRecord | null = null;
  for (let w = 0; w < warmup; w++) digest = runOnce();
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t0 = now();
    digest = runOnce();
    samples.push(Math.max(0, now() - t0));
  }
  const stats = makeStats(samples);
  const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
  const size = (digest && digest.byteLength) || 0;
  const throughput = sec > 0 ? r3((size / 1024) / sec) : 0;
  const parityOk = !!(digest && digest.sha256Verified && digest.byteIdentical);
  return [{
    id: def.id,
    suiteId: 'slv-codec',
    label: def.label,
    fixture: def.fixture,
    size,
    sizeUnit: 'bytes',
    warmup,
    runs,
    stats,
    throughput,
    throughputUnit: 'KB/s',
    budgetMs: def.budgetMs,
    parityOk,
    parityLabel: parityOk ? 'SHA-256' : 'FAIL',
    digest,
  }];
}

function roundTripFormat(doc: AnyRecord, format: string, sprjFixture: Uint8Array | null): AnyRecord {
  const api = engineApi as AnyRecord;
  const expectedActs: number = doc.project.activities.length;
  if (format === 'slv') {
    const enc = api.slvEncode(doc);
    if (!enc || !enc.ok) return { ok: false, bytes: 0, activities: 0, error: (enc && enc.error) || 'encode failed' };
    const bytes = base64ToBytes(enc.base64);
    const dec = api.slvDecode(bytes);
    const acts = dec && dec.ok && dec.document && dec.document.project ? dec.document.project.activities.length : 0;
    return { ok: !!(dec && dec.ok && acts === expectedActs), bytes: bytes.length, activities: acts, format };
  }
  if (format === 'sprj') {
    const src = sprjFixture || buildSyntheticSprjBytes();
    const imp = api.slvImportForeign('sprj', src, 'bench.sprj');
    if (!imp || !imp.ok || !imp.document) return { ok: false, bytes: 0, activities: 0, error: (imp && imp.error) || 'sprj import failed' };
    const exp = api.slvExportForeign(imp.document, 'sprj');
    if (!exp || !exp.ok || !exp.base64) return { ok: false, bytes: 0, activities: 0, error: (exp && exp.error) || 'sprj export failed' };
    const outBytes = base64ToBytes(exp.base64);
    const byteExact = outBytes.length === src.length && outBytes.every((b, idx) => b === src[idx]);
    return { ok: byteExact, bytes: outBytes.length, byteExact, format };
  }
  const exp = api.slvExportForeign(doc, format);
  if (!exp || !exp.ok) return { ok: false, bytes: 0, activities: 0, error: (exp && exp.error) || 'export failed' };
  let bytes: Uint8Array;
  if (exp.base64) bytes = base64ToBytes(exp.base64);
  else if (typeof exp.text === 'string') bytes = textToBytes(exp.text);
  else bytes = textToBytes(JSON.stringify(exp.data || {}));
  const imp = api.slvImportForeign(format, bytes, `bench.${format}`);
  const acts = imp && imp.ok && imp.document && imp.document.project ? imp.document.project.activities.length : 0;
  return { ok: !!(imp && imp.ok && acts === expectedActs), bytes: bytes.length, activities: acts, format };
}

export async function runSlvFormatsSuite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const runs = Math.max(1, Number(opts.runs) || 3);
  const warmup = Math.max(0, opts.warmup == null ? 1 : Number(opts.warmup));
  const now = opts.now || defaultNow;
  const wasmReady = await ensureWasmReady(opts);
  const meta = SLV_SUITE_META['slv-formats'];
  if (!wasmReady) {
    return meta.cases.map((c) => ({
      id: c.id,
      suiteId: 'slv-formats',
      label: c.label,
      fixture: c.fixture,
      size: 0,
      sizeUnit: 'bytes',
      warmup: 0,
      runs: 0,
      stats: makeStats([0]),
      throughput: 0,
      throughputUnit: 'KB/s',
      budgetMs: c.budgetMs,
      parityOk: null,
      wasmUnavailable: true,
      digest: { format: c.format, wasmUnavailable: true },
    }));
  }
  const doc = buildRichSlvDocument();
  const sprjFixture = buildSyntheticSprjBytes();
  const results: SlvBenchResultRow[] = [];
  for (const c of meta.cases) {
    let digest: AnyRecord | null = null;
    for (let w = 0; w < warmup; w++) digest = roundTripFormat(doc, c.format!, sprjFixture);
    const samples: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = now();
      digest = roundTripFormat(doc, c.format!, sprjFixture);
      samples.push(Math.max(0, now() - t0));
    }
    const stats = makeStats(samples);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const size = (digest && digest.bytes) || 0;
    const throughput = sec > 0 ? r3((size / 1024) / sec) : 0;
    const parityOk = !!(digest && digest.ok);
    results.push({
      id: c.id,
      suiteId: 'slv-formats',
      label: c.label,
      fixture: c.fixture,
      size,
      sizeUnit: 'bytes',
      warmup,
      runs,
      stats,
      throughput,
      throughputUnit: 'KB/s',
      budgetMs: c.budgetMs,
      parityOk,
      parityLabel: parityOk ? 'EXACT' : 'FAIL',
      digest,
    });
  }
  return results;
}

function buildW2BenchProject(n: number, opts: { hardConstraints?: number; redundant?: boolean } = {}): AnyRecord {
  const cal = makeCalendar('wd5', '5d', [1, 1, 1, 1, 1, 0, 0], 0, 1500);
  const activities: AnyRecord[] = [];
  for (let i = 0; i < n; i++) {
    const id = `A${String(i + 1).padStart(4, '0')}`;
    const preds: Array<{ id: string; type: string; lag: number }> = [];
    if (i > 0) {
      preds.push({ id: `A${String(i).padStart(4, '0')}`, type: 'FS', lag: 0 });
      if (i > 3 && i % 5 === 0) {
        preds.push({ id: `A${String(i - 3).padStart(4, '0')}`, type: 'FS', lag: 0 });
      }
      if (opts.redundant && i > 2 && i % 4 === 0) {
        preds.push({ id: `A${String(i - 2).padStart(4, '0')}`, type: 'FS', lag: 0 });
      }
    }
    const act: AnyRecord = {
      id,
      name: `Task ${i + 1}`,
      wbs: `W${(i % 6) + 1}`,
      dur: (i % 7) + 2,
      cal: 'wd5',
      status: 'NotStart',
      preds,
      req: {},
      cstr: null,
      cstr2: null,
    };
    if (opts.hardConstraints && i > 10 && i % Math.max(2, Math.floor(n / opts.hardConstraints)) === 0) {
      act.cstr = { type: 'FNLT', day: Math.max(10, i * 2) };
    }
    activities.push(act);
  }
  return {
    horizon: 1500,
    defaultCal: 'wd5',
    dataDate: 0,
    startDate: '2024-07-15',
    dayCost: 500,
    calendars: { wd5: cal },
    resources: [],
    activities,
  };
}

function buildW2MeasuredMileSheets(periods: number): Array<{ name: string; rows: unknown[][] }> {
  const rows: unknown[][] = [['Week', 'Quantity (m3)', 'Man-hours', 'Impacted']];
  for (let i = 1; i <= periods; i++) {
    const impacted = i > Math.floor(periods / 3);
    const qty = 80 + (i % 25) * 4;
    const hours = impacted ? Math.round(qty * 0.72) : Math.round(qty * 0.5);
    rows.push([`W${i}`, qty, hours, impacted ? 'Yes' : 'No']);
  }
  return [{ name: 'Production', rows }];
}

export async function runAnalysisW2Suite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const runs = Math.max(1, Number(opts.runs) || 3);
  const warmup = Math.max(0, opts.warmup == null ? 1 : Number(opts.warmup));
  const now = opts.now || defaultNow;
  const wasmReady = await ensureWasmReady(opts);
  const meta = SLV_SUITE_META['analysis-w2'];
  if (!wasmReady) {
    return meta.cases.map((c) => ({
      id: c.id,
      suiteId: 'analysis-w2',
      label: c.label,
      fixture: c.fixture,
      size: c.n || 0,
      sizeUnit: 'items',
      warmup: 0,
      runs: 0,
      stats: makeStats([0]),
      throughput: 0,
      throughputUnit: 'items/s',
      budgetMs: c.budgetMs,
      parityOk: null,
      wasmUnavailable: true,
      digest: { wasmUnavailable: true },
    }));
  }

  const pDrag = buildW2BenchProject(200);
  const pInt = buildW2BenchProject(500, { redundant: true });
  const pFloat = buildW2BenchProject(300, { hardConstraints: 40 });
  const mmSheets = buildW2MeasuredMileSheets(120);
  const pCrash = buildW2BenchProject(100);
  const crashOptsBy: Record<string, Array<{ cap: number; slope: number; mode: string; total: number; minRem: number }>> = {};
  const crashActivitiesInput: Record<string, { slope: number }> = {};
  for (const a of pCrash.activities as Array<{ id: string; dur: number }>) {
    const slope = 100 + ((parseInt(a.id.slice(1), 10) * 17) % 150);
    crashActivitiesInput[a.id] = { slope };
    const cap = Math.floor(a.dur * 0.4 + 1e-9);
    if (cap >= 1) {
      crashOptsBy[a.id] = [{ cap, slope, mode: 'LINEAR', total: slope * cap, minRem: 1 }];
    }
  }
  const crashEndId = (pCrash.activities[pCrash.activities.length - 1] as { id: string }).id;

  const runners: Record<string, { size: number; unit: string; runWasm: () => unknown; runJs: () => unknown; check: (w: AnyRecord, j: AnyRecord) => boolean }> = {
    'w2-drag-200': {
      size: 200,
      unit: 'acts',
      runWasm: () => wasmComputeDrag(pDrag),
      runJs: () => computeDragTable(pDrag, { mode: 'cpm' }),
      check: (w, j) => !!w && w.ok && w.baseMakespan === j.base.makespan && w.rows.length === j.rows.length && w.rows.every((r: AnyRecord, i: number) => r.id === j.rows[i].id && r.drag === j.rows[i].drag && r.dragWd === j.rows[i].dragWd),
    },
    'w2-integrity-500': {
      size: 500,
      unit: 'acts',
      runWasm: () => wasmRunGuards(pInt),
      runJs: () => {
        const prev = (engineApi as AnyRecord).flag;
        (engineApi as AnyRecord).flag = false;
        try { return runGuards(pInt); } finally { (engineApi as AnyRecord).flag = prev; }
      },
      check: (w, j) => !!w && w.ok && w.loops.length === j.loops.length && w.redundant.length === j.redundant.length && w.openEnds.n === j.openEnds.n,
    },
    'w2-floatdiag-300': {
      size: 300,
      unit: 'acts',
      runWasm: () => wasmFloatDiag(pFloat, 40),
      runJs: () => {
        const prev = (engineApi as AnyRecord).flag;
        (engineApi as AnyRecord).flag = false;
        try {
          const cpm = solveCPM(pFloat);
          const sched = scheduleOf(pFloat, cpm);
          return { negativeFloat: negativeFloatGroups(sched as FloatDiagSchedule), constraintFloat: constraintFloat(sched as FloatDiagSchedule, { cap: 40 }) };
        } finally { (engineApi as AnyRecord).flag = prev; }
      },
      check: (w, j) => !!w && w.ok && w.negativeFloat.total === j.negativeFloat.total && w.constraintFloat.total === j.constraintFloat.total && w.constraintFloat.rows.every((r: AnyRecord, i: number) => r.id === j.constraintFloat.rows[i].id && r.gainWd === j.constraintFloat.rows[i].gainWd),
    },
    'w2-measured-mile': {
      size: 120,
      unit: 'periods',
      runWasm: () => wasmMeasuredMile(mmSheets, { rate: 85 }),
      runJs: () => {
        const prev = (engineApi as AnyRecord).flag;
        (engineApi as AnyRecord).flag = false;
        try { return measuredMile(mmSheets, { rate: 85 }); } finally { (engineApi as AnyRecord).flag = prev; }
      },
      check: (w, j) => !!w && w.ok === j.ok && w.lostH === j.lostH && w.cost === j.cost,
    },
    'w2-crash-curve': {
      size: 100,
      unit: 'acts',
      runWasm: () => wasmCrashCurve({ project: pCrash, endId: crashEndId, optionsBy: crashOptsBy, rateWeek: 7000, normalDirect: 100000, maxSteps: 15 }),
      runJs: () => {
        const prev = (engineApi as AnyRecord).flag;
        (engineApi as AnyRecord).flag = false;
        try {
          const model = crashModel(pCrash, { indirectEndMilestone: crashEndId, money: { indirectRateWeek: 7000 }, crashLimitPct: 40, activities: crashActivitiesInput }, { coverage: 'full', normalDirect: 100000 });
          void minCut;
          return model.run(model.start(), 15);
        } finally { (engineApi as AnyRecord).flag = prev; }
      },
      check: (w, j) => !!w && w.ok && w.log.length === j.log.length && Math.abs(w.added - j.added) < 1e-6 && w.log[w.log.length - 1].end === j.log[j.log.length - 1].end,
    },
  };

  const results: SlvBenchResultRow[] = [];
  for (const c of meta.cases) {
    const spec = runners[c.id];
    let wOut: AnyRecord = {};
    let jOut: AnyRecord = {};
    for (let w = 0; w < warmup; w++) wOut = spec.runWasm() as AnyRecord;
    const wSamples: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = now();
      wOut = spec.runWasm() as AnyRecord;
      wSamples.push(Math.max(0, now() - t0));
    }
    const tJs0 = now();
    jOut = spec.runJs() as AnyRecord;
    const jsMs = Math.max(0.001, now() - tJs0);
    const stats = makeStats(wSamples);
    const speedup = stats.medianMs > 0 ? r3(jsMs / stats.medianMs) : 1;
    const parityOk = spec.check(wOut, jOut);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const throughput = sec > 0 ? r3(spec.size / sec) : 0;
    results.push({
      id: c.id,
      suiteId: 'analysis-w2',
      label: c.label,
      fixture: c.fixture,
      size: spec.size,
      sizeUnit: spec.unit,
      warmup,
      runs,
      stats,
      throughput,
      throughputUnit: `${spec.unit}/s`,
      budgetMs: c.budgetMs,
      parityOk,
      parityLabel: parityOk ? `EXACT · ${speedup}x` : 'MISMATCH',
      digest: { wasmMs: stats.medianMs, jsMs: r3(jsMs), speedup, parityOk },
    });
  }
  return results;
}

function buildW3CollapsedFixture(nBase: number, nEvents: number): { rev: CollapsedRevision; events: Array<{ id: string; title: string; tag: string }> } {
  const cal = makeCalendar('wd5', '5d', [1, 1, 1, 1, 1, 0, 0], 0, 2000);
  const activities: CollapsedActivity[] = [];
  const events: Array<{ id: string; title: string; tag: string }> = [];
  let prevId: string | null = null;
  for (let i = 0; i < nBase; i++) {
    const id = `A${String(i + 1).padStart(4, '0')}`;
    const complete = i < Math.floor(nBase * 0.6);
    activities.push({
      id,
      name: `Work ${i + 1}`,
      wbs: `W${(i % 4) + 1}`,
      dur: (i % 5) + 2,
      cal: 'wd5',
      status: complete ? 'Complete' : 'NotStart',
      actStart: complete ? i * 3 : null,
      actFinish: complete ? i * 3 + ((i % 5) + 2) : null,
      preds: prevId ? [{ id: prevId, type: 'FS', lag: 0 }] : [],
      req: {},
    });
    prevId = id;
    if (events.length < nEvents && i > 0 && i % Math.max(2, Math.floor(nBase / (nEvents + 1))) === 0) {
      const evId = `E${events.length + 1}`;
      const dId = `D_${evId}`;
      events.push({ id: evId, title: `Delay ${events.length + 1}`, tag: events.length % 2 ? 'contractor' : 'employer' });
      activities.push({
        id: dId,
        name: `Fragnet ${evId}`,
        wbs: `TIA ${evId}`,
        tia: evId,
        dur: 3 + (events.length % 3),
        cal: 'wd5',
        status: complete ? 'Complete' : 'NotStart',
        actStart: complete ? i * 3 + 2 : null,
        actFinish: complete ? i * 3 + 5 : null,
        preds: [{ id, type: 'FS', lag: 0 }],
        req: {},
      });
      prevId = dId;
    }
  }
  return {
    rev: {
      label: 'Update 10',
      startDate: '2024-07-15',
      project: {
        horizon: 2000,
        defaultCal: 'wd5',
        dataDate: Math.floor(nBase * 0.6) * 3,
        startDate: '2024-07-15',
        calendars: { wd5: cal },
        resources: [],
        activities,
      },
    },
    events,
  };
}

function buildW3McResult(iterations: number, nEvents: number): AnyRecord {
  const wdIdx = new Int32Array(500);
  for (let i = 0; i < 500; i++) wdIdx[i] = Math.floor((i * 5) / 7);
  const finish0 = new Float64Array(iterations);
  const cost = new Float64Array(iterations);
  const firedBits = new Uint8Array(iterations * nEvents);
  const events = Array.from({ length: nEvents }, (_, e) => ({ id: `R${e + 1}`, cruciality: 0.1 }));
  let s = 9876543;
  const next = (): number => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < iterations; i++) {
    let f = 140 + Math.floor(next() * 25);
    let c = 100000 + next() * 15000;
    for (let e = 0; e < nEvents; e++) {
      if (next() < (e === 0 ? 0.35 : 0.1)) {
        firedBits[i * nEvents + e] = 1;
        f += e === 0 ? 45 : 3;
        c += 10000 + e * 1000;
      }
    }
    finish0[i] = Math.min(499, f);
    cost[i] = c;
  }
  return {
    iterations,
    hasCost: true,
    cost,
    firedBits,
    events,
    durStats: [{ id: 'A1', sd: 2.0, costCorr: 0.35 }],
    names: { A1: 'Act 1', END: 'Finish' },
    wdIdx,
    tracked: ['END'],
    det: { EF: { END: 155 } },
    finish: [finish0],
  };
}

export async function runAnalysisW3Suite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const runs = Math.max(1, Number(opts.runs) || 3);
  const warmup = Math.max(0, opts.warmup == null ? 1 : Number(opts.warmup));
  const now = opts.now || defaultNow;
  const wasmReady = await ensureWasmReady(opts);
  const meta = SLV_SUITE_META['analysis-w3'];
  if (!wasmReady) {
    return meta.cases.map((c) => ({
      id: c.id,
      suiteId: 'analysis-w3',
      label: c.label,
      fixture: c.fixture,
      size: c.n || 0,
      sizeUnit: 'items',
      warmup: 0,
      runs: 0,
      stats: makeStats([0]),
      throughput: 0,
      throughputUnit: 'items/s',
      budgetMs: c.budgetMs,
      parityOk: null,
      wasmUnavailable: true,
      digest: { wasmUnavailable: true },
    }));
  }

  const mmSheets = buildW2MeasuredMileSheets(1000);
  const { rev: colRev, events: colEvents } = buildW3CollapsedFixture(120, 8);
  const corrGroups = Array.from({ length: 17 }, (_, i) => ({ id: `G${i}`, acts: [`V${i}`, `V${i + 1}`], rho: 0.85 }));
  corrGroups.push({ id: 'G_NEG', acts: ['V0', 'V17'], rho: -0.9 });
  const spA = new Float64Array(10000);
  const spB = new Float64Array(10000);
  for (let i = 0; i < 10000; i++) {
    spA[i] = Math.sin(i * 0.17) + (i % 7) * 0.1;
    spB[i] = Math.sin(i * 0.17 + 0.4) + (i % 5) * 0.15;
  }
  const wxRows = Array.from({ length: 14600 }, (_, i) => ({
    t: Date.UTC(2020, 0, 1) + i * 3 * 3600e3,
    hs: Math.max(0.2, 1.4 + 1.3 * Math.sin(i * 0.045)),
    tp: 6.5 + 2.0 * Math.sin(i * 0.03),
  }));
  const wxOp = { hs: 2.0, alpha: 0.85, tpMin: 4.5, tpMax: 10.5, hours: 18 };
  const mcRes = buildW3McResult(10000, 12);

  const runWithJs = <T>(fn: () => T): T => {
    const prev = (engineApi as AnyRecord).flag;
    (engineApi as AnyRecord).flag = false;
    try { return fn(); } finally { (engineApi as AnyRecord).flag = prev; }
  };

  const runners: Record<string, { size: number; unit: string; runWasm: () => unknown; runJs: () => unknown; check: (w: AnyRecord, j: AnyRecord) => boolean }> = {
    'w3-measured-mile': {
      size: 1000,
      unit: 'periods',
      runWasm: () => wasmMeasuredMile(mmSheets, { rate: 95.5 }),
      runJs: () => runWithJs(() => measuredMile(mmSheets, { rate: 95.5 })),
      check: (w, j) => !!w && w.ok === j.ok && w.lostH === j.lostH && w.cost === j.cost,
    },
    'w3-collapsed': {
      size: 120,
      unit: 'acts',
      runWasm: () => wasmCollapse(colRev, colEvents),
      runJs: () => runWithJs(() => collapse(colRev, colEvents)),
      check: (w, j) => !!w && w.ok === j.ok && w.deltaWd === j.deltaWd && w.fidelityWd === j.fidelityWd && w.each.length === j.each.length,
    },
    'w3-correlate': {
      size: 10000,
      unit: 'samples',
      runWasm: () => ({ mat: wasmCheckMatrix(corrGroups), rho: wasmSpearman(spA, spB) }),
      runJs: () => runWithJs(() => ({ mat: checkMatrix(corrGroups), rho: spearman(spA, spB) })),
      check: (w, j) => !!w && !!w.mat && w.mat.ok === j.mat.ok && Math.abs(w.mat.minEig - j.mat.minEig) < 1e-8 && Math.abs(w.rho - j.rho) < 1e-12,
    },
    'w3-weather': {
      size: 14600,
      unit: 'steps',
      runWasm: () => ({ work: wasmMonthlyWorkability(wxRows, wxOp), wait: wasmWaitingTime(wxRows, 3, wxOp, 0, { samples: 1000, seed: 42 })?.value }),
      runJs: () => runWithJs(() => ({ work: monthlyWorkability(wxRows, wxOp), wait: waitingTime(wxRows, 3, wxOp, 0, { samples: 1000, seed: 42 }) })),
      check: (w, j) => !!w && Array.isArray(w.work) && w.wait?.p50 === j.wait?.p50 && w.wait?.p90 === j.wait?.p90 && Math.abs((w.work[0] ?? 0) - (j.work[0] ?? 0)) < 1e-12,
    },
    'w3-qsra': {
      size: 10000,
      unit: 'iters',
      runWasm: () => ({
        shape: wasmDetectShape(mcRes.finish[0], mcRes.wdIdx),
        tail: wasmTailAnalysis(mcRes.finish[0], mcRes.wdIdx, mcRes.firedBits, mcRes.events.map((e: AnyRecord) => e.id), mcRes.wdIdx[155], 90, 10),
      }),
      runJs: () => runWithJs(() => ({ shape: detectShape(mcRes, 0), tail: tailAnalysis(mcRes, { percentile: 90, k: 0, top: 10 }) })),
      check: (w, j) => !!w && w.shape?.shape === j.shape?.shape && w.tail?.tailRuns === j.tail?.tailRuns && w.tail?.groups.length === j.tail?.groups.length,
    },
    'w3-sensitivity': {
      size: 10000,
      unit: 'iters',
      runWasm: () => ({
        evCorr: wasmCostTornadoEvents(mcRes.cost, mcRes.firedBits, mcRes.events.length),
        hist: wasmHistogram(mcRes.finish[0], 24),
      }),
      runJs: () => runWithJs(() => ({ torn: costTornado(mcRes, 10), hist: histogram(mcRes, 0, 24) })),
      check: (w, j) => !!w && !!w.evCorr && Array.isArray(w.hist) && w.hist.length === j.hist.length && w.hist.every((b: AnyRecord, i: number) => b.n === j.hist[i].n),
    },
  };

  const results: SlvBenchResultRow[] = [];
  for (const c of meta.cases) {
    const spec = runners[c.id];
    let wOut: AnyRecord = {};
    let jOut: AnyRecord = {};
    for (let w = 0; w < warmup; w++) wOut = spec.runWasm() as AnyRecord;
    const wSamples: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = now();
      wOut = spec.runWasm() as AnyRecord;
      wSamples.push(Math.max(0, now() - t0));
    }
    const tJs0 = now();
    jOut = spec.runJs() as AnyRecord;
    const jsMs = Math.max(0.001, now() - tJs0);
    const stats = makeStats(wSamples);
    const speedup = stats.medianMs > 0 ? r3(jsMs / stats.medianMs) : 1;
    const parityOk = spec.check(wOut, jOut);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const throughput = sec > 0 ? r3(spec.size / sec) : 0;
    results.push({
      id: c.id,
      suiteId: 'analysis-w3',
      label: c.label,
      fixture: c.fixture,
      size: spec.size,
      sizeUnit: spec.unit,
      warmup,
      runs,
      stats,
      throughput,
      throughputUnit: `${spec.unit}/s`,
      budgetMs: c.budgetMs,
      parityOk,
      parityLabel: parityOk ? `EXACT · ${speedup}x` : 'MISMATCH',
      digest: { wasmMs: stats.medianMs, jsMs: r3(jsMs), speedup, parityOk },
    });
  }
  return results;
}

export async function runAnalysisW4Suite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const runs = Math.max(1, Number(opts.runs) || 3);
  const warmup = Math.max(0, opts.warmup == null ? 1 : Number(opts.warmup));
  const now = opts.now || defaultNow;
  const wasmReady = await ensureWasmReady(opts);
  const meta = SLV_SUITE_META['analysis-w4'];
  if (!wasmReady) {
    return meta.cases.map((c) => ({
      id: c.id,
      suiteId: 'analysis-w4',
      label: c.label,
      fixture: c.fixture,
      size: c.n || 0,
      sizeUnit: 'items',
      warmup: 0,
      runs: 0,
      stats: makeStats([0]),
      throughput: 0,
      throughputUnit: 'items/s',
      budgetMs: c.budgetMs,
      parityOk: null,
      wasmUnavailable: true,
      digest: { wasmUnavailable: true },
    }));
  }

  const mcRes = buildW3McResult(10000, 8);
  const postFin = new Float64Array(mcRes.finish[0].length);
  for (let i = 0; i < postFin.length; i++) postFin[i] = Math.max(100, mcRes.finish[0][i] - 8);
  const mcPost: AnyRecord = { ...mcRes, finish: [postFin] };

  const ldDay = 152;
  const ldDaysArr: number[] = Array.from(mcRes.finish[0] as Float64Array, (t) => Math.max(0, t - 1 - ldDay));
  const ldMoneyArr: number[] = ldDaysArr.map((d) => Math.min(Math.min(d, 30) * 5000, 120000));
  const crashRows = Array.from({ length: 10 }, (_, s) => ({
    step: s,
    acts: s ? [`A${s}`] : [],
    end: 170 - s * 2,
    wd: 120 - s,
    direct: 50000 + s * 4000,
    indirect: 10000 - s * 500,
    total: 60000 + s * 3500,
  }));
  const crashGains = new Float64Array(crashRows.map((r) => Math.max(0, crashRows[0].end - r.end)));

  const dayMs = 86_400_000;
  const baseMs = Date.UTC(2026, 0, 1);
  const acumenSamples = new Float64Array(10000);
  for (let i = 0; i < 10000; i++) acumenSamples[i] = baseMs + mcRes.finish[0][i] * dayMs;

  const paretoRecs: SolutionRecord[] = new Array(1500);
  let ps = 424242;
  const pNext = (): number => {
    ps = (ps * 1664525 + 1013904223) >>> 0;
    return ps / 4294967296;
  };
  const px = new Float64Array(1500);
  const py = new Float64Array(1500);
  const pn = new Float64Array(1500);
  for (let i = 0; i < 1500; i++) {
    const d = 100 + Math.floor(pNext() * 120);
    const c = 80000 + Math.floor(pNext() * 90000) + Math.max(0, 180 - d) * 350;
    px[i] = d;
    py[i] = c;
    pn[i] = i + 1;
    paretoRecs[i] = { key: `S${i + 1}`, n: i + 1, calendarDays: d, cost: c };
  }

  const runWithJs = <T>(fn: () => T): T => {
    const prev = (engineApi as AnyRecord).flag;
    (engineApi as AnyRecord).flag = false;
    try { return fn(); } finally { (engineApi as AnyRecord).flag = prev; }
  };

  const runners: Record<string, { size: number; unit: string; runWasm: () => unknown; runJs: () => unknown; check: (w: AnyRecord, j: AnyRecord) => boolean }> = {
    'w4-exposure': {
      size: 10000,
      unit: 'iters',
      runWasm: () => ({
        sum: wasmLdSummary(ldDaysArr, 30),
        hist: wasmLdHistogram(ldDaysArr),
        mHist: wasmLdMoneyHistogram(ldMoneyArr, 120000, 6),
        curve: wasmLdDelayCurve(ldDaysArr, 5000, 30, 120000),
        trade: wasmLdTradeoff(mcRes.finish[0], crashGains, ldDay, 5000, 30, 120000),
      }),
      runJs: () => runWithJs(() => ({
        sum: ldSummary(ldDaysArr, 30),
        hist: ldHistogram(ldDaysArr),
        mHist: ldMoneyHistogram(ldMoneyArr, { cap: 120000, bins: 6 }),
        curve: ldDelayCurve(ldDaysArr, { ldRate: 5000, capDays: 30, ldCap: 120000 }),
        trade: ldTradeoff(crashRows, mcRes, { k: 0, ldDay, ldRate: 5000, capDays: 30, ldCap: 120000 }),
      })),
      check: (w, j) => !!w && !!w.sum && w.sum.p80 === j.sum.p80 && w.sum.capHits === j.sum.capHits && !!w.trade && Math.abs(w.trade[1] - j.trade.rows[0].eld) < 1e-6,
    },
    'w4-jcl': {
      size: 10000,
      unit: 'iters',
      runWasm: () => ({
        sum: wasmCostSummary(mcRes.cost, 130000),
        hist: wasmCostHistogram(mcRes.cost, 24),
        p: wasmJcl(mcRes.finish[0], mcRes.cost, 175, 130000),
        late: wasmLateBuckets(mcRes.finish[0], mcRes.wdIdx, ldDay),
      }),
      runJs: () => runWithJs(() => ({
        sum: costSummary(mcRes, 130000),
        hist: costHistogram(mcRes, 24),
        p: jcl(mcRes, 0, 175, 130000),
        late: lateBuckets(mcRes, 0, ldDay),
      })),
      check: (w, j) => !!w && !!w.sum && w.sum.p80 === j.sum.p80 && Math.abs(w.p - j.p) < 1e-12 && w.hist.counts.every((c: number, i: number) => c === j.hist.counts[i]),
    },
    'w4-acumen': {
      size: 10000,
      unit: 'iters',
      runWasm: () => ({
        sum: wasmAcumenSummary(acumenSamples, baseMs + 155 * dayMs, [50, 75, 80, 90], baseMs),
        hist: wasmAcumenHistogram(acumenSamples, dayMs),
      }),
      runJs: () => runWithJs(() => ({
        sum: acumenSummary(acumenSamples, baseMs + 155 * dayMs, [50, 75, 80, 90], baseMs),
        hist: acumenHistogram(acumenSamples, dayMs),
      })),
      check: (w, j) => !!w && !!w.sum && w.sum.detP === j.sum.detP && Math.abs(w.sum.p[80] - j.sum.p[80]) < 1e-6 && w.hist.hits.length === j.hist.hits.length,
    },
    'w4-contingency': {
      size: 10000,
      unit: 'iters',
      runWasm: () => wasmScheduleContingency(mcRes.finish[0], mcRes.wdIdx, 155, 80, mcPost.finish[0], mcPost.wdIdx),
      runJs: () => runWithJs(() => scheduleContingency(mcRes, 80, mcPost)),
      check: (w, j) => !!w && w.bufferWd === j.bufferWd && w.mitigationSavedWd === j.mitigationSavedWd && w.targetDay === j.targetDay,
    },
    'w4-pareto': {
      size: 1500,
      unit: 'candidates',
      runWasm: () => wasmParetoOptimal(px, py, pn, -1, -1),
      runJs: () => runWithJs(() => paretoOptimal(paretoRecs, 'calendarDays', 'cost')),
      check: (w, j) => !!w && w.length === j.length && Array.from(w as Uint32Array).every((idx, k) => paretoRecs[idx].key === j[k]),
    },
  };

  const results: SlvBenchResultRow[] = [];
  for (const c of meta.cases) {
    const spec = runners[c.id];
    let wOut: AnyRecord = {};
    let jOut: AnyRecord = {};
    for (let w = 0; w < warmup; w++) wOut = spec.runWasm() as AnyRecord;
    const wSamples: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = now();
      wOut = spec.runWasm() as AnyRecord;
      wSamples.push(Math.max(0, now() - t0));
    }
    const tJs0 = now();
    jOut = spec.runJs() as AnyRecord;
    const jsMs = Math.max(0.001, now() - tJs0);
    const stats = makeStats(wSamples);
    const speedup = stats.medianMs > 0 ? r3(jsMs / stats.medianMs) : 1;
    const parityOk = spec.check(wOut, jOut);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const throughput = sec > 0 ? r3(spec.size / sec) : 0;
    results.push({
      id: c.id,
      suiteId: 'analysis-w4',
      label: c.label,
      fixture: c.fixture,
      size: spec.size,
      sizeUnit: spec.unit,
      warmup,
      runs,
      stats,
      throughput,
      throughputUnit: `${spec.unit}/s`,
      budgetMs: c.budgetMs,
      parityOk,
      parityLabel: parityOk ? `EXACT · ${speedup}x` : 'MISMATCH',
      digest: { wasmMs: stats.medianMs, jsMs: r3(jsMs), speedup, parityOk },
    });
  }
  return results;
}

export async function runAnalysisW5Suite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const runs = Math.max(1, Number(opts.runs) || 3);
  const warmup = Math.max(0, Number(opts.warmup ?? 1));
  const now = typeof opts.now === 'function' ? opts.now : defaultNow;
  const meta = SLV_SUITE_META['analysis-w5'];
  const wasmReady = await ensureWasmReady(opts);
  if (!wasmReady) {
    return meta.cases.map((c) => ({
      id: c.id,
      suiteId: 'analysis-w5',
      label: c.label,
      fixture: c.fixture,
      size: c.n || 0,
      sizeUnit: 'items',
      warmup: 0,
      runs: 0,
      stats: makeStats([0]),
      throughput: 0,
      throughputUnit: 'items/s',
      budgetMs: c.budgetMs,
      parityOk: null,
      wasmUnavailable: true,
      digest: { wasmUnavailable: true },
    }));
  }

  let seed = 515151;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // 1) ALICE Materials fixture: 20 reusable materials, 400 holds, 1200d makespan + cash events
  const makespan = 1200;
  const matPool: Array<{ name: string; type: string; qty?: number; unitCost?: number }> = [];
  for (let m = 0; m < 20; m++) matPool.push({ name: `FORM-${m}`, type: 'Reusable', qty: 18 });
  matPool.push({ name: 'CASH-A', type: 'Consumable', unitCost: 1 });
  const matActs: AliceMaterialProject['activities'] = [];
  const matS: Record<string, number> = {};
  const matF: Record<string, number> = {};
  const holdMatIdx = new Uint32Array(400);
  const holdFroms = new Int32Array(400);
  const holdTos = new Int32Array(400);
  const holdUnits = new Float64Array(400);
  const matQtys = new Float64Array(20).fill(18);
  for (let i = 0; i < 400; i++) {
    const m = i % 20;
    const s = Math.floor(rand() * 900);
    const f = s + 20 + Math.floor(rand() * 140);
    const u = 1 + Math.floor(rand() * 5);
    const el = `EL-${i}`;
    const reqId = `R-${i}`;
    const supId = `S-${i}`;
    matS[reqId] = s; matF[reqId] = s + 10;
    matS[supId] = f - 10; matF[supId] = f;
    matActs.push(
      { id: reqId, preds: [], alice: { element: el, materials: [{ name: `FORM-${m}`, action: 'Requires', amount: u }] } },
      { id: supId, preds: [], alice: { element: el, materials: [{ name: `FORM-${m}`, action: 'Supplies', amount: u }] } },
    );
    holdMatIdx[i] = m;
    holdFroms[i] = s;
    holdTos[i] = f;
    holdUnits[i] = u;
  }
  const cashDays = new Int32Array(300);
  const cashKinds = new Uint8Array(300);
  const cashAmts = new Float64Array(300);
  const cashRanks = new Uint32Array(300);
  for (let i = 0; i < 300; i++) {
    const cid = `C-${String(i).padStart(4, '0')}`;
    const isProv = i % 3 === 0;
    const d = Math.floor((i / 300) * makespan);
    const amt = isProv ? 320 : 120;
    matS[cid] = d; matF[cid] = d;
    matActs.push({ id: cid, preds: [], alice: { materials: [{ name: 'CASH-A', action: isProv ? 'Provides' : 'Requires', amount: amt }] } });
    cashDays[i] = d;
    cashKinds[i] = isProv ? 0 : 1;
    cashAmts[i] = amt;
    cashRanks[i] = i;
  }
  const matProj: AliceMaterialProject = { activities: matActs, alice: { materials: matPool } };
  const matRes: AliceScheduleResult = { ok: true, S: matS, F: matF, makespan };

  // 2) Manpower Peak fixture: 40 resources × 1500 days
  const mpResCount = 40;
  const mpDays = 1500;
  const mpResources: Array<{ id: string; name: string; cap: number | null }> = [];
  const mpUsage: Record<string, Float64Array> = {};
  const mpFlat = new Float64Array(mpResCount * mpDays);
  const mpOffsets = new Uint32Array(mpResCount);
  const mpLens = new Uint32Array(mpResCount);
  const mpCaps = new Float64Array(mpResCount);
  for (let r = 0; r < mpResCount; r++) {
    const id = `RES-${String(r).padStart(2, '0')}`;
    const cap = r % 4 === 0 ? null : 14 + (r % 7);
    mpResources.push({ id, name: `Crew ${r}`, cap });
    const arr = new Float64Array(mpDays);
    for (let d = 0; d < mpDays; d++) arr[d] = Math.floor(rand() * 20);
    mpUsage[id] = arr;
    mpOffsets[r] = r * mpDays;
    mpLens[r] = mpDays;
    mpCaps[r] = cap == null ? Number.NaN : cap;
    mpFlat.set(arr, r * mpDays);
  }

  // 3) Spider Risk Scatter Area fixture: 10,000 iterations
  const spN = 10000;
  const spFin0 = new Float64Array(spN);
  const spCost = new Float64Array(spN);
  const spWdIdx = new Int32Array(400);
  for (let d = 0; d < 400; d++) spWdIdx[d] = Math.floor((d * 5) / 7);
  for (let i = 0; i < spN; i++) {
    spFin0[i] = 120 + Math.floor(rand() * 140);
    spCost[i] = 90000 + Math.floor(rand() * 80000);
  }
  const spMc = { iterations: spN, finish: [spFin0], cost: spCost, wdIdx: spWdIdx };
  const spArea: SpiderArea = {
    id: 'A1',
    name: 'Target box',
    invert: false,
    params: [
      { field: 'finish', cond: '<=', value: 145 },
      { field: 'cost', cond: '<=', value: 135000 },
    ],
  };

  // 4) Earned Schedule & Float Bands fixture: 5,000 activities + 500 queries
  const esN = 5000;
  const esTs = new Float64Array(esN);
  const esCs = new Float64Array(esN);
  const esTfs = new Float64Array(esN);
  for (let i = 0; i < esN; i++) {
    esTs[i] = 1 + Math.floor(rand() * 900);
    esCs[i] = 100 + Math.floor(rand() * 5000);
    esTfs[i] = Math.floor(rand() * 80) - 10;
  }
  const esCurveT = new Float64Array(esN);
  const esCurveW = new Float64Array(esN);
  const esPairs = Array.from({ length: esN }, (_, i) => ({ t: esTs[i], c: esCs[i] })).sort((a, b) => a.t - b.t);
  let esAcc = 0;
  const esPlanCurve = esPairs.map((x, idx) => {
    esAcc += x.c;
    esCurveT[idx] = x.t;
    esCurveW[idx] = esAcc;
    return { t: x.t, n: idx + 1, c: esAcc, w: esAcc };
  });
  const esQueries = new Float64Array(500);
  for (let q = 0; q < 500; q++) esQueries[q] = (q / 499) * esAcc;

  // 5) WBS Hierarchy Rollups fixture: 2,000 activities across 4 levels
  const wbsN = 2000;
  const wbsActs: NonNullable<WbsProjectLike['activities']> = [];
  const wbsS: Record<string, number> = {};
  const wbsF: Record<string, number> = {};
  const wbsTf: Record<string, number> = {};
  for (let i = 0; i < wbsN; i++) {
    const id = `W-${i}`;
    const l1 = `P${(i % 4) + 1}`;
    const l2 = `${l1} / A${(Math.floor(i / 4) % 5) + 1}`;
    const l3 = `${l2} / B${(Math.floor(i / 20) % 5) + 1}`;
    const dur = 2 + (i % 15);
    const s = (i % 400);
    const f = s + dur;
    const tf = (i % 25) - 3;
    const pct = (i * 7) % 101;
    const cost = 500 + (i % 40) * 125;
    wbsS[id] = s; wbsF[id] = f; wbsTf[id] = tf;
    wbsActs.push({ id, name: `Work ${i}`, wbs: l3, dur, pctComplete: pct, cost });
  }
  const wbsProj: WbsProjectLike = { id: 'WBS-W5', activities: wbsActs, resources: [] };
  const wbsCpm: WbsCpmLike = { S: wbsS, F: wbsF, TF: wbsTf };

  const runWithJs = <T>(fn: () => T): T => {
    const prev = (engineApi as AnyRecord).flag;
    (engineApi as AnyRecord).flag = false;
    try { return fn(); } finally { (engineApi as AnyRecord).flag = prev; }
  };

  const runners: Record<string, { size: number; unit: string; runWasm: () => unknown; runJs: () => unknown; check: (w: AnyRecord, j: AnyRecord) => boolean }> = {
    'w5-materials': {
      size: 2000,
      unit: 'events',
      runWasm: () => ({
        stock: wasmStockCheck(holdMatIdx, holdFroms, holdTos, holdUnits, matQtys, makespan),
        cash: wasmWalkCash(cashDays, cashKinds, cashAmts, cashRanks, makespan),
      }),
      runJs: () => runWithJs(() => ({
        stock: stockCheck(matProj, matRes),
        cash: cashCheck(matProj, matRes),
      })),
      check: (w, j) => {
        if (!w || !w.stock || !w.cash) return false;
        const nViol = w.stock.length / 4;
        return nViol === j.stock.violations.length && w.cash.short.length === j.cash.limited[0].short.length;
      },
    },
    'w5-manpower': {
      size: mpResCount * mpDays,
      unit: 'cells',
      runWasm: () => wasmManpowerPeak(mpFlat, mpOffsets, mpLens, mpCaps, 30, 91),
      runJs: () => runWithJs(() => manpowerPeak({ resources: mpResources, usage: mpUsage, startIso: '2026-06-15', fromDay: 30, days: 91 })),
      check: (w, j) => !!w && j.ok && w[0] === j.value.combined.peak && w[2] === j.value.combined.windowPeak,
    },
    'w5-spider-area': {
      size: spN,
      unit: 'iters',
      runWasm: () => wasmSpiderArea(spFin0, spWdIdx, spCost, Uint8Array.of(0, 1), Uint8Array.of(0, 0), Float64Array.of(145, 135000), false),
      runJs: () => runWithJs(() => areaResult(spMc, spArea)),
      check: (w, j) => !!w && w.hit === j.n,
    },
    'w5-earned-schedule': {
      size: esN,
      unit: 'acts',
      runWasm: () => ({
        cp: wasmCumulativePlan(esTs, esCs, true),
        es: wasmEarnedScheduleBatch(esCurveT, esCurveW, true, esQueries),
        bands: wasmFloatBands(esTfs),
      }),
      runJs: () => runWithJs(() => {
        const es = Array.from(esQueries, (q) => earnedScheduleAt({ basis: 'cost', curve: esPlanCurve }, q));
        const bands = FLOAT_BANDS.map(() => 0);
        for (let i = 0; i < esTfs.length; i++) bands[bandOf(esTfs[i])]++;
        return { es, bands };
      }),
      check: (w, j) => {
        if (!w || !w.es || !w.bands) return false;
        for (let i = 0; i < j.es.length; i++) if (Math.abs(w.es[i] - j.es[i]) > 1e-9) return false;
        return j.bands.every((b: number, idx: number) => w.bands[idx] === b);
      },
    },
    'w5-wbs-rollups': {
      size: wbsN,
      unit: 'acts',
      runWasm: () => computeWbsTreeRollups(wbsProj, wbsCpm, '2026-06-15'),
      runJs: () => runWithJs(() => computeWbsTreeRollups(wbsProj, wbsCpm, '2026-06-15')),
      check: (w, j) => Array.isArray(w) && Array.isArray(j) && w.length === j.length && w.every((r: AnyRecord, idx: number) => r.count === j[idx].count && r.totalCost === j[idx].totalCost && r.pctComplete === j[idx].pctComplete && r.duration === j[idx].duration),
    },
  };

  const results: SlvBenchResultRow[] = [];
  for (const c of meta.cases) {
    const spec = runners[c.id];
    let wOut: AnyRecord = {};
    let jOut: AnyRecord = {};
    for (let w = 0; w < warmup; w++) wOut = spec.runWasm() as AnyRecord;
    const wSamples: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = now();
      wOut = spec.runWasm() as AnyRecord;
      wSamples.push(Math.max(0, now() - t0));
    }
    const tJs0 = now();
    jOut = spec.runJs() as AnyRecord;
    const jsMs = Math.max(0.001, now() - tJs0);
    const stats = makeStats(wSamples);
    const speedup = stats.medianMs > 0 ? r3(jsMs / stats.medianMs) : 1;
    const parityOk = spec.check(wOut, jOut);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const throughput = sec > 0 ? r3(spec.size / sec) : 0;
    results.push({
      id: c.id,
      suiteId: 'analysis-w5',
      label: c.label,
      fixture: c.fixture,
      size: spec.size,
      sizeUnit: spec.unit,
      warmup,
      runs,
      stats,
      throughput,
      throughputUnit: `${spec.unit}/s`,
      budgetMs: c.budgetMs,
      parityOk,
      parityLabel: parityOk ? `EXACT · ${speedup}x` : 'MISMATCH',
      digest: { wasmMs: stats.medianMs, jsMs: r3(jsMs), speedup, parityOk },
    });
  }
  return results;
}

export async function runAnalysisW6Suite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const runs = Math.max(1, Number(opts.runs) || 3);
  const warmup = Math.max(0, Number(opts.warmup ?? 1));
  const now = typeof opts.now === 'function' ? opts.now : defaultNow;
  const meta = SLV_SUITE_META['analysis-w6'];
  const wasmReady = await ensureWasmReady(opts);
  if (!wasmReady) {
    return meta.cases.map((c) => ({
      id: c.id,
      suiteId: 'analysis-w6',
      label: c.label,
      fixture: c.fixture,
      size: c.n || 0,
      sizeUnit: 'items',
      warmup: 0,
      runs: 0,
      stats: makeStats([]),
      throughput: 0,
      throughputUnit: 'items/s',
      budgetMs: c.budgetMs,
      parityOk: false,
      parityLabel: 'WASM unavailable',
      digest: { error: 'WASM unavailable' },
    }));
  }

  const runWithJs = <T,>(fn: () => T): T => {
    const prev = (engineApi as AnyRecord).flag;
    (engineApi as AnyRecord).flag = false;
    try {
      return fn();
    } finally {
      (engineApi as AnyRecord).flag = prev;
    }
  };

  let s = 42 >>> 0;
  const rng = (): number => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const cal5 = makeCalendar('SG1', '5d', [1, 1, 1, 1, 1, 0, 0], 0, 3000);
  const tfActs: AnyRecord[] = [{ id: 'M0010', name: 'Start', dur: 0, preds: [], req: {}, wbs: 'MS', cal: 'SG1' }];
  const tfMeta: Record<string, NetworkMeta> = { M0010: { type: 'MS', item: null, zone: null, phase: 'MS' } };
  const zones = 8, stages = 14;
  for (let st = 0; st < stages; st++) {
    for (let z = 0; z < zones; z++) {
      const id = `A${1000 + (st * zones + z + 1) * 10}`;
      const dur = z === 0 ? 18 + (st % 5) * 4 : 3 + Math.floor(rng() * 6);
      const preds: Array<{ id: string; type: string; lag: number }> = [];
      if (st === 0) preds.push({ id: 'M0010', type: 'FS', lag: 0 });
      else if (z === 0) preds.push({ id: `A${1000 + ((st - 1) * zones + z + 1) * 10}`, type: 'FS', lag: 0 });
      else if (st % 3 === 0) preds.push({ id: 'M0010', type: 'FS', lag: 0 });
      else preds.push({ id: `A${1000 + ((st - 1) * zones + z + 1) * 10}`, type: 'FS', lag: 0 });
      tfActs.push({ id, name: `Work S${st} Z${z}`, dur, preds, req: {}, wbs: `P${st}`, cal: 'SG1' });
      tfMeta[id] = { type: 'CON', item: st, zone: z, phase: 'STR' };
    }
  }
  const mfPreds: Array<{ id: string; type: string; lag: number }> = [];
  for (let z = 0; z < zones; z++) mfPreds.push({ id: `A${1000 + ((stages - 1) * zones + z + 1) * 10}`, type: 'FS', lag: 0 });
  tfActs.push({ id: 'M9990', name: 'Finish', dur: 0, preds: mfPreds, req: {}, wbs: 'MS', cal: 'SG1' });
  tfMeta.M9990 = { type: 'MS', item: null, zone: null, phase: 'MS' };
  const cloneTfProj = () => ({
    horizon: 3000,
    defaultCal: 'SG1',
    dataDate: 0,
    calendars: { SG1: cal5 },
    resources: [],
    activities: tfActs.map((a) => ({ ...a, preds: a.preds.map((p: AnyRecord) => ({ ...p })) })),
  });

  const cls = seedClassifier();
  const sampleNames = [
    'Excavation and trenching section 1',
    'Concrete foundation pour zone 3',
    'Structural steel erection floor 4',
    'HVAC ductwork installation level 2',
    'Piping hydrostatic pressure test',
    'Offshore topsides heavy lift hookup',
    'Electrical switchgear commissioning',
    'Architectural facade curtain wall glazing',
    'Shop drawings approval package A',
    'Notice to proceed milestone',
  ];
  const clsItems: Array<{ name: string; dur: number }> = [];
  for (let i = 0; i < 1500; i++) {
    clsItems.push({ name: sampleNames[i % sampleNames.length] + ` #${i}`, dur: i % 15 === 0 ? 0 : 5 + (i % 20) });
  }

  const drawN = 20000;
  const distCodes = new Uint8Array(drawN);
  const sO = new Float64Array(drawN), sMl = new Float64Array(drawN), sP = new Float64Array(drawN), sU = new Float64Array(drawN);
  const normXs = new Float64Array(drawN), normPs = new Float64Array(drawN);
  for (let i = 0; i < drawN; i++) {
    distCodes[i] = i % 4;
    const o = 5 + (i % 15);
    const ml = o + 3 + (i % 10);
    const p = ml + 4 + (i % 18);
    sO[i] = o; sMl[i] = ml; sP[i] = p;
    const u = 0.001 + rng() * 0.998;
    sU[i] = u;
    normPs[i] = u;
    normXs[i] = (u - 0.5) * 6;
  }

  const wxActs: Array<{ id: string; vessel: string; op: string; start: number; end: number }> = [];
  const wxVessels = ['HLV-1', 'HLV-2', 'PLV-1', 'DSV-1', 'AHT-1', 'AHT-2', 'BAR-1', 'BAR-2'];
  const wxOps = ['lift', 'lay', 'dive', 'transit'];
  const wxCursor = new Int32Array(wxVessels.length);
  for (let i = 0; i < 300; i++) {
    const vi = i % wxVessels.length;
    const dur = 4 + Math.floor(rng() * 14);
    const st = wxCursor[vi] + Math.floor(rng() * 3);
    wxCursor[vi] = st + dur;
    wxActs.push({ id: `W${i}`, vessel: wxVessels[vi], op: wxOps[i % wxOps.length], start: st, end: st + dur });
  }
  const wxLimits = [
    { op: 'lift', hs: 1.8, wind: 22 },
    { op: 'lay', hs: 2.5, wind: 28 },
    { op: 'dive', hs: 1.5, wind: 18 },
    { op: 'transit', hs: 3.5, wind: 35 },
  ];
  const wxSeries: Array<{ day: number; hs: number; wind: number }> = [];
  for (let d = 0; d < 3650; d++) {
    const wave = 1.2 + 1.1 * Math.sin(d * 0.035) + rng() * 1.4;
    const wind = 12 + 10 * Math.cos(d * 0.025) + rng() * 14;
    wxSeries.push({ day: d, hs: Math.round(wave * 100) / 100, wind: Math.round(wind * 100) / 100 });
  }

  const kN = 250, kIters = 200;
  const kActs: AnyRecord[] = [];
  for (let i = 0; i < kN; i++) {
    const preds: Array<{ id: string; type: string; lag: number }> = [];
    if (i > 0) preds.push({ id: `K${i - 1}`, type: i % 7 === 0 ? 'SS' : 'FS', lag: i % 11 === 0 ? 2 : 0 });
    if (i > 5 && i % 4 === 0) preds.push({ id: `K${i - 5}`, type: i % 8 === 0 ? 'FF' : 'FS', lag: 0 });
    const status = i < 15 ? 'Complete' : i < 25 ? 'Active' : 'NotStart';
    kActs.push({
      id: `K${i}`,
      name: `Task ${i}`,
      dur: 3 + (i % 12),
      preds,
      cal: 'SG1',
      status,
      actStart: status !== 'NotStart' ? Math.max(0, i) : undefined,
      actFinish: status === 'Complete' ? i + 4 : undefined,
      remain: status === 'Active' ? 2 + (i % 5) : undefined,
      cstr: i === 60 ? { type: 'SNET', day: 80 } : i === 180 ? { type: 'FNLT', day: 900 } : undefined,
    });
  }
  const kProj = { horizon: 3000, defaultCal: 'SG1', dataDate: 20, calendars: { SG1: cal5 }, resources: [], activities: kActs };
  const kernel = buildKernel(kProj) as CpmKernelOk;
  const dBatch = new Int32Array(kIters * kN);
  const remBatch = new Int32Array(kIters * kN);
  remBatch.fill(-1);
  for (let it = 0; it < kIters; it++) {
    for (let i = 0; i < kN; i++) {
      const base = kActs[i].dur;
      dBatch[it * kN + i] = Math.max(1, Math.round(base * (0.75 + rng() * 0.6)));
      if (kActs[i].status === 'Active') remBatch[it * kN + i] = Math.max(1, Math.round((kActs[i].remain || 2) * (0.8 + rng() * 0.5)));
    }
  }

  const runners: Record<string, { size: number; unit: string; runWasm: () => unknown; runJs: () => unknown; check: (w: AnyRecord, j: AnyRecord) => boolean }> = {
    'w6-tighten-float': {
      size: tfActs.length,
      unit: 'acts',
      runWasm: () => {
        const p = cloneTfProj();
        const added = tightenFloat(p, tfMeta, 20);
        return { added, links: p.activities.map((a) => a.preds.length) };
      },
      runJs: () => runWithJs(() => {
        const p = cloneTfProj();
        const added = tightenFloat(p, tfMeta, 20);
        return { added, links: p.activities.map((a) => a.preds.length) };
      }),
      check: (w, j) => w.added === j.added && w.links.length === j.links.length && w.links.every((v: number, i: number) => v === j.links[i]),
    },
    'w6-schedgen-classify': {
      size: clsItems.length,
      unit: 'acts',
      runWasm: () => classifyBatch(cls, clsItems),
      runJs: () => runWithJs(() => classifyBatch(cls, clsItems)),
      check: (w, j) => Array.isArray(w) && Array.isArray(j) && w.length === j.length && w.every((r: AnyRecord, i: number) => r.type === j[i].type && r.alt === j[i].alt && r.conf === j[i].conf),
    },
    'w6-risk-sample': {
      size: drawN,
      unit: 'draws',
      runWasm: () => ({ inv: inverseBatch(distCodes, sO, sMl, sP, sU), ni: normInvBatch(normPs), nc: normCdfBatch(normXs) }),
      runJs: () => runWithJs(() => ({ inv: inverseBatch(distCodes, sO, sMl, sP, sU), ni: normInvBatch(normPs), nc: normCdfBatch(normXs) })),
      check: (w, j) => {
        for (let i = 0; i < drawN; i++) {
          if (Math.abs(w.inv[i] - j.inv[i]) > 1e-9) return false;
          if (Math.abs(w.ni[i] - j.ni[i]) > 1e-9) return false;
          if (Math.abs(w.nc[i] - j.nc[i]) > 1e-9) return false;
        }
        return true;
      },
    },
    'w6-xlg-weather': {
      size: wxActs.length,
      unit: 'acts',
      runWasm: () => weatherDowntime({ acts: wxActs, limits: wxLimits, series: wxSeries }),
      runJs: () => runWithJs(() => weatherDowntime({ acts: wxActs, limits: wxLimits, series: wxSeries })),
      check: (w, j) => w.finish === j.finish && w.finish2 === j.finish2 && w.delta === j.delta && w.lost === j.lost && w.acts.length === j.acts.length && w.acts.every((a: AnyRecord, i: number) => a.start2 === j.acts[i].start2 && a.end2 === j.acts[i].end2 && a.lost === j.acts[i].lost && a.workable === j.acts[i].workable),
    },
    'w6-cpm-kernel': {
      size: kN * kIters,
      unit: 'act-iters',
      runWasm: () => kernel.solveBatch(dBatch, remBatch, kIters),
      runJs: () => runWithJs(() => kernel.solveBatch(dBatch, remBatch, kIters)),
      check: (w, j) => {
        if (w.makespans.length !== j.makespans.length || w.critCounts.length !== j.critCounts.length) return false;
        for (let i = 0; i < j.makespans.length; i++) if (w.makespans[i] !== j.makespans[i]) return false;
        for (let i = 0; i < j.critCounts.length; i++) if (w.critCounts[i] !== j.critCounts[i]) return false;
        return true;
      },
    },
  };

  const results: SlvBenchResultRow[] = [];
  for (const c of meta.cases) {
    const spec = runners[c.id];
    let wOut: AnyRecord = {};
    let jOut: AnyRecord = {};
    for (let w = 0; w < warmup; w++) wOut = spec.runWasm() as AnyRecord;
    const wSamples: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = now();
      wOut = spec.runWasm() as AnyRecord;
      wSamples.push(Math.max(0, now() - t0));
    }
    const tJs0 = now();
    jOut = spec.runJs() as AnyRecord;
    const jsMs = Math.max(0.001, now() - tJs0);
    const stats = makeStats(wSamples);
    const speedup = stats.medianMs > 0 ? r3(jsMs / stats.medianMs) : 1;
    const parityOk = spec.check(wOut, jOut);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const throughput = sec > 0 ? r3(spec.size / sec) : 0;
    results.push({
      id: c.id,
      suiteId: 'analysis-w6',
      label: c.label,
      fixture: c.fixture,
      size: spec.size,
      sizeUnit: spec.unit,
      warmup,
      runs,
      stats,
      throughput,
      throughputUnit: `${spec.unit}/s`,
      budgetMs: c.budgetMs,
      parityOk,
      parityLabel: parityOk ? `EXACT · ${speedup}x` : 'MISMATCH',
      digest: { wasmMs: stats.medianMs, jsMs: r3(jsMs), speedup, parityOk },
    });
  }
  return results;
}

export async function runAnalysisW7Suite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const runs = Math.max(1, Number(opts.runs) || 3);
  const warmup = Math.max(0, Number(opts.warmup ?? 1));
  const now = typeof opts.now === 'function' ? opts.now : defaultNow;
  const meta = SLV_SUITE_META['analysis-w7'];
  const wasmReady = await ensureWasmReady(opts);
  if (!wasmReady) {
    return meta.cases.map((c) => ({
      id: c.id,
      suiteId: 'analysis-w7',
      label: c.label,
      fixture: c.fixture,
      size: c.n || 0,
      sizeUnit: 'items',
      warmup: 0,
      runs: 0,
      stats: makeStats([]),
      throughput: 0,
      throughputUnit: 'items/s',
      budgetMs: c.budgetMs,
      parityOk: false,
      parityLabel: 'WASM unavailable',
      digest: { error: 'WASM unavailable' },
    }));
  }

  const runWithJs = <T,>(fn: () => T): T => {
    const prev = (engineApi as AnyRecord).flag;
    (engineApi as AnyRecord).flag = false;
    try {
      return fn();
    } finally {
      (engineApi as AnyRecord).flag = prev;
    }
  };

  let s = 77 >>> 0;
  const rng = (): number => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // 1. AON Network Lane Packing & Loop Detection (1,500 acts)
  const netN = 1500;
  const netActs: AnyRecord[] = [];
  const netS: Record<string, number> = {};
  const netF: Record<string, number> = {};
  const netTF: Record<string, number> = {};
  for (let i = 0; i < netN; i++) {
    const id = `N${String(i).padStart(4, '0')}`;
    const start = Math.floor(rng() * 120);
    const dur = 4 + Math.floor(rng() * 25);
    netS[id] = start;
    netF[id] = start + dur;
    netTF[id] = i % 25 === 0 ? 0 : 1 + (i % 15);
    const preds: Array<{ id: string; type: string; lag: number }> = [];
    if (i > 0 && i % 5 !== 0) preds.push({ id: `N${String(i - 1).padStart(4, '0')}`, type: 'FS', lag: 0 });
    netActs.push({ id, name: `Task ${id}`, dur, wbs: `W${i % 8}`, status: 'NotStart', preds });
  }
  const netProj = { activities: netActs };
  const netRes = { S: netS, F: netF, TF: netTF };

  // 2. XLG Rate Curve Statistics & Learning Ramp (25k values + 2.4k series rows)
  const rateN = 25000;
  const rateVals = new Float64Array(rateN);
  for (let i = 0; i < rateN; i++) rateVals[i] = 15 + rng() * 85;
  const learnSeries: Array<{ qty: number; flag: string; line: string }> = [];
  for (let l = 0; l < 60; l++) {
    for (let d = 0; d < 40; d++) {
      learnSeries.push({ qty: Math.round(12 + Math.min(d, 10) * 1.4 + rng() * 6), flag: 'full', line: `L${l}` });
    }
  }

  // 3. Risk Benchmark S-Curve Comparator (20k samples x 180-day reference curve)
  const bmN = 20000;
  const bmFin = new Float64Array(bmN);
  for (let i = 0; i < bmN; i++) bmFin[i] = Math.round(120 + (rng() + rng() + rng() - 1.5) * 45);
  const bmRefPts: Array<{ t: number; p: number }> = [];
  for (let t = 60; t <= 240; t += 10) bmRefPts.push({ t, p: Math.min(1, Math.max(0, (t - 60) / 180)) });
  const bmDates = [100, 120, 140, 160, 180];

  // 4. Value-Based Planning Distribution (20k finish samples)
  const valN = 20000;
  const valFin = new Float64Array(valN);
  for (let i = 0; i < valN; i++) valFin[i] = Math.round((150 + (rng() + rng() - 1) * 35) * 100) / 100;
  const valSpec = {
    baseRevenueNpv: 50_000_000,
    dailyIndirectCost: 25_000,
    dailyIdleCost: 8_000,
    earlyBonusPerDay: 12_000,
    ldPerDay: 45_000,
    ldCap: 2_500_000,
    valuePerDay: 90_000,
    riskLambda: 1_500,
  };

  // 5. SchedGen Multi-Snapshot Progress & Three-Point PERT (3,000 acts x 10 snapshots)
  const progN = 3000;
  const progCal = makeCalendar('SG7', '5d', [1, 1, 1, 1, 1, 0, 0], 0, 4000);
  const progDur = new Int32Array(progN);
  const progEs = new Int32Array(progN);
  const progEf = new Int32Array(progN);
  const progActs: AnyRecord[] = [];
  const progMeta: Record<string, { type: string }> = {};
  for (let i = 0; i < progN; i++) {
    const d = i % 20 === 0 ? 0 : 4 + (i % 18);
    const es = Math.floor((i / progN) * 1200);
    const ef = es + d;
    progDur[i] = d;
    progEs[i] = es;
    progEf[i] = ef;
    const id = `P${i}`;
    progActs.push({ id, dur: d });
    progMeta[id] = { type: i % 3 === 0 ? 'CON' : 'STR' };
  }
  const progProj = { activities: progActs };
  const tpOf = (type: string | undefined): [number, number] => (type === 'CON' ? [0.8, 1.35] : [0.85, 1.25]);

  const runners: Record<string, { size: number; unit: string; runWasm: () => unknown; runJs: () => unknown; check: (w: AnyRecord, j: AnyRecord) => boolean }> = {
    'w7-aon-network': {
      size: netN,
      unit: 'acts',
      runWasm: () => ({ lay: aon(netProj, netRes, null, 4, false), wbs: aon(netProj, netRes, null, 4, true), loop: findLoop(netProj) }),
      runJs: () => runWithJs(() => ({ lay: aon(netProj, netRes, null, 4, false), wbs: aon(netProj, netRes, null, 4, true), loop: findLoop(netProj) })),
      check: (w, j) =>
        w.lay.lanes === j.lay.lanes
        && w.wbs.lanes === j.wbs.lanes
        && w.loop === j.loop
        && w.lay.nodes.every((nd: AnyRecord, i: number) => nd.lane === j.lay.nodes[i].lane)
        && w.wbs.nodes.every((nd: AnyRecord, i: number) => nd.lane === j.wbs.nodes[i].lane),
    },
    'w7-xlg-rates': {
      size: rateN,
      unit: 'pts',
      runWasm: () => ({ cs: curveStats(rateVals), lr: learning(learnSeries, { firstN: 4, steadyTo: 12 }) }),
      runJs: () => runWithJs(() => ({ cs: curveStats(rateVals), lr: learning(learnSeries, { firstN: 4, steadyTo: 12 }) })),
      check: (w, j) =>
        w.cs.n === j.cs.n && w.cs.p10 === j.cs.p10 && w.cs.p50 === j.cs.p50 && w.cs.p90 === j.cs.p90
        && w.cs.mean === j.cs.mean && w.cs.cv === j.cs.cv
        && w.lr.first === j.lr.first && w.lr.steady === j.lr.steady && w.lr.factor === j.lr.factor
        && w.lr.byDay.length === j.lr.byDay.length && w.lr.byDay.every((v: number | null, i: number) => v === j.lr.byDay[i]),
    },
    'w7-risk-benchmark': {
      size: bmN,
      unit: 'iters',
      runWasm: () => compareCurve(bmFin, bmRefPts, bmDates),
      runJs: () => runWithJs(() => compareCurve(bmFin, bmRefPts, bmDates)),
      check: (w, j) =>
        Math.abs(w.gap - j.gap) <= 1e-9 && w.at === j.at
        && w.points.length === j.points.length
        && w.points.every((pt: AnyRecord, i: number) => pt.t === j.points[i].t && Math.abs(pt.ours - j.points[i].ours) <= 1e-12 && Math.abs((pt.ref ?? 0) - (j.points[i].ref ?? 0)) <= 1e-12)
        && w.dateProbs.length === j.dateProbs.length
        && w.dateProbs.every((d: AnyRecord | null, i: number) => d && j.dateProbs[i] && Math.abs(d.own - j.dateProbs[i].own) <= 1e-12 && Math.abs(d.ref - j.dateProbs[i].ref) <= 1e-12),
    },
    'w7-value-dist': {
      size: valN,
      unit: 'samples',
      runWasm: () => evaluateValueDistributionSamples(valFin, valSpec, { extraDirectCost: 120_000, idleDays: 4, baselineWd: 150, targetWd: 158, binCount: 12 }),
      runJs: () => runWithJs(() => evaluateValueDistributionSamples(valFin, valSpec, { extraDirectCost: 120_000, idleDays: 4, baselineWd: 150, targetWd: 158, binCount: 12 })),
      check: (w, j) =>
        w.expectedV === j.expectedV && w.p50V === j.p50V && w.p80V === j.p80V && w.p20V === j.p20V
        && w.p50Wd === j.p50Wd && w.p80Wd === j.p80Wd && w.hitTarget === j.hitTarget
        && w.bins.length === j.bins.length
        && w.bins.every((b: AnyRecord, i: number) => b.count === j.bins[i].count && b.lo === j.bins[i].lo && b.hi === j.bins[i].hi),
    },
    'w7-schedgen-progress': {
      size: progN * 10,
      unit: 'act-snaps',
      runWasm: () => ({ snap: computeProgressSnapshots(progDur, progEs, progEf, progCal, 1250, 10), tp: threePoint(progProj, progMeta, tpOf) }),
      runJs: () => runWithJs(() => ({ snap: computeProgressSnapshots(progDur, progEs, progEf, progCal, 1250, 10), tp: threePoint(progProj, progMeta, tpOf) })),
      check: (w, j) => {
        if (w.snap.length !== j.snap.length) return false;
        for (let i = 0; i < w.snap.length; i++) if (w.snap[i] !== j.snap[i]) return false;
        const wk = Object.keys(w.tp), jk = Object.keys(j.tp);
        if (wk.length !== jk.length) return false;
        for (const k of wk) {
          const a = w.tp[k], b = j.tp[k];
          if (!b || a.o !== b.o || a.ml !== b.ml || a.p !== b.p || a.e !== b.e) return false;
        }
        return true;
      },
    },
  };

  const results: SlvBenchResultRow[] = [];
  for (const c of meta.cases) {
    const spec = runners[c.id];
    let wOut: AnyRecord = {};
    let jOut: AnyRecord = {};
    for (let w = 0; w < warmup; w++) wOut = spec.runWasm() as AnyRecord;
    const wSamples: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = now();
      wOut = spec.runWasm() as AnyRecord;
      wSamples.push(Math.max(0, now() - t0));
    }
    const tJs0 = now();
    jOut = spec.runJs() as AnyRecord;
    const jsMs = Math.max(0.001, now() - tJs0);
    const stats = makeStats(wSamples);
    const speedup = stats.medianMs > 0 ? r3(jsMs / stats.medianMs) : 1;
    const parityOk = spec.check(wOut, jOut);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const throughput = sec > 0 ? r3(spec.size / sec) : 0;
    results.push({
      id: c.id,
      suiteId: 'analysis-w7',
      label: c.label,
      fixture: c.fixture,
      size: spec.size,
      sizeUnit: spec.unit,
      warmup,
      runs,
      stats,
      throughput,
      throughputUnit: `${spec.unit}/s`,
      budgetMs: c.budgetMs,
      parityOk,
      parityLabel: parityOk ? `EXACT · ${speedup}x` : 'MISMATCH',
      digest: { wasmMs: stats.medianMs, jsMs: r3(jsMs), speedup, parityOk },
    });
  }
  return results;
}

export async function runAnalysisW8Suite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const meta = SLV_SUITE_META['analysis-w8'];
  const warmup = Math.max(0, Number(opts.warmup ?? 1));
  const runs = Math.max(1, Number(opts.runs ?? 3));
  const now = opts.now || defaultNow;

  if (!engineApi.enabled()) {
    return meta.cases.map((c) => ({
      id: c.id,
      suiteId: 'analysis-w8',
      label: c.label,
      fixture: c.fixture,
      size: c.n || 0,
      sizeUnit: 'items',
      warmup,
      runs,
      stats: makeStats([]),
      throughput: 0,
      throughputUnit: 'items/s',
      budgetMs: c.budgetMs,
      parityOk: false,
      parityLabel: 'WASM OFF',
      digest: { error: 'WASM unavailable' },
    }));
  }

  const runWithJs = <T,>(fn: () => T): T => {
    const prev = (engineApi as AnyRecord).flag;
    (engineApi as AnyRecord).flag = false;
    try {
      return fn();
    } finally {
      (engineApi as AnyRecord).flag = prev;
    }
  };

  let s = 88 >>> 0;
  const rng = (): number => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // 1. Baseline EVM, WBS Rollup & S-Curve (5,000 acts)
  const evmN = 5000;
  const evmActs: AnyRecord[] = [];
  const blActs: AnyRecord[] = [];
  for (let i = 0; i < evmN; i++) {
    const id = `B${String(i).padStart(4, '0')}`;
    const start = Math.floor(rng() * 200);
    const dur = 5 + Math.floor(rng() * 35);
    const finish = start + dur;
    const cost = 500 + Math.floor(rng() * 15000);
    const done = finish <= 110;
    const active = !done && start < 110;
    const pct = done ? 100 : active ? Math.floor(rng() * 90) : 0;
    const actCost = done ? Math.round(cost * (0.9 + rng() * 0.25)) : active ? Math.round(cost * (pct / 100) * 1.05) : 0;
    const wbs = `1.${(i % 20) + 1}`;
    evmActs.push({
      id,
      name: `Act ${id}`,
      wbs,
      dur,
      es: start + (i % 5 === 0 ? 3 : 0),
      ef: finish + (i % 5 === 0 ? 5 : 0),
      cost,
      status: done ? 'Complete' : active ? 'Active' : 'NotStart',
      pct,
      actCost,
    });
    blActs.push({ id, name: `Act ${id}`, wbs, dur, remDur: dur, start, finish, cost, asg: [] });
  }
  const evmProj = {
    dataDate: 110,
    activities: evmActs,
    resources: [],
    ext: {
      F209: {
        list: [{ id: 'BL-00', name: 'Baseline 0', type: 'project', dataDate: '2026-06-15', finishDay: 240, activityCount: evmN, bcws: 0, activities: blActs }],
        slots: { project: 'BL-00', primary: 'BL-00', secondary: null, tertiary: null },
        evmSlot: 'project',
      },
    },
  };

  // 2. DCMA 14-Point Quality Evaluator (4,000 acts, 6,000 links)
  const dcmaN = 4000;
  const dcmaActs: AnyRecord[] = [];
  const dcmaById = new Map<string, AnyRecord>();
  const dcmaLinks: Array<{ from: string; to: string; type: string; lag: number }> = [];
  for (let i = 0; i < dcmaN; i++) {
    const id = `D${String(i).padStart(4, '0')}`;
    const done = i < 600;
    const loe = i % 50 === 0;
    const row = {
      id,
      name: `Task ${id}`,
      wbs: `W${i % 12}`,
      calName: '5d',
      incomplete: !done,
      done,
      loe,
      task: !loe && i % 15 !== 0,
      openEnd: !done && i % 40 === 0,
      hard: i % 35 === 0,
      hasRes: i % 8 !== 0,
      status: done ? 'Complete' : i < 1200 ? 'Active' : 'NotStart',
      tfWd: i % 25 === 0 ? 60 : i % 45 === 0 ? -3 : i % 18,
      rem: done ? 0 : i % 30 === 0 ? 55 : 5 + (i % 20),
      aS: done || i < 1200 ? (i % 100 === 0 ? 125 : 20) : null,
      aF: done ? 80 : null,
      es: i >= 1200 ? (i % 90 === 0 ? 90 : 120) : 20,
      ef: 140,
      lf: 150,
      blF: i < 1000 ? 95 : 200,
    };
    dcmaActs.push(row);
    dcmaById.set(id, row);
    if (i > 0) {
      const lType = i % 12 === 0 ? 'SS' : i % 20 === 0 ? 'FF' : 'FS';
      const lag = i % 30 === 0 ? -2 : i % 10 === 0 ? 6 : 0;
      dcmaLinks.push({ from: `D${String(i - 1).padStart(4, '0')}`, to: id, type: lType, lag });
      if (i % 2 === 0 && i >= 2) {
        dcmaLinks.push({ from: `D${String(i - 2).padStart(4, '0')}`, to: id, type: 'FS', lag: 0 });
      }
    }
  }
  const dcmaCal = makeCalendar('DCMA', '5d', [1, 1, 1, 1, 1, 0, 0], 0, 400);
  const dcmaSched = {
    acts: dcmaActs,
    links: dcmaLinks,
    byId: dcmaById,
    cpm: { ok: true },
    defCal: dcmaCal,
    makespan: 220,
    finishWd: 155,
    remainWd: 80,
    hasResources: true,
    hasBaseline: true,
    DD: 100,
  };

  // 3. XLG DSV Planned/Actual/Forecast/Spool Curves (4,000 steps x 24 periods)
  const dsvN = 4000;
  const dsvSteps: DsvDashStep[] = [];
  for (let i = 0; i < dsvN; i++) {
    const pStart = Math.floor(rng() * 100_000);
    const pFinish = pStart + 5_000 + Math.floor(rng() * 40_000);
    const prog14 = Math.min(100, Math.max(0, Math.round(rng() * 120)));
    dsvSteps.push({
      sealine: `SL-${(i % 5) + 1}`,
      code: `S${i}`,
      desc: `Step ${i}`,
      weight: 1 + rng() * 15,
      prog10: Math.max(0, prog14 - 5),
      prog14,
      pStart,
      pFinish,
      fStart: pStart + 2000,
      fFinish: pFinish + 4000,
    });
  }
  const dsvEnds: Array<{ at: number; label: string; kind: 'month' | 'data' | 'forecast' }> = [];
  for (let k = 0; k < 24; k++) {
    const at = 10_000 + k * 6_000;
    dsvEnds.push({ at, label: `P${k}`, kind: k < 12 ? 'month' : k === 12 ? 'data' : 'forecast' });
  }
  const dsvDataDate = dsvEnds[12].at;
  const dsvActualPts = Array.from({ length: 600 }, (_, i) => ({ at: i * 250, pct: Math.min(100, i * 0.16) }));
  const dsvSpools = Array.from({ length: 2000 }, (_, i) => ({
    status: i % 5 === 0 ? 'planned' : i % 2 === 0 ? 'installed' : 'recovered',
    date: 10_000 + Math.floor(rng() * 130_000),
  }));

  // 4. Spider Interval Union, Topo Sort & Calendar WorkDays Batch (6,000 segments + 4k topo nodes)
  const segN = 6000;
  const DAY = 86_400_000;
  const spiderSegs: Array<[number, number]> = [];
  for (let i = 0; i < segN; i++) {
    const st = Math.floor(rng() * 800) * DAY + Math.floor(rng() * 8) * 3_600_000;
    spiderSegs.push([st, st + (4 + Math.floor(rng() * 48)) * 3_600_000]);
  }
  const spiderExtraDays = [5, 100, 950];
  const topoN = 2500;
  const topoLinks: Array<{ from: number; to: number }> = [];
  for (let i = 1; i < topoN; i++) {
    topoLinks.push({ from: i - 1, to: i });
    if (i >= 5 && i % 3 === 0) topoLinks.push({ from: i - 5, to: i });
  }
  const calLen = 500;
  const calStarts = new Float64Array(calLen);
  const calEnds = new Float64Array(calLen);
  for (let k = 0; k < calLen; k++) {
    const d = k * 2;
    calStarts[k] = d * DAY + 8 * 3_600_000;
    calEnds[k] = d * DAY + 16 * 3_600_000;
  }
  const mockCal = { starts: calStarts, ends: calEnds };
  const wdQ = 2000;
  const reqA = new Float64Array(wdQ);
  const reqB = new Float64Array(wdQ);
  for (let q = 0; q < wdQ; q++) {
    const d1 = Math.floor(rng() * 400) * 2;
    const d2 = d1 + 10 + Math.floor(rng() * 300);
    reqA[q] = d1 * DAY;
    reqB[q] = d2 * DAY;
  }

  // 5. SchedGen Network Smoothness & Realism Duration Fit (6,000 acts)
  const sgN = 6000;
  const sgSpan = 1500;
  const sgReal: AnyRecord[] = [];
  const sgES: Record<string, number> = {};
  const sgEF: Record<string, number> = {};
  const sgTF: Record<string, number> = {};
  const sgCrit: string[] = [];
  const sgTypes = ['CON', 'STR', 'MEP', 'FIN', 'PIP', 'CIV'];
  const sgFitActs: Array<{ type: string; dur: number }> = [];
  for (let i = 0; i < sgN; i++) {
    const id = `SG${i}`;
    const dur = 3 + Math.floor(rng() * 40);
    const es = Math.floor(rng() * (sgSpan - dur));
    sgES[id] = es;
    sgEF[id] = es + dur;
    sgTF[id] = i % 10 === 0 ? 0 : 1 + Math.floor(rng() * 40);
    if (i % 10 === 0) sgCrit.push(id);
    sgReal.push({ id, dur, req: { LAB: 2 + (i % 6), CRN: i % 4 === 0 ? 1 : 0 } });
    sgFitActs.push({ type: sgTypes[i % sgTypes.length], dur });
  }
  const sgCpm = { ES: sgES, EF: sgEF, TF: sgTF, critical: sgCrit, makespan: sgSpan };
  const sgLib = {
    blocks: {
      all: {
        types: Object.fromEntries(
          sgTypes.map((t, idx) => [t, { n: 20, logDur: { n: 20, s: 20 * Math.log(12 + idx * 3), ss: 20 * (Math.log(12 + idx * 3) ** 2 + 0.25) }, logProd: {}, crew: {}, tpO: { n: 0, s: 0, ss: 0 }, tpP: { n: 0, s: 0, ss: 0 }, logCostDay: { n: 0, s: 0, ss: 0 } }]),
        ),
      },
    },
  };

  const runners: Record<string, { size: number; unit: string; runWasm: () => unknown; runJs: () => unknown; check: (w: AnyRecord, j: AnyRecord) => boolean }> = {
    'w8-baseline-evm': {
      size: evmN,
      unit: 'acts',
      runWasm: () => computeFullBaselineEvm(evmProj, 'project'),
      runJs: () => runWithJs(() => computeFullBaselineEvm(evmProj, 'project')),
      check: (w, j) =>
        w.bac === j.bac && w.bcws === j.bcws && w.bcwp === j.bcwp && w.acwp === j.acwp
        && w.sv === j.sv && w.cv === j.cv && w.spi === j.spi && w.cpi === j.cpi
        && w.eac === j.eac && w.etc === j.etc && w.vac === j.vac && w.tcpi === j.tcpi
        && w.finishVarDays === j.finishVarDays
        && w.byWbs.length === j.byWbs.length
        && w.scurve.length === j.scurve.length
        && w.scurve.every((b: AnyRecord, i: number) => b.day === j.scurve[i].day && b.cumPv === j.scurve[i].cumPv && b.cumEv === j.scurve[i].cumEv && b.cumAc === j.scurve[i].cumAc),
    },
    'w8-dcma14-eval': {
      size: dcmaN + dcmaLinks.length,
      unit: 'items',
      runWasm: () => runDcma14(dcmaSched, null, { cpt: null }),
      runJs: () => runWithJs(() => runDcma14(dcmaSched, null, { cpt: null })),
      check: (w, j) =>
        w.rows.length === j.rows.length
        && w.rows.every((r: AnyRecord, i: number) =>
          r.no === j.rows[i].no && r.num === j.rows[i].num && r.den === j.rows[i].den
          && r.result === j.rows[i].result && r.ids.length === j.rows[i].ids.length),
    },
    'w8-dsv-curves': {
      size: dsvN,
      unit: 'steps',
      runWasm: () => ({
        p: plannedCurve(dsvSteps, dsvEnds),
        a: actualCurve(dsvActualPts, dsvEnds, dsvDataDate),
        f: forecastCurve(dsvSteps, dsvEnds, dsvDataDate),
        s: spoolCurve(dsvSpools, dsvEnds, dsvDataDate),
      }),
      runJs: () => runWithJs(() => ({
        p: plannedCurve(dsvSteps, dsvEnds),
        a: actualCurve(dsvActualPts, dsvEnds, dsvDataDate),
        f: forecastCurve(dsvSteps, dsvEnds, dsvDataDate),
        s: spoolCurve(dsvSpools, dsvEnds, dsvDataDate),
      })),
      check: (w, j) =>
        w.p.every((v: number, i: number) => Math.abs(v - j.p[i]) <= 1e-9)
        && w.a.every((v: number | null, i: number) => (v == null ? j.a[i] == null : Math.abs(v - j.a[i]) <= 1e-9))
        && w.f.every((v: number | null, i: number) => (v == null ? j.f[i] == null : Math.abs(v - j.f[i]) <= 1e-9))
        && w.s.forecast === j.s.forecast
        && w.s.cum.every((v: number, i: number) => v === j.s.cum[i]),
    },
    'w8-spider-summary': {
      size: segN,
      unit: 'segs',
      runWasm: () => ({
        sum: mergeSegmentsSummary(spiderSegs, spiderExtraDays),
        ord: orderOf(topoN, topoLinks),
        wd: workDaysBatch(mockCal, reqA, reqB),
      }),
      runJs: () => runWithJs(() => ({
        sum: mergeSegmentsSummary(spiderSegs, spiderExtraDays),
        ord: orderOf(topoN, topoLinks),
        wd: workDaysBatch(mockCal, reqA, reqB),
      })),
      check: (w, j) =>
        w.sum.total === j.sum.total && w.sum.numDays === j.sum.numDays
        && w.ord && j.ord && w.ord.length === j.ord.length
        && w.ord.every((v: number, i: number) => v === j.ord[i])
        && w.wd.length === j.wd.length && w.wd.every((v: number, i: number) => v === j.wd[i]),
    },
    'w8-schedgen-features': {
      size: sgN,
      unit: 'acts',
      runWasm: () => ({ net: computeNetMetrics(sgReal, sgCpm), fit: computeRealismDurFit(sgFitActs, sgLib, 'all') }),
      runJs: () => runWithJs(() => ({ net: computeNetMetrics(sgReal, sgCpm), fit: computeRealismDurFit(sgFitActs, sgLib, 'all') })),
      check: (w, j) =>
        Math.abs((w.net.smooth ?? 0) - (j.net.smooth ?? 0)) <= 1e-12
        && Math.abs((w.net.critShare ?? 0) - (j.net.critShare ?? 0)) <= 1e-12
        && Math.abs((w.net.floatRatio ?? 0) - (j.net.floatRatio ?? 0)) <= 1e-12
        && Math.abs((w.fit ?? 0) - (j.fit ?? 0)) <= 1e-12,
    },
  };

  const results: SlvBenchResultRow[] = [];
  for (const c of meta.cases) {
    const spec = runners[c.id];
    let wOut: AnyRecord = {};
    let jOut: AnyRecord = {};
    for (let w = 0; w < warmup; w++) wOut = spec.runWasm() as AnyRecord;
    const wSamples: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = now();
      wOut = spec.runWasm() as AnyRecord;
      wSamples.push(Math.max(0, now() - t0));
    }
    const tJs0 = now();
    jOut = spec.runJs() as AnyRecord;
    const jsMs = Math.max(0.001, now() - tJs0);
    const stats = makeStats(wSamples);
    const speedup = stats.medianMs > 0 ? r3(jsMs / stats.medianMs) : 1;
    const parityOk = spec.check(wOut, jOut);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const throughput = sec > 0 ? r3(spec.size / sec) : 0;
    results.push({
      id: c.id,
      suiteId: 'analysis-w8',
      label: c.label,
      fixture: c.fixture,
      size: spec.size,
      sizeUnit: spec.unit,
      warmup,
      runs,
      stats,
      throughput,
      throughputUnit: `${spec.unit}/s`,
      budgetMs: c.budgetMs,
      parityOk,
      parityLabel: parityOk ? `EXACT · ${speedup}x` : 'MISMATCH',
      digest: { wasmMs: stats.medianMs, jsMs: r3(jsMs), speedup, parityOk },
    });
  }
  return results;
}

export async function runAnalysisW9Suite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const now = opts.now || defaultNow;
  const warmup = Math.max(0, opts.warmup ?? 1);
  const runs = Math.max(1, opts.runs ?? 3);
  const meta = SLV_SUITE_META['analysis-w9'];

  if (!engineApi.enabled()) {
    return meta.cases.map((c) => ({
      id: c.id,
      suiteId: 'analysis-w9',
      label: c.label,
      fixture: c.fixture,
      size: c.n || 0,
      sizeUnit: 'ops',
      warmup,
      runs,
      stats: makeStats([0]),
      throughput: 0,
      throughputUnit: 'ops/s',
      budgetMs: c.budgetMs,
      parityOk: false,
      parityLabel: 'WASM OFF',
      digest: { reason: 'Rust/WASM engine disabled' },
    }));
  }

  const runWithJs = <T,>(fn: () => T): T => {
    const prev = (engineApi as AnyRecord).flag;
    (engineApi as AnyRecord).flag = false;
    try { return fn(); } finally { (engineApi as AnyRecord).flag = prev; }
  };

  let s = 9091 >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // 1. ALICE Resource Cost & Utilization fixture (60 resources × 1500 days)
  const aliceR = 60;
  const aliceSpan = 1500;
  const aliceCal = makeCalendar('SG1', '5d', [1, 1, 1, 1, 1, 0, 0], 0, aliceSpan);
  const aliceKinds = ['crew', 'equipment', 'crane', 'material'];
  const aliceRes = Array.from({ length: aliceR }, (_, i) => ({
    id: `R${i}`,
    name: `Res ${i}`,
    kind: aliceKinds[i % 4],
    rate: 250 + (i % 7) * 85,
    cap: 4 + (i % 5),
  }));
  const aliceUsage: Record<string, number[]> = {};
  for (let r = 0; r < aliceR; r++) {
    const u = new Array<number>(aliceSpan + 1).fill(0);
    const start = 20 + (r % 15) * 10;
    const end = aliceSpan - 20 - (r % 10) * 8;
    for (let t = start; t <= end; t++) {
      u[t] = aliceCal.isWork[t] ? Math.floor(rnd() * (aliceRes[r].cap + 1)) : 0;
    }
    aliceUsage[aliceRes[r].id] = u;
  }
  const aliceProj = { defaultCal: 'SG1', calendars: { SG1: aliceCal }, resources: aliceRes };
  const aliceSched = { makespan: aliceSpan, usage: aliceUsage };

  // 2. XLG PLV S-Curve & Vessel Time fixture (20 lines, 120 points, 1000 log rows)
  const plvLines: PlvLineSpec[] = Array.from({ length: 20 }, (_, i) => ({
    line: `L${i + 1}`,
    kpFrom: i * 5,
    kpTo: i * 5 + 3.5 + (i % 4) * 0.8,
    joints: 280 + (i % 5) * 60,
  }));
  const plvBase: PlvProgressEvent[] = [];
  const plvAct: PlvProgressEvent[] = [];
  for (let i = 0; i < plvLines.length; i++) {
    const L = plvLines[i];
    const t0 = i * 1440 * 5;
    plvBase.push(
      { line: L.line, kind: 'startup', at: t0 },
      { line: L.line, kind: 'lay', t0: t0 + 720, t1: t0 + 1440 * 4, joints: L.joints },
      { line: L.line, kind: 'crossing', at: t0 + 1440 * 2 },
      { line: L.line, kind: 'crossing', at: t0 + 1440 * 3 },
      { line: L.line, kind: 'laydown', at: t0 + 1440 * 4 + 360 },
      { line: L.line, kind: 'survey', at: t0 + 1440 * 5 },
    );
    plvAct.push(
      { line: L.line, kind: 'startup', at: t0 + 240 },
      { line: L.line, kind: 'lay', t0: t0 + 960, t1: t0 + 1440 * 4 + 480, joints: Math.round(L.joints * 0.92) },
      { line: L.line, kind: 'crossing', at: t0 + 1440 * 2 + 120 },
      { line: L.line, kind: 'laydown', at: t0 + 1440 * 4 + 600 },
      { line: L.line, kind: 'survey', at: t0 + 1440 * 5 + 120 },
    );
  }
  const plvPts = Array.from({ length: 120 }, (_, i) => i * 1440);
  const plvCodes = ['O>PL>PL', 'O>ST>SU', 'MOB', 'DEMOB', 'S>WX>WV'];
  const plvLog: PlvLogRow[] = Array.from({ length: 1000 }, (_, i) => ({
    code: plvCodes[i % 5],
    h: 1.5 + (i % 8) * 0.75,
    cause: i % 5 === 4 ? 'Weather' : undefined,
    party: i % 5 === 4 ? 'Neutral' : undefined,
  }));

  // 3. XLG Vessel Utilisation & HLV Time fixture (24 vessels × 365 days + 2000 HLV rows)
  const vStates = ['work', 'transit', 'standby', 'idle'] as const;
  const vessels: VesselTrackEntry[] = Array.from({ length: 24 }, (_, v) => ({
    id: `V${v + 1}`,
    days: Array.from({ length: 365 }, (_, d) => ({
      day: 100 + d,
      state: d < 12 || d > 350 ? 'idle' : vStates[Math.floor(rnd() * 4)],
    })),
  }));
  const vRates: Record<string, number> = Object.fromEntries(vessels.map((v, i) => [v.id, 45000 + i * 2500]));
  const hlvRows: HlvVesselTimeRow[] = Array.from({ length: 2000 }, (_, i) => ({
    cls: HLV_TIME_CLASSES[i % HLV_TIME_CLASSES.length],
    start: i * 180,
    end: i * 180 + 165,
  }));
  const hlvCutoff = 1800 * 180;

  // 4. XLG Geodesy fixture (80 platforms UTM -> LatLon + 80×80 Distance Matrix)
  const geoN = 80;
  const utmPts = Array.from({ length: geoN }, (_, i) => ({
    e: 580000 + (i % 10) * 8500 + rnd() * 500,
    n: 1050000 + Math.floor(i / 10) * 11000 + rnd() * 500,
    zone: 47,
    south: false,
  }));
  const geoPlatforms = utmToLatLonBatch(utmPts);

  // 5. SchedGen Calendar fixture (horizon = 3000 days)
  const calHorizon = 3000;

  const runners: Record<string, {
    size: number;
    unit: string;
    runWasm: () => unknown;
    runJs: () => unknown;
    check: (w: AnyRecord, j: AnyRecord) => boolean;
  }> = {
    'w9-alice-cost': {
      size: aliceR * aliceSpan,
      unit: 'cell-days',
      runWasm: () => costReport(aliceProj, aliceSched),
      runJs: () => runWithJs(() => costReport(aliceProj, aliceSched)),
      check: (w, j) =>
        Math.abs(w.total.direct - j.total.direct) <= 1e-6
        && Math.abs(w.total.idle - j.total.idle) <= 1e-6
        && w.resources.length === j.resources.length
        && w.resources.every((r: AnyRecord, i: number) =>
          r.busyUnitDays === j.resources[i].busyUnitDays
          && Math.abs(r.utilization - j.resources[i].utilization) <= 1e-12),
    },
    'w9-plv-scurve': {
      size: plvPts.length * plvLines.length,
      unit: 'line-pts',
      runWasm: () => ({ sc: plvSCurve({ lines: plvLines, actual: plvAct, baseline: plvBase, points: plvPts }), vt: vesselTimePlv(plvLog) }),
      runJs: () => runWithJs(() => ({ sc: plvSCurve({ lines: plvLines, actual: plvAct, baseline: plvBase, points: plvPts }), vt: vesselTimePlv(plvLog) })),
      check: (w, j) =>
        w.sc.length === j.sc.length
        && w.sc.every((r: AnyRecord, i: number) => r.actual === j.sc[i].actual && r.planned === j.sc[i].planned)
        && w.vt.total === j.vt.total && w.vt.downtime === j.vt.downtime,
    },
    'w9-vessel-use': {
      size: vessels.length * 365,
      unit: 'v-days',
      runWasm: () => ({ vu: vesselUtilisation({ tracks: { vessels }, period: 7, rates: vRates }), hlv: hlvVesselTime({ rows: hlvRows, cutoff: hlvCutoff }) }),
      runJs: () => runWithJs(() => ({ vu: vesselUtilisation({ tracks: { vessels }, period: 7, rates: vRates }), hlv: hlvVesselTime({ rows: hlvRows, cutoff: hlvCutoff }) })),
      check: (w, j) =>
        w.vu.vessels.length === j.vu.vessels.length
        && w.vu.vessels.every((v: AnyRecord, i: number) =>
          v.total.onHire === j.vu.vessels[i].total.onHire
          && v.total.workPct === j.vu.vessels[i].total.workPct
          && v.total.cost === j.vu.vessels[i].total.cost)
        && w.hlv.total === j.hlv.total && w.hlv.utilisation === j.hlv.utilisation,
    },
    'w9-xlg-geo': {
      size: geoN * geoN,
      unit: 'pairs',
      runWasm: () => ({ ll: utmToLatLonBatch(utmPts), mat: distanceTable(geoPlatforms) }),
      runJs: () => runWithJs(() => ({ ll: utmToLatLonBatch(utmPts), mat: distanceTable(geoPlatforms) })),
      check: (w, j) =>
        w.ll.length === j.ll.length
        && w.ll.every((p: AnyRecord, i: number) => Math.abs(p.lat - j.ll[i].lat) <= 1e-9 && Math.abs(p.lon - j.ll[i].lon) <= 1e-9)
        && w.mat.length === j.mat.length
        && w.mat.every((row: number[], i: number) => row.every((v: number, k: number) => Math.abs(v - j.mat[i][k]) <= 1e-6)),
    },
    'w9-schedgen-cal': {
      size: calHorizon,
      unit: 'days',
      runWasm: () => buildCalendar({ start: '2025-01-01', hours: 8, region: 'uk', weather: 0.12, horizon: calHorizon, rng: rngOf(42) }),
      runJs: () => runWithJs(() => buildCalendar({ start: '2025-01-01', hours: 8, region: 'uk', weather: 0.12, horizon: calHorizon, rng: rngOf(42) })),
      check: (w, j) =>
        w.holidays === j.holidays
        && w.weatherDays === j.weatherDays
        && w.isWork.length === j.isWork.length
        && w.isWork.every((v: number, i: number) => v === j.isWork[i]),
    },
  };

  const results: SlvBenchResultRow[] = [];
  for (const c of meta.cases) {
    const spec = runners[c.id];
    let wOut: AnyRecord = {};
    let jOut: AnyRecord = {};
    for (let w = 0; w < warmup; w++) wOut = spec.runWasm() as AnyRecord;
    const wSamples: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = now();
      wOut = spec.runWasm() as AnyRecord;
      wSamples.push(Math.max(0, now() - t0));
    }
    const tJs0 = now();
    jOut = spec.runJs() as AnyRecord;
    const jsMs = Math.max(0.001, now() - tJs0);
    const stats = makeStats(wSamples);
    const speedup = stats.medianMs > 0 ? r3(jsMs / stats.medianMs) : 1;
    const parityOk = spec.check(wOut, jOut);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const throughput = sec > 0 ? r3(spec.size / sec) : 0;
    results.push({
      id: c.id,
      suiteId: 'analysis-w9',
      label: c.label,
      fixture: c.fixture,
      size: spec.size,
      sizeUnit: spec.unit,
      warmup,
      runs,
      stats,
      throughput,
      throughputUnit: `${spec.unit}/s`,
      budgetMs: c.budgetMs,
      parityOk,
      parityLabel: parityOk ? `EXACT · ${speedup}x` : 'MISMATCH',
      digest: { wasmMs: stats.medianMs, jsMs: r3(jsMs), speedup, parityOk },
    });
  }
  return results;
}

export async function runAnalysisW10Suite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const now = opts.now || defaultNow;
  const warmup = Math.max(0, opts.warmup ?? 1);
  const runs = Math.max(1, opts.runs ?? 3);
  const meta = SLV_SUITE_META['analysis-w10'];

  if (!engineApi.enabled()) {
    return meta.cases.map((c) => ({
      id: c.id,
      suiteId: 'analysis-w10',
      label: c.label,
      fixture: c.fixture,
      size: c.n || 0,
      sizeUnit: 'ops',
      warmup,
      runs,
      stats: makeStats([]),
      throughput: 0,
      throughputUnit: 'ops/s',
      budgetMs: c.budgetMs,
      parityOk: false,
      parityLabel: 'WASM_DISABLED',
      digest: { skipped: true },
    }));
  }

  const runWithJs = <T,>(fn: () => T): T => {
    const door = engineApi as AnyRecord;
    const prev = door.flag;
    door.flag = false;
    try { return fn(); } finally { door.flag = prev; }
  };

  const makeLcg = (seed: number): (() => number) => {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  };

  // 1. Schedule Logic Generator & Open-End Graph (600 acts)
  const rng1 = makeLcg(1001);
  const lgActs = [];
  const lgDates: Record<string, { start: number; finish: number }> = {};
  for (let i = 0; i < 600; i++) {
    const id = `A${String(i).padStart(4, '0')}`;
    const s = Math.floor(rng1() * 200);
    const d = 3 + Math.floor(rng1() * 15);
    lgDates[id] = { start: s, finish: s + d };
    lgActs.push({
      id,
      dur: d,
      wbs: `W${i % 20}`,
      status: i % 25 === 0 ? 'Complete' : 'NotStart',
      preds: i > 0 && i % 7 === 0 ? [{ id: `A${String(i - 1).padStart(4, '0')}`, type: 'FS', lag: 0 }] : [],
      req: { [`R${i % 12}`]: 1 + (i % 3) },
    });
  }
  const lgProj: LogicProject = {
    activities: lgActs,
    resources: Array.from({ length: 12 }, (_, r) => ({ id: `R${r}` })),
  };

  // 2. Time-Cost Playback S-Curve & Count Curve (1.5k acts x 1k days)
  const rng2 = makeLcg(1002);
  const pbActs = [];
  const pbS: Record<string, number> = {};
  const pbF: Record<string, number> = {};
  const pbPer: Record<string, { td: number; fixed: number }> = {};
  for (let i = 0; i < 1500; i++) {
    const id = `P${i}`;
    const s = Math.floor(rng2() * 800);
    const f = s + 5 + Math.floor(rng2() * 80);
    pbActs.push({ id, dur: f - s, kind: i % 40 === 0 ? 'LOE' : 'Task' });
    pbS[id] = s;
    pbF[id] = f;
    pbPer[id] = { td: 1000 + Math.floor(rng2() * 9000), fixed: 500 };
  }
  const pbProj = { dataDate: 20, activities: pbActs };
  const pbRes = { S: pbS, F: pbF };

  // 3. XLG Production Rate Curves, Pearson & Matrix (4k pts)
  const rng3 = makeLcg(1003);
  const rcSeries = Array.from({ length: 4000 }, () => ({
    qty: 10 + Math.floor(rng3() * 60),
    prodMin: 300 + Math.floor(rng3() * 900),
  }));
  const rcXs = Array.from({ length: 4000 }, () => rng3() * 100);
  const rcYs = rcXs.map((x) => x * 1.4 + (rng3() - 0.5) * 20);
  const rcEvents = Array.from({ length: 4000 }, () => ({ min: Math.floor(rng3() * 600) }));
  const rcBounds = [30, 60, 120, 240, 360, 480];
  const rcLines = Array.from({ length: 200 }, (_, i) => ({
    line: `L${i}`,
    km: 1 + rng3() * 25,
    layDays: 5 + Math.floor(rng3() * 30),
    joints: 50 + Math.floor(rng3() * 500),
    prodH: 40 + rng3() * 400,
    repairs: Math.floor(rng3() * 25),
  }));
  const rcCauses = ['Weather', 'Equipment', 'Permit', 'Standby', 'Transit', 'Repair'];
  const rcDtRows = Array.from({ length: 200 }, (_, i) => ({
    line: `L${i}`,
    h: rcCauses.map(() => Math.round(rng3() * 50)),
  }));
  const rcLocs = Array.from({ length: 12 }, (_, i) => `P${i}`);
  const rcMat = {
    locations: rcLocs,
    rows: Array.from({ length: 200 }, (_, i) => ({
      activity: `Op${i}`,
      h: rcLocs.map(() => Math.round(rng3() * 100)),
    })),
  };

  // 4. ALICE Resource Tagging Maturity Classifier (6k acts)
  const rng4 = makeLcg(1004);
  const rlProj: ResourceLevelProject = {
    resources: [
      { id: 'R_PL', name: 'labor' },
      { id: 'R_TR1', name: 'Steel Crew', kind: 'crew', trade: 'Steel' },
      { id: 'R_TR2', name: 'Crane 50T', type: 'RT_Equip' },
      { id: 'R_GEN', name: 'Generic', placeholder: true },
    ],
    activities: Array.from({ length: 6000 }, (_, i) => {
      const m = i % 5;
      if (m === 0) return { id: `RL${i}`, dur: 0 };
      if (m === 1) return { id: `RL${i}`, dur: 5 };
      if (m === 2) return { id: `RL${i}`, dur: 5, req: { R_PL: 2 } };
      if (m === 3) return { id: `RL${i}`, dur: 5, asg: [{ rsrc: 'R_TR1', unitsPerDay: 2, budgeted: 0 }] };
      return {
        id: `RL${i}`,
        dur: 5 + Math.floor(rng4() * 10),
        asg: [
          { rsrc: 'R_TR1', unitsPerDay: 2, budgeted: 40 },
          { rsrc: 'R_TR2', unitsPerDay: 1, budgeted: 20 },
        ],
      };
    }),
  };

  // 5. Contract LD Exposure & Working-Day Gap (200 milestones over multi-year calendar)
  const rng5 = makeLcg(1005);
  const ceMilestones: ContractMilestoneInput[] = [];
  const ceForecast: Record<string, string | number> = {};
  const ceBaseMs = Date.UTC(2025, 0, 6);
  const fmtIso = (days: number): string => new Date(ceBaseMs + days * 86400000).toISOString().slice(0, 10);
  for (let i = 0; i < 200; i++) {
    const id = `M${i}`;
    const st = i % 20 === 0 ? 'draft' : i % 25 === 0 ? 'empty' : 'referenced';
    if (i % 5 === 0) {
      ceMilestones.push({
        id,
        name: `Milestone ${i}`,
        dueWd: 100 + i * 2,
        rate: 5000 + (i % 7) * 1500,
        unit: i % 2 === 0 ? 'day' : 'week',
        cap: i % 3 === 0 ? 150000 : null,
        start: i % 4,
        status: st,
      });
      if (i % 9 !== 0) ceForecast[id] = 100 + i * 2 + Math.floor((rng5() - 0.2) * 40);
    } else {
      const dueOff = Math.floor(rng5() * 400);
      const shift = Math.floor((rng5() - 0.15) * 450);
      ceMilestones.push({
        id,
        name: `Milestone ${i}`,
        due: fmtIso(dueOff),
        rate: 10000 + (i % 10) * 2500,
        unit: i % 3 === 0 ? 'week' : 'day',
        cap: i % 2 === 0 ? 500000 : null,
        start: i % 5,
        status: st,
      });
      if (i % 11 !== 0) ceForecast[id] = fmtIso(dueOff + shift);
    }
  }
  const ceCal = {
    week: [true, true, true, true, true, false, false],
    off: ['2025-01-01', '2025-12-25', '2026-01-01', '2026-05-01', '2026-12-25'],
    on: ['2025-06-07', '2026-03-14'],
  };

  const runners: Record<string, { size: number; unit: string; runWasm: () => unknown; runJs: () => unknown; check: (w: any, j: any) => boolean }> = {
    'w10-logic-gen': {
      size: 600,
      unit: 'acts',
      runWasm: () => ({ oc: openCounts(lgProj), gen: generateLogic(lgProj, { depth: 2, dates: lgDates, pass: 0 }) }),
      runJs: () => runWithJs(() => ({ oc: openCounts(lgProj), gen: generateLogic(lgProj, { depth: 2, dates: lgDates, pass: 0 }) })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w10-playback-curves': {
      size: 1500,
      unit: 'acts',
      runWasm: () => ({ sc: playbackSCurve(pbProj, pbRes, pbPer, 0, 999), cc: playbackCountCurve(pbProj, pbRes, 0, 999) }),
      runJs: () => runWithJs(() => ({ sc: playbackSCurve(pbProj, pbRes, pbPer, 0, 999), cc: playbackCountCurve(pbProj, pbRes, 0, 999) })),
      check: (w, j) =>
        w.sc.length === j.sc.length &&
        w.cc.length === j.cc.length &&
        w.sc.every((p: AnyRecord, i: number) => p.t === j.sc[i].t && Math.abs((p.v || 0) - (j.sc[i].v || 0)) < 1e-6) &&
        w.cc.every((p: AnyRecord, i: number) => p.t === j.cc[i].t && p.v === j.cc[i].v),
    },
    'w10-xlg-rate-curves': {
      size: 4000,
      unit: 'pts',
      runWasm: () => ({
        sc: xlgRateSCurve(rcSeries, 35),
        r: xlgRatePearson(rcXs, rcYs),
        hist: xlgRateHistogram(rcEvents, rcBounds),
        lt: xlgLineTable(rcLines),
        dt: xlgDowntimeSplit(rcDtRows, rcCauses),
        rr: xlgRepairRates(rcLines),
        mx: xlgRateMatrix(rcMat),
      }),
      runJs: () => runWithJs(() => ({
        sc: xlgRateSCurve(rcSeries, 35),
        r: xlgRatePearson(rcXs, rcYs),
        hist: xlgRateHistogram(rcEvents, rcBounds),
        lt: xlgLineTable(rcLines),
        dt: xlgDowntimeSplit(rcDtRows, rcCauses),
        rr: xlgRepairRates(rcLines),
        mx: xlgRateMatrix(rcMat),
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w10-alice-res-level': {
      size: 6000,
      unit: 'acts',
      runWasm: () => resourceLevel(rlProj),
      runJs: () => runWithJs(() => resourceLevel(rlProj)),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w10-contract-exposure': {
      size: 200,
      unit: 'ms',
      runWasm: () => exposureFor({ milestones: ceMilestones, forecast: ceForecast, calendar: ceCal }),
      runJs: () => runWithJs(() => exposureFor({ milestones: ceMilestones, forecast: ceForecast, calendar: ceCal })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
  };

  const results: SlvBenchResultRow[] = [];
  for (const c of meta.cases) {
    const spec = runners[c.id];
    let wOut: AnyRecord = {};
    let jOut: AnyRecord = {};
    for (let w = 0; w < warmup; w++) wOut = spec.runWasm() as AnyRecord;
    const wSamples: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = now();
      wOut = spec.runWasm() as AnyRecord;
      wSamples.push(Math.max(0, now() - t0));
    }
    const tJs0 = now();
    jOut = spec.runJs() as AnyRecord;
    const jsMs = Math.max(0.001, now() - tJs0);
    const stats = makeStats(wSamples);
    const speedup = stats.medianMs > 0 ? r3(jsMs / stats.medianMs) : 1;
    const parityOk = spec.check(wOut, jOut);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const throughput = sec > 0 ? r3(spec.size / sec) : 0;
    results.push({
      id: c.id,
      suiteId: 'analysis-w10',
      label: c.label,
      fixture: c.fixture,
      size: spec.size,
      sizeUnit: spec.unit,
      warmup,
      runs,
      stats,
      throughput,
      throughputUnit: `${spec.unit}/s`,
      budgetMs: c.budgetMs,
      parityOk,
      parityLabel: parityOk ? `EXACT · ${speedup}x` : 'MISMATCH',
      digest: { wasmMs: stats.medianMs, jsMs: r3(jsMs), speedup, parityOk },
    });
  }
  return results;
}

export async function runAnalysisW11Suite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const now = opts.now || defaultNow;
  const warmup = Math.max(0, opts.warmup ?? 1);
  const runs = Math.max(1, opts.runs ?? 3);
  const meta = SLV_SUITE_META['analysis-w11'];

  if (!engineApi.enabled()) {
    return meta.cases.map((c) => ({
      id: c.id,
      suiteId: 'analysis-w11',
      label: c.label,
      fixture: c.fixture,
      size: c.n || 0,
      sizeUnit: 'ops',
      warmup,
      runs,
      stats: makeStats([]),
      throughput: 0,
      throughputUnit: 'ops/s',
      budgetMs: c.budgetMs,
      parityOk: false,
      parityLabel: 'WASM_DISABLED',
      digest: { skipped: true },
    }));
  }

  const runWithJs = <T,>(fn: () => T): T => {
    const door = engineApi as AnyRecord;
    const prev = door.flag;
    door.flag = false;
    try { return fn(); } finally { door.flag = prev; }
  };

  const makeLcg = (seed: number): (() => number) => {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  };

  const rng1 = makeLcg(1101);
  const objSpan = 1500;
  const objRes = Array.from({ length: 80 }, (_, r) => ({ id: `R${r}`, cap: 4, rate: 100 }));
  const objUsage: Record<string, number[]> = {};
  for (const r of objRes) {
    const u = new Array<number>(objSpan + 1);
    for (let t = 0; t <= objSpan; t++) u[t] = rng1() > 0.35 ? 1 + (t % 3) : 0;
    objUsage[r.id] = u;
  }
  const objActs = Array.from({ length: 400 }, (_, i) => ({ id: `A${i}`, wbs: `W${i % 25}`, dur: 10 }));
  const objS: Record<string, number> = {};
  const objF: Record<string, number> = {};
  for (let i = 0; i < 400; i++) { const s = Math.floor(rng1() * 1200); objS[`A${i}`] = s; objF[`A${i}`] = s + 10 + (i % 20); }
  const objProj = { resources: objRes, activities: objActs, dayCost: 0, penaltyPerDay: 0 };
  const objResObj = { ok: true, makespan: objSpan, usage: objUsage, S: objS, F: objF };
  const objSpec = buildObjective({
    mobil: 1,
    mobilGap: 4,
    milestones: Array.from({ length: 40 }, (_, i) => ({ id: `A${i * 5}`, target: 600 + i * 10, early: -2, late: 5 })),
  });

  const rng2 = makeLcg(1102);
  const cats = ['Logic', 'Resources & cost', 'Constraints', 'Float', 'Duration', 'Calendars', 'Critical path', 'Baseline', 'Progress'];
  const resKinds = ['pass', 'warn', 'fail', 'n/c'] as const;
  const scCards: ScorecardCard[] = Array.from({ length: 8000 }, (_, i) => ({
    cat: cats[i % cats.length],
    no: `M${i}`,
    lbl: `Metric ${i}`,
    value: '90%',
    result: resKinds[Math.floor(rng2() * 4)],
    sub: 'f',
    ids: [],
    weight: 1 + (i % 5),
  }));
  const dcmaRows: DcmaRow[] = ([1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 13, 14] as const).map((no, i) => ({
    no,
    result: resKinds[i % 3],
  } as unknown as DcmaRow));

  const rng3 = makeLcg(1103);
  const simShifts = Array.from({ length: 40 }, (_, i) => ({
    id: `S${i}`,
    start: i * 720,
    aH: 6,
    bH: 6,
    lars: 0.5,
    bottom: 2.0,
    recover: 0.5,
  }));
  const simMatrix = {
    depths: [10, 20, 30, 40, 50],
    legs: Array.from({ length: 80 }, (_, l) => ({
      leg: `L${l}`,
      cells: Array.from({ length: 10 }, () => `S${Math.floor(rng3() * 40)}`),
    })),
  };
  const simTasks = Array.from({ length: 1200 }, (_, i) => ({
    id: `T${i}`,
    cls: i % 3 === 0 ? 'Main' : 'Sub',
    start: Math.floor(rng3() * 28000),
    h: 1 + (i % 5),
  }));
  const simBookings = Array.from({ length: 1200 }, (_, i) => {
    const s = Math.floor(rng3() * 200);
    return { vessel: `V${i % 20}`, project: `P${i % 8}`, start: s, end: s + 5 + Math.floor(rng3() * 25) };
  });
  const simLegs = Array.from({ length: 1200 }, (_, i) => ({
    mode: i % 3 === 0 ? 'transit' : i % 3 === 1 ? 'dp' : 'anchored',
    start: i * 720,
    hours: 12,
  }));

  const rng4 = makeLcg(1104);
  const baseDay = Date.UTC(2025, 0, 1);
  const rfDays = Array.from({ length: 2000 }, (_, i) => ({
    date: new Date(baseDay + i * 86400000).toISOString().slice(0, 10),
    dpr: `DPR-${i}`,
    qty: 20 + Math.floor(rng4() * 60),
    prodMin: 400 + Math.floor(rng4() * 600),
    flag: '',
  }));

  const rng5 = makeLcg(1105);
  const hlvBars: Record<string, { actualFinish?: number | null }> = {};
  const hlvLifts = Array.from({ length: 4000 }, (_, i) => {
    const bar = `B${i}`;
    if (i % 2 === 0) hlvBars[bar] = { actualFinish: i * 10 };
    return {
      id: `LF${i}`,
      dry: 200 + Math.floor(rng5() * 400),
      rig: 20 + Math.floor(rng5() * 40),
      daf: 1.1,
      cont: 0.05,
      cap: 650,
      coa: i % 7 === 0 ? null : 'COA-1',
      status: 'Ready',
      bar,
      signOff: i % 5 === 0 ? 'ENG-1' : null,
    };
  });
  const hlvPiles = Array.from({ length: 2000 }, (_, i) => ({
    pile: `P${i}`,
    pen: i % 4 === 0 ? 0 : 20 + (i % 30),
    hours: 8 + (i % 12),
  }));

  const rng6 = makeLcg(1106);
  const plvLines = Array.from({ length: 12 }, (_, i) => ({ line: `PL${i}`, joints: 800 + i * 50, jointLen: 12.2 }));
  const plvLayHours: Record<string, number> = Object.fromEntries(plvLines.map((l) => [l.line, 240 + Math.floor(rng6() * 200)]));
  const plvShifts = Array.from({ length: 3000 }, (_, i) => ({
    line: `PL${i % 12}`,
    day: Math.floor(i / 24),
    shift: (i % 2) as 0 | 1,
    joints: 20 + Math.floor(rng6() * 35),
    repairs: i % 9 === 0 ? ['J1', 'J2'] : i % 4 === 0 ? ['J1'] : [],
    anchors: i % 3,
  }));
  const plvLogs = Array.from({ length: 1000 }, (_, i) => ({ day: i % 100, code: i % 2 === 0 ? 'O>PL>PL' : 'O>STBY', h: 6.5, line: 'PL0' }));
  const plvCycles = Array.from({ length: 1000 }, (_, i) => ({ day: i % 100, min: 10 + rng6() * 12 }));

  const rng7 = makeLcg(1107);
  const dtGroups = ['Weather', 'Operator', 'Contractor', 'Equipment'] as const;
  const dtWx = ['agreed', 'not agreed', 'open'] as const;
  const dtEvents: DowntimeEvent[] = Array.from({ length: 4000 }, (_, i) => {
    const g = dtGroups[i % 4];
    const min = 30 + Math.floor(rng7() * 240);
    return {
      vessel: `V${i % 10}`,
      date: new Date(baseDay + (i % 120) * 86400000).toISOString().slice(0, 10),
      from: '00:00',
      to: '02:00',
      min,
      hours: Math.round((min / 60) * 100) / 100,
      reported: 'RAW',
      cause: 'WEATHER',
      group: g,
      account: g === 'Weather' || g === 'Operator' ? 'Operator' : 'Contractor',
      critical: i % 3 === 0,
      weather: g === 'Weather' ? dtWx[i % 3] : null,
      platform: 'P1',
      source: `DPR-${i}`,
      response: '',
      unlisted: false,
    };
  });
  const dtCal: Record<string, number> = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`V${i}`, 2880]));
  const dtRep: Record<string, number> = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`V${i}`, 500]));

  const rng8 = makeLcg(1108);
  const pobGroups = ['Marine', 'Construction', 'Operator B', 'Surveyor D', 'Subcontract'];
  const pobRows = Array.from({ length: 4000 }, (_, i) => ({
    id: `P${i % 3600}`,
    vessel: `V${i % 12}`,
    group: pobGroups[i % 5],
    bosiet: new Date(baseDay + (i % 400) * 86400000).toISOString().slice(0, 10),
    medical: new Date(baseDay + ((i + 50) % 400) * 86400000).toISOString().slice(0, 10),
  }));
  const pobBeds = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`V${i}`, 320]));
  const pobStart = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`V${i}`, 250]));
  const pobMoves = Array.from({ length: 2400 }, (_, i) => ({
    vessel: `V${i % 12}`,
    date: new Date(baseDay + Math.floor(rng8() * 180) * 86400000).toISOString().slice(0, 10),
    in: Math.floor(rng8() * 20),
    out: Math.floor(rng8() * 18),
    by: 'boat',
  }));

  const rng9 = makeLcg(1109);
  const cdSamples = Array.from({ length: 15000 }, () => 20100 + Math.floor(rng9() * 180));
  const cdLdRows = Array.from({ length: 500 }, (_, i) => ({
    key: `NTP1/CD${i}`,
    required: new Date(baseDay + (100 + (i % 200)) * 86400000).toISOString().slice(0, 10),
    forecast: new Date(baseDay + (110 + (i % 210)) * 86400000).toISOString().slice(0, 10),
    p80: new Date(baseDay + (125 + (i % 210)) * 86400000).toISOString().slice(0, 10),
  }));
  const cdEot = {
    notifyDays: 7,
    noticeDays: 28,
    events: Array.from({ length: 1000 }, (_, i) => ({
      id: `E${i}`,
      first: new Date(baseDay + (i % 200) * 86400000).toISOString().slice(0, 10),
      label: `Event ${i}`,
      notified: i % 4 === 0 ? undefined : new Date(baseDay + ((i % 200) + (i % 12)) * 86400000).toISOString().slice(0, 10),
      noticed: i % 3 === 0 ? undefined : new Date(baseDay + ((i % 200) + (i % 40)) * 86400000).toISOString().slice(0, 10),
    })),
  };

  const adjN = 600;
  const adjElems = Array.from({ length: adjN }, (_, i) => `E${i}`);
  const adjLinks: Array<[string, string]> = [];
  const adjU: number[] = [];
  const adjV: number[] = [];
  for (let i = 0; i < adjN - 1; i++) {
    adjLinks.push([`E${i}`, `E${i + 1}`]);
    adjU.push(i); adjV.push(i + 1);
    if (i + 7 < adjN && i % 2 === 0) { adjLinks.push([`E${i}`, `E${i + 7}`]); adjU.push(i); adjV.push(i + 7); }
  }
  const adjGroups = [{ name: 'Deck', elements: adjElems, starts: ['E0', 'E300'], links: adjLinks }];
  const adjStartsU32 = Uint32Array.from([0, 300]);
  const adjU32 = Uint32Array.from(adjU);
  const adjV32 = Uint32Array.from(adjV);

  const runners: Record<string, { size: number; unit: string; runWasm: () => unknown; runJs: () => unknown; check: (w: any, j: any) => boolean }> = {
    'w11-objective': {
      size: 120000,
      unit: 'cell',
      runWasm: () => ({ m: mobilisation(objProj, objResObj, 4), t: objSpec.terms(objProj, objResObj) }),
      runJs: () => runWithJs(() => ({ m: mobilisation(objProj, objResObj, 4), t: objSpec.terms(objProj, objResObj) })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w11-scorecard': {
      size: 8000,
      unit: 'cards',
      runWasm: () => ({ c: compositeOf(dcmaRows, {}), m: maturity(82.5), g: groupCards(scCards).map((x) => ({ cat: x.cat, score: x.score, pass: x.pass, warn: x.warn, fail: x.fail, nc: x.nc })) }),
      runJs: () => runWithJs(() => ({ c: compositeOf(dcmaRows, {}), m: maturity(82.5), g: groupCards(scCards).map((x) => ({ cat: x.cat, score: x.score, pass: x.pass, warn: x.warn, fail: x.fail, nc: x.nc })) })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w11-hlv-simops': {
      size: 1200,
      unit: 'ops',
      runWasm: () => ({
        sh: shiftHours({ matrix: simMatrix, shifts: simShifts, cutsPerDive: 10 }),
        cm: checkMain({ tasks: simTasks, shifts: simShifts }),
        vp: vesselPool(simBookings),
        fp: fuelPlan({ capacity: 1200, rob: 900, rates: { transit: 24, dp: 18, anchored: 6 }, legs: simLegs }),
      }),
      runJs: () => runWithJs(() => ({
        sh: shiftHours({ matrix: simMatrix, shifts: simShifts, cutsPerDive: 10 }),
        cm: checkMain({ tasks: simTasks, shifts: simShifts }),
        vp: vesselPool(simBookings),
        fp: fuelPlan({ capacity: 1200, rob: 900, rates: { transit: 24, dp: 18, anchored: 6 }, legs: simLegs }),
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w11-rate-forecast': {
      size: 2000,
      unit: 'days',
      runWasm: () => {
        const ep = earnedVsPlanned(rfDays, { planRate: 50, planStart: '2025-01-01', total: 100000 });
        return { earned: ep.earned, planned: ep.planned, earnedPct: ep.earnedPct, completePct: ep.completePct, rolling7: ep.rolling7, al: rateAlarm(ep.rows, 42), wk: weeklyReport(rfDays, { from: '2026-01-01', to: '2026-06-30' }) };
      },
      runJs: () => runWithJs(() => {
        const ep = earnedVsPlanned(rfDays, { planRate: 50, planStart: '2025-01-01', total: 100000 });
        return { earned: ep.earned, planned: ep.planned, earnedPct: ep.earnedPct, completePct: ep.completePct, rolling7: ep.rolling7, al: rateAlarm(ep.rows, 42), wk: weeklyReport(rfDays, { from: '2026-01-01', to: '2026-06-30' }) };
      }),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w11-hlv-lifts': {
      size: 6000,
      unit: 'items',
      runWasm: () => ({ r: liftRegister({ lifts: hlvLifts, bars: hlvBars }), k: liftKpis({ lifts: hlvLifts, bars: hlvBars, piles: hlvPiles, from: 0, to: 20000 }) }),
      runJs: () => runWithJs(() => ({ r: liftRegister({ lifts: hlvLifts, bars: hlvBars }), k: liftKpis({ lifts: hlvLifts, bars: hlvBars, piles: hlvPiles, from: 0, to: 20000 }) })),
      check: (w, j) => w.r.flagged.length === j.r.flagged.length && w.r.unsigned.length === j.r.unsigned.length && JSON.stringify(w.k) === JSON.stringify(j.k),
    },
    'w11-plv-laylog': {
      size: 3000,
      unit: 'shifts',
      runWasm: () => ({
        ll: layLog({ shifts: plvShifts, line: 'PL0', jointLen: 12.2, from: 10, to: 100, plan: 60 }),
        co: closeOut({ lines: plvLines, shifts: plvShifts, layHours: plvLayHours }),
        dr: dayRate({ shifts: plvShifts, line: 'PL0', day: 25, timeLog: plvLogs, cycles: plvCycles }),
      }),
      runJs: () => runWithJs(() => ({
        ll: layLog({ shifts: plvShifts, line: 'PL0', jointLen: 12.2, from: 10, to: 100, plan: 60 }),
        co: closeOut({ lines: plvLines, shifts: plvShifts, layHours: plvLayHours }),
        dr: dayRate({ shifts: plvShifts, line: 'PL0', day: 25, timeLog: plvLogs, cycles: plvCycles }),
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w11-field-downtime': {
      size: 4000,
      unit: 'events',
      runWasm: () => downtimeSummary(dtEvents, { calendar: dtCal, reported: dtRep }),
      runJs: () => runWithJs(() => downtimeSummary(dtEvents, { calendar: dtCal, reported: dtRep })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w11-field-pob': {
      size: 4000,
      unit: 'rows',
      runWasm: () => ({ c: pobCapacity(pobRows, pobBeds), f: pobForecast(pobStart, pobMoves, pobBeds), k: certChecks(pobRows, '2025-07-01', 30) }),
      runJs: () => runWithJs(() => ({ c: pobCapacity(pobRows, pobBeds), f: pobForecast(pobStart, pobMoves, pobBeds), k: certChecks(pobRows, '2025-07-01', 30) })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w11-cd-risk': {
      size: 15000,
      unit: 'samples',
      runWasm: () => ({
        pd: pDates(cdSamples, '2025-04-15', [50, 80, 90]),
        ld: ldExposure(cdLdRows, { rate: 10000, cap: { pct: 10, of: 50000000 } }),
        eot: eotTracker(cdEot, '2025-06-15'),
      }),
      runJs: () => runWithJs(() => ({
        pd: pDates(cdSamples, '2025-04-15', [50, 80, 90]),
        ld: ldExposure(cdLdRows, { rate: 10000, cap: { pct: 10, of: 50000000 } }),
        eot: eotTracker(cdEot, '2025-06-15'),
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w11-alice-adj': {
      size: 600,
      unit: 'nodes',
      runWasm: () => ({
        chk: checkGroups(adjGroups),
        bfs: Array.from(wasmAliceSpanningForest(adjN, adjStartsU32, adjU32, adjV32, false, 1) || []),
      }),
      runJs: () => runWithJs(() => {
        const chk = checkGroups(adjGroups);
        const adj = new Map<number, number[]>();
        for (let i = 0; i < adjN; i++) adj.set(i, []);
        for (let k = 0; k < adjU.length; k++) { adj.get(adjU[k])!.push(adjV[k]); adj.get(adjV[k])!.push(adjU[k]); }
        const parent = new Array<number>(adjN + 1).fill(-1);
        const done = new Set<number>([0, 300]);
        let front = [0, 300];
        while (front.length) {
          const next: number[] = [];
          for (const u of front) for (const v of adj.get(u)!) if (!done.has(v)) { done.add(v); parent[v] = u; next.push(v); }
          front = next;
        }
        parent[adjN] = 1;
        return { chk, bfs: parent };
      }),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
  };

  const results: SlvBenchResultRow[] = [];
  for (const c of meta.cases) {
    const spec = runners[c.id];
    let wOut: AnyRecord = {};
    let jOut: AnyRecord = {};
    for (let w = 0; w < warmup; w++) wOut = spec.runWasm() as AnyRecord;
    const wSamples: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = now();
      wOut = spec.runWasm() as AnyRecord;
      wSamples.push(Math.max(0, now() - t0));
    }
    const tJs0 = now();
    jOut = spec.runJs() as AnyRecord;
    const jsMs = Math.max(0.001, now() - tJs0);
    const stats = makeStats(wSamples);
    const speedup = stats.medianMs > 0 ? r3(jsMs / stats.medianMs) : 1;
    const parityOk = spec.check(wOut, jOut);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const throughput = sec > 0 ? r3(spec.size / sec) : 0;
    results.push({
      id: c.id,
      suiteId: 'analysis-w11',
      label: c.label,
      fixture: c.fixture,
      size: spec.size,
      sizeUnit: spec.unit,
      warmup,
      runs,
      stats,
      throughput,
      throughputUnit: `${spec.unit}/s`,
      budgetMs: c.budgetMs,
      parityOk,
      parityLabel: parityOk ? `EXACT · ${speedup}x` : 'MISMATCH',
      digest: { wasmMs: stats.medianMs, jsMs: r3(jsMs), speedup, parityOk },
    });
  }
  return results;
}

export async function runAnalysisW12Suite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const now = opts.now || defaultNow;
  const warmup = Math.max(0, opts.warmup ?? 1);
  const runs = Math.max(1, opts.runs ?? 3);
  const meta = SLV_SUITE_META['analysis-w12'];

  if (!engineApi.enabled()) {
    return meta.cases.map((c) => ({
      id: c.id, suiteId: 'analysis-w12', label: c.label, fixture: c.fixture, size: c.n || 0, sizeUnit: 'ops',
      warmup, runs, stats: makeStats([]), throughput: 0, throughputUnit: 'ops/s', budgetMs: c.budgetMs,
      parityOk: false, parityLabel: 'WASM_DISABLED', digest: { skipped: true },
    }));
  }

  const runWithJs = <T,>(fn: () => T): T => {
    const door = engineApi as AnyRecord;
    const prev = door.flag;
    door.flag = false;
    try { return fn(); } finally { door.flag = prev; }
  };

  const makeLcg = (seed: number): (() => number) => {
    let s = seed >>> 0;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  };
  const rnd = makeLcg(12042);

  const dsvTypes = [
    { type: 'Dive', category: 'Operational', account: 'OP' },
    { type: 'Weather', category: 'Weather', account: 'WX' },
    { type: 'Equip', category: 'Breakdown', account: 'BD' },
    { type: 'Wait', category: 'Standby (Operator)', account: 'SB' },
  ];
  const dsvShares: Record<string, number> = { Operational: 1, Weather: 0.5, Breakdown: 0, 'Standby (Operator)': 1 };
  const dsvCatOf = (t: string): string => (dsvTypes.find((x) => x.type === t) || { category: 'Operational' }).category;
  const dsvBaseMin = Math.floor(Date.UTC(2025, 0, 1) / 60000);
  const dsvInput = Array.from({ length: 2000 }, (_, i) => ({
    start: dsvBaseMin + i * 240,
    type: dsvTypes[i % 4].type,
    platform: `P${i % 6}`,
    endRef: 1,
  }));
  const dsvEnd = dsvBaseMin + 2000 * 240;
  const dsvDerived = deriveLog(dsvInput, { end: dsvEnd });

  const spools = Array.from({ length: 2000 }, (_, i) => ({
    id: `SP-${i + 1}`, sealine: `SL-${i % 8}`, name: `Spool ${i + 1}`,
    from: i % 5 === 0 ? 'PB-01' : `SP-${i}`, to: i % 7 === 0 ? 'PLEM-1' : 'existing',
    up: i % 2 === 0 ? '900# RTJ' : '1500# RTJ', down: i % 3 === 0 ? 'weld' : '900# RF',
    dry: i % 11 === 0 ? null : 12 + (i % 40) * 1.5, fab: 'GN', kind: (i % 9 === 0 ? 'removal' : 'new') as 'new' | 'removal',
  }));
  const spoolSteps = Array.from({ length: 4000 }, (_, k) => ({
    sealine: `SL-${(k % 2000) % 8}`, code: `ST-${k}`, spool: `SP-${(k % 2000) + 1}`,
    weight: 0.5, prog14: (k % 5) * 25, aFinish: k % 4 === 0 ? 10000 + k : null, fFinish: 20000 + k,
  }));
  const punchItems = Array.from({ length: 1500 }, (_, i) => ({
    no: `PL-${i + 1}`, status: i % 3 === 0 ? 'CLOSED' : 'OPEN', due: 5000 + (i % 500), related: `SL-${i % 8} spool`,
  }));

  const ntpsChainIn = Array.from({ length: 1000 }, (_, i) => ({
    id: `N${i + 1}`, stated: i === 0 ? '2025-01-15' : undefined, interval: 30 + (i % 15),
  }));
  const ntpSample = {
    effective: '2025-01-31', months: 12,
    first: Array.from({ length: 120 }, (_, i) => ({ code: i % 2 === 0 ? 'Q' : 'U', qty: 1 + (i % 3), platform: `P${i % 4}`, struck: i % 7 === 0 ? 'INS-1' : undefined })),
    further: Array.from({ length: 120 }, (_, i) => ({ code: i % 2 === 0 ? 'O' : 'T', qty: 1 + (i % 2), platform: `P${i % 4}` })),
    extensions: Array.from({ length: 40 }, (_, i) => ({ id: `CO-${i}`, days: 5 + (i % 10), cd: i % 2 === 0 ? 'CD1' : 'CD2', status: i % 3 === 0 ? 'approved' : 'pending' })),
  };
  const ttForecasts = Array.from({ length: 500 }, (_, i) => ({ source: `S${i}`, finish: `2026-0${1 + (i % 9)}-${String(10 + (i % 18)).padStart(2, '0')}` }));

  const cdContract = {
    basis: 'opt2', dataDate: '2026-03-01',
    phases: [{ id: 'E', months: 14 }],
    sources: [{ id: 'P6', label: 'P6', status: 'approved', dataDate: '2026-03-01' }],
    ntps: Array.from({ length: 120 }, (_, i) => ({
      id: `E#${i + 1}`, phase: 'E', issued: '2025-01-01', stated: '2025-01-15', interval: 14,
      platforms: [{ id: `PL-${i}-1`, items: [{ code: 'Q', qty: 1 }] }, { id: `PL-${i}-2`, items: [{ code: 'O', qty: 1 }] }],
    })),
    lines: [],
    cds: Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`E#${i + 1}/CD1`, i % 4 === 0 ? { actual: '2026-02-10' } : {}])),
    forecasts: Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`E#${i + 1}/CD2`, { P6: '2026-08-15' }])),
    keyDates: Array.from({ length: 240 }, (_, i) => ({
      id: `KD-${i}`, ntp: `E#${(i % 120) + 1}`, label: `Gate ${i}`, months: 6 + (i % 6),
      actual: i % 5 === 0 ? '2025-10-01' : null, forecast: '2025-11-15',
    })),
  };

  const excRows = Array.from({ length: 3000 }, (_, i) => ({ result: (['pass', 'warn', 'fail', 'open'] as const)[i % 4] }));
  const excPack = {
    dataDate: '2026-04-01', anchors: { NTP: '2025-01-01' },
    submissions: Array.from({ length: 1000 }, (_, i) => ({
      id: `SUB-${i}`, label: `Sub ${i}`, basis: 'NTP', offset: 14 + (i % 400), every: i % 5 === 0 ? 7 : 0,
      submitted: i % 4 === 0 ? '2026-01-01' : undefined, approved: i % 6 === 0 ? '2026-02-01' : undefined,
    })),
    lookAhead: Array.from({ length: 2000 }, (_, i) => ({
      cat: 'abcdefghijk'[i % 11], activity: `Act ${i}`,
      start: `2026-0${3 + (i % 3)}-${String(1 + (i % 27)).padStart(2, '0')}`,
      finish: `2026-0${3 + (i % 3)}-${String(2 + (i % 27)).padStart(2, '0')}`,
      done: i % 4 === 0, early: i % 9 === 0,
    })),
  };

  const faPlan: Record<string, number> = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`A${i}`, 24 + (i % 48)]));
  const faRows = Array.from({ length: 3000 }, (_, i) => ({
    dpr: `DPR-${i % 30}`, date: '2026-02-01', from: '00:00', to: '04:00',
    start: dsvBaseMin + i * 240, end: dsvBaseMin + (i + 1) * 240, hours: 4, written: 'Work',
    type: i % 3 === 0 ? 'Weather' : 'Dive', category: i % 3 === 0 ? 'Weather' : 'Operational',
    sure: true, desc: '', sealine: '', loc: '', spool: '', activity: `A${i % 300}`, rework: i % 17 === 0, until: null,
  }));
  const faDprs = Array.from({ length: 30 }, (_, d) => ({
    id: `DPR-${d}`, confirmed: d % 5 !== 0, date: `2026-02-${String(1 + (d % 28)).padStart(2, '0')}`,
    rows: faRows.slice(d * 100, (d + 1) * 100),
  }));
  const faOpen = Array.from({ length: 400 }, (_, i) => ({ id: `O${i}`, offPath: i % 3 === 0 }));

  const hookupPlat = {
    id: 'WHP-A',
    items: Array.from({ length: 500 }, (_, i) => ({
      no: i + 1, bar: `B${i % 12}`,
      steps: {
        F: { target: 100 + (i % 25), done: i % 2 === 0 ? 100 : null },
        W: { target: 102 + (i % 25), done: i % 3 === 0 ? 102 : null },
        V: { target: 104 + (i % 25), done: i % 4 === 0 ? 104 : null },
        N: { target: 106 + (i % 25), done: null },
        P: { target: 108 + (i % 25), done: null },
        O: { target: 110 + (i % 25), done: null },
      },
    })),
    coats: [],
    links: [],
  };

  const gatePlans = Array.from({ length: 1000 }, (_, i) => ({
    id: `PP-${i}`, route: `R-${i}`, status: i % 10 === 0 ? 'Cancelled' : '',
    steps: [{ who: 'Ops', date: '2026-02-01' }, { who: 'MWS', date: i % 3 === 0 ? '2026-02-02' : null }],
    transit: `2026-02-${String(1 + (i % 27)).padStart(2, '0')} 06:00`,
  }));
  const gateCerts = Array.from({ length: 200 }, (_, i) => ({ id: `COA-${i}`, type: 'MWS CoA', platform: `P${i}`, date: '2026-01-10', scan: i % 2 === 0 }));
  const gateRfis = Array.from({ length: 200 }, (_, i) => ({ platform: `P${i}`, date: '2026-01-15' }));
  const gateInstalls = Array.from({ length: 250 }, (_, i) => ({ platform: `P${i}`, date: i % 2 === 0 ? '2026-02-01' : null, planned: i % 2 === 0 ? null : '2026-03-01', coa: `COA-${i}` }));

  const monSpreadIn = Array.from({ length: 500 }, (_, i) => ({
    key: `CD-${i}`,
    forecasts: [
      { finish: `2026-0${1 + (i % 6)}-${String(10 + (i % 15)).padStart(2, '0')}` },
      { finish: `2026-0${2 + (i % 6)}-${String(12 + (i % 15)).padStart(2, '0')}` },
      { finish: `2026-0${3 + (i % 6)}-${String(14 + (i % 15)).padStart(2, '0')}` },
    ],
  }));
  const dpActs = Array.from({ length: 4000 }, (_, i) => ({
    id: `DP-${i}`, name: `Act ${i}`, finish: 1000 + i * 2 + (i % 3), tf: i % 5, drag: 1,
    preds: i === 0 ? [] : i === 1 ? ['DP-0'] : [`DP-${i - 1}`, `DP-${i - 2}`],
  }));
  const seasonalRows = Array.from({ length: 1000 }, (_, i) => ({
    key: `S-${i}`, required: `2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 27)).padStart(2, '0')}`,
  }));

  const benchPairs = Array.from({ length: 2000 }, (_, i) => ({
    a: { name: `A${i}`, activity: 'Lay', value: 8 + (i % 10), basis: i % 2 === 0 ? 'production h' : 'calendar day' },
    b: { name: `B${i}`, activity: 'Lay', value: 10 + (i % 12), basis: 'calendar day' },
  }));
  const benchFactors = [{ from: 'production h', to: 'calendar day', activity: 'Lay', factor: 1.25, status: 'verified' }];
  const tenderIn = {
    jointM: 12.2, perProdH: 5.5, learn: 1.4, firstN: 3, startEndD: 2, dayRateK: 120, p50: 85,
    lineAverages: [72, 85, 96],
    lines: Array.from({ length: 2000 }, (_, i) => ({ id: `L-${i}`, km: 4 + (i % 25) * 0.5, month: i % 2 === 0 ? 'May' : 'Jun' })),
  };
  const tenderMonths = { May: 15.5, Jun: 16.2 };

  const gResList = Array.from({ length: 20 }, (_, r) => ({
    id: `R${r}`, name: `Crew ${r}`, type: `Dept-${r % 4}`, rate: 80 + r * 5, cap: 8,
  }));
  const gActs = Array.from({ length: 1500 }, (_, i) => ({
    id: `G${i}`, dur: 3 + (i % 12), cal: 'C1', req: { [`R${i % 20}`]: 1 + (i % 3), [`R${(i + 5) % 20}`]: 1 },
  }));
  const gS: Record<string, number> = {};
  const gF: Record<string, number> = {};
  for (let i = 0; i < gActs.length; i++) {
    const s = Math.floor(rnd() * 300);
    gS[gActs[i].id] = s;
    gF[gActs[i].id] = s + gActs[i].dur;
  }
  const gUsage: Record<string, number[]> = Object.fromEntries(
    gResList.map((r) => [r.id, Array.from({ length: 365 }, (_, d) => (d % 7 < 5 ? 2 + (d % 6) : 0))]),
  );
  const gSeries = Array.from({ length: 3650 }, (_, d) => (d % 7 < 5 ? 4 + (d % 8) : 0));
  const gProj = { defaultCal: 'C1', dataDate: 120, calendars: { C1: { hoursPerDay: 8 } }, resources: gResList, activities: gActs };

  const runners: Record<string, {
    size: number;
    unit: string;
    runWasm: () => unknown;
    runJs: () => unknown;
    check: (w: AnyRecord, j: AnyRecord) => boolean;
  }> = {
    'w12-dsv-log': {
      size: 2000, unit: 'rows',
      runWasm: () => {
        const dl = deriveLog(dsvInput, { end: dsvEnd });
        const dc = dayCheck(dsvInput, { end: dsvEnd });
        const bd = breakdowns(dsvDerived, dsvCatOf);
        const ct = charterTable(dsvDerived, { lookup: dsvTypes, rateDay: 110000, shares: dsvShares });
        const cp = charterPeriod(dsvDerived, { onHire: dsvBaseMin + 1440, offHire: dsvEnd - 1440 });
        return { n: dl.length, flagged: dc.flagged.length, bd: bd.length, usd: ct.usd, unpaid: ct.unpaid.usd, claim: ct.claim.usd, out: cp.outsideMin };
      },
      runJs: () => runWithJs(() => {
        const dl = deriveLog(dsvInput, { end: dsvEnd });
        const dc = dayCheck(dsvInput, { end: dsvEnd });
        const bd = breakdowns(dsvDerived, dsvCatOf);
        const ct = charterTable(dsvDerived, { lookup: dsvTypes, rateDay: 110000, shares: dsvShares });
        const cp = charterPeriod(dsvDerived, { onHire: dsvBaseMin + 1440, offHire: dsvEnd - 1440 });
        return { n: dl.length, flagged: dc.flagged.length, bd: bd.length, usd: ct.usd, unpaid: ct.unpaid.usd, claim: ct.claim.usd, out: cp.outsideMin };
      }),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w12-dsv-registers': {
      size: 2000, unit: 'spools',
      runWasm: () => ({
        st: spoolStatus(spools, spoolSteps).size,
        tc: tieInCounts(spools),
        lc: liftCheck(spools, { swl: 120 }),
        ps: punchSummary(punchItems, { dueBy: 5200 }),
      }),
      runJs: () => runWithJs(() => ({
        st: spoolStatus(spools, spoolSteps).size,
        tc: tieInCounts(spools),
        lc: liftCheck(spools, { swl: 120 }),
        ps: punchSummary(punchItems, { dueBy: 5200 }),
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w12-cd-rules': {
      size: 1000, unit: 'ntps',
      runWasm: () => ({
        ch: ntpChain(ntpsChainIn),
        cf: cdFromNtp(ntpSample),
        tt: timeToCd({ start: '2025-01-01', required: '2026-06-01', dataDate: '2026-01-15', forecasts: ttForecasts }),
      }),
      runJs: () => runWithJs(() => ({
        ch: ntpChain(ntpsChainIn),
        cf: cdFromNtp(ntpSample),
        tt: timeToCd({ start: '2025-01-01', required: '2026-06-01', dataDate: '2026-01-15', forecasts: ttForecasts }),
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w12-cd-register': {
      size: 600, unit: 'cds',
      runWasm: () => ({ reg: cdRegister(cdContract), kd: keyDates(cdContract) }),
      runJs: () => runWithJs(() => ({ reg: cdRegister(cdContract), kd: keyDates(cdContract) })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w12-exc-checks': {
      size: 3000, unit: 'items',
      runWasm: () => ({ cs: checkSummary(excRows), sc: submissionCalendar(excPack), la: lookAhead(excPack, 60) }),
      runJs: () => runWithJs(() => ({ cs: checkSummary(excRows), sc: submissionCalendar(excPack), la: lookAhead(excPack, 60) })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w12-field-actuals': {
      size: 3000, unit: 'rows',
      runWasm: () => ({
        act: actualsFromLog(faRows, faPlan, { cutoff: dsvBaseMin + 2500 * 240 }),
        fr: forecastRerun({ finish: '2026-03-01 06:00', dprs: faDprs, buffer: { id: 'BUF1', remainingH: 24 }, open: faOpen }),
        iw: inWindow(faDprs, '2026-02-05', '2026-02-20'),
      }),
      runJs: () => runWithJs(() => ({
        act: actualsFromLog(faRows, faPlan, { cutoff: dsvBaseMin + 2500 * 240 }),
        fr: forecastRerun({ finish: '2026-03-01 06:00', dprs: faDprs, buffer: { id: 'BUF1', remainingH: 24 }, open: faOpen }),
        iw: inWindow(faDprs, '2026-02-05', '2026-02-20'),
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w12-hlv-hookup': {
      size: 3000, unit: 'steps',
      runWasm: () => ({
        c: hookupCounts(hookupPlat),
        d: hookupDelays(hookupPlat, 112),
        p: hookupStepPlan(hookupPlat, 112, 10),
        r: hookupRollup(hookupPlat, { paintBar: 'PAINT', summary: 'ALL' }),
      }),
      runJs: () => runWithJs(() => ({
        c: hookupCounts(hookupPlat),
        d: hookupDelays(hookupPlat, 112),
        p: hookupStepPlan(hookupPlat, 112, 10),
        r: hookupRollup(hookupPlat, { paintBar: 'PAINT', summary: 'ALL' }),
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w12-field-gates': {
      size: 1000, unit: 'plans',
      runWasm: () => ({
        pp: passagePlans(gatePlans, { leadMin: 720 }),
        mc: mwsChain({ certs: gateCerts, rfis: gateRfis, installs: gateInstalls }),
        ho: handover({ platform: 'P1', effective: '2026-02-01', siteMemo: '2026-02-04', qcMemo: null, punch: ['Item 1', 'Item 2'] }),
      }),
      runJs: () => runWithJs(() => ({
        pp: passagePlans(gatePlans, { leadMin: 720 }),
        mc: mwsChain({ certs: gateCerts, rfis: gateRfis, installs: gateInstalls }),
        ho: handover({ platform: 'P1', effective: '2026-02-01', siteMemo: '2026-02-04', qcMemo: null, punch: ['Item 1', 'Item 2'] }),
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w12-cd-monitor': {
      size: 4000, unit: 'acts',
      runWasm: () => ({
        sp: sourceSpread(monSpreadIn),
        dp: drivingPath(dpActs, 'DP-3999').length,
        iv: cdInterfaces({ interfaces: { seasonal: { from: '11-01', to: '02-28' } } }, { driver: 'P6', rows: seasonalRows }),
      }),
      runJs: () => runWithJs(() => ({
        sp: sourceSpread(monSpreadIn),
        dp: drivingPath(dpActs, 'DP-3999').length,
        iv: cdInterfaces({ interfaces: { seasonal: { from: '11-01', to: '02-28' } } }, { driver: 'P6', rows: seasonalRows }),
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w12-rate-feeds': {
      size: 2000, unit: 'runs',
      runWasm: () => {
        const kms = Float64Array.from({ length: 2000 }, (_, i) => 10 + (i % 10));
        const jms = new Float64Array(2000).fill(12.2);
        const rvs = new Float64Array(2000).fill(6);
        const rbc = new Uint8Array(2000).fill(0);
        const us = new Float64Array(2000).fill(0.72);
        const cvs = new Float64Array(2000).fill(104);
        const cbc = new Uint8Array(2000).fill(2);
        const p10s = new Float64Array(2000).fill(80);
        const p90s = new Float64Array(2000).fill(130);
        const hds = new Float64Array(2000).fill(12);
        const w = wasmRateToDurationBatch(kms, jms, rvs, rbc, us, cvs, cbc, p10s, p90s, hds)!;
        let sum = 0;
        for (let i = 0; i < 2000; i++) sum += w[i * 10 + 3];
        const sp = spiderFeed({ joints: w[0], dayRate: 104 });
        const ai = airlFeed({ joints: w[0], dayRate: 104, factor: 1.5, firstN: 3, u: 0.72 });
        const rk = riskFeed({ joints: w[0], p10: 80, p50: 104, p90: 130, rho: 0.5, weather: { on: true, u: 0.72, uFree: 0.85 } });
        return { sum: r3(sum), sp, ai, rk };
      },
      runJs: () => runWithJs(() => {
        let sum = 0, j0 = 0;
        for (let i = 0; i < 2000; i++) {
          const r = rateToDuration({ km: 10 + (i % 10), jointM: 12.2, rate: { value: 6, basis: 'production h' }, u: 0.72, cross: { value: 104, basis: 'calendar day' }, p10: 80, p90: 130, held: { value: 90, days: 12 } });
          if (i === 0) j0 = r.joints;
          sum += r.days;
        }
        const sp = spiderFeed({ joints: j0, dayRate: 104 });
        const ai = airlFeed({ joints: j0, dayRate: 104, factor: 1.5, firstN: 3, u: 0.72 });
        const rk = riskFeed({ joints: j0, p10: 80, p50: 104, p90: 130, rho: 0.5, weather: { on: true, u: 0.72, uFree: 0.85 } });
        return { sum: r3(sum), sp, ai, rk };
      }),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w12-rate-bench': {
      size: 2000, unit: 'lines',
      runWasm: () => ({ bm: rateBenchmark(benchPairs, benchFactors).length, te: tenderEstimate(tenderIn, tenderMonths) }),
      runJs: () => runWithJs(() => ({ bm: rateBenchmark(benchPairs, benchFactors).length, te: tenderEstimate(tenderIn, tenderMonths) })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w12-gantt-resource': {
      size: 1500, unit: 'acts',
      runWasm: () => ({
        dp: ganttDepartments(gProj, gS, gF),
        bk: ganttBucketize(gSeries, 10, 'month', Date.UTC(2025, 0, 1), 'hours'),
        ev: ganttEvaPanel(gProj, { S: gS, F: gF, makespan: 320 }, { bacOf: (a) => a.dur * 500, pctOf: (a) => (a.dur % 10) * 10 }),
        wl: ganttWorkloadPanel(gProj, gUsage, 365, null, 'hours', true),
      }),
      runJs: () => runWithJs(() => ({
        dp: ganttDepartments(gProj, gS, gF),
        bk: ganttBucketize(gSeries, 10, 'month', Date.UTC(2025, 0, 1), 'hours'),
        ev: ganttEvaPanel(gProj, { S: gS, F: gF, makespan: 320 }, { bacOf: (a) => a.dur * 500, pctOf: (a) => (a.dur % 10) * 10 }),
        wl: ganttWorkloadPanel(gProj, gUsage, 365, null, 'hours', true),
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
  };

  const results: SlvBenchResultRow[] = [];
  for (const c of meta.cases) {
    const spec = runners[c.id];
    let wOut: AnyRecord = {};
    let jOut: AnyRecord = {};
    for (let w = 0; w < warmup; w++) wOut = spec.runWasm() as AnyRecord;
    const wSamples: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = now();
      wOut = spec.runWasm() as AnyRecord;
      wSamples.push(Math.max(0, now() - t0));
    }
    const tJs0 = now();
    jOut = spec.runJs() as AnyRecord;
    const jsMs = Math.max(0.001, now() - tJs0);
    const stats = makeStats(wSamples);
    const speedup = stats.medianMs > 0 ? r3(jsMs / stats.medianMs) : 1;
    const parityOk = spec.check(wOut, jOut);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const throughput = sec > 0 ? r3(spec.size / sec) : 0;
    results.push({
      id: c.id, suiteId: 'analysis-w12', label: c.label, fixture: c.fixture, size: spec.size, sizeUnit: spec.unit,
      warmup, runs, stats, throughput, throughputUnit: `${spec.unit}/s`, budgetMs: c.budgetMs,
      parityOk, parityLabel: parityOk ? `EXACT · ${speedup}x` : 'MISMATCH',
      digest: { wasmMs: stats.medianMs, jsMs: r3(jsMs), speedup, parityOk },
    });
  }
  return results;
}

export async function runAnalysisW13Suite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const now = opts.now || defaultNow;
  const warmup = Math.max(0, opts.warmup ?? 1);
  const runs = Math.max(1, opts.runs ?? 3);
  const meta = SLV_SUITE_META['analysis-w13'];

  if (!engineApi.enabled()) {
    return meta.cases.map((c) => ({
      id: c.id, suiteId: 'analysis-w13', label: c.label, fixture: c.fixture, size: c.n || 0, sizeUnit: 'ops',
      warmup, runs, stats: makeStats([0]), throughput: 0, throughputUnit: 'ops/s',
      budgetMs: c.budgetMs, parityOk: null, parityLabel: 'WASM disabled', wasmUnavailable: true, digest: null,
    }));
  }

  const runWithJs = <T>(fn: () => T): T => {
    const prev = (engineApi as AnyRecord).flag;
    (engineApi as AnyRecord).flag = false;
    try { return fn(); } finally { (engineApi as AnyRecord).flag = prev; }
  };

  // 1. stdCore
  const coreCodes = ['OP.LAY.MAIN', 'WX.SWELL.HIGH', 'SBO.WAIT.PTW', 'SBC.CREW.CHG', 'BD.CRANE.HYD', 'MD.MOB.PORT'];
  const coreLog = Array.from({ length: 3000 }, (_, i) => ({
    stream: i % 2 === 0 ? 'main' : 'diving',
    from: `${String((6 + (i % 12)) % 24).padStart(2, '0')}:00`,
    to: `${String((7 + (i % 12)) % 24).padStart(2, '0')}:00`,
    code: coreCodes[i % coreCodes.length],
  }));
  const coreDays = Array.from({ length: 500 }, (_, i) => ({ no: `D${i}`, a: (i % 7) + 1, b: (i % 5) + 2, c: (i % 3) }));

  // 2. rulesApply
  const raCds = Array.from({ length: 20 }, (_, i) => ({
    key: `CD-${i + 1}`,
    required: `2026-${String((i % 12) + 1).padStart(2, '0')}-20`,
    stated: `2026-${String((i % 12) + 1).padStart(2, '0')}-${String(15 + (i % 8)).padStart(2, '0')}`,
    forecast: `2026-${String((i % 12) + 1).padStart(2, '0')}-${String(10 + (i % 14)).padStart(2, '0')}`,
  }));
  const raRules = [
    { id: 'CHK-1', section: 'chk', label: 'Stated', value: 2, unit: 'd', range: null, clause: 'C1', kind: 'cd-stated' },
    { id: 'CHK-2', section: 'chk', label: 'Float', value: 5, unit: 'd', range: null, clause: 'C2', kind: 'cd-float' },
  ];
  const raLdLines = Array.from({ length: 500 }, (_, i) => ({ key: `K${i}`, days: (i % 15) - 3 }));
  const raRate = { id: 'LD-1', section: 'cd', label: 'Rate', value: 5000, unit: 'USD/d', range: null, clause: 'C3' };
  const raCap = { id: 'LD-2', section: 'cd', label: 'Cap', value: 1_000_000, unit: 'USD', range: null, clause: 'C4' };

  // 3. rulesStd
  const rsSections = ['cd', 'adj', 'kd', 'sub', 'chk', 'eng', 'risk', 'rpt'] as const;
  const rsRules = Array.from({ length: 3000 }, (_, i) => ({
    id: `RL-${String(i % 900).padStart(3, '0')}`,
    section: rsSections[i % 8],
    label: `Rule ${i}`,
    value: i % 15 === 0 ? 999 : (i % 50),
    unit: 'd',
    range: [0, 100] as [number, number],
    clause: i % 7 === 0 ? '' : `CL-${i}`,
    draft: i % 11 === 0 ? 'pending' : undefined,
  }));
  const rsAdjRule = [{ id: 'ADJ-01', section: 'adj', label: 'km', value: 1, unit: 'd', range: null, clause: 'C1', round: 'up' as const }];

  // 4. p6EditOps
  const peN = 1500;
  const peActs = Array.from({ length: peN }, (_, i) => ({
    id: `A${i}`,
    dur: 5 + (i % 10),
    preds: i === 0 ? [] : [{ id: `A${i - 1}`, type: 'FS', lag: i % 3 }, ...(i > 5 ? [{ id: `A${i - 5}`, type: 'FS', lag: 0 }] : [])],
    req: { R1: (i % 3) + 1 },
  }));
  const peES: Record<string, number> = {};
  const peEF: Record<string, number> = {};
  const peTF: Record<string, number> = {};
  for (let i = 0; i < peN; i++) { peES[`A${i}`] = i * 5; peEF[`A${i}`] = i * 5 + 5; peTF[`A${i}`] = i % 4; }
  const peProj = { activities: peActs };

  // 5. xlgBook
  const bkBefore = Array.from({ length: 3000 }, (_, i) => ({
    id: `B${i}`, label: `Bar ${i % 200}`, vessel: `V${i % 8}`, start: i * 3, end: i * 3 + 5,
  }));
  const bkAfter = bkBefore.map((b, i) => ({ ...b, start: b.start + (i % 3 === 0 ? 2 : 0), end: b.end + (i % 4 === 0 ? 1 : 0) }));

  // 6. ganttLayers
  const glCal = makeCalendar('c5', '5d', [1, 1, 1, 1, 1, 0, 0], 0, 3000);
  const glActs = Array.from({ length: 2000 }, (_, i) => ({
    id: `G${i}`, cal: 'c5', dur: 4, preds: i > 0 ? [{ id: `G${i - 1}`, type: i % 4 === 0 ? 'SS' : 'FS', lag: i % 3 }] : [],
    req: { R1: 2 },
  }));
  const glES: Record<string, number> = {};
  const glEF: Record<string, number> = {};
  const glTF: Record<string, number> = {};
  for (let i = 0; i < 2000; i++) { glES[`G${i}`] = i; glEF[`G${i}`] = i + 4; glTF[`G${i}`] = i % 5; }
  const glProj = { defaultCal: 'c5', calendars: { c5: glCal }, activities: glActs, resources: [{ id: 'R1', cap: 3 }] };
  const glRes = {
    S: glES, F: glEF,
    events: Array.from({ length: 120 }, (_, i) => ({ id: `G${i * 10 + 5}`, start: i * 10 + 6, precStart: i * 10 + 2, delayed: 4 })),
    usage: { R1: Array.from({ length: 2100 }, () => 2) },
  };

  // 7. ganttTimescale
  const tsDay0 = Date.UTC(2025, 0, 1);

  // 8. registerMap
  const rmActs = Array.from({ length: 200 }, (_, i) => ({ id: `ACT-${i}`, name: `Activity ${i}` }));
  const rmRows: unknown[][] = [['Risk ID', 'Title', 'Probability', 'Min', 'Most Likely', 'Max', 'Affected Activities']];
  for (let i = 0; i < 2000; i++) {
    rmRows.push([`R-${i}`, `Risk Event ${i}`, (i % 9) * 0.1, 2, 5, 10, `ACT-${i % 200}`]);
  }
  const rmSheets = [{ name: 'Risks', rows: rmRows }];

  // 9. progressModel
  const pmActs = Array.from({ length: 3000 }, (_, i) => ({
    id: `P${i}`, dur: 10 + (i % 10), status: i % 3 === 0 ? 'Complete' : i % 3 === 1 ? 'Active' : 'NotStart',
    remain: i % 3 === 1 ? 4 : undefined, pctComplete: i % 3 === 1 ? 60 : 0, budgetedUnits: 100, actualUnits: 45,
  }));
  const pmPatches = Array.from({ length: 3000 }, (_, i) => ({ pct: (i * 7) % 105, actualCost: i * 12.5 }));

  // 10. p6Progress
  const p6pActs = Array.from({ length: 3000 }, (_, i) => ({
    id: `PP${i}`, dur: 10, es: i % 100, ef: (i % 100) + 10, status: i % 4 === 0 ? 'Complete' : 'NotStart',
    pctComplete: (i * 10) % 100, asg: [{ rsrc: 'R1', budgeted: 20, actual: 8, remaining: 12, overtimeFactor: 1.2 }],
  }));
  const p6pProj = { dataDate: 20, activities: p6pActs, resources: [{ id: 'R1', rate: 120 }], roles: [] };

  // 11. p6Dates
  const p6dRows: Record<string, Array<number | null>> = {};
  const p6dMs: number[] = [];
  const p6dEng: Array<{ ms: number; minute: boolean }> = [];
  const p6dFin: boolean[] = [];
  const p6dBase = Date.UTC(2025, 0, 1);
  for (let i = 0; i < 4000; i++) {
    p6dRows[`D${i}`] = [i * 60, i * 60 + 480, i * 60, i * 60 + 480, null, i % 5 === 0 ? i * 60 + 500 : null, null, null, null, null];
    p6dMs.push(p6dBase + i * 86_400_000);
    p6dEng.push({ ms: p6dBase + (i - (i % 3)) * 86_400_000, minute: i % 2 === 0 });
    p6dFin.push(i % 2 === 1);
  }
  const p6dProj = { p6Exact: { v: 1 as const, day0: '2025-01-01', rows: p6dRows } };

  // 12. stdPlv
  const plvShifts = Array.from({ length: 1000 }, (_, i) => ({
    shift: i % 2 === 0 ? '06-18' : '18-06', joints: 25 + (i % 15), fjc: 25, ndt: 25, accepted: 24, repairs: i % 3,
  }));
  const plvVers = Array.from({ length: 1000 }, (_, i) => ({ line: `L${i}`, size: '16"', joints: 500 + (i % 200) }));
  const plvLaid = Object.fromEntries(plvVers.map((v, i) => [v.line, { joints: 250 + (i % 100), repairs: i % 5, layMin: 1440 * 5 }]));
  const plvOps = Array.from({ length: 1000 }, (_, i) => ({
    type: i % 2 === 0 ? 'A&R' : 'crossing', id: `O${i}`, abandon: '2026-05-01 06:00', recover: '2026-05-01 18:30',
  }));

  // 13. stdHlv
  const hlvLifts = Array.from({ length: 1500 }, (_, i) => ({
    id: `L${i}`, item: `Topside ${i}`, dry: 350 + (i % 200), rig: 35, daf: 1.12, cont: 8, hook: 'Main',
    radius: 28, cap: 650, status: i % 3 === 0 ? 'set' : 'ready', set: i % 3 === 0 ? '2026-06-01 10:00' : null, coa: i % 5 === 0 ? null : `COA-${i}`,
  }));
  const hlvPiles = Array.from({ length: 1000 }, (_, i) => ({
    id: `P${i}`, steps: { upend: 'C', stab: 'C', drive: i % 2 === 0 ? 'C' : 'P', restrike: 'L', grip: 'L', grout: 'L' }, refusal: i % 25 === 0,
  }));
  const hlvHu = Array.from({ length: 1000 }, (_, i) => ({
    platform: `PL${i}`, items: 20, fitup: 20, weld: 18, visual: 16, ndt: 14, paint: 10, other: [4, 10] as [number, number], target: '2026-07-01',
  }));
  const hlvFc = Array.from({ length: 2000 }, (_, i) => ({
    at: `2026-06-${String((i % 28) + 1).padStart(2, '0')} ${String((i * 3) % 24).padStart(2, '0')}:00`,
    hs: 1.2 + (i % 10) * 0.25, wind: 10 + (i % 15), curr: 0.5 + (i % 5) * 0.2,
  }));

  // 14. stdDsv
  const dsvDives = Array.from({ length: 1500 }, (_, i) => ({
    no: i + 1, diver: `D${i % 20}`, standby: `D${(i + 1) % 20}`, ls: '07:00', rb: '07:15', lb: '08:45', rs: '09:05',
    depth: 35 + (i % 20), table: i % 2 === 0 ? 'SurD-O2' : 'in-water',
  }));
  const dsvSpools = Array.from({ length: 1500 }, (_, i) => ({
    sl: `SL${i}`, new: 4, installed: 2, removal: 2, removed: 1, cls: i % 2 === 0 ? '900#' : '1500#',
    gasket: i % 2 === 0 ? 'R70' : 'R71', weight: 12.5 + (i % 5), pct: (i * 10) % 100, punch: i % 3,
  }));
  const dsvSimDives = Array.from({ length: 200 }, (_, i) => ({ no: i, zone: `Z${i % 5}`, from: i * 10, to: i * 10 + 30 }));
  const dsvSimOthers = Array.from({ length: 200 }, (_, i) => ({ unit: `U${i % 4}`, zone: `Z${i % 5}`, from: i * 10 + 5, to: i * 10 + 25 }));
  const dsvSimRules = Array.from({ length: 5 }, (_, i) => ({ zone: `Z${i}`, excludes: ['U0', 'U2'], rule: `SIM-${i}` }));

  const runners: Record<string, {
    size: number; unit: string;
    runWasm: () => unknown; runJs: () => unknown;
    check: (w: AnyRecord, j: AnyRecord) => boolean;
  }> = {
    'w13-std-core': {
      size: 3000, unit: 'rows',
      runWasm: () => ({
        cr: stdCoreClassRollup(coreLog),
        op: stdCoreOpMinutes(coreLog, 'OP.LAY'),
        dc: stdCoreDayCheck(coreLog),
        lg: stdCoreLedger({ opening: 500, received: 100, transferred: 20, used: 45, last7: [40, 42, 44, 45, 43, 46, 45] }),
        td: stdCoreToDate(coreDays, ['a', 'b', 'c']).length,
      }),
      runJs: () => runWithJs(() => ({
        cr: stdCoreClassRollup(coreLog),
        op: stdCoreOpMinutes(coreLog, 'OP.LAY'),
        dc: stdCoreDayCheck(coreLog),
        lg: stdCoreLedger({ opening: 500, received: 100, transferred: 20, used: 45, last7: [40, 42, 44, 45, 43, 46, 45] }),
        td: stdCoreToDate(coreDays, ['a', 'b', 'c']).length,
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w13-rules-apply': {
      size: 5000, unit: 'iters',
      runWasm: () => ({
        rr: rulesApplyRiskRun({ cds: raCds, dataDate: '2026-01-01', iterations: 5000, seed: 42, spread: { min: -10, max: 25 } }),
        ld: rulesApplyLdTotal({ lines: raLdLines, rate: raRate, cap: raCap }),
        ev: rulesApplyEvalChecks(raRules, { cds: raCds, dataDate: '2026-01-01' }),
      }),
      runJs: () => runWithJs(() => ({
        rr: rulesApplyRiskRun({ cds: raCds, dataDate: '2026-01-01', iterations: 5000, seed: 42, spread: { min: -10, max: 25 } }),
        ld: rulesApplyLdTotal({ lines: raLdLines, rate: raRate, cap: raCap }),
        ev: rulesApplyEvalChecks(raRules, { cds: raCds, dataDate: '2026-01-01' }),
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w13-rules-std': {
      size: 3000, unit: 'rules',
      runWasm: () => ({
        sc: rulesStdSectionCounts(rsRules),
        vl: (() => { const v = rulesStdValidate(rsRules); return { confirmed: v.confirmed, draft: v.draft, out: v.out, blocked: v.blocked }; })(),
        km: rulesStdKmQty(rsAdjRule, 14.3),
      }),
      runJs: () => runWithJs(() => ({
        sc: rulesStdSectionCounts(rsRules),
        vl: (() => { const v = rulesStdValidate(rsRules); return { confirmed: v.confirmed, draft: v.draft, out: v.out, blocked: v.blocked }; })(),
        km: rulesStdKmQty(rsAdjRule, 14.3),
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w13-p6-edit-ops': {
      size: peN, unit: 'acts',
      runWasm: () => ({
        cp: p6EditCriticalPath(peProj, `A${peN - 1}`, 'both', { cpm: { ES: peES, EF: peEF, TF: peTF }, maxPaths: 2 }).ids.length,
        ds: p6EditPreviewDissolve(peProj, 'A50', { retainLag: true }).bridgedLinks,
      }),
      runJs: () => runWithJs(() => ({
        cp: p6EditCriticalPath(peProj, `A${peN - 1}`, 'both', { cpm: { ES: peES, EF: peEF, TF: peTF }, maxPaths: 2 }).ids.length,
        ds: p6EditPreviewDissolve(peProj, 'A50', { retainLag: true }).bridgedLinks,
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w13-xlg-book': {
      size: 3000, unit: 'bars',
      runWasm: () => ({
        rp: (() => { const r = xlgBookRipplePreview({ before: bkBefore, after: bkAfter }); return { count: r.count, vessels: r.vessels }; })(),
        rc: xlgBookRevisionCompare({ base: { bars: bkBefore, ntp: [] }, compare: { bars: bkAfter, ntp: [] } }).counts,
      }),
      runJs: () => runWithJs(() => ({
        rp: (() => { const r = xlgBookRipplePreview({ before: bkBefore, after: bkAfter }); return { count: r.count, vessels: r.vessels }; })(),
        rc: xlgBookRevisionCompare({ base: { bars: bkBefore, ntp: [] }, compare: { bars: bkAfter, ntp: [] } }).counts,
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w13-gantt-layers': {
      size: 2000, unit: 'acts',
      runWasm: () => ({
        ff: Object.values(ganttFreeFloats(glProj, { ES: glES, EF: glEF, TF: glTF })).reduce((s: number, v: any) => s + v, 0),
        sg: ganttSplitGaps(glCal, 0, 1000, 24).length,
        rd: ganttResourceDeps(glProj, glRes),
      }),
      runJs: () => runWithJs(() => ({
        ff: Object.values(ganttFreeFloats(glProj, { ES: glES, EF: glEF, TF: glTF })).reduce((s: number, v: any) => s + v, 0),
        sg: ganttSplitGaps(glCal, 0, 1000, 24).length,
        rd: ganttResourceDeps(glProj, glRes),
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w13-gantt-timescale': {
      size: 5000, unit: 'days',
      runWasm: () => ({
        nw: ganttNonWorkBands(glCal, 5000, 8).length,
        pm: ganttProjectMonth(tsDay0, 420),
        al: ganttAlignDay(tsDay0, 123, 'month', true),
      }),
      runJs: () => runWithJs(() => ({
        nw: ganttNonWorkBands(glCal, 5000, 8).length,
        pm: ganttProjectMonth(tsDay0, 420),
        al: ganttAlignDay(tsDay0, 123, 'month', true),
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w13-register-map': {
      size: 2000, unit: 'rows',
      runWasm: () => { const r = riskMapRegister(rmSheets, { activities: rmActs }); return r.ok ? { scale: r.scale, n: r.rows.length, p0: r.rows[0].prob } : r; },
      runJs: () => runWithJs(() => { const r = riskMapRegister(rmSheets, { activities: rmActs }); return r.ok ? { scale: r.scale, n: r.rows.length, p0: r.rows[0].prob } : r; }),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w13-progress-model': {
      size: 3000, unit: 'acts',
      runWasm: () => {
        const eff = pmEffectiveBatch(pmActs);
        const app = pmApplyBatch(pmActs, pmPatches, 30);
        return { pSum: eff.pct.reduce((a, b) => a + b, 0), cCount: app.filter((x) => x.status === 'Complete').length };
      },
      runJs: () => runWithJs(() => {
        const eff = pmEffectiveBatch(pmActs);
        const app = pmApplyBatch(pmActs, pmPatches, 30);
        return { pSum: eff.pct.reduce((a, b) => a + b, 0), cCount: app.filter((x) => x.status === 'Complete').length };
      }),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w13-p6-progress': {
      size: 3000, unit: 'acts',
      runWasm: () => ({
        pl: p6ProgressLinePoints(p6pActs, null, 25).length,
        sp: p6SpotlightActivities(p6pProj, null, { startDay: 10, endDay: 30 }).ids.length,
        pu: p6PreviewUpdateProgress(p6pProj, { newDataDate: 25 }).changes.length,
        rc: p6RecalcAsgCosts(p6pProj).count,
      }),
      runJs: () => runWithJs(() => ({
        pl: p6ProgressLinePoints(p6pActs, null, 25).length,
        sp: p6SpotlightActivities(p6pProj, null, { startDay: 10, endDay: 30 }).ids.length,
        pu: p6PreviewUpdateProgress(p6pProj, { newDataDate: 25 }).changes.length,
        rc: p6RecalcAsgCosts(p6pProj).count,
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w13-p6-dates': {
      size: 4000, unit: 'acts',
      runWasm: () => ({
        fin: p6ProjectFinish(p6dProj),
        days: p6DayBatch(p6dMs, p6dFin).length,
        deltas: p6DeltaBatch(p6dMs, p6dEng, p6dFin).filter((d) => d.differs).length,
      }),
      runJs: () => runWithJs(() => ({
        fin: p6ProjectFinish(p6dProj),
        days: p6DayBatch(p6dMs, p6dFin).length,
        deltas: p6DeltaBatch(p6dMs, p6dEng, p6dFin).filter((d) => d.differs).length,
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w13-std-plv': {
      size: 2000, unit: 'rows',
      runWasm: () => ({
        pr: plvProduction({ line: 'L1', laidBefore: 200, shifts: plvShifts }).day,
        lq: plvLineQuantity(plvVers, plvLaid).total,
        bd: plvBalanceDays(500, 62.5, '2026-05-01 06:00'),
        so: plvSpecialOps(plvOps).filter((o) => o.hours != null).length,
      }),
      runJs: () => runWithJs(() => ({
        pr: plvProduction({ line: 'L1', laidBefore: 200, shifts: plvShifts }).day,
        lq: plvLineQuantity(plvVers, plvLaid).total,
        bd: plvBalanceDays(500, 62.5, '2026-05-01 06:00'),
        so: plvSpecialOps(plvOps).filter((o) => o.hours != null).length,
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w13-std-hlv': {
      size: 2000, unit: 'rows',
      runWasm: () => ({
        lr: hlvStdLiftRegister(hlvLifts, { from: '2026-06-01 06:00', to: '2026-06-02 06:00' }).today,
        pr: hlvPileRegister(hlvPiles).driven,
        hu: hlvStdHookup(hlvHu).length,
        wb: hlvWeightedWbs([{ id: 'P1', jacket: ['positioning', 'launch'], piles: 6, topside: 0.04 }]).pct,
        lw: hlvLimitWindows(hlvFc, { hs: 2.0, wind: 20, curr: 1.0 }).length,
        df: hlvDowntimeFlags(coreLog.slice(0, 500)),
      }),
      runJs: () => runWithJs(() => ({
        lr: hlvStdLiftRegister(hlvLifts, { from: '2026-06-01 06:00', to: '2026-06-02 06:00' }).today,
        pr: hlvPileRegister(hlvPiles).driven,
        hu: hlvStdHookup(hlvHu).length,
        wb: hlvWeightedWbs([{ id: 'P1', jacket: ['positioning', 'launch'], piles: 6, topside: 0.04 }]).pct,
        lw: hlvLimitWindows(hlvFc, { hs: 2.0, wind: 20, curr: 1.0 }).length,
        df: hlvDowntimeFlags(coreLog.slice(0, 500)),
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w13-std-dsv': {
      size: 2000, unit: 'rows',
      runWasm: () => ({
        dl: dsvStdDiveLog(dsvDives).totals,
        sp: dsvSpoolProgress(dsvSpools).total,
        sc: dsvSimopsConflicts(dsvSimDives, dsvSimOthers, dsvSimRules).length,
      }),
      runJs: () => runWithJs(() => ({
        dl: dsvStdDiveLog(dsvDives).totals,
        sp: dsvSpoolProgress(dsvSpools).total,
        sc: dsvSimopsConflicts(dsvSimDives, dsvSimOthers, dsvSimRules).length,
      })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
  };

  const results: SlvBenchResultRow[] = [];
  for (const c of meta.cases) {
    const spec = runners[c.id];
    let wOut: AnyRecord = {};
    let jOut: AnyRecord = {};
    for (let w = 0; w < warmup; w++) wOut = spec.runWasm() as AnyRecord;
    const wSamples: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = now();
      wOut = spec.runWasm() as AnyRecord;
      wSamples.push(Math.max(0, now() - t0));
    }
    const tJs0 = now();
    jOut = spec.runJs() as AnyRecord;
    const jsMs = Math.max(0.001, now() - tJs0);
    const stats = makeStats(wSamples);
    const speedup = stats.medianMs > 0 ? r3(jsMs / stats.medianMs) : 1;
    const parityOk = spec.check(wOut, jOut);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const throughput = sec > 0 ? r3(spec.size / sec) : 0;
    results.push({
      id: c.id, suiteId: 'analysis-w13', label: c.label, fixture: c.fixture, size: spec.size, sizeUnit: spec.unit,
      warmup, runs, stats, throughput, throughputUnit: `${spec.unit}/s`, budgetMs: c.budgetMs,
      parityOk, parityLabel: parityOk ? `EXACT · ${speedup}x` : 'MISMATCH',
      digest: { wasmMs: stats.medianMs, jsMs: r3(jsMs), speedup, parityOk },
    });
  }
  return results;
}

export async function runAnalysisW14Suite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const now = opts.now || defaultNow;
  const warmup = Math.max(0, opts.warmup ?? 1);
  const runs = Math.max(1, opts.runs ?? 3);
  const meta = SLV_SUITE_META['analysis-w14'];

  if (!engineApi.enabled()) {
    return meta.cases.map((c) => ({
      id: c.id, suiteId: 'analysis-w14', label: c.label, fixture: c.fixture, size: c.n || 0, sizeUnit: 'ops',
      warmup, runs, stats: makeStats([]), throughput: 0, throughputUnit: 'ops/s', budgetMs: c.budgetMs,
      parityOk: false, parityLabel: 'WASM_DISABLED', digest: { skipped: true },
    }));
  }

  const runWithJs = <T,>(fn: () => T): T => {
    const door = engineApi as AnyRecord;
    const prev = door.flag;
    door.flag = false;
    try { return fn(); } finally { door.flag = prev; }
  };

  // 1. timecost/accel
  const acOpts: Record<string, any[]> = {};
  const acCuts: Record<string, number> = {};
  const acCands: any[] = [];
  const acPicks: Record<string, { on: boolean; cut: string }> = {};
  for (let i = 0; i < 2000; i++) {
    const id = `A${i}`;
    acOpts[id] = [
      { cap: 3, mode: 'LINEAR', slope: 500 + (i % 7) * 50, total: 0, measure: 'OT' },
      { cap: 4, mode: 'STEP', slope: 0, total: 3500, measure: 'Shift' },
    ];
    acCuts[id] = 1 + (i % 6);
    acCands.push({ id, name: id, rem: 12, cap: 7 });
    acPicks[id] = { on: true, cut: String(1 + (i % 7)) };
  }

  // 2. quality/cleanse
  const clCal = makeCalendar('5d', '5d', [true, true, true, true, true, false, false], 0, 800);
  const clActs = Array.from({ length: 160 }, (_, i) => ({
    id: `C${String(i).padStart(3, '0')}`,
    name: `Task ${i}`,
    wbs: `W${i % 8}`,
    dur: 4 + (i % 5),
    cal: '5d',
    preds: i === 0 || i % 11 === 0 ? [] : [{ id: `C${String(i - 1).padStart(3, '0')}`, type: 'FS', lag: 0 }],
    req: {},
  }));
  const clProj = { name: 'Cleanse', horizon: 800, defaultCal: '5d', calendars: { '5d': clCal }, resources: [], activities: clActs };
  const clCpm = solveCPM(clProj);

  // 3. reports/portfolio
  const pfFindings = Array.from({ length: 1200 }, (_, i) => ({
    id: i % 5 === 0 ? 'dcma-missing-logic' : i % 5 === 1 ? 'dcma-high-float' : i % 5 === 2 ? 'dcma-long-duration' : 'dcma-unassigned-work',
    title: `Check ${i}`,
    status: i % 7 === 0 ? 'fail' : i % 3 === 0 ? 'warn' : 'pass',
    message: 'm',
    ids: [`A${i}`],
  }));
  const pfRisks = Array.from({ length: 3000 }, (_, i) => ({
    status: i % 9 === 0 ? 'closed' : 'open',
    prob: (i % 5) + 1,
    impact: ((i * 3) % 5) + 1,
  }));

  // 4. value/handoverDelay
  const hdEvents = Array.from({ length: 400 }, (_, i) => ({
    id: `EV${i}`,
    title: `Event ${i}`,
    date: '2026-03-01',
    tag: i % 3 === 0 ? 'employer' : i % 3 === 1 ? 'neutral' : 'contractor',
    concurrent: i % 6 === 0,
    impactWd: 1 + (i % 4),
  }));
  const hdEval = { finishWd: 420, targetWd: 300, projections: { contractor: { ldExposure: 600000 } } };
  const hdDist = { baselineWd: 300, targetWd: 300 };
  const hdSpec = { ldPerDay: 5000, ldCap: 500000, dailyIndirectCost: 2500 };

  // 5. reports/simpleBrief
  const sbActs = Array.from({ length: 1200 }, (_, i) => ({
    id: `S${i}`, name: `Act ${i}`, wbs: `W${i % 6}`, dur: 5 + (i % 10),
    pct: (i * 13) % 101, cost: 1000 + (i % 10) * 250, blStart: i % 100, blFinish: (i % 100) + 10,
  }));
  const sbS: Record<string, number> = {}, sbF: Record<string, number> = {}, sbTF: Record<string, number> = {};
  for (let i = 0; i < sbActs.length; i++) { sbS[sbActs[i].id] = i % 100; sbF[sbActs[i].id] = (i % 100) + 12; sbTF[sbActs[i].id] = i % 5 === 0 ? 0 : 4; }
  const sbProj = { name: 'SB', dataDate: 45, activities: sbActs };
  const sbCpm = { ok: true, makespan: 140, makespanWd: 120, S: sbS, F: sbF, TF: sbTF, overloads: [] };

  // 6. forensics/monthly
  const mCal = makeCalendar('5d', '5d', [true, true, true, true, true, false, false], 0, 400);
  const mBaseActs = Array.from({ length: 120 }, (_, i) => ({
    id: `M${i}`, name: `M ${i}`, dur: 6, cal: '5d', preds: i > 0 ? [{ id: `M${i - 1}`, type: 'FS', lag: 0 }] : [], req: {},
  }));
  const mCurActs = mBaseActs.map((a, i) => ({ ...a, status: i < 20 ? 'Complete' : i < 40 ? 'Active' : 'NotStart', actStart: i < 40 ? i : undefined, actFinish: i < 20 ? i + 5 : undefined, remain: i >= 20 && i < 40 ? 3 : undefined }));
  const mBase = { label: 'BL', startDate: '2026-01-05', project: { horizon: 400, defaultCal: '5d', dataDate: 0, calendars: { '5d': mCal }, resources: [], activities: mBaseActs } };
  const mCur = { label: 'U1', startDate: '2026-01-05', project: { horizon: 400, defaultCal: '5d', dataDate: 30, calendars: { '5d': mCal }, resources: [], activities: mCurActs } };

  // 7. forensics/diff
  const dActsA = Array.from({ length: 1200 }, (_, i) => ({ id: i < 600 ? `X${i}` : `OLD${i}`, name: `Task ${i}`, wbs: `W${i % 10}`, dur: 5 }));
  const dActsB = Array.from({ length: 1200 }, (_, i) => ({ id: i < 600 ? `X${i}` : `NEW${i}`, name: `Task ${i}`, wbs: `W${i % 10}`, dur: 5 }));
  const dRevA = { project: { activities: dActsA } }, dRevB = { project: { activities: dActsB } };

  // 8. quality/ribbon
  const rbRes = ['pass', 'warn', 'fail', 'n/c', 'empty'];
  const rbCells = Array.from({ length: 4000 }, (_, i) => ({ result: rbRes[i % 5], num: i % 17, ids: [] }));
  const rbRows = Array.from({ length: 1000 }, (_, i) => ({ def: { code: `M${i}` }, total: rbCells[i], cells: [rbCells[i]] }));

  // 9. forensics/eot
  const eotCal = { week: [true, true, true, true, true, false, false], off: ['2026-01-01', '2026-05-01'], on: [] };
  const eotReg = {
    calendar: eotCal,
    milestones: Array.from({ length: 40 }, (_, m) => ({
      id: `MS${m}`, name: `MS ${m}`, contract: '2026-01-05',
      claims: Array.from({ length: 50 }, (_, c) => ({
        ev: `E${m}_${c}`, claimed: 5 + (c % 10), awarded: c % 4 === 0 ? null : 2 + (c % 5),
        noticeDays: c % 7 === 0 ? 35 : 10, limitDays: 28, status: c % 11 === 0 ? 'non-compliant' : undefined,
      })),
    })),
  };

  // 10. forensics/halfStep
  const hsA = { label: 'BL', startDate: '2026-01-05', project: { horizon: 400, defaultCal: '5d', dataDate: 0, calendars: { '5d': mCal }, resources: [], activities: mBaseActs } };
  const hsB = { label: 'U1', startDate: '2026-01-05', project: { horizon: 400, defaultCal: '5d', dataDate: 30, calendars: { '5d': mCal }, resources: [], activities: mCurActs.map((a, i) => (i % 7 === 0 ? { ...a, dur: a.dur + 2 } : a)) } };

  // 11. parity/certify
  const linearCal = { idx: (ms: number) => ms / 3600000, snapBack: (ms: number) => ms };
  const certN = 1200;
  const certTasks = Array.from({ length: certN }, (_, i) => ({
    type: 'task', status: 'NotStart', cal: 'c1', dur: 10, cstr: [],
    p6: { ES: (i * 10 + (i === 0 ? 5 : 0)) * 3600000, EF: (i * 10 + 10) * 3600000, LS: (i * 10) * 3600000, LF: (i * 10 + 10) * 3600000 },
  }));
  const certLinks = Array.from({ length: certN - 1 }, (_, i) => ({
    from: i, to: i + 1, type: 'FS' as const, lag: 0,
    aref: (i * 10 + 10) * 3600000, arls: (i * 10 + (i === certN - 2 ? 8 : 10)) * 3600000,
  }));
  const certNet = { tasks: certTasks, links: certLinks, cals: { c1: linearCal }, dataDate: 0, options: { progress: 'Retained logic' }, info: { scdEnd: certN * 10 * 3600000 } };

  // 12. risk/hourKernel
  const hkN = 1500;
  const hkCal = {
    isLinear24h: true, unitMs: 3600000,
    idx: (ms: number) => ms / 3600000, snapStart: (ms: number) => ms, snapFinish: (ms: number) => ms,
    startAt: (u: number) => u * 3600000, add: (ms: number, d: number) => ms + d * 3600000,
  };
  const hkTasks = Array.from({ length: hkN }, (_, i) => ({ type: 'task', status: 'NotStart', cal: 'c24', dur: 8 + (i % 5), cstr: [] }));
  const hkPred = Array.from({ length: hkN }, (_, i) => (i === 0 ? [] : [{ from: i - 1, to: i, type: 'FS', lag: 0 }]));
  const hkNet = { tasks: hkTasks, cals: { c24: hkCal }, dataDate: 0, options: {}, _prep: { order: Array.from({ length: hkN }, (_, i) => i), pred: hkPred } };
  const hkKernel = hourKernelFor(hkNet)!;

  // 13. gantt/interrupt
  const intrCal = makeCalendar('5d', '5d', [true, true, true, true, true, false, false], 0, 200);
  const intrProj = { defaultCal: '5d', calendars: { '5d': intrCal }, activities: [] as any[] };
  const intrAct = { id: 'I1', dur: 20, cal: '5d', intr: { workDur: 20, stages: [{ pct: 30, lag: 2 }, { pct: 40, lag: 3 }, { pct: 30, lag: 0 }] } };
  const intrDd = { kind: 'cpm', S: { I1: 5 } };
  const intrE = { addWork: (_c: any, s: number, d: number) => s + d, snapWork: (_c: any, s: number) => s, snapStart: (_c: any, s: number) => s, advanceWork: (_c: any, f: number, lag: number) => f + lag };

  // 14. progress/status
  const stActs = Array.from({ length: 200 }, (_, i) => ({
    id: `P${i}`, name: `P${i}`, dur: 5, cal: '5d',
    preds: i > 0 ? [{ id: `P${i - 1}`, type: 'FS', lag: 0 }] : [], req: {},
    status: i < 20 ? 'Active' : undefined, actStart: i < 20 ? 0 : undefined, prov: i < 20 ? { status: 'user', actStart: 'user' } : {},
  }));
  const stProj = { horizon: 800, defaultCal: '5d', dataDate: 0, calendars: { '5d': clCal }, resources: [], activities: stActs };
  const stRows = stActs.map((a, i) => ({ id: a.id, pct: i < 20 ? 0 : 50 }));

  // 15. risk/threeScenarios
  const tsMlIdx = Array.from({ length: 600 }, (_, i) => i);
  const tsFacts = {
    model: 'pert', cw: 1 as const, mlIdx: tsMlIdx,
    acts: Array.from({ length: 600 }, (_, i) => ({
      id: `T${i}`, q: 75, hpd: 8, dur: [8, 12, 22], fin: [10 + (i % 80), 16 + (i % 80), 28 + (i % 80)],
      given: null, targetDay: undefined, cost: [1000, 1400, 2200], units: [[2], [2], [3]],
      npv: [500, 700, 900], irr: [0.08, 0.12, 0.16], cnpv: 680, cirr: 0.11,
      crit: { ls: 5, late: 20, dur: 12, wb: [5, 4, 20, 18] as [number, number, number, number] },
    })),
  };

  // 16. optimize/solutionMetrics
  const smProj = {
    defaultCal: '5d', calendars: { '5d': clCal },
    resources: Array.from({ length: 40 }, (_, r) => ({ id: `R${r}`, name: `R${r}`, cap: 4, rate: 100 })),
    activities: Array.from({ length: 200 }, (_, i) => ({ id: `O${i}`, dur: 5, cal: '5d', req: { [`R${i % 40}`]: 2 } })),
  };
  const smS: Record<string, number> = {}, smF: Record<string, number> = {}, smUsage: Record<string, number[]> = {};
  for (let r = 0; r < 40; r++) smUsage[`R${r}`] = Array.from({ length: 121 }, (_, t) => (t % 3 === 0 ? 2 : 0));
  for (let i = 0; i < 200; i++) { smS[`O${i}`] = (i % 50) * 2; smF[`O${i}`] = (i % 50) * 2 + 5; }
  const smRes = { ok: true, makespan: 120, S: smS, F: smF, usage: smUsage };
  const smCpm = { ok: true, critical: new Set(['O0', 'O1', 'O2']) };

  const runners: Record<string, { size: number; unit: string; runWasm: () => unknown; runJs: () => unknown; check: (w: any, j: any) => boolean }> = {
    'w14-timecost-accel': {
      size: 2000, unit: 'cuts',
      runWasm: () => ({ p: accelPriceCuts(acOpts, acCuts).total, s: accelSnapPicks(acCands, acPicks, { step: 'discrete', options: acOpts }).A10 }),
      runJs: () => runWithJs(() => ({ p: accelPriceCuts(acOpts, acCuts).total, s: accelSnapPicks(acCands, acPicks, { step: 'discrete', options: acOpts }).A10 })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w14-quality-cleanse': {
      size: 400, unit: 'acts',
      runWasm: () => proposeCleanse(clProj, clCpm, { rules: new Set(['open']) }).props.map((p) => p.id),
      runJs: () => runWithJs(() => proposeCleanse(clProj, clCpm, { rules: new Set(['open']) }).props.map((p) => p.id)),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w14-reports-portfolio': {
      size: 3000, unit: 'rows',
      runWasm: () => ({ sub: scoreSubmission(pfFindings).disposition, tr: topRiskCount(pfRisks) }),
      runJs: () => runWithJs(() => ({ sub: scoreSubmission(pfFindings).disposition, tr: topRiskCount(pfRisks) })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w14-handover-delay': {
      size: 1000, unit: 'events',
      runWasm: () => computeForensicDelaySplit({}, hdEval, hdDist, hdSpec, { tiaEvents: hdEvents }).totalEntitlementUsd,
      runJs: () => runWithJs(() => computeForensicDelaySplit({}, hdEval, hdDist, hdSpec, { tiaEvents: hdEvents }).totalEntitlementUsd),
      check: (w, j) => w === j,
    },
    'w14-simple-brief': {
      size: 2000, unit: 'acts',
      runWasm: () => { const k = computeSimpleKpis(sbProj, sbCpm, [], '2026-06-15'); return { bac: k.bac, ev: k.ev, spi: k.spi, sc: computeStatusPack(sbProj, sbCpm, [], '2026-06-15').scurve }; },
      runJs: () => runWithJs(() => { const k = computeSimpleKpis(sbProj, sbCpm, [], '2026-06-15'); return { bac: k.bac, ev: k.ev, spi: k.spi, sc: computeStatusPack(sbProj, sbCpm, [], '2026-06-15').scurve }; }),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w14-forensics-monthly': {
      size: 400, unit: 'acts',
      runWasm: () => periodMetrics(mCur, mBase).metrics.map((m: any) => [m.key, m.v]),
      runJs: () => runWithJs(() => periodMetrics(mCur, mBase).metrics.map((m: any) => [m.key, m.v])),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w14-forensics-diff': {
      size: 2000, unit: 'acts',
      runWasm: () => { const m = matchActivities(dRevA, dRevB); return { r: m.ren.size, a: m.added.length, d: m.deleted.length, p: m.pairs.length }; },
      runJs: () => runWithJs(() => { const m = matchActivities(dRevA, dRevB); return { r: m.ren.size, a: m.added.length, d: m.deleted.length, p: m.pairs.length }; }),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w14-quality-ribbon': {
      size: 4000, unit: 'cells',
      runWasm: () => ({ s: ribbonScoreOf(rbCells), o: ribbonOrder(rbRows, 'total').slice(0, 20) }),
      runJs: () => runWithJs(() => ({ s: ribbonScoreOf(rbCells), o: ribbonOrder(rbRows, 'total').slice(0, 20) })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w14-forensics-eot': {
      size: 2000, unit: 'claims',
      runWasm: () => ({ a: eotAddWd('2026-01-05', 120, eotCal), b: eotWdBetween('2026-01-05', '2026-09-01', eotCal), t: eotRegisterTotals(eotReg) }),
      runJs: () => runWithJs(() => ({ a: eotAddWd('2026-01-05', 120, eotCal), b: eotWdBetween('2026-01-05', '2026-09-01', eotCal), t: eotRegisterTotals(eotReg) })),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w14-forensics-halfstep': {
      size: 400, unit: 'acts',
      runWasm: () => halfStepPlanChanges(hsA, hsB).counts,
      runJs: () => runWithJs(() => halfStepPlanChanges(hsA, hsB).counts),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w14-parity-certify': {
      size: 1500, unit: 'tasks',
      runWasm: () => p6Certificates(certNet).counts,
      runJs: () => runWithJs(() => p6Certificates(certNet).counts),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w14-risk-hour-kernel': {
      size: 2000, unit: 'tasks',
      runWasm: () => hkKernel.finish(),
      runJs: () => runWithJs(() => hkKernel.finish()),
      check: (w, j) => w === j,
    },
    'w14-gantt-interrupt': {
      size: 500, unit: 'acts',
      runWasm: () => interruptGeometry(intrProj, intrAct, intrDd, intrE, 4),
      runJs: () => runWithJs(() => interruptGeometry(intrProj, intrAct, intrDd, intrE, 4)),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w14-progress-status': {
      size: 500, unit: 'rows',
      runWasm: () => { const r = statusUpdate(stProj, stRows, { mode: 'full', statusDay: 15 }); return { ref: r.refused?.length, chg: r.changes?.length }; },
      runJs: () => runWithJs(() => { const r = statusUpdate(stProj, stRows, { mode: 'full', statusDay: 15 }); return { ref: r.refused?.length, chg: r.changes?.length }; }),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
    'w14-three-scenarios': {
      size: 1500, unit: 'acts',
      runWasm: () => { const m = scenarioMap(tsFacts)!; const r = m.get('T10')!; return [r.dur.target, r.finish.targetDay, r.cost.target, r.buffer?.startH]; },
      runJs: () => runWithJs(() => { const m = scenarioMap(tsFacts)!; const r = m.get('T10')!; return [r.dur.target, r.finish.targetDay, r.cost.target, r.buffer?.startH]; }),
      check: (w, j) => w.every((v: number, i: number) => Math.abs(v - j[i]) < 1e-9),
    },
    'w14-solution-metrics': {
      size: 300, unit: 'acts',
      runWasm: () => { const m = solMetricsOf(smProj, smRes, smCpm); return [m.direct, m.idle, m.utilization, m.critical]; },
      runJs: () => runWithJs(() => { const m = solMetricsOf(smProj, smRes, smCpm); return [m.direct, m.idle, m.utilization, m.critical]; }),
      check: (w, j) => JSON.stringify(w) === JSON.stringify(j),
    },
  };

  const results: SlvBenchResultRow[] = [];
  for (const c of meta.cases) {
    const spec = runners[c.id];
    let wOut: AnyRecord = {};
    let jOut: AnyRecord = {};
    for (let w = 0; w < warmup; w++) wOut = spec.runWasm() as AnyRecord;
    const wSamples: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = now();
      wOut = spec.runWasm() as AnyRecord;
      wSamples.push(Math.max(0, now() - t0));
    }
    const tJs0 = now();
    jOut = spec.runJs() as AnyRecord;
    const jsMs = Math.max(0.001, now() - tJs0);
    const stats = makeStats(wSamples);
    const speedup = stats.medianMs > 0 ? r3(jsMs / stats.medianMs) : 1;
    const parityOk = spec.check(wOut, jOut);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const throughput = sec > 0 ? r3(spec.size / sec) : 0;
    results.push({
      id: c.id, suiteId: 'analysis-w14', label: c.label, fixture: c.fixture, size: spec.size, sizeUnit: spec.unit,
      warmup, runs, stats, throughput, throughputUnit: `${spec.unit}/s`, budgetMs: c.budgetMs,
      parityOk, parityLabel: parityOk ? `EXACT · ${speedup}x` : 'MISMATCH',
      digest: { wasmMs: stats.medianMs, jsMs: r3(jsMs), speedup, parityOk },
    });
  }
  return results;
}

export async function runSlvSuite(suiteId: SlvSuiteId | string, opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  if (suiteId === 'slv-scale') return runSlvScaleSuite(opts);
  if (suiteId === 'slv-codec') return runSlvCodecSuite(opts);
  if (suiteId === 'slv-formats') return runSlvFormatsSuite(opts);
  if (suiteId === 'analysis-w2') return runAnalysisW2Suite(opts);
  if (suiteId === 'analysis-w3') return runAnalysisW3Suite(opts);
  if (suiteId === 'analysis-w4') return runAnalysisW4Suite(opts);
  if (suiteId === 'analysis-w5') return runAnalysisW5Suite(opts);
  if (suiteId === 'analysis-w6') return runAnalysisW6Suite(opts);
  if (suiteId === 'analysis-w7') return runAnalysisW7Suite(opts);
  if (suiteId === 'analysis-w8') return runAnalysisW8Suite(opts);
  if (suiteId === 'analysis-w9') return runAnalysisW9Suite(opts);
  if (suiteId === 'analysis-w10') return runAnalysisW10Suite(opts);
  if (suiteId === 'analysis-w11') return runAnalysisW11Suite(opts);
  if (suiteId === 'analysis-w12') return runAnalysisW12Suite(opts);
  if (suiteId === 'analysis-w13') return runAnalysisW13Suite(opts);
  if (suiteId === 'analysis-w14') return runAnalysisW14Suite(opts);
  if (suiteId === 'analysis-w15') return runAnalysisW15Suite(opts);
  if (suiteId === 'analysis-w16') return runAnalysisW16Suite(opts);
  if (suiteId === 'analysis-w17') return runAnalysisW17Suite(opts);
  throw new Error('Unknown SLV benchmark suite: ' + suiteId);
}

export async function runAnalysisW15Suite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const now = opts.now || defaultNow;
  const warmup = Math.max(0, opts.warmup ?? 1);
  const runs = Math.max(1, opts.runs ?? 3);
  const meta = SLV_SUITE_META['analysis-w15'];
  if (!engineApi.enabled()) {
    return meta.cases.map((c) => ({
      id: c.id, suiteId: 'analysis-w15', label: c.label, fixture: c.fixture, size: c.n || 0, sizeUnit: 'ops',
      warmup, runs, stats: makeStats([]), throughput: 0, throughputUnit: 'ops/s', budgetMs: c.budgetMs,
      parityOk: false, parityLabel: 'WASM_DISABLED', digest: { error: 'WASM disabled' },
    }));
  }

  const runners: Record<string, { size: number; unit: string; runWasm: () => unknown; runJs: () => unknown; check: (w: unknown, j: unknown) => boolean }> = {};

  {
    const nCal = 500, nQ = 2000;
    const calS = new Float64Array(nCal), calE = new Float64Array(nCal);
    for (let i = 0; i < nCal; i++) { calS[i] = i * 86400; calE[i] = i * 86400 + 28800; }
    const qS = new Float64Array(nQ), qC = new Float64Array(nQ);
    for (let i = 0; i < nQ; i++) { qS[i] = (i % 400) * 86400 + 3600; qC[i] = 20 + (i % 30); }
    const jsFn = () => {
      const offs = [0], segs: number[] = [];
      for (let q = 0; q < nQ; q++) {
        let lo = 0, hi = nCal;
        while (lo < hi) { const m = (lo + hi) >> 1; if (calS[m] <= qS[q]) lo = m + 1; else hi = m; }
        let i = Math.max(lo - 1, 0), t = Math.max(qS[q], calS[i]), rem = qC[q];
        while (rem > 0 && i < nCal) {
          if (t >= calE[i]) { i++; if (i < nCal) t = calS[i]; continue; }
          const u = Math.min(Math.floor((calE[i] - t) / 3600), rem);
          if (u > 0) { segs.push(t, t + u * 3600); rem -= u; }
          i++; if (i < nCal) t = calS[i];
        }
        offs.push(segs.length / 2);
      }
      return Float64Array.from([...offs, ...segs]);
    };
    runners['w15-spider-rsc'] = {
      size: nQ, unit: 'queries',
      runWasm: () => wasmSpiderRscSegmentsBatch(calS, calE, 3600, qS, qC),
      runJs: jsFn,
      check: (w, j) => {
        const a = w as Float64Array | null, b = j as Float64Array;
        if (!a || a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
        return true;
      },
    };
  }

  {
    const N = 4000, M = 40;
    const fin = new Int32Array(N), idxB = new Int32Array(1200);
    for (let i = 0; i < idxB.length; i++) idxB[i] = Math.floor(i * 5 / 7);
    const cost = new Float64Array(N);
    for (let i = 0; i < N; i++) { fin[i] = 200 + ((i * 37) % 600); cost[i] = 10000 + (i % 500) * 15; }
    const dSum = new Float64Array(M), dSq = new Float64Array(M), dxC = new Float64Array(M), dxT = new Float64Array(M), spans = new Float64Array(M);
    for (let i = 0; i < M; i++) { dSum[i] = N * (10 + i); dSq[i] = N * ((10 + i) ** 2 + 4); dxC[i] = dSum[i] * 13000; dxT[i] = dSum[i] * 350; spans[i] = 5; }
    const jsFn = () => {
      const wd = (t: number) => idxB[Math.max(0, Math.min(t, idxB.length - 1))];
      const pctS = (arr: Int32Array, p: number) => arr[Math.max(0, Math.min(arr.length - 1, Math.ceil(p * arr.length) - 1))];
      const conv: number[] = [];
      for (let at = 500; at <= N; at += 500) conv.push(at, wd(pctS(fin.slice(0, at).sort(), 0.8)));
      const tF = Array.from(fin, (f) => wd(f));
      const tMean = tF.reduce((a, b) => a + b, 0) / N;
      const tSd = Math.sqrt(tF.reduce((a, b) => a + (b - tMean) ** 2, 0) / N);
      const cMean = cost.reduce((a, b) => a + b, 0) / N;
      const cSd = Math.sqrt(cost.reduce((a, b) => a + (b - cMean) ** 2, 0) / N);
      const out = [tMean, tSd, cMean, cSd, conv.length / 2, ...conv];
      for (let i = 0; i < M; i++) {
        const mean = dSum[i] / N, sd = Math.sqrt(Math.max(0, dSq[i] / N - mean * mean));
        const cc = sd > 0 && cSd > 0 ? (dxC[i] / N - mean * cMean) / (sd * cSd) : 0;
        const tc = sd > 0 && tSd > 0 ? Math.max(-1, Math.min(1, (dxT[i] / N - mean * tMean) / (sd * tSd))) : 0;
        out.push(mean, sd, cc, tc, sd > 1e-9 && spans[i] > 0 ? (tc * tSd / sd) * spans[i] : tc * tSd * 2.5631);
      }
      return Float64Array.from(out);
    };
    runners['w15-risk-mc'] = {
      size: N, unit: 'iters',
      runWasm: () => wasmRiskMcStatsBatch(fin, idxB, cost, dSum, dSq, dxC, dxT, spans, 500),
      runJs: jsFn,
      check: (w, j) => {
        const a = w as Float64Array | null, b = j as Float64Array;
        if (!a || a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1e-9) return false;
        return true;
      },
    };
  }

  {
    const N = 8000;
    const rc = new Uint8Array(N), gt = new Uint8Array(N);
    const wt = new Float64Array(N), sv = new Float64Array(N);
    for (let i = 0; i < N; i++) { rc[i] = i % 5; wt[i] = 1 + (i % 10); sv[i] = (i % 3) + 1; gt[i] = 0; }
    const jsFn = () => {
      let base = 0, den = 0, got = 0;
      for (let i = 0; i < N; i++) {
        if (rc[i] > 2) continue;
        const sev = rc[i] === 0 && sv[i] > 1 ? sv[i] : 1;
        base += wt[i]; den += wt[i] * sev;
        got += wt[i] * (rc[i] === 2 ? 1 : rc[i] === 1 ? 0.5 : 0);
      }
      return Float64Array.from([den ? (100 * got) / den : Number.NaN, base, 0]);
    };
    runners['w15-quality-metrics'] = {
      size: N, unit: 'rows',
      runWasm: () => wasmQualityMetricsComposite(rc, wt, sv, gt),
      runJs: jsFn,
      check: (w, j) => {
        const a = w as Float64Array | null, b = j as Float64Array;
        return !!a && a.length === 3 && Math.abs(a[0] - b[0]) < 1e-9 && a[1] === b[1] && a[2] === b[2];
      },
    };
  }

  {
    const N = 2000, NW = 200;
    const tType = new Uint8Array(N), tStat = new Uint8Array(N), tWbs = new Int32Array(N);
    const wPar = new Int32Array(NW);
    for (let i = 0; i < NW; i++) wPar[i] = i === 0 ? -1 : ((i - 1) >> 1);
    for (let i = 0; i < N; i++) { tType[i] = i < 20 ? 4 : (i % 50 === 0 ? 3 : 0); tStat[i] = i % 7 === 0 ? 2 : 0; tWbs[i] = i < 20 ? i : (i % NW); }
    const lf = new Uint32Array(N - 1), lt = new Uint32Array(N - 1);
    for (let i = 0; i < N - 1; i++) { lf[i] = i; lt[i] = i + 1; }
    const jsFn = () => {
      const hs = new Uint8Array(N), hp = new Uint8Array(N);
      for (let i = 0; i < lf.length; i++) { hs[lf[i]] = 1; hp[lt[i]] = 1; }
      let oe = 0;
      for (let i = 0; i < N; i++) if (tType[i] !== 3 && tType[i] !== 4 && tStat[i] !== 2 && (!hs[i] || !hp[i])) oe++;
      return oe;
    };
    runners['w15-parity-network'] = {
      size: N, unit: 'tasks',
      runWasm: () => wasmParityNetworkOpenEndsAndWbs(tType, tStat, tWbs, wPar, lf, lt),
      runJs: jsFn,
      check: (w, j) => {
        const a = w as Uint32Array | null;
        return !!a && a[0] === (j as number) && a[1] === 20;
      },
    };
  }

  {
    const NS = 400, NA = 2000;
    const spOff = new Uint32Array(NS + 1), spRates = new Float64Array(NS);
    const aIdx: number[] = [], ivS: number[] = [], ivF: number[] = [];
    for (let s = 0; s < NS; s++) {
      spOff[s] = aIdx.length;
      spRates[s] = 500 + (s % 10) * 50;
      for (let k = 0; k < 10; k++) {
        const ai = (s * 5 + k) % NA;
        aIdx.push(ai);
        ivS.push(k * 5);
        ivF.push(k * 5 + 12);
      }
    }
    spOff[NS] = aIdx.length;
    const aIdxU = Uint32Array.from(aIdx), ivSF = Float64Array.from(ivS), ivFF = Float64Array.from(ivF);
    const jsFn = () => {
      const spans = new Float64Array(NS), td = new Float64Array(NA);
      for (let s = 0; s < NS; s++) {
        const ivs: Array<[number, number]> = [];
        let w = 0;
        for (let k = spOff[s]; k < spOff[s + 1]; k++) { ivs.push([ivSF[k], ivFF[k]]); w += ivFF[k] - ivSF[k]; }
        ivs.sort((x, y) => x[0] - y[0]);
        let span = 0, cs = ivs[0][0], ce = ivs[0][1];
        for (let i = 1; i < ivs.length; i++) { if (ivs[i][0] > ce) { span += ce - cs; cs = ivs[i][0]; ce = ivs[i][1]; } else if (ivs[i][1] > ce) ce = ivs[i][1]; }
        span += ce - cs; spans[s] = span;
        for (let k = spOff[s]; k < spOff[s + 1]; k++) td[aIdxU[k]] += spRates[s] * span * (ivFF[k] - ivSF[k]) / w;
      }
      return Float64Array.from([...spans, ...td]);
    };
    runners['w15-timecost-costs'] = {
      size: NS, unit: 'spreads',
      runWasm: () => wasmTimecostCostsSpreadUnion(NA, spOff, spRates, aIdxU, ivSF, ivFF),
      runJs: jsFn,
      check: (w, j) => {
        const a = w as Float64Array | null, b = j as Float64Array;
        if (!a || a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1e-6) return false;
        return true;
      },
    };
  }

  {
    const N = 2000;
    const baseDur = new Float64Array(N).fill(10), curDur = new Float64Array(N).fill(10);
    const asgOff = new Uint32Array(N + 1), aUnits = new Float64Array(N).fill(2), aMin = new Float64Array(N).fill(1);
    const stepOff = new Uint32Array(N + 1), stepS = new Float64Array(N).fill(0), stepF = new Float64Array(N).fill(10000), stepU = new Float64Array(N).fill(1);
    for (let i = 0; i <= N; i++) { asgOff[i] = i; stepOff[i] = i; }
    const jsFn = () => {
      const out = new Float64Array(N).fill(-1);
      for (let i = 0; i < N; i++) {
        const planned = baseDur[i] * 1000 * aUnits[i], worked = (stepF[i] - stepS[i]) * stepU[i], tail = stepU[i];
        const d = Math.abs(planned - worked) < tail * 1000 ? curDur[i] : Math.round(curDur[i] + (planned - worked) / (tail * 1000));
        const nd = Math.min(d, Math.floor(baseDur[i] * aUnits[i] / aMin[i] + 1e-9));
        if (nd > baseDur[i]) out[i] = nd;
      }
      return out;
    };
    runners['w15-spider-level'] = {
      size: N, unit: 'tasks',
      runWasm: () => wasmSpiderLevelStretchDurations(baseDur, curDur, 1000, asgOff, aUnits, aMin, stepOff, stepS, stepF, stepU),
      runJs: jsFn,
      check: (w, j) => {
        const a = w as Float64Array | null, b = j as Float64Array;
        if (!a || a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
        return true;
      },
    };
  }

  {
    const N = 3000;
    const prob = new Float64Array(N), postProb = new Float64Array(N).fill(Number.NaN);
    const ml = new Float64Array(N), postMl = new Float64Array(N).fill(Number.NaN);
    const isW = new Uint8Array(N), idNum = new Float64Array(N);
    for (let i = 0; i < N; i++) { prob[i] = (i * 17) % 100; ml[i] = (i * 7) % 25; idNum[i] = i + 1; }
    const jsFn = () => {
      const sc = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        const pb = prob[i] <= 10 ? 0 : prob[i] < 30 ? 1 : prob[i] < 45 ? 2 : prob[i] < 70 ? 3 : 4;
        const v = Math.abs(ml[i]), ib = v < 2 ? 0 : v < 5 ? 1 : v < 10 ? 2 : v < 20 ? 3 : 4;
        sc[i] = (pb + 1) * (ib + 1);
      }
      return Array.from({ length: N }, (_, i) => i).sort((a, b) => sc[b] - sc[a] || idNum[a] - idNum[b]);
    };
    runners['w15-risk-register'] = {
      size: N, unit: 'risks',
      runWasm: () => wasmRiskRegisterScoresAndHeat(prob, postProb, ml, postMl, isW, idNum, 0),
      runJs: jsFn,
      check: (w, j) => {
        const a = w as Float64Array | null, b = j as number[];
        if (!a || a.length !== N * 5) return false;
        for (let i = 0; i < N; i++) if (a[N * 4 + i] !== b[i]) return false;
        return true;
      },
    };
  }

  {
    const N = 1500;
    const tfB = new Float64Array(N).fill(20), tfI = new Float64Array(N);
    const pOff = new Uint32Array(N + 1), pIdx: number[] = [];
    for (let i = 0; i < N; i++) {
      tfI[i] = 15 - (i % 10);
      pOff[i] = pIdx.length;
      if (i % 10 > 0) pIdx.push(i - 1);
    }
    pOff[N] = pIdx.length;
    const pIdxU = Uint32Array.from(pIdx);
    const jsFn = () => {
      let ends = 0;
      for (let i = 0; i < N; i++) if (i % 10 === 9) ends++;
      return ends;
    };
    runners['w15-forensics-tia'] = {
      size: N, unit: 'acts',
      runWasm: () => wasmForensicsTiaFloatPaths(tfB, tfI, pOff, pIdxU),
      runJs: jsFn,
      check: (w, j) => {
        const a = w as Float64Array | null;
        return !!a && a[0] === (j as number);
      },
    };
  }

  {
    const N = 3000;
    const lf = new Uint32Array(N), lt = new Uint32Array(N);
    for (let i = 0; i < N; i++) { lf[i] = i; lt[i] = (i % 5 === 4) ? i - 4 : i + 1; }
    const jsFn = () => {
      const adj: number[][] = Array.from({ length: N }, () => []);
      for (let i = 0; i < N; i++) adj[lf[i]].push(lt[i]);
      const idx = new Int32Array(N).fill(-1), low = new Int32Array(N), on = new Uint8Array(N), st: number[] = [];
      let cur = 0, cycs = 0;
      for (let v = 0; v < N; v++) {
        if (idx[v] >= 0) continue;
        const wk: Array<[number, number]> = [[v, 0]];
        idx[v] = low[v] = cur++; st.push(v); on[v] = 1;
        while (wk.length) {
          const top = wk[wk.length - 1], u = top[0], k = top[1];
          if (k < adj[u].length) {
            top[1]++; const w = adj[u][k];
            if (idx[w] < 0) { idx[w] = low[w] = cur++; st.push(w); on[w] = 1; wk.push([w, 0]); }
            else if (on[w]) low[u] = Math.min(low[u], idx[w]);
            continue;
          }
          wk.pop();
          if (wk.length) low[wk[wk.length - 1][0]] = Math.min(low[wk[wk.length - 1][0]], low[u]);
          if (low[u] === idx[u]) {
            let cnt = 0, w = -1;
            do { w = st.pop()!; on[w] = 0; cnt++; } while (w !== u);
            if (cnt > 1) cycs++;
          }
        }
      }
      return cycs;
    };
    runners['w15-gen-generate'] = {
      size: N, unit: 'nodes',
      runWasm: () => wasmGenGenerateTarjanScc(N, lf, lt),
      runJs: jsFn,
      check: (w, j) => {
        const a = w as Uint32Array | null;
        return !!a && a[0] === (j as number);
      },
    };
  }

  {
    const NR = 200, S = 10;
    const resSegOff = new Uint32Array(NR + 1), resAvOff = new Uint32Array(NR + 1);
    const segS = new Float64Array(NR * S), segE = new Float64Array(NR * S), segU = new Float64Array(NR * S);
    const resCap = new Float64Array(NR).fill(3), resUse = new Uint8Array(NR).fill(1);
    for (let r = 0; r < NR; r++) {
      resSegOff[r] = r * S;
      for (let k = 0; k < S; k++) { segS[r * S + k] = k * 5; segE[r * S + k] = k * 5 + 10; segU[r * S + k] = 2; }
    }
    resSegOff[NR] = NR * S;
    const emptyF = new Float64Array(0);
    const jsFn = () => {
      let viol = 0;
      for (let r = 0; r < NR; r++) {
        const pts = new Set<number>();
        for (let k = resSegOff[r]; k < resSegOff[r + 1]; k++) { pts.add(segS[k]); pts.add(segE[k]); }
        const P = [...pts].sort((a, b) => a - b);
        for (let i = 0; i + 1 < P.length; i++) {
          let load = 0;
          for (let k = resSegOff[r]; k < resSegOff[r + 1]; k++) if (segS[k] < P[i + 1] && segE[k] > P[i]) load += segU[k];
          if (load > resCap[r] + 1e-9) { viol++; break; }
        }
      }
      return viol;
    };
    runners['w15-spider-optimize'] = {
      size: NR, unit: 'resources',
      runWasm: () => wasmSpiderOptimizeVerifyOcc(resSegOff, segS, segE, segU, resAvOff, emptyF, emptyF, emptyF, resCap, resUse),
      runJs: jsFn,
      check: (w, j) => {
        const a = w as Float64Array | null;
        return !!a && a[0] === (j as number);
      },
    };
  }

  {
    const N = 3000;
    const live = new Float64Array(N * 8), exp = new Float64Array(N * 8), pres = new Uint8Array(N * 8);
    for (let i = 0; i < N; i++) {
      for (let f = 0; f < 4; f++) { pres[i * 8 + f] = 1; live[i * 8 + f] = 3600000 * (i + f); exp[i * 8 + f] = 3600000 * (i + f + (i % 20 === 0 ? 1 : 0)); }
      pres[i * 8 + 4] = 2; live[i * 8 + 4] = 4; exp[i * 8 + 4] = 4.1;
    }
    const jsFn = () => {
      let ok = 0;
      for (let i = 0; i < N; i++) {
        let all = true;
        for (let f = 0; f < 8; f++) {
          const p = pres[i * 8 + f]; if (!p) continue;
          const d = p === 1 ? Math.abs(live[i * 8 + f] - exp[i * 8 + f]) / 3600000 : Math.abs(live[i * 8 + f] - exp[i * 8 + f]);
          if (d > 0.5) all = false;
        }
        if (all) ok++;
      }
      return ok;
    };
    runners['w15-spider-parity'] = {
      size: N, unit: 'tasks',
      runWasm: () => wasmSpiderParityScoreBatch(live, exp, pres, 0.5),
      runJs: jsFn,
      check: (w, j) => {
        const a = w as Float64Array | null;
        return !!a && a[0] === (j as number);
      },
    };
  }

  {
    const NR = 20, NA = 2000, MK = 500;
    const actEs = new Int32Array(NA), actEf = new Int32Array(NA), actDur = new Float64Array(NA);
    const reqOff = new Uint32Array(NA + 1), reqRes = new Uint32Array(NA), reqQty = new Float64Array(NA);
    const resRate = new Float64Array(NR).fill(100), matCost = new Float64Array(NA).fill(50), isMs = new Uint8Array(NA);
    for (let i = 0; i < NA; i++) {
      actEs[i] = i % 400; actEf[i] = actEs[i] + 10; actDur[i] = 10;
      reqOff[i] = i; reqRes[i] = i % NR; reqQty[i] = 2;
    }
    reqOff[NA] = NA;
    const jsFn = () => {
      const peak = Array.from({ length: NR }, () => new Float64Array(MK + 2));
      let direct = 0;
      for (let i = 0; i < NA; i++) {
        const r = reqRes[i], q = reqQty[i];
        for (let t = actEs[i]; t < actEf[i]; t++) peak[r][t] += q;
        direct += Math.round(q * resRate[r] * actDur[i] + matCost[i]);
      }
      return direct;
    };
    runners['w15-schedgen-generate'] = {
      size: NA, unit: 'acts',
      runWasm: () => wasmSchedgenGeneratePeakCaps(NR, MK, actEs, actEf, actDur, reqOff, reqRes, reqQty, resRate, matCost, isMs),
      runJs: jsFn,
      check: (w, j) => {
        const a = w as Float64Array | null;
        return !!a && a[0] === (j as number);
      },
    };
  }

  {
    const K = 5000;
    const na = new Float64Array(K).fill(10), ma = new Float64Array(K).fill(3), sa = new Float64Array(K).fill(12);
    const nb = new Float64Array(K).fill(15), mb = new Float64Array(K).fill(5), sb = new Float64Array(K).fill(18);
    const jsFn = () => {
      const out = new Float64Array(K * 6);
      for (let i = 0; i < K; i++) {
        const tot = na[i] + nb[i], d = mb[i] - ma[i], m = ma[i] + (d * nb[i]) / tot;
        const s = sa[i] + sb[i] + (d * d * na[i] * nb[i]) / tot;
        out[i * 6] = tot; out[i * 6 + 1] = m; out[i * 6 + 2] = s;
        out[i * 6 + 3] = m; out[i * 6 + 4] = Math.sqrt(s / (tot - 1)); out[i * 6 + 5] = Math.exp(m);
      }
      return out;
    };
    runners['w15-schedgen-library'] = {
      size: K, unit: 'stats',
      runWasm: () => wasmSchedgenLibraryMergeStats(na, ma, sa, nb, mb, sb),
      runJs: jsFn,
      check: (w, j) => {
        const a = w as Float64Array | null, b = j as Float64Array;
        if (!a || a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1e-9) return false;
        return true;
      },
    };
  }

  {
    const NS = 1000, NZ = 50;
    const sVal = new Float64Array(NS), sQty = new Float64Array(NS), sUc = new Float64Array(NS);
    for (let i = 0; i < NS; i++) { sVal[i] = (i * 13) % 500; sQty[i] = 10; sUc[i] = 5; }
    const zF = new Float64Array(NZ), zT = new Float64Array(NZ);
    for (let z = 0; z < NZ; z++) { zF[z] = z * 10; zT[z] = (z + 1) * 10; }
    const jsFn = () => {
      const out = new Float64Array(NZ * 3 + NS);
      for (let i = 0; i < NS; i++) {
        let hits = 0;
        for (let z = 0; z < NZ; z++) if (sVal[i] >= zF[z] && sVal[i] < zT[z]) { out[z * 3] += 1; out[z * 3 + 1] += sQty[i]; out[z * 3 + 2] += sQty[i] * sUc[i]; hits++; }
        out[NZ * 3 + i] = hits;
      }
      return out;
    };
    runners['w15-gen-scope-sets'] = {
      size: NS, unit: 'items',
      runWasm: () => wasmGenScopeSetsRangeMatch(sVal, sQty, sUc, zF, zT),
      runJs: jsFn,
      check: (w, j) => {
        const a = w as Float64Array | null, b = j as Float64Array;
        if (!a || a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
        return true;
      },
    };
  }

  {
    const N = 2000;
    const adjOff = new Uint32Array(N + 1), pIsS = new Uint8Array(N * 2), pW = new Float64Array(N * 2);
    const sbI = new Float64Array(N), flD = new Float64Array(N).fill(16), curD = new Float64Array(N).fill(32);
    for (let i = 0; i < N; i++) { adjOff[i] = i * 2; pIsS[i * 2] = 1; pW[i * 2] = 10; pIsS[i * 2 + 1] = 0; pW[i * 2 + 1] = 74; }
    adjOff[N] = N * 2;
    const jsFn = () => {
      const out = new Float64Array(1 + N);
      for (let i = 0; i < N; i++) {
        const want = Math.max(flD[i], pW[i * 2 + 1] - Math.max(sbI[i], pW[i * 2]));
        if (want !== curD[i]) out[0] = 1;
        out[1 + i] = want;
      }
      return out;
    };
    runners['w15-spider-drag'] = {
      size: N, unit: 'adjusted',
      runWasm: () => wasmSpiderDragAdjustBounds(adjOff, pIsS, pW, sbI, flD, curD),
      runJs: jsFn,
      check: (w, j) => {
        const a = w as Float64Array | null, b = j as Float64Array;
        if (!a || a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
        return true;
      },
    };
  }

  {
    const N = 3000;
    const skip = new Uint8Array(N), st = new Float64Array(N), ef = new Float64Array(N);
    const pOff = new Uint32Array(N + 1), pIdx: number[] = [], pImp: number[] = [];
    for (let i = 0; i < N; i++) {
      st[i] = i * 5; ef[i] = (i + 1) * 5;
      pOff[i] = pIdx.length;
      if (i > 0) { pIdx.push(i - 1); pImp.push(i * 5); }
    }
    pOff[N] = pIdx.length;
    const pIdxU = Uint32Array.from(pIdx), pImpF = Float64Array.from(pImp);
    const jsFn = () => {
      const path: number[] = [];
      let cur = N - 1;
      while (cur >= 0) {
        path.push(cur);
        let best = -1, bestEf = -Infinity;
        for (let k = pOff[cur]; k < pOff[cur + 1]; k++) if (pImpF[k] >= st[cur] && ef[pIdxU[k]] > bestEf) { best = pIdxU[k]; bestEf = ef[pIdxU[k]]; }
        cur = best;
      }
      return path.reverse();
    };
    runners['w15-forensics-windows'] = {
      size: N, unit: 'acts',
      runWasm: () => wasmForensicsWindowsLongestPath(skip, st, ef, pOff, pIdxU, pImpF, N - 1),
      runJs: jsFn,
      check: (w, j) => {
        const a = w as Uint32Array | null, b = j as number[];
        return !!a && a.length === b.length && a[0] === b[0] && a[a.length - 1] === b[b.length - 1];
      },
    };
  }

  {
    const N = 4000;
    const xs = new Float64Array(N), xf = new Float64Array(N);
    for (let i = 0; i < N; i++) { xs[i] = (i % 150) * 10; xf[i] = xs[i] + 10; }
    const jsFn = () => {
      const m = new Map<string, [number, number]>();
      for (let i = 0; i < N; i++) {
        const lo = Math.min(xs[i], xf[i]), hi = Math.max(xs[i], xf[i]);
        if (hi > lo) m.set(lo + ':' + hi, [lo, hi]);
      }
      return [...m.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 200).length;
    };
    runners['w15-tlchart-derive'] = {
      size: N, unit: 'spans',
      runWasm: () => wasmTlchartDeriveBands(xs, xf),
      runJs: jsFn,
      check: (w, j) => {
        const a = w as Float64Array | null;
        return !!a && a[0] === (j as number);
      },
    };
  }

  {
    const NA = 600, NC = 36;
    const colF = new Int32Array(NC), colT = new Int32Array(NC);
    for (let i = 0; i < NC; i++) { colF[i] = i * 30; colT[i] = (i + 1) * 30; }
    const actS = new Int32Array(NA), actF = new Int32Array(NA), actC = new Float64Array(NA), actQ = new Float64Array(NA), actL = new Float64Array(NA);
    const actCal = new Uint32Array(NA);
    for (let i = 0; i < NA; i++) { actS[i] = (i * 7) % 800; actF[i] = actS[i] + 90; actC[i] = 10000; actQ[i] = 500; actL[i] = 4; }
    const calOff = Uint32Array.from([0, 1200]), idxB = Int32Array.from({ length: 1200 }, (_, i) => Math.floor(i * 5 / 7));
    const jsFn = () => {
      const out = new Float64Array(NC * 3);
      for (let c = 0; c < NC; c++) {
        let cost = 0, lab = 0, qty = 0;
        for (let a = 0; a < NA; a++) {
          const days = idxB[Math.min(actF[a], colT[c])] - idxB[Math.max(actS[a], colF[c])];
          const dur = idxB[actF[a]] - idxB[actS[a]];
          if (days > 0 && dur > 0) { cost += actC[a] * days / dur; qty += actQ[a] * days / dur; lab += actL[a] * days; }
        }
        out[c * 3] = cost; out[c * 3 + 1] = lab; out[c * 3 + 2] = qty;
      }
      return out;
    };
    runners['w15-gen-period'] = {
      size: NA, unit: 'acts',
      runWasm: () => wasmGenPeriodTaskReport(colF, colT, actS, actF, actC, actQ, actL, actCal, calOff, idxB),
      runJs: jsFn,
      check: (w, j) => {
        const a = w as Float64Array | null, b = j as Float64Array;
        if (!a || a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1e-6) return false;
        return true;
      },
    };
  }

  const results: SlvBenchResultRow[] = [];
  for (const c of meta.cases) {
    const spec = runners[c.id];
    let wOut: unknown = null;
    let jOut: unknown = null;
    for (let w = 0; w < warmup; w++) wOut = spec.runWasm();
    const wSamples: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = now();
      wOut = spec.runWasm();
      wSamples.push(Math.max(0, now() - t0));
    }
    const tJs0 = now();
    jOut = spec.runJs();
    const jsMs = Math.max(0.001, now() - tJs0);
    const stats = makeStats(wSamples);
    const speedup = stats.medianMs > 0 ? r3(jsMs / stats.medianMs) : 1;
    const parityOk = spec.check(wOut, jOut);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const throughput = sec > 0 ? r3(spec.size / sec) : 0;
    results.push({
      id: c.id, suiteId: 'analysis-w15', label: c.label, fixture: c.fixture, size: spec.size, sizeUnit: spec.unit,
      warmup, runs, stats, throughput, throughputUnit: `${spec.unit}/s`, budgetMs: c.budgetMs,
      parityOk, parityLabel: parityOk ? `EXACT · ${speedup}x` : 'MISMATCH',
      digest: { wasmMs: stats.medianMs, jsMs: r3(jsMs), speedup, parityOk },
    });
  }
  return results;
}

export async function runAnalysisW16Suite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const now = opts.now || defaultNow;
  const warmup = Math.max(0, opts.warmup ?? 1);
  const runs = Math.max(1, opts.runs ?? 3);
  const meta = SLV_SUITE_META['analysis-w16'];
  if (!engineApi.enabled()) {
    return meta.cases.map((c) => ({
      id: c.id, suiteId: 'analysis-w16', label: c.label, fixture: c.fixture, size: c.n || 0, sizeUnit: 'ops',
      warmup, runs, stats: makeStats([]), throughput: 0, throughputUnit: 'ops/s', budgetMs: c.budgetMs,
      parityOk: false, parityLabel: 'WASM_DISABLED', digest: { error: 'WASM disabled' },
    }));
  }

  const eqArr = (a: ArrayLike<number> | null, b: ArrayLike<number>, eps = 1e-9): boolean => {
    if (!a || a.length !== b.length) return false;
    for (let i = 0; i < b.length; i++) {
      if (Number.isNaN(b[i])) { if (!Number.isNaN(a[i])) return false; }
      else if (Math.abs(a[i] - b[i]) > eps) return false;
    }
    return true;
  };
  const runners: Record<string, { size: number; unit: string; runWasm: () => unknown; runJs: () => unknown; check: (w: unknown, j: unknown) => boolean }> = {};

  {
    const n = 8000, nL = 7500;
    const hasG = new Uint8Array(n), st = new Uint8Array(n), match = new Int32Array(n), dur = new Float64Array(n);
    const hasGD = new Uint8Array(n), gDur = new Float64Array(n), gH = new Float64Array(n), gQ = new Float64Array(n), gC = new Float64Array(n);
    const lH = new Float64Array(nL), lQ = new Float64Array(nL), lC = new Float64Array(nL);
    for (let i = 0; i < n; i++) {
      hasG[i] = i % 10 === 0 ? 0 : 1; st[i] = i % 7 === 0 ? 1 : 0; match[i] = i < nL ? i : -1;
      dur[i] = 2 + (i % 10); hasGD[i] = 1; gDur[i] = i % 5 === 0 ? dur[i] + 1 : dur[i]; gH[i] = dur[i] * 8; gQ[i] = 10 + (i % 50); gC[i] = gQ[i] * 12;
    }
    for (let i = 0; i < nL; i++) { lH[i] = (3 + (i % 10)) * 8; lQ[i] = 12 + (i % 50); lC[i] = lQ[i] * 12; }
    runners['w16-gen-regen'] = {
      size: n, unit: 'acts',
      runWasm: () => wasmGenRegenClassify(hasG, st, match, dur, hasGD, gDur, gH, gQ, gC, lH, lQ, lC, 8, 1),
      runJs: () => {
        const out = new Float64Array(n * 4 + 6), matched = new Uint8Array(nL);
        let cR = 0, cF = 0, cC = 0, cK = 0, cM = 0;
        for (let i = 0; i < n; i++) {
          if (!hasG[i]) { cM++; out[i * 4] = 0; out[i * 4 + 1] = dur[i]; continue; }
          const li = match[i];
          if (li < 0 || li >= nL) { if (st[i]) { cF++; out[i * 4] = 1; } else { cR++; out[i * 4] = 2; } out[i * 4 + 1] = dur[i]; continue; }
          matched[li] = 1;
          const d = lH[li] <= 0 ? 0 : Math.max(1, Math.ceil(lH[li] / 8 - 1e-9));
          const pGD = hasGD[i] ? gDur[i] : (gH[i] <= 0 ? 0 : Math.max(1, Math.ceil(gH[i] / 8 - 1e-9)));
          const hd = dur[i] !== pGD;
          let m = 0;
          if (gQ[i] !== lQ[li]) m |= 1;
          if (gC[i] !== lC[li]) m |= 2;
          if (!hd && dur[i] !== d) m |= 4;
          if (hd && pGD !== d) m |= 8;
          out[i * 4] = m ? (cC++, 3) : (cK++, 4); out[i * 4 + 1] = hd ? dur[i] : d; out[i * 4 + 2] = hd ? 1 : 0; out[i * 4 + 3] = m;
        }
        let cA = 0; for (let i = 0; i < nL; i++) if (!matched[i]) cA++;
        out[n * 4] = cA; out[n * 4 + 1] = cR; out[n * 4 + 2] = cF; out[n * 4 + 3] = cC; out[n * 4 + 4] = cK; out[n * 4 + 5] = cM;
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array),
    };
  }

  {
    const n = 600, nt = 24;
    const hasP = new Uint8Array(n), aType = new Int32Array(n), mat = new Uint32Array(nt * nt);
    for (let i = 0; i < n; i++) { hasP[i] = i % 3 === 0 ? 0 : 1; aType[i] = i % nt; }
    for (let i = 0; i < nt * nt; i++) mat[i] = (i * 7 + 3) % 40;
    runners['w16-schedgen-enrich'] = {
      size: n, unit: 'acts',
      runWasm: () => wasmSchedgenEnrichMissingLinks(hasP, aType, nt, mat),
      runJs: () => {
        const out = new Int32Array(n * 2);
        for (let i = 0; i < n; i++) {
          if (i === 0 || hasP[i] || aType[i] < 0) { out[i * 2] = -1; continue; }
          let bj = -1, bn = 0;
          for (let j = 0; j < i; j++) { const tb = aType[j]; if (tb < 0) continue; const c = mat[tb * nt + aType[i]]; if (c > bn) { bn = c; bj = j; } }
          out[i * 2] = bj; out[i * 2 + 1] = bn;
        }
        return out;
      },
      check: (w, j) => eqArr(w as Int32Array, j as Int32Array, 0),
    };
  }

  {
    const n = 8000;
    const sS = new Float64Array(n), aS = new Float64Array(n), sF = new Float64Array(n), aF = new Float64Array(n);
    const sTf = new Float64Array(n), aTf = new Float64Array(n), sC = new Float64Array(n), aC = new Float64Array(n), p6 = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      sS[i] = i * 86400000; aS[i] = sS[i] + (i % 19 === 0 ? 120000 : 1000);
      sF[i] = sS[i] + 28800000; aF[i] = sF[i]; sTf[i] = i % 10; aTf[i] = sTf[i]; sC[i] = 1000 + i; aC[i] = sC[i];
    }
    runners['w16-parity-benchmark'] = {
      size: n, unit: 'rows',
      runWasm: () => wasmParityBenchmarkScore(sS, aS, sF, aF, sTf, aTf, sC, aC, p6, 60000, 0.01, 0.01),
      runJs: () => {
        const out = new Float64Array(n * 9 + 2); let pass = 0, fail = 0;
        for (let i = 0; i < n; i++) {
          const ds = aS[i] - sS[i], os = Math.abs(ds) <= 60000 ? 1 : 0;
          const df = aF[i] - sF[i], of_ = Math.abs(df) <= 60000 ? 1 : 0;
          const dtf = aTf[i] - sTf[i], otf = Math.abs(dtf) <= 0.01 ? 1 : 0;
          const dc = aC[i] - sC[i], oc = Math.abs(dc) <= 0.01 ? 1 : 0;
          const rok = os && of_ && otf && oc ? 1 : 0;
          if (rok) pass++; else fail++;
          out.set([ds, os, df, of_, dtf, otf, dc, oc, rok], i * 9);
        }
        out[n * 9] = pass; out[n * 9 + 1] = fail;
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array),
    };
  }

  {
    const n = 5000;
    const cnt = new Uint32Array(n), val = new Uint8Array(n);
    for (let i = 0; i < n; i++) { cnt[i] = (i * 37) % 1000; val[i] = i % 5 === 0 ? 0 : 1; }
    runners['w16-schedgen-rules'] = {
      size: n, unit: 'cols',
      runWasm: () => wasmSchedgenRulesRankCols(cnt, val, 14),
      runJs: () => {
        const idxs: number[] = []; for (let i = 0; i < n; i++) if (val[i]) idxs.push(i);
        idxs.sort((a, b) => cnt[b] - cnt[a] || a - b);
        return Uint32Array.from(idxs.slice(0, 14));
      },
      check: (w, j) => eqArr(w as Uint32Array, j as Uint32Array, 0),
    };
  }

  {
    const n = 4000;
    const z = new Uint8Array(n), o = new Uint8Array(n).fill(1), dur = new Float64Array(n).fill(480);
    const esW = new Float64Array(n), ddW = new Float64Array(n), esMs = new Float64Array(n), es0 = new Float64Array(n).fill(NaN);
    const toOff = new Uint32Array(n + 1), lOrig = new Int32Array(n), lFrom = new Uint32Array(n), lType = new Uint8Array(n);
    const lShW = new Float64Array(n), lShMs = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      esW[i] = i * 480; esMs[i] = i * 86400000; toOff[i] = i;
      lOrig[i] = i; lFrom[i] = i > 0 ? i - 1 : 0; lShW[i] = i > 0 ? i * 480 : -1; lShMs[i] = esMs[i];
    }
    toOff[n] = n;
    runners['w16-spider-delay'] = {
      size: n, unit: 'tasks',
      runWasm: () => wasmSpiderDelayFindDrivers(z, z, z, o, o, dur, esW, ddW, esMs, es0, z, toOff, lOrig, lFrom, lType, lShW, lShMs, 0),
      runJs: () => {
        const out = new Int32Array(n).fill(-1);
        for (let i = 0; i < n; i++) {
          let best = -1;
          for (let k = toOff[i]; k < toOff[i + 1]; k++) if (lShW[k] === esW[i]) best = lOrig[k];
          out[i] = best;
        }
        return out;
      },
      check: (w, j) => eqArr(w as Int32Array, j as Int32Array, 0),
    };
  }

  {
    const n = 8000, k = 4;
    const off = new Uint32Array(n + 1), sw = new Float64Array(n * k), sd = new Float64Array(n * k);
    for (let i = 0; i < n; i++) {
      off[i] = i * k;
      for (let j = 0; j < k; j++) { sw[i * k + j] = 25; sd[i * k + j] = ((i + j) % 11) / 10; }
    }
    off[n] = n * k;
    runners['w16-progress-credit'] = {
      size: n, unit: 'rows',
      runWasm: () => wasmProgressCreditBatch(off, sw, sd),
      runJs: () => {
        const out = new Float64Array(n);
        for (let i = 0; i < n; i++) {
          let s = 0;
          for (let j = off[i]; j < off[i + 1]; j++) s += sw[j] * Math.max(0, Math.min(1, sd[j]));
          out[i] = Math.round(s * 10) / 10;
        }
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array),
    };
  }

  {
    const na = 2000, nr = 12;
    const st = new Uint8Array(na * nr);
    for (let i = 0; i < na * nr; i++) st[i] = (i * 13) % 3;
    runners['w16-forensics-history'] = {
      size: na, unit: 'acts',
      runWasm: () => wasmForensicsSnapshotMatrix(na, nr, st),
      runJs: () => {
        const cnt = new Int32Array(nr), rows: number[] = []; let nAct = 0;
        for (let a = 0; a < na; a++) {
          let any = false;
          for (let r = 0; r < nr; r++) if (st[a * nr + r] === 2) { any = true; break; }
          if (!any) continue;
          nAct++; rows.push(a);
          for (let r = 0; r < nr; r++) {
            const c = st[a * nr + r]; if (c === 2) cnt[r]++;
            rows.push(r === 0 ? 0 : c === 2 && st[a * nr + r - 1] !== 2 ? 1 : c !== 2 && st[a * nr + r - 1] === 2 ? 2 : 0);
          }
        }
        return Int32Array.from([nAct, ...cnt, ...rows]);
      },
      check: (w, j) => eqArr(w as Int32Array, j as Int32Array, 0),
    };
  }

  {
    const na = 6000, np = 30;
    const pf = new Int32Array(na), ph = new Int32Array(na), s = new Int32Array(na), e = new Int32Array(na), rk = new Uint32Array(na);
    for (let i = 0; i < na; i++) { pf[i] = i % np; ph[i] = i % 8; s[i] = (i % 50) * 2; e[i] = s[i] + 10; rk[i] = i; }
    const rb = new Uint8Array([0, 6, 7, 5, 3, 3]), ra = new Uint8Array([6, 7, 5, 4, 1, 2]), rg = new Int32Array(6);
    runners['w16-xlg-sequence'] = {
      size: na, unit: 'acts',
      runWasm: () => wasmXlgSequenceCheck(np, pf, ph, s, e, rk, rb, ra, rg, new Int32Array(0), new Uint8Array(0), new Uint8Array(0), new Uint8Array(0), new Int32Array(0)),
      runJs: () => {
        const bb = new Int32Array(np * 8).fill(-1), ba = new Int32Array(np * 8).fill(-1);
        for (let i = 0; i < na; i++) {
          const sl = pf[i] * 8 + ph[i];
          if (bb[sl] < 0 || e[i] > e[bb[sl]] || (e[i] === e[bb[sl]] && rk[i] < rk[bb[sl]])) bb[sl] = i;
          if (ba[sl] < 0 || s[i] < s[ba[sl]] || (s[i] === s[ba[sl]] && rk[i] < rk[ba[sl]])) ba[sl] = i;
        }
        const out = [na, 0];
        for (let p = 0; p < np; p++) for (let r = 0; r < 6; r++) {
          const bi = bb[p * 8 + rb[r]], ai = ba[p * 8 + ra[r]];
          if (bi >= 0 && ai >= 0 && s[ai] < e[bi]) out.push(p, r, bi, ai, e[bi] - s[ai], 0);
        }
        return Int32Array.from(out);
      },
      check: (w, j) => eqArr(w as Int32Array, j as Int32Array, 0),
    };
  }

  {
    const ns = 10000;
    const ops = new Uint8Array([1, 1, 5, 0, 4]), args = new Uint32Array([0, 1, 0, 0, 0]), consts = new Float64Array([1.25]);
    const mat = new Float64Array(ns * 2);
    for (let i = 0; i < ns; i++) { mat[i * 2] = 100 + (i % 500); mat[i * 2 + 1] = 2 + (i % 8); }
    runners['w16-alice-formula'] = {
      size: ns, unit: 'sets',
      runWasm: () => wasmAliceFormulaRange(ops, args, consts, ns, 2, mat),
      runJs: () => {
        let mn = Infinity, mx = -Infinity;
        for (let i = 0; i < ns; i++) { const v = (mat[i * 2] / mat[i * 2 + 1]) * 1.25; if (v < mn) mn = v; if (v > mx) mx = v; }
        return Float64Array.from([mn, mx]);
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array),
    };
  }

  {
    const na = 400, nr = 4, to = 300;
    const s = new Int32Array(na), f = new Int32Array(na), cal = new Uint32Array(na).fill(0xffffffff);
    const req = new Float64Array(na * nr), lim = new Float64Array([20, 20, 20, 20]);
    for (let i = 0; i < na; i++) { s[i] = i % 250; f[i] = s[i] + 15; for (let r = 0; r < nr; r++) req[i * nr + r] = (i + r) % 3; }
    runners['w16-gen-level-range'] = {
      size: na, unit: 'acts',
      runWasm: () => wasmGenLevelRangePeaks(0, to, s, f, cal, new Uint32Array([0]), new Uint8Array(0), nr, req, lim, new Uint8Array(0)),
      runJs: () => {
        const pk = new Float64Array(nr); let hf = 0, ht = -1, hr = -1, hx = 0;
        for (let t = 0; t < to; t++) {
          for (let r = 0; r < nr; r++) {
            let u = 0;
            for (let a = 0; a < na; a++) if (s[a] <= t && t < f[a]) u += req[a * nr + r];
            if (u > pk[r]) pk[r] = u;
            if (!hf && u > lim[r]) { hf = 1; ht = t; hr = r; hx = u - lim[r]; }
          }
        }
        return Float64Array.from([...pk, hf, ht, hr, hx]);
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array),
    };
  }

  {
    const nl = 20, ns = 10000;
    const kf = new Float64Array(nl), kt = new Float64Array(nl).fill(50), jl = new Float64Array(nl).fill(12.2);
    const sl = new Uint32Array(ns), sd = new Float64Array(ns), sj = new Float64Array(ns);
    for (let i = 0; i < ns; i++) { sl[i] = i % nl; sd[i] = i % 100; sj[i] = 10 + (i % 5); }
    runners['w16-xlg-plv-kp'] = {
      size: ns, unit: 'shifts',
      runWasm: () => wasmXlgPlvKpStrip(kf, kt, jl, sl, sd, sj, new Uint32Array(0), new Float64Array(0), new Float64Array(0), new Float64Array(0), 50 * 1440),
      runJs: () => {
        const laid = new Float64Array(nl);
        for (let i = 0; i < ns; i++) if (sd[i] * 1440 < 50 * 1440) laid[sl[i]] += sj[i];
        const out = new Float64Array(nl * 4);
        for (let l = 0; l < nl; l++) {
          const kp = Math.round(Math.min(kt[l], kf[l] + laid[l] * jl[l] / 1000) * 1000) / 1000;
          out.set([laid[l], kp, kt[l], 0], l * 4);
        }
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array),
    };
  }

  {
    const n = 6000;
    const lr = new Uint32Array(n), jts = new Float64Array(n), lens = new Float64Array(n);
    for (let i = 0; i < n; i++) { lr[i] = i % 4; jts[i] = (n - i); lens[i] = 12.1 + (i % 3) * 0.1; }
    runners['w16-xlg-plv-tally'] = {
      size: n, unit: 'joints',
      runWasm: () => wasmXlgPlvTallyCum(lr, jts, lens, 12.2),
      runJs: () => {
        const ord = Array.from({ length: n }, (_, i) => i).sort((a, b) => lr[a] - lr[b] || jts[a] - jts[b]);
        const cum = [0, 0, 0, 0], out = new Float64Array(n * 3);
        for (let k = 0; k < n; k++) {
          const i = ord[k]; cum[lr[i]] += lens[i];
          out[k * 3] = i; out[k * 3 + 1] = Math.round(cum[lr[i]]) / 1000; out[k * 3 + 2] = Math.round(jts[i] * 12.2) / 1000;
        }
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array),
    };
  }

  {
    const n = 12000, nc = 200;
    const sc = new Uint32Array(n), sq = new Float64Array(n), uc = new Float64Array(nc);
    for (let i = 0; i < n; i++) { sc[i] = i % nc; sq[i] = 1 + (i % 10); }
    for (let c = 0; c < nc; c++) uc[c] = 10 + c;
    runners['w16-gen-cost-versions'] = {
      size: n, unit: 'rows',
      runWasm: () => wasmGenCostVersionRollup(nc, sc, sq, uc),
      runJs: () => {
        const out = new Float64Array(nc + 1);
        for (let i = 0; i < n; i++) out[sc[i]] += sq[i];
        let tot = 0; for (let c = 0; c < nc; c++) tot += out[c] * uc[c];
        out[nc] = Math.round(tot * 100) / 100;
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array),
    };
  }

  {
    const n = 8000;
    const op = new Uint8Array(n), tf = new Float64Array(n), dur = new Float64Array(n);
    for (let i = 0; i < n; i++) { op[i] = i % 3 === 0 ? 0 : 1; tf[i] = i % 4 === 0 ? 0 : 3; dur[i] = (i * 17) % 100; }
    runners['w16-forensics-recovery'] = {
      size: n, unit: 'acts',
      runWasm: () => wasmForensicsRecoveryCritRank(op, tf, dur),
      runJs: () => {
        const idxs: number[] = []; for (let i = 0; i < n; i++) if (op[i] && tf[i] === 0) idxs.push(i);
        idxs.sort((a, b) => dur[b] - dur[a] || a - b);
        return Uint32Array.from(idxs);
      },
      check: (w, j) => eqArr(w as Uint32Array, j as Uint32Array, 0),
    };
  }

  {
    const nv = 20, ns = 4000;
    const sv = new Uint32Array(ns), ss = new Int32Array(ns), se = new Int32Array(ns);
    for (let i = 0; i < ns; i++) { sv[i] = i % nv; ss[i] = (i % 500) * 2; se[i] = ss[i] + 5; }
    runners['w16-forensics-spread'] = {
      size: ns, unit: 'spans',
      runWasm: () => wasmForensicsSpreadUnion(nv, sv, ss, se),
      runJs: () => {
        const out = new Int32Array(nv * 4 + 1); let tot = 0;
        for (let v = 0; v < nv; v++) {
          const days = new Set<number>(); let cnt = 0;
          for (let i = 0; i < ns; i++) if (sv[i] === v) { cnt++; for (let d = ss[i]; d <= se[i]; d++) days.add(d); }
          const arr = [...days].sort((a, b) => a - b);
          tot += arr.length; out.set([arr.length, cnt, arr[0] ?? 0, arr[arr.length - 1] ?? 0], v * 4);
        }
        out[nv * 4] = tot;
        return out;
      },
      check: (w, j) => eqArr(w as Int32Array, j as Int32Array, 0),
    };
  }

  {
    const n = 15000;
    const cw = new Float64Array(n);
    for (let i = 0; i < n; i++) cw[i] = (i % 20) - 5;
    runners['w16-reports-ld-share'] = {
      size: n, unit: 'acts',
      runWasm: () => wasmReportsLdShareBatch(cw, 2500, 1, 50000000),
      runJs: () => {
        const out = new Float64Array(n + 1); let sum = 0;
        for (let i = 0; i < n; i++) { const v = Math.max(0, cw[i]) * 2500; out[i] = v; sum += v; }
        out[n] = Math.min(sum, 50000000);
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array),
    };
  }

  {
    const lv = 10, ns = 20, nr = 20, qtys = new Float64Array([1000, 2000]);
    runners['w16-alice-zones'] = {
      size: lv * ns * nr, unit: 'elems',
      runWasm: () => wasmAliceZonesGrid(lv, ns, nr, qtys),
      runJs: () => {
        const out = new Float64Array(2 + lv * ns * nr * 4);
        out[0] = 50; out[1] = 100;
        let idx = 2;
        for (let k = 0; k < lv; k++) for (let s = 0; s < ns; s++) for (let r = 0; r < nr; r++) {
          const sup = r > 0 ? k * ns * nr + s * nr + (r - 1) : k > 0 ? (k - 1) * ns * nr + s * nr + (nr - 1) : -1;
          out[idx++] = k + 1; out[idx++] = s; out[idx++] = r; out[idx++] = sup;
        }
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array),
    };
  }

  {
    const nt = 4000, k = 3;
    const off = new Uint32Array(nt + 1), tb = new Uint8Array(nt * k), q = new Float64Array(nt * k), dout = new Float64Array(nt * k), cr = new Float64Array(nt * k), uc = new Float64Array(nt * k);
    const md = new Uint8Array(nt).fill(1), days = new Float64Array(nt).fill(5);
    for (let t = 0; t < nt; t++) {
      off[t] = t * k;
      for (let j = 0; j < k; j++) { tb[t * k + j] = j === 2 ? 1 : 0; q[t * k + j] = 100; dout[t * k + j] = 25; cr[t * k + j] = 1; uc[t * k + j] = 50; }
    }
    off[nt] = nt * k;
    runners['w16-gen-task-acts'] = {
      size: nt, unit: 'tasks',
      runWasm: () => wasmGenTaskActsBatch(off, tb, q, dout, cr, uc, md, days, 1),
      runJs: () => {
        const out = new Float64Array(nt * 5);
        for (let t = 0; t < nt; t++) {
          let raw = 0, qc = 0, tc = 0;
          for (let j = off[t]; j < off[t + 1]; j++) if (!tb[j]) raw += q[j] / dout[j] / Math.max(1, cr[j]);
          const d = Math.max(1, Math.ceil(raw - 1e-9));
          for (let j = off[t]; j < off[t + 1]; j++) if (tb[j]) tc += uc[j] * d; else qc += q[j] * uc[j];
          out.set([raw, d, qc, tc, qc + tc], t * 5);
        }
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array),
    };
  }

  {
    const n = 3000;
    const dph = new Uint8Array(n), swNo = new Uint8Array(n), prob = new Float64Array(n), forced = new Uint8Array(n);
    const lf = new Uint32Array(n - 1), lt = new Uint32Array(n - 1), lc = new Uint8Array(n - 1);
    dph[0] = 1;
    for (let i = 0; i < n - 1; i++) { lf[i] = i; lt[i] = i + 1; lc[i] = i === 0 ? 3 : 0; }
    runners['w16-parity-branches'] = {
      size: n, unit: 'acts',
      runWasm: () => wasmParityBranchState(dph, swNo, prob, forced, 0, 0, 50, lf, lt, lc),
      runJs: () => {
        const out = new Uint8Array(n * 2 + (n - 1) * 2);
        out[0] = 1;
        for (let i = 1; i < n; i++) out[n + i] = 1;
        for (let k = 1; k < n - 1; k++) out[2 * n + k] = 1;
        return out;
      },
      check: (w, j) => eqArr(w as Uint8Array, j as Uint8Array, 0),
    };
  }

  {
    const n = 10000;
    const cont = new Uint8Array(n).fill(1), hrs = new Float64Array(n), ch = new Float64Array(n).fill(8), rq = new Float64Array(n).fill(2);
    for (let i = 0; i < n; i++) hrs[i] = 6 + (i % 10);
    runners['w16-alice-operations'] = {
      size: n, unit: 'acts',
      runWasm: () => wasmAliceOperationsBatch(cont, hrs, ch, 8, 10, rq),
      runJs: () => {
        const out = new Float64Array(n * 3 + 1); let tot = 0;
        for (let i = 0; i < n; i++) {
          const w = hrs[i] > 8 ? 1 : 0, d = Math.max(0, Math.ceil(hrs[i] / 10 - 1e-6)), p = Math.max(0, hrs[i] - d * 8) * 2;
          tot += p; out[i * 3] = w; out[i * 3 + 1] = d; out[i * 3 + 2] = p;
        }
        out[n * 3] = tot;
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array),
    };
  }

  {
    const n = 15000;
    const sf = new Float64Array(n), sc = new Float64Array(n);
    for (let i = 0; i < n; i++) { sf[i] = 90 + (i % 30); sc[i] = 45000 + i * 1.37; }
    runners['w16-alice-whatif'] = {
      size: n, unit: 'scens',
      runWasm: () => wasmAliceWhatifCompareBatch(100, 50000, sf, sc),
      runJs: () => {
        const out = new Float64Array(n * 2);
        for (let i = 0; i < n; i++) { out[i * 2] = sf[i] - 100; out[i * 2 + 1] = Math.round((sc[i] - 50000) * 100) / 100; }
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array),
    };
  }

  {
    const na = 5000, nr = 15000;
    const aReq = new Uint8Array(na), rAct = new Int32Array(nr), rK = new Uint8Array(nr), rA = new Uint8Array(nr), rT = new Uint8Array(nr), rD = new Uint8Array(nr);
    for (let i = 0; i < na; i++) aReq[i] = i % 3 === 0 ? 1 : 0;
    for (let i = 0; i < nr; i++) { rAct[i] = i % na; rK[i] = (i % 2) + 1; rA[i] = 1; rT[i] = i % 4 === 0 ? 1 : 0; rD[i] = i % 5 === 0 ? 1 : 0; }
    runners['w16-schedgen-apply'] = {
      size: nr, unit: 'rows',
      runWasm: () => wasmSchedgenApplyPlan(aReq, rAct, rK, rA, rT, rD),
      runJs: () => {
        const out = new Uint8Array(nr);
        for (let i = 0; i < nr; i++) {
          const a = rAct[i];
          if (rK[i] === 1 && rA[i] && !aReq[a]) out[i] = 1;
          else if (rK[i] === 2 && rT[i] && !rD[i]) out[i] = 2;
        }
        return out;
      },
      check: (w, j) => eqArr(w as Uint8Array, j as Uint8Array, 0),
    };
  }

  {
    const n = 12000;
    const jts = new Float64Array(n), jl = new Float64Array(n).fill(12.2), kpd = new Float64Array(n), sd = new Float64Array(n).fill(300), sl = new Float64Array(n);
    for (let i = 0; i < n; i++) { jts[i] = i + 1; kpd[i] = (i + 1) * 0.012; sl[i] = 280 + (i % 40); }
    runners['w16-xlg-plv-cross'] = {
      size: n, unit: 'rows',
      runWasm: () => wasmXlgPlvCrossings(jts, jl, kpd, sd, sl),
      runJs: () => {
        const out = new Float64Array(n * 3);
        for (let i = 0; i < n; i++) {
          const kp = Math.round(jts[i] * jl[i]) / 1000;
          out[i * 3] = kp; out[i * 3 + 1] = Math.round((kp - kpd[i]) * 1000); out[i * 3 + 2] = sl[i] < sd[i] ? 1 : 0;
        }
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array),
    };
  }

  {
    const n = 6000;
    const bs = new Float64Array(n), bf = new Float64Array(n), bfb = new Float64Array(n).fill(5);
    const cs = new Float64Array(n), cf = new Float64Array(n), cfb = new Float64Array(n).fill(7);
    const bc = new Uint32Array(n), cc = new Uint32Array(n), off = new Uint32Array([0, 200]), ib = Int32Array.from({ length: 200 }, (_, i) => i);
    const fv = new Float64Array(n);
    for (let i = 0; i < n; i++) { bs[i] = i % 100; bf[i] = bs[i] + 5; cs[i] = bs[i]; cf[i] = bs[i] + 7; fv[i] = (i % 15) - 4; }
    runners['w16-forensics-asbuilt'] = {
      size: n, unit: 'acts',
      runWasm: () => wasmForensicsAsbuiltBatch(bs, bf, bfb, cs, cf, cfb, bc, cc, off, ib, fv),
      runJs: () => {
        const durs = new Float64Array(n * 2), slip: number[] = [];
        for (let i = 0; i < n; i++) { durs[i * 2] = ib[bf[i]] - ib[bs[i]]; durs[i * 2 + 1] = ib[cf[i]] - ib[cs[i]]; if (fv[i] > 0) slip.push(i); }
        slip.sort((a, b) => fv[b] - fv[a] || a - b);
        return Float64Array.from([...durs, slip.length, ...slip]);
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array),
    };
  }

  const results: SlvBenchResultRow[] = [];
  for (const c of meta.cases) {
    const spec = runners[c.id];
    if (!spec) continue;
    let wOut: unknown = null;
    let jOut: unknown = null;
    for (let i = 0; i < warmup; i++) spec.runWasm();
    const wSamples: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = now();
      wOut = spec.runWasm();
      wSamples.push(Math.max(0, now() - t0));
    }
    const tJs0 = now();
    jOut = spec.runJs();
    const jsMs = Math.max(0.001, now() - tJs0);
    const stats = makeStats(wSamples);
    const speedup = stats.medianMs > 0 ? r3(jsMs / stats.medianMs) : 1;
    const parityOk = spec.check(wOut, jOut);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const throughput = sec > 0 ? r3(spec.size / sec) : 0;
    results.push({
      id: c.id, suiteId: 'analysis-w16', label: c.label, fixture: c.fixture, size: spec.size, sizeUnit: spec.unit,
      warmup, runs, stats, throughput, throughputUnit: `${spec.unit}/s`, budgetMs: c.budgetMs,
      parityOk, parityLabel: parityOk ? `EXACT · ${speedup}x` : 'MISMATCH',
      digest: { wasmMs: stats.medianMs, jsMs: r3(jsMs), speedup, parityOk },
    });
  }
  return results;
}

export async function runAnalysisW17Suite(opts: SlvBenchOptions = {}): Promise<SlvBenchResultRow[]> {
  const now = opts.now || defaultNow;
  const warmup = Math.max(0, opts.warmup ?? 1);
  const runs = Math.max(1, opts.runs ?? 3);
  const meta = SLV_SUITE_META['analysis-w17'];
  if (!engineApi.enabled()) {
    return meta.cases.map((c) => ({
      id: c.id, suiteId: 'analysis-w17', label: c.label, fixture: c.fixture, size: c.n || 0, sizeUnit: 'ops',
      warmup, runs, stats: makeStats([]), throughput: 0, throughputUnit: 'ops/s', budgetMs: c.budgetMs,
      parityOk: false, parityLabel: 'WASM_DISABLED', digest: { error: 'WASM disabled' },
    }));
  }

  const eqArr = (a: ArrayLike<number> | null, b: ArrayLike<number>, eps = 1e-9): boolean => {
    if (!a || a.length !== b.length) return false;
    for (let i = 0; i < b.length; i++) {
      if (Number.isNaN(b[i])) { if (!Number.isNaN(a[i])) return false; }
      else if (Math.abs(a[i] - b[i]) > eps) return false;
    }
    return true;
  };
  const runners: Record<string, { size: number; unit: string; runWasm: () => unknown; runJs: () => unknown; check: (w: unknown, j: unknown) => boolean }> = {};

  {
    const n = 6000, nr = 16;
    const elig = Uint8Array.from({ length: n }, (_, i) => (i % 8 === 0 ? 0 : 1));
    const dur = Float64Array.from({ length: n }, (_, i) => 4 + (i % 20));
    const rOff = new Uint32Array(n + 1);
    const rr = new Uint32Array(n * 2), rq = new Float64Array(n * 2);
    for (let i = 0; i < n; i++) { rr[i * 2] = i % nr; rq[i * 2] = 2 + (i % 4); rr[i * 2 + 1] = (i + 3) % nr; rq[i * 2 + 1] = 1 + (i % 3); rOff[i + 1] = (i + 1) * 2; }
    const isCrew = Uint8Array.from({ length: nr }, (_, r) => (r % 4 === 0 ? 0 : 1));
    const cap = Float64Array.from({ length: nr }, (_, r) => 6 + (r % 5));
    runners['w17-alice-autoparam'] = {
      size: n, unit: 'acts',
      runWasm: () => wasmAliceAutoparamModes(elig, dur, rOff, rr, rq, isCrew, cap),
      runJs: () => {
        const out: number[] = [0]; let added = 0;
        for (let i = 0; i < n; i++) {
          if (!elig[i] || !(dur[i] > 0)) continue;
          let br = -1, bq = 0;
          for (let k = rOff[i]; k < rOff[i + 1]; k++) { const r = rr[k], q = rq[k]; if (q >= 1 && isCrew[r] && q > bq) { bq = q; br = r; } }
          if (br < 0) continue;
          const cp = cap[br] || bq; let em = false;
          for (let k = Math.max(1, Math.ceil(bq / 2)); k <= Math.min(cp, 2 * bq); k++) {
            if (k !== bq) { out.push(i, br, k, Math.max(1, Math.ceil((dur[i] * bq) / k))); em = true; }
          }
          if (em) added++;
        }
        out[0] = added; return Float64Array.from(out);
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array, 1e-9),
    };
  }
  {
    const m = 20000, nr = 32;
    const rr = Uint32Array.from({ length: m }, (_, i) => i % nr);
    const rq = Float64Array.from({ length: m }, (_, i) => 1 + (i % 7));
    runners['w17-alice-crews'] = {
      size: m, unit: 'reqs',
      runWasm: () => wasmAliceCrewsBounds(nr, rr, rq),
      runJs: () => {
        const out = new Float64Array(nr * 2);
        for (let i = 0; i < m; i++) { const b = rr[i] * 2; if (rq[i] > out[b]) out[b] = rq[i]; out[b + 1] += rq[i]; }
        for (let r = 0; r < nr; r++) if (out[r * 2] > out[r * 2 + 1]) out[r * 2 + 1] = out[r * 2];
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array, 1e-9),
    };
  }
  {
    const n = 8000, nr = 16;
    const elig = Uint8Array.from({ length: n }, (_, i) => (i % 9 === 0 ? 0 : 1));
    const dur = Float64Array.from({ length: n }, (_, i) => 3 + (i % 15));
    const qty = Float64Array.from({ length: n }, (_, i) => 50 + (i % 300));
    const rOff = new Uint32Array(n + 1);
    const rr = new Uint32Array(n * 2), rq = new Float64Array(n * 2);
    for (let i = 0; i < n; i++) { rr[i * 2] = i % nr; rq[i * 2] = 1 + (i % 4); rr[i * 2 + 1] = (i + 5) % nr; rq[i * 2 + 1] = 2 + (i % 3); rOff[i + 1] = (i + 1) * 2; }
    const rate = Float64Array.from({ length: nr }, (_, r) => 5 + r * 2);
    const isCrew = Uint8Array.from({ length: nr }, (_, r) => (r % 5 === 0 ? 0 : 1));
    runners['w17-alice-ratedur'] = {
      size: n, unit: 'acts',
      runWasm: () => wasmAliceRatedurBatch(elig, dur, qty, rOff, rr, rq, rate, isCrew, 5),
      runJs: () => {
        const out = new Float64Array(n);
        for (let i = 0; i < n; i++) {
          if (!elig[i] || !(dur[i] > 0)) { out[i] = dur[i]; continue; }
          let br = -1, bq = 0;
          for (let k = rOff[i]; k < rOff[i + 1]; k++) { const r = rr[k], q = rq[k]; if (q >= 1 && isCrew[r] && rate[r] > 0 && q > bq) { bq = q; br = r; } }
          out[i] = br >= 0 && qty[i] > 0 ? Math.max(5, Math.ceil(qty[i] / (rate[br] * bq) / 5 - 1e-9) * 5) : dur[i];
        }
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array, 1e-9),
    };
  }
  {
    const n = 25000;
    const days = Float64Array.from({ length: n }, (_, i) => (i % 13 === 0 ? 0 : (i % 97) * 0.37));
    runners['w17-alice-roundup'] = {
      size: n, unit: 'days',
      runWasm: () => wasmAliceRoundUpDaysBatch(days, 5),
      runJs: () => Float64Array.from(days, (d) => (!(d > 0) ? 0 : Math.max(5, Math.ceil(d / 5 - 1e-9) * 5))),
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array, 1e-9),
    };
  }
  {
    const n = 12000, span = 4000;
    const wf = Int32Array.from({ length: n }, (_, i) => (i * 7) % (span - 10));
    const wt = Int32Array.from({ length: n }, (_, i) => wf[i] + (i % 5));
    runners['w17-gantt-overload'] = {
      size: n, unit: 'wins',
      runWasm: () => wasmGanttOverloadRects(span, wf, wt, 4.5),
      runJs: () => {
        const flags = new Uint8Array(span + 2);
        for (let i = 0; i < n; i++) for (let d = wf[i]; d <= wt[i]; d++) flags[d] = 1;
        const out: number[] = []; let s = -1;
        for (let d = 0; d < flags.length; d++) {
          if (flags[d] && s < 0) s = d;
          if (!flags[d] && s >= 0) { const a = s, b = d - 1; out.push(a, b, +(a * 4.5).toFixed(1), Math.max(2, +((b - a + 1) * 4.5).toFixed(1))); s = -1; }
        }
        return Float64Array.from(out);
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array, 1e-9),
    };
  }
  {
    const n = 20000;
    const dur = Float64Array.from({ length: n }, (_, i) => (i % 10 === 0 ? 0 : 1 + (i % 20)));
    const done = Uint8Array.from({ length: n }, (_, i) => (i % 5 === 0 ? 1 : 0));
    const target = Float64Array.from({ length: n }, (_, i) => 10 + (i % 20));
    const remain = Float64Array.from({ length: n }, (_, i) => i % 10);
    const ownP = Float64Array.from({ length: n }, (_, i) => (i % 3 === 0 ? NaN : i % 101));
    const p6P = Float64Array.from({ length: n }, (_, i) => (i % 4 === 0 ? NaN : (i * 7) % 101));
    const bac = Float64Array.from({ length: n }, (_, i) => (i % 6 === 0 ? 0 : 1000));
    runners['w17-gantt-progress'] = {
      size: n, unit: 'acts',
      runWasm: () => wasmGanttProgressPctBatch(dur, done, target, remain, ownP, p6P, bac, 0),
      runJs: () => {
        const out = new Float64Array(n);
        for (let i = 0; i < n; i++) {
          if (dur[i] === 0) { out[i] = done[i] ? 100 : 0; continue; }
          const o = Number.isFinite(ownP[i]) ? Math.max(0, Math.min(100, ownP[i])) : NaN;
          out[i] = Number.isFinite(o) ? o : Number.isFinite(p6P[i]) ? Math.max(0, Math.min(100, p6P[i])) : done[i] ? 100 : NaN;
        }
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array, 1e-9),
    };
  }
  {
    const nr = 50000, q = 10000;
    const tops = new Float64Array(nr + 1);
    for (let i = 0; i < nr; i++) tops[i + 1] = tops[i] + (24 + (i % 3) * 6);
    const st = Float64Array.from({ length: q }, (_, i) => (i * 113) % tops[nr]);
    const vh = Float64Array.from({ length: q }, () => 720);
    runners['w17-gantt-rowwindow'] = {
      size: q, unit: 'queries',
      runWasm: () => wasmGanttRowWindowBatch(tops, st, vh, 12),
      runJs: () => {
        const out = new Float64Array(q * 4);
        const at = (y: number) => { let lo = 0, hi = nr; while (lo < hi) { const m = (lo + hi) >> 1; if (tops[m + 1] <= y) lo = m + 1; else hi = m; } return lo; };
        for (let i = 0; i < q; i++) {
          const fr = Math.max(0, at(st[i]) - 12), to = Math.max(fr, Math.min(nr, at(st[i] + vh[i] - 1) + 13));
          out[i * 4] = fr; out[i * 4 + 1] = to; out[i * 4 + 2] = tops[fr]; out[i * 4 + 3] = tops[nr] - tops[to];
        }
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array, 1e-9),
    };
  }
  {
    const n = 25000;
    const hrs = Float64Array.from({ length: n }, (_, i) => (i % 11 === 0 ? 0 : (i % 200) * 0.5));
    runners['w17-gen-units'] = {
      size: n, unit: 'hours',
      runWasm: () => wasmGenUnitsToDaysBatch(hrs, 8),
      runJs: () => Float64Array.from(hrs, (h) => (h > 0 ? Math.max(1, Math.ceil(h / 8 - 1e-9)) : 0)),
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array, 1e-9),
    };
  }
  {
    const n = 25000;
    const ts = Float64Array.from({ length: n }, (_, i) => 1700000000000 + i * 123456);
    const ns = Float64Array.from({ length: n }, (_, i) => (i % 40) - 10);
    runners['w17-lag-calendar'] = {
      size: n, unit: 'ops',
      runWasm: () => wasmParityElapsedAddBatch(ts, ns, 60000),
      runJs: () => Float64Array.from(ts, (t, i) => (Math.floor(t / 60000) + ns[i]) * 60000),
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array, 1e-9),
    };
  }
  {
    const n = 15000, zero = 1704067200000;
    const st = Uint8Array.from({ length: n }, (_, i) => i % 3);
    const dur = Float64Array.from({ length: n }, (_, i) => (1 + (i % 20)) * 480);
    const hpd = Float64Array.from({ length: n }, () => 8);
    const asMs = Float64Array.from({ length: n }, (_, i) => (i % 4 === 0 ? NaN : zero + (i % 30) * 86400000));
    const aeMs = Float64Array.from({ length: n }, (_, i) => (i % 5 === 0 ? NaN : zero + (i % 30 + 4) * 86400000));
    runners['w17-msp-progress'] = {
      size: n, unit: 'tasks',
      runWasm: () => wasmParityMspPresentBatch(zero, st, dur, hpd, asMs, aeMs),
      runJs: () => {
        const out = new Float64Array(n * 3);
        for (let i = 0; i < n; i++) {
          if (st[i] === 0) { out[i * 3] = NaN; out[i * 3 + 1] = NaN; out[i * 3 + 2] = NaN; continue; }
          out[i * 3] = dur[i] / (60 * hpd[i]);
          const aS = Number.isFinite(asMs[i]) ? Math.max(0, Math.floor((asMs[i] - zero) / 86400000)) : NaN;
          const aF = Number.isFinite(aeMs[i]) ? (Number.isFinite(aS) ? Math.max(aS, Math.ceil((aeMs[i] - zero) / 86400000)) : Math.ceil((aeMs[i] - zero) / 86400000)) : NaN;
          out[i * 3 + 1] = aS; out[i * 3 + 2] = aF;
        }
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array, 1e-9),
    };
  }
  {
    const n = 20000;
    const u = Float64Array.from({ length: n }, (_, i) => (i % 7 === 0 ? NaN : (i % 100) * 60));
    const hpd = Float64Array.from({ length: n }, (_, i) => 8 + (i % 3) * 2);
    runners['w17-rsc-drag-core'] = {
      size: n, unit: 'tasks',
      runWasm: () => wasmParityRscDragMap(60000, u, hpd),
      runJs: () => {
        const out = new Float64Array(n * 2), U = 3600000 / 60000;
        for (let i = 0; i < n; i++) {
          if (!Number.isFinite(u[i])) { out[i * 2] = NaN; out[i * 2 + 1] = NaN; continue; }
          const h = u[i] / U; out[i * 2] = h; out[i * 2 + 1] = h / hpd[i];
        }
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array, 1e-9),
    };
  }
  {
    const nt = 4000, nc = 4, nr = 20, nAsg = 4000, nRc = 60;
    const taskHrs = Float64Array.from({ length: nt }, (_, i) => 8 + (i % 40));
    const acC = Uint32Array.from({ length: nt }, (_, i) => i % nc);
    const acT = Uint32Array.from({ length: nt }, (_, i) => i);
    const acF = Float64Array.from({ length: nt }, (_, i) => 100 + (i % 50));
    const acH = Float64Array.from({ length: nt }, (_, i) => 5 + (i % 10));
    const rcC = Uint32Array.from({ length: nRc }, (_, i) => i % nc);
    const rcR = Uint32Array.from({ length: nRc }, (_, i) => i % nr);
    const rcH = Float64Array.from({ length: nRc }, (_, i) => 10 + (i % 15));
    const asgR = Uint32Array.from({ length: nAsg }, (_, i) => i % nr);
    const asgT = Uint32Array.from({ length: nAsg }, (_, i) => i % nt);
    const asgN = Float64Array.from({ length: nAsg }, (_, i) => 1 + (i % 3));
    runners['w17-spider-limits'] = {
      size: nt, unit: 'tasks',
      runWasm: () => wasmParitySpiderCostLimitsAgg(nt, nc, nr, taskHrs, acC, acT, acF, acH, rcC, rcR, rcH, asgR, asgT, asgN),
      runJs: () => {
        const out = new Float64Array((nc + 1) * nt);
        for (let i = 0; i < nt; i++) out[acC[i] * nt + acT[i]] += acF[i] + acH[i] * taskHrs[acT[i]];
        for (let i = 0; i < nRc; i++) for (let j = 0; j < nAsg; j++) if (asgR[j] === rcR[i]) out[rcC[i] * nt + asgT[j]] += rcH[i] * taskHrs[asgT[j]] * asgN[j];
        for (let c = 0; c < nc; c++) for (let t = 0; t < nt; t++) out[nc * nt + t] += out[c * nt + t];
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array, 1e-6),
    };
  }
  {
    const n = 6000;
    const priors = Float64Array.from({ length: n }, (_, i) => (i % 5 === 0 ? NaN : (i * 13) % 50));
    const rates = Float64Array.from({ length: n }, (_, i) => (i % 7 === 0 ? NaN : (i * 17) % 120));
    runners['w17-spider-pools'] = {
      size: n, unit: 'members',
      runWasm: () => wasmParitySpiderPoolOrder(priors, rates),
      runJs: () => {
        const idx = Array.from({ length: n }, (_, i) => i);
        const at = (i: number) => (Number.isFinite(priors[i]) ? priors[i] : Infinity);
        const rt = (i: number) => (Number.isFinite(priors[i]) && Number.isFinite(rates[i]) ? rates[i] : Infinity);
        idx.sort((a, b) => at(a) - at(b) || rt(a) - rt(b) || a - b);
        return Uint32Array.from(idx);
      },
      check: (w, j) => eqArr(w as Uint32Array, j as Uint32Array, 0),
    };
  }
  {
    const n = 4000, nCal = 200;
    const taskCal = new Uint32Array(n);
    const calOff = Uint32Array.of(0, nCal);
    const calS = Float64Array.from({ length: nCal }, (_, k) => k * 86400000);
    const calE = Float64Array.from({ length: nCal }, (_, k) => k * 86400000 + 28800000);
    const es = Float64Array.from({ length: n }, (_, i) => (i % 150) * 86400000);
    const ef = Float64Array.from({ length: n }, (_, i) => ((i % 150) + 5) * 86400000);
    runners['w17-spider-project'] = {
      size: n, unit: 'tasks',
      runWasm: () => wasmParitySpiderProjectDuration(taskCal, es, ef, calOff, calS, calE),
      runJs: () => {
        const segs: Array<[number, number]> = [];
        for (let i = 0; i < n; i++) {
          let lo = 0, hi = nCal;
          while (lo < hi) { const m = (lo + hi) >> 1; if (calS[m] <= es[i]) lo = m + 1; else hi = m; }
          for (let k = Math.max(0, lo - 1); k < nCal && calS[k] < ef[i]; k++) {
            const a = Math.max(calS[k], es[i]), b = Math.min(calE[k], ef[i]);
            if (b > a) segs.push([a, b]);
          }
        }
        segs.sort((p, q) => p[0] - q[0]);
        let tot = 0, ca = segs[0][0], cb = segs[0][1];
        for (let i = 1; i < segs.length; i++) { if (segs[i][0] <= cb) cb = Math.max(cb, segs[i][1]); else { tot += cb - ca; ca = segs[i][0]; cb = segs[i][1]; } }
        return (tot + cb - ca) / 3600000;
      },
      check: (w, j) => Math.abs((w as number) - (j as number)) <= 1e-9,
    };
  }
  {
    const n = 40000;
    const act = Float64Array.from({ length: n }, (_, i) => (i % 17 === 0 ? NaN : 1700000000000 + ((i * 997) % 100000) * 1000));
    runners['w17-data-date'] = {
      size: n, unit: 'actuals',
      runWasm: () => wasmProgressCheckDataDate(1700050000000, act),
      runJs: () => {
        let latest = -Infinity, has = false;
        for (let i = 0; i < n; i++) if (Number.isFinite(act[i])) { if (!has || act[i] > latest) { latest = act[i]; has = true; } }
        return Float64Array.of(1700050000000, latest, 1700050000000 < latest ? 2 : 0);
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array, 1e-9),
    };
  }
  {
    const n = 20000;
    const sc = Float64Array.from({ length: n }, (_, i) => (i * 13) % 101);
    runners['w17-quality-trend'] = {
      size: n, unit: 'pts',
      runWasm: () => wasmQualityTrendSparkline(sc, 160, 36, 4),
      runJs: () => {
        const out = new Float64Array(3 + n * 2);
        out[0] = sc[0]; out[1] = sc[n - 1]; out[2] = Math.round((sc[n - 1] - sc[0]) * 10) / 10;
        for (let i = 0; i < n; i++) {
          out[3 + i * 2] = 4 + (152 * i) / (n - 1);
          out[3 + i * 2 + 1] = 32 - (28 * Math.max(0, Math.min(100, sc[i]))) / 100;
        }
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array, 1e-9),
    };
  }
  {
    const n = 200000;
    const bytes = Uint8Array.from({ length: n }, (_, i) => 48 + (i % 74));
    runners['w17-risk-fingerprint'] = {
      size: n, unit: 'bytes',
      runWasm: () => wasmRiskFnv1aBytes(bytes),
      runJs: () => { let h = 0x811c9dc5; for (let i = 0; i < n; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193); } return h >>> 0; },
      check: (w, j) => w === j,
    };
  }
  {
    const n = 20000, day0 = 1704067200000;
    const rs = Float64Array.from({ length: n }, (_, i) => day0 + (i % 100) * 86400000);
    const rf = Float64Array.from({ length: n }, (_, i) => day0 + ((i % 100) + 5) * 86400000);
    const tf = Float64Array.from({ length: n }, (_, i) => (i % 4 === 0 ? 0 : 10));
    const comp = Uint8Array.from({ length: n }, (_, i) => (i % 9 === 0 ? 1 : 0));
    runners['w17-spider-sampler'] = {
      size: n, unit: 'tasks',
      runWasm: () => wasmRiskSpiderMapDays(day0, rs, rf, tf, comp),
      runJs: () => {
        const out = new Float64Array(n * 3);
        for (let i = 0; i < n; i++) {
          const s = Math.floor((rs[i] - day0) / 86400000);
          out[i * 3] = s; out[i * 3 + 1] = Math.max(s, Math.ceil((rf[i] - day0) / 86400000));
          out[i * 3 + 2] = tf[i] <= 0 && !comp[i] ? 1 : 0;
        }
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array, 1e-9),
    };
  }
  {
    const n = 15000;
    const ic = Uint8Array.from({ length: n }, (_, i) => (i % 10 === 0 ? 1 : 0));
    const il = Uint8Array.from({ length: n }, (_, i) => (i % 15 === 0 ? 1 : 0));
    const ia = Uint8Array.from({ length: n }, (_, i) => (i % 4 === 0 ? 1 : 0));
    const dur = Float64Array.from({ length: n }, (_, i) => 2 + (i % 20));
    const rem = Float64Array.from({ length: n }, (_, i) => 1 + (i % 10));
    const hi = Uint8Array.from({ length: n }, (_, i) => (i % 3 === 0 ? 1 : 0));
    const cr = Uint8Array.from({ length: n }, (_, i) => (i % 6 === 0 ? 1 : 0));
    const es = Float64Array.from({ length: n }, (_, i) => (i * 19) % 500);
    runners['w17-uncertainty'] = {
      size: n, unit: 'acts',
      runWasm: () => wasmRiskUncertaintyCoverage(ic, il, ia, dur, rem, hi, cr, es, true),
      runJs: () => {
        let tot = 0, rng = 0; const cs: Array<[number, number, number]> = [];
        for (let i = 0; i < n; i++) {
          if (ic[i] || il[i]) continue;
          const ml = ia[i] ? rem[i] : dur[i];
          if (!(ml > 0)) continue;
          tot++; if (hi[i]) rng++;
          if (cr[i]) cs.push([i, hi[i], es[i]]);
        }
        cs.sort((a, b) => a[2] - b[2]);
        const out = new Int32Array(3 + cs.length * 2);
        out[0] = tot; out[1] = rng; out[2] = tot - rng;
        for (let k = 0; k < cs.length; k++) { out[3 + k * 2] = cs[k][0]; out[3 + k * 2 + 1] = cs[k][1]; }
        return out;
      },
      check: (w, j) => eqArr(w as Int32Array, j as Int32Array, 0),
    };
  }
  {
    const nr = 32, m = 25000;
    const rc = Float64Array.from({ length: nr }, (_, r) => 5 + r);
    const pr = Float64Array.from({ length: nr }, (_, r) => (r % 3 === 0 ? 10 : NaN));
    const lk = Uint8Array.from({ length: nr }, (_, r) => (r % 7 === 0 ? 1 : 0));
    const rr = Uint32Array.from({ length: m }, (_, i) => i % nr);
    const rq = Float64Array.from({ length: m }, (_, i) => 1 + (i % 5));
    runners['w17-saturate-lock'] = {
      size: m, unit: 'reqs',
      runWasm: () => wasmSaturateCaps(nr, rc, pr, lk, rr, rq),
      runJs: () => {
        const dem = new Float64Array(nr);
        for (let i = 0; i < m; i++) dem[rr[i]] += rq[i];
        return Float64Array.from({ length: nr }, (_, r) => (lk[r] ? NaN : Math.max(Number.isFinite(pr[r]) ? pr[r] : rc[r], dem[r])));
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array, 1e-9),
    };
  }
  {
    const n = 15000, nt = 24;
    const at = Uint32Array.from({ length: n }, (_, i) => i % nt);
    const ad = Float64Array.from({ length: n }, (_, i) => 2 + ((i * 17) % 40));
    const ld = Float64Array.from({ length: nt }, (_, t) => 15 + (t % 10));
    runners['w17-schedgen-holdout'] = {
      size: n, unit: 'acts',
      runWasm: () => wasmSchedgenHoldoutDurEval(at, ad, nt, ld),
      runJs: () => {
        const bs: number[][] = Array.from({ length: nt }, () => []);
        for (let i = 0; i < n; i++) bs[at[i]].push(ad[i]);
        return Int32Array.from(bs, (ds, t) => {
          if (!ds.length) return -1;
          ds.sort((a, b) => a - b);
          const med = ds[ds.length >> 1];
          return Math.abs(Math.log(ld[t] / med)) <= Math.LN2 ? 1 : 0;
        });
      },
      check: (w, j) => eqArr(w as Int32Array, j as Int32Array, 0),
    };
  }
  {
    const n = 25000;
    runners['w17-schedgen-rng'] = {
      size: n, unit: 'draws',
      runWasm: () => wasmSchedgenNormalBatch(42, n),
      runJs: () => {
        const r = rngOf(42), out = new Float64Array(n);
        for (let i = 0; i < n; i++) out[i] = r.normal();
        return out;
      },
      check: (w, j) => eqArr(w as Float64Array, j as Float64Array, 1e-12),
    };
  }

  const results: SlvBenchResultRow[] = [];
  for (const c of meta.cases) {
    const spec = runners[c.id];
    let wOut: unknown = null, jOut: unknown = null;
    for (let i = 0; i < warmup; i++) { spec.runWasm(); spec.runJs(); }
    const wSamples: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = now();
      wOut = spec.runWasm();
      wSamples.push(Math.max(0.001, now() - t0));
    }
    const tJs0 = now();
    jOut = spec.runJs();
    const jsMs = Math.max(0.001, now() - tJs0);
    const stats = makeStats(wSamples);
    const speedup = stats.medianMs > 0 ? r3(jsMs / stats.medianMs) : 1;
    const parityOk = spec.check(wOut, jOut);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const throughput = sec > 0 ? r3(spec.size / sec) : 0;
    results.push({
      id: c.id, suiteId: 'analysis-w17', label: c.label, fixture: c.fixture, size: spec.size, sizeUnit: spec.unit,
      warmup, runs, stats, throughput, throughputUnit: `${spec.unit}/s`, budgetMs: c.budgetMs,
      parityOk, parityLabel: parityOk ? `EXACT · ${speedup}x` : 'MISMATCH',
      digest: { wasmMs: stats.medianMs, jsMs: r3(jsMs), speedup, parityOk },
    });
  }
  return results;
}
