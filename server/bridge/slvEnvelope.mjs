import { createHash } from 'node:crypto';
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';
import { serializeProject, reviveProject } from '../../app/src/projects/store.js';

export const SLV_FORMAT_ID = 'SLV1';
export const SUPPORTED_FORMATS = Object.freeze(['slv', 'sprj', 'xer', 'p6xml', 'mspdi', 'json']);
export const SLV_DOMAIN_MODULES = Object.freeze([
  'risk',
  'optimization',
  'forensics',
  'generative',
  'quality_and_field',
  'views',
  'extensions',
  'dictionaries',
  'envelope',
]);

export function detectScheduleFormat(rec, explicitFormat) {
  const raw = String(explicitFormat && explicitFormat !== 'auto' ? explicitFormat : (rec && rec.format) || 'json').trim().toLowerCase();
  if (raw === 'slv' || raw === 'slv1') return 'slv';
  if (raw === 'sprj' || raw === 'spider') return 'sprj';
  if (raw === 'xer' || raw === 'p6') return 'xer';
  if (raw === 'p6xml' || raw === 'p6_xml' || raw === 'xml') return 'p6xml';
  if (raw === 'mspdi' || raw === 'msp' || raw === 'mspxml' || raw === 'mpp') return 'mspdi';
  return 'json';
}

export function snapshotSlvModules(p, rec) {
  const modules = {};
  for (const key of SLV_DOMAIN_MODULES) {
    if (p && p[key] !== undefined) modules[key] = structuredClone(p[key]);
  }
  const extF = {};
  if (p && p.ext && typeof p.ext === 'object') {
    for (const [k, v] of Object.entries(p.ext)) {
      if (/^F\d+/.test(k) || SLV_DOMAIN_MODULES.includes(k)) {
        extF[k] = structuredClone(v);
      }
    }
  }
  const recEnvelope = rec && rec.envelope !== undefined ? structuredClone(rec.envelope) : undefined;
  return { modules, extF, recEnvelope };
}

export function restoreSlvModules(p, rec, snap, touched = new Set()) {
  if (!snap || !p) return [];
  const preserved = [];
  for (const [key, val] of Object.entries(snap.modules || {})) {
    if (!touched.has(key) && p[key] === undefined) {
      p[key] = structuredClone(val);
    }
    if (p[key] !== undefined) preserved.push(key);
  }
  if (Object.keys(snap.extF || {}).length) {
    if (!p.ext || typeof p.ext !== 'object') p.ext = {};
    for (const [k, v] of Object.entries(snap.extF)) {
      if (!touched.has('ext.' + k) && p.ext[k] === undefined) {
        p.ext[k] = structuredClone(v);
      }
      if (p.ext[k] !== undefined) preserved.push('ext.' + k);
    }
  }
  if (snap.recEnvelope !== undefined && rec && rec.envelope === undefined) {
    rec.envelope = structuredClone(snap.recEnvelope);
  }
  if (rec && rec.envelope !== undefined && !preserved.includes('envelope')) preserved.push('envelope');
  return preserved;
}

function sha256Hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function writeZipDeterministic(entries) {
  const names = Object.keys(entries).sort();
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const name of names) {
    const nameBuf = Buffer.from(name, 'utf8');
    const raw = Buffer.isBuffer(entries[name]) ? entries[name] : Buffer.from(String(entries[name]), 'utf8');
    const comp = deflateRawSync(raw);
    const crc = crc32(raw) >>> 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBuf, comp);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comp.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuf);
    offset += local.length + nameBuf.length + comp.length;
  }
  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(names.length, 8);
  eocd.writeUInt16LE(names.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function readZipDeterministic(buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  let eocdOffset = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
    if (b.readUInt32LE(i) === 0x06054b50) { eocdOffset = i; break; }
  }
  if (eocdOffset < 0) throw new Error('invalid SLV1 container: missing EOCD');
  const count = b.readUInt16LE(eocdOffset + 10);
  let ptr = b.readUInt32LE(eocdOffset + 16);
  const out = {};
  for (let i = 0; i < count; i++) {
    if (b.readUInt32LE(ptr) !== 0x02014b50) throw new Error('invalid SLV1 central header');
    const method = b.readUInt16LE(ptr + 10);
    const compSize = b.readUInt32LE(ptr + 20);
    const nameLen = b.readUInt16LE(ptr + 28);
    const extraLen = b.readUInt16LE(ptr + 30);
    const cmtLen = b.readUInt16LE(ptr + 32);
    const localOff = b.readUInt32LE(ptr + 42);
    const name = b.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');
    const lNameLen = b.readUInt16LE(localOff + 26);
    const lExtraLen = b.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const slice = b.subarray(dataStart, dataStart + compSize);
    out[name] = method === 8 ? inflateRawSync(slice) : slice;
    ptr += 46 + nameLen + extraLen + cmtLen;
  }
  return out;
}

export function encodeSlvContainer(p, rec = {}) {
  const serialized = serializeProject(p);
  const parsed = JSON.parse(serialized);
  const modules = {};
  for (const key of SLV_DOMAIN_MODULES) {
    if (parsed[key] !== undefined) modules[key] = parsed[key];
  }
  const envelope = parsed.envelope ?? rec.envelope ?? (parsed.ext && parsed.ext.envelope) ?? null;
  const originFormat = detectScheduleFormat(rec);
  const irProject = JSON.stringify({
    name: rec.name || parsed.name || 'Project',
    format: originFormat,
    startDate: rec.startDate || null,
    dataDate: rec.dataDate || null,
    provenance: rec.provenance || [],
    project: parsed,
  });
  const irModules = JSON.stringify({
    modules,
    ext: parsed.ext || {},
  });
  const files = {
    'ir/project.json': Buffer.from(irProject, 'utf8'),
    'ir/modules.json': Buffer.from(irModules, 'utf8'),
    'ir/activities.json': Buffer.from(JSON.stringify(parsed.activities || []), 'utf8'),
    'ir/calendars.json': Buffer.from(JSON.stringify(parsed.calendars || {}), 'utf8'),
    'ir/dictionaries.json': Buffer.from(JSON.stringify({
      resources: parsed.resources || [],
      dictionaries: parsed.dictionaries || (parsed.ext && parsed.ext.dictionaries) || {},
    }), 'utf8'),
    'ir/baselines.json': Buffer.from(JSON.stringify((parsed.ext && parsed.ext.baselines) || { slots: {}, items: [] }), 'utf8'),
  };
  if (envelope !== null) {
    files['envelope/meta.json'] = Buffer.from(JSON.stringify({ source_format: originFormat, preserved: true }), 'utf8');
    files['envelope/payload.json'] = Buffer.from(JSON.stringify(envelope), 'utf8');
  }
  const sha256Ir = sha256Hex(files['ir/project.json']);
  const manifest = {
    format: SLV_FORMAT_ID,
    schema_version: 1,
    created_by: 'solvarium-bridge/1.8.0',
    origin_format: originFormat,
    sha256_ir: sha256Ir,
    has_source_envelope: envelope !== null,
    slv_modules: Object.keys(modules),
  };
  files['manifest.json'] = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
  const checksumLines = Object.keys(files).sort().map(k => sha256Hex(files[k]) + '  ' + k);
  files['checksums.sha256'] = Buffer.from(checksumLines.join('\n') + '\n', 'utf8');
  return { bytes: writeZipDeterministic(files), manifest };
}

export function decodeSlvContainer(E, bytes) {
  const entries = readZipDeterministic(bytes);
  if (!entries['manifest.json'] || !entries['ir/project.json']) {
    throw new Error('invalid SLV1 container: missing manifest.json or ir/project.json');
  }
  const manifest = JSON.parse(entries['manifest.json'].toString('utf8'));
  if (manifest.format !== SLV_FORMAT_ID) throw new Error('unsupported SLV format ' + manifest.format);
  if (entries['checksums.sha256']) {
    const lines = entries['checksums.sha256'].toString('utf8').trim().split('\n').filter(Boolean);
    for (const line of lines) {
      const [expected, file] = line.split(/\s{2,}/);
      if (!entries[file] || sha256Hex(entries[file]) !== expected) {
        throw new Error('SLV1 checksum mismatch on ' + file);
      }
    }
  }
  const irProject = JSON.parse(entries['ir/project.json'].toString('utf8'));
  const p = reviveProject(E, JSON.stringify(irProject.project));
  const envelope = entries['envelope/payload.json'] ? JSON.parse(entries['envelope/payload.json'].toString('utf8')) : null;
  if (envelope !== null && p.envelope === undefined) p.envelope = envelope;
  return {
    manifest,
    project: p,
    meta: {
      name: irProject.name,
      format: irProject.format,
      startDate: irProject.startDate,
      dataDate: irProject.dataDate,
      provenance: irProject.provenance || [],
    },
    envelope,
  };
}
