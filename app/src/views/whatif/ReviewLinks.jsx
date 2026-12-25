import { Select } from '../../design/ui/index.jsx';
import React, {useState} from 'react';
import {authConfig, pickOrg, savedOrg, readAccount} from '../../projects/account.js';
import './reviewLinks.css';

const text={remember:'Remember domain on this browser',saved:'Company domain saved on this browser.',unavailable:'Work email verification is off on this server. Ask the administrator to configure sign-in email or verified Google sign-in.',google:'Recipients must sign in with Google on this server before opening this link.',share:'Share presentation',company:'Verified work email',anyone:'Anyone with the link',domain:'Company domain',create:'Create link',copy:'Copy link',revoke:'Revoke',confirm:'Confirm revoke',cancel:'Cancel',scope:'Visible slides only. No notes, workbook or replay files. Links expire in 7 days.',warning:'Anyone who receives this link can view and forward it.',desk:'This private server is only reachable on its network.',offline:'Open the hosted app and sign in to share.',required:'Enter a company domain.',active:'My active links',copied:'Link copied',manual:'Select and copy this address',waiting:'Working…',failed:'Could not manage links. Check your account or connection.'};
const url=id=>location.origin+'/review.html#'+id;
async function request(path,method='GET',data){
  const response=await fetch(path,{method,headers:{'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined,cache:'no-store'});
  const body=await response.json().catch(()=>null);
  if(!response.ok || !body)throw new Error(body?.error||text.failed);
  return body;
}
export default function ReviewLinks({title,pages}){
  const [config,configure]=useState({}),[preference,setPreference]=useState('');
  const [path,setPath]=useState(''),[links,setLinks]=useState([]),[domain,setDomain]=useState(''),[open,setOpen]=useState(false),[company,setCompany]=useState(true),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[pending,setPending]=useState(''),[address,setAddress]=useState('');
  const scope=company?domain.trim().replace(/^@/,'').toLowerCase():'';
  const valid=scope.length<=253&&scope.includes('.')&&scope.split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
  function remember(){act(async()=>{if(!valid)throw new Error(text.required);localStorage.setItem(preference,scope);setDomain(scope);setMessage(text.saved);});}
  async function act(fn){setBusy(true);setMessage('');setAddress('');setPending('');try{await fn();}catch(e){setMessage(e.message||text.failed);}finally{setBusy(false);}}
  function toggle(e){
    setOpen(e.currentTarget.open);
    if(e.currentTarget.open)act(async()=>{
      setLinks([]);setPath('');setCompany(true);
      const {me}=await readAccount();const org=pickOrg(me,savedOrg(localStorage));
      if(!org)throw new Error(text.offline);
      const base='/api/orgs/'+encodeURIComponent(org.id)+'/review-links';
      const [data,providers]=await Promise.all([request(base),authConfig()]);configure(providers||{});const key='solv.shareDomain.v1:'+me.user.id+':'+org.id;
      setPreference(key);setDomain(localStorage.getItem(key)||'');setLinks(data.links);setPath(base);
    });
  }
  function create(){act(async()=>{
    if(company&&!config.mail&&!config.google)throw new Error(text.unavailable);
    if(company&&!valid)throw new Error(text.required);
    const item=await request(path,'POST',{title,domain:scope,pages:pages.map(({title,items})=>({title,items}))});
    setLinks([{...item,title,domain:scope},...links]);setAddress(url(item.id));
  });}
  function copy(id){act(async()=>{const link=url(id);setAddress(link);try{await navigator.clipboard.writeText(link);setMessage(text.copied);}catch{setMessage(text.manual);}});}
  function revoke(id){act(async()=>{await request(path+'/'+id,'DELETE');setLinks(links.filter(x=>x.id!==id));});}
  return <details className="sd-links" onToggle={toggle}><summary>{text.share}</summary>
    {open&&path&&<><p>{text.scope}</p>{/\.ts\.net$|^localhost$|^127\./.test(location.hostname)&&<p className="sd-warning">{text.desk}</p>}
      <Select aria-label={text.share} value={company?'company':'anyone'} onChange={e=>{setCompany(e.target.value==='company');setAddress('');setMessage('');}} disabled={busy}><option value="company">{text.company}</option><option value="anyone">{text.anyone}</option></Select>
      {company?<label>{text.domain}<input value={domain} onChange={e=>{setDomain(e.target.value);setAddress('');setMessage('');}} disabled={busy} autoComplete="off"/></label>:<p className="sd-warning">{text.warning}</p>}
      {company&&<button type="button" disabled={busy||!valid} onClick={remember}>{text.remember}</button>}
      {company&&!config.mail&&<p className="sd-warning">{config.google?text.google:text.unavailable}</p>}
      <button type="button" className="sd-primary" disabled={busy||(company&&(!valid||(!config.mail&&!config.google)))} onClick={create}>{text.create}</button></>}
    {(busy||message)&&<p role="status">{busy?text.waiting:message}</p>}
    {address&&<input aria-label={text.manual} readOnly value={address} onFocus={e=>e.target.select()}/>}
    {links.length>0&&<section><small>{text.active}</small>{links.map(l=><div key={l.id}><b>{l.title}</b><p>{(l.domain?'@'+l.domain:text.anyone)+' · '+new Date(l.expires).toLocaleDateString()}</p>
      {pending===l.id?<><button type="button" onClick={()=>revoke(l.id)}>{text.confirm}</button><button type="button" onClick={()=>setPending('')}>{text.cancel}</button></>:<><button type="button" disabled={busy} onClick={()=>copy(l.id)}>{text.copy}</button><button type="button" disabled={busy} onClick={()=>setPending(l.id)}>{text.revoke}</button></>}</div>)}</section>}
  </details>;
}
