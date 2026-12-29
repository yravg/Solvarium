// Spider relational table set (Appendix C of the Spider PRD): the 77 tables of one real export with their column counts and first columns.
// Pure data. `status` tells what SchedMate does with a table: 'mapped' = read into the scheduling model (and the Spider source), 'parked' = kept
// as raw rows and written back unchanged, 'ignored' = display / print tables with no schedule meaning (also carried raw). JSON keys are the names the Spider JSON export uses for the same table (io/spider.js reads them).
// Tables that only appear with certain features (except, calen_except, fact*, trenddif*, signal*, matset*, projport, pbs ...) are accepted
// and parked even though they are not in this list.
export interface SpiderTableInfo {
  table: string;
  columns: number | null;
  first: string[];
}

export type SpiderTableStatus = 'mapped' | 'ignored' | 'parked';

export const SPIDER_TABLES: SpiderTableInfo[] = ([
  ['access', 9, 'Code, Name, Folder, Notes, ContentNames, ContentCodes, f_RowColor, f_FontColor'],
  ['area', 9, 'Code, Name, Folder, Notes, ContentCodes, ContentNames, f_RowColor, f_FontColor'],
  ['area_par', 4, 'AreaCode, Code, f_Cond, f_Bound'],
  ['assign', 78, 'OperCode, ResCode, OperName, ResName, Type, DPH, Prior, Alap'],
  ['assign_center', 11, 'OperCode, CentCode, CenterType, ResCode, AssIndex, Plan, Fact, Total'],
  ['assign_cost', 22, 'OperCode, CostCode, ResCode, AssIndex, Hour, Plan, Fact, Total'],
  ['assign_mat', 22, 'OperCode, MatCode, ResCode, AssIndex, Hour, Plan, Fact, Total'],
  ['assignhier', 8, 'OperCode, TeamCode, ResPoolCode, ResMultCode, ResCode, AssIndex, AssMultIndex, AssPoolIndex'],
  ['assignresmult', 31, 'OperCode, Code, OperName, Name, Type, Folder, Notes, Number'],
  ['assignresmult_center', 8, 'OperCode, CentCode, CenterType, ResMultCode, AssIndex, Plan, Fact, Total'],
  ['assignresmult_cost', 7, 'OperCode, CostCode, ResMultCode, AssIndex, Plan, Fact, Total'],
  ['assignresmult_mat', 7, 'OperCode, MatCode, ResMultCode, AssIndex, Plan, Fact, Total'],
  ['assignrespool', 27, 'OperCode, Code, OperName, Name, Type, Folder, Notes, DPH'],
  ['assignrespool_center', 8, 'OperCode, CentCode, CenterType, ResPoolCode, AssIndex, Plan, Fact, Total'],
  ['assignrespool_cost', 7, 'OperCode, CostCode, ResPoolCode, AssIndex, Plan, Fact, Total'],
  ['assignrespool_mat', 7, 'OperCode, MatCode, ResPoolCode, AssIndex, Plan, Fact, Total'],
  ['assignteam', 39, 'OperCode, Code, OperName, Name, Type, Folder, Notes, DurPlan'],
  ['assignteam_center', 7, 'OperCode, CentCode, CenterType, TeamCode, Plan, Fact, Total'],
  ['assignteam_cost', 6, 'OperCode, CostCode, TeamCode, Plan, Fact, Total'],
  ['assignteam_mat', 6, 'OperCode, MatCode, TeamCode, Plan, Fact, Total'],
  ['calen', 25, 'Code, Name, MeanWorkDay, WorkDays, WorkHours, Main, Folder, Notes'],
  ['config', 9, 'Code, Name, Folder, Notes, Source, f_DoNotShowInTables, f_RowColor, f_FontColor'],
  ['cost', 38, 'Code, Name, Type, ShortName, f_OutputFormNum, Folder, Notes, Cost'],
  ['costcenter', 32, 'Code, Name, ShortName, f_OutputFormNum, Folder, Notes, IncSpend, IncProf'],
  ['costcenter_cont', 3, 'CentCode, ObjCode, ObjType'],
  ['day', 4, 'WeekCode, DayNumber, Start, Fin'],
  ['enumvalue', 3, 'Code, Value, ObjType'],
  ['field', 18, 'Code, ObjCode, Value, Total, Fact, Risk, Contr, Prob'],
  ['link', 33, 'PredCode, SuccCode, PredName, SuccName, Notes, TypeSF, LagType, Lag'],
  ['mat', 52, 'Code, Name, Unit, ShortName, Type, Folder, Notes, f_pln_Consum'],
  ['mat_cost', 6, 'MatCode, CostCode, Fix, FixPes, FixExp, FixOpt'],
  ['mbs', 20, 'Code, Name, Notes, RespStruct, f_IncNewObjectsAuto, FieldCodes, StructCode, f_FilterCode'],
  ['mbs_cont', 31, 'StructCode, Code, Name, Level, BSC, Type, Notes, Folder'],
  ['mbs_cost', 9, 'MatPhaseCode, CostCode, StructCode, Plan, Fact, Total, Contr, Risk'],
  ['mbs_obj', 3, 'StructCode, ObjCode, ParentCode'],
  ['montecarlo', 57, 'ObjCode, StructCode, Start, Fin, DurPlan, DurPlanD, DurSum, DurSumD'],
  ['montecarlo_center', 6, 'f_UniId, CentCode, CenterType, Plan, Fact, Total'],
  ['montecarlo_cost', 5, 'f_UniId, CostCode, Plan, Fact, Total'],
  ['obs', 20, 'Code, Name, Notes, RespStruct, f_IncNewObjectsAuto, FieldCodes, StructCode, f_FilterCode'],
  ['obs_center', 10, 'DepCode, CentCode, CenterType, StructCode, Plan, Fact, Total, Contr'],
  ['obs_cont', 52, 'StructCode, Code, Name, ShortName, Level, BSC, Type, Notes'],
  ['obs_cost', 9, 'DepCode, CostCode, StructCode, Plan, Fact, Total, Contr, Risk'],
  ['obs_mat', 9, 'DepCode, MatCode, StructCode, Plan, Fact, Total, Contr, Risk'],
  ['obs_obj', 3, 'StructCode, ObjCode, ParentCode'],
  ['oper', 183, 'Code, Name, Calen, Type, DPH, Prior, Alap, Split'],
  ['oper_center', 9, 'OperCode, CentCode, CenterType, Plan, Fact, Total, Contr, Risk'],
  ['oper_cost', 22, 'OperCode, CostCode, Hour, Plan, Fact, Total, Fix, Contr'],
  ['oper_mat', 22, 'OperCode, MatCode, Hour, Plan, Fact, Total, Fix, Contr'],
  ['printpat', 46, 'Code, Name, Folder, Notes, Title, SubTitle, CornerUL, CornerUR'],
  ['proj', 26, 'Code, Name, ProjVer, Storage, CurTime, DirTime, Notes, BaseCode'],
  ['rbs', 20, 'Code, Name, Notes, RespStruct, f_IncNewObjectsAuto, FieldCodes, StructCode, f_FilterCode'],
  ['rbs_cont', 14, 'StructCode, Code, Name, Level, BSC, Type, Notes, Folder'],
  ['report', 77, 'Code, Name, Folder, Notes, ObjName, ObjCode, Version, Start'],
  ['report_field', 5, 'RepCode, ObjType, FieldCode, Width, f_ColumnPlace'],
  ['report_par', 34, 'RepCode, Name, Step1Code, Step1Type, Step2Code, Step2Type, Step3Code, Step3Type'],
  ['res', 72, 'Code, Name, Calen, Type, Folder, Notes, Start, Fin'],
  ['res_center', 6, 'ResCode, CentCode, CenterType, Plan, Fact, Total'],
  ['res_cost', 9, 'ResCode, CostCode, Hour, Plan, Fact, Total, HourPes, HourExp'],
  ['res_mat', 9, 'ResCode, MatCode, Hour, Plan, Fact, Total, HourPes, HourExp'],
  ['rescenter', 16, 'Code, Name, ShortName, Folder, Notes, SimpleSum, f_WorkLoadUnit, Formula'],
  ['rescenter_cont', 2, 'CentCode, ObjCode'],
  ['resmult', 11, 'Code, Name, Type, Folder, Notes, ContentNames, ContentCodes, f_Opers'],
  ['resmult_cont', 5, 'ResMultCode, ResCode, Number, ObjType, Load'],
  ['respool', 12, 'Code, Name, Type, Folder, Notes, DPH, ContentNames, ContentCodes'],
  ['respool_cont', 5, 'ResPoolCode, ResCode, Prior, ObjType, Load'],
  ['standfield', 16, 'Code, ObjType, sf_AltName, ShortName, sf_Enum, sf_HierIndent, Notes, f_OutputFormNum'],
  ['trend', 8, 'ObjCode, SpentObjType, SpentObjCode, StructCode, Directive, Date, ProbTerm, f_Method'],
  ['typedescr', 18, 'Type, TypeName, Folder, Notes, f_2dColor1, f_2dColor2, Color, LineType'],
  ['user', 31, 'Code, Name, RightCode, RightName, Folder, Notes, AddressIn, AddressOut'],
  ['userfield', 46, 'Code, Name, ShortName, Notes, Width, sf_HierIndent, sf_Reference, f_ValueFromGantt'],
  ['wbs', 23, 'Code, Name, Notes, RespStruct, f_IncNewObjectsAuto, FieldCodes, StructCode, f_FilterCode'],
  ['wbs_center', 10, 'PhaseCode, CentCode, CenterType, StructCode, Plan, Fact, Total, Contr'],
  ['wbs_cont', 87, 'StructCode, Code, Name, ShortName, Level, BSC, Type, Notes'],
  ['wbs_cost', 9, 'PhaseCode, CostCode, StructCode, Plan, Fact, Total, Contr, Risk'],
  ['wbs_mat', 9, 'PhaseCode, MatCode, StructCode, Plan, Fact, Total, Contr, Risk'],
  ['wbs_obj', 3, 'StructCode, ObjCode, ParentCode'],
  ['week', 19, 'Code, Name, MeanWorkDay, WorkDays, WorkHours, Folder, Notes, Mon'],
] as Array<[string, number, string]>).map(([table, columns, first]) => ({ table, columns, first: first.split(', ') }));

// table -> key of the Spider JSON export (single object for proj)
export const TABLE_JSON: Record<string, string> = {
  proj: 'project', oper: 'activities', link: 'links', calen: 'calendars', week: 'weeks', day: 'days', except: 'excepts', calen_except: 'calendarsExcepts',
  res: 'resources', assign: 'assigns', res_cost: 'resourcesCosts', resmult: 'resourcesMults', respool: 'resourcesSkills', assignresmult: 'assignsResourcesMults', assignrespool: 'assignsResourcesSkills',
  wbs: 'wbs', wbs_cont: 'wbsCont', wbs_obj: 'wbsObjects', obs_cont: 'obsCont', cost: 'costs',
};
// tables that stay raw (parked, written back unchanged) but whose rows are also handed to io/spiderModel.js, which loads them into the window models
// (costs, materials, user fields, teams, structures; docs/prds/spider-import-map.md). TSV table -> JSON key.
export const MODEL_TABLES: Record<string, string> = {
  oper_cost: 'activitiesCosts', assign_cost: 'assignsCosts', mat: 'materials', mat_cost: 'materialsCosts', res_mat: 'resourcesMaterials', oper_mat: 'activitiesMaterials', assign_mat: 'assignsMaterials',
  costcenter: 'costCenters', costcenter_cont: 'costCentersCont', rescenter: 'resCenters', rescenter_cont: 'resCentersCont', userfield: 'userFields', field: 'userFieldsValues', enumvalue: 'fieldsEnumerableValues',
  assignteam: 'teams', obs: 'obs', obs_obj: 'obsObjects', rbs: 'rbs', rbs_cont: 'rbsCont', rbs_obj: 'rbsObjects', mbs: 'mbs', mbs_cont: 'mbsCont', mbs_obj: 'mbsObjects',
};
export const JSON_TABLE: Record<string, string> = Object.fromEntries(Object.entries(TABLE_JSON).map(([t, j]) => [j, t]));
// the tables io/spider.js reads into the model (`cost` has a JSON key because the exporter writes it, but the importer does not read it)
export const MAPPED: Set<string> = new Set(Object.keys(TABLE_JSON).filter(t => t !== 'cost'));
// the minimal set a rebuild needs (Spider PRD 14.2), in write order
export const MINIMAL_SET: string[] = ['proj', 'oper', 'link', 'calen', 'week', 'day', 'res', 'assign', 'cost', 'oper_cost', 'res_cost', 'wbs', 'wbs_cont', 'wbs_obj'];
// feature-dependent tables the importer reads although Appendix C does not list them (column count unknown)
const EXTRA: SpiderTableInfo[] = [{ table: 'except', columns: null, first: ['Code', 'Start', 'Fin', 'WeekCode', 'f_ExPeriod', 'f_ExPeriodUnit'] }, { table: 'calen_except', columns: null, first: ['Except', 'Calen'] }];
export const tableInfo = (name: string): SpiderTableInfo | null => SPIDER_TABLES.find(t => t.table === name) || EXTRA.find(t => t.table === name) || null;
// display / print / report-layout tables: no schedule meaning, never interpreted. Like parked tables they are carried raw and written back unchanged
// (the round trip stays at 0 differing cells); the report names them separately so the planner sees nothing in them can change a date.
export const IGNORED: Set<string> = new Set(['config', 'printpat', 'report', 'report_field', 'report_par', 'standfield']);
export const tableStatus = (name: string): SpiderTableStatus => (MAPPED.has(name) ? 'mapped' : IGNORED.has(name) ? 'ignored' : 'parked');
