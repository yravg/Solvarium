import {workProfile} from '../dashboard/spiderProfiles.ts';

type Row=Record<string,any>;
type Tag=[number,number,unknown];
const day=86400;

function display(seconds:number){
  const iso=new Date(seconds*1000).toISOString();
  return iso.slice(5,7)+'/'+iso.slice(8,10)+'/'+iso.slice(2,4)+'  '+iso.slice(11,19);
}

export function dateDecoder(project:Row){
  const origin=Date.parse(project.startDate+'T00:00:00Z');
  const {slots}=workProfile(project,origin);
  const calendar=project.defaultCal, cal=project.calendars?.[calendar];
  const difference=(from:number,to:number)=>{
    const start=Math.min(from,to)-origin/1000, end=Math.max(from,to)-origin/1000;
    if(!cal || !(start>=0 && end<=36525*day))return '';
    let sum=0;
    for(let d=Math.floor(start/day);d<Math.ceil(end/day);d++){
      if(!(cal.isWork?.[d] ?? cal.week?.[(d+cal.day0)%7]))continue;
      const shifts=slots(calendar,d);
      if(!shifts.length)return '';
      const length=shifts.reduce((n,[s,f])=>n+f-s,0);
      for(const [s,f] of shifts)sum+=Math.max(0,Math.min(end-d*day,f)-Math.max(start-d*day,s))/length;
    }
    return sum ? String(Math.sign(to-from)*sum) : '';
  };
  return (tags:Tag[])=>{
    const data=new Map(tags.filter(([,type,v])=>(type===2052 || type===2564) && typeof v==='number' && v>0 && v<4294967295).map(([id,type,v])=>[type+':'+id,Number(v)]));
    const result:Record<string,string>={};
    for(const [field,key,early] of [['Start',42,140],['Fin',43,141]] as const){
      const current=data.get('2052:'+early),baseline=data.get('2052:'+key),prior=data.get('2564:'+key);
      if(!current || !baseline)continue;
      result[field]=display(current);
      result[field+'_COMP']=display(baseline);
      if(prior)result[field+'_DIFF']=difference(prior,current);
    }
    for(const [field,key] of [['AlapStart',7],['AlapFin',8]] as const){
      const value=data.get('2052:'+key);
      if(value)result[field]=display(value);
    }
    return result;
  };
}
