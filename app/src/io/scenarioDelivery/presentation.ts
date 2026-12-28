import { templateFor } from '../../../public/assets/reviewThemes.js';

export type PresentationSvgItem =
  | { k: 'line'; x: number; y: number; X: number; Y: number; col: string; w: number; group?: number | string }
  | { k: 'box'; x: number; y: number; w: number; h: number; col: string; group?: number | string; role?: string; layout?: string; coverPage?: boolean }
  | { k: 'text'; x: number; y: number; v: string | number; size: number; col: string; font?: string; group?: number | string; max?: number; role?: string };

export interface PresentationPage {
  title: string;
  section: string;
  caption: string;
  note: string;
  lines: string[];
  items: PresentationSvgItem[];
  template?: string;
  night?: boolean;
}

const ESC_MAP: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v: unknown): string => String(v ?? '').replace(/[&<>"']/g, s => ESC_MAP[s] ?? s);
const css = `*{box-sizing:border-box}html{color-scheme:dark}body{margin:0;color:#f7f9f5;background:#081f29;font:16px/1.45 Arial,sans-serif;font-variant-numeric:tabular-nums}body,main{overflow:hidden}main{height:calc(100dvh - 58px);display:grid;place-items:center}article{width:min(100vw,calc((100dvh - 58px) * 16/9))}article:not(.active),.compact,.saved-notes{display:none}svg{display:block;width:100%;height:auto}button,textarea,select{font:inherit;color:inherit;border:1px solid #42616b;border-radius:6px;background:#123642;padding:7px 14px}button{cursor:pointer}button:hover,button[aria-pressed=true]{color:#7de4c5;border-color:#7de4c5}button:disabled{opacity:.42;cursor:default}button:focus-visible,textarea:focus-visible,select:focus-visible{outline:3px solid #f1ad69;outline-offset:2px}nav,header,.buttons{display:flex;align-items:center;gap:8px}nav{height:58px;background:#0b2b38;padding:8px 16px;position:relative;font-size:14px;white-space:nowrap}nav div{position:absolute;top:0;left:0;height:2px;background:#7de4c5;transition:width .24s}nav select{flex:0 1 340px;min-width:92px;max-width:32vw;text-overflow:ellipsis}nav output{margin-right:auto;padding:0 6px;font:14px monospace}#back,#next{font:bold 22px/1 Arial;padding:6px 15px}h2,p{margin:0}dialog{width:min(94vw,650px);max-height:88dvh;background:#fbfaf6;color:#102f3d;padding:26px;border:0;border-radius:10px}dialog::backdrop{background:#031820aa}header{justify-content:space-between;margin-bottom:22px}dialog button{color:white}dialog p{white-space:pre-wrap;overflow-wrap:anywhere;margin-bottom:18px}textarea{width:100%;height:160px;background:white;margin:10px 0}label{display:block;font-weight:bold;margin-top:16px}small{display:block;color:#526b72;margin:10px 0}.buttons{flex-wrap:wrap}#zoom{display:none}
@media screen and (max-width:930px){nav{gap:5px;padding:7px}nav button{padding:7px 9px}#brief{display:none}nav output{font-size:12px}nav select{max-width:25vw}}
@media screen and (max-width:760px){nav{font-size:13px}#play,#full,nav output{display:none}nav select{max-width:none;flex:1}#back,#next{padding:6px 10px}}
@media screen and (orientation:portrait) and (max-width:1050px){main{display:block;overflow:auto}article{width:100%;height:auto;min-height:100%;background:#fbfaf6;color:#102f3d}article.night{color:#f7f9f5;background:#0c2c39}article svg{display:none}.compact{display:block;padding:clamp(21px,5vw,64px);overflow-wrap:anywhere}.compact h2{font-size:clamp(29px,5.4vw,48px);line-height:1.08;margin:20px 0 14px;letter-spacing:-.025em}.compact p{font-size:clamp(17px,2.8vw,24px);margin-bottom:26px}.compact b{font:600 13px/1.5 monospace;color:#007469}.night .compact b{color:#7de4c5}.compact li{padding:14px 0;border-top:1px solid #879b9d70;list-style:none;font-size:clamp(16px,2.3vw,23px)}.compact ul{padding:0}#zoom{display:block}main.zoom article{overflow-x:auto;min-height:0}main.zoom svg{display:block;min-width:1000px}main.zoom .compact{display:none}main.zoom{display:grid;align-items:center;grid-template-columns:100%}}
@media screen and (max-width:460px){#edit{display:none}#back,#next{padding:6px 8px}}@media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
@page{size:1440px 810px;margin:0}@media print{html,body,main{display:block!important;overflow:visible!important;background:white;width:1440px;height:auto;-webkit-print-color-adjust:exact;print-color-adjust:exact}article{display:block!important;width:1440px;height:810px;break-inside:avoid;break-after:page}article:last-child{break-after:auto}article svg{display:block!important;width:1440px;height:810px}nav,dialog,.compact,.saved-notes{display:none!important}}`;
const script = String.raw`(()=>{
const $=k=>document.getElementById(k),all=Array.from(document.querySelectorAll('article')),modal=$('modal');
let current=0,start=null;
function jump(n){
 current=Math.max(0,Math.min(n,all.length-1));all.forEach((p,j)=>{p.classList.toggle('active',current===j);p.scrollLeft=0;});
 $('stage').scrollTop=0;$('pick').value=String(current);$('counter').textContent=(current+1)+' / '+all.length;
 $('back').disabled=!current;$('next').disabled=current===all.length-1;$('rail').style.width=(current+1)/all.length*100+'%';
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches && document.body.dataset.motion!=='off'){
 const page=all[current];page.getAnimations({subtree:true}).forEach(a=>a.cancel());
 page.querySelectorAll('[data-cue]').forEach(el=>el.animate([{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'translateY(0)'}],{duration:320,delay:42*Number(el.dataset.cue),fill:'backwards',easing:'ease-out'}));}
}
const note=()=>all[current].querySelector('.saved-notes');
function show(edit){
 $('heading').textContent=(edit?'Edit notes':'Speaker notes')+'  /  '+(current+1);
 $('read').textContent=note().textContent;$('read').hidden=edit;$('form').hidden=!edit;$('revise').hidden=edit;
 $('copy').value=note().textContent;$('motion').checked=document.body.dataset.motion!=='off';
 if(!modal.open)modal.showModal();
}
function save(name,text,type){const link=document.createElement('a');const url=URL.createObjectURL(new Blob([text],{type}));link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);}
function apply(){note().textContent=$('copy').value;document.body.dataset.motion=$('motion').checked?'on':'off';modal.close();jump(current);}
$('keep').onclick=apply;$('revise').onclick=()=>show(true);$('dismiss').onclick=()=>modal.close();
$('save').onclick=()=>{apply();$('read').textContent='';$('copy').value='';save('review-notes.html','<!doctype html>\n'+document.documentElement.outerHTML,'text/html')};
$('notes').onclick=()=>show(false);$('edit').onclick=()=>show(true);
$('back').onclick=()=>jump(current-1);$('next').onclick=()=>jump(current+1);$('pick').onchange=e=>jump(Number(e.target.value));
$('play').onclick=()=>jump(current);
$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{$('full').hidden=true}};
if(!document.fullscreenEnabled)$('full').hidden=true;
$('print').onclick=()=>{modal.close();window.print()};
$('zoom').onclick=()=>{const full=$('stage').classList.toggle('zoom');$('zoom').setAttribute('aria-pressed',full);$('zoom').textContent=full?'Text':'Chart'};
function brief(){let text=$('original').content.textContent;const changed=all.flatMap((a,i)=>{const v=a.querySelector('.saved-notes').textContent;return v===a.querySelector('.first-note').textContent?[]:[(i+1)+'. '+v]});if(changed.length)text+='\nUpdated speaker notes (supersede original)\n'+changed.join('\n');save('brief.txt',text,'text/plain')}
$('brief').onclick=brief;$('brief2').onclick=brief;
document.addEventListener('keydown',e=>{if(modal.open || e.ctrlKey || e.metaKey || e.altKey || e.target.tagName==='SELECT')return;
 const k=e.key.toLowerCase();if(k==='arrowright'||k==='pagedown'||(k===' '&&e.target===document.body))jump(current+1);else if(k==='arrowleft'||k==='pageup')jump(current-1);else if(k==='home')jump(0);else if(k==='end')jump(all.length-1);else if(k==='n'||k==='e')show(k==='e');else if(k==='f')$('full').click();else if(k==='r')jump(current);else return;e.preventDefault();});
$('stage').addEventListener('touchstart',e=>{start=e.touches.length===1?e.touches[0]:null},{passive:true});
$('stage').addEventListener('touchend',e=>{if(!start||$('stage').classList.contains('zoom'))return;const t=e.changedTouches[0],dx=t.clientX-start.clientX;if(Math.abs(dx)>60&&Math.abs(dx)>Math.abs(t.clientY-start.clientY)*1.7)jump(current+(dx<0?1:-1));start=null},{passive:true});
jump(0);
})();`;

function svgItem(t: PresentationSvgItem): string {
  const cue = t.group ? ` data-cue="${t.group}"` : '';
  if (t.k === 'line') return `<line x1="${t.x}" y1="${t.y}" x2="${t.X}" y2="${t.Y}" stroke="${t.col}" stroke-width="${t.w}" stroke-linecap="round"${cue}/>`;
  const attrs = `x="${t.x}" y="${t.y}" fill="${t.col}"${cue}`;
  if (t.k === 'box') return `<rect ${attrs} width="${t.w}" height="${t.h}"/>`;
  return `<text ${attrs} font-family="${t.font === 'mono' ? 'Courier New,monospace' : t.font === 'serif' ? 'Times New Roman,serif' : 'Arial,sans-serif'}" font-size="${t.size}" font-weight="${t.font === 'bold' || t.font === 'serif' ? 700 : 400}">${esc(t.v)}</text>`;
}

interface PaletteColors {
  paper: string;
  ink: string;
  accent: string;
  gain: string;
}

export function presentation(pages: PresentationPage[], title: string, brief: string): string {
  const style = templateFor(pages[0]?.template) as { id: string; body: PaletteColors; cover?: PaletteColors } | null;
  const compact = (name: string, c: PaletteColors): string => name + '{background:' + c.paper + ';color:' + c.ink + ';border-top:5px solid ' + c.accent + '}' + name + ' .compact b{color:' + c.gain + '}';
  const skin = style ? '@media screen and (orientation:portrait) and (max-width:1050px){' + compact('article', style.body) + compact('article.night', style.cover || style.body) + (style.id === 'classic' ? '.compact h2{font-family:Times New Roman,serif}' : '') + '}' : '';
  const sheet = (p: PresentationPage, i: number): string => `<article aria-label="${i + 1}. ${esc(p.title)}" class="${i ? '' : 'active'}${p.night ? ' night' : ''}"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 810" role="img" aria-label="${esc(p.title)}">${p.items.map(svgItem).join('')}</svg><section class="compact"><b>${esc(p.section)}</b><h2>${esc(p.title)}</h2><p>${esc(p.caption)}</p><ul>${p.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul></section><div hidden class="saved-notes">${esc(p.note)}</div><div hidden class="first-note">${esc(p.note)}</div></article>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';script-src 'unsafe-inline';base-uri 'none';form-action 'none'"><title>${esc(title)} | Solvarium review</title><style>${css}${skin}</style></head>
<body><main id="stage">${pages.map(sheet).join('')}</main><nav aria-label="Presentation controls"><div id="rail"></div><button id="back" aria-label="Previous slide">‹</button><select id="pick" aria-label="Slides">${pages.map((p, i) => `<option value="${i}">${i + 1}. ${esc(p.title)}${p.section.startsWith('CASE') ? ' / ' + esc(p.section) : ''}</option>`).join('')}</select><button id="next" aria-label="Next slide">›</button><output id="counter"></output><button id="zoom" aria-pressed="false">Chart</button><button id="play" title="Replay slide (R)">Replay</button><button id="notes" title="Speaker notes (N)">Notes</button><button id="edit" title="Edit notes (E)">Edit</button><button id="brief">Brief</button><button id="full" title="Full screen (F)">Full screen</button></nav>
<dialog id="modal" aria-labelledby="heading"><header><h2 id="heading">Notes</h2><button id="dismiss">Close</button></header><p id="read"></p><div id="form" hidden><label for="copy">Speaker notes</label><textarea id="copy" maxlength="6000"></textarea><label><input type="checkbox" id="motion" checked> Animate charts</label><small>This saves a separate annotated copy. The verified pack and its figures stay unchanged.</small><div class="buttons"><button id="keep">Apply</button><button id="save">Save HTML copy</button></div></div><div class="buttons"><button id="revise">Edit notes</button><button id="brief2">Save brief</button><button id="print">Print slides</button></div></dialog><template id="original">${esc(brief)}</template><script>${script}</script></body></html>`;
}
