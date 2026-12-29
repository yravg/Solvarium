// A-05 Help > API description: the text is generated, not written. Endpoints come from the OpenAPI document (the one the server serves at
// GET /api/openapi.json, built from hostedApi.js ROUTES) and script commands from the command registry (cmdRegistry.js). Pure.
//   endpointsOf(doc)             -> [{ method, path, summary, tag, auth, role, codes }] in path order; anything that is not an OpenAPI paths object gives []
//   commandGroups(list)          -> [{ id, label, n, implemented }] in the registry's group order
//   filterEndpoints / filterCommands(list, { q, tag | group })
//   apiMarkdown(endpoints, cmds) -> the whole description as Markdown (copy / download)
// ASSUMED: Spider documents no HTTP API, so the layout (endpoints by tag, commands by group) is our own.

export interface ApiEndpointRow {
  method: string;
  path: string;
  summary: string;
  tag: string;
  auth: string;
  role: string;
  codes: string[];
}

export interface ApiCommandEntry {
  name: string;
  signature?: string;
  group: string;
  groupLabel?: string;
  status: string;
  minRole?: string;
}

export interface ApiCommandGroupRow {
  id: string;
  label: string;
  n: number;
  implemented: number;
}

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'] as const;

export function endpointsOf(doc: unknown): ApiEndpointRow[] {
  const rec = doc && typeof doc === 'object' ? (doc as { paths?: Record<string, unknown> }) : null;
  const paths = rec && rec.paths && typeof rec.paths === 'object' ? rec.paths : null;
  if (!paths) return [];
  const out: ApiEndpointRow[] = [];
  for (const [p, ops] of Object.entries(paths)) {
    if (!ops || typeof ops !== 'object') continue;
    const opsRec = ops as Record<string, unknown>;
    for (const m of METHODS) {
      const o = opsRec[m] as Record<string, unknown> | undefined;
      if (!o || typeof o !== 'object') continue;
      const tags = Array.isArray(o.tags) ? o.tags : null;
      out.push({
        method: m.toUpperCase(),
        path: p,
        summary: String(o.summary || ''),
        tag: String((tags && tags[0]) || ''),
        auth: String(o['x-auth'] || ''),
        role: o['x-role'] ? String(o['x-role']) : '',
        codes: Object.keys((o.responses as Record<string, unknown>) || {}),
      });
    }
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : METHODS.indexOf(a.method.toLowerCase() as (typeof METHODS)[number]) - METHODS.indexOf(b.method.toLowerCase() as (typeof METHODS)[number])));
}

export const tagsOf = (eps: ApiEndpointRow[]): string[] => [...new Set(eps.map(e => e.tag).filter(Boolean))].sort();

export function filterEndpoints(eps: ApiEndpointRow[], { q = '', tag = '' }: { q?: string; tag?: string } = {}): ApiEndpointRow[] {
  const s = String(q).trim().toLowerCase();
  return eps.filter(e => (!tag || e.tag === tag) && (!s || (e.method + ' ' + e.path + ' ' + e.summary).toLowerCase().includes(s)));
}

/** registry entries -> one row per functional group, in the order the groups first appear */
export function commandGroups(list: ApiCommandEntry[]): ApiCommandGroupRow[] {
  const g = new Map<string, ApiCommandGroupRow>();
  for (const e of list) {
    const r = g.get(e.group) || { id: e.group, label: e.groupLabel || e.group, n: 0, implemented: 0 };
    r.n++; if (e.status === 'implemented') r.implemented++;
    g.set(e.group, r);
  }
  return [...g.values()];
}

export function filterCommands<T extends ApiCommandEntry>(list: T[], { q = '', group = '' }: { q?: string; group?: string } = {}): T[] {
  const s = String(q).trim().toLowerCase();
  return list.filter(e => (!group || e.group === group) && (!s || (e.name + ' ' + (e.signature || '')).toLowerCase().includes(s)));
}

const cell = (v: unknown): string => String(v == null ? '' : v).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
/** the description as Markdown: one table of endpoints and one of commands, with the counts a reader checks first */
export function apiMarkdown(eps: ApiEndpointRow[], cmds: ApiCommandEntry[], { title = 'Solvarium API', source = '' }: { title?: string; source?: string } = {}): string {
  const lines = ['# ' + title, ''];
  if (source) lines.push(source, '');
  lines.push('## HTTP endpoints (' + eps.length + ')', '', '| Method | Path | Summary | Auth | Role | Codes |', '|---|---|---|---|---|---|');
  eps.forEach(e => lines.push('| ' + [e.method, '`' + e.path + '`', e.summary, e.auth, e.role, e.codes.join(' ')].map(cell).join(' | ') + ' |'));
  lines.push('', '## Script commands (' + cmds.length + ')', '', '| Command | Parameters | Group | Status | Role |', '|---|---|---|---|---|');
  cmds.forEach(c => lines.push('| ' + ['`' + c.name + '`', c.signature, c.groupLabel || c.group, c.status, c.minRole].map(cell).join(' | ') + ' |'));
  return lines.join('\n') + '\n';
}
