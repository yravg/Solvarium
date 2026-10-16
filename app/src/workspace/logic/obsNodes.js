// OBS departments on the OBS chart (ext.F55.obs.nodes: { id, name, parent, person, resources }): add a department on the same level or one level lower, delete one. Pure.
// Spider help 220-223: "New department same level / one level lower" and "Delete" from the department pop-up. The root (nodes[0]) has no sibling and cannot be deleted.

const freeId = (nodes) => { let k = 1; while (nodes.some(n => n.id === 'obs-n' + k)) k++; return 'obs-n' + k; };

/** { sameLevelAs: id } puts the new department under the parent of that one; { under: id } one level lower; default under the root. -> { ok, nodes, id } | { ok: false, reason } */
export function addObsNode(nodes, { name, sameLevelAs = null, under = null }) {
  if (!nodes.length) return { ok: false, reason: 'empty' };
  const at = sameLevelAs != null ? nodes.find(n => n.id === sameLevelAs) : null;
  if (sameLevelAs != null && !at) return { ok: false, reason: 'unknown' };
  const parent = at ? at.parent || nodes[0].id : under != null ? under : nodes[0].id;
  if (!nodes.some(n => n.id === parent)) return { ok: false, reason: 'unknown' };
  const id = freeId(nodes);
  return { ok: true, id, nodes: [...nodes, { id, name, parent, person: '', resources: [] }] };
}

/** the departments below go up to the parent of the deleted one; its resources are not moved (a resource that is in no department is listed as an orphan) */
export function removeObsNode(nodes, id) {
  const d = nodes.find(n => n.id === id);
  if (!d) return { ok: false, reason: 'unknown' };
  if (id === nodes[0].id) return { ok: false, reason: 'root' };
  return { ok: true, nodes: nodes.filter(n => n.id !== id).map(n => (n.parent === id ? { ...n, parent: d.parent || nodes[0].id } : n)) };
}
