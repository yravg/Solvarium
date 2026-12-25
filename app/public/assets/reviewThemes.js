const palette=(paper,ink,muted,rule,gain,loss,soft,ref,accent)=>({paper,ink,muted,rule,gain,loss,soft,ref,accent});
const base=palette('#FBFAF6','#102F3D','#526B72','#C7D4D2','#007469','#A54520','#E1F0EA','#92A8AD','#007469');
const cover=palette('#0C2C39','#F7F9F5','#B7CED1','#345866','#7DE4C5','#FFB88F','#193E4C','#589FA7','#7DE4C5');
export const templates=[
  {id:'original',name:'Original',use:'Solvarium',body:base,cover},
  {id:'classic',name:'Classic',use:'Formal reports',body:palette('#FFFCF4','#192F4C','#41546D','#CCBFA8','#006452','#9B3626','#F3EBDD','#657894','#936425')},
  {id:'modern',name:'Modern',use:'Team briefings',body:palette('#FAFBFF','#181B45','#454E71','#CCD3F0','#314AD6','#B4313D','#E6EBFF','#7886AC','#4456ED'),cover:palette('#262075','#FFFFFF','#D5DAFF','#655DB4','#66F5D7','#FFB8A5','#36318F','#ADA9FF','#66F5D7')},
  {id:'minimal',name:'Minimal',use:'Low-ink print',body:palette('#FFFFFF','#15191B','#444C51','#D7DBDF','#005E54','#8B3027','#F3F5F5','#798189','#15191B')},
  {id:'midnight',name:'Midnight',use:'Dark rooms',body:palette('#091728','#F4F8FF','#B2C5DA','#38516B','#55E3CC','#FFAA83','#142C44','#83A3C2','#6FBCFF')}
];
const roles=new Map();
for(const p of [base,cover])for(const [role,value] of Object.entries(p))if(role!=='accent')roles.set(value,role);
for(const [color,role] of Object.entries({'#D4E7E4':'ink','#91A7AE':'ref','#F6F9FA':'paper','#103146':'ink','#456375':'muted','#006D60':'gain','#C5D7DC':'rule','#E4F4EF':'soft','#EDF3F5':'soft','#FFFFFF':'paper'}))roles.set(color,role);
export const templateFor=id=>templates.find(t=>t.id===id);
export function stylePage(page,id,index=0){
  const theme=templateFor(id);
  if(!theme)throw Error('Unsupported presentation template.');
  if(id==='original')return page;
  const raw=page.items.filter(v=>!v.trimMark),first=raw[0];
  const night=page.night??first?.coverPage??first?.col==='#0C2C39';
  const c=night&&theme.cover?theme.cover:theme.body;
  if(first?.layout==='planner-review/1')return {...page,template:id,items:raw.map(v=>({...v,col:Object.hasOwn(c,v.role)?c[v.role]:v.col,...(v.k==='text'&&v.size===40?{font:id==='classic'?'serif':'bold'}:{})}))};
  const items=[];
  const trim=(x,y,w,h,col)=>items.push({k:'box',x,y,w,h,col,trimMark:true});
  const bg=first?.k==='box'&&first.x===0&&first.y===0&&first.w===1440&&first.h===810;
  trim(0,0,1440,810,c.paper);items[0].trimMark=false;items[0].coverPage=night;items[0].role='paper';
  if(id==='classic'){
    trim(28,18,1384,2,c.accent);trim(28,790,1384,2,c.accent);trim(28,18,2,774,c.accent);trim(1410,18,2,774,c.accent);
    trim(39,28,1,754,c.rule);trim(1400,28,1,754,c.rule);
  }else if(id==='modern'){
    trim(0,0,18,810,c.accent);trim(18,0,9,175,c.gain);trim(18,175,9,48,c.loss);
    if(night&&index===0){trim(49,379,651,324,c.soft);trim(49,379,100,6,c.accent);}
    else if(!night&&first?.col!=='#F6F9FA')trim(76,100,74,6,c.accent);
  }else if(id==='midnight'){
    trim(0,0,1440,6,c.accent);trim(0,0,374,6,c.gain);trim(0,805,1440,5,c.rule);
    if(night&&index===0)trim(720,380,668,327,c.soft);
  }else trim(76,16,56,3,c.ink);
  for(const v of raw.slice(bg?1:0)){
    if(v.k==='box'&&v.y===0&&v.w===1440&&v.h<15)continue;
    const role=v.role||roles.get(String(v.col).toUpperCase());
    const t={...v,col:Object.hasOwn(c,role)?c[role]:v.col};
    if(role)t.role=role;
    if(t.k==='text'&&t.size>=40){
      t.font=id==='classic'?'serif':id==='minimal'?'normal':'bold';
      if(id==='minimal')t.size=Math.floor((v.baseSize||v.size)*.91);
      else t.size=v.baseSize||v.size;
      t.baseSize=v.baseSize||v.size;
    }
    if(id==='minimal'&&v.k==='box'&&v.y<70&&v.x>=76&&v.x<=92&&v.h===5)continue;
    items.push(t);
  }
  return {...page,items,template:id,night};
}
export const design={
  version:'planner-review/1',
  primitive:{space:[4,8,12,16,24,32,48],type:{axis:15,cell:17,heading:40,metric:26,meta:16},fonts:{normal:'Arial,sans-serif',bold:'Arial,sans-serif',mono:'Courier New,monospace',serif:'Times New Roman,serif'}},
  semantic:{themes:templates,roles:{paper:'canvas',ink:'primary text',muted:'secondary text',rule:'dividers',soft:'alternate row',ref:'reference span',gain:'earlier finish',loss:'later finish',accent:'brand trim'}},
  component:{slide:{width:1440,height:810,margin:48,rows:12},report:{width:1440,height:1018,margin:48,rows:24,paper:'A3 landscape'},
    gantt:{header:206,body:249,foot:96,columns:{id:60,name:184,start:462,end:570,shift:680,plot:758,right:1380},maxTicks:6,bar:8,reference:4,minimum:3}},
  rules:{contrast:4.5,calendar:'UTC inclusive days',delta:'case finish minus reference finish',overflow:'paginate reports; identify sampled slides; preserve full values in report table',order:'input order in reports; largest changes first on comparison slides'}
};
