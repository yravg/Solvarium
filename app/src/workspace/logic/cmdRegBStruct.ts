// Structure commands (PROJMOVEOBJECTS ... PROJSTRUCTUPDATECODES) over structures.js, the module the F21 window uses.
// The PRD text of these commands is cut off (the lists of allowed values end in "..."), so every reading below is ASSUMED:
//   - "object" = an activity, "group" = a node (a phase of the main WBS by its outline code, a node of a manual structure by its code);
//   - "type" = the structure type (WBS, OBS, RBS, MBS, PBS) and must fit the structure; strcode = the structure code;
//   - only the main WBS and manual structures are edited by hand; a structure derived from resources, fields or the programme follows its data and is refused;
//   - EXCLUDE takes objects (or a group with its sub-groups) out of the structure and keeps the activities in the project; DELETEGROUPS refuses a group that still holds objects;
//   - LEVELLOWER makes the groups children of the destination group, LEVELSAME gives them the parent of the destination group.
import * as ST from './structures.js';

export interface StructCmdStatement {
  name: string;
  pos: unknown[];
  opts: Record<string, unknown>;
}

export type StructCmdHandler = (st: StructCmdStatement) => Record<string, unknown>;

const TYPES = ['WBS', 'OBS', 'RBS', 'MBS', 'PBS'];
const subtree = (nodes: Array<{ code: string; parent?: string | null }>, code: string): Set<string> => { const out = new Set([code]); let grew = true; while (grew) { grew = false; for (const n of nodes) if (n.parent && out.has(n.parent) && !out.has(n.code)) { out.add(n.code); grew = true; } } return out; };
const unassign = (a: Record<string, any>, code: string) => { const st = { ...(a.struct || {}) }; delete st[code]; return { ...a, struct: st }; };

export function structHandlers(a: Record<string, any>): Record<string, StructCmdHandler> {
  const { S, fail } = a, edit = (fn: (P: any) => any) => a.lib().edit(fn);
  const cur = () => a.cur();
  const run = (r: any) => { if (r.error) fail(r.error); return r.project; };
  const strOf = (P: any, code: string, type?: string) => {
    const s = ST.structureList(P).find((x: any) => x.code === code);
    if (!s) fail('no structure ' + code + ' (have: ' + ST.structureList(P).map((x: any) => x.code).join(', ') + ')');
    if (type && String(type).toUpperCase() !== s.type) fail('structure ' + code + ' is a ' + s.type + ', not ' + String(type).toUpperCase());
    return s;
  };
  const editable = (P: any, code: string, type?: string) => { const s = strOf(P, code, type); if (s.kind !== 'main' && s.kind !== 'manual') fail('structure ' + code + ' is derived (' + s.kind + '): its groups follow the data and cannot be edited by hand'); return s; };
  const mainNode = (P: any, code: string) => ST.mainTree(P).nodes.find((n: any) => n.code === code) || fail('no group ' + code + ' in the main WBS');
  const nodeOf = (s: any, code: string) => (s.nodes || []).find((n: any) => n.code === code) || fail('no group ' + code + ' in structure ' + s.code);
  const objects = (P: any, ids: string[]): string[] => ids.map(id => (P.activities.some((x: any) => x.id === id) ? id : fail('no object ' + id)));
  // [code1..codeN, (pcode,) strcode, type] -> the parts; the structure is read from the project each time a step runs
  const split = (st: StructCmdStatement, dest: boolean) => {
    const p = st.pos.map(String), need = dest ? 4 : 3;
    if (p.length < need) fail(st.name + ' needs at least one code, ' + (dest ? 'the destination group, ' : '') + 'the structure code and the type');
    const type = p.pop()!, strcode = p.pop()!, pcode = dest ? p.pop()! : null;
    return { codes: p, pcode, strcode, type };
  };
  const apply = (st: StructCmdStatement, dest: boolean, step: (P0: any, args: { codes: string[]; pcode: string | null; strcode: string; type: string }) => any) => {
    const { codes, pcode, strcode, type } = split(st, dest);
    edit(P0 => {
      editable(P0, strcode, type);
      return step(P0, { codes, pcode, strcode, type });
    });
    return {};
  };
  const each = (P: any, list: string[], fn: (q: any, c: string) => any) => list.reduce((q, c) => run(fn(q, c)), P);

  const moveObjects = (P: any, { codes, pcode, strcode }: { codes: string[]; pcode: string | null; strcode: string }) => {
    const ids = objects(P, codes);
    return strOf(P, strcode).kind === 'main' ? run(ST.moveActivities(P, ids, mainNode(P, pcode!).path)) : each(P, ids, (q, id) => ST.assignMember(q, strcode, id, pcode));
  };
  const excludeObjects = (P: any, { codes, strcode }: { codes: string[]; strcode: string }) => {
    const ids = objects(P, codes);
    return strOf(P, strcode).kind === 'main' ? run(ST.moveActivities(P, ids, '')) : each(P, ids, (q, id) => ST.assignMember(q, strcode, id, null));
  };
  // a group leaves; `keep` = its objects may stay in the project outside the structure (EXCLUDE) or must be none (DELETE)
  const dropGroup = (P: any, strcode: string, code: string, exclude: boolean) => {
    const s = strOf(P, strcode);
    if (s.kind === 'main') {
      const n = mainNode(P, code);
      if (!exclude) return run(ST.deletePhase(P, n.path));
      return run(ST.deletePhase(run(ST.moveActivities(P, n.all, '')), n.path));
    }
    nodeOf(s, code);
    const gone = subtree(s.nodes, code), held = P.activities.filter((x: any) => gone.has((x.struct || {})[strcode]));
    if (held.length && !exclude) fail('group ' + code + ' still holds ' + held.length + ' objects: move or exclude them first');
    const acts = P.activities.map((x: any) => (gone.has((x.struct || {})[strcode]) ? unassign(x, strcode) : x));
    return run(ST.updateStructure({ ...P, activities: acts }, strcode, { nodes: s.nodes.filter((n: any) => !gone.has(n.code)) }));
  };
  const moveGroups = (same: boolean) => (P: any, { codes, pcode, strcode }: { codes: string[]; pcode: string | null; strcode: string }) => {
    const s = strOf(P, strcode);
    return codes.reduce((q, code) => {
      if (s.kind === 'main') {
        const dest = mainNode(q, pcode!), parent = same ? dest.parent : dest.code, from = mainNode(q, code);
        return run(ST.movePhase(q, from.path, parent ? mainNode(q, parent).path : ''));
      }
      const cs = strOf(q, strcode), n = nodeOf(cs, code), dest = nodeOf(cs, pcode!), parent = same ? dest.parent : dest.code;
      if (parent && subtree(cs.nodes, n.code).has(parent)) fail('group ' + code + ' cannot move inside itself');
      return run(ST.updateStructure(q, strcode, { nodes: cs.nodes.map((x: any) => (x.code === code ? { ...x, parent } : x)) }));
    }, P);
  };

  // structure by fields
  const fieldList = (P: any, fields: string[]): string[] => fields.map(f => { if (!Object.hasOwn(ST.FIELDS, f) && !P.activities.some((x: any) => x.fields && Object.hasOwn(x.fields, f))) fail('field "' + f + '" is not one of ' + [...Object.keys(ST.FIELDS), 'a user field'].join(', ')); return f; });

  return {
    PROJMOVEOBJECTS: (st) => apply(st, true, moveObjects),
    PROJEXCLUDEOBJECTS: (st) => apply(st, false, excludeObjects),
    PROJDELETEGROUPS: (st) => apply(st, false, (P, { codes, strcode }) => codes.reduce((q, c) => dropGroup(q, strcode, c, false), P)),
    PROJEXCLUDEGROUPS: (st) => apply(st, false, (P, { codes, strcode }) => codes.reduce((q, c) => dropGroup(q, strcode, c, true), P)),
    PROJMOVEGROUPSLEVELSAME: (st) => apply(st, true, moveGroups(true)),
    PROJMOVEGROUPSLEVELLOWER: (st) => apply(st, true, moveGroups(false)),
    // (strcode, code, name, type, field1, ..., fieldN); ASSUMED: the source structure (can be omitted) only has to exist, the new structure covers every activity;
    // delimiter, sort and filter are the F21 window's defaults
    PROJSTRUCTCREATECODES: (st) => {
      const [src, code, name, type, ...fields] = st.pos.map(String), P = cur(), T = String(type || '').toUpperCase();
      if (st.pos.length < 4) fail('PROJSTRUCTCREATECODES needs the source structure (can be empty), code, name and type');
      if (!TYPES.includes(T)) fail('"' + type + '" is not a structure type (' + TYPES.join(', ') + ')');
      if (!code) fail('the structure needs a code');
      if (src) strOf(P, src);
      if (ST.structureList(P).some((x: any) => x.code === code) || code === ST.PBS) fail('structure code ' + code + ' is already used');
      if (!fields.length) fail('a structure by fields needs at least one field code');
      const o = S.structOpts || {}, byFields = { fields: fieldList(P, fields), delimiter: ' > ', filter: null, sort: 'asc', includeNew: true, ...(o.filter ? { useFilter: true, filterName: o.filter } : {}) };
      edit(P0 => {
        const added: any = ST.addStructure(P0, { name: name || code, type: T, kind: 'fields', byFields: byFields as any });
        if (added.error) fail(added.error);
        const renamed = run(ST.updateStructure(added.project, added.code, { code })); // the generated code gives way to the one asked for
        return { ...renamed, ext: { ...renamed.ext, F21: { ...renamed.ext.F21, active: code } } };
      });
      const w = [...(src ? ['source structure ' + src + ' is not used: the new structure covers every activity'] : []), ...['skipBlank', 'shortNames'].filter(k => o[k]).map(k => k.toUpperCase() + ' : Y is not applied: a blank value is a group named Other, group names are not shortened')];
      return w.length ? { warnings: w } : {};
    },
    // ASSUMED: the settings stay in the session for every PROJSTRUCTCREATECODES after it; FILTER is the name of a saved filter (F24) that limits the members, SKIPBLANK and SHORTNAMES
    // have no counterpart in structures by fields and are named in a warning when they are Y
    PROJSETSTRUCTCREATECODES: (st) => {
      const o = { ...(S.structOpts || {}) }, yn = (k: string, v: unknown) => { if (!/^[YN]$/i.test(String(v))) fail(k + ' must be Y or N, not "' + v + '"'); return /^Y/i.test(String(v)); };
      for (const [k, v] of Object.entries(st.opts)) {
        if (k === 'FILTER') o.filter = String(v);
        else if (k === 'SKIPBLANK') o.skipBlank = yn(k, v);
        else if (k === 'SHORTNAMES') o.shortNames = yn(k, v);
      }
      S.structOpts = o; return {};
    },
    // (code, type, field1, ..., fieldN); an empty list keeps the fields (the tree of a structure by fields is built from the data on every read)
    PROJSTRUCTUPDATECODES: (st) => {
      const [code, type, ...fields] = st.pos.map(String), P = cur(), s = strOf(P, code, type);
      if (s.kind !== 'fields') fail('structure ' + code + ' is not a structure by fields');
      if (!fields.length) return { notes: ['structure ' + code + ' is rebuilt from its fields on every read'] };
      if (s.byFields.includeNew === false) fail('structure ' + code + ' keeps the activities it was built with: change its fields in the WBS window');
      edit(P0 => run(ST.updateStructure(P0, code, { byFields: { ...s.byFields, fields: fieldList(P0, fields) } })));
      return {};
    },
  };
}
