import {coordinate} from './coordination.js';
self.onmessage=async({data:{project,start,updates,hold,resolve}})=>{
  try{
    const result=await coordinate(project,start,updates,{hold,resolve,onStep:step=>self.postMessage({step})});
    self.postMessage({result});
  }catch(e){self.postMessage({error:e.message});}
};
