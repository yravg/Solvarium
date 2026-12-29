export interface MultiFormatSkill {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly formats: readonly string[];
  readonly tools: readonly string[];
  readonly body: string;
}

export interface MultiFormatSkillPackItem extends MultiFormatSkill {
  own: true;
}

export const MULTI_FORMAT_SKILLS: readonly MultiFormatSkill[] = Object.freeze([
  {
    id: 'slv-roundtrip-interchange',
    name: 'Universal .slv round-trip & interchange',
    description: 'Convert and round-trip .slv, .sprj, .xer, P6 XML, MSPDI XML, JSON, and XLSX while verifying SourceEnvelope preservation.',
    formats: ['slv', 'sprj', 'xer', 'p6xml', 'mspdi', 'json', 'xlsx'],
    tools: ['solv.project.import', 'solv.import.xlsx', 'solv.export.slv', 'solv.export.xlsx', 'solv.project.export'],
    body: [
      '## Goal',
      'Move schedules cleanly across .slv (SLV1), Spider .sprj, Primavera .xer, P6 XML, MSPDI XML, JSON, and multi-sheet XLSX without dropping unknown foreign tables or Solvarium domain modules.',
      '',
      '## Workflow',
      '1. Stage the input with `solv.project.import` (or `solv.import.xlsx` for spreadsheets) and inspect the detected format and activity count.',
      '2. Apply edits through `solv.changes.apply` using `schema: "solvarium-changes/1"` so `SourceEnvelope` and all `.slv` modules (`risk`, `optimization`, `forensics`, `generative`, `quality_and_field`, `views`, `extensions`, `dictionaries`) stay intact.',
      '3. Export to canonical `.slv` via `solv.export.slv` to lock SHA-256 checksums, or emit foreign formats via `solv.project.export` / `solv.export.xlsx`.',
    ].join('\n'),
  },
  {
    id: 'slv-multi-baseline-evm',
    name: 'Multi-baseline lifecycle & EVM reporting',
    description: 'Manage Project, Primary, Secondary, and Tertiary baselines with selective update, revert, S-curve, and earned hours workbooks.',
    formats: ['slv', 'sprj', 'xer', 'p6xml', 'mspdi', 'json'],
    tools: ['solv.baseline.add', 'solv.baseline.assign', 'solv.baseline.update', 'solv.baseline.copy', 'solv.baseline.revert', 'solv.export.scurve', 'solv.export.earnedhours'],
    body: [
      '## Goal',
      'Maintain auditable contractual and working baselines across all four slots and generate grounded EVM S-curve and Earned Hours deliverables.',
      '',
      '## Workflow',
      '1. Snapshot or convert the current schedule with `solv.baseline.add` or `solv.baseline.convert`, then bind slots via `solv.baseline.assign`.',
      '2. Preview selective baseline updates using `solv.baseline.update` with `dryRun: true` before committing.',
      '3. Use `solv.baseline.copy`, `solv.baseline.restore`, or `solv.baseline.revert` for recovery checkpoints.',
      '4. Recalculate costs (`solv.costs.recalculate`) and export `solv.export.scurve` and `solv.export.earnedhours`.',
    ].join('\n'),
  },
  {
    id: 'slv-enterprise-dictionaries',
    name: 'Enterprise dictionaries, 5-tier rates & step templates',
    description: 'Author calendars, resources, 5-tier effective-dated rates, hierarchical cost accounts, and weighted step templates safely.',
    formats: ['slv', 'sprj', 'xer', 'p6xml', 'mspdi', 'json'],
    tools: ['solv.calendar.add', 'solv.calendar.convert', 'solv.resource.add', 'solv.rate.set', 'solv.account.add', 'solv.steptemplate.add', 'solv.steptemplate.apply'],
    body: [
      '## Goal',
      'Keep calendars, resources, cost accounts, and weighted step templates consistent across project-local and shared workspace dictionaries (F213).',
      '',
      '## Workflow',
      '1. Manage shift and project calendars via `solv.calendar.add`, `solv.calendar.set`, `solv.calendar.copy`, and `solv.calendar.convert`.',
      '2. Configure resources, availability limits (`solv.resource.limit`), merges (`solv.resource.merge`), and 5-tier effective-dated pricing (`solv.rate.set`).',
      '3. Build hierarchical cost accounts (`solv.account.add`) and link expenses (`solv.expense.add`).',
      '4. Define reusable weighted checklists with `solv.steptemplate.add` and bulk-assign with `solv.steptemplate.apply`.',
    ].join('\n'),
  },
  {
    id: 'slv-eps-portfolio-control',
    name: 'EPS portfolio registers, thresholds & float paths',
    description: 'Track project funding, issues, risks, documents, automated threshold breaches, multiple float paths, and rolling lookaheads.',
    formats: ['slv', 'sprj', 'xer', 'p6xml', 'mspdi', 'json'],
    tools: ['solv.project.set', 'solv.wbs.add', 'solv.threshold.add', 'solv.threshold.monitor', 'solv.paths.compute', 'solv.lookahead.get', 'solv.export.pdf'],
    body: [
      '## Goal',
      'Run disciplined portfolio and project controls across heterogeneous EPS schedules with automated threshold monitoring and executive PDF outputs.',
      '',
      '## Workflow',
      '1. Maintain project header metadata (`solv.project.set`), WBS structure (`solv.wbs.add`, `solv.wbs.shift`, `solv.wbs.ev.set`), and funding/risk/document registers.',
      '2. Define automated guardrails with `solv.threshold.add` and evaluate live breaches via `solv.threshold.monitor`.',
      '3. Inspect driving and near-critical chains using `solv.paths.compute` and extract field windows with `solv.lookahead.get`.',
      '4. Publish printable executive summaries via `solv.export.pdf`.',
    ].join('\n'),
  },
  {
    id: 'slv-atomic-batch-recipes',
    name: 'Atomic solvarium-changes/1 batch recipes',
    description: 'Compose transactional multi-operation changesets with dry-run diffs, per-op provenance metadata, raw mode, and rollback.',
    formats: ['slv', 'sprj', 'xer', 'p6xml', 'mspdi', 'json'],
    tools: ['solv.changes.apply', 'solv.relationship.add', 'solv.code.set', 'solv.notebook.set', 'solv.udf.set', 'solv.globalchange.run'],
    body: [
      '## Goal',
      'Execute multi-step schedule mutations atomically across any supported format with full audit provenance and zero partial-write corruption.',
      '',
      '## Workflow',
      '1. Assemble an ordered `operations` array under `schema: "solvarium-changes/1"` with a `meta` provenance tag on every operation.',
      '2. Call `solv.changes.apply` with `dryRun: true` to review exact field-level diffs and before/after CPM makespan.',
      '3. Commit with `dryRun: false` (or `recalculate: false` for raw bulk imports); any single invalid operation rolls back 100% of the batch.',
    ].join('\n'),
  },
]);

export function multiFormatSkillPack(): MultiFormatSkillPackItem[] {
  return MULTI_FORMAT_SKILLS.map(s => ({ ...s, own: true }));
}

export function renderMultiFormatSkillsMarkdown(): string {
  return MULTI_FORMAT_SKILLS.map(s =>
    '---\nname: ' + s.id + '\ndescription: ' + s.description + '\n---\n\n# ' + s.name + '\n\n' + s.body + '\n',
  ).join('\n');
}
