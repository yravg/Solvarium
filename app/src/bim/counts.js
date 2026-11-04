// F187 (BIM-042) element counts per activity, for the Gantt Elements column and the table field (no imports: the shell loads it at first paint).
/** F187 (BIM-042) Elements column: Map activityId -> linked model elements, from what is stored (no model needed): the BIM links
 *  (ext.F187.links = { GlobalId: activityId }), else the IFC tab's group binds (ext.F12.ifc, each group counts its size). bim/links.js reads the same. */
export function elementCounts(project) {
  const out = new Map(), x = project.ext || {}, own = x.F187 && x.F187.links;
  if (own) { for (const a of Object.values(own)) out.set(a, (out.get(a) || 0) + 1); return out; }
  const old = x.F12 && x.F12.ifc, bind = (old && old.bind) || {};
  for (const g of (old && old.groups) || []) { const a = bind[g.key]; if (a) out.set(a, (out.get(a) || 0) + g.n); }
  return out;
}
