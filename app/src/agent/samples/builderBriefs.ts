import data from './builderBriefs.json' with { type: 'json' };
// SKA S5 / SKA-020: golden builder briefs. Three synthetic project types (no
// client data), each the planner's answers plus a reference schedule written in
// the builder's own spec shape ({ name, workdays, wbs, activities[{id,name,wbs,
// dur,preds}], sequences }). `sequences` are key [before, after] id pairs the
// generated schedule must keep in order. The building reference mirrors the
// sample schedule (mockSpec), so the sample-data builder scores high on it; the
// viaduct and process-plant references are different domains, so the building
// sample correctly scores low — that is the measured gap SKA-020 exists to close.
import { checkSpec } from '../scheduleBuilder.js';

export interface BuilderAnswers {
  describe: string;
  type: string;
  location: string;
  start: string;
  calendar: string;
  milestones: string;
  exclude: string;
  detail: string;
}

export interface BuilderActivityRef {
  id: string;
  name: string;
  wbs: string;
  dur: number;
  preds: string[];
}

export interface BuilderReferenceSpec {
  name: string;
  workdays: number;
  wbs: string[];
  sequences: Array<[string, string]>;
  activities: BuilderActivityRef[];
}

export interface BuilderBrief {
  id: string;
  name: string;
  brief: string;
  answers: BuilderAnswers;
  reference: BuilderReferenceSpec;
}

const TODAY = '2026-11-02';
const answers = (describe: string, type: string): BuilderAnswers => ({ describe, type, location: '', start: TODAY, calendar: '5', milestones: '', exclude: '', detail: 'activities' });

export const BUILDER_BRIEFS: BuilderBrief[] = data.BUILDER_BRIEFS as BuilderBrief[];

export function referenceBuilt(brief: BuilderBrief, schedule: unknown): { spec: BuilderReferenceSpec; project: any; problems: any } {
  const res = checkSpec(schedule, brief.reference, { ...brief.answers, lang: 'en' }, TODAY);
  return { spec: brief.reference, project: res.project, problems: res.problems };
}
