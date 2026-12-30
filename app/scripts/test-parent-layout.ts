import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url=new URL('/demo',process.env.UI_URL);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
const browser=await chromium.launch({executablePath:process.env.CHROME});
try {
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  await page.goto(url.href);
  await page.waitForSelector('#root > *');
  await page.evaluate(()=>document.querySelector('#root')?.remove());
  for(const [width,height,zoom] of [[1440,900,1],[440,740,1],[320,640,1],[780,960,2]]) {
    await page.setViewportSize({width,height});
    for(const kind of ['parent','update','delete','properties']) {
      const host=await page.evaluateHandle(async({kind,width,zoom})=>{
        document.body.style.zoom=String(zoom);
        const mod=await import('/scripts/parent-layout-fixture.tsx');
        return mod.show(kind,width===1440?'Training schedule':'X'.repeat(62));
      },{kind,width,zoom});
      const dialog=page.locator('.ydcs .dialog[role=dialog]');
      await dialog.waitFor(); await page.evaluate(()=>document.fonts.ready);
      await dialog.evaluate(async d=>{await Promise.all(d.parentElement!.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished))});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      const buttons=dialog.locator('.actions button');
      if(kind==='parent'){
        assert.match(await dialog.innerText(),/99 of 99/);
        assert.match(await dialog.getByTestId('parent-prompt-text').innerText(),/PLAN-02 · /);
        assert.equal(await buttons.last().innerText(),"Attach as Update 2");
        assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('data-testid')),'parent-attach');
        if(width!==1440)await buttons.evaluateAll(bs=>bs.forEach(b=>b.append(' '+ 'ExtendedLabel'.repeat(3))));
        if(process.env.PROMPT_EVIDENCE)await page.screenshot({path:process.env.PROMPT_EVIDENCE+'/parent-'+width+'.png'});
      }
      const check=await dialog.evaluate(d=>{
        const r=d.getBoundingClientRect();
        const bs=Array.from(d.querySelectorAll<HTMLElement>('.actions button'));
        const rects=bs.map(b=>b.getBoundingClientRect());
        return [r.left>=0,r.right<=innerWidth+1,d.scrollWidth<=d.clientWidth+1,...rects.map((b,i)=>
          b.left>=r.left && b.right<=r.right+1 && b.width>0 && b.height>0 &&
          bs[i].scrollWidth<=bs[i].clientWidth+1 && bs[i].scrollHeight<=bs[i].clientHeight+1 &&
          rects.every((a,j)=>j===i||a.right<=b.left||a.left>=b.right||a.bottom<=b.top||a.top>=b.bottom))];
      });
      assert.ok(check.every(Boolean),JSON.stringify({kind,width,zoom,check}));
      if(kind==='parent'){
        for(const [i,action] of ['cancel','new','attach'].entries()){
          await buttons.nth(i).click({timeout:2500});
          assert.equal(await host.evaluate(el=>el.dataset.answer),action);
        }
      }
    }
    console.log('PASS',width,zoom);
  }
}finally{await browser.close()}
