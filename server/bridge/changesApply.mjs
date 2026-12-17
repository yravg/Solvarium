import { randomBytes } from 'node:crypto';
import { E, obj, out, str, int, bool, arr, PROJECT, ann, load, check, plan, planOut } from './tools.mjs';
import { P6_CRUD_OPERATIONS, p6CrudTools } from './p6CrudTools.mjs';
import { serializeProject, reviveProject } from '../../app/src/projects/store.js';
import { fail, validate, BridgeError } from './core.mjs';
import { SUPPORTED_FORMATS, detectScheduleFormat, snapshotSlvModules, restoreSlvModules } from './slvEnvelope.mjs';

const SINCE = '1.8.0';
export const CHANGES_SCHEMA = 'solvarium-changes/1';

let toolByOpCache = null;
function toolByOp() {
  if (!toolByOpCache) {
    toolByOpCache = new Map(p6CrudTools.map(t => [t.name.replace(/^solv\./, ''), t]));
  }
  return toolByOpCache;
}

function normalizeOp(op) {
  return String(op || '').trim().replace(/^solv\./, '');
}

export function applyChangesetBatch(ws, args) {
  const { rec, p: original } = load(ws, args.project);
  const resolvedFormat = detectScheduleFormat(rec, args.format);
  const workingRec = structuredClone(rec);
  const workingProject = reviveProject(E, serializeProject(original));
  const slvSnap = snapshotSlvModules(workingProject, workingRec);
  const recalculate = args.recalculate !== false;
  const dryRun = Boolean(args.dryRun);
  const beforePlan = recalculate ? planOut(workingRec, plan(workingProject, 'cpm', workingRec), 'cpm') : null;
  const diffs = [];
  const batchId = 'chg-' + randomBytes(4).toString('hex');
  const opMap = toolByOp();

  for (let i = 0; i < args.operations.length; i++) {
    const entry = args.operations[i];
    const opKey = normalizeOp(entry.op);
    const handler = P6_CRUD_OPERATIONS[opKey];
    const toolDef = opMap.get(opKey);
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

  const slvModulesPreserved = restoreSlvModules(workingProject, workingRec, slvSnap);
  const envelopePreserved = Boolean(
    workingProject.envelope !== undefined ||
    workingRec.envelope !== undefined ||
    (workingProject.ext && workingProject.ext.envelope !== undefined)
  );
  check(workingProject);
  const afterPlan = recalculate ? planOut(workingRec, plan(workingProject, 'cpm', workingRec), 'cpm') : null;
  const provenanceEntry = {
    batchId,
    schema: CHANGES_SCHEMA,
    format: resolvedFormat,
    appliedAt: new Date().toISOString(),
    note: args.note || null,
    recalculated: recalculate,
    envelopePreserved,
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
    format: resolvedFormat,
    batchId,
    dryRun,
    committed: !dryRun,
    rolledBack: false,
    recalculated: recalculate,
    envelopePreserved,
    slvModulesPreserved,
    operationCount: diffs.length,
    diffs,
    beforePlan,
    afterPlan,
    provenance: provenanceEntry,
  };
}

const OP_INPUT = obj({
  op: str('Universal CRUD operation name (e.g. progress.update, relationship.add, wbs.add, baseline.copy, resource.add, activity.set)', { minLength: 1 }),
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
    title: 'Apply format-universal transactional solvarium-changes/1 batch',
    annotations: ann.STAGE,
    description: 'Validate and apply an ordered solvarium-changes/1 batch of schedule CRUD operations atomically across .slv, .sprj, .xer, P6 XML, MSPDI XML, and JSON (100% all-or-nothing rollback on any error, preserving lossless SourceEnvelope and all full-Solvarium .slv domain modules). Supports --dry-run field-level diff preview, per-operation meta provenance notes, and --recalculate false raw write mode.',
    input: obj({
      project: PROJECT,
      schema: { type: 'string', const: CHANGES_SCHEMA, default: CHANGES_SCHEMA, description: 'Changeset schema identifier (solvarium-changes/1)' },
      format: { type: 'string', enum: ['auto', ...SUPPORTED_FORMATS], default: 'auto', description: 'Schedule format (auto-detects from staged record or explicit slv/sprj/xer/p6xml/mspdi/json)' },
      operations: arr(OP_INPUT, 'Ordered list of schedule CRUD operations to apply atomically', { minItems: 1, maxItems: 500 }),
      dryRun: bool('Preview field-level diffs without modifying the staged project (--dry-run)', false),
      recalculate: bool('Run CPM recalculation before and after applying the batch (--recalculate false for raw mode)', true),
      note: str('Optional batch-level provenance note', { maxLength: 500 }),
    }, ['project', 'operations']),
    output: out({
      project: PROJECT,
      schema: str('changeset schema'),
      format: str('resolved schedule format'),
      batchId: str('unique batch id'),
      dryRun: { type: 'boolean' },
      committed: { type: 'boolean' },
      rolledBack: { type: 'boolean' },
      recalculated: { type: 'boolean' },
      envelopePreserved: { type: 'boolean' },
      slvModulesPreserved: arr({ type: 'string' }),
      operationCount: int('number of operations'),
      diffs: arr(OP_DIFF_OUT),
      beforePlan: { type: ['object', 'null'] },
      afterPlan: { type: ['object', 'null'] },
      provenance: { type: 'object' },
    }, ['project', 'schema', 'format', 'batchId', 'dryRun', 'committed', 'recalculated', 'operationCount', 'diffs']),
    run: (a, { ws }) => applyChangesetBatch(ws, a),
  },
];
