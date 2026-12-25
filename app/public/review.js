'use strict';
const el=s=>document.querySelector(s),form=el('form'),[email,code,submit,reset]=form.elements;
const id=location.hash.slice(1),statusLine=el('[role=status]'),stage=el('section'),screenBox=el('#screen');
const unavailable=()=>{el('h1').textContent='Presentation unavailable';statusLine.textContent='This link may have expired or been revoked. Ask the sender for a new link.';form.hidden=true;};
const number=n=>Number.isFinite(n)?n:0;
function svgNode(tag,attrs){
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,val] of Object.entries(attrs))node.setAttribute(key,String(val));
  return node;
}
function show({pages,title}){
  if(!Array.isArray(pages)||!pages.length)return unavailable();
  let index=0,stylePage;
  const picker=el('#style');
  if(picker)import('/assets/reviewThemes.js').then(module=>{
    stylePage=module.stylePage;
    for(const t of module.templates.slice(1))picker.add(new Option(t.name,t.id));
    picker.parentElement.hidden=false;
    picker.onchange=()=>slide(index);
  }).catch(()=>{picker.parentElement.hidden=true;});
  function slide(i){
    index=Math.max(0,Math.min(i,pages.length-1));const page=stylePage&&picker.value!=='original'?stylePage(pages[index],picker.value,index):pages[index];
    const svg=svgNode('svg',{viewBox:'0 0 1440 810',role:'img','aria-label':page.title});
    for(const item of page.items){
      const {k,col,x,y,w,h,X,Y,size,font,v}=item,color=/^#[a-f0-9]{6}$/i.test(col)?col:'#102F3D';
      if(k==='box')svg.append(svgNode('rect',{x:number(x),y:number(y),width:number(w),height:number(h),fill:color}));
      if(k==='line')svg.append(svgNode('line',{x1:number(x),y1:number(y),x2:number(X),y2:number(Y),stroke:color,'stroke-width':number(w),'stroke-linecap':'round'}));
      if(k==='text'){
        const node=svgNode('text',{x:number(x),y:number(y),fill:color,'font-size':number(size),'font-weight':font==='bold'||font==='serif'?700:400,'font-family':font==='mono'?'Courier New,monospace':font==='serif'?'Times New Roman,serif':'Arial,sans-serif'});
        node.textContent=v;svg.append(node);
      }
    }
    screenBox.replaceChildren(svg);screenBox.scrollLeft=0;el('output').textContent=(index+1)+' / '+pages.length;
    el('#back').disabled=index===0;el('#next').disabled=index===pages.length-1;
  }
  slide(0);el('article').hidden=true;stage.hidden=false;el('h2').textContent=title;
  el('#back').onclick=()=>slide(index-1);el('#next').onclick=()=>slide(index+1);
  el('#full').hidden=!document.fullscreenEnabled;el('#full').onclick=()=>document.fullscreenElement?document.exitFullscreen():stage.requestFullscreen();
  document.onfullscreenchange=()=>{el('#full').textContent=document.fullscreenElement?'Exit full screen':'Full screen';};
  document.onkeydown=e=>{if(e.target===picker)return;if(e.key==='ArrowRight')slide(index+1);if(e.key==='ArrowLeft')slide(index-1);};
}
async function load(){
  if(!/^[a-f0-9]{64}$/.test(id))return unavailable();
  try{
    const response=await fetch('/api/review-links/'+id,{cache:'no-store'});
    if([401,403].includes(response.status)){
      el('h1').textContent='Verify your work email';
      const providers=await fetch('/api/auth/config',{cache:'no-store'}).then(r=>r.json());
      if(!providers.mail){
        form.hidden=true;statusLine.textContent=providers.google?'Sign in with your company Google account, then reopen this link.':'Work email verification is off on this server. Contact the sender.';
        if(providers.google){const login=document.createElement('a');login.href='/login';login.target='_blank';login.rel='noopener noreferrer';login.textContent='Open sign-in';el('article').append(login);}
        return;
      }
      form.hidden=false;form.reset();
      statusLine.textContent=response.status===401?'Sign in with an email from the company chosen by the sender.':'This session does not have access. Verify an address at the allowed company.';return;
    }
    if(!response.ok)return unavailable();show(await response.json());
  }catch{unavailable();}
}
const resend=el('#resend');
let expiry,busy=false;
function step(sent){
  clearTimeout(expiry);code.value='';email.readOnly=sent;
  code.parentElement.hidden=code.disabled=reset.hidden=resend.hidden=!sent;
  submit.textContent=sent?'Sign in and view':'Send sign-in code';
  if(sent)expiry=setTimeout(()=>{
    if(!busy&&stage.hidden){code.value='';statusLine.textContent='Your code has expired. Select Send a new code to continue.';}
  },15*60000);
}
form.onreset=()=>{step(false);statusLine.textContent='Use your company email address.';};
async function authenticate(sending){
  if(busy)return;
  busy=submit.disabled=reset.disabled=resend.disabled=true;
  const address=email.value.trim();email.readOnly=true;
  statusLine.textContent=sending?'Sending a code…':'Checking your code…';
  try{
    const r=await fetch('/api/auth/'+(sending?'link':'code'),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:address,...(!sending&&{code:code.value})})});
    if(r.status===429){statusLine.textContent='Too many attempts. Wait a few minutes before trying again.';return;}
    if(!r.ok){
      if(!sending&&[400,401,403].includes(r.status)){
        code.value='';code.focus();statusLine.textContent='Invalid or expired code. Check the latest email or select Send a new code.';return;
      }
      throw new Error();
    }
    if(sending){step(true);statusLine.textContent='Check your inbox. Use the newest code within 15 minutes.';code.focus();}
    else{clearTimeout(expiry);await load();}
  }catch{statusLine.textContent=sending?'Could not send a code. Check the address and try again.':'Could not verify the code. Try again.';}
  finally{email.readOnly=!code.disabled;busy=submit.disabled=reset.disabled=resend.disabled=false;}
}
form.onsubmit=e=>{e.preventDefault();authenticate(code.disabled);};
resend.onclick=()=>authenticate(true);
window.onhashchange=()=>location.reload();window.onpageshow=e=>{if(e.persisted)location.reload();};load();
