import {coordinate} from './coordination.js';
export function searchBranch(project,start,updates,{hold,resolve,onStep,signal}){
  const local=()=>coordinate(project,start,updates,{hold,resolve,onStep,cancel:()=>signal.aborted});
  if(signal.aborted)return Promise.reject(Error('Cancelled'));
  if(typeof Worker==='undefined')return local();
  return new Promise((done,fail)=>{
    let worker;
    const close=()=>{worker?.terminate();signal.removeEventListener('abort',abort);};
    const abort=()=>{close();fail(Error('Cancelled'));};
    try{
      worker=new Worker(new URL('./coordination.worker.js',import.meta.url),{type:'module',name:'Schedule coordination'});
      signal.addEventListener('abort',abort,{once:true});
      worker.onmessage=({data})=>{
        if(data.step){onStep(data.step);return;}
        close();if(data.error)fail(Error(data.error));else done({...data.result,worker:true});
      };
      worker.onerror=e=>{e.preventDefault();close();fail(Error(e.message||'Scheduling worker unavailable'));};
      worker.onmessageerror=()=>{close();fail(Error('Cannot read scheduling result'));};
      worker.postMessage({project,start,updates,hold,resolve});
    }catch(e){close();if(e.name==='DataCloneError'||e.name==='SecurityError')done(local());else fail(e);}
  });
}
