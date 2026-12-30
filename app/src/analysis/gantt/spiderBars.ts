import { savedPlot } from './spiderAxis.ts';
import { sourceSeries } from '../../dashboard/spiderLoads.ts';

type Row = Record<string,any>;

export function savedCapacity(project:Row,query?:Row,index?:number) {
  if (query?.source !== 'resource' || query.measure !== 'units') return null;
  const inputs = sourceSeries(query);
  const input=inputs[index ?? 0];
  if ((index===undefined && inputs.length!==1) || input?.kind !== 'Resource') return null;
  const resources=project.spiderSource?.resources;
  if (!Array.isArray(resources)) return null;
  const resource=resources.find(r=>r.Code===input.code);
  const limit=Number(resource?.Number);
  const calendar=project.calendars?.[resource?.Calen]?.isWork;
  if (!Number.isFinite(limit) || limit<=0) return null;
  return {limit,...(calendar?{calendar}:{}), background:!!(Number(query.raw?.diag?.Style1)&1048576)};
}

export function savedBars(bars:Row[], query:Row | undefined, capacity:ReturnType<typeof savedCapacity>, h:number, lo:number, hi:number, strip=0, showOverload=true) {
  if (!query?.raw?.diag || hi<=lo || h<=12) return bars;
  const zero=h-6+lo*(h-12)/(hi-lo);
  const boundary=zero-(capacity?.limit ?? 0)*(h-12)/(hi-lo);
  const project=savedPlot(h+strip,strip>0,true).project(lo,hi,query.source==='cost' && query.cumulative===true);
  const result:Row[]=[];
  for (const [index,bar] of bars.entries()) {
    const {x,y,w,key}=bar;
    const rect={...bar,y,h:bar.h,x:bar.periodX ?? x-bar.gap,w:bar.periodW ?? w+bar.gap*2};
    if(!capacity && project && Number.isFinite(bar.baseValue) && Number.isFinite(bar.value)){
      const a=project(bar.baseValue),b=project(bar.baseValue+bar.value);
      rect.y=Math.min(a,b)-strip;
      rect.h=Math.max(0.5,Math.abs(a-b));
    }
    if (capacity?.background) {
      const from=bar.t,to=bars[index+1]?.t;
      const end=Number.isFinite(to)?to:from+1;
      const cal=capacity.calendar;
      const off=cal && Number.isInteger(from) && from>=0 && end>from && end<=cal.length && !cal.slice(from,end).some(Boolean);
      const y=off?zero:boundary;
      result.push({...rect,key:key+'-limit',y,h:zero-y,color:'#00ff00',capacity:true});
    }
    if (bar.value===0) continue;
    if (showOverload && capacity && bar.value>capacity.limit) {
      const excessY=strip && project?Math.min(boundary,project(bar.value)-strip):y;
      result.push({...rect,y:boundary,h:zero-boundary},{...rect,key:key+'-excess',y:excessY,h:boundary-excessY,color:'#ff0000'});
    } else result.push(query.source==='material' && bar.value<0 ? {...rect,color:'#ff0000'} : rect);
  }
  return result;
}

export function savedPhaseEndpoint(id:string, schedule:Row, ppd:number, group:Row, key:string){
  const start=schedule.S[id],finish=schedule.F[id],bar=group.geo.bar;
  return { S:Number.isFinite(start)?start*ppd:bar.x, F:Number.isFinite(finish)?finish*ppd:bar.x+bar.w, y:group.top+10, g:key };
}

export function savedLink(type:string,from:Row,to:Row){
  const x1=type.startsWith('S')?from.S:from.F;
  const x2=type.endsWith('F')?to.F:to.S;
  const dir=to.y>=from.y?1:-1;
  const end=to.y-dir*5;
  return 'M'+x1.toFixed(1)+','+(from.y+dir*4).toFixed(1)+' L'+x2.toFixed(1)+','+(end-dir*5).toFixed(1)+' V'+end.toFixed(1);
}

export function savedBar(x:number,w:number,fill:string,milestone:boolean){
  const common='position:absolute;z-index:2;box-sizing:border-box;border:1px solid #333;background:'+fill+';';
  return milestone ? common+'left:'+(x-4).toFixed(1)+'px;top:6px;width:8px;height:8px;border-color:#c0c0c0 #000 #000 #c0c0c0;transform:rotate(45deg);'
    : common+'left:'+x.toFixed(1)+'px;top:6px;width:'+w.toFixed(1)+'px;height:9px;border-top-color:#c0c0c0;border-bottom-color:#000;border-left:0;border-right:0;';
}

export function overloadPath(pts:{t:number,v:number}[],limit:number,ppd:number,h:number,lo:number,hi:number) {
  if(hi<=limit || hi<=lo)return '';
  const xy=(t:number,v:number)=>(t*ppd).toFixed(1)+','+(h-6-((v-lo)/(hi-lo))*(h-12)).toFixed(1);
  let d='',connected=false;
  for(let i=1;i<pts.length;i++){
    const a=pts[i-1],b=pts[i];
    if(a.v<=limit && b.v<=limit){connected=false;continue}
    const cross=a.t+(b.t-a.t)*(limit-a.v)/(b.v-a.v);
    if(!connected)d+='M'+(a.v<=limit?xy(cross,limit):xy(a.t,a.v));
    d+='L'+(b.v<=limit?xy(cross,limit):xy(b.t,b.v));
    connected=b.v>limit;
  }
  return d;
}

export function capacityLine(bars:Row[] | null,height=0,strip=0){
  const levels=bars?.filter(b=>b.capacity);
  if(!levels?.length)return '';
  const plot=savedPlot(height,strip>0,height>0);
  const centre=(y:number)=>plot.grid(strip?Math.max(y,strip+7):y);
  return levels.map((b,i)=>(i?'V'+centre(b.y):'M'+b.x+','+centre(b.y))+'H'+(b.x+b.w)).join('');
}

type Step = { t:number; v:number };

export function savedCostSteps(series:{pts:Step[]}[],query?:Row) {
  if(query?.source!=='cost'||!query.alap||!query.cumulative||!query.raw?.diag||!query.raw.stepped||series.length!==2)return null;
  const [early,late]=series.map(s=>s.pts);
  if(!early.length||early.length!==late.length||early.some((p,i)=>p.t!==late[i].t))return null;
  let first=-1,last=-1;
  for(let i=0;i<early.length;i++){
    if(early[i].v===(early[i-1]?.v??0)&&late[i].v===(late[i-1]?.v??0))continue;
    if(first<0)first=i;
    last=i;
  }
  if(first<0)return null;
  return [early.slice(first,last+2),late.slice(first,last+2)];
}
