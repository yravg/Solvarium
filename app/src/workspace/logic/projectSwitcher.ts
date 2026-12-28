import { shareUrl } from './viewState.ts';
import type { ViewState } from './viewState.ts';

export type ProjectKind = 'demo' | 'real';

export interface ProjectRowCutoff {
  id: string;
  cutoff_date?: string | null;
  ver?: number | null;
  label?: string | null;
}

export interface ProjectRowLike {
  id: string | number;
  code?: string | null;
  name?: string | null;
  kind?: string | null;
  shelf?: string | null;
  cutoffs?: ProjectRowCutoff[];
  [key: string]: unknown;
}

export interface CatalogEntryLike {
  key: string;
  code: string;
  name: string;
  shelf?: string | null;
  spiderUpdates?: unknown[];
  [key: string]: unknown;
}

export interface SwitcherProjectItem {
  id: string | number | null;
  key: string;
  code: string;
  name: string;
  kind: ProjectKind;
  versions: number;
  dataDate: string;
  latestLabel: string;
  latestCutoffId: string | null;
  active: boolean;
  row: ProjectRowLike | null;
  catalogEntry: CatalogEntryLike | null;
}

export interface GroupSwitcherOptions {
  activeProjectId?: string | number | null;
  activeCode?: string | null;
  isDevFn?: ((row: ProjectRowLike) => boolean) | null;
}

export interface NewTabUrlParams {
  project?: string | null;
  version?: string | null;
  tab?: string | null;
  right?: string | null;
  mode?: string | null;
}

export function isDemoRow(row: ProjectRowLike | null | undefined): boolean {
  if (!row) return false;
  if (row.kind === 'demo' || row.shelf === 'demos') return true;
  const code = String(row.code || '');
  const name = String(row.name || '');
  return code === 'DEMO' || /^DEMO-/i.test(code) || /^TUT/i.test(code) || /tutorial/i.test(name);
}

export function projectKindOf(row: ProjectRowLike | null | undefined): ProjectKind {
  return isDemoRow(row) ? 'demo' : 'real';
}

const CURATED_DEMO_KEYS = ['demo-riv', 'demo-meupredio', 'demo-fpso', 'demo-spider-5'] as const;

export function groupSwitcherProjects(
  projRows: ProjectRowLike[] = [],
  catalog: CatalogEntryLike[] = [],
  opts: GroupSwitcherOptions = {},
): { real: SwitcherProjectItem[]; demo: SwitcherProjectItem[] } {
  const { activeProjectId = null, activeCode = null, isDevFn = null } = opts;
  const rows = Array.isArray(projRows) ? projRows : [];
  const cat = Array.isArray(catalog) ? catalog : [];
  const seenCodes = new Set<string>();
  const real: SwitcherProjectItem[] = [];
  const demo: SwitcherProjectItem[] = [];

  for (const r of rows) {
    if (!r || (typeof isDevFn === 'function' && isDevFn(r))) continue;
    const kind = projectKindOf(r);
    const active = (activeProjectId != null && r.id === activeProjectId)
      || (activeProjectId == null && activeCode != null && r.code === activeCode);
    const cutoffs = Array.isArray(r.cutoffs) ? r.cutoffs : [];
    const latest = cutoffs.length
      ? [...cutoffs].sort((a, b) => String(b.cutoff_date || '').localeCompare(String(a.cutoff_date || '')) || (b.ver || 0) - (a.ver || 0))[0]
      : null;
    const item: SwitcherProjectItem = {
      id: r.id,
      key: 'p' + r.id,
      code: r.code || '',
      name: r.name || r.code || '',
      kind,
      versions: cutoffs.length,
      dataDate: latest ? latest.cutoff_date || '' : '',
      latestLabel: latest ? latest.label || '' : '',
      latestCutoffId: latest ? latest.id : null,
      active,
      row: r,
      catalogEntry: null,
    };
    seenCodes.add(String(r.code || '').toUpperCase());
    if (kind === 'demo') demo.push(item);
    else real.push(item);
  }

  for (const key of CURATED_DEMO_KEYS) {
    const c = cat.find((e) => e && e.key === key && e.shelf === 'demos');
    if (!c) continue;
    const up = String(c.code || '').toUpperCase();
    if (seenCodes.has(up)) continue;
    seenCodes.add(up);
    demo.push({
      id: null,
      key: 'cat-' + c.key,
      code: c.code,
      name: c.name,
      kind: 'demo',
      versions: Array.isArray(c.spiderUpdates) && c.spiderUpdates.length ? c.spiderUpdates.length : 1,
      dataDate: '',
      latestLabel: '',
      latestCutoffId: null,
      active: activeCode != null && c.code === activeCode,
      row: null,
      catalogEntry: c,
    });
  }

  return { real, demo };
}

export function buildNewTabUrl(baseHref: string, { project = null, version = null, tab = 'gantt', right = null, mode = null }: NewTabUrlParams = {}): string {
  const view: ViewState = {};
  if (project) view.project = project;
  if (version) view.version = version;
  if (tab) view.tab = tab;
  if (right) view.right = right;
  if (mode) view.mode = mode;
  return shareUrl(baseHref || '', view);
}

export function openUrlInNewTab(url: string, win: { open?: (u: string, target: string, features: string) => unknown } | null = typeof window !== 'undefined' ? window : null): boolean {
  if (!url || !win || typeof win.open !== 'function') return false;
  try {
    win.open(url, '_blank', 'noopener');
    return true;
  } catch {
    return false;
  }
}
