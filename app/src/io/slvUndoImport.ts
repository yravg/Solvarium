import { bestEffort } from '../util/safe.js';

const clone = (v: any) => JSON.parse(JSON.stringify(v == null ? null : v));

let lastRollback: any = null;
const listeners = new Set<(v: any) => void>();

function emit() {
  for (const fn of listeners) {
    try { fn(lastRollback); } catch (e) { bestEffort('import rollback listener')(e); }
  }
}

export function subscribeImportRollback(fn: any) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function saveImportRollback(app: any, meta: any = {}) {
  const project = app && typeof app.project === 'object' ? app.project : (app && app.wsApi ? app.wsApi().project() : null);
  if (!project) return null;
  lastRollback = {
    project: clone(project),
    startDate: (app && app.state && app.state.startDate) || null,
    label: meta.label || 'Import',
    format: meta.format || 'unknown',
    mode: meta.mode || 'replace_existing',
    at: new Date().toISOString(),
  };
  emit();
  return lastRollback;
}

export function hasImportRollback() {
  return !!(lastRollback && lastRollback.project);
}

export function getImportRollbackMeta() {
  if (!lastRollback) return null;
  return {
    label: lastRollback.label,
    format: lastRollback.format,
    mode: lastRollback.mode,
    at: lastRollback.at,
    activities: (lastRollback.project.activities || []).length,
  };
}

export function clearImportRollback() {
  lastRollback = null;
  emit();
}

export function undoLastImport(app: any) {
  if (!lastRollback || !lastRollback.project) {
    return { ok: false, error: 'No import snapshot available to undo' };
  }
  const snap = lastRollback;
  const restored = clone(snap.project);
  let committed = false;
  if (app && typeof app.wsApi === 'function') {
    const api = app.wsApi();
    if (api && typeof api.commit === 'function') {
      const r = api.commit(restored, 'Undo Last Import');
      committed = !(r && r.ok === false);
    }
  }
  if (!committed && app && typeof app.loadProject === 'function') {
    app.loadProject(restored, { label: 'Undo Last Import' });
    committed = true;
  }
  if (!committed && app && typeof app.setState === 'function') {
    app.project = restored;
    app.setState((s: any) => ({ ...s, startDate: snap.startDate || s.startDate, rev: (s.rev || 0) + 1 }));
    committed = true;
  }
  if (!committed) return { ok: false, error: 'Unable to apply rollback to app state' };
  lastRollback = null;
  emit();
  return { ok: true, project: restored, meta: { label: snap.label, format: snap.format, mode: snap.mode } };
}
