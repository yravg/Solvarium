import { sprjLayout } from './sprj.js';

type RecordRow = { tags: [number, number, unknown][]; blob: Uint8Array };
type Table = { kind: number; records: RecordRow[] };
const tag = (r: RecordRow, n: number) => String(r.tags.find(([id, type]) => id === n && type === 5)?.[2] ?? '');

function indices(blob: Uint8Array, offset: number) {
  const data = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  if (offset + 4 > blob.length) return [];
  const bytes = data.getUint32(offset, true);
  if (bytes % 4 || offset + 4 + bytes > blob.length) return [];
  return Array.from({ length: bytes / 4 }, (_, i) => data.getUint32(offset + 4 + i * 4, true));
}

export function structurePaths(records: RecordRow[], codes: string[]) {
  const parents = new Map<number, number>(), members = new Map<number, number>();
  for (const [i, row] of records.entries()) {
    const ids = indices(row.blob, 4);
    for (const id of ids) {
      if (id >= codes.length || members.has(id)) return null;
      members.set(id, i);
    }
    for (const child of indices(row.blob, 8 + ids.length * 4)) {
      if (child >= records.length || parents.has(child)) return null;
      parents.set(child, i);
    }
  }
  if (!members.size) return null;
  const paths = new Map<number, string>();
  for (const node of members.values()) {
    if (paths.has(node)) continue;
    const parts: string[] = [];
    for (let i: number | undefined = node; i !== undefined; i = parents.get(i)) {
      if (parts.length >= 100) return null;
      parts.unshift(tag(records[i], 2) || tag(records[i], 1));
    }
    paths.set(node, parts.join(' / '));
  }
  return Object.fromEntries(Array.from(members, ([id, node]) => [codes[id], paths.get(node)]));
}

export function attachViewSource(bytes: Uint8Array, json: any, project: any) {
  const imported = project.ext?.SPMODES;
  if (!imported?.modes?.length) return;
  const wanted = new Set<string>();
  for (const mode of imported.modes) for (const col of mode.gantt.columns) wanted.add(col.field);
  const values = new Map<string, Map<string, string>>();
  const put = (field: string, id: string, value: unknown) => {
    if (!wanted.has(field) || value == null || value === '') return;
    if (!values.has(field)) values.set(field, new Map());
    values.get(field)!.set(id, String(value));
  };
  for (const [table, prefix, key] of [['activitiesCosts','c','CostCode'], ['activitiesMaterials','m','MatCode'], ['activitiesCenters','s','CentCode']]) {
    for (const row of json[table] || []) {
      for (const [mod, prop] of [['pln','Plan'],['fix','Fix'],['tim','Hour'],['vol','PerVolume']]) {
        put(prefix + '_' + mod + '_' + row[key], row.OperCode, row[prop]);
      }
    }
  }
  for (const row of json.userFieldsValues || []) if (row.ObjType === 'O') put(row.Code, row.ObjCode, row.Value);
  for (const [table, prefix] of [['resources','res'],['materials','mat']]) {
    for (const row of json[table] || []) for (const field of Object.keys(row)) put(field, prefix + ':' + row.Code, row[field]);
  }
  imported.values = Object.fromEntries([...values].map(([field, map]) => [field, Object.fromEntries(map)]));
  if (!imported.modes.some((m: any) => m.gantt.filters.length || m.gantt.structure && m.gantt.structure !== 'struct_main' || m.panes.length)) return;
  const tables: Table[] = sprjLayout(bytes).tables;
  const codes = json.activities.map((a: any) => String(a.Code));
  const filters = tables.find(t => t.kind === 139)?.records ?? [];
  const paths = new Map();
  const centres = new Map<string, string[]>();
  for (const { CentCode, ObjCode } of json.resCentersCont || []) {
    if (!centres.has(CentCode)) centres.set(CentCode, []);
    centres.get(CentCode)!.push(ObjCode);
  }
  for (const mode of imported.modes) {
    const g = mode.gantt;
    for (const { query } of mode.panes) {
      if (query.source === 'resource' && query.ids && query.raw.series.some((s: any) => /^P CenterRes:/.test(s.text))) {
        query.ids = [...new Set(query.ids.flatMap((id: string) => centres.get(id) || [id]))];
      }
    }
    const filter = g.filters[0] && filters.find(row => tag(row, 1) === g.filters[0]);
    if (filter) g.condition = tag(filter, 23);
    if (!g.structure || g.structure === 'struct_main') continue;
    if (!paths.has(g.structure)) {
      const header = new TextEncoder().encode(g.structure);
      if (header.length > 255) continue;
      const tree = tables.find(t => {
        if (t.kind !== 118 || !t.records.length) return false;
        const blob = t.records.at(-1)!.blob;
        for (let i = 0; i + 6 + header.length <= blob.length; i++) {
          if (blob[i] === 1 && !blob[i+1] && blob[i+2] === 5 && !blob[i+3] && blob[i+4] === header.length && !blob[i+5] &&
              header.every((b, j) => blob[i+6+j] === b)) return true;
        }
        return false;
      });
      paths.set(g.structure, tree && structurePaths(tree.records, codes));
    }
    if (paths.get(g.structure)) g.paths = paths.get(g.structure);
  }
}
