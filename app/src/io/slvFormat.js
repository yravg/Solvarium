import { zipSync, strToU8, strFromU8 } from 'fflate';
import { safeUnzip } from './safeZip.js';
import { engineApi } from '../engine/engineApi.js';

export const SLV_MIME = 'application/vnd.solvarium.slv+zip';
const SLV_EXT = '.slv';
export const SLV_DOMAINS = [
  'project',
  'baselines',
  'risk',
  'optimization',
  'forensics',
  'generative',
  'quality_and_field',
  'views',
  'extensions',
  'dictionaries',
];

const clone = (v) => JSON.parse(JSON.stringify(v == null ? null : v));

function bytesToBase64(u8) {
  if (typeof Buffer !== 'undefined') return Buffer.from(u8).toString('base64');
  let bin = '';
  for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
  return btoa(bin);
}

function base64ToBytes(b64) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function isSlvBytes(bytes, name = '') {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
  const ext = String(name || '').toLowerCase().endsWith(SLV_EXT);
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4B) {
    try {
      const files = safeUnzip(b);
      if (files['manifest.json']) {
        const m = JSON.parse(strFromU8(files['manifest.json']));
        if (m && (m.format === 'SLV1' || m.schema === 'SLV1')) return true;
      }
      if (files['project.json'] && ext) return true;
    } catch {
      return false;
    }
  }
  if (ext && b.length > 0 && b[0] === 0x7B) {
    try {
      const j = JSON.parse(strFromU8(b));
      return !!(j && (j.format === 'SLV1' || j.schema === 'SLV1'));
    } catch {
      return false;
    }
  }
  return false;
}

export function buildSlvDocument(project, extra = {}) {
  const p = clone(project || {});
  const ext = p.extensions && typeof p.extensions === 'object' ? p.extensions : {};
  const dicts = p.dictionaries && typeof p.dictionaries === 'object' ? p.dictionaries : {};
  return {
    format: 'SLV1',
    version: 1,
    project: p,
    baselines: clone(extra.baselines || p.baselines || { list: [], slots: {}, evmSlot: 'project' }),
    risk: clone(extra.risk || p.risk || {}),
    optimization: clone(extra.optimization || p.optimization || {}),
    forensics: clone(extra.forensics || p.forensics || {}),
    generative: clone(extra.generative || p.generative || {}),
    quality_and_field: clone(extra.quality_and_field || p.quality_and_field || {}),
    views: clone(extra.views || p.views || {}),
    extensions: clone({ ...ext, ...(extra.extensions || {}) }),
    dictionaries: clone({
      stepTemplates: dicts.stepTemplates || p.stepTemplates || [],
      resourceRates: dicts.resourceRates || p.resourceRates || {},
      roles: dicts.roles || p.roles || [],
      shifts: dicts.shifts || p.shifts || [],
      costAccounts: dicts.costAccounts || p.costAccounts || [],
      expenses: dicts.expenses || p.expenses || [],
      shared: dicts.shared || {},
      ...(extra.dictionaries || {}),
    }),
    sourceEnvelope: clone(extra.sourceEnvelope || p.sourceEnvelope || {
      originFormat: extra.originFormat || 'SLV',
      preserved: {},
    }),
  };
}

export function encodeSlvDocument(project, extra = {}, { portable = false } = {}) {
  const doc = buildSlvDocument(project, extra);
  const wasmOut = !portable && doc.manifest && engineApi.slvEncode(doc, () => null);
  const rawB64 = wasmOut && (wasmOut.bytesBase64 || wasmOut.base64);
  if (wasmOut && wasmOut.ok && (wasmOut.bytes || rawB64)) {
    const bytes = wasmOut.bytes instanceof Uint8Array
      ? wasmOut.bytes
      : Array.isArray(wasmOut.bytes)
        ? Uint8Array.from(wasmOut.bytes)
        : base64ToBytes(rawB64);
    if (bytes && bytes.length > 4) {
      return { ok: true, bytes, doc, engine: engineApi.lastEngine || 'wasm' };
    }
  }
  const ZIP_MTIME = new Date(2000, 0, 1);
  const files = {};
  const manifest = {
    format: 'SLV1',
    version: 1,
    name: doc.project.name || 'Schedule',
    domains: SLV_DOMAINS,
    originFormat: (doc.sourceEnvelope && doc.sourceEnvelope.originFormat) || 'SLV',
  };
  files['manifest.json'] = [strToU8(JSON.stringify(manifest, null, 2)), { mtime: ZIP_MTIME }];
  for (const d of SLV_DOMAINS) {
    files[`domains/${d}.json`] = [strToU8(JSON.stringify(doc[d] ?? {})), { mtime: ZIP_MTIME }];
  }
  files['envelope/source.json'] = [strToU8(JSON.stringify(doc.sourceEnvelope || {})), { mtime: ZIP_MTIME }];
  const bytes = zipSync(files, { level: 6 });
  return { ok: true, bytes, doc, engine: 'js' };
}

export function decodeSlvDocument(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
  const wasmOut = engineApi.slvDecode(b, () => null);
  const wasmDoc = wasmOut && (wasmOut.doc || wasmOut.document);
  if (wasmOut && wasmOut.ok && wasmDoc && wasmDoc.project && Array.isArray(wasmDoc.project.activities)) {
    // If Rust SLV1 decoded canonical snake_case SlvProject, project it back to JS day-grid shape
    if (wasmDoc.manifest && wasmDoc.project.header && !wasmDoc.project.defaultCal) {
      const envRaw = wasmDoc.envelope && wasmDoc.envelope.raw_json;
      if (envRaw && Array.isArray(envRaw.activities)) {
        return hydrateSlvDoc({ ...wasmDoc, project: envRaw }, engineApi.lastEngine || 'wasm');
      }
      const projOut = engineApi.slvToJsProject(wasmDoc, () => null);
      if (projOut && projOut.ok && projOut.project) {
        return hydrateSlvDoc({ ...wasmDoc, project: projOut.project }, engineApi.lastEngine || 'wasm');
      }
    }
    return hydrateSlvDoc(wasmDoc, engineApi.lastEngine || 'wasm');
  }
  if (b.length >= 2 && b[0] === 0x50 && b[1] === 0x4B) {
    const files = safeUnzip(b);
    if (!files['manifest.json']) throw new Error('Invalid .slv archive: missing manifest.json');
    const manifest = JSON.parse(strFromU8(files['manifest.json']));
    if (!manifest || (manifest.format !== 'SLV1' && manifest.schema !== 'SLV1')) {
      throw new Error('Unsupported .slv manifest format');
    }
    const doc = { format: 'SLV1', version: manifest.version || manifest.schema_version || 1 };
    for (const d of SLV_DOMAINS) {
      const entry = files[`domains/${d}.json`] || files[`ir/${d}.json`] || files[`${d}.json`];
      doc[d] = entry ? JSON.parse(strFromU8(entry)) : {};
    }
    const env = files['envelope/source.json'] || files['envelope/meta.json'];
    doc.sourceEnvelope = env ? JSON.parse(strFromU8(env)) : { originFormat: manifest.originFormat || manifest.origin_format || 'SLV', preserved: {} };
    if (files['envelope/raw_json.json']) {
      try {
        const rawProj = JSON.parse(strFromU8(files['envelope/raw_json.json']));
        if (rawProj && Array.isArray(rawProj.activities)) doc.project = rawProj;
      } catch { /* fall back to ir/project.json */ }
    }
    return hydrateSlvDoc(doc, 'js');
  }
  const text = strFromU8(b);
  const raw = JSON.parse(text);
  if (raw && (raw.format === 'SLV1' || raw.schema === 'SLV1') && raw.project) {
    return hydrateSlvDoc(raw, 'js');
  }
  throw new Error('Unrecognized .slv file payload');
}

function hydrateSlvDoc(doc, engine) {
  const proj = clone(doc.project || {});
  proj.activities = Array.isArray(proj.activities) ? proj.activities : [];
  proj.resources = Array.isArray(proj.resources) ? proj.resources : [];
  proj.calendars = proj.calendars && typeof proj.calendars === 'object' ? proj.calendars : {};
  proj.baselines = clone(doc.baselines || proj.baselines || { list: [], slots: {}, evmSlot: 'project' });
  proj.risk = clone(doc.risk || proj.risk || {});
  proj.optimization = clone(doc.optimization || proj.optimization || {});
  proj.forensics = clone(doc.forensics || proj.forensics || {});
  proj.generative = clone(doc.generative || proj.generative || {});
  proj.quality_and_field = clone(doc.quality_and_field || proj.quality_and_field || {});
  proj.views = clone(doc.views || proj.views || {});
  proj.extensions = clone(doc.extensions || proj.extensions || {});
  proj.dictionaries = clone(doc.dictionaries || proj.dictionaries || {});
  if (proj.dictionaries.stepTemplates) proj.stepTemplates = clone(proj.dictionaries.stepTemplates);
  if (proj.dictionaries.resourceRates) proj.resourceRates = clone(proj.dictionaries.resourceRates);
  if (proj.dictionaries.roles) proj.roles = clone(proj.dictionaries.roles);
  if (proj.dictionaries.shifts) proj.shifts = clone(proj.dictionaries.shifts);
  if (proj.dictionaries.costAccounts) proj.costAccounts = clone(proj.dictionaries.costAccounts);
  if (proj.dictionaries.expenses) proj.expenses = clone(proj.dictionaries.expenses);
  proj.sourceEnvelope = clone(doc.sourceEnvelope || proj.sourceEnvelope || { originFormat: 'SLV', preserved: {} });
  return {
    ok: true,
    engine,
    doc,
    project: proj,
    meta: {
      format: 'SLV1',
      ...(typeof proj.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(proj.startDate) &&
        Number.isFinite(Date.parse(proj.startDate)) && new Date(proj.startDate).toISOString().slice(0, 10) === proj.startDate ? { day0: proj.startDate } : {}),
      name: proj.name || 'Schedule',
      domains: SLV_DOMAINS.filter((d) => doc[d] != null),
      originFormat: proj.sourceEnvelope.originFormat || 'SLV',
      warnings: [],
    },
  };
}

export function detectUniversalFormat(bytes, name = '') {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
  if (isSlvBytes(b, name)) return { ok: true, format: 'SLV', encoding: 'utf-8', engine: 'js' };
  const wasmOut = engineApi.slvDetectFormat(b, () => null);
  if (wasmOut && wasmOut.ok && wasmOut.format) return { ...wasmOut, engine: engineApi.lastEngine || 'wasm' };
  return { ok: true, format: 'UNKNOWN', encoding: 'utf-8', engine: 'js' };
}

export { bytesToBase64, base64ToBytes };
