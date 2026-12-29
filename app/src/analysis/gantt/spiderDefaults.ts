const order = [
  'Level','Code','Name','Calen','Type','DPH','Prior','Alap','Split','Number','NumPlan','Prod',
  'BSC','Folder','Notes','Start','Fin','DurPlanD','DurPlan','VolPlan','Unit','CostTotal',
  'ReservD','Reserv','f_ReservNumDays','NumDaysSum','WorkLoadSum','DurFact','DurFactD','DurSum',
  'DurSumD','VolFact','VolSum','CostPlan','CostFact','NumDays','NumDaysFact','WorkLoadPlan',
  'WorkLoadFact','AsapStart','AsapFin','AlapStart','AlapFin','FactStart','FactFin','StartDir','FinDir'
];
const short = new Set(['Level','Calen','Type','Prior','Alap','Split','Number','NumPlan','Prod']);
export const defaultSpiderColumns=order.map(field=>({field,width:field==='Name'?300:short.has(field)?70:105}));

export function defaultColumnView(gt:Record<string,any>,project:Record<string,any>) {
  if(!gt.spiderDefaults || gt.layoutId || gt.view!=='act' || !project.spiderSource || !project.ext?.SPMODES?.modes?.length)return gt;
  const colW=Object.fromEntries(defaultSpiderColumns.map(({field,width})=>[field==='Code'?'id':field==='Name'?'name':'sp_f:'+field,width]));
  const fields=defaultSpiderColumns.map(c=>c.field);
  return {...gt,colW:{...colW,...gt.colW},fieldCols:fields.filter(f=>f!=='Name' && f!=='Code'),spiderFields:fields,
    spiderBound:fields.indexOf('Start'),paneL:gt.paneL??277,paneW:gt.paneW??575};
}
