// Script status of the commands cmdRegB.js binds ([status, note] as cmdRegistry BOUND); data only, so cmdRegistry stays light.
const GR = 'General Report parameter, kept in the session until PROJSETSPENDREPRESET';
export const REGB_BOUND = {
  PROJSETSPENDREPRESET: ['implemented', 'clears the General Report parameters'],
  PROJSETSPENDREP: ['implemented', 'PERIOD DAY | WEEK | MONTH | QUARTER | YEAR (ASSUMED values), CUMULATIVE, DELBLANKROW, DELBLANKCOL are applied; FROMTO, DATEFROM, DATETO, ACTUAL, PLAN, USERFIELDS, REVPOSITIVE, DELONLYCHILDBLANKROW are kept and warned as not applied'],
  PROJSETSPENDREPMATALL: ['implemented', GR + ': all materials'], PROJSETSPENDREPMAT: ['implemented', GR + ': the listed materials'],
  PROJSETSPENDREPCOSTALL: ['implemented', GR + ': all cost components'], PROJSETSPENDREPCOST: ['implemented', GR + ': the listed cost components'],
  PROJSETSPENDREPCOMMONALL: ['implemented', GR + ': CostTotal, DurSum, WorkLoadSum, VolSum (ASSUMED: the PRD list is cut off)'], PROJSETSPENDREPCOMMON: ['implemented', GR + ': the listed general fields'],
  PROJSETSPENDREPRESALL: ['implemented', GR + ': one general field (default WorkLoadSum) of every resource (columns <Res>_<field>)'],
  PROJSETSPENDREPRESCOMMON: ['implemented', GR + ': one general field of one resource'], PROJSETSPENDREPRES: ['implemented', GR + ': the workload (WorkLoadSum) of the listed resources (ASSUMED)'],
  PROJMAKESPENDREPWBS: ['implemented', 'builds the General Report of a structure (rows: node, its activities, their resources; columns per period) and makes it the current document; checked cell by cell against Spider exports of one probe (MAT01); a levelled plan is reported on the CPM dates (ASSUMED)'],
};
