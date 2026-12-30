// Unified TypeScript contract for IFC STEP (`IFC2X3`, `IFC4`, `IFC4X3_ADD2`),
// version-pinned IFCX (`ifcx_alpha`), and self-contained offline `.slv` (`SLV1`) IO.
// All heavy parsing, serialization, and validation delegate to Rust/WASM (`solvarium-wasm`).
// PR5 consumes this module directly for Steps 1–4 and F187/F12 exchange workflows.

import { engineApi } from '../engine/engineApi.js';
import { encodeSlvDocument, decodeSlvDocument, bytesToBase64, base64ToBytes } from './slvFormat.js';
import { buildIfc43Input } from './ifc43Adapter.ts';

export const IFCX_PINNED_VERSION = 'ifcx_alpha' as const;
export const MAX_IFC_EXCHANGE_BYTES = 100 * 1024 * 1024;

export interface BimUnits {
  length: number;
  area: number;
  volume: number;
  weight: number;
  lengthName?: string;
}

export interface BimBoundingBox {
  min: [number, number, number];
  max: [number, number, number];
  o: [number, number, number];
  u: [number, number, number];
  v: [number, number, number];
  w: [number, number, number];
}

export interface BimMesh {
  positions: number[];
  normals: number[];
  indices: number[];
  color: [number, number, number, number];
}

export interface BimPlacement {
  p: [number, number, number];
  x: [number, number, number];
  y: [number, number, number];
  z: [number, number, number];
}

export interface BimSpatialNode {
  id: string;
  expressId?: number;
  path?: string;
  guid: string;
  cls: string;
  name: string;
  elevation?: number;
  worldPlacement?: BimPlacement;
  children: BimSpatialNode[];
  elementIds: string[];
}

export interface BimElement {
  id: string;
  expressId?: number;
  path?: string;
  guid: string;
  cls: string;
  name: string;
  storey: string;
  worldPlacement?: BimPlacement;
  quantityTypes?: Record<string, Record<string, string>>;
  discipline?: string;
  areaModule?: string;
  deck?: string;
  facility?: string;
  commissioningSystem?: string;
  family?: string;
  activityId?: string;
  box?: BimBoundingBox;
  mesh?: BimMesh;
  props: Record<string, Record<string, unknown>>;
  qsets: Record<string, Record<string, unknown>>;
  unknownAttrs: Record<string, unknown>;
}

export interface BimModelSnapshot {
  format: 'ifc-step' | 'ifcx' | string;
  schema: string;
  ifcxVersion?: string;
  sourceFile: string;
  sourceSha256: string;
  units: BimUnits;
  spatial: BimSpatialNode;
  elements: BimElement[];
  unknownFields: Record<string, unknown>;
}

export interface RulebookControlsSnapshot {
  rulebook?: Record<string, unknown>;
  exclusions?: Array<{ elementId: string; category: string; reason: string; count?: number }>;
  reconciliation?: Record<string, unknown>;
  completeness?: Record<string, unknown>;
  links?: {
    byElementId?: Record<string, string>;
    byGuid?: Record<string, string>;
    byGroupKey?: Record<string, string>;
      rules?: unknown;
    unmatchedElements?: string[];
    unmatchedActivities?: string[];
  };
  baselines?: Record<string, unknown>;
  criticality?: Record<string, unknown>;
  views?: Record<string, unknown>;
  [extraKey: string]: unknown;
}

export interface IfcExchangeParseResult {
  ok: boolean;
  format: 'ifc-step' | 'ifcx' | 'unknown' | string;
  schema: string;
  ifcxVersion?: string;
  errorCode?: string;
  model?: BimModelSnapshot;
  schedule?: Record<string, unknown> | null;
  sourceSha256: string;
  sourceBytesBase64?: string;
  warnings: string[];
  errors: string[];
}

export interface IfcExchangeWriteResult {
  ok: boolean;
  format: 'ifc-step' | 'ifcx';
  schema: string;
  ifcxVersion?: string;
  text: string;
  bytes: Uint8Array;
  sha256: string;
  elementCount: number;
  taskCount: number;
  warnings: string[];
  error?: string;
}

export interface IfcValidationReport {
  ok: boolean;
  format: string;
  schema: string;
  ifcxVersion?: string;
  sha256: string;
  entityCount: number;
  elementCount: number;
  taskCount: number;
  danglingRefs: number;
  warnings: string[];
  errors: string[];
}

function toBytes(input: Uint8Array | ArrayBuffer | string): Uint8Array {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  return new TextEncoder().encode(String(input || ''));
}

export function detectModelFormat(
  input: Uint8Array | ArrayBuffer | string,
  filename = '',
): 'ifc' | 'ifcx' | 'slv' | 'unknown' {
  const bytes = toBytes(input);
  const low = String(filename || '').toLowerCase();
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && low.endsWith('.slv')) {
    return 'slv';
  }
  const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 4096)).trimStart();
  if (head.startsWith('ISO-10303-21')) return 'ifc';
  if (head.startsWith('{') && (head.includes('"ifcxVersion"') || head.includes('ifcx.dev/') || head.includes('"bsi::ifc::class"'))) {
    return 'ifcx';
  }
  if (low.endsWith('.ifcx')) return 'ifcx';
  if (low.endsWith('.ifc')) return 'ifc';
  if (low.endsWith('.slv')) return 'slv';
  return 'unknown';
}

export function importIfcOrIfcx(
  input: Uint8Array | ArrayBuffer | string,
  filename = 'model.ifc',
): IfcExchangeParseResult {
  const bytes = toBytes(input);
  if (bytes.length > MAX_IFC_EXCHANGE_BYTES) {
    return {
      ok: false,
      format: detectModelFormat(bytes, filename),
      schema: '',
      errorCode: 'size',
      sourceSha256: '',
      warnings: [],
      errors: [`File exceeds maximum supported size (${MAX_IFC_EXCHANGE_BYTES / (1024 * 1024)} MB).`],
    };
  }
  const fmt = detectModelFormat(bytes, filename);
  if (fmt !== 'ifcx' && fmt !== 'ifc') {
    return { ok: false, format: fmt, schema: '', errorCode: 'unsupported', sourceSha256: '', warnings: [], errors: ['Choose an IFC STEP or IFCX model.'] };
  }
  const res =
    fmt === 'ifcx'
      ? (engineApi.ifcxParse(bytes, filename) ?? {
          ok: false,
          format: 'ifcx',
          schema: '',
          errorCode: 'engine',
          sourceSha256: '',
          warnings: [],
          errors: ['Rust/WASM IFCX engine is not loaded.'],
        })
      : (engineApi.ifcModelParse(bytes, filename) ?? {
          ok: false,
          format: 'ifc-step',
          schema: '',
          errorCode: 'engine',
          sourceSha256: '',
          warnings: [],
          errors: ['Rust/WASM IFC STEP engine is not loaded.'],
        });
  return {
    ...(res as IfcExchangeParseResult),
    sourceBytesBase64: res && res.ok ? bytesToBase64(bytes) : undefined,
  };
}

export function exportModelToIfcStep(
  model: BimModelSnapshot,
  project?: Record<string, unknown> | null,
  cpm?: Record<string, unknown> | null,
  opts: { startISO?: string; author?: string; timestamp?: string } = {},
): IfcExchangeWriteResult {
  const schedule = project && Array.isArray(project.activities) && project.activities.length > 0
    ? buildIfc43Input(project, cpm || null, { startISO: opts.startISO })
    : undefined;
  const raw = (engineApi.ifcModelWrite({
    model,
    schedule,
    author: opts.author || 'Solvarium',
    timestamp: opts.timestamp || '2026-12-30T00:00:00',
  }) ?? {
    ok: false,
    format: 'ifc-step',
    schema: 'IFC4X3_ADD2',
    text: '',
    sha256: '',
    elementCount: 0,
    taskCount: 0,
    warnings: [],
    error: 'Rust/WASM IFC writer is not loaded.',
  }) as Omit<IfcExchangeWriteResult, 'bytes'>;
  return {
    ...raw,
    format: 'ifc-step',
    bytes: new TextEncoder().encode(raw.text || ''),
  };
}

export function exportModelToIfcx(
  model: BimModelSnapshot,
  project?: Record<string, unknown> | null,
  cpm?: Record<string, unknown> | null,
  opts: { startISO?: string; author?: string; timestamp?: string } = {},
): IfcExchangeWriteResult {
  const schedule = project && Array.isArray(project.activities) && project.activities.length > 0
    ? buildIfc43Input(project, cpm || null, { startISO: opts.startISO })
    : undefined;
  const raw = (engineApi.ifcxWrite({
    model,
    schedule,
    author: opts.author || 'Solvarium',
    timestamp: opts.timestamp || '2026-12-30T00:00:00.000Z',
  }) ?? {
    ok: false,
    format: 'ifcx',
    schema: IFCX_PINNED_VERSION,
    ifcxVersion: IFCX_PINNED_VERSION,
    text: '',
    sha256: '',
    elementCount: 0,
    taskCount: 0,
    warnings: [],
    error: 'Rust/WASM IFCX writer is not loaded.',
  }) as Omit<IfcExchangeWriteResult, 'bytes'>;
  return {
    ...raw,
    format: 'ifcx',
    bytes: new TextEncoder().encode(raw.text || ''),
  };
}

export function validateIfcOrIfcx(
  input: Uint8Array | ArrayBuffer | string,
  formatHint?: 'ifc' | 'ifcx',
): IfcValidationReport {
  const bytes = toBytes(input);
  const fmt = formatHint || detectModelFormat(bytes);
  if (fmt === 'ifcx') {
    return (engineApi.ifcxValidate(bytes) ?? {
      ok: false,
      format: 'ifcx',
      schema: '',
      sha256: '',
      entityCount: 0,
      elementCount: 0,
      taskCount: 0,
      danglingRefs: 0,
      warnings: [],
      errors: ['Rust/WASM IFCX validator is not loaded.'],
    }) as IfcValidationReport;
  }
  return (engineApi.ifcValidate(bytes) ?? {
    ok: false,
    format: 'ifc-step',
    schema: '',
    sha256: '',
    entityCount: 0,
    elementCount: 0,
    taskCount: 0,
    danglingRefs: 0,
    warnings: [],
    errors: ['Rust/WASM IFC validator is not loaded.'],
  }) as IfcValidationReport;
}

export function extractRulebookControlsFromProject(
  project: Record<string, unknown>,
): RulebookControlsSnapshot {
  const ext = (project.ext && typeof project.ext === 'object' ? project.ext : {}) as Record<string, Record<string, unknown>>;
  const existing = (project.rulebookControls && typeof project.rulebookControls === 'object'
    ? project.rulebookControls
    : {}) as RulebookControlsSnapshot;
  const baselines = project.baselines as Record<string, unknown> | undefined;
  const { list, slots, evmSlot, ...baselineSettings } = baselines || {};
  const hasBaselineData = (Array.isArray(list) && list.length > 0)
    || (slots && Object.keys(slots).length > 0)
    || (evmSlot && evmSlot !== 'project')
    || Object.keys(baselineSettings).length > 0;
  const risk = project.risk as Record<string, unknown> | undefined;
  const { snapshot: _model, ...views } = ext.F187 || {};
  void _model;
  return {
    ...existing,
    rulebook: existing.rulebook || (ext.F48 as Record<string, unknown> | undefined),
    links: existing.links || {
      byGroupKey: ((ext.F12?.ifc as Record<string, unknown> | undefined)?.bind as Record<string, string> | undefined) || {},
      byGuid: (ext.F187?.links as Record<string, string> | undefined) || {},
    },
    baselines: existing.baselines || (hasBaselineData ? baselines : undefined),
    criticality: existing.criticality || (risk && Object.keys(risk).length ? risk : undefined),
    views: existing.views || (Object.keys(views).length ? views : undefined),
  };
}

export function packProjectToSlv(
  project: Record<string, unknown>,
  extra: {
    bimModel?: BimModelSnapshot | null;
    rulebookControls?: RulebookControlsSnapshot | null;
    sourceText?: string;
    sourceBytesBase64?: string;
    sourceFormat?: 'IFC' | 'IFCX' | 'SLV';
    sourceFilename?: string;
    sourceSha256?: string;
    unknownFields?: Record<string, unknown>;
  } = {},
): { ok: boolean; bytes: Uint8Array; doc: Record<string, unknown>; engine: string } {
  const ext = project.ext as { F187?: { snapshot?: BimModelSnapshot }; F12?: { ifc?: { snapshot?: BimModelSnapshot; sourceBytesBase64?: string; sourceSha256?: string } } } | undefined;
  const binding = ext?.F12?.ifc;
  const bimModel = extra.bimModel || (project.bimModel as BimModelSnapshot | undefined) || ext?.F187?.snapshot || binding?.snapshot || null;
  const rulebookControls = extra.rulebookControls || extractRulebookControlsFromProject(project);
  const env: Record<string, unknown> = {
    ...((project.sourceEnvelope as Record<string, unknown> | undefined) || {}),
    originFormat: extra.sourceFormat || (bimModel?.format === 'ifcx' ? 'IFCX' : bimModel ? 'IFC' : 'SLV'),
    originalFilename: extra.sourceFilename || bimModel?.sourceFile,
    sourceSha256: extra.sourceSha256 || bimModel?.sourceSha256,
  };
  if (extra.sourceText) {
    if (extra.sourceFormat === 'IFCX' || bimModel?.format === 'ifcx') env.ifcxText = extra.sourceText;
    else env.ifcText = extra.sourceText;
  }
  const sourceBytes = extra.sourceBytesBase64 || (binding?.sourceSha256 === bimModel?.sourceSha256 && binding?.sourceBytesBase64);
  if (sourceBytes) env.sourceBytesBase64 = sourceBytes;
  if (extra.unknownFields) env.unknownFields = extra.unknownFields;
  return encodeSlvDocument(project, {
    bimModel,
    rulebookControls,
    sourceEnvelope: env,
    originFormat: env.originFormat,
  }) as { ok: boolean; bytes: Uint8Array; doc: Record<string, unknown>; engine: string };
}

export function recoverModelSource(project: Record<string, unknown>): { filename: string; bytes: Uint8Array } | null {
  const ext = project.ext as { F12?: { ifc?: { file?: string; sourceBytesBase64?: string } } } | undefined;
  const envelope = project.sourceEnvelope as Record<string, unknown> | undefined;
  const binding = ext?.F12?.ifc;
  if (binding?.file && binding.sourceBytesBase64) {
    return { filename: binding.file, bytes: base64ToBytes(binding.sourceBytesBase64) };
  }
  if (!envelope || typeof envelope.originalFilename !== 'string') return null;
  if (typeof envelope.sourceBytesBase64 === 'string') {
    return { filename: envelope.originalFilename, bytes: base64ToBytes(envelope.sourceBytesBase64) };
  }
  const text = envelope.ifcxText ?? envelope.ifcText;
  return typeof text === 'string' ? { filename: envelope.originalFilename, bytes: toBytes(text) } : null;
}

export function unpackProjectFromSlv(bytes: Uint8Array | ArrayBuffer): {
  ok: boolean;
  project: Record<string, unknown>;
  bimModel: BimModelSnapshot | null;
  rulebookControls: RulebookControlsSnapshot | null;
  sourceEnvelope: Record<string, unknown>;
  meta: Record<string, unknown>;
} {
  const res = decodeSlvDocument(toBytes(bytes)) as {
    ok: boolean;
    project: Record<string, unknown>;
    meta: Record<string, unknown>;
  };
  const project = res.project || {};
  return {
    ok: !!res.ok,
    project,
    bimModel: (project.bimModel as BimModelSnapshot | undefined) || null,
    rulebookControls: (project.rulebookControls as RulebookControlsSnapshot | undefined) || null,
    sourceEnvelope: (project.sourceEnvelope as Record<string, unknown> | undefined) || {},
    meta: res.meta || {},
  };
}

/**
 * Convert a `BimModelSnapshot` (from `.ifcx` or offline-reopened `.slv`) into the exact
 * `F187Window` / `Bim3dView` worker handle shape so existing 3D/4D screens work offline with zero duplicate viewer.
 */
export function modelSnapshotToWorkerResult(model: BimModelSnapshot) {
  let nextNum = 1;
  const elIdToNum = new Map<string, number>();
  const numToEl = new Map<number, BimElement>();
  const meshes: Array<{
    id: number;
    parts: Array<{
      positions: Float32Array;
      normals: Float32Array;
      indices: Uint32Array;
      matrix: number[];
      color: { x: number; y: number; z: number; w: number };
    }>;
  }> = [];
  const index: Array<{
    id: number;
    cls: string;
    name: string;
    guid: string;
    family: string;
    systems: Array<{ id: number; name: string }>;
  }> = [];

  const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const el of model.elements || []) {
    const numId = typeof el.expressId === 'number' && el.expressId > 0 ? el.expressId : nextNum++;
    elIdToNum.set(el.id, numId);
    numToEl.set(numId, el);
    index.push({
      id: numId,
      cls: el.cls,
      name: el.name,
      guid: el.guid,
      family: el.family || '',
      systems: el.commissioningSystem ? [{ id: numId + 100000, name: el.commissioningSystem }] : [],
    });
    if (el.mesh && el.mesh.positions.length >= 9 && el.mesh.indices.length >= 3) {
      const c = el.mesh.color || [0.62, 0.72, 0.84, 1.0];
      meshes.push({
        id: numId,
        parts: [
          {
            positions: Float32Array.from(el.mesh.positions),
            normals: Float32Array.from(el.mesh.normals),
            indices: Uint32Array.from(el.mesh.indices),
            matrix: IDENTITY,
            color: { x: c[0], y: c[1], z: c[2], w: c[3] ?? 1 },
          },
        ],
      });
    }
  }

  let spNum = 900000;
  const convertSpatial = (node: BimSpatialNode): Record<string, unknown> => ({
    id: node.expressId || spNum++,
    type: node.cls,
    name: node.name,
    guid: node.guid,
    children: [
      ...(node.children || []).map(convertSpatial),
      ...(node.elementIds || [])
        .map((eid) => {
          const nid = elIdToNum.get(eid);
          const el = nid != null ? numToEl.get(nid) : null;
          return el ? { id: nid, type: el.cls, name: el.name, guid: el.guid, children: [] } : null;
        })
        .filter(Boolean),
    ],
  });

  const propsOf = (elNum: number) => {
    const el = numToEl.get(elNum);
    if (!el) return { attributes: { Class: '', Name: '', GlobalId: '' }, psets: [], qsets: [] };
    return {
      attributes: { Class: el.cls, Name: el.name, GlobalId: el.guid },
      psets: Object.entries(el.props || {}).map(([name, map]) => ({
        name,
        props: Object.entries(map || {}).map(([k, v]) => ({ name: k, value: v })),
      })),
      qsets: Object.entries(el.qsets || {}).map(([name, map]) => ({
        name,
        props: Object.entries(map || {}).map(([k, v]) => ({ name: k, value: v })),
      })),
    };
  };

  return {
    schema: model.ifcxVersion || model.schema || 'IFC4X3_ADD2',
    meshes,
    spatial: convertSpatial(model.spatial),
    index,
    units: {
      Length: model.units?.length ?? 1,
      Area: model.units?.area ?? 1,
      Volume: model.units?.volume ?? 1,
      Weight: model.units?.weight ?? 1,
    },
    props: async (elNum: number) => propsOf(elNum),
    find: async (ids: number[], q: { cls?: string; value?: string }) =>
      ids.filter((id) => {
        const el = numToEl.get(id);
        if (!el) return false;
        if (q?.cls && el.cls !== q.cls) return false;
        if (q?.value && !el.name.toLowerCase().includes(String(q.value).toLowerCase())) return false;
        return true;
      }),
    values: async (ids: number[], prop: string) => {
      const out: Record<number, unknown> = {};
      for (const id of ids) {
        const el = numToEl.get(id);
        if (!el) continue;
        for (const pmap of Object.values(el.props || {})) {
          if (prop in pmap) out[id] = pmap[prop];
        }
      }
      return out;
    },
    close: () => {},
  };
}

/**
 * Map a `BimModelSnapshot` + `RulebookControlsSnapshot` directly to the input shapes of
 * PR4's `model4dFlowEngine.ts` (`ModelElementInput[]`, `LinkableElementInput[]`, `FourDElementInput[]`).
 */
export function modelElementsToFlowInputs(
  model: BimModelSnapshot,
  controls?: RulebookControlsSnapshot | null,
) {
  const exclById = new Map(
    (controls?.exclusions || []).map((x) => [x.elementId, x]),
  );
  return (model.elements || []).map((el) => {
    const ex = exclById.get(el.id);
    return {
      id: el.id,
      guid: el.guid,
      name: el.name,
      bindingKey: el.guid || el.id,
      component: el.family || el.name,
      discipline: el.discipline || 'Equipment',
      areaModule: el.areaModule || el.storey || 'General',
      deck: el.deck || el.storey || 'Level 0',
      areaDeck: [el.areaModule, el.deck || el.storey].filter(Boolean).join(' / ') || 'General',
      facility: el.facility || model.spatial?.name || 'Facility',
      ifcClass: el.cls,
      commissioningSystem: el.commissioningSystem || '',
      activityId: controls?.links?.byElementId?.[el.id] || controls?.links?.byGuid?.[el.guid] || el.activityId || '',
      excluded: !!ex,
      exclusionCategory: ex?.category,
      exclusionReason: ex?.reason,
      elementCount: 1,
    };
  });
}
