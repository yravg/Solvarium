import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const base=new URL(process.env.UI_URL);assert.equal(base.hostname,'127.0.0.1');
const browser=await chromium.launch(),p=await browser.newPage(),errors=[];
p.on('pageerror',e=>errors.push(e.message));
try{
  await p.route('**/api/**',r=>r.abort());
  await p.addInitScript(()=>localStorage.setItem('solv.plannerOnboarding.v1',JSON.stringify({welcomeDismissed:true,checklistOpen:false})));
  await p.goto(new URL('/',base).href);await p.waitForFunction(()=>window.__wsApp?.state.ready);
  const expected=await p.evaluate(async()=>{
    const a=window.__wsApp;
    const row=await a.projApi.createProject({from_template:'sample-road'});await a.projLoad();await a.projOpen(row,row.cutoffs[0].id);
    a.simpleSet(false);
    await new Promise(r=>a.setState(s=>({tab:'home',agent:{...s.agent,model:{on:true,providerId:'ollama',providers:{ollama:{connected:true,model:'test-model'}}}}}),r));
    const good='CPM finish day '+a.agentCpm().makespan;
    window.goodReply=good;
    a.modelStore.chat=async(id,model,system,history,delta)=>{
      const text=window.valid?window.goodReply:'Project finishes on 2099-03-16';delta(text);
      await new Promise(r=>setTimeout(r,100));
      window.leak ||= a.state.agent.stream?.includes('2099');return {text};
    };
    return good;
  });
  for(const target of ['I could not verify',expected]){
    await p.evaluate(valid=>{window.valid=valid;},target===expected);
    const box=p.getByTestId('home-cmp-text');await box.fill('Tell me about the roof sequence');await box.press('Enter');
    await p.getByText(target,{exact:target===expected}).first().waitFor({timeout:7000});
  }
  assert.ok(!await p.evaluate(()=>window.leak));assert.equal(await p.getByText(/2099-03-16/).count(),0);assert.deepEqual(errors,[]);
  console.log('PASS Skedy model replies');
}finally{await browser.close();}
