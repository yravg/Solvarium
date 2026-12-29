import { sourceSeries } from '../../dashboard/spiderLoads.ts';

type Row = Record<string,any>;

export function savedCapacity(project:Row,query?:Row) {
  if (query?.source !== 'resource' || query.measure !== 'units') return null;
  const inputs = sourceSeries(query);
  if (inputs.length !== 1 || inputs[0].kind !== 'Resource') return null;
  const resources=project.spiderSource?.resources;
  if (!Array.isArray(resources)) return null;
  const limit=Number(resources.find(r=>r.Code===inputs[0].code)?.Number);
  if (!Number.isFinite(limit) || limit<=0) return null;
  return {limit, background:!!(Number(query.raw?.diag?.Style1)&1048576)};
}

export function savedBars(bars:Row[], query:Row | undefined, capacity:ReturnType<typeof savedCapacity>, h:number, lo:number, hi:number) {
  if (!query?.raw?.diag || hi<=lo || h<=12) return bars;
  const zero=h-6+lo*(h-12)/(hi-lo);
  const boundary=zero-(capacity?.limit ?? 0)*(h-12)/(hi-lo);
  const result:Row[]=[];
  for (const bar of bars) {
    const {x,y,w,key}=bar;
    const rect={...bar,x:x-bar.gap,w:w+bar.gap*2};
    if (capacity?.background) result.push({...rect,key:key+'-limit',y:boundary,h:zero-boundary,color:'#00ff00'});
    if (bar.value===0) continue;
    if (capacity && bar.value>capacity.limit) {
      result.push({...rect,y:boundary,h:zero-boundary},{...rect,key:key+'-excess',h:boundary-y,color:'#ff0000'});
    } else result.push(query.source==='material' && bar.value<0 ? {...rect,color:'#ff0000'} : rect);
  }
  return result;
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
  return milestone ? common+'left:'+(x-4).toFixed(1)+'px;top:6px;width:8px;height:8px;transform:rotate(45deg);'
    : common+'left:'+x.toFixed(1)+'px;top:5px;width:'+w.toFixed(1)+'px;height:10px;border-left:0;border-right:0;box-shadow:0 4px 0 #999;';
}
