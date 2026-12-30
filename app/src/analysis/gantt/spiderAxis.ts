const DAY=86400000;

export function savedStepEnd(day0:number,t:number,period:string) {
  if(!Number.isFinite(day0) || !Number.isFinite(t))return t;
  const d=new Date(day0+t*DAY);
  if(period==='month')return (Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)-day0)/DAY;
  if(period==='week')return t+7-(d.getUTCDay()+6)%7;
  return period==='day' ? t+1 : t;
}

export function calendarWeeks(day0:number,length:number){
  const edges:{t0:number;t1:number}[]=[];
  const first=7-(new Date(day0).getUTCDay()+6)%7;
  for(let t=0;t<length;){
    const t1=Math.min(length,t+(t?7:first));
    edges.push({t0:t,t1});
    t=t1;
  }
  return edges;
}

type Cell={key:string;x:number;w:number;label:string;bg?:string};
export function savedTiers(day0:number,length:number,ppd:number,isWork:(day:number)=>boolean,fraction=0){
  const top:Cell[]=[],bottom:Cell[]=[];
  const month=new Intl.DateTimeFormat('en',{month:'short',timeZone:'UTC'});
  const stamp=(t:number)=>new Date(day0+DAY*t);
  const cell=(t:number,end:number,label:string,bg='transparent')=>{
    const x=Math.round((t-fraction)*ppd);
    return {key:'s'+t,x,w:Math.round((end-fraction)*ppd)-x,label:Math.round((end-fraction)*ppd)<7 ? "":label,bg};
  };
  const days=ppd>=14, weeks=!days && ppd*7>=20;
  const limit=Math.min(36525,Math.ceil(length));
  for(let t=0;t<limit;){
    const d=stamp(t),y=d.getUTCFullYear(),m=d.getUTCMonth();
    const next=Math.min(limit,Math.round((Date.UTC(y,m+1,1)-day0)/DAY));
    if(!(next>t))break;
    const name=month.format(d);
    if(days || weeks)top.push(cell(t,next,name+' '+y));
    else {
      if(!t || m===0)top.push(cell(t,Math.min(limit,Math.round((Date.UTC(y+1,0,1)-day0)/DAY)),String(y)));
      bottom.push(cell(t,next,ppd*30<24?name[0]:name));
    }
    t=next;
  }
  if(days)for(let t=0;t<limit;t++)bottom.push(cell(t,t+1,String(stamp(t).getUTCDate()),isWork(t)?'transparent':'holiday'));
  if(weeks){
    let last=-1,index=0;
    for(const {t0,t1} of calendarWeeks(day0,limit)){
      const m=stamp(t0+6-(stamp(t0).getUTCDay()+6)%7).getUTCMonth();
      if(m!==last){last=m;index=0}
      bottom.push(cell(t0,t1,String(++index)));
    }
  }
  return {top,bottom,vlines:bottom.map(t=>({key:t.key,x:t.x,color:'#cccccc'}))};
}

export function savedAxisWidth(ticks: {label:string}[], digits:boolean) {
  if (digits) return 11;
  return 27 + Math.max(0, ...ticks.map(t => Array.from(String(t.label)).reduce(
    (pixels, ch) => pixels + (ch === '-' ? 4 : ch === ' ' || ch === '.' ? 3 : 7), 0)));
}

export function savedTicks(lo:number,hi:number,h:number){
  const span=hi-lo, height=h-12;
  if(lo===0 && hi===0 && height>0)return [{v:0,y:h-6,label:'0.00'}];
  if(!(span>0 && height>0 && Number.isFinite(span)))return [];
  const raw=span*18/(height+4), power=10**Math.floor(Math.log10(raw));
  const fifth=10**Math.ceil(Math.log10(span))/5;
  const step=span<1 && span>=2*fifth && height>=5*14 && height<5*18
    ? fifth : [1,2,5,10].map(n=>n*power).find(n=>n>=raw) || raw;
  const clearance=Math.max(10,Math.min(15,step*height/(2*span)));
  const values=[hi];
  for(let i=Math.floor(hi/step),count=0;i*step>lo && count<100;i--,count++){
    const v=i*step;
    if((hi-v)*height/span>clearance && (v-lo)*height/span>clearance)values.push(v);
  }
  values.push(lo);
  return values.map(v=>({v,y:6+height*(hi-v)/span,label:v.toFixed(2).replace(/(?<=.)(?=(\d{3})+\.)/g,' ')}));
}

export function savedPeriodLabels(bars:{value:number;key:string;x:number;gap:number;w:number;periodX?:number;periodW?:number}[],decimals=2,explicitAccrual=false) {
  return bars.flatMap(b=>{
    const w=b.periodW ?? b.w+2*b.gap;
    if(w<1 || !Number.isFinite(b.value))return [];
    const value=explicitAccrual?b.value:Number(b.value.toPrecision(14));
    const [integer,fraction]=value.toFixed(decimals).split('.');
    const text=integer.replace(/\B(?=(\d{3})+$)/g,' ')+(fraction==null?'':'.'+fraction);
    return [{key:b.key,x:b.periodX ?? b.x-b.gap,w,text}];
  });
}

function pixelProduct(a:number,b:number){
  const product=a*b;
  if(!Number.isInteger(product) || product===0)return Math.floor(product);
  const split=134217729;
  const ah=split*a-(split*a-a),bh=split*b-(split*b-b);
  const al=a-ah,bl=b-bh;
  const remainder=(((ah*bh-product)+ah*bl)+al*bh)+al*bl;
  return remainder<0?product-1:product;
}

function displayValue(value:number){
  const rounded=Number(value.toPrecision(15));
  return Math.abs(value-rounded)<=4*Number.EPSILON*Math.abs(value)?rounded:value;
}

export function savedPlot(height:number,digits:boolean,enabled:boolean){
  const start=digits?20:6;
  const scale=enabled && height>start+12 ? (height-10-(digits?18:8))/(height-6-start) : 1;
  const shift=scale===1?0:(digits?18:8)-scale*start;
  const y=(v:number)=>v*scale+shift;
  const grid=(v:number)=>enabled?(Math.round(y(v))+0.5-shift)/scale:v;
  const tick=(v:number)=>enabled?(Math.ceil(y(v)-1e-8)+0.5-shift)/scale:v;
  const strokeY=(v:number)=>enabled?(Math.floor(y(v)+1e-8)+1.5-shift)/scale:v;
  const barOffset=enabled?(0.5-1/256)/scale:0;
  const project=(low:number,high:number,normalized=false)=>{
    const lo=displayValue(low),span=displayValue(high)-lo;
    const pixels=height-10-(digits?18:8);
    if(!enabled || !(pixels>0 && span>0 && Number.isFinite(span) && Number.isFinite(pixels/span)))return null;
    if(normalized)return (value:number)=>height-6-Math.floor(((displayValue(value)-lo)/span)*pixels)/scale-barOffset;
    const factor=pixels/span;
    return (value:number)=>height-6-pixelProduct(displayValue(value)-lo,factor)/scale-barOffset;
  };
  return {project,barOffset,transform:scale===1?undefined:'translate(0 '+shift+') scale(1 '+scale+')',y,grid,tick,strokeY};
}

export function projectStroke(path:string,strokeY:(y:number)=>number) {
  return path.replace(/([ML]-?\d+(?:\.\d+)?,)(-?\d+(?:\.\d+)?)/g,
    (_point,x,y)=>x+strokeY(Number(y)).toFixed(3));
}
