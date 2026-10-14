// A-05 Help > API description: the text is generated, not written. Endpoints come from the OpenAPI document (the one the server serves at
// GET /api/openapi.json, built from hostedApi.js ROUTES) and script commands from the command registry (cmdRegistry.js). Pure.
//   endpointsOf(doc)             -> [{ method, path, summary, tag, auth, role, codes }] in path order; anything that is not an OpenAPI paths object gives []
//   commandGroups(list)          -> [{ id, label, n, implemented }] in the registry's group order
//   filterEndpoints / filterCommands(list, { q, tag | group })
//   apiMarkdown(endpoints, cmds) -> the whole description as Markdown (copy / download)
// ASSUMED: Spider documents no HTTP API, so the layout (endpoints by tag, commands by group) is our own.

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];

export function endpointsOf(doc) {
  const paths = doc && typeof doc === 'object' && doc.paths && typeof doc.paths === 'object' ? doc.paths : null;
  if (!paths) return [];
  const out = [];
  for (const [p, ops] of Object.entries(paths)) {
    if (!ops || typeof ops !== 'object') continue;
    for (const m of METHODS) {
      const o = ops[m];
      if (!o || typeof o !== 'object') continue;
      out.push({ method: m.toUpperCase(), path: p, summary: String(o.summary || ''), tag: String((o.tags && o.tags[0]) || ''), auth: String(o['x-auth'] || ''), role: o['x-role'] ? String(o['x-role']) : '', codes: Object.keys(o.responses || {}) });
    }
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : METHODS.indexOf(a.method.toLowerCase()) - METHODS.indexOf(b.method.toLowerCase())));
}

export const tagsOf = (eps) => [...new Set(eps.map(e => e.tag).filter(Boolean))].sort();

export function filterEndpoints(eps, { q = '', tag = '' } = {}) {
  const s = String(q).trim().toLowerCase();
  return eps.filter(e => (!tag || e.tag === tag) && (!s || (e.method + ' ' + e.path + ' ' + e.summary).toLowerCase().includes(s)));
}

/** registry entries -> one row per functional group, in the order the groups first appear */
export function commandGroups(list) {
  const g = new Map();
  for (const e of list) {
    const r = g.get(e.group) || { id: e.group, label: e.groupLabel || e.group, n: 0, implemented: 0 };
    r.n++; if (e.status === 'implemented') r.implemented++;
    g.set(e.group, r);
  }
  return [...g.values()];
}

export function filterCommands(list, { q = '', group = '' } = {}) {
  const s = String(q).trim().toLowerCase();
  return list.filter(e => (!group || e.group === group) && (!s || (e.name + ' ' + (e.signature || '')).toLowerCase().includes(s)));
}

const cell = (v) => String(v == null ? '' : v).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
/** the description as Markdown: one table of endpoints and one of commands, with the counts a reader checks first */
export function apiMarkdown(eps, cmds, { title = 'Solvarium API', source = '' } = {}) {
  const lines = ['# ' + title, ''];
  if (source) lines.push(source, '');
  lines.push('## HTTP endpoints (' + eps.length + ')', '', '| Method | Path | Summary | Auth | Role | Codes |', '|---|---|---|---|---|---|');
  eps.forEach(e => lines.push('| ' + [e.method, '`' + e.path + '`', e.summary, e.auth, e.role, e.codes.join(' ')].map(cell).join(' | ') + ' |'));
  lines.push('', '## Script commands (' + cmds.length + ')', '', '| Command | Parameters | Group | Status | Role |', '|---|---|---|---|---|');
  cmds.forEach(c => lines.push('| ' + ['`' + c.name + '`', c.signature, c.groupLabel || c.group, c.status, c.minRole].map(cell).join(' | ') + ' |'));
  return lines.join('\n') + '\n';
}
