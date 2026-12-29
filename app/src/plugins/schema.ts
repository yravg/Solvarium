import schemaData from './schema.json' with { type: 'json' };
// PLG-002: the ONE schema of the extension API `sol.*` (PRD 6.5). Every method an extension can call is a row here: its arguments, its
// result type, the scope it needs, what backs it in the app (makeApi, scheduleApi, cmdRegistry, scriptApi or a named module export), a
// one-line summary and an example. The host (plugins/host.js) implements exactly these rows (test:plg-schema fails on a method without a row
// or a row without a method), and the generators below turn the same rows into the editor types, the AI guide, the MCP tool list and the
// plain-language scope text of the install dialog. Pure data + string builders: no DOM, node tests import it.
//
//   METHODS            { 'activities.list': { ns, name, args, returns, scope, writeScope?, via, summary, example, mcp } , ... }
//   TX_METHODS         the `tx` object of changes.transaction (one api.commit, one undo step)
//   COLLECTION_METHODS the handle of storage.collection(name)
//   EVENTS / ERROR_CODES
//   solDts()           -> sol.d.ts text          aiGuide({ files }) -> the Copy AI context text
//   mcpTools()         -> [{ name, title, description, inputSchema, outputSchema, annotations }]   (reads, engine runs and propose: no write, no UI, no deploy)
//   scopeText(scopes, lang) -> [{ scope, tier, text }]   en | id, from i18n/ws/plg.js
import PLG from '../i18n/ws/plg.json' with { type: 'json' };
import { SCOPES, scopeTier, isConnectorScope } from './manifest.js';

export interface SchemaArg {
  name: string;
  type: string;
  optional: boolean;
}

export interface SchemaMethodRow {
  ns: string;
  name: string;
  args: SchemaArg[];
  returns: string;
  scope: string | null;
  writeScope?: string;
  via?: string;
  summary: string;
  example: string;
  mcp: boolean;
}

// arg: [name, type, optional?]; type is JSON-ish ('string', 'number', 'boolean', 'string[]', 'object', 'function') or a named type of TYPES_DTS
const a = (name: string, type: string, optional = false): SchemaArg => ({ name, type, optional });
const m = (key: string, o: Record<string, any>): [string, SchemaMethodRow] => [key, { ns: key.split('.').slice(0, -1).join('.'), name: key.split('.').pop()!, args: [], returns: 'unknown', scope: null, summary: '', example: '', mcp: false, ...o }];
const RO = { mcp: true };

export const METHODS: Record<string, SchemaMethodRow> = schemaData.METHODS as Record<string, SchemaMethodRow>;
export const TX_METHODS: Record<string, SchemaMethodRow> = schemaData.TX_METHODS as Record<string, SchemaMethodRow>;
export const COLLECTION_METHODS: Record<string, SchemaMethodRow> = schemaData.COLLECTION_METHODS as Record<string, SchemaMethodRow>;
export const EVENTS: string[] = schemaData.EVENTS;
export const ERROR_CODES: string[] = schemaData.ERROR_CODES;

const TYPES_DTS = `interface Context { app: 'solvarium'; extension: { key: string; version: string }; project: { key: string; name: string } | null; view: string; selection: string[]; role: 'viewer' | 'planner' | 'admin'; profile: 'day' | 'spider' | 'p6'; locale: string; unit: 'wd' | 'd'; args: object }
interface ProjectInfo { key: string; name: string; startDate: string; dataDate: string; activities: number; resources: number; unit: 'wd' | 'd'; version: string | null }
interface VersionInfo { id: string; label: string; cutoffDate: string; current: boolean }
interface Activity { id: string; name: string; dur: number; wbs: string; cal: string; codes: string[]; req: Record<string, number>; preds: { id: string; type: string; lag: number }[]; milestone: boolean }
interface ActivityQuery { ids?: string[]; wbs?: string; text?: string; critical?: boolean }
interface ActivityPatch { name?: string; dur?: number; cal?: string; wbs?: string; codes?: string[]; req?: Record<string, number> }
interface Link { id: string; from: string; to: string; type: 'FS' | 'SS' | 'FF' | 'SF'; lag: number }
interface Resource { id: string; name: string; cap: number; rate: number; activities: string[] }
interface Calendar { id: string; name: string; week: number[]; exceptions: string[] }
interface Code { code: string; activities: string[] }
interface Field { code: string; name: string; type: string }
interface FieldValues extends Field { values: Record<string, unknown> }
interface Cpm { ok: boolean; finish: number; finishDate: string; unit: 'wd' | 'd'; profile: string; activities: { id: string; es: number; ef: number; ls: number; lf: number; tf: number; critical: boolean; start: string; finish: string }[] }
interface FloatRow { id: string; tf: number; critical: boolean }
interface Edit { activityId: string; field: 'duration' | 'lag_after' | 'lag_before' | 'add_predecessor' | 'constraint' | 'resource' | 'insert_activity' | 'progress'; after: unknown; relatedId?: string; linkType?: string; lag?: number }
interface ChangeSet { label: string; edits: Edit[]; asOf?: string } // insert_activity { name, dur, preds?, succs? } and progress { pct?, actStart?, actFinish? } (asOf = data date) are one change set of their own
interface Proposal { proposed: true; id: string; impact: object | null }
interface CommitResult { ok: boolean; error?: string }
interface Tx { fields: { set(id: string, key: string, value: unknown): void }; activities: { update(id: string, patch: ActivityPatch): void }; links: { add(link: { from: string; to: string; type?: string; lag?: number }): void; remove(id: string): void } }
interface LevelResult { ok: boolean; finish: number; rule: string; activities: { id: string; start: number; finish: number }[] }
interface AutoSolveResult { ok: boolean; engine: string; reason: string; verified: boolean; zeroDemand: boolean; finish: number; lowerBound: number; cpm: number; provenOptimal: boolean; schedules: number; schedulesToBest: number; features: object; order: string[]; activities: { id: string; start: number; finish: number }[] }
interface DragRow { id: string; name: string; drag: number }
interface RiskResult { iterations: number; seed: number; p50: number; p80: number; p90: number; deterministic: number }
interface DcmaResult { score: number; checks: { id: string; name: string; pass: boolean; value: number | null; ids: string[] }[] }
interface CmdResult { exit: 0 | 1 | 2; log: string[]; committed: boolean; dryRun: boolean }
interface CmdEntry { name: string; group: string; minRole: string; effect: 'read' | 'write' | 'admin'; status: string; signature: string }
interface Layout { id: string; name: string; scope: string; builtin: boolean }
interface ReportInfo { id: string; name: string; group: string }
interface PromptField { key: string; label: string; type?: 'text' | 'number' | 'select'; value?: unknown; options?: string[] }
interface Collection { insert(doc: object): Promise<{ id: string }>; get(id: string): Promise<object | null>; update(id: string, patch: object): Promise<boolean>; remove(id: string): Promise<boolean>; find(where?: object): Promise<object[]> }
interface SolError extends Error { code: ${ERROR_CODES.map(c => "'" + c + "'").join(' | ')} }`;

const tsType = (t: string): string => (t === 'string[]' ? 'string[]' : t);
const sig = (row: SchemaMethodRow): string => '(' + row.args.map((x) => x.name + (x.optional ? '?' : '') + ': ' + tsType(x.type)).join(', ') + ')';

/** The editor types (sol.d.ts): one nested namespace object per dotted prefix. */
export function solDts(): string {
  const tree: Record<string, any> = {};
  for (const [key, row] of Object.entries(METHODS)) {
    const parts = key.split('.'); let n: Record<string, any> = tree;
    for (const p of parts.slice(0, -1)) n = n[p] = n[p] || {};
    n[parts.at(-1)!] = row;
  }
  const out = (node: Record<string, any>, ind: string): string => Object.entries(node).map(([k, v]) => (typeof v.summary === 'string'
    ? ind + '/** ' + v.summary + (v.scope ? ' Scope: ' + v.scope + (v.writeScope ? ' (writers: ' + v.writeScope + ')' : '') + '.' : '') + ' */\n' + ind + k + sig(v) + ': ' + (k === 'collection' && v.ns === 'storage' ? v.returns : 'Promise<' + v.returns + '>') + ';'
    : ind + k + ': {\n' + out(v, ind + '  ') + '\n' + ind + '};')).join('\n');
  return '// sol.d.ts: generated from app/src/plugins/schema.js. Do not edit.\n' + TYPES_DTS + '\ntype SolEvent = ' + EVENTS.map((e) => "'" + e + "'").join(' | ') + ';\ndeclare const sol: {\n'
    + out(tree, '  ') + '\n  /** Subscribe to a host event; returns the unsubscribe function. */\n  on(event: SolEvent, fn: (payload: object) => void): () => void;\n  /** The theme tokens of the app (colours, fonts). */\n  theme: Record<string, string>;\n};\n';
}

/** Copy AI context: the rules, every method with its scope and an example, the events and the error codes; plus the files given. */
export function aiGuide({ files = null, manifest = null }: { files?: Record<string, string | Uint8Array> | null; manifest?: Record<string, any> | null } = {}): string {
  const lines = ['# Solvarium extension API (sol.*)', '',
    'You are writing a Solvarium extension. Code runs in a sandbox (a frame with no network, no storage, no parent page; or a worker). It reaches the app only through `sol`, and every call is async.',
    'Rules: ask only for the scopes the code uses; a write is one `sol.changes.transaction` (one undo step) or a `sol.changes.propose` the planner accepts; never compute schedule dates yourself, read `sol.cpm`; engine.js and the Spider math are never changed by an extension.',
    'Errors reject with `{ code, message }`, code one of: ' + ERROR_CODES.join(', ') + '.', '', '## Methods', ''];
  const row = (k: string, r: SchemaMethodRow) => '- `sol.' + k + sig(r) + '` -> `' + r.returns + '`' + (r.scope ? ' (scope `' + r.scope + '`' + (r.writeScope ? ', writers `' + r.writeScope + '`' : '') + ')' : '') + ': ' + r.summary + '\n  Example: `' + r.example + '`';
  for (const [k, r] of Object.entries(METHODS)) lines.push(row(k, r));
  lines.push('', '## changes.transaction: the tx object', '');
  for (const [k, r] of Object.entries(TX_METHODS)) lines.push('- `' + k + sig(r) + '`: ' + r.summary + '\n  Example: `' + r.example + '`');
  lines.push('', '## storage.collection(name): the handle', '');
  for (const [k, r] of Object.entries(COLLECTION_METHODS)) lines.push('- `' + k.replace('collection.', 'col.') + sig(r) + '` -> `' + r.returns + '`: ' + r.summary + '\n  Example: `' + r.example + '`');
  lines.push('', '## Events (sol.on)', '', EVENTS.map((e) => '`' + e + '`').join(', '), '', '## Scopes', '');
  const enStrings = (PLG as Record<string, Record<string, string>>).en;
  for (const s of SCOPES) lines.push('- `' + s + '` (' + scopeTier(s) + '): ' + enStrings[scopeKey(s)]);
  if (manifest) lines.push('', '## This extension (solvarium-extension.json)', '', '```json', JSON.stringify(manifest, null, 2), '```');
  if (files) for (const [p, text] of Object.entries(files)) lines.push('', '## File ' + p, '', '```', typeof text === 'string' ? text : new TextDecoder().decode(text), '```');
  return lines.join('\n') + '\n';
}

const jsonType = (t: string) => {
  if (t === 'string' || /^"[^"]+"( \| "[^"]+")*$/.test(t)) return { type: 'string' };
  if (t === 'number') return { type: 'number' };
  if (t === 'boolean') return { type: 'boolean' };
  if (t.endsWith('[]')) return { type: 'array', items: t === 'string[]' ? { type: 'string' } : { type: 'object' } };
  return { type: 'object' };
};
const outputSchema = (returns: string) => {
  const t = String(returns || 'object');
  if (t === 'string' || t === 'boolean' || t === 'number') return { type: t };
  if (t === 'string[]') return { type: 'array', items: { type: 'string' } };
  if (t.endsWith('[]')) return { type: 'array', items: { type: 'object', description: t.slice(0, -2) } };
  return { type: 'object', description: t };
};
const titleOf = (key: string, summary: string) => {
  const s = String(summary || key).replace(/\s+/g, ' ').trim();
  const cut = s.split('. ')[0];
  return cut.length > 72 ? cut.slice(0, 69).trimEnd() + '...' : cut;
};
const annOf = (r: SchemaMethodRow) => (r.scope === 'schedule:propose'
  ? { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
  : { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
/** MCP tools: the reads, engine runs and propose (rows marked mcp). No write, no UI, no file, no deploy tool. */
export function mcpTools() {
  return Object.entries(METHODS).filter(([, r]) => r.mcp).map(([k, r]) => ({
    name: 'sol_' + k.replace(/\./g, '_'),
    title: titleOf(k, r.summary),
    description: r.summary + (r.scope ? ' Needs ' + r.scope + '.' : ''),
    inputSchema: { type: 'object', properties: Object.fromEntries(r.args.filter((x) => !x.type.startsWith('(')).map((x) => [x.name, jsonType(x.type)])), required: r.args.filter((x) => !x.optional).map((x) => x.name), additionalProperties: false },
    outputSchema: outputSchema(r.returns),
    annotations: annOf(r),
  }));
}

const scopeKey = (s: string) => 'ws.plg.sc_' + s.replace(':', '_'); // i18n key shape ws.<area>.<slug>
/** The install dialog's plain-language list of what the extension may do. Unknown scopes are skipped (the validator refuses them first). */
export function scopeText(scopes: string[] | null | undefined, lang = 'en'): Array<{ scope: string; tier: string; text: string }> {
  const plgMap = PLG as Record<string, Record<string, string>>;
  const t = plgMap[lang] || plgMap.en;
  const conn = (s: string) => (t['ws.plg.sc_connector'] || plgMap.en['ws.plg.sc_connector']).replace('{name}', s.slice(11)); // PLG-063 connectors:<name>
  return (scopes || []).filter((s) => SCOPES.includes(s) || isConnectorScope(s)).map((s) => ({ scope: s, tier: scopeTier(s), text: isConnectorScope(s) ? conn(s) : t[scopeKey(s)] || plgMap.en[scopeKey(s)] }));
}
