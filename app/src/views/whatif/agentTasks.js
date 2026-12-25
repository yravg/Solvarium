import { addDays, daysBetween, readGanttWorkbook, idxToCol } from '../../io/xlsxGantt.js';
import { forecast } from '../../workspace/logic/whatIfFile.js';

const check = (ok,msg) => { if(!ok) throw new Error(msg); };
const clean = text => String(text ?? '').replace(/\s+/g,' ').trim();
export function trialFields(src,run,id) {
  const row=run.index.get(id);
  if(!row || row.locked) return [];
  const {a}=row, fields=a.dur ? [{key:'duration',value:a.dur,kind:'duration'}] : [];
  a.preds.forEach((p,i)=>{
    const prior=run.index.get(p.id)?.a, c=prior && run.project.calendars[prior.cal || run.project.defaultCal];
    const type=p.type || 'FS', lag=p.lag || 0;
    if(!prior || !Number.isInteger(lag))return;
    const link={from:p.id,type};
    if(type==='FS' && c?.week?.every(Boolean) && !c.exceptions?.length && !c.workExceptions?.length){
      const anchor=addDays(src.day0,run.res.F[p.id]);
      fields.push({key:'release:'+i,kind:'release',...link,anchor,value:addDays(anchor,lag)});
    }
    fields.push({key:'lag:'+i,kind:'lag',...link,value:lag});
  });
  return fields;
}

export function planTrial(src,run,{id,field,value}) {
  const spec=trialFields(src,run,id).find(f=>f.key===field);
  check(spec,'Choose an editable activity and an existing link or duration.');
  const release=spec.kind==='release';
  if(release)check(/^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && addDays(value,0)===value && value>=src.day0,'Choose a valid date on or after project start.');
  else check(/^-?\d+$/.test(String(value)),'Enter whole working days.');
  const n=release ? daysBetween(spec.anchor,value) : Number(value);
  check(Number.isSafeInteger(n) && Math.abs(n)<run.project.horizon,'The value is outside the calendar.');
  check(release ? value!==spec.value : n!==spec.value,'Choose a different value from the current one.');
  if(spec.kind==='duration')check(n>0,'Use at least one working day.');
  else check(n>=0 || run.index.get(spec.from)?.a.dur>0,'A release cannot precede the project origin.');
  const op=spec.kind==='duration'?{kind:'duration',id,days:n}:{kind:'link',id,from:spec.from,type:spec.type,lag:n};
  return {op,spec,n,value:release?value:n};
}

export function trialResult(src,edits,plan,target) {
  check(!src.mismatches.length && !src.unchecked.length,'Reconcile source dates in Checks first.');
  const working=forecast(src,edits), id=plan.op.id;
  const now=trialFields(src,working,id).find(field=>field.key===plan.spec.key);
  check(now && now.value===plan.spec.value && now.from===plan.spec.from && now.type===plan.spec.type,'The working schedule changed. Recreate this trial.');
  const ops=[...edits,plan.op],run=forecast(src,ops);
  check(!run.blockers.length,run.blockers[0]);
  const item=run.index.get(plan.op.id);
  const changed=run.rows.filter(r=>{const before=working.index.get(r.id);return before.start!==r.start || before.end!==r.end;});
  const watch=run.index.get(target) || changed.filter(r=>r.a.dur).sort((a,b)=>b.end.localeCompare(a.end))[0] || item;
  return {run,edits:ops,item,watch,moved:changed.length};
}

export function sourceCells(bytes,src) {
  const {dateHeader,rows}=readGanttWorkbook(bytes,{sheet:src.meta.sheetName});
  const spans=new Map(rows.filter(r=>r.kind==='vessel').flatMap(r=>r.spans.map(s=>[r.row+':'+s.col,s])));
  return (row,locations)=>{
    const number=locations?.[row.id] || src.meta.asPlanned[row.id]?.row, col=dateHeader.colOfDate[row.start];
    const span=spans.get(number+':'+col);
    check(span && span.end===row.end && clean(span.label)===clean(row.a.name),`Cannot verify the source bar for ${row.id}.`);
    return {cell:idxToCol(col)+number,label:span.label,header:idxToCol(col)+dateHeader.row};
  };
}

export function readBack(data,cell,expected) {
  check(data?.cell===cell && !data.formula && !data.python && (typeof expected==='number' ? data.value===expected : clean(data.input)===clean(expected)),`GridCraft read-back did not match ${cell}. No case was applied.`);
  return typeof expected==='number' ? data.value : data.input;
}
