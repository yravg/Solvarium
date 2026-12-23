import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {openDb} from '../../server/db/index.mjs';
import {createApp} from '../../server/index.mjs';
import {memoryMailer} from '../../server/auth.mjs';
const mailer=memoryMailer(),db=await openDb(':memory:');
const srv=createServer(createApp({db,mailer}));
await new Promise(r=>srv.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session, headers = {}) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body: json, text };
};
const linkFrom = (to, key) => { const m = [...mailer.outbox].reverse().find(x => x.to === to); const t = m && new RegExp(key + '=([\\w-]+)').exec(m.text); return t ? t[1] : ''; };
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const res = await fetch(base + '/api/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: linkFrom(email, 'signin'), name: email.split('@')[0] }) });
  return (/sm_session=([^;]+)/.exec(res.headers.get('set-cookie') || '') || [])[1];
};
try {
  const groups=[];
  for(let g=0;g<2;g++){
    const owner=await signIn(`owner${g}@example.com`);
    const org=(await call('POST','/api/orgs',{name:`Synthetic ${g}`},owner)).body.id;
    assert.ok(org);
    const users=[owner];
    for(let i=1;i<4;i++){
      const email=`editor${g}${i}@example.com`,user=await signIn(email);
      const inv=await call('POST',`/api/orgs/${org}/invites`,{email,role:'editor'},owner);
      assert.ok(inv.body.token);
      const accepted=await call('POST','/api/invites/accept',{token:inv.body.token},user);
      assert.ok(accepted.status<300,`invite ${accepted.status}`);users.push(user);
    }
    groups.push({users,path:`/api/orgs/${org}/records/project`});
  }
  assert.equal(new Set(groups.flatMap(x=>x.users)).size,8);
  const times=[],start=performance.now();
  await Promise.all(groups.flatMap(({users,path},g)=>users.map(async(user,i)=>{
    for(let j=0;j<250;j++){
      const id=`p${i}_${j}`,name=`tenant${g}_${id}`,url=`${path}/${id}`;
      const t=performance.now();
      const put=await call('PUT',url,{data:{name}},user);
      assert.equal(put.status,200);
      const read=await call('GET',url,null,user);
      assert.equal(read.status,200);assert.equal(read.body.data.name,name);
      times.push(performance.now()-t);
    }
  })));
  const elapsed=performance.now()-start;
  const lists=await Promise.all(groups.flatMap(({users,path},g)=>users.map(async user=>{
    const other=groups[1-g].path;
    for(const route of [other,other+'/p0_0'])assert.equal((await call('GET',route,null,user)).status,404);
    assert.equal((await call('PUT',other+'/p0_0',{data:{name:'denied'}},user)).status,404);
    const t=performance.now(),r=await call('GET',path,null,user);
    assert.equal(r.status,200);assert.equal(r.body.length,1000);
    assert.equal(new Set(r.body.map(x=>x.id)).size,1000);
    assert.ok(r.body.every(x=>x.data.name===`tenant${g}_${x.id}`));
    return performance.now()-t;
  })));
  times.sort((a,b)=>a-b);
  console.log({pairs:times.length,elapsedMs:elapsed,pairsPerSecond:times.length*1000/elapsed,p50Ms:times[999],p95Ms:times[1899],maxListMs:Math.max(...lists)});
} finally {await new Promise(r=>srv.close(r));await db.close();}
