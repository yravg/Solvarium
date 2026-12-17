export function compareTargetForProject(project, activeCutoffId, pinnedBaselineId = null) {
  const cutoffs = (project && Array.isArray(project.cutoffs)) ? project.cutoffs : [];
  if (cutoffs.length < 2) return null;
  if (pinnedBaselineId != null && pinnedBaselineId !== activeCutoffId && cutoffs.some(c => c.id === pinnedBaselineId)) {
    return pinnedBaselineId;
  }
  const oldest = [...cutoffs].sort((a, b) => String(a.cutoff_date || '').localeCompare(String(b.cutoff_date || '')) || (a.ver || 0) - (b.ver || 0));
  const other = oldest.find(c => c.id !== activeCutoffId);
  return other ? other.id : null;
}

export function openBeside(app, left, right) {
  if (app && typeof app.wsOpen === 'function') {
    app.wsOpen('U08', { left, right });
  }
}
