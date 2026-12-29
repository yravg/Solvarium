// Contract tab (CT-04): structured LD / notice / EoT numbers per contract library id, so the tab never parses the prose in
// agent/industry/contracts.js. Pure data, plain words, no form text quoted. Source: docs/research/contract-tab-research.md
// (sections 1 and 3.2). `confirmed` lists the fields a named source backs; every other stated field is in `verify` (check against
// the form you hold before relying on it). FIDIC numbering differs by edition: 1999 has 8.4 EoT / 8.7 Delay Damages, 2017 has
// 8.5 EoT / 8.8 Delay Damages (8.4 is Advance Warning).
// Row: { edition, ld: { where, clauseRef, capUsual, sectionalMechanism }, notice: { delayDays, claimDays, unit, timeBar, note },
//   eot: { ref }, float: { owner, note }, confirmed: [field], verify: [field] }. null = the form states nothing.

export const FORM_FIELDS = ['ld.where', 'ld.clauseRef', 'ld.capUsual', 'ld.sectionalMechanism', 'notice.delayDays', 'notice.claimDays',
  'notice.timeBar', 'eot.ref', 'float.owner'];

const get = (o: any = undefined, path: any = undefined) => path.split('.').reduce((a: any = undefined, k: any = undefined) => (a == null ? a : a[k]), o);
// verify = every stated field not named in `confirmed`, so an unlisted number cannot exist
const row = (edition: any, ld: any, notice: any, eot: any, float: any, confirmed: any[] = []) => {
  const r: any = { edition, ld, notice, eot, float, confirmed };
  r.verify = FORM_FIELDS.filter((p: any = undefined) => get(r, p) != null && !confirmed.includes(p));
  return r;
};
const NO_LD: Record<string, any> = { where: null, clauseRef: null, capUsual: null, sectionalMechanism: null };
const NO_NOTICE: Record<string, any> = { delayDays: null, claimDays: null, unit: 'calendar', timeBar: null, note: '' };
const CAP = '5-15% of contract price, most often 10%';

const fidic2017 = (where: any = undefined, cap: any = undefined) => row('2017',
  { where, clauseRef: '8.8', capUsual: cap, sectionalMechanism: 'Time for Completion and Delay Damages per Section in the Contract Data' },
  { delayDays: 28, claimDays: 84, unit: 'calendar', timeBar: true, note: 'Clause 20.2: Notice of Claim, then the fully detailed claim; the Engineer then agrees or determines (3.7).' },
  { ref: '8.5' }, { owner: 'silent', note: 'Not allocated in the standard conditions.' }, ['notice.delayDays', 'notice.claimDays']);

const nec4 = row('NEC4',
  { where: 'Contract Data part one (Option X7 daily rate; Option X5 section dates)', clauseRef: 'Option X7', capUsual: 'None in the standard; a Z clause adds one', sectionalMechanism: 'Option X5, one X7 rate per section plus the remainder' },
  { delayDays: 8, claimDays: 3, unit: 'week', timeBar: true, note: '61.3: 8 weeks to notify; quotation within 3 weeks (62.3). No time bar for events from a Project Manager or Supervisor instruction. Key Dates carry no delay damages.' },
  { ref: '63.5' }, { owner: 'visible', note: 'Terminal float (Completion Date later than planned Completion) is the Contractor\'s under 63.5.' },
  ['ld.where', 'ld.clauseRef', 'ld.sectionalMechanism', 'notice.delayDays', 'notice.claimDays', 'notice.timeBar', 'eot.ref', 'float.owner']);

const epc = (note: any = undefined) => row('market practice',
  { where: 'Agreement article, with the figures and a milestone table in a schedule or exhibit', clauseRef: null, capUsual: CAP, sectionalMechanism: 'Milestone LD table in the schedule' },
  { ...NO_NOTICE, note }, { ref: null }, { owner: 'silent', note: 'Check the contract; if silent, state the position in the programme basis.' }, ['ld.capUsual']);

export const FORMS: Record<string, any> = {
  'fidic-red-2017': fidic2017('Contract Data', 'Maximum amount in the Contract Data'),
  'fidic-yellow-2017': fidic2017('Contract Data', 'Maximum amount in the Contract Data'),
  'fidic-silver-2017': fidic2017('Contract Data / Particular Conditions', 'Particular Conditions'),
  'fidic-red-1999': row('1999',
    { where: 'Appendix to Tender', clauseRef: '8.7', capUsual: 'Particular Conditions', sectionalMechanism: 'Per Section in the Appendix to Tender' },
    { delayDays: 28, claimDays: 42, unit: 'calendar', timeBar: true, note: 'Clause 20.1: notice of claim, then the detailed claim; the Engineer proceeds under 3.7.' },
    { ref: '8.4' }, { owner: 'silent', note: 'Not allocated in the standard conditions.' },
    ['ld.clauseRef', 'eot.ref', 'notice.delayDays', 'notice.claimDays']),
  ...Object.fromEntries('abcdef'.split('').map((l: any = undefined) => ['nec4-ecc-' + l, nec4])),
  'jct-sbc-2016': row('2016',
    { where: 'Contract Particulars (rate per day or week, per Section)', clauseRef: '2.32', capUsual: 'None in the standard form; the rate is the whole measure', sectionalMechanism: 'Sections set in the Contract Particulars' },
    { ...NO_NOTICE, note: '2.27: notice of delay as soon as it is reasonably apparent. LDs need a Non-Completion Certificate (2.31) and the Employer\'s written notice.' },
    { ref: '2.28' }, { owner: 'silent', note: 'Not allocated in the standard form.' }, ['ld.clauseRef']),
  'aia-a201-2017': row('2017',
    { where: 'Agreement (A101), not A201', clauseRef: 'A101 4.5', capUsual: 'Agreement only if stated', sectionalMechanism: 'A101 3.3: dates per portion of the Work' },
    { delayDays: 21, claimDays: null, unit: 'calendar', timeBar: null, note: 'Claims within 21 days; concealed or differing site conditions notice is 14 days (3.7.4).' },
    { ref: '8.3.1' }, { owner: 'silent', note: '3.10: the schedule is for the Owner\'s and Architect\'s information.' }, ['notice.delayDays', 'eot.ref']),
  'epc-lstk': epc('Notice periods are in the contract; read them first, they are short and strict.'),
  'epci-lstk': epc('Notice periods are in the contract; weather standby and vessel delay need prompt notice.'),
  reimbursable: row('market practice', { ...NO_LD, where: 'Usually none, or a fee at risk against the date' }, { ...NO_NOTICE, note: 'Few claim mechanisms; changes are managed by instruction.' },
    { ref: null }, { owner: 'employer', note: 'Held by the Owner or shared; state it in the programme basis.' }),
  'unit-rate': row('market practice', { where: 'Agreement article', clauseRef: null, capUsual: CAP, sectionalMechanism: null }, { ...NO_NOTICE, note: 'Notice periods for quantity change and delay are in the contract.' },
    { ref: null }, { owner: 'silent', note: 'Check the contract; if silent, state the position in the programme basis.' }, ['ld.capUsual']),
  alliance: row('market practice', NO_LD, { ...NO_NOTICE, note: 'Claims are replaced by joint decisions under the alliance rules.' },
    { ref: null }, { owner: 'visible', note: 'Shared across the team.' }),
  ipd: row('market practice', NO_LD, { ...NO_NOTICE, note: 'Claims are replaced by a joint steering group and agreed escalation steps.' },
    { ref: null }, { owner: 'visible', note: 'Shared across the team.' }),
  'marine-charter': row('market practice', { ...NO_LD, where: 'Charter off-hire terms, not delay damages' }, { ...NO_NOTICE, note: 'Notice of on-hire, off-hire and redelivery as the charter states.' },
    { ref: null }, { owner: 'silent', note: 'Idle days cost the day rate.' }),
};

/** The structured row for a contract library id, or null. */
export const formFor = (id: any = undefined) => FORMS[id] || null;
/** The ids in `ids` with no row (the test passes the library ids). */
export const missingForms = (ids: any = undefined) => ids.filter((id: any = undefined) => !FORMS[id]);
