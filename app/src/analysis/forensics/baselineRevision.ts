import { readBaselines } from '../baselines/baselines.js';
import { cloneProject } from './rev.ts';
import type { RevisionEntry } from './revisions.ts';

function hasBaselineFields(project: Record<string, any> | null | undefined): boolean {
  const acts = project?.activities;
  if (!Array.isArray(acts) || !acts.length) return false;
  return acts.some((a: Record<string, any>) => a.blStart != null || a.blFinish != null || a.blDur != null);
}

function buildBaselineProjectFromFields(project: Record<string, any>): Record<string, any> {
  const q = cloneProject(project);
  q.dataDate = 0;
  for (const a of q.activities) {
    delete a.status;
    delete a.actStart;
    delete a.actFinish;
    delete a.remain;
    delete a.remDur;
    delete a.done;
    delete a.pctComplete;
    if (a.blStart != null && Number.isFinite(+a.blStart)) a.cstr = { type: 'SNET', day: +a.blStart };
    a.pct = 0;
    if (a.blDur != null && Number.isFinite(Number(a.blDur))) {
      a.dur = Math.max(0, Math.round(Number(a.blDur)));
    }
  }
  return q;
}

export function withBaselineRevision(
  revs: RevisionEntry[],
  project: Record<string, any> | null | undefined,
  startDate: string,
): RevisionEntry[] {
  if (!project || revs.length >= 2) return revs;
  const { list, slots: assigned } = readBaselines(project);
  const snapshot = list.find((item: { id: string }) => item.id === assigned.project);
  if (snapshot?.activities?.length) {
    const byId = new Map<string, Record<string, any>>(snapshot.activities.map((a: Record<string, any>) => [a.id, a]));
    const baseline = buildBaselineProjectFromFields(project);
    baseline.activities = baseline.activities.filter((a: { id: string }) => byId.has(a.id));
    for (const a of baseline.activities) {
      const saved = byId.get(a.id)!;
      a.dur = saved.dur;
      a.name = saved.name;
      a.preds = a.preds.filter((link: { id: string }) => byId.has(link.id));
      if (saved.start > 0) a.cstr = { type: 'SNET', day: saved.start };
    }
    if (baseline.activities.length) return [{
      key: 'baseline-' + snapshot.id, label: snapshot.name + ' (reconstructed with current logic)',
      cutoff: null, file: 'Baseline', project: baseline, startDate: revs[0]?.startDate || startDate,
    }, ...revs];
  }
  const f209 = project.ext?.F209;
  const slots: Array<Record<string, any>> = Array.isArray(f209?.baselines)
    ? f209.baselines
    : Array.isArray(project.baselines)
      ? project.baselines
      : [];

  const activeSlot = slots.find((b) => b && b.project && Array.isArray(b.project.activities) && b.project.activities.length > 0);
  if (activeSlot) {
    const blRev: RevisionEntry = {
      key: 'baseline-slot',
      label: String(activeSlot.name || activeSlot.label || 'Baseline (BL1)'),
      cutoff: null,
      file: 'Baseline',
      project: cloneProject(activeSlot.project),
      startDate: String(activeSlot.startDate || startDate || '2024-07-15'),
    };
    return [blRev, ...revs];
  }

  if (hasBaselineFields(project)) {
    const blRev: RevisionEntry = {
      key: 'baseline-fields',
      label: 'Baseline (As-Planned)',
      cutoff: null,
      file: 'Baseline',
      project: buildBaselineProjectFromFields(project),
      startDate: revs[0]?.startDate || startDate || '2024-07-15',
    };
    return [blRev, ...revs];
  }

  return revs;
}
