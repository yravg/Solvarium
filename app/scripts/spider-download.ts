import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import type {Download} from 'playwright';

export function expectLayoutDownload(name:string) {
  const folder=process.env.SOLV_UI_DOWNLOADS;
  const file=folder && path.join(folder,name);
  if(file)assert.ok(!fs.existsSync(file),'Use a clean directory for the test export');
  const started=Date.now();
  return async(download?:Download)=>{
    if(!download && file){
      for(let attempt=0;attempt<50;attempt++){
        if(fs.existsSync(file) && fs.lstatSync(file).isFile() && fs.statSync(file).mtimeMs>=started-1)return file;
        await new Promise(resolve=>setTimeout(resolve,100));
      }
      assert.fail('Missing new browser-managed layout download');
    }
    assert.ok(download);
    assert.equal(download.suggestedFilename(),name);
    assert.equal(await download.failure(),null);
    const artifact=await download.path();
    if(artifact && fs.existsSync(artifact))return artifact;
    assert.ok(file && fs.lstatSync(file).isFile() && fs.statSync(file).mtimeMs>=started-1,'Missing new browser-managed layout download');
    return file;
  };
}
