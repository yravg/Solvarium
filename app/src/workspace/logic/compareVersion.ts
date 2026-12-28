export interface VersionCutoffLike {
  id: string;
  cutoff_date?: string | null;
  ver?: number | null;
}

export interface ProjectWithCutoffsLike {
  cutoffs?: VersionCutoffLike[];
}

export interface WorkspaceOpenerLike {
  wsOpen?: (winId: string, props?: Record<string, unknown>) => void;
}

export function compareTargetForProject(
  project: ProjectWithCutoffsLike | null | undefined,
  activeCutoffId: string | null | undefined,
  pinnedBaselineId: string | null = null,
): string | null {
  const cutoffs = (project && Array.isArray(project.cutoffs)) ? project.cutoffs : [];
  if (cutoffs.length < 2) return null;
  if (pinnedBaselineId != null && pinnedBaselineId !== activeCutoffId && cutoffs.some((c) => c.id === pinnedBaselineId)) {
    return pinnedBaselineId;
  }
  const oldest = [...cutoffs].sort((a, b) => String(a.cutoff_date || '').localeCompare(String(b.cutoff_date || '')) || (a.ver || 0) - (b.ver || 0));
  const other = oldest.find((c) => c.id !== activeCutoffId);
  return other ? other.id : null;
}

export function openBeside(app: WorkspaceOpenerLike | null | undefined, left: unknown, right: unknown): void {
  if (app && typeof app.wsOpen === 'function') {
    app.wsOpen('U08', { left, right });
  }
}
