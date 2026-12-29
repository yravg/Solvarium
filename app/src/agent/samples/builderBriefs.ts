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

export const BUILDER_BRIEFS: BuilderBrief[] = [
  {
    id: 'building',
    name: 'Warehouse building',
    brief: 'Build a single-storey steel warehouse on a greenfield site, then hand it over.',
    answers: answers('Build a single-storey steel warehouse on a greenfield site', 'building'),
    reference: {
      name: 'Warehouse building', workdays: 5,
      wbs: ['Preparation', 'Foundation', 'Structure', 'Finishes and MEP', 'Handover'],
      sequences: [['A40', 'A60'], ['A60', 'A70'], ['A70', 'A100'], ['A100', 'A110']],
      activities: [
        { id: 'A10', name: 'Project start', wbs: 'Preparation', dur: 0, preds: [] },
        { id: 'A20', name: 'Site mobilisation', wbs: 'Preparation', dur: 5, preds: ['A10'] },
        { id: 'A30', name: 'Site clearing and setting out', wbs: 'Preparation', dur: 4, preds: ['A20'] },
        { id: 'A40', name: 'Excavation', wbs: 'Foundation', dur: 6, preds: ['A30'] },
        { id: 'A50', name: 'Foundation concrete', wbs: 'Foundation', dur: 8, preds: ['A40'] },
        { id: 'A60', name: 'Columns and beams', wbs: 'Structure', dur: 12, preds: ['A50'] },
        { id: 'A70', name: 'Slab and roof', wbs: 'Structure', dur: 10, preds: ['A60'] },
        { id: 'A80', name: 'Walls', wbs: 'Finishes and MEP', dur: 10, preds: ['A70'] },
        { id: 'A90', name: 'MEP installation', wbs: 'Finishes and MEP', dur: 9, preds: ['A70'] },
        { id: 'A100', name: 'Finishes', wbs: 'Finishes and MEP', dur: 8, preds: ['A80', 'A90'] },
        { id: 'A110', name: 'Testing and commissioning', wbs: 'Handover', dur: 3, preds: ['A100'] },
        { id: 'A120', name: 'Handover', wbs: 'Handover', dur: 0, preds: ['A110'] },
      ],
    },
  },
  {
    id: 'viaduct',
    name: 'Railway viaduct',
    brief: 'Erect a 600 m railway viaduct: driven piles, cast piers, launch a deck, stress it, load-test, hand over.',
    answers: answers('Erect a 600 m railway viaduct with driven piles, cast piers and a launched deck', 'viaduct'),
    reference: {
      name: 'Railway viaduct', workdays: 5,
      wbs: ['Piling', 'Piers', 'Deck', 'Stressing', 'Handover'],
      sequences: [['V20', 'V40'], ['V40', 'V60'], ['V60', 'V80'], ['V80', 'V110']],
      activities: [
        { id: 'V10', name: 'Start', wbs: 'Piling', dur: 0, preds: [] },
        { id: 'V20', name: 'Driven piles', wbs: 'Piling', dur: 10, preds: ['V10'] },
        { id: 'V30', name: 'Pile caps', wbs: 'Piling', dur: 6, preds: ['V20'] },
        { id: 'V40', name: 'Pier construction', wbs: 'Piers', dur: 14, preds: ['V30'] },
        { id: 'V50', name: 'Pier caps', wbs: 'Piers', dur: 5, preds: ['V40'] },
        { id: 'V60', name: 'Girder launching', wbs: 'Deck', dur: 18, preds: ['V50'] },
        { id: 'V70', name: 'Deck slab cast', wbs: 'Deck', dur: 9, preds: ['V60'] },
        { id: 'V80', name: 'Stressing and grout', wbs: 'Stressing', dur: 7, preds: ['V70'] },
        { id: 'V90', name: 'Bearing fix', wbs: 'Stressing', dur: 4, preds: ['V80'] },
        { id: 'V100', name: 'Waterproofing', wbs: 'Handover', dur: 6, preds: ['V90'] },
        { id: 'V110', name: 'Load test', wbs: 'Handover', dur: 3, preds: ['V100'] },
        { id: 'V120', name: 'Handover', wbs: 'Handover', dur: 0, preds: ['V110'] },
      ],
    },
  },
  {
    id: 'process-plant',
    name: 'Gas processing plant',
    brief: 'Build a gas processing unit: civil, steel and vessel erection, pipe spools, installation, instrumentation, commissioning.',
    answers: answers('Build a gas processing unit with vessels, piping and instrumentation', 'plant'),
    reference: {
      name: 'Gas processing plant', workdays: 5,
      wbs: ['Civil', 'Erection', 'Piping', 'Instrumentation', 'Commissioning'],
      sequences: [['P40', 'P70'], ['P60', 'P70'], ['P50', 'P90'], ['P90', 'P100']],
      activities: [
        { id: 'P10', name: 'Start', wbs: 'Civil', dur: 0, preds: [] },
        { id: 'P20', name: 'Earthworks', wbs: 'Civil', dur: 8, preds: ['P10'] },
        { id: 'P30', name: 'Foundations', wbs: 'Civil', dur: 12, preds: ['P20'] },
        { id: 'P40', name: 'Structural steel', wbs: 'Erection', dur: 16, preds: ['P30'] },
        { id: 'P50', name: 'Vessel erection', wbs: 'Erection', dur: 10, preds: ['P40'] },
        { id: 'P60', name: 'Spool fabrication', wbs: 'Piping', dur: 14, preds: ['P40'] },
        { id: 'P70', name: 'Pipe installation', wbs: 'Piping', dur: 12, preds: ['P50', 'P60'] },
        { id: 'P80', name: 'Instrumentation', wbs: 'Instrumentation', dur: 9, preds: ['P70'] },
        { id: 'P90', name: 'Mechanical completion', wbs: 'Instrumentation', dur: 5, preds: ['P80'] },
        { id: 'P100', name: 'Commissioning', wbs: 'Commissioning', dur: 10, preds: ['P90'] },
        { id: 'P110', name: 'Handover', wbs: 'Commissioning', dur: 0, preds: ['P100'] },
      ],
    },
  },
];

/** Build a brief's reference into { spec, project } the same way the builder builds a model reply. */
export function referenceBuilt(brief: BuilderBrief, schedule: unknown): { spec: BuilderReferenceSpec; project: any; problems: any } {
  const res = checkSpec(schedule, brief.reference, { ...brief.answers, lang: 'en' }, TODAY);
  return { spec: brief.reference, project: res.project, problems: res.problems };
}
