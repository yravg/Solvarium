import React, { useEffect, useState } from 'react';
import { readAccount } from '../projects/account.js';
import { tr } from '../i18n/index.js';

type Folder = { folder:string; files:string[] };
const endpoint = '/api/store/private-demos';

export function PrivateDemos({ app, close, pv }: { app?:any; close?:()=>void; pv?:any }) {
  const [folders,setFolders] = useState<Folder[]>([]);
  useEffect(()=>{
    const signal = new AbortController();
    readAccount().then(async account=>{
      if(account.state !== 'signed-in' || signal.signal.aborted) return;
      const response = await fetch(endpoint,{signal:signal.signal,cache:'no-store',headers:{'x-solv-optional-auth':'1'}});
      if(!response.ok) return;
      const rows = await response.json();
      if(Array.isArray(rows) && !signal.signal.aborted) setFolders(rows);
    }).catch(()=>setFolders([]));
    return ()=>signal.abort();
  },[]);
  return <>{folders.map(({folder,files})=><details key={folder} className="cps-group" data-testid="private-demo-folder">
    <summary className="cps-group-hd">{tr('ws.cps.badge_demo')} · {folder}</summary>
    {files.map(file=>{
      const url=endpoint+'?'+new URLSearchParams({folder,file});
      return /\.sprj$/i.test(file)
        ? <button key={file} type="button" className="cps-row" onClick={()=>{
          if(pv) return pv.openLibraryFile({ name:file, url, privateFolder:{folder,files} },true);
          close?.();
          app.wsGuard(()=>app.projOpenLibraryFile({name:file,url,privateFolder:{folder,files}},true));
        }}>{file}</button>
        : <a key={file} className="cps-row" href={url} download={file}>{file}</a>;
    })}
  </details>)}</>;
}
