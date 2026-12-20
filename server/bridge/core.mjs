// Solvarium bridge core (BRG-1): one registry of `solv.*` tools, shared by the CLI (solv.mjs), the stdio MCP server (stdio.mjs)
// and the Streamable HTTP server (http.mjs). Contract with yraverageMilestone: its docs/architecture/app-bridge.md.
//   - a tool = { name, title, description, since, annotations, input (JSON Schema), output (JSON Schema), write?, run(args, ctx) }
//   - every input is checked against its schema (subset validator below, defaults filled) before run; additionalProperties false everywhere
//   - errors: BridgeError(code, message) with code in ERROR_CODES; anything else thrown is reported as `unavailable`
//   - read-only unless ctx.write (SOLV_BRIDGE_WRITE=1 locally; never for HTTP callers)
//   - a tool with destructiveHint changes nothing until the caller sends back its single-use confirm_token (5 minutes, bound to the tool and the arguments); the env write gate still applies first
//   - one audit line per call: <iso> <tool> <sha256(args)[0:12]> <status>  in <workspace>/bridge.log (or SOLV_BRIDGE_LOG)
//   - manifest { app, bridgeVersion, tools: [{ name, since, hash }] }, hash = sha256 of canon({ name, annotations, input, output })
import { createHash, randomBytes } from 'node:crypto';
import { createConfirmStore } from './confirm.mjs';
import { mkdirSync, appendFileSync, readFileSync, writeFileSync, existsSync, readdirSync, unlinkSync, statSync } from 'node:fs';
import { join, resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP = 'solvarium', BRIDGE_VERSION = '1.8.0';
export const ERROR_CODES = ['invalid_input', 'forbidden', 'not_found', 'unknown_tool', 'unavailable', 'quota_exceeded'];
export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export class BridgeError extends Error {
  constructor(code, message) { super(message); this.code = ERROR_CODES.includes(code) ? code : 'unavailable'; }
}
export const fail = (code, message) => { throw new BridgeError(code, message); };

// canonical JSON: object keys sorted recursively (the hash the peer computes the same way)
export const canon = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1))) : x));
export const sha256 = s => createHash('sha256').update(s).digest('hex');
export const schemaHash = t => sha256(canon({ name: t.name, annotations: t.annotations || {}, input: t.input, output: t.output }));

// ---- JSON Schema subset: type (string | array of), properties, required, additionalProperties false, items, enum, const,
//      minimum, maximum, minLength, maxLength, pattern, minItems, maxItems, default, oneOf (first match), format date (YYYY-MM-DD)
const typeOf = v => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
const isType = (v, t) => t === 'number' ? typeof v === 'number' && Number.isFinite(v) : t === 'integer' ? Number.isInteger(v) : typeOf(v) === t;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
export function validate(schema, value, path = 'input') {
  if (value === undefined && schema.default !== undefined) value = structuredClone(schema.default);
  if (value === undefined) return undefined; // an absent optional property; required ones are checked by the parent object
  if (schema.oneOf) {
    const errs = [];
    for (const s of schema.oneOf) { try { return validate(s, value, path); } catch (e) { errs.push(e.message); } }
    fail('invalid_input', path + ' matches none of the allowed shapes (' + errs[0] + ')');
  }
  if (schema.const !== undefined && value !== schema.const) fail('invalid_input', path + ' must be ' + JSON.stringify(schema.const));
  if (schema.type) {
    const ts = [].concat(schema.type);
    if (!ts.some(t => isType(value, t))) fail('invalid_input', path + ' must be ' + ts.join(' or ') + ' (got ' + typeOf(value) + ')');
  }
  if (schema.enum && !schema.enum.includes(value)) fail('invalid_input', path + ' must be one of ' + schema.enum.join(', '));
  if (typeof value === 'number') {
    if (schema.minimum != null && value < schema.minimum) fail('invalid_input', path + ' must be at least ' + schema.minimum);
    if (schema.maximum != null && value > schema.maximum) fail('invalid_input', path + ' must be at most ' + schema.maximum);
  }
  if (typeof value === 'string') {
    if (schema.minLength != null && value.length < schema.minLength) fail('invalid_input', path + ' must have at least ' + schema.minLength + ' characters');
    if (schema.maxLength != null && value.length > schema.maxLength) fail('invalid_input', path + ' must have at most ' + schema.maxLength + ' characters');
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) fail('invalid_input', path + ' does not match ' + schema.pattern);
    if (schema.format === 'date' && (!ISO.test(value) || isNaN(Date.parse(value)))) fail('invalid_input', path + ' must be a date YYYY-MM-DD');
  }
  if (Array.isArray(value)) {
    if (schema.minItems != null && value.length < schema.minItems) fail('invalid_input', path + ' needs at least ' + schema.minItems + ' items');
    if (schema.maxItems != null && value.length > schema.maxItems) fail('invalid_input', path + ' takes at most ' + schema.maxItems + ' items');
    if (schema.items) value = value.map((v, i) => validate(schema.items, v, path + '[' + i + ']'));
  }
  if (typeOf(value) === 'object' && (schema.properties || schema.additionalProperties !== undefined)) {
    const props = schema.properties || {}, out = {};
    for (const k of Object.keys(value)) {
      if (props[k]) continue;
      if (schema.additionalProperties === false) fail('invalid_input', path + ' has no property ' + k);
      out[k] = typeof schema.additionalProperties === 'object' ? validate(schema.additionalProperties, value[k], path + '.' + k) : value[k];
    }
    for (const k of schema.required || []) if (value[k] === undefined && props[k] && props[k].default === undefined) fail('invalid_input', path + '.' + k + ' is required');
    for (const [k, s] of Object.entries(props)) { const v = validate(s, value[k], path + '.' + k); if (v !== undefined) out[k] = v; }
    return out;
  }
  return value;
}

// ---- workspace: <SOLV_BRIDGE_DIR | repo/.solv-bridge>/{projects,out,inbox}; bridge.log beside them. Gitignored.
export function workspace(dir = process.env.SOLV_BRIDGE_DIR || join(REPO, '.solv-bridge')) {
  const root = resolve(dir), sub = n => { const p = join(root, n); mkdirSync(p, { recursive: true }); return p; };
  const dirs = { p: sub('projects'), s: sub('sets') }, out = sub('out'), inbox = sub('inbox');
  const ID = /^[ps]-[0-9a-f]{8}$/, FILE = /^[\w.\- ()]{1,128}$/, what = id => (String(id).startsWith('s-') ? 'scenario set' : 'project');
  const pathOf = id => { if (!ID.test(id || '')) fail('invalid_input', 'id ' + JSON.stringify(id) + ' looks like p-1a2b3c4d (project) or s-1a2b3c4d (scenario set)'); return join(dirs[id[0]], id + '.json'); };
  return {
    root, out, inbox,
    newId: (prefix = 'p') => prefix + '-' + randomBytes(4).toString('hex'),
    save(id, rec) { writeFileSync(pathOf(id), JSON.stringify(rec)); return id; },
    load(id) { const p = pathOf(id); if (!existsSync(p)) fail('not_found', 'no ' + what(id) + ' ' + id + ' (solv.project.list shows what is staged)'); return JSON.parse(readFileSync(p, 'utf8')); },
    drop(id) { const p = pathOf(id); if (!existsSync(p)) fail('not_found', 'no ' + what(id) + ' ' + id); unlinkSync(p); },
    list: (prefix = 'p') => readdirSync(dirs[prefix]).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)),
    // a basename in the inbox: no folder, no `..`, no drive; the caller drops files there, the tool never takes a path
    inboxFile(name) {
      if (!FILE.test(name || '') || name !== basename(name) || name.startsWith('.')) fail('invalid_input', 'file is a plain file name inside the inbox ' + inbox);
      const p = join(inbox, name); if (!existsSync(p) || !statSync(p).isFile()) fail('not_found', 'no file ' + name + ' in the inbox ' + inbox);
      return p;
    },
    inboxList: () => readdirSync(inbox).filter(f => !f.startsWith('.') && statSync(join(inbox, f)).isFile()),
    // an output file under out/: the name is made here, never by the caller
    write(stem, ext, data) {
      const safe = String(stem || 'export').replace(/[^\w.\-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'export';
      const name = safe + '-' + randomBytes(3).toString('hex') + '.' + ext, p = join(out, name);
      writeFileSync(p, data); return { file: name, path: p, bytes: statSync(p).size };
    },
  };
}

export function auditLine(file, tool, args, status) {
  try { appendFileSync(file, new Date().toISOString() + ' ' + tool + ' ' + sha256(canon(args ?? {})).slice(0, 12) + ' ' + status + '\n'); } catch { /* the log never breaks a call */ }
}

// ---- the registry
export function createBridge(tools, opts = {}) {
  const byName = new Map();
  for (const t of tools) {
    if (!/^solv\.[a-z]+(\.[a-z]+(?:_[a-z]+)*){1,2}$/.test(t.name)) throw new Error('tool name ' + t.name + ' is not solv.<noun>.<verb>');
    if (byName.has(t.name)) throw new Error('tool ' + t.name + ' registered twice');
    byName.set(t.name, t);
  }
  const ws = opts.ws || workspace(), log = opts.log || process.env.SOLV_BRIDGE_LOG || join(ws.root, 'bridge.log');
  const confirms = opts.confirm || createConfirmStore();
  // toolsets (BRG-14): the <noun> of solv.<noun>.<verb>; a key or OAuth token limited to some sees and runs only those (solv.server.info always)
  const setOf = t => t.name.split('.')[1], toolsets = [...new Set([...byName.values()].map(setOf))].sort();
  const inSets = (t, ctx) => !ctx.toolsets || ctx.toolsets.includes('*') || t.name === 'solv.server.info' || ctx.toolsets.includes(setOf(t));
  const visible = ctx => [...byName.values()].filter(t => (!t.write || ctx.write) && inSets(t, ctx));
  const describe = t => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.input, outputSchema: t.output, annotations: t.annotations || {} });
  async function call(name, args = {}, ctx = {}) {
    const t = byName.get(name);
    try {
      if (!t) fail('unknown_tool', 'no tool ' + name + ' (solv tools lists them)');
      if (t.write && !ctx.write) fail('forbidden', name + ' changes files; it needs SOLV_BRIDGE_WRITE=1 on a local connection');
      if (t.local && ctx.remote) fail('forbidden', name + ' is local only');
      if (!inSets(t, ctx)) fail('forbidden', name + ' is outside the toolsets of this key (' + ctx.toolsets.join(', ') + ')');
      if (ctx.quota) ctx.quota(name);
      const raw = args && typeof args === 'object' && !Array.isArray(args) ? { ...args } : {};
      const token = typeof raw.confirm_token === 'string' ? raw.confirm_token : '';
      delete raw.confirm_token;
      const input = validate(t.input, raw);
      if (t.annotations && t.annotations.destructiveHint === true) {
        if (!token) {
          const plan = confirms.issue(name, input);
          auditLine(log, name, input, 'ok');
          return plan;
        }
        const why = confirms.consume(token, name, input);
        if (why) fail('forbidden', why);
      }
      const result = await t.run(input, { ws, ...ctx, bridge: api }); // ctx.ws: a tenant's own workspace (http.mjs)
      auditLine(log, name, args, 'ok');
      return result;
    } catch (e) {
      const err = e instanceof BridgeError ? e : new BridgeError('unavailable', String((e && e.message) || e));
      auditLine(log, name, args, err.code);
      throw err;
    }
  }
  const api = {
    ws, call, describe, toolsets,
    tool: name => byName.get(name),
    list: (ctx = {}) => visible(ctx).map(describe),
    manifest: () => ({ app: APP, bridgeVersion: BRIDGE_VERSION, tools: [...byName.values()].map(t => ({ name: t.name, since: t.since, hash: schemaHash(t) })).sort((a, b) => (a.name < b.name ? -1 : 1)) }),
  };
  return api;
}
