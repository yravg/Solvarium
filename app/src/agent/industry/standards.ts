import data from './standards.json' with { type: 'json' };
// Skedy industry packs (docs/roadmap/skedy-principal-planner.md, Phase B): the standards library.
// Entry: { id, code, title, use } where `use` is what the planner does with the standard, in our own
// plain words (never text copied from a standard). Industry-specific entries are named in general terms.

export interface IndustryStandard {
  id: string;
  code: string;
  title: string;
  use: string;
}

export interface IndustryResourceSpec {
  name: string;
  kind: string;
  exclusive: boolean;
}

export interface IndustryActivityPred {
  id: string;
  type: string;
  lag?: number;
}

export interface IndustryActivitySpec {
  id: string;
  name: string;
  wbs: string;
  dur: number;
  preds: Array<string | IndustryActivityPred>;
  resources?: Array<{ name: string; qty: number }>;
}

export interface IndustryPack {
  id: string;
  label: string;
  summary: string;
  detect: RegExp;
  standards: string[];
  contracts: string[];
  scopes: Array<{ id: string; label: string; wbs: string[]; milestones: string[] }>;
  calendar: { workdays: number; hoursPerDay: number; note: string };
  concepts: Record<string, RegExp>;
  sequences: Array<[string, string]>;
  milestones: string[];
  resources: IndustryResourceSpec[];
  shorthand: Array<{ re: RegExp; concept: string; note: string }>;
  dcma: Record<string, any>;
  cadence: string;
  kpis: string[];
  reference: {
    brief: string;
    answers: Record<string, any>;
    spec: { name: string; workdays: number; wbs: string[]; activities: IndustryActivitySpec[]; caps: Record<string, number> };
    planner: {
      concepts: Record<string, RegExp>;
      sequences: Array<[string, string]>;
      milestones: string[];
      vessels: Array<{ key: string; match: RegExp }>;
      exclusive: string[];
      groupBy?: RegExp;
      critical: string[];
    };
  };
}

export const STANDARDS: IndustryStandard[] = data.STANDARDS;

export const standardById = (id: string): IndustryStandard | null => STANDARDS.find(s => s.id === id) || null;
