// Industry pack: bridges (piling, pile caps, piers and abutments, deck by girders, launching or segments,
// stressing, bearings, waterproofing, load test). Pure data, synthetic reference: no client or crossing
// names. Schema: see index.js.
import type { IndustryActivitySpec, IndustryPack } from './standards.ts';

const R = (name: string, qty = 1) => [{ name, qty }];
const supports = ['A1', 'P1', 'P2', 'P3', 'A2']; // in span order: span 1 = A1-P1 ... span 4 = P3-A2

const concepts: Record<string, RegExp> = {
  start: /start of works/i,
  tempWorks: /temporary river works/i,
  piling: /bored piling/i,
  pileCap: /pile cap/i,
  supportStem: /pier shaft|abutment wall/i,
  bearings: /bearing installation/i,
  girderCasting: /girder casting/i,
  stressing: /post-tensioning/i,
  girderErection: /girder erection/i,
  // per batch and per span pair: each batch is stressed after its own casting, each span pair erected on its own bearings
  casting1: /girder casting, batch 1/i,
  casting2: /girder casting, batch 2/i,
  stress1: /post-tensioning and grouting, batch 1/i,
  stress2: /post-tensioning and grouting, batch 2/i,
  bearings12: /bearing installation, spans 1 and 2/i,
  bearings34: /bearing installation, spans 3 and 4/i,
  erect12: /girder erection, spans 1 and 2/i,
  erect34: /girder erection, spans 3 and 4/i,
  diaphragms: /diaphragms/i,
  deckSlab: /deck slab/i,
  deckConcrete: /deck slab concreting/i,
  waterproofing: /waterproofing/i,
  joints: /expansion joint/i,
  surfacing: /deck surfacing/i,
  approach: /approach slab/i,
  loadTest: /load test/i,
  handover: /handover/i,
};
const sequences: Array<[string, string]> = [
  ['tempWorks', 'piling'],
  ['piling', 'pileCap'],              // per support: piles, then the cap that ties them
  ['pileCap', 'supportStem'],
  // bearings sit on finished pedestals: the spec ties each span pair to its own supports (TA1 TP1 TP2 / TP2 TP3 TA2); a support tag cannot name two supports
  ['bearings12', 'erect12'],
  ['bearings34', 'erect34'],
  ['casting1', 'stress1'],            // stress only after the concrete reaches the transfer strength, batch by batch
  ['casting2', 'stress2'],
  ['stress1', 'erect12'],
  ['stress2', 'erect34'],
  ['girderErection', 'diaphragms'],
  ['diaphragms', 'deckConcrete'],
  ['deckConcrete', 'waterproofing'],  // strength gain and drying before the membrane
  ['waterproofing', 'surfacing'],
  ['joints', 'surfacing'],
  ['surfacing', 'loadTest'],
  ['loadTest', 'handover'],
];
const milestones = ['start', 'handover'];

const at = (kind: string, id: string): string => (kind === 'pier' ? `pier ${id.slice(1)}` : `abutment ${id.slice(1)}`);
const sub: IndustryActivitySpec[] = [];
supports.forEach((s, i) => {
  const kind = s[0] === 'P' ? 'pier' : 'abutment', prev = i ? supports[i - 1] : null;
  sub.push(
    { id: `B${s}`, name: `Bored piling (${s}): ${at(kind, s)}`, wbs: 'Substructure', dur: kind === 'pier' ? 15 : 12, preds: prev ? [`B${prev}`] : ['S20'], resources: R('Piling rig') },
    // pile integrity and proof testing is a hold point before any cap; piers in the river also need the cofferdam
    { id: `C${s}`, name: `Pile cap (${s}): ${at(kind, s)}`, wbs: 'Substructure', dur: 12, preds: [`B${s}`, 'Z10', ...(kind === 'pier' ? ['Q10'] : [])] },
    { id: `T${s}`, name: kind === 'pier' ? `Pier shaft and head (${s})` : `Abutment wall and backwall (${s})`, wbs: 'Substructure', dur: kind === 'pier' ? 20 : 18, preds: [`C${s}`] },
  );
});
const acts: IndustryActivitySpec[] = [
  { id: 'M0', name: 'Start of works', wbs: 'Project milestones', dur: 0, preds: [] },
  { id: 'D10', name: 'Temporary works design and approvals', wbs: 'Preliminaries', dur: 30, preds: ['M0'] },
  { id: 'D05', name: 'Permanent design and material submittals', wbs: 'Preliminaries', dur: 40, preds: ['M0'] },
  { id: 'P10', name: 'Elastomeric and pot bearing procurement', wbs: 'Procurement', dur: 90, preds: ['D05'] },
  { id: 'P20', name: 'Reinforcement and prestressing steel procurement', wbs: 'Procurement', dur: 45, preds: ['D05'] },
  { id: 'S10', name: 'Site mobilisation, access and casting yard', wbs: 'Preliminaries', dur: 20, preds: ['M0'] },
  { id: 'S20', name: 'Temporary river works and piling platform', wbs: 'Substructure', dur: 15, preds: ['S10', 'D10'] },
  { id: 'Q10', name: 'Cofferdam and dewatering for river piers', wbs: 'Substructure', dur: 10, preds: ['S20'] },
  { id: 'Z10', name: 'Pile integrity and proof testing', wbs: 'Substructure', dur: 15, preds: ['BA1'] },
  ...sub,
  // two casting batches on the same beds; each batch is stressed after a strength-gain lag, and erection starts with the first stressed batch
  { id: 'G10', name: 'Girder casting, batch 1 (12 precast girders)', wbs: 'Superstructure', dur: 40, preds: ['S10', 'P20'] },
  { id: 'G11', name: 'Girder casting, batch 2 (12 precast girders)', wbs: 'Superstructure', dur: 40, preds: ['G10'] },
  { id: 'G20', name: 'Girder post-tensioning and grouting, batch 1', wbs: 'Superstructure', dur: 10, preds: [{ id: 'G10', type: 'FS', lag: 7 }] },
  { id: 'G21', name: 'Girder post-tensioning and grouting, batch 2', wbs: 'Superstructure', dur: 10, preds: [{ id: 'G11', type: 'FS', lag: 7 }, 'G20'] },
  { id: 'N10', name: 'Bearing installation, spans 1 and 2', wbs: 'Superstructure', dur: 5, preds: ['TA1', 'TP1', 'TP2', 'P10'] },
  { id: 'N20', name: 'Bearing installation, spans 3 and 4', wbs: 'Superstructure', dur: 5, preds: ['TP2', 'TP3', 'TA2', 'P10'] },
  { id: 'E10', name: 'Girder erection, spans 1 and 2', wbs: 'Superstructure', dur: 10, preds: ['N10', 'G20'], resources: R('Crawler crane') },
  { id: 'E20', name: 'Girder erection, spans 3 and 4', wbs: 'Superstructure', dur: 10, preds: ['E10', 'N20', 'G21'], resources: R('Crawler crane') },
  { id: 'K10', name: 'Cross-girder diaphragms', wbs: 'Superstructure', dur: 10, preds: ['E20'] },
  { id: 'K20', name: 'Deck slab formwork and reinforcement', wbs: 'Superstructure', dur: 25, preds: ['K10'] },
  { id: 'K30', name: 'Deck slab concreting', wbs: 'Superstructure', dur: 15, preds: ['K20'] },
  { id: 'K40', name: 'Deck slab curing and strength gain', wbs: 'Superstructure', dur: 14, preds: ['K30'] },
  { id: 'W10', name: 'Deck waterproofing', wbs: 'Finishes and completion', dur: 10, preds: ['K40'] },
  { id: 'W20', name: 'Expansion joint installation', wbs: 'Finishes and completion', dur: 8, preds: ['K40', 'P10'] },
  { id: 'W30', name: 'Parapets and barriers', wbs: 'Finishes and completion', dur: 15, preds: ['K40'] },
  { id: 'W40', name: 'Deck surfacing', wbs: 'Finishes and completion', dur: 6, preds: ['W10', 'W20'] },
  { id: 'W50', name: 'Approach embankment backfill and compaction', wbs: 'Finishes and completion', dur: 15, preds: ['TA1', 'TA2'] },
  { id: 'W52', name: 'Embankment settlement hold', wbs: 'Finishes and completion', dur: 14, preds: ['W50'] },
  { id: 'W55', name: 'Approach slabs', wbs: 'Finishes and completion', dur: 8, preds: ['W52', 'K40'] },
  { id: 'W60', name: 'Scour and river-bank protection', wbs: 'Finishes and completion', dur: 15, preds: ['TP1', 'TP2', 'TP3'] },
  { id: 'L10', name: 'Load test and inspection', wbs: 'Finishes and completion', dur: 6, preds: ['W40', 'W30', 'W55', 'W60'] },
  { id: 'L20', name: 'As-built survey and handover documentation', wbs: 'Finishes and completion', dur: 10, preds: ['L10'] },
  { id: 'M10', name: 'Bridge handover', wbs: 'Project milestones', dur: 0, preds: ['L20'] },
];

const pack: IndustryPack = {
  id: 'bridge',
  label: 'Bridges (piling, piers, abutments, deck, stressing, bearings, load test)',
  summary: 'A planner schedules a river crossing by support (piling, cap, shaft), the deck in parallel with the substructure, then the deck cycle and finishes. The critical path usually runs through the long precast girder cycle or the foundations, then the deck slab, curing and waterproofing.',
  detect: /\b(bridges?|viaducts?|piers?|abutments?|girders?|segmental|post-tensioning)\b/i,
  standards: ['en-1992-2', 'eurocode-2', 'aashto-lrfd-cs', 'aace-52r06', 'aace-57r09', 'dcma-14', 'scl-protocol'],
  contracts: ['fidic-red-2017', 'fidic-yellow-2017', 'nec4-ecc-a', 'unit-rate'],
  scopes: [
    { id: 'girder-bridge', label: 'Beam bridge with precast girders and in-situ deck', wbs: ['Preliminaries', 'Substructure', 'Superstructure', 'Finishes and completion'],
      milestones: ['Start of works', 'Substructure complete', 'Girders erected', 'Bridge handover'] },
    { id: 'segmental', label: 'Segmental box girder (balanced cantilever or span-by-span)', wbs: ['Preliminaries', 'Substructure', 'Pier tables', 'Segment casting', 'Erection and stressing', 'Finishes and completion'],
      milestones: ['Pier tables complete', 'Segments cast', 'Superstructure continuous', 'Bridge handover'] },
    { id: 'launched', label: 'Incrementally launched or steel girder bridge', wbs: ['Preliminaries', 'Substructure', 'Launching yard', 'Launching', 'Finishes and completion'],
      milestones: ['Launching yard ready', 'Launching complete', 'Bridge handover'] },
  ],
  calendar: { workdays: 6, hoursPerDay: 10, note: 'Bridge sites usually work six days; river works also follow the low-water season, which no calendar shows. Concrete curing and strength gain are activities, not calendar days.' },
  concepts,
  sequences,
  milestones,
  resources: [
    { name: 'Piling rig', kind: 'equipment', exclusive: true },
    { name: 'Crawler crane', kind: 'equipment', exclusive: true },
    { name: 'Girder launching gantry', kind: 'equipment', exclusive: true },
  ],
  shorthand: [
    { re: /\bpt\b|\bstressing\b|\bpost-?tension/i, concept: 'stressing', note: 'prestressing the concrete once it reaches the transfer strength' },
    { re: /\bpier head\b|\bpier cap\b/i, concept: 'supportStem', note: 'the top of the pier that carries the bearings' },
    { re: /\bcast-?in-?situ\b|\bin-?situ deck\b/i, concept: 'deckSlab', note: 'the deck slab cast on the erected girders' },
    { re: /\bexpansion joint\b|\bjoints?\b/i, concept: 'joints', note: 'movement joint at the deck ends' },
    { re: /\bload test\b|\bproof load\b/i, concept: 'loadTest', note: 'static load test before opening' },
    { re: /\bcofferdam\b|\bworking platform\b/i, concept: 'tempWorks', note: 'temporary works for work in the river' },
  ],
  dcma: { longDurationDays: 90, note: 'Long-duration limit adjusted from 44 wd to 90 wd: bearing procurement and the precast girder batches are single long activities by nature; the 44 wd rule fits the substructure cycle, not the precast yard.' },
  cadence: 'monthly',
  kpis: ['SPI', 'girders cast', 'piles complete', 'concrete cubes passed'],
  reference: {
    brief: 'Build a four-span river crossing of about 160 m on a lump sum contract: bored piles, pile caps, three piers and two abutments, 24 precast post-tensioned girders erected by crawler crane, an in-situ deck slab, bearings, waterproofing, expansion joints, parapets, approach slabs and a load test.',
    answers: { describe: 'Four-span river bridge, bored piles, three piers, two abutments, precast post-tensioned girders, in-situ deck, lump sum', type: 'bridge', location: 'river crossing', start: '2026-11-02', calendar: '6 days', milestones: 'start of works, girders erected, handover', exclude: '', detail: 'resources' },
    spec: { name: 'Four-span river bridge', workdays: 6, wbs: [...new Set(acts.map(a => a.wbs))], activities: acts, caps: { 'Piling rig': 1, 'Crawler crane': 1 } },
    planner: { concepts, sequences, milestones, vessels: [], exclusive: ['Piling rig', 'Crawler crane'], groupBy: /\((P\d|A\d)\)/,
      critical: ['girderCasting', 'stressing', 'girderErection', 'diaphragms', 'deckConcrete', 'waterproofing', 'surfacing', 'loadTest'] },
  },
};
export default pack;
