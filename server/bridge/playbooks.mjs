import { obj, out, str, int, arr, ann } from './tools.mjs';
import { fail } from './core.mjs';

const SINCE = '1.7.0';

export const PLAYBOOKS = Object.freeze([
  {
    id: 'build',
    aliases: ['schedule-build', 'new-schedule'],
    title: 'Build Schedule from Scope',
    category: 'planning',
    summary: 'Stage a baseline schedule, add activities, calendars, resource assignments, and validate CPM logic.',
    prerequisites: ['Scope breakdown (WBS), target start date, key milestones, and crew capacities'],
    outputs: ['Validated staged project with baseline assigned to Project slot and initial CPM finish'],
    steps: [
      { step: 1, tool: 'solv.project.import', purpose: 'Stage a seed project or demo template', params: { dataset: 'construction', startDate: '2026-11-02' }, notes: 'Use text/base64/file when starting from an existing XER or XLSX.' },
      { step: 2, tool: 'solv.calendar.weekday', purpose: 'Configure working week days for the active calendar', params: { project: '<projectId>', calendar: 'wd5', weekday: 'sat', working: false }, notes: 'Follow with solv.calendar.day for project holidays.' },
      { step: 3, tool: 'solv.changes.apply', purpose: 'Batch-add new activities, assignments, and steps atomically', params: { project: '<projectId>', schema: 'solvarium-changes/1', dryRun: true, operations: [{ op: 'activity.add', params: { id: 'A-NEW-1', name: 'Site Mobilisation', dur: 5 }, meta: 'build-seed' }] }, notes: 'Run with dryRun: true first, inspect diffs, then commit with dryRun: false.' },
      { step: 4, tool: 'solv.schedule.cpm', purpose: 'Compute initial forward/backward pass and critical path', params: { project: '<projectId>' }, notes: 'Verify finish date and zero logic errors.' },
      { step: 5, tool: 'solv.baseline.assign', purpose: 'Snapshot and assign the Project Baseline slot', params: { project: '<projectId>', slot: 'project', baselineId: 'BL-00', snapshot: true }, notes: 'Locks the baseline for future variance and EVM tracking.' },
    ],
  },
  {
    id: 'update',
    aliases: ['weekly-update', 'period-update'],
    title: 'Weekly / Period Progress Update',
    category: 'tracking',
    summary: 'Advance Data Date, record field progress and step completions, apply actuals, recalculate CPM, and inspect variance.',
    prerequisites: ['Staged project id', 'New Data Date (YYYY-MM-DD)', 'Field progress sheet (actual starts, remaining durations, % complete)'],
    outputs: ['Updated staged schedule at new Data Date with provenance log and CPM finish delta'],
    steps: [
      { step: 1, tool: 'solv.project.get', purpose: 'Inspect current activities, Data Date, and in-progress tasks', params: { project: '<projectId>', limit: 100 }, notes: 'Confirm activity IDs before preparing updates.' },
      { step: 2, tool: 'solv.changes.apply', purpose: 'Dry-run all progress.update and step.set edits atomically', params: { project: '<projectId>', schema: 'solvarium-changes/1', dryRun: true, operations: [{ op: 'progress.update', params: { activity: '<actId>', status: 'in_progress', remDur: 4, pctComplete: 60 }, meta: 'weekly-update' }] }, notes: 'Attach period tag in meta for full audit provenance.' },
      { step: 3, tool: 'solv.changes.apply', purpose: 'Commit the validated progress batch atomically', params: { project: '<projectId>', schema: 'solvarium-changes/1', dryRun: false, recalculate: true, operations: [] }, notes: 'Rolls back 100% if any activity ID or constraint fails.' },
      { step: 4, tool: 'solv.progress.applyactuals', purpose: 'Advance Data Date and apply actuals for remaining activities', params: { project: '<projectId>', dataDate: '<YYYY-MM-DD>' }, notes: 'Updates actual starts/finishes up to the new Data Date.' },
      { step: 5, tool: 'solv.schedule.cpm', purpose: 'Verify updated critical path and finish variance', params: { project: '<projectId>', criticalOnly: true }, notes: 'Compare against prior finish to quantify period slippage.' },
    ],
  },
  {
    id: 'lookahead',
    aliases: ['3-week-lookahead', '6-week-lookahead'],
    title: '3-Week / 6-Week Lookahead',
    category: 'execution',
    summary: 'Extract upcoming activities within a rolling lookahead window, review resource assignments, and verify constraints.',
    prerequisites: ['Current staged project id', 'Lookahead horizon (e.g. 21 or 42 calendar days)'],
    outputs: ['Filtered lookahead task list with start/finish dates, assigned crews, and constraint readiness'],
    steps: [
      { step: 1, tool: 'solv.schedule.cpm', purpose: 'Compute current early start and early finish dates', params: { project: '<projectId>' }, notes: 'Filter returned activities where early start falls inside [Data Date, Data Date + horizon].' },
      { step: 2, tool: 'solv.project.get', purpose: 'Fetch WBS, calendars, and resource assignments for lookahead tasks', params: { project: '<projectId>', limit: 200 }, notes: 'Check for unassigned resources or missing steps.' },
      { step: 3, tool: 'solv.schedule.level', purpose: 'Check for resource bottlenecks inside the lookahead window', params: { project: '<projectId>' }, notes: 'Identify crew clashes before issuing the field lookahead.' },
    ],
  },
  {
    id: 'audit',
    aliases: ['dcma-14-cleanup', 'dcma-audit'],
    title: 'DCMA-14 & Quality Audit',
    category: 'quality',
    summary: 'Run the 14-point DCMA schedule health check, isolate failing activities, dissolve redundant logic, and re-verify.',
    prerequisites: ['Staged project id'],
    outputs: ['DCMA-14 score report, list of failing checks, and clean post-remediation schedule'],
    steps: [
      { step: 1, tool: 'solv.schedule.health', purpose: 'Run all 14 DCMA quality checks and obtain failing activity lists', params: { project: '<projectId>' }, notes: 'Inspect Missing Logic, Leads, Lags, Hard Constraints, High Float, and High Duration.' },
      { step: 2, tool: 'solv.activity.dissolve', purpose: 'Dissolve obsolete or redundant placeholder activities cleanly', params: { project: '<projectId>', activity: '<actId>' }, notes: 'Preserves predecessor-to-successor logic chain without creating open ends.' },
      { step: 3, tool: 'solv.changes.apply', purpose: 'Apply remediation edits (constraints, durations, logic) atomically', params: { project: '<projectId>', schema: 'solvarium-changes/1', dryRun: true, operations: [] }, notes: 'Preview with dryRun: true before committing.' },
      { step: 4, tool: 'solv.schedule.health', purpose: 'Re-run DCMA-14 audit to confirm score improvement', params: { project: '<projectId>' }, notes: 'Confirm zero new logic errors or open ends.' },
    ],
  },
  {
    id: 'critical-path',
    aliases: ['cp-review', 'float-analysis'],
    title: 'Critical Path & Drag Review',
    category: 'analysis',
    summary: 'Trace the driving critical path, rank activities by critical path drag, and identify near-critical risk paths.',
    prerequisites: ['Staged project id'],
    outputs: ['Ordered critical path sequence, top-10 drag activities, and near-critical float summary'],
    steps: [
      { step: 1, tool: 'solv.schedule.cpm', purpose: 'Extract critical activities (TF <= 0) in early-start order', params: { project: '<projectId>', criticalOnly: true }, notes: 'Review driving chain from Data Date to project finish.' },
      { step: 2, tool: 'solv.schedule.drag', purpose: 'Compute critical path drag to find highest-leverage compression targets', params: { project: '<projectId>', limit: 10 }, notes: 'Focus recovery on activities with highest drag and lowest crash cost.' },
      { step: 3, tool: 'solv.schedule.level', purpose: 'Compare unlevelled CPM finish against resource-constrained finish', params: { project: '<projectId>' }, notes: 'Detect resource-driven critical chains masked by unconstrained CPM.' },
    ],
  },
  {
    id: 'delay-recovery',
    aliases: ['baseline-recovery', 'acceleration'],
    title: 'Delay Recovery & Baseline Sync',
    category: 'recovery',
    summary: 'Quantify delay against baseline, test crashing/fast-tracking options via dry-run changesets, and sync recovery baseline.',
    prerequisites: ['Staged project id', 'Target recovery finish date', 'Candidate crash/fast-track activities'],
    outputs: ['Verified recovery plan with recovered days, resource impact, and updated baseline slot'],
    steps: [
      { step: 1, tool: 'solv.baseline.list', purpose: 'Check existing baselines and assigned Project/User slots', params: { project: '<projectId>' }, notes: 'Identify which baseline represents the contractual target.' },
      { step: 2, tool: 'solv.schedule.drag', purpose: 'Rank critical activities by days recoverable (drag)', params: { project: '<projectId>', limit: 10 }, notes: 'Target activities with non-zero drag first.' },
      { step: 3, tool: 'solv.changes.apply', purpose: 'Test recovery edits (duration compression, shift calendar, crew boost) with dryRun: true', params: { project: '<projectId>', schema: 'solvarium-changes/1', dryRun: true, recalculate: true, operations: [] }, notes: 'Inspect beforePlan vs afterPlan makespan delta before committing.' },
      { step: 4, tool: 'solv.baseline.update', purpose: 'Selectively preview and update the recovery baseline', params: { project: '<projectId>', baselineId: 'BL-REC', create: true, dryRun: true }, notes: 'Commit with dryRun: false once approved.' },
    ],
  },
  {
    id: 'earned-value',
    aliases: ['evm', 'evm-review'],
    title: 'Multi-Baseline Earned Value (EVM)',
    category: 'controls',
    summary: 'Verify baseline assignments, refresh progress actuals, and compute schedule/cost performance metrics.',
    prerequisites: ['Staged project id with assigned Project or Primary baseline and progress actuals'],
    outputs: ['Baseline alignment status, progress summary, and CPM/baseline variance metrics'],
    steps: [
      { step: 1, tool: 'solv.baseline.list', purpose: 'Inspect assigned Project, Primary, Secondary, and Tertiary baseline slots', params: { project: '<projectId>' }, notes: 'Ensure Project or Primary baseline is populated.' },
      { step: 2, tool: 'solv.baseline.assign', purpose: 'Assign or snapshot the target baseline if slot is empty', params: { project: '<projectId>', slot: 'primary', baselineId: 'BL-01', snapshot: true }, notes: 'Supports independent Project vs User baseline comparisons.' },
      { step: 3, tool: 'solv.schedule.cpm', purpose: 'Compute current forecast dates and remaining work', params: { project: '<projectId>' }, notes: 'Compare current forecast finish and % complete against baseline snapshot.' },
    ],
  },
  {
    id: 'resource-review',
    aliases: ['resource-levelling', 'crew-check'],
    title: 'Resource Loading & Levelling Review',
    category: 'resources',
    summary: 'Audit resource assignments, adjust curves/units/lags, and compare unlevelled vs AIRL resource-levelled plans.',
    prerequisites: ['Staged project id with defined resources'],
    outputs: ['Resource-levelled finish date, over-allocation resolution, and updated assignment curves'],
    steps: [
      { step: 1, tool: 'solv.project.get', purpose: 'Review resources, capacities, and current activity assignments', params: { project: '<projectId>', limit: 150 }, notes: 'Identify bottleneck crews and peak demand periods.' },
      { step: 2, tool: 'solv.assignment.set', purpose: 'Adjust resource units, curve profile, or assignment lag', params: { project: '<projectId>', activity: '<actId>', resource: '<resId>', units: 2, curve: 'TRAP' }, notes: 'Use solv.assignment.add / remove to rebalance crews.' },
      { step: 3, tool: 'solv.schedule.level', purpose: 'Run AIRL resource levelling to verify conflict-free schedule', params: { project: '<projectId>' }, notes: 'Compare levelled finish against unconstrained CPM finish.' },
      { step: 4, tool: 'solv.schedule.optimize', purpose: 'Search for shorter resource-feasible schedule order', params: { project: '<projectId>' }, notes: 'Optional: saves optimized priority order when improvement is found.' },
    ],
  },
  {
    id: 'what-if',
    aliases: ['scenario-study', 'sensitivity'],
    title: 'What-If Scenario Study',
    category: 'analysis',
    summary: 'Build a multi-factor option matrix, run all combinations, rank by finish/cost, and optionally run Monte Carlo risk.',
    prerequisites: ['Staged project id', 'Factors and options to compare (durations, lags, crews, weather windows)'],
    outputs: ['Ranked scenario matrix with finish dates and risk percentiles (P50/P80)'],
    steps: [
      { step: 1, tool: 'solv.changeset.validate', purpose: 'Validate candidate scenario changes before building the matrix', params: { project: '<projectId>', changes: [] }, notes: 'Catches invalid activity or resource references early.' },
      { step: 2, tool: 'solv.scenario.study', purpose: 'Generate, run, and rank all scenario combinations in one call', params: { project: '<projectId>', factors: [] }, notes: 'Produces ranked finish dates and optional Excel scenario book.' },
      { step: 3, tool: 'solv.risk.montecarlo', purpose: 'Run Monte Carlo simulation on the leading option for P50/P80 confidence', params: { project: '<projectId>' }, notes: 'Quantifies schedule contingency needed for P80 delivery.' },
    ],
  },
  {
    id: 'narrative',
    aliases: ['executive-narrative', 'monthly-report'],
    title: 'Schedule Narrative & Executive Brief',
    category: 'reporting',
    summary: 'Gather CPM finish, critical path, DCMA health, drag, and Monte Carlo risk to draft a grounded schedule narrative.',
    prerequisites: ['Staged project id', 'Reporting period / audience'],
    outputs: ['Structured facts pack (finish, CP, health score, top risks, top recovery levers) for narrative report'],
    steps: [
      { step: 1, tool: 'solv.schedule.cpm', purpose: 'Capture overall makespan, finish date, and critical path list', params: { project: '<projectId>', criticalOnly: true }, notes: 'Grounds headline dates directly in the engine.' },
      { step: 2, tool: 'solv.schedule.health', purpose: 'Capture DCMA-14 score and top quality exceptions', params: { project: '<projectId>' }, notes: 'Include concrete counts, never estimated percentages.' },
      { step: 3, tool: 'solv.schedule.drag', purpose: 'Identify top schedule drivers and compression opportunities', params: { project: '<projectId>', limit: 5 }, notes: 'Highlights actionable mitigation items for management.' },
      { step: 4, tool: 'solv.risk.montecarlo', purpose: 'Capture P50 and P80 forecast dates', params: { project: '<projectId>' }, notes: 'Provides probabilistic forecast range.' },
    ],
  },
  {
    id: 'schedule-check',
    aliases: ['pre-submission-check', 'sanity-check'],
    title: 'Pre-Submission Schedule Check',
    category: 'quality',
    summary: 'Verify calendar rules, open ends, hard constraints, global change hygiene, and export readiness before client submittal.',
    prerequisites: ['Staged project id', 'Client submittal requirements'],
    outputs: ['Pass/fail checklist across logic, calendars, baselines, and clean XER/XLSX export'],
    steps: [
      { step: 1, tool: 'solv.schedule.health', purpose: 'Verify zero open ends, negative lags, and excessive constraints', params: { project: '<projectId>' }, notes: 'Review all 14 DCMA metrics.' },
      { step: 2, tool: 'solv.globalchange.run', purpose: 'Dry-run standardized naming/calendar/WBS hygiene checks', params: { project: '<projectId>', name: 'Pre-submittal check', where: [], then: [{ field: 'priority', op: 'set', value: 50 }], dryRun: true }, notes: 'Use dryRun: true to audit scope before applying any global change.' },
      { step: 3, tool: 'solv.baseline.list', purpose: 'Verify Project Baseline is assigned and up to date', params: { project: '<projectId>' }, notes: 'Ensure contractual baseline is linked before export.' },
      { step: 4, tool: 'solv.project.export', purpose: 'Export verified schedule to P6 XER, .slv, or XLSX', params: { project: '<projectId>', format: 'xer' }, notes: 'Produces clean submittal file.' },
    ],
  },
  {
    id: 'slv-roundtrip',
    aliases: ['universal-roundtrip', 'multi-format-edit'],
    title: 'Format-Universal .slv / Foreign Round-Trip',
    category: 'interchange',
    summary: 'Import any supported format (.slv, .sprj, .xer, P6 XML, MSPDI XML, JSON, XLSX), apply atomic solvarium-changes/1 mutations, and export lossless .slv or foreign formats.',
    prerequisites: ['Source schedule in .slv, .sprj, .xer, P6 XML, MSPDI XML, JSON, or XLSX'],
    outputs: ['Mutated schedule with preserved SourceEnvelope and full-Solvarium .slv domain modules'],
    steps: [
      { step: 1, tool: 'solv.project.import', purpose: 'Stage the source schedule from any supported format', params: { dataset: 'construction' }, notes: 'Use text, base64, file, or solv.import.xlsx for foreign inputs.' },
      { step: 2, tool: 'solv.changes.apply', purpose: 'Dry-run atomic multi-op mutations across activities, relationships, WBS, and dictionaries', params: { project: '<projectId>', schema: 'solvarium-changes/1', format: 'auto', dryRun: true, operations: [{ op: 'relationship.add', params: { predecessor: 'A1', successor: 'A2', type: 'FS', lag: 2 }, meta: 'logic-update' }] }, notes: 'Verify field diffs and envelopePreserved before committing.' },
      { step: 3, tool: 'solv.changes.apply', purpose: 'Commit the validated solvarium-changes/1 batch atomically', params: { project: '<projectId>', schema: 'solvarium-changes/1', format: 'auto', dryRun: false, recalculate: true, operations: [] }, notes: 'Rolls back 100% on any op error.' },
      { step: 4, tool: 'solv.export.slv', purpose: 'Export deterministic lossless .slv (SLV1) container with SHA-256 checksums', params: { project: '<projectId>' }, notes: 'Preserves risk, optimization, forensics, generative, quality_and_field, views, extensions, dictionaries, and envelope.' },
    ],
  },
  {
    id: 'enterprise-dictionaries',
    aliases: ['dictionaries-setup', 'rates-accounts-steps'],
    title: 'Enterprise Dictionaries, 5-Tier Rates & Step Templates',
    category: 'planning',
    summary: 'Configure calendars, resources, 5-tier effective-dated rates, hierarchical cost accounts, and reusable step templates across formats.',
    prerequisites: ['Staged project id', 'Rate table tiers, cost account codes, and weighted step templates'],
    outputs: ['Updated enterprise dictionaries, bulk-assigned activity steps, and recalculated project costs'],
    steps: [
      { step: 1, tool: 'solv.calendar.add', purpose: 'Define shift or project calendar with working week pattern', params: { project: '<projectId>', id: 'SHIFT-6D', name: '6-Day Shift', week: [1, 1, 1, 1, 1, 1, 0] }, notes: 'Use solv.calendar.convert to promote between project, global, and resource scope.' },
      { step: 2, tool: 'solv.rate.set', purpose: 'Configure 5-tier effective-dated resource rates', params: { project: '<projectId>', resource: '<resId>', tier: 1, effectiveDate: '2026-01-01', pricePerUnit: 120, overtimeFactor: 1.5 }, notes: 'Repeat for tiers 1..5 or effective date windows.' },
      { step: 3, tool: 'solv.account.add', purpose: 'Add hierarchical cost account entries', params: { project: '<projectId>', id: 'CA-100', name: 'Direct Construction' }, notes: 'Assign accounts to expenses with solv.expense.add.' },
      { step: 4, tool: 'solv.steptemplate.add', purpose: 'Create reusable weighted step template', params: { project: '<projectId>', name: 'Standard QC', steps: [{ name: 'Inspect', weight: 40 }, { name: 'Sign-off', weight: 60 }] }, notes: 'Bulk-apply across activities via solv.steptemplate.apply.' },
      { step: 5, tool: 'solv.costs.recalculate', purpose: 'Recalculate budgeted, actual, and remaining costs', params: { project: '<projectId>' }, notes: 'Refreshes both resource and expense cost totals.' },
    ],
  },
  {
    id: 'registers-thresholds',
    aliases: ['controls-registers', 'threshold-monitoring'],
    title: 'Project Registers, Threshold Monitoring & Reporting',
    category: 'controls',
    summary: 'Maintain issues, risks, documents, funding, and threshold rules, run automated breach detection, and export S-curve, earned hours, and PDF reports.',
    prerequisites: ['Staged project id', 'Threshold limits (total float, makespan, cost)'],
    outputs: ['Automated threshold breach list, linked issues/risks/documents, and S-curve/Earned Hours/PDF exports'],
    steps: [
      { step: 1, tool: 'solv.threshold.add', purpose: 'Define a schedule or cost monitoring threshold', params: { project: '<projectId>', name: 'Min Float Gate', metric: 'total_float', lowerBound: 0 }, notes: 'Supports total_float, duration, makespan, pct_complete, expense_cost.' },
      { step: 2, tool: 'solv.threshold.monitor', purpose: 'Evaluate all enabled thresholds and auto-log breaches as issues', params: { project: '<projectId>', createIssues: true }, notes: 'Flags breaches deterministically against live CPM/cost.' },
      { step: 3, tool: 'solv.paths.compute', purpose: 'Extract multiple float paths to diagnose near-critical drivers', params: { project: '<projectId>', mode: 'total_float', maxCount: 5 }, notes: 'Pairs with solv.lookahead.get for short-term execution control.' },
      { step: 4, tool: 'solv.export.scurve', purpose: 'Export S-curve workbook (XLSX)', params: { project: '<projectId>' }, notes: 'Also available: solv.export.earnedhours, solv.export.xlsx, solv.export.pdf.' },
    ],
  },
]);

function findPlaybook(id) {
  const key = String(id || '').trim().toLowerCase();
  return PLAYBOOKS.find(p => p.id === key || (p.aliases || []).includes(key)) || null;
}

export function renderPlaybookMarkdown(pb) {
  const lines = [
    '# ' + pb.title + ' (`' + pb.id + '`)',
    '',
    pb.summary,
    '',
    '**Category:** ' + pb.category + ' · **Tools:** ' + pb.steps.length,
    '',
    '## Steps',
    ...pb.steps.map(s => s.step + '. **`' + s.tool + '`** — ' + s.purpose + (s.notes ? ' (' + s.notes + ')' : '')),
  ];
  return lines.join('\n');
}

const STEP_OUT = out({
  step: int('1-based step index'),
  tool: str('solv.* tool name'),
  purpose: str('what this step accomplishes'),
  params: { type: 'object' },
  notes: str('operator guidance'),
}, ['step', 'tool', 'purpose']);

export const playbookTools = [
  {
    name: 'solv.playbook.list',
    since: SINCE,
    title: 'List structured scheduling playbooks',
    annotations: ann.RO,
    description: 'List all 14 structured step-by-step scheduling playbooks (build, update, lookahead, audit, critical-path, delay-recovery, earned-value, resource-review, what-if, narrative, schedule-check, slv-roundtrip, enterprise-dictionaries, registers-thresholds) for AI agents.',
    input: obj({
      category: str('Optional category filter (planning, tracking, execution, quality, analysis, recovery, controls, resources, reporting)', { maxLength: 40 }),
    }),
    output: out({
      count: int('playbook count'),
      playbooks: arr(out({
        id: str('playbook id'),
        title: str('display title'),
        category: str('category'),
        summary: str('one-line summary'),
        toolCount: int('number of tool steps'),
        tools: arr({ type: 'string' }),
        aliases: arr({ type: 'string' }),
      }, ['id', 'title', 'category', 'summary', 'toolCount'])),
    }, ['count', 'playbooks']),
    run(a) {
      const filtered = a.category
        ? PLAYBOOKS.filter(p => p.category === String(a.category).toLowerCase())
        : PLAYBOOKS;
      return {
        count: filtered.length,
        playbooks: filtered.map(p => ({
          id: p.id,
          title: p.title,
          category: p.category,
          summary: p.summary,
          toolCount: p.steps.length,
          tools: p.steps.map(s => s.tool),
          aliases: [...p.aliases],
        })),
      };
    },
  },
  {
    name: 'solv.playbook.get',
    since: SINCE,
    title: 'Get a structured scheduling playbook',
    annotations: ann.RO,
    description: 'Fetch a structured step-by-step scheduling playbook with ordered solv.* tool calls, parameter templates, prerequisites, outputs, and Markdown rendering. Accepts canonical ids or aliases (e.g. update / weekly-update, audit / dcma-14-cleanup, delay-recovery / baseline-recovery).',
    input: obj({
      id: str('Playbook id or alias (e.g. build, update, weekly-update, lookahead, audit, critical-path, delay-recovery, earned-value, resource-review, what-if, narrative, schedule-check)', { minLength: 1, maxLength: 64 }),
    }, ['id']),
    output: out({
      id: str('canonical playbook id'),
      aliases: arr({ type: 'string' }),
      title: str('display title'),
      category: str('category'),
      summary: str('summary'),
      prerequisites: arr({ type: 'string' }),
      outputs: arr({ type: 'string' }),
      steps: arr(STEP_OUT),
      markdown: str('Markdown rendering of the playbook'),
    }, ['id', 'title', 'steps', 'markdown']),
    run(a) {
      const pb = findPlaybook(a.id);
      if (!pb) fail('not_found', 'no playbook ' + a.id + ' (available: ' + PLAYBOOKS.map(p => p.id).join(', ') + ')');
      return {
        id: pb.id,
        aliases: [...pb.aliases],
        title: pb.title,
        category: pb.category,
        summary: pb.summary,
        prerequisites: [...pb.prerequisites],
        outputs: [...pb.outputs],
        steps: pb.steps.map(s => ({ ...s, params: { ...s.params } })),
        markdown: renderPlaybookMarkdown(pb),
      };
    },
  },
];
