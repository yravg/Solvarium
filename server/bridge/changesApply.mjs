import { randomBytes } from 'node:crypto';
import { E, obj, out, str, int, bool, arr, PROJECT, PLAN, ann, load, check, plan, planOut } from './tools.mjs';
import { P6_CRUD_OPERATIONS, p6CrudTools } from './p6CrudTools.mjs';
import { serializeProject, reviveProject } from '../../app/src/projects/store.js';
import { fail, validate, BridgeError } from './core.mjs';

const SINCE = '1.7.0';
export const CHANGES_SCHEMA = 'solvarium-changes/1';

const TOOL_BY_OP = new Map(p6CrudTools.map(t => [t.name.replace(/^solv\./, ''), t]));

function normalizeOp(op) {
  return String(op || '').trim().replace(/^solv\./, '');
}

export function applyChangesetBatch(ws, args) {
  const { rec, p: original } = load(ws, args.project);
  const workingRec = structuredClone(rec);
  const workingProject = reviveProject(E, serializeProject(original));
  const recalculate = args.recalculate !== false;
  const dryRun = Boolean(args.dryRun);
  const beforePlan = recalculate ? planOut(workingRec, plan(workingProject, 'cpm', workingRec), 'cpm') : null;
  const diffs = [];
  const batchId = 'chg-' + randomBytes(4).toString('hex');

  for (let i = 0; i < args.operations.length; i++) {
    const entry = args.operations[i];
    const opKey = normalizeOp(entry.op);
    const handler = P6_CRUD_OPERATIONS[opKey];
    const toolDef = TOOL_BY_OP.get(opKey);
    if (!handler || !toolDef) {
      fail('invalid_input', 'operations[' + i + '] (' + entry.op + '): unsupported operation');
    }
    try {
      const validated = validate(toolDef.input, { ...(entry.params || {}), project: args.project }, 'operations[' + i + '].params');
      const res = handler(workingProject, workingRec, validated);
      diffs.push({
        index: i,
        op: opKey,
        target: res.target,
        summary: res.summary,
        changes: res.changes || [],
        meta: entry.meta ?? null,
        result: res.result,
      });
    } catch (e) {
      const code = e instanceof BridgeError ? e.code : 'invalid_input';
      const msg = (e && e.message) || String(e);
      fail(code, 'rolled back at operations[' + i + '] (' + opKey + '): ' + msg);
    }
  }

  check(workingProject);
  const afterPlan = recalculate ? planOut(workingRec, plan(workingProject, 'cpm', workingRec), 'cpm') : null;
  const provenanceEntry = {
    batchId,
    schema: CHANGES_SCHEMA,
    appliedAt: new Date().toISOString(),
    note: args.note || null,
    recalculated: recalculate,
    operations: diffs.map(d => ({
      index: d.index,
      op: d.op,
      target: d.target,
      meta: d.meta,
      summary: d.summary,
    })),
  };

  if (!dryRun) {
    const history = Array.isArray(workingRec.provenance) ? workingRec.provenance : [];
    const saved = {
      ...workingRec,
      project: serializeProject(workingProject),
      provenance: [...history, provenanceEntry],
    };
    ws.save(args.project, saved);
  }

  return {
    project: args.project,
    schema: CHANGES_SCHEMA,
    batchId,
    dryRun,
    committed: !dryRun,
    rolledBack: false,
    recalculated: recalculate,
    operationCount: diffs.length,
    diffs,
    beforePlan,
    afterPlan,
    provenance: provenanceEntry,
  };
}

const OP_INPUT = obj({
  op: str('P6 CRUD operation name (e.g. progress.update, assignment.set, baseline.update, globalchange.run, activity.set)', { minLength: 1 }),
  params: { type: 'object', description: 'Operation parameters matching the corresponding solv.<op> schema' },
  meta: { type: ['string', 'object', 'null'], description: 'Provenance tag or metadata note attached to this operation' },
}, ['op', 'params']);

const OP_DIFF_OUT = out({
  index: int('0-based operation index'),
  op: str('operation name'),
  target: str('target entity'),
  summary: str('human-readable field diff summary'),
  changes: arr({ type: 'object' }),
  meta: { type: ['string', 'object', 'null'] },
  result: { type: 'object' },
}, ['index', 'op', 'target', 'summary']);

export const changesApplyTools = [
  {
    name: 'solv.changes.apply',
    since: SINCE,
    title: 'Apply transactional solvarium-changes/1 batch',
    annotations: ann.STAGE,
    description: 'Validate and apply an ordered solvarium-changes/1 batch of P6 CRUD operations atomically (100% all-or-nothing rollback on any error). Supports --dry-run field-level diff preview, per-operation meta provenance notes, and --recalculate false raw write mode.',
    input: obj({
      project: PROJECT,
      schema: { type: 'string', const: CHANGES_SCHEMA, default: CHANGES_SCHEMA, description: 'Changeset schema identifier (solvarium-changes/1)' },
      operations: arr(OP_INPUT, 'Ordered list of P6 CRUD operations to apply atomically', { minItems: 1, maxItems: 500 }),
      dryRun: bool('Preview field-level diffs without modifying the staged project (--dry-run)', false),
      recalculate: bool('Run CPM recalculation before and after applying the batch (--recalculate false for raw mode)', true),
      note: str('Optional batch-level provenance note', { maxLength: 500 }),
    }, ['project', 'operations']),
    output: out({
      project: PROJECT,
      schema: str('changeset schema'),
      batchId: str('unique batch id'),
      dryRun: { type: 'boolean' },
      committed: { type: 'boolean' },
      rolledBack: { type: 'boolean' },
      recalculated: { type: 'boolean' },
      operationCount: int('number of operations'),
      diffs: arr(OP_DIFF_OUT),
      beforePlan: { type: ['object', 'null'] },
      afterPlan: { type: ['object', 'null'] },
      provenance: { type: 'object' },
    }, ['project', 'schema', 'batchId', 'dryRun', 'committed', 'recalculated', 'operationCount', 'diffs']),
    run: (a, { ws }) => applyChangesetBatch(ws, a),
  },
];
