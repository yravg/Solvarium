import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {design,templates} from '../public/assets/reviewThemes.js';
import {chart,reportHtml,scheduleRows} from '../src/io/scenarioDelivery/plannerChart.js';
import {presentation} from '../src/io/scenarioDelivery/presentation.js';
const [input,destination]=process.argv.slice(2);
if(!input||!destination)throw Error('Pass a schedule JSON and output directory.');
const spec=JSON.parse(readFileSync(input,'utf8'));
if(spec.version!==design.version||!spec.title?.trim()||!spec.source?.trim()||!templates.some(t=>t.id===spec.template))throw Error('Check version, title, source and template.');
const rows=scheduleRows(spec.rows);
const luminance=color=>color.slice(1).match(/../g).reduce((v,hex,i)=>{const n=parseInt(hex,16)/255;return v+[.2126,.7152,.0722][i]*(n<=.04045?n/12.92:((n+.055)/1.055)**2.4);},0);
for(const theme of templates)for(const c of [theme.body,theme.cover].filter(Boolean))for(const fg of ['ink','muted','gain','loss'])for(const bg of ['paper','soft']){
  const vals=[luminance(c[fg]),luminance(c[bg])].sort((a,b)=>a-b);
  if((vals[1]+.05)/(vals[0]+.05)<design.rules.contrast)throw Error(`${theme.id}: ${fg} / ${bg} contrast`);
}
const make=(list,section,number)=>chart({...spec,rows:list,section,cover:number===1,number,count:2,print:false,window:undefined,summary:undefined});
const slides=[make([...rows].sort((a,b)=>a.start<b.start?-1:a.start>b.start?1:0),'SCHEDULE   /   FIRST ACTIVITIES',1),make([...rows].sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)),'COMPARISON   /   LARGEST FINISH SHIFTS',2)];
const {width,height}=design.component.slide;
for(const p of slides)for(const t of p.items)if(!(t.x>=0&&t.y>=0&&t.x+(t.w??t.max)<=width&&t.y+(t.h||0)<=height))throw Error('Drawing outside page.');
const html=reportHtml([{name:spec.title,rows}],spec.template,spec.source);
if((html.match(/<section>/g)||[]).length!==Math.ceil(rows.length/design.component.report.rows))throw Error('Pagination mismatch.');
mkdirSync(destination,{recursive:true});
for(const [key,data] of Object.entries({'design-tokens.json':JSON.stringify(design,null,2),'slides.html':presentation(slides,spec.title,slides.map(s=>s.lines.join('\n')).join('\n\n')),'schedule.html':html}))writeFileSync(resolve(destination,key),data);
console.log(design.version,spec.template,rows.length,'activities; contrast, bounds and pagination passed');
